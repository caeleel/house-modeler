// The photo renderer: a small program the viewer server keeps running. It gets a packed scene (app/photo.js), then camera positions, and answers with pictures.
// Messages both ways: u32 length of a JSON part, u32 length of a binary part, then the two parts.
import Foundation
import Metal
import ImageIO
import CoreGraphics
import UniformTypeIdentifiers

struct Fail: Error { let text: String; init(_ t: String) { text = t } }
func readAll(_ n: Int) -> Data? { var d = Data(count: n), at = 0; let ok = d.withUnsafeMutableBytes { p -> Bool in while at < n { let r = read(0, p.baseAddress! + at, n - at); if r <= 0 { return false }; at += r }; return true }; return ok ? d : nil }
func writeAll(_ d: Data) { d.withUnsafeBytes { p in var at = 0; while at < d.count { let r = write(1, p.baseAddress! + at, d.count - at); if r <= 0 { exit(0) }; at += r } } }
func u32(_ v: Int) -> Data { withUnsafeBytes(of: UInt32(v).littleEndian) { Data($0) } }
func answer(_ j: [String: Any], _ bin: Data = Data()) { let t = try! JSONSerialization.data(withJSONObject: j); writeAll(u32(t.count) + u32(bin.count) + t + bin) }

struct Cam { var pos = SIMD4<Float>(), right = SIMD4<Float>(), up = SIMD4<Float>(), fwd = SIMD4<Float>(), sunDir = SIMD4<Float>(), sunE = SIMD4<Float>(), sky = SIMD4<Float>(), leafSky = SIMD4<Float>(), leafGround = SIMD4<Float>(), n = SIMD4<UInt32>(), m = SIMD4<UInt32>() }

struct Then { var pos = SIMD4<Float>(), right = SIMD4<Float>(), up = SIMD4<Float>(), fwd = SIMD4<Float>(), n = SIMD4<UInt32>() }
// everything that belongs to one picture size. Two are kept, so going from moving to standing still and back costs nothing
final class Canvas {
  let w: Int, h: Int, sums: [MTLBuffer], means: [MTLBuffer], clean: MTLBuffer, px: MTLBuffer, filter: OIDNFilter; var filterBufs: [OIDNBuffer] = [], done = 0, view = "", rate = 0.0, tuned: UInt32 = 999, light: [MTLBuffer] = [], place: [MTLBuffer] = [], skin: [MTLBuffer] = [], turn = 0, last: Cam?, era = "" // rate: samples a second, to size the batches
  init(_ dev: MTLDevice, _ oidn: OIDNDevice, _ W: Int, _ H: Int) {
    w = W; h = H; let n = W * H * 12; func b(_ n: Int) -> MTLBuffer { dev.makeBuffer(length: n, options: .storageModeShared)! }; sums = (0..<3).map { _ in b(n) }; means = (0..<3).map { _ in b(n) }; clean = b(n); px = b(W * H * 4); filter = oidnNewFilter(oidn, "RT")!
    for (k, m) in zip(["color", "albedo", "normal", "output"], means + [clean]) { let o = oidnNewSharedBufferFromMetal(oidn, m)!; filterBufs.append(o); oidnSetFilterImage(filter, k, o, OIDN_FORMAT_FLOAT3, W, H, 0, 0, 0) }; oidnSetFilterBool(filter, "hdr", true); oidnSetFilterInt(filter, "maxMemoryMB", 450)
  }
  func tune(_ q: OIDNQuality) { if tuned != q.rawValue { tuned = q.rawValue; oidnSetFilterInt(filter, "quality", Int32(q.rawValue)); oidnCommitFilter(filter) } }
  deinit { oidnReleaseFilter(filter); for b in filterBufs { oidnReleaseBuffer(b) } }
}

