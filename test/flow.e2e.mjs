// The whole flow in a real browser with a real MCP client: node test/flow.e2e.mjs [folder for screenshots]
import { chromium } from 'playwright';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'node:assert/strict';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'hm-')),
  PORT = '5199',
  env = { ...process.env, PORT },
  title = 'E2E flow check',
  dir = path.join(root, 'houses/e2e-flow-check');
if (fs.existsSync(dir)) throw new Error(`${dir} already exists; remove it first`);
const step = t => console.log('ok  ' + t),
  save = (n, r) => {
    const i = r.content.find(c => c.type === 'image');
    assert.ok(i, `${n}: ${r.content[0].text}`);
    fs.writeFileSync(path.join(out, n + '.jpg'), Buffer.from(i.data, 'base64'));
    return r.content.find(c => c.type === 'text').text;
  };
const mcp = new Client({ name: 'e2e', version: '1' });
await mcp.connect(
  new StdioClientTransport({ command: 'node', args: ['server/mcp.mjs'], cwd: root, env }),
);
const call = (name, args = {}) => mcp.callTool({ name, arguments: args }),
  hook = () => execFileSync('node', ['server/hook.mjs'], { cwd: root, env }).toString();
const br = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] });
try {
  assert.equal((await mcp.listTools()).tools.length, 7);
  assert.match((await call('look')).content[0].text, /No viewer page is open/);
  step('MCP starts the server and says when no page is open');
  // a 20 x 14 ft plan at 1/4 inch to the foot: 18 points per foot, outside corner at (100, 400)
  const k = 18,
    X = x => 100 + x * k,
    Y = y => 400 - y * k,
    R = (x0, y0, x1, y1) =>
      `<rect x="${X(x0)}" y="${Y(y1)}" width="${(x1 - x0) * k}" height="${(y1 - y0) * k}"/>`,
    pg = await br.newPage();
  await pg.setContent(
    `<style>@page{size:612pt 500pt;margin:0}body{margin:0}</style><svg width="612pt" height="500pt" viewBox="0 0 612 500"><g fill="#222">${R(0, 0, 3, 0.5)}${R(6, 0, 20, 0.5)}${R(0, 13.5, 6, 14)}${R(12, 13.5, 20, 14)}${R(0, 0.5, 0.5, 13.5)}${R(19.5, 0.5, 20, 13.5)}</g><g stroke="#222" fill="none"><path d="M${X(3)} ${Y(0.25)} L${X(3)} ${Y(3.25)} A54 54 0 0 1 ${X(6)} ${Y(0.25)}"/><path d="M${X(6)} ${Y(13.75)}H${X(12)}"/><path d="M${X(0)} ${Y(-2)}H${X(20)}"/></g><text x="${X(9)}" y="${Y(-1.7)}" font-size="10">20'-0"</text><text x="${X(8)}" y="${Y(7)}" font-size="12">STUDIO</text></svg>`,
  );
  const pdf = await pg.pdf({ preferCSSPageSize: true, printBackground: true });
  await pg.close();
  const p = await br.newPage({ viewport: { width: 1400, height: 850 } }),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.setDefaultTimeout(6000);
  process.on('exit', code => {
    if (code && errs.length) console.log('page errors: ' + errs.join(' | '));
  });
  await p.goto(`http://localhost:${PORT}`);
  await p.fill('#newname', title);
  await p.click('text=Create');
  await p.waitForSelector('#empty:not([hidden])');
  await p.screenshot({ path: path.join(out, '1-empty.png') });
  await p.setInputFiles('#file', {
    name: 'floor plan.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  });
  await p.waitForFunction(() => __hm.V.d && __hm.V.base);
  await p.waitForTimeout(500);
  assert.match(hook(), /Nothing is modelled yet\. Reference files: "floor plan\.pdf"/);
  step('created a house, added a PDF, hook reports it');
  await p.click('#scale');
  const c = await p.locator('#sheet').boundingBox(),
    at = q =>
      p.evaluate(([x, y]) => {
        const v = __hm.V.v;
        return [(x - v.x) * v.k, (y - v.y) * v.k];
      }, q);
  for (const q of [
    [X(0), Y(-2)],
    [X(20), Y(-2)],
  ]) {
    const [x, y] = await at(q);
    await p.mouse.click(c.x + x, c.y + y);
  }
  await p.fill('#len', `20' 0"`);
  await p.screenshot({ path: path.join(out, '2-scale.png') });
  await p.press('#len', 'Enter');
  await p.waitForFunction(() => __hm.V.sheet?.ptPerFt);
  const sheets = () => JSON.parse(fs.readFileSync(path.join(dir, 'sheets.json'))),
    key = 'floor plan.pdf#1';
  assert.ok(Math.abs(sheets()[key].ptPerFt - 18) < 0.15, JSON.stringify(sheets()));
  step(`set the scale by clicking: ${sheets()[key].ptPerFt} points per foot (true value 18)`);
  const saved = () => sheets()[key]?.notes || [],
    until = async (f, m) => {
      for (let i = 0; i < 40; i++) {
        if (f()) return;
        await p.waitForTimeout(50);
      }
      assert.fail(`${m}: ${JSON.stringify(sheets())}`);
    },
    near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1,
    on = async q => {
      const [x, y] = await at(q);
      return [c.x + x, c.y + y];
    };
  const spot = [X(4.5), Y(0.25)],
    spot2 = [X(9), Y(13.75)];
  await p.click('#addnote');
  await p.mouse.click(...(await on(spot)));
  await p.keyboard.type('This door is new');
  await p.screenshot({ path: path.join(out, '3-typing.png') });
  await p.keyboard.press('Enter');
  await until(() => saved().length === 1, 'first note');
  assert.ok(near(saved()[0].at, spot));
  assert.ok(sheets()[key].ptPerFt);
  await p.keyboard.press('n');
  await p.mouse.click(...(await on(spot2)));
  await p.keyboard.type('Sill is 2 ft, and the window has a thin black frame');
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  await until(() => saved().length === 2, 'note saved on leaving the window');
  step('click drops an arrowhead, typing attaches a note; leaving the window saves it');
  const label = i =>
    p.evaluate(i => {
      const h = __hm.V.hits[i];
      return [h.x + 12, h.y + 12, ...h.tip];
    }, i);
  let l = await label(0);
  await p.mouse.move(c.x + l[0], c.y + l[1]);
  await p.mouse.down();
  await p.mouse.move(c.x + l[0] + 60, c.y + l[1] - 90, { steps: 5 });
  await p.mouse.up();
  await until(() => saved()[0].off[1] < -30, 'label drag');
  assert.ok(near(saved()[0].at, spot));
  l = await label(1);
  await p.mouse.move(c.x + l[2], c.y + l[3]);
  await p.mouse.down();
  await p.mouse.move(c.x + l[2] + 30, c.y + l[3], { steps: 5 });
  await p.mouse.up();
  await until(() => saved()[1].at[0] > spot2[0] + 5, 'arrowhead drag');
  l = await label(0);
  await p.mouse.click(c.x + l[0], c.y + l[1]);
  await p.fill('#etext', 'This door is new.\nIt swings in');
  await p.keyboard.press('Enter');
  await until(() => /swings in/.test(saved()[0].text), 'edit');
  await p.click('#addnote');
  await p.mouse.click(...(await on([X(15), Y(5)])));
  await p.keyboard.type('oops');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  assert.equal(saved().length, 2);
  step('notes drag, edit and cancel');
  await p.waitForTimeout(300);
  assert.match(hook(), /1\. at \[.*This door is new/);
  const vt = save('3-pins', await call('view_sheet', { file: 'floor plan.pdf' }));
  assert.match(vt, /numbered arrows.*1\. at \[.*2\. at \[.*Sill is 2 ft/s);
  save('3-look', await call('look'));
  await p.screenshot({ path: path.join(out, '3-note.png') });
  await p.reload();
  await p.waitForFunction(() => window.__hm?.V?.hits?.length === 2);
  await p.click('#notes button >> nth=1');
  await p.click('#edel');
  await until(() => saved().length === 1, 'delete');
  step('notes reach Claude, survive a reload, and delete');
  {
    // rotation: a photo whose left third is red, and the PDF page with its note
    const png = Buffer.from(
        (
          await p.evaluate(() => {
            const c = document.createElement('canvas');
            c.width = 300;
            c.height = 200;
            const g = c.getContext('2d');
            g.fillStyle = '#00f';
            g.fillRect(0, 0, 300, 200);
            g.fillStyle = '#f00';
            g.fillRect(0, 0, 100, 200);
            return c.toDataURL('image/png');
          })
        ).split(',')[1],
        'base64',
      ),
      ph = 'photo.png#1',
      f0 = path.join(dir, 'reference/photo.png');
    await p.setInputFiles('#file', { name: 'photo.png', mimeType: 'image/png', buffer: png });
    await p.click('#files button:has-text("photo.png")');
    await p.waitForFunction(() => __hm.V.file === 'photo.png' && __hm.V.base);
    await p.click('#addnote');
    await p.mouse.click(...(await on([50, 40])));
    await p.keyboard.type('red part');
    await p.click('#rotate');
    await p.waitForFunction(
      () =>
        __hm.V.turn === 90 && __hm.V.size[0] === 200 && !document.getElementById('rotate').disabled,
    );
    assert.ok(near(sheets()[ph].notes[0].at, [160, 50]), JSON.stringify(sheets()[ph]));
    const px = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const c = __hm.V.base,
            s = c.width / __hm.V.size[0];
          return [...c.getContext('2d').getImageData(x * s, y * s, 1, 1).data].slice(0, 3);
        },
        [x, y],
      );
    await p.waitForFunction(() => __hm.V.base.height > __hm.V.base.width);
    assert.deepEqual(await px(100, 50), [255, 0, 0]);
    assert.deepEqual(await px(100, 200), [0, 0, 255]);
    assert.match(
      save('3-turned', await call('view_sheet', { file: 'photo.png' })),
      /page size 200 x 300.*"turn":90/s,
    );
    await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(out, '3-turned.png') });
    for (const t of [180, 270, 0]) {
      await p.click('#rotate');
      await p.waitForFunction(
        t => __hm.V.turn === t && !document.getElementById('rotate').disabled,
        t,
      );
    }
    assert.ok(near(sheets()[ph].notes[0].at, [50, 40]));
    assert.equal(sheets()[ph].turn, undefined);
    assert.ok(fs.readFileSync(f0).equals(png));
    // CAD and 3D files: drawn when possible, otherwise kept
    const cube =
        'v 0 0 0\nv 10 0 0\nv 10 0 20\nv 0 0 20\nv 0 5 0\nv 10 5 0\nv 10 5 20\nv 0 5 20\nf 1 2 3 4\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n',
      stl =
        'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 1\nvertex 4 0 1\nvertex 0 3 2\nendloop\nendfacet\nendsolid a\n',
      info3 = re =>
        p.waitForFunction(
          r => new RegExp(r).test(document.getElementById('cadinfo').textContent),
          re,
        ),
      add3 = (name, text) =>
        p.setInputFiles('#file', {
          name,
          mimeType: 'application/octet-stream',
          buffer: Buffer.from(text),
        }),
      pick = n => p.click(`#files button:has-text("${n}")`);
    await add3('cube.obj', cube);
    await pick('cube.obj');
    await info3('^10 × 20, 5 high');
    assert.ok(
      (await p.isVisible('#cad')) &&
        !(await p.isVisible('#sheet')) &&
        !(await p.isVisible('#addnote')) &&
        !(await p.isVisible('#draw')),
    );
    assert.match(
      save('3-cube', await call('view_sheet', { file: 'cube.obj' })),
      /a 3D file.*10 × 20, 5 high/s,
    );
    await p.waitForTimeout(200);
    assert.match(hook(), /Looking at "cube\.obj"/);
    await add3('roof.stl', stl);
    await pick('roof.stl');
    await info3('^4 × 3, 1 high');
    await add3('old.dwg', 'x');
    await pick('old.dwg');
    await p.waitForSelector('#kept:not([hidden])');
    assert.ok(!(await p.isVisible('#cad')));
    assert.match(await p.getAttribute('#kept a', 'href'), /old\.dwg$/);
    await add3('broken.3dm', 'not rhino');
    await pick('broken.3dm');
    await p.waitForFunction(() =>
      /Could not open broken\.3dm/.test(document.getElementById('status').textContent),
    );
    await pick('photo.png');
    await p.waitForFunction(() => __hm.V.file === 'photo.png' && __hm.V.base);
    assert.ok(
      (await p.isVisible('#sheet')) &&
        (await p.isVisible('#addnote')) &&
        !(await p.isVisible('#cad')),
    );
    for (const f of ['cube.obj', 'roof.stl', 'old.dwg', 'broken.3dm'])
      fs.rmSync(path.join(dir, 'reference', f));
    console.log('ok 3D files are drawn, others are kept');
    // renaming: notes, mentions and the open page come along; clashes are refused
    const nm = path.join(dir, 'NOTES.md'),
      was = fs.readFileSync(nm, 'utf8'),
      notes0 = sheets()[ph].notes,
      ren = async t => {
        await p.dblclick('#files button[aria-current=true]');
        await p.fill('#files form input', t);
        await p.click('#files form .primary');
      };
    fs.writeFileSync(nm, was + '\nSee `reference/photo.png` and `my photo.png`.\n');
    await p.waitForTimeout(500);
    await ren('Street front.png');
    await p.waitForFunction(() => __hm.V.file === 'Street front.png');
    assert.ok(fs.existsSync(path.join(dir, 'reference/Street front.png')) && !fs.existsSync(f0));
    assert.deepEqual(sheets()['Street front.png#1'].notes, notes0);
    assert.equal(sheets()[ph], undefined);
    assert.match(fs.readFileSync(nm, 'utf8'), /`reference\/Street front\.png` and `my photo\.png`/);
    await p.waitForTimeout(600);
    assert.ok(await p.isVisible('#sheet'));
    assert.equal(await p.locator('#notes button').count(), notes0.length);
    await ren('../../oops');
    await p.waitForFunction(() => /oops\.png$/.test(__hm.V.file));
    assert.ok(fs.readdirSync(path.join(dir, 'reference')).some(f => /oops\.png$/.test(f)));
    await ren('photo');
    await p.waitForFunction(() => __hm.V.file === 'photo.png');
    assert.ok(fs.readFileSync(f0).equals(png));
    fs.copyFileSync(f0, path.join(dir, 'reference/taken.png'));
    await p.waitForSelector('#files button:has-text("taken.png")');
    await ren('taken');
    await p.waitForFunction(() =>
      /already a file/.test(document.getElementById('status').textContent),
    );
    {
      const i = errs.findIndex(e => /409/.test(e));
      assert.ok(i >= 0);
      errs.splice(i, 1);
    }
    await p.click('#files form button:has-text("Cancel")');
    assert.ok(fs.existsSync(f0));
    fs.rmSync(path.join(dir, 'reference/taken.png'));
    {
      const gf = path.join(dir, 'files.json'),
        groups = () => JSON.parse(fs.readFileSync(gf, 'utf8'));
      await p.dblclick('#files button[aria-current=true]');
      await p.selectOption('#files form select', 'Site photos');
      await p.click('#files form .primary');
      await p.waitForSelector(
        '#files .group:has(summary:text-is("Site photos")) button:has-text("photo.png")',
      );
      assert.deepEqual(groups(), { 'photo.png': 'Site photos' });
      assert.ok(
        await p.isVisible(
          '#files .group:has(summary:text-is("Not sorted yet")) button:has-text("floor plan.pdf")',
        ),
      );
      await ren('yard');
      await p.waitForFunction(() => __hm.V.file === 'yard.png');
      assert.deepEqual(groups(), { 'yard.png': 'Site photos' });
      await ren('photo');
      await p.waitForFunction(() => __hm.V.file === 'photo.png');
      const bad = b =>
        fetch(`http://localhost:${PORT}/api/group`, {
          method: 'POST',
          body: JSON.stringify({ house: path.basename(dir), ...b }),
        });
      assert.equal((await bad({ file: '../house.js', group: 'Plans' })).status, 400);
      fs.rmSync(gf);
      await p.waitForFunction(() => !document.querySelector('#files details'));
      console.log('ok  files can be sorted into groups');
    }
    fs.mkdirSync(path.join(dir, 'working'));
    fs.copyFileSync(f0, path.join(dir, 'working/overlay.png'));
    await p.click('#files summary');
    await p.click('#files details button:has-text("overlay.png")');
    await p.waitForFunction(() => __hm.V.file === 'working/overlay.png' && __hm.V.base);
    await ren('first overlay');
    await p.waitForFunction(() => __hm.V.file === 'working/first overlay.png');
    assert.ok(fs.existsSync(path.join(dir, 'working/first overlay.png')));
    assert.match(
      save('3-working', await call('view_sheet', { file: 'working/first overlay.png' })),
      /page size 300 x 200/,
    );
    fs.rmSync(path.join(dir, 'working'), { recursive: true });
    await p.waitForFunction(() => !document.querySelector('#files details'));
    fs.writeFileSync(nm, was);
    console.log('ok  files can be renamed, working pictures are listed');
    await p.click('#files button:has-text("floor plan.pdf")');
    await p.waitForFunction(() => __hm.V.file === 'floor plan.pdf' && __hm.V.base);
    await p.click('#rotate');
    await p.waitForFunction(
      () => __hm.V.turn === 90 && !document.getElementById('rotate').disabled,
    );
    const g = JSON.parse(
      (
        await call('sheet_geometry', {
          house: 'e2e-flow-check',
          file: 'floor plan.pdf',
          minLength: 19,
        })
      ).content[0].text,
    );
    assert.ok(g.size[0] < g.size[1]);
    assert.ok(
      g.lines.length && g.lines.every(l => Math.abs(l[0] - l[2]) < 0.1),
      JSON.stringify(g.lines),
    );
    step('rotate turns photos and PDF pages with their notes, and leaves the file alone');
  }
  save(
    '3-sheet',
    await call('view_sheet', { file: 'floor plan.pdf', region: [80, 120, 480, 460] }),
  );
  fs.writeFileSync(
    path.join(dir, 'sheets.json'),
    JSON.stringify({ [key]: { kind: 'plan', level: 'main', ptPerFt: 18, origin: [100, 400] } }),
  );
  const g = JSON.parse(
    (
      await call('sheet_geometry', {
        house: 'e2e-flow-check',
        file: 'floor plan.pdf',
        minLength: 1,
      })
    ).content[0].text,
  );
  assert.match(g.units, /feet/);
  assert.ok(
    g.lines.some(
      l =>
        (Math.abs(l[0]) < 0.01 && Math.abs(l[2] - 20) < 0.01) ||
        (Math.abs(l[2]) < 0.01 && Math.abs(l[0] - 20) < 0.01),
    ),
    JSON.stringify(g.lines.slice(0, 5)),
  );
  assert.ok(g.text.some(t => /STUDIO/.test(t[0])));
  assert.ok(g.arcCount > 0);
  step('read exact lines, door swing and text in feet');
  const code = w =>
    `export default ({ house, level, wall, window, door, room, roof, option, box }) => {\n  house({ title: '${title}' });\n  level('main', { z: 0, ceiling: 9 });\n  wall('south', { from: [0.25, 0.25], to: [19.75, 0.25], thick: 0.5 });\n  wall('east', { from: [19.75, 0.25], to: [19.75, 13.75], thick: 0.5 });\n  wall('north', { from: [19.75, 13.75], to: [0.25, 13.75], thick: 0.5 });\n  wall('west', { from: [0.25, 13.75], to: [0.25, 0.25], thick: 0.5 });\n  door('front', { in: 'south', at: 2.75, width: 3 });\n  window('back', { in: 'north', at: 7.75, width: ${w}, sill: 2, head: 8 });\n  room('studio', { name: 'Studio', rect: [0.25, 0.25, 19.75, 13.75] });\n  roof('main', { type: 'shed', low: 'top', rect: [0, 0, 20, 14], z: 9, pitch: 1, overhang: 1 });\n  option('island', { short: { build: () => box({ id: 'island', x: [8, 11], y: [6, 8], z: [0, 3], mat: 'oak' }) }, long: { build: () => box({ id: 'island', x: [6, 13], y: [6, 8], z: [0, 3], mat: 'stone' }) } });\n};\n`;
  fs.writeFileSync(path.join(dir, 'house.js'), code(6));
  console.log(
    '    ' +
      save('4-compare', await call('compare_to_plan', { file: 'floor plan.pdf' }))
        .split('\n')[0]
        .slice(0, 120),
  );
  assert.match(
    (await call('check_model', { house: 'e2e-flow-check' })).content[0].text,
    /no warnings/,
  );
  await p.waitForFunction(() => !document.querySelector('[data-mode=walk]').disabled);
  step('model appeared without a reload and overlays the plan');
  await p.click('[data-mode=walk]');
  await call('show_me', { object: 'window back' });
  await p.waitForTimeout(300);
  await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  await p.waitForTimeout(400);
  const h = hook();
  assert.match(h, /Selected .*houses\/e2e-flow-check\/house\.js:\d+/, h);
  step('click selects; hook: ' + h.match(/Selected.*/)[0].slice(0, 150));
  await p.click('#draw');
  await p.mouse.move(c.x + 500, c.y + 300);
  await p.mouse.down();
  for (const [x, y] of [
    [650, 260],
    [720, 380],
    [600, 470],
    [500, 300],
  ])
    await p.mouse.move(c.x + x, c.y + y, { steps: 6 });
  await p.mouse.up();
  await p.click('#draw');
  await p.waitForTimeout(250);
  const t = save('5-look', await call('look'));
  assert.match(t, /drawn 1 mark/);
  await p.screenshot({ path: path.join(out, '5-page.png') });
  step('look includes the drawing');
  {
    const drawing = () =>
      p.evaluate(() => document.getElementById('stage').classList.contains('draw'));
    await p.click('#draw');
    assert.match(
      await p.evaluate(() => getComputedStyle(document.getElementById('ink')).cursor),
      /^url\(.*\) 10 10, crosshair$/,
    );
    await p.mouse.move(c.x + 300, c.y + 300);
    await p.mouse.down();
    await p.mouse.move(c.x + 400, c.y + 350, { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(250);
    assert.match(save('5-two', await call('look')), /drawn 2 mark/);
    await p.keyboard.press('Meta+z');
    await p.waitForTimeout(250);
    assert.match(save('5-undo', await call('look')), /drawn 1 mark/);
    assert.ok(await drawing(), 'undo keeps drawing on');
    await p.click('#clear');
    assert.ok(!(await drawing()), 'clearing stops drawing');
    assert.ok(!(await p.isVisible('#clear')));
    step('undo takes back one line, clearing leaves drawing');
  }
  {
    const cam = await p.evaluate(() => {
      const S = __hm.S,
        k = [[...S.pos], S.yaw, S.pitch];
      S.place([10, -30, 5.3], [10, 0, 12]);
      return k;
    });
    await p.waitForTimeout(300);
    const px = (x, y) => [c.x + c.width * x, c.y + c.height * y],
      red = (x, y) =>
        p.evaluate(
          ([x, y]) => {
            const c = document.getElementById('ink'),
              d = c.getContext('2d').getImageData(c.width * x - 6, c.height * y - 6, 12, 12).data;
            let n = 0;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++;
            return n;
          },
          [x, y],
        );
    assert.equal(await p.evaluate(() => __hm.S.pick(0, 0.8)), null);
    await p.click('#draw');
    await p.mouse.move(...px(0.4, 0.1));
    await p.mouse.down();
    await p.mouse.move(...px(0.6, 0.1), { steps: 8 });
    await p.mouse.move(...px(0.5, 0.75), { steps: 12 });
    await p.mouse.up();
    await p.click('#draw');
    await p.waitForTimeout(250);
    assert.ok(
      (await red(0.5, 0.1)) > 5 && (await red(0.55, 0.425)) > 5,
      'the line shows in the sky',
    );
    assert.match(save('5-sky', await call('look')), /the sky/);
    await p.evaluate(([a, y, q]) => {
      const S = __hm.S;
      S.pos = a;
      S.yaw = y;
      S.pitch = q;
      S.dirty = true;
    }, cam);
    step('drawing works on the sky');
  }
  fs.writeFileSync(path.join(dir, 'house.js'), code(3));
  const w = Date.now();
  await call('look');
  assert.equal(await p.evaluate(() => __hm.model.openings.find(o => o.id === 'back').width), 3);
  step(
    `an edit shows in the next look (${Date.now() - w} ms, marks kept: ${await p.evaluate(() => !document.getElementById('clear').hidden)})`,
  );
  fs.writeFileSync(path.join(dir, 'house.js'), code('undefinedThing'));
  assert.match(save('6-broken', await call('look')), /DOES NOT BUILD.*undefinedThing/s);
  fs.writeFileSync(path.join(dir, 'house.js'), code(6));
  step('a broken edit is reported and the last good model stays');
  await p.click('#options >> text=long');
  await p.waitForFunction(() => __hm.model.options[0].chosen === 'long');
  await p.keyboard.press('f');
  await p.waitForFunction(() => __hm.model.options[0].chosen === 'short');
  step('options switch, F flips back');
  {
    const df = path.join(dir, 'decisions.json'),
      lab = await p.textContent('#options .alts button[aria-pressed=true]');
    await p.click('#options .away');
    await p.waitForFunction(
      () => __hm.model.options[0].decided && !document.querySelector('#options .pick'),
    );
    const d = Object.values(JSON.parse(fs.readFileSync(df, 'utf8')))[0];
    assert.equal(d.chosen, 'short');
    assert.equal(d.label, lab);
    assert.equal(d.others.length, 1);
    await p.keyboard.press('f');
    await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => __hm.model.options[0].chosen), 'short');
    await p.reload();
    await p.waitForFunction(() => window.__hm?.model?.options[0]?.decided);
    assert.equal(await p.locator('#options .pick').count(), 0);
    assert.ok(!/Options showing/.test(hook()));
    fs.rmSync(df);
    await p.waitForFunction(
      () => document.querySelector('#options .pick') && !__hm.model.options[0].decided,
    );
    step('a choice can be put away, and comes back when its decision is removed');
  }
  {
    const pf = path.join(dir, 'placed.json'),
      list = () => (fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, 'utf8')) : []),
      v = await p.locator('#view').boundingBox(),
      to = (x, y) => [v.x + v.width * x, v.y + v.height * y],
      built = f => p.waitForFunction(f);
    await p.evaluate(() => __hm.S.place([10, -14, 5.3], [10, -6, 0]));
    await p.click('#libbtn');
    await p.waitForFunction(() => {
      const l = [...document.querySelectorAll('#assets img')];
      return l.length >= 7 && l.every(i => i.naturalWidth > 100);
    });
    await p.click('[data-asset=column-cactus]');
    await p.mouse.move(...to(0.4, 0.6));
    await p.waitForFunction(() => __hm.S.preview?.visible);
    await p.keyboard.press('r');
    await p.screenshot({ path: path.join(out, '6-library.png') });
    await p.mouse.click(...to(0.4, 0.6));
    await built(() => __hm.model.parts.some(p => p.id === 'Column cactus 1') && !__hm.S.preview);
    let [q] = list();
    assert.equal(q.turn, 15);
    assert.ok(Math.abs(q.at[0] - 9) < 2 && q.at[1] < 0, JSON.stringify(q));
    assert.match(hook(), /Selected .*asset "Column cactus 1"/);
    await p.click('#libx');
    await p.click('#selbar >> text=Move');
    await p.mouse.move(...to(0.6, 0.6));
    await p.mouse.click(...to(0.6, 0.6));
    await built(() => __hm.model.placed[0]?.at[0] > 10);
    assert.equal(list().length, 1);
    await p.click('#selbar >> text=Turn');
    await p.click('#selbar >> text=Turn');
    await built(() => __hm.model.placed[0]?.turn === 45);
    await p.click('#selbar >> text=Move');
    await p.keyboard.press('Escape');
    assert.ok(await p.evaluate(() => !__hm.S.preview && !__hm.S.away));
    q = list()[0];
    await p.evaluate(() => {
      __hm.S.select({
        part: __hm.model.parts.find(p => p.id === 'Column cactus 1'),
        at: [0, 0, 0],
      });
    });
    await p.click('[data-mode=overview]');
    await p.click('[data-mode=walk]');
    await p.click('#selbar >> text=Remove');
    await built(() => !__hm.model.placed.length);
    await p.click('text=Put it back');
    await built(() => __hm.model.placed.length === 1);
    assert.deepEqual(list()[0], q);
    const post = b =>
      fetch(`http://localhost:${PORT}/api/place`, {
        method: 'POST',
        body: JSON.stringify({ house: path.basename(dir), ...b }),
      });
    assert.equal(
      (await post({ item: { name: 'x', asset: '../x', at: [0, 0], z: 0 } })).status,
      400,
    );
    assert.equal(
      (await post({ item: { name: 'x', asset: 'red-agave', at: [0, 'a'], z: 0 } })).status,
      400,
    );
    fs.rmSync(pf);
    await built(() => !__hm.model.placed.length);
    step('the library: something put in, moved, turned, taken away and put back');
  }
  {
    const rf = path.join(dir, 'reminders.json'),
      list = () => JSON.parse(fs.readFileSync(rf, 'utf8')),
      n = () => p.locator('#remlist > ul > li').count(),
      before = await p.evaluate(() => {
        window.__m = __hm.model;
      });
    fs.writeFileSync(
      rf,
      JSON.stringify([
        { id: 'a', for: 'Builder', text: 'Check the beam', detail: 'It is thin' },
        { id: 'b', for: 'Engineer', text: 'Size the post' },
      ]),
    );
    await p.waitForSelector('#remcount:text-is("2")');
    assert.ok(await p.isHidden('#remlist'));
    await p.click('#reminders > summary');
    assert.ok(await p.isVisible('#remlist'));
    assert.equal(await n(), 2);
    await p.screenshot({ path: path.join(out, '6-reminders.png') });
    await p.check('#remlist li:has-text("Check the beam") input');
    await p.waitForSelector('#remcount:text-is("1")');
    assert.ok(list()[0].done);
    await p.click('#remlist summary');
    await p.uncheck('#remlist details input');
    await p.waitForSelector('#remcount:text-is("2")');
    assert.ok(!list()[0].done);
    await p.click('[aria-label="Remove for good: Size the post"]');
    await p.waitForSelector('#remcount:text-is("1")');
    assert.ok(list()[1].dismissed);
    await p.click('#status >> text=Undo');
    await p.waitForSelector('#remcount:text-is("2")');
    assert.ok(!list()[1].dismissed);
    await p.fill('#remtext', 'Ask about paint');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#remcount:text-is("3")');
    assert.deepEqual(list()[2], { id: 'mine-1', for: 'My own', text: 'Ask about paint' });
    assert.ok(await p.isHidden('#files'));
    await p.click('[data-mode=sheets]');
    assert.ok((await p.isHidden('#reminders')) && (await p.isVisible('#files')));
    await p.click('[data-mode=walk]');
    {
      const w = () => p.evaluate(() => document.getElementById('view').clientWidth),
        w0 = await w();
      await p.click('#sidebtn');
      assert.ok((await p.isHidden('#side')) && (await w()) > w0);
      await p.click('#sidebtn');
      assert.ok((await p.isVisible('#reminders')) && (await w()) === w0);
    }
    assert.ok(await p.evaluate(() => window.__m === __hm.model), 'the model is not built again');
    const post = b =>
      fetch(`http://localhost:${PORT}/api/remind`, {
        method: 'POST',
        body: JSON.stringify({ house: path.basename(dir), ...b }),
      });
    assert.equal((await post({ id: 'zz', to: 'done' })).status, 400);
    assert.equal((await post({ id: 'a', to: 'x' })).status, 400);
    assert.equal((await post({ text: ' ' })).status, 400);
    step('reminders: listed, checked off, opened again, taken away, undone and added');
  }
  const cam = await p.evaluate(() => JSON.stringify(__hm.S.pos));
  save('7-render', await call('render_from', { eye: [-14, -18, 13], target: [10, 7, 4] }));
  assert.equal(await p.evaluate(() => JSON.stringify(__hm.S.pos)), cam);
  step('render_from leaves the camera alone');
  if (fs.existsSync(path.join(root, 'render/bin/photo'))) {
    // photo quality: Claude's picture agrees with the live one, the user's sharpens when standing still and keeps going, smaller, while moving
    const at = { eye: [-14, -18, 13], target: [10, 7, 4] },
      bright = async r =>
        p.evaluate(
          async d => {
            const i = new Image();
            i.src = 'data:image/jpeg;base64,' + d;
            await i.decode();
            const c = document.createElement('canvas');
            c.width = c.height = 8;
            const g = c.getContext('2d');
            g.drawImage(i, 0, 0, 8, 8);
            const x = g.getImageData(0, 0, 8, 8).data;
            return [...x].filter((_, k) => k % 4 === 1);
          },
          r.content.find(c => c.type === 'image').data,
        ),
      ph = await call('render_from', { ...at, photo: true });
    assert.match(save('7-photo', ph), /Photo quality/);
    const a = await bright(ph),
      b = await bright(await call('render_from', at));
    assert.ok(
      a.reduce((s, v, k) => s + Math.abs(v - b[k]), 0) / 64 < 45,
      `photo and live view differ: ${a} / ${b}`,
    );
    {
      const w = () => p.evaluate(() => document.getElementById('view').clientWidth),
        w0 = await w();
      await p.click('#clean');
      assert(
        (await p.isHidden('header')) &&
          (await p.isHidden('#side')) &&
          (await p.isHidden('#tools')) &&
          (await w()) > w0,
        'clean view',
      );
      await p.waitForFunction(
        () => getComputedStyle(document.getElementById('dock')).opacity === '0',
      );
      await p.keyboard.press('h');
      assert((await p.isVisible('header')) && (await w()) === w0, 'controls come back');
      step('the eye button hides the controls and H brings them back');
    }
    {
      const z = () => p.evaluate(() => __hm.S.pos[2]);
      await p.evaluate(() => __hm.S.place([-14, -18, 5.3], [10, 7, 4]));
      await p.waitForTimeout(500);
      const z0 = await z();
      await p.focus('#view');
      await p.keyboard.down('Space');
      await p.waitForFunction(z => __hm.S.pos[2] > z + 4, z0);
      await p.keyboard.up('Space');
      await p.waitForFunction(z => Math.abs(__hm.S.pos[2] - z) < 0.02, z0);
      step('Space rises and letting go sinks back to the ground');
    }
    await p.click('#photobtn');
    await p.waitForSelector('#photo:not([hidden])', { timeout: 20000 });
    await p.focus('#view');
    await p.waitForFunction(() => document.getElementById('photo').width > 1100, null, {
      timeout: 20000,
    });
    await p.keyboard.down('ArrowLeft');
    await p.waitForFunction(() => document.getElementById('photo').width <= 1120 && __hm.S.covered);
    await p.keyboard.up('ArrowLeft');
    await p.waitForFunction(
      () => document.getElementById('photobtn').title === 'Lifelike light: refining…',
      null,
      { timeout: 20000 },
    );
    await p.keyboard.press('p');
    await p.waitForSelector('#photo', { state: 'hidden' });
    step('photo quality');
  }
  const bad = await fetch(`http://localhost:${PORT}/api/houses`, {
    method: 'POST',
    headers: { origin: 'http://evil.example' },
    body: '{}',
  });
  assert.equal(bad.status, 403);
  for (const u of [
    '/houses/..%2f..%2fpackage.json',
    '/app/../package.json',
    '/houses/%2e%2e/package.json',
  ])
    assert.equal((await fetch(`http://localhost:${PORT}${u}`)).status, 404);
  step('other sites and path tricks are refused');
  await p.goto(`http://localhost:${PORT}/#sample`);
  await p.waitForFunction(
    () => window.__hm?.model?.rooms.length === 2 && !document.getElementById('view').hidden,
  );
  await p.waitForTimeout(700);
  await p.screenshot({ path: path.join(out, '8-sample.png') });
  save('9-sample-out', await call('render_from', { eye: [-12, -20, 14], target: [12, 8, 4] }));
  save('10-bath', await call('render_from', { room: 'bath' }));
  await p.click('[data-mode=overview]');
  await p.waitForTimeout(400);
  await p.screenshot({ path: path.join(out, '11-overview.png') });
  assert.deepEqual(
    errs.filter(e => !/undefinedThing/.test(e)),
    [],
  );
  step('no page errors');
  console.log('screenshots in ' + out);
} finally {
  await br.close();
  await mcp.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
