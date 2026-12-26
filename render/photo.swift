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

struct Cam { var pos = SIMD4<Float>(), right = SIMD4<Float>(), up = SIMD4<Float>(), fwd = SIMD4<Float>(), sunDir = SIMD4<Float>(), sunE = SIMD4<Float>(), sky = SIMD4<Float>(), n = SIMD4<UInt32>(), m = SIMD4<UInt32>() }

final class Renderer {
  let dev: MTLDevice, queue: MTLCommandQueue, trace: MTLComputePipelineState, average: MTLComputePipelineState, develop: MTLComputePipelineState, oidn: OIDNDevice
  var accel: MTLAccelerationStructure?, thin: MTLAccelerationStructure!, bufs: [MTLBuffer] = [], texs: [MTLTexture] = [], opaque = 0, portals = 0, sceneId = ""
  var w = 0, h = 0, sums: [MTLBuffer] = [], means: [MTLBuffer] = [], clean: MTLBuffer!, px: MTLBuffer!, filter: OIDNFilter?, filterBufs: [OIDNBuffer] = [], done = 0, view = "", rate = 0.0 // samples a second, to size the batches
  init(_ source: String) throws {
    guard let d = MTLCreateSystemDefaultDevice(), d.supportsRaytracing, let q = d.makeCommandQueue() else { throw Fail("this Mac cannot trace rays") }; dev = d; queue = q
    let l = try d.makeLibrary(source: source, options: nil); func p(_ n: String) throws -> MTLComputePipelineState { try d.makeComputePipelineState(function: l.makeFunction(name: n)!) }; trace = try p("trace"); average = try p("average"); develop = try p("develop")
    oidn = oidnNewDevice(OIDN_DEVICE_TYPE_METAL); oidnCommitDevice(oidn); try check()
  }
  func check() throws { var m: UnsafePointer<CChar>?; if oidnGetDeviceError(oidn, &m) != OIDN_ERROR_NONE { throw Fail("denoiser: " + (m.map { String(cString: $0) } ?? "failed")) } }
  func run(_ f: (MTLCommandBuffer) -> Void) throws { let c = queue.makeCommandBuffer()!; f(c); c.commit(); c.waitUntilCompleted(); if let e = c.error { throw Fail("graphics: \(e.localizedDescription)") } }