final class Renderer {
  let dev: MTLDevice, queue: MTLCommandQueue, trace: MTLComputePipelineState, average: MTLComputePipelineState, carry: MTLComputePipelineState, develop: MTLComputePipelineState, oidn: OIDNDevice
  let most = 120 // surface pictures in one scene, as `Tex` in trace.metal
  var accel: MTLAccelerationStructure?, gaps: [MTLIntersectionFunctionTable] = [], bufs: [MTLBuffer] = [], texs: [MTLTexture] = [], opaque = 0, portals = 0, sceneId = ""
  var held: MTLBuffer?, soft: MTLTexture?, softId = "", gpu = 0.0, canvases: [Canvas] = [], eye: SIMD4<Float>?, frame = 0, spare: MTLBuffer!
  init(_ source: String) throws {
    guard let d = MTLCreateSystemDefaultDevice(), d.supportsRaytracing, let q = d.makeCommandQueue() else { throw Fail("this Mac cannot trace rays") }; dev = d; queue = q
    let l = try d.makeLibrary(source: source, options: nil); func p(_ n: String) throws -> MTLComputePipelineState { try d.makeComputePipelineState(function: l.makeFunction(name: n)!) }; let tests = ["nearTest", "clearTest"].map { l.makeFunction(name: $0)! }, D = MTLComputePipelineDescriptor(), L = MTLLinkedFunctions(); L.functions = tests; D.computeFunction = l.makeFunction(name: "trace")!; D.linkedFunctions = L; trace = try d.makeComputePipelineState(descriptor: D, options: [], reflection: nil)
    let T = trace; gaps = tests.map { f in let q = MTLIntersectionFunctionTableDescriptor(); q.functionCount = 1; let t = T.makeIntersectionFunctionTable(descriptor: q)!; t.setFunction(T.functionHandle(function: f)!, index: 0); return t }; average = try p("average"); carry = try p("carry"); develop = try p("develop")
    oidn = oidnNewDevice(OIDN_DEVICE_TYPE_METAL); oidnCommitDevice(oidn); try check()
  }
  func check() throws { var m: UnsafePointer<CChar>?; if oidnGetDeviceError(oidn, &m) != OIDN_ERROR_NONE { throw Fail("denoiser: " + (m.map { String(cString: $0) } ?? "failed")) } }
  func run(_ f: (MTLCommandBuffer) -> Void) throws { let c = queue.makeCommandBuffer()!; f(c); c.commit(); c.waitUntilCompleted(); gpu += c.gpuEndTime - c.gpuStartTime; if let e = c.error { throw Fail("graphics: \(e.localizedDescription)") } }

  func load(_ j: [String: Any], _ bin: Data) throws {
    accel = nil; bufs = []; texs = []; sceneId = ""; canvases = []
    func buf(_ k: String) throws -> MTLBuffer { guard let r = j[k] as? [Int], r[0] >= 0, r[1] >= 0, r[0] + r[1] <= bin.count else { throw Fail("bad scene: \(k)") }; let b = dev.makeBuffer(length: max(r[1], 256), options: .storageModeShared)!; bin.withUnsafeBytes { p in if r[1] > 0 { memcpy(b.contents(), p.baseAddress! + r[0], r[1]) } }; return b }
    let names = ["pos", "nor", "uv", "tone", "idx", "tm", "mats", "portals", "luv", "alpha"]; bufs = try names.map(buf); guard let tris = j["tris"] as? Int, let op = j["opaque"] as? Int, let np = j["portalCount"] as? Int, tris > 0 else { throw Fail("the scene is empty") }; opaque = op; portals = np
    var geo: [MTLAccelerationStructureTriangleGeometryDescriptor] = []; for (from, n, solid) in [(0, op, true), (op, tris - op, false)] { let g = MTLAccelerationStructureTriangleGeometryDescriptor(); g.vertexBuffer = bufs[0]; g.vertexStride = 12; g.vertexFormat = .float3; g.indexBuffer = bufs[4]; g.indexType = .uint32; g.indexBufferOffset = n > 0 ? from * 12 : 0; g.triangleCount = n; g.opaque = solid; g.allowDuplicateIntersectionFunctionInvocation = false; geo.append(g) }
    func build(_ g: [MTLAccelerationStructureTriangleGeometryDescriptor]) throws -> MTLAccelerationStructure { let D = MTLPrimitiveAccelerationStructureDescriptor(); D.geometryDescriptors = g; let z = dev.accelerationStructureSizes(descriptor: D), a = dev.makeAccelerationStructure(size: z.accelerationStructureSize)!, s = dev.makeBuffer(length: z.buildScratchBufferSize, options: .storageModePrivate)!; try run { c in let e = c.makeAccelerationStructureCommandEncoder()!; e.build(accelerationStructure: a, descriptor: D, scratchBuffer: s, scratchBufferOffset: 0); e.endEncoding() }; return a }
    accel = try build(geo); var solid = UInt32(op); let count = dev.makeBuffer(bytes: &solid, length: 4, options: .storageModeShared)!; for t in gaps { for (i, b) in [bufs[4], bufs[2], bufs[5], bufs[6], bufs[9], bufs[0], count].enumerated() { t.setBuffer(b, offset: 0, index: i) } }; held = count
    for t in j["textures"] as? [[Int]] ?? [] { let (w, h, at, srgb) = (t[0], t[1], t[2], t[3]); guard texs.count < most else { throw Fail("this house has more than \(most) different surface pictures") }; guard at + w * h * 4 <= bin.count else { throw Fail("bad texture") }; let q = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: srgb == 1 ? .rgba8Unorm_srgb : .rgba8Unorm, width: w, height: h, mipmapped: true); q.usage = [.shaderRead]; let x = dev.makeTexture(descriptor: q)!; bin.withUnsafeBytes { p in x.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: p.baseAddress! + at, bytesPerRow: w * 4) }; texs.append(x) }
    if !texs.isEmpty { try run { c in let e = c.makeBlitCommandEncoder()!; for t in texs where t.mipmapLevelCount > 1 { e.generateMipmaps(for: t) }; e.endEncoding() } }
    sceneId = j["id"] as? String ?? "scene"
  }

  // the live view's soft light, a small picture that changes with the time of day
  func light(_ j: [String: Any], _ bin: Data) throws { guard let w = j["w"] as? Int, let h = j["h"] as? Int, w > 0, h > 0, w <= 8192, h <= 8192, bin.count == w * h * 8 else { throw Fail("bad light") }; let q = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba16Float, width: w, height: h, mipmapped: false), t = dev.makeTexture(descriptor: q)!; bin.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 8) }; soft = t; softId = j["id"] as? String ?? ""; for c in canvases { c.view = "" } }

  func canvas(_ W: Int, _ H: Int) throws -> Canvas {
    if let i = canvases.firstIndex(where: { $0.w == W && $0.h == H }) { let c = canvases.remove(at: i); canvases.append(c); return c }; while canvases.count > 1 { canvases.removeFirst() }; let c = Canvas(dev, oidn, W, H); canvases.append(c); try check(); return c
  }
  func grid(_ c: MTLCommandBuffer, _ p: MTLComputePipelineState, _ size: MTLSize, _ f: (MTLComputeCommandEncoder) -> Void) { let e = c.makeComputeCommandEncoder()!; e.setComputePipelineState(p); f(e); e.dispatchThreads(size, threadsPerThreadgroup: size.height > 1 ? MTLSize(width: 8, height: 8, depth: 1) : MTLSize(width: 64, height: 1, depth: 1)); e.endEncoding() }
  func traceInto(_ c: MTLCommandBuffer, _ out: [MTLBuffer], _ place: MTLBuffer, _ C: Cam, _ rows: Int) {
    var C = C; grid(c, trace, MTLSize(width: Int(C.n.x), height: rows, depth: 1)) { e in
      e.setAccelerationStructure(accel, bufferIndex: 0); for (i, t) in gaps.enumerated() { e.setIntersectionFunctionTable(t, bufferIndex: 13 + i * 2) }; e.useResources([bufs[9], held!], usage: .read); for (i, b) in bufs.prefix(9).enumerated() { e.setBuffer(b, offset: 0, index: i < 8 ? i + 1 : 14) }
      e.setTexture(soft, index: most); e.setBytes(&C, length: MemoryLayout<Cam>.stride, index: 9); for (i, b) in out.enumerated() { e.setBuffer(b, offset: 0, index: 10 + i) }; e.setBuffer(place, offset: 0, index: 16); for i in 0..<most { e.setTexture(texs.isEmpty ? nil : texs[min(i, texs.count - 1)], index: i) }
    }
  }

  func render(_ j: [String: Any]) throws -> ([String: Any], Data) {
    guard accel != nil else { throw Fail("no scene yet") }; func v(_ k: String) throws -> SIMD4<Float> { guard let a = j[k] as? [Double], a.count >= 3 else { throw Fail("missing \(k)") }; return SIMD4(Float(a[0]), Float(a[1]), Float(a[2]), a.count > 3 ? Float(a[3]) : 0) }
    let live = j["live"] as? Bool == true; guard let W = j["width"] as? Int, let H = j["height"] as? Int, W >= 16, H >= 16, W <= 2048, H <= 2048, let want = live ? 1 : j["samples"] as? Int, want > 0, want <= 8192 else { throw Fail("bad size") }
    var C = Cam(); C.pos = try v("pos"); C.right = try v("right"); C.up = try v("up"); C.fwd = try v("fwd"); C.sunDir = try v("sunDir"); C.sunE = try v("sun"); C.sky = try v("sky"); C.sky.z = soft != nil && j["light"] as? String == softId ? 1 : 0; if C.sky.z > 0 { C.leafSky = try v("leafSky"); C.leafGround = try v("leafGround") }
    C.m = SIMD4(UInt32(portals), UInt32(opaque), UInt32(j["bounces"] as? Int ?? (live ? 4 : 10)), 0); let c = try canvas(W, H), inside = j["inside"] as? Bool == true, t0 = Date(); gpu = 0; if spare == nil { spare = dev.makeBuffer(length: 256, options: .storageModeShared) }
    if live {
      if c.light.isEmpty { func b() -> MTLBuffer { dev.makeBuffer(length: W * H * 16, options: .storageModePrivate)! }; for _ in 0..<2 { c.light.append(b()); c.place.append(b()); c.skin.append(b()) } }
      frame += 1; C.sky.w = 1; C.n = SIMD4(UInt32(W), UInt32(H), UInt32(frame % 65536), 1); let era = "\(sceneId) \(softId) \(C.sunDir) \(C.sky.z)", fresh = c.last == nil || j["fresh"] as? Bool == true, old = c.turn, new = 1 - old; var T = Then(); if let l = c.last { T.pos = l.pos; T.right = l.right; T.up = l.up; T.fwd = l.fwd }; T.n = SIMD4(UInt32(W), UInt32(H), fresh ? 0 : 1, c.era == era ? 24 : 3)
      C.sky.w = 40 / max(0.5, eye?.w ?? 1) // nothing far brighter than white is worth its sparkle
      try run { traceInto($0, c.means, c.place[new], C, H) }; let t1 = Date(); c.tune(OIDN_QUALITY_FAST); oidnExecuteFilter(c.filter); try check(); let t2 = Date()
      try run { b in grid(b, carry, MTLSize(width: W, height: H, depth: 1)) { e in for (i, q) in [c.clean, c.means[1], c.means[2], c.place[new], c.light[old], c.place[old], c.light[new], c.sums[0]].enumerated() { e.setBuffer(q, offset: 0, index: i) }; e.setBytes(&T, length: MemoryLayout<Then>.stride, index: 8); e.setBuffer(c.skin[old], offset: 0, index: 9); e.setBuffer(c.skin[new], offset: 0, index: 10) } }
      c.turn = new; c.last = C; c.era = era; c.view = ""; c.done = 0; var K = meter(c.sums[0], W, H, inside, Double(C.sunDir.y)); if let e = j["exposure"] as? Double, e > 0 { K.w = Float(e); eye?.w = K.w }; eye = eye == nil || fresh ? K : eye! + (K - eye!) * 0.15; return try picture(c, soften: true, c.sums[0], eye!, 0.85, ["samples": 1], t0, t1, t2)
    }
    let id = "\(sceneId) \(C)"; if id != c.view { c.view = id; c.done = 0 }
    while c.done < want {
      // short batches, and strips of the picture when even one sample takes long, so the rest of the computer stays smooth
      let n = min(want - c.done, max(1, min(16, c.rate > 0 ? Int(c.rate * 0.05) : 1))), strips = c.rate > 0 ? max(1, min(16, Int((Double(n) / c.rate / 0.05).rounded(.up)))) : 8, tall = (H + strips - 1) / strips; C.n = SIMD4(UInt32(W), UInt32(H), UInt32(c.done), UInt32(n)); let t = Date()
      for y in stride(from: 0, to: H, by: tall) { C.m.w = UInt32(y); try run { traceInto($0, c.sums, spare, C, min(tall, H - y)) } }
      c.done += n; c.rate = Double(n) / max(0.0005, Date().timeIntervalSince(t)); if c.done < want, let b = j["budgetMs"] as? Int, Date().timeIntervalSince(t0) * 1000 > Double(b) { return (["samples": c.done], Data()) }
    }
    let t1 = Date(); var k = 1 / Float(c.done); try run { b in for i in 0..<3 { grid(b, average, MTLSize(width: W * H, height: 1, depth: 1)) { e in e.setBuffer(c.sums[i], offset: 0, index: 0); e.setBuffer(c.means[i], offset: 0, index: 1); e.setBytes(&k, length: 4, index: 2) } } }
    let raw = j["raw"] as? Bool == true; if !raw { c.tune(c.done < 24 ? OIDN_QUALITY_BALANCED : OIDN_QUALITY_HIGH); oidnExecuteFilter(c.filter); try check() }; let img = raw ? c.means[0] : c.clean, t2 = Date()
    // brightness and white balance by the same rule as the live view (meter() in app/scene-sky.js), which the user likes: set by the time of day, hardly by the view. Change both together
    var K = meter(img, W, H, inside, Double(C.sunDir.y)); if let e = j["exposure"] as? Double, e > 0 { K.w = Float(e); eye?.w = K.w }; eye = K; return try picture(c, img, K, 0.93, ["samples": c.done], t0, t1, t2)
  }
  func picture(_ c: Canvas, soften: Bool = false, _ img: MTLBuffer, _ look: SIMD4<Float>, _ quality: Double, _ more: [String: Any], _ t0: Date, _ t1: Date, _ t2: Date) throws -> ([String: Any], Data) {
    let W = c.w, H = c.h, chip = gpu; var K = look; try run { b in grid(b, develop, MTLSize(width: W * H, height: 1, depth: 1)) { e in e.setBuffer(img, offset: 0, index: 0); e.setBuffer(c.px, offset: 0, index: 1); e.setBytes(&K, length: 16, index: 2); var z = soften ? SIMD2(UInt32(W), UInt32(H)) : SIMD2(0, 0); e.setBytes(&z, length: 8, index: 3) } }
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!, g = CGContext(data: c.px.contents(), width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: cs, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!, out = NSMutableData(), D = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(D, g.makeImage()!, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary); CGImageDestinationFinalize(D)
    let ms = { (a: Date, b: Date) in Int(b.timeIntervalSince(a) * 1000) }; return (more.merging(["traceMs": ms(t0, t1), "gpuMs": Int(chip * 1000), "denoiseMs": ms(t1, t2), "packMs": ms(t2, Date()), "exposure": [Double(K.w), Double(K.x), Double(K.y), Double(K.z)]]) { a, _ in a }, out as Data)
  }
  func balance(_ c: [Double], _ p: Double) -> [Double] { // the same as in app/shading.js
    func at(_ p: Double) -> [Double] { let g = c.map { pow($0, -p) }, n = g[0] * 0.21 + g[1] * 0.72 + g[2] * 0.07; return g.map { $0 / n } }
    func ok(_ g: [Double]) -> Bool { g.allSatisfy { $0 >= 0.7 && $0 <= 1.6 } && g[1] <= g[0] * 1.3 }
    if ok(at(p)) { return at(p) }; var a = 0.0, b = p; for _ in 0..<12 { let m = (a + b) / 2; if ok(at(m)) { a = m } else { b = m } }; return at(a)
  }
  func meter(_ b: MTLBuffer, _ w: Int, _ h: Int, _ inside: Bool, _ up: Double) -> SIMD4<Float> {
    let p = b.contents().assumingMemoryBound(to: Float.self); var s = 0.0, tw = 0.0, c = [0.0, 0.0, 0.0]; for y in 0..<30 { for x in 0..<48 { var m = [0.0, 0.0, 0.0]; for a in 0..<4 { for d in 0..<4 { let i = ((y * 4 + a) * h / 120 * w + (x * 4 + d) * w / 192) * 3; for k in 0..<3 { m[k] += Double(p[i + k]) / 16 } } }; let l = m[0] * 0.21 + m[1] * 0.72 + m[2] * 0.07, q = 1.2 - hypot(Double(x) / 24 - 1, Double(y) / 15 - 1) * 0.6; if !(l >= 0) { continue }; s += log(l + 0.002) * q; tw += q; for k in 0..<3 { c[k] += m[k] / (l + 0.02) * q } } }
    let g = balance(c.map { max(0.2, $0 / tw) }, inside ? 0.55 : 0.12), q = min(1, max(0, (0.05 - up) / 0.2)), night = q * q * (3 - 2 * q), e0 = inside ? 11.0 : 2.0, m0 = inside ? 0.02 : 0.07, x = e0 * pow(17 / e0, night) * pow(min(5, max(0.2, exp(s / tw) / (m0 * pow(0.0045 / m0, night)))), -0.12), f = g.map { Float($0) }; return SIMD4(f[0], f[1], f[2], Float(x))
  }
}

signal(SIGPIPE, SIG_IGN); var R: Renderer?
while let head = readAll(8) {
  let a = Int(head.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: 0, as: UInt32.self) }), b = Int(head.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: 4, as: UInt32.self) }); guard let t = readAll(a), let bin = b > 0 ? readAll(b) : Data() else { break }
  autoreleasepool { do {
    guard let j = try JSONSerialization.jsonObject(with: t) as? [String: Any] else { throw Fail("bad message") }; if R == nil { R = try Renderer(String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)) }
    if j["scene"] != nil { let t = Date(); try R!.load(j["scene"] as! [String: Any], bin); answer(["ok": true, "ms": Int(Date().timeIntervalSince(t) * 1000)]) } else if let l = j["light"] as? [String: Any] { try R!.light(l, bin); answer(["ok": true]) } else { let (o, d) = try R!.render(j); answer(o, d) }
  } catch let e as Fail { answer(["error": e.text]) } catch { answer(["error": "\(error)"]) } }
}