  func load(_ j: [String: Any], _ bin: Data) throws {
    accel = nil; thin = nil; bufs = []; texs = []; view = ""; sceneId = ""
    func buf(_ k: String) throws -> MTLBuffer { guard let r = j[k] as? [Int], r[0] >= 0, r[1] >= 0, r[0] + r[1] <= bin.count else { throw Fail("bad scene: \(k)") }; let b = dev.makeBuffer(length: max(r[1], 256), options: .storageModeShared)!; bin.withUnsafeBytes { p in if r[1] > 0 { memcpy(b.contents(), p.baseAddress! + r[0], r[1]) } }; return b }
    let names = ["pos", "nor", "uv", "tone", "idx", "tm", "mats", "portals"]; bufs = try names.map(buf); guard let tris = j["tris"] as? Int, let op = j["opaque"] as? Int, let np = j["portalCount"] as? Int, tris > 0 else { throw Fail("the scene is empty") }; opaque = op; portals = np
    var geo: [MTLAccelerationStructureTriangleGeometryDescriptor] = []; for (from, n, solid) in [(0, op, true), (op, tris - op, false)] { let g = MTLAccelerationStructureTriangleGeometryDescriptor(); g.vertexBuffer = bufs[0]; g.vertexStride = 12; g.vertexFormat = .float3; g.indexBuffer = bufs[4]; g.indexType = .uint32; g.indexBufferOffset = n > 0 ? from * 12 : 0; g.triangleCount = n; g.opaque = solid; g.allowDuplicateIntersectionFunctionInvocation = false; geo.append(g) }
    func build(_ g: [MTLAccelerationStructureTriangleGeometryDescriptor]) throws -> MTLAccelerationStructure { let D = MTLPrimitiveAccelerationStructureDescriptor(); D.geometryDescriptors = g; let z = dev.accelerationStructureSizes(descriptor: D), a = dev.makeAccelerationStructure(size: z.accelerationStructureSize)!, s = dev.makeBuffer(length: z.buildScratchBufferSize, options: .storageModePrivate)!; try run { c in let e = c.makeAccelerationStructureCommandEncoder()!; e.build(accelerationStructure: a, descriptor: D, scratchBuffer: s, scratchBufferOffset: 0); e.endEncoding() }; return a }
    accel = try build(geo); thin = try build([geo[1]]) // everything, and the glass and leaves by themselves for shadow rays
    for t in j["textures"] as? [[Int]] ?? [] { let (w, h, at, srgb) = (t[0], t[1], t[2], t[3]); guard at + w * h * 4 <= bin.count, texs.count < 48 else { throw Fail("bad texture") }; let q = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: srgb == 1 ? .rgba8Unorm_srgb : .rgba8Unorm, width: w, height: h, mipmapped: true); q.usage = [.shaderRead]; let x = dev.makeTexture(descriptor: q)!; bin.withUnsafeBytes { p in x.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: p.baseAddress! + at, bytesPerRow: w * 4) }; texs.append(x) }
    if !texs.isEmpty { try run { c in let e = c.makeBlitCommandEncoder()!; for t in texs where t.mipmapLevelCount > 1 { e.generateMipmaps(for: t) }; e.endEncoding() } }
    sceneId = j["id"] as? String ?? "scene"
  }

  func size(_ W: Int, _ H: Int) throws {
    if W == w && H == h { return }; for b in filterBufs { oidnReleaseBuffer(b) }; if let f = filter { oidnReleaseFilter(f) }; filterBufs = []; w = W; h = H; let n = W * H * 12; func b(_ n: Int) -> MTLBuffer { dev.makeBuffer(length: n, options: .storageModeShared)! }
    sums = (0..<3).map { _ in b(n) }; means = (0..<3).map { _ in b(n) }; clean = b(n); px = b(W * H * 4); let f = oidnNewFilter(oidn, "RT")!; filter = f
    for (k, m) in zip(["color", "albedo", "normal", "output"], means + [clean!]) { let o = oidnNewSharedBufferFromMetal(oidn, m)!; filterBufs.append(o); oidnSetFilterImage(f, k, o, OIDN_FORMAT_FLOAT3, W, H, 0, 0, 0) }; oidnSetFilterBool(f, "hdr", true); try check()
  }

  func render(_ j: [String: Any]) throws -> ([String: Any], Data) {
    guard let accel else { throw Fail("no scene yet") }; func v(_ k: String) throws -> SIMD4<Float> { guard let a = j[k] as? [Double], a.count >= 3 else { throw Fail("missing \(k)") }; return SIMD4(Float(a[0]), Float(a[1]), Float(a[2]), a.count > 3 ? Float(a[3]) : 0) }
    guard let W = j["width"] as? Int, let H = j["height"] as? Int, W >= 16, H >= 16, W <= 2048, H <= 2048, let want = j["samples"] as? Int, want > 0, want <= 8192 else { throw Fail("bad size") }
    var C = Cam(); C.pos = try v("pos"); C.right = try v("right"); C.up = try v("up"); C.fwd = try v("fwd"); C.sunDir = try v("sunDir"); C.sunE = try v("sun"); C.sky = try v("sky"); C.m = SIMD4(UInt32(portals), UInt32(opaque), UInt32(j["bounces"] as? Int ?? 10), 0)
    let id = "\(sceneId) \(W) \(H) \(C)"; if id != view { view = id; done = 0 }; try size(W, H); let t0 = Date()
    while done < want {
      // short batches, and strips of the picture when even one sample takes long, so the rest of the computer stays smooth
      let n = min(want - done, max(1, min(16, rate > 0 ? Int(rate * 0.05) : 1))), strips = rate > 0 ? max(1, min(16, Int((Double(n) / rate / 0.05).rounded(.up)))) : 8, tall = (H + strips - 1) / strips; C.n = SIMD4(UInt32(W), UInt32(H), UInt32(done), UInt32(n)); let t = Date()
      for y in stride(from: 0, to: H, by: tall) { C.m.w = UInt32(y); try run { c in let e = c.makeComputeCommandEncoder()!; e.setComputePipelineState(trace); e.setAccelerationStructure(accel, bufferIndex: 0); e.setAccelerationStructure(thin, bufferIndex: 13); for (i, b) in bufs.enumerated() { e.setBuffer(b, offset: 0, index: i + 1) }; e.setBytes(&C, length: MemoryLayout<Cam>.stride, index: 9); for (i, b) in sums.enumerated() { e.setBuffer(b, offset: 0, index: 10 + i) }; for i in 0..<48 { e.setTexture(texs.isEmpty ? nil : texs[min(i, texs.count - 1)], index: i) }; e.dispatchThreads(MTLSize(width: W, height: min(tall, H - y), depth: 1), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1)); e.endEncoding() } }
      done += n; rate = Double(n) / max(0.0005, Date().timeIntervalSince(t)); if done < want, let b = j["budgetMs"] as? Int, Date().timeIntervalSince(t0) * 1000 > Double(b) { return (["samples": done], Data()) }
    }
    let t1 = Date(); var k = 1 / Float(done); try run { c in let e = c.makeComputeCommandEncoder()!; e.setComputePipelineState(average); for i in 0..<3 { e.setBuffer(sums[i], offset: 0, index: 0); e.setBuffer(means[i], offset: 0, index: 1); e.setBytes(&k, length: 4, index: 2); e.dispatchThreads(MTLSize(width: W * H, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 64, height: 1, depth: 1)) }; e.endEncoding() }
    let raw = j["raw"] as? Bool == true; if !raw { oidnSetFilterInt(filter, "quality", Int32((done < 24 ? OIDN_QUALITY_BALANCED : OIDN_QUALITY_HIGH).rawValue)); oidnSetFilterInt(filter, "maxMemoryMB", 1200); oidnCommitFilter(filter); oidnExecuteFilter(filter); try check() }; let img = raw ? means[0] : clean!, t2 = Date()
    // brightness and white balance, measured much as the live view does it (meter() in app/scene.js), but dim rooms are brought up further, as a camera would
    var K = SIMD4<Float>(1, 1, 1, 1); if let e = j["exposure"] as? [Double], e.count == 4 { K = SIMD4(Float(e[1]), Float(e[2]), Float(e[3]), Float(e[0])) } else { K = meter(img, j["inside"] as? Bool == true) }
    try run { c in let e = c.makeComputeCommandEncoder()!; e.setComputePipelineState(develop); e.setBuffer(img, offset: 0, index: 0); e.setBuffer(px, offset: 0, index: 1); e.setBytes(&K, length: 16, index: 2); e.dispatchThreads(MTLSize(width: W * H, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 64, height: 1, depth: 1)); e.endEncoding() }
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!, g = CGContext(data: px.contents(), width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: cs, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!, out = NSMutableData(), D = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(D, g.makeImage()!, [kCGImageDestinationLossyCompressionQuality: 0.93] as CFDictionary); CGImageDestinationFinalize(D)
    let ms = { (a: Date, b: Date) in Int(b.timeIntervalSince(a) * 1000) }; return (["samples": done, "traceMs": ms(t0, t1), "denoiseMs": ms(t1, t2), "exposure": [Double(K.w), Double(K.x), Double(K.y), Double(K.z)]], out as Data)
  }
  func meter(_ b: MTLBuffer, _ inside: Bool) -> SIMD4<Float> {
    let p = b.contents().assumingMemoryBound(to: Float.self); var s = 0.0, tw = 0.0, c = [0.0, 0.0, 0.0]; for y in 0..<30 { for x in 0..<48 { var m = [0.0, 0.0, 0.0]; for a in 0..<4 { for d in 0..<4 { let i = ((y * 4 + a) * h / 120 * w + (x * 4 + d) * w / 192) * 3; for k in 0..<3 { m[k] += Double(p[i + k]) / 16 } } }; let l = m[0] * 0.21 + m[1] * 0.72 + m[2] * 0.07, q = 1.2 - hypot(Double(x) / 24 - 1, Double(y) / 15 - 1) * 0.6; if !(l >= 0) { continue }; s += log(l + 0.002) * q; tw += q; for k in 0..<3 { c[k] += m[k] / (l + 0.02) * q } } }
    let g = c.map { pow(max(0.2, $0 / tw), inside ? -0.55 : -0.12) }, n = g[0] * 0.21 + g[1] * 0.72 + g[2] * 0.07, e = max(inside ? 0.008 : 0.03, exp(s / tw)), x = inside ? 0.45 / pow(e, 0.93) : 0.46 / pow(e, 0.55), f = g.map { Float(min(1.7, max(0.6, $0 / n))) }; return SIMD4(f[0], f[1], f[2], Float(x))
  }
}

signal(SIGPIPE, SIG_IGN); var R: Renderer?
while let head = readAll(8) {
  let a = Int(head.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: 0, as: UInt32.self) }), b = Int(head.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: 4, as: UInt32.self) }); guard let t = readAll(a), let bin = b > 0 ? readAll(b) : Data() else { break }
  autoreleasepool { do {
    guard let j = try JSONSerialization.jsonObject(with: t) as? [String: Any] else { throw Fail("bad message") }; if R == nil { R = try Renderer(String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)) }
    if j["scene"] != nil { let t = Date(); try R!.load(j["scene"] as! [String: Any], bin); answer(["ok": true, "ms": Int(Date().timeIntervalSince(t) * 1000)]) } else { let (o, d) = try R!.render(j); answer(o, d) }
  } catch let e as Fail { answer(["error": e.text]) } catch { answer(["error": "\(error)"]) } }
}
