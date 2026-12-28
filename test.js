// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'read', 'calc', 'figure', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

// ---------- reading ----------
const file = (name, s) => Read.file(name, (typeof s === 'string' ? new TextEncoder().encode(s) : s).buffer).spectra;
const why = (name, s) => { try { file(name, s); } catch (e) { return e.message; } return null; };
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test('text: common exports', () => {
  const cary = file('cary.csv', 'Blank,,Dye 1,,\nWavelength (nm),Abs,Wavelength (nm),Abs,\n400,0.1,400,0.5,\n399,0.2,399,0.6,\n398,0.2,398,0.7,\n397,,397,0.8,\n\nBlank\nCollection Time: 1,2\n');
  assert.deepEqual(cary.map((s) => [s.name, s.xUnit, s.yUnit, s.guessed]), [['Blank', 'nm', 'A', false], ['Dye 1', 'nm', 'A', false]]);
  assert.deepEqual([cary[1].x, cary[1].y], [[397, 398, 399, 400], [0.8, 0.7, 0.6, 0.5]]);
  const excel = file('x.csv', '\uFEFFGolflengte (nm);Monster A;Monster B\r\n200,5;0,1;0,2\r\n201;0,3;0,2\r\n202;0,1;OVER\r\n203;0,1;0,4\r\n');
  assert.deepEqual(excel.map((s) => [s.name, s.xUnit]), [['Monster A', 'nm'], ['Monster B', 'nm']]);
  assert.deepEqual([excel[1].x[0], excel[1].y], [200.5, [0.2, 0.2, null, 0.4]]);
  assert.deepEqual(file('p.csv', 'Wavenumber (cm-1),Fibre 1 (%T)\n4000,99\n3999,98\n3998,97\n').map((s) => [s.name, s.xUnit, s.yUnit]), [['Fibre 1', 'cm-1', '%T']]);
  const bare = file('a.dpt', '3997.8,0.1\n3995,0.2\n3990,0.1\n')[0];
  assert.deepEqual([bare.name, bare.xUnit, bare.guessed, bare.x[0]], ['a', 'cm-1', true, 3990]);
  assert.equal(file('n.tsv', 'Date\t1/2/2026\nWavelength (nm)\t10mm Absorbance\n220,0\t1,234\n220,5\t1,2\n221\t1\n')[0].name, 'n');
  assert.equal(file('i.csv', 'No,Wavelength,Abs\n1,300,.1\n2,301,.2\n3,302,.3\n')[0].x[0], 300);
});
test('files that cannot be read give a reason, never a wrong spectrum', () => {
  assert.equal(why('a.csv', '200,0,123\n201,0,124\n202,0,031\n'), 'errComma');
  assert.equal(why('a.txt', 'hello'), 'errNoData');
  assert.equal(why('a.xlsx', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])), 'errExcel');
  assert.equal(why('a.bin', new Uint8Array(50)), 'errFormat');
  assert.equal(why('a.dx', '##TITLE=x\n##DATA TYPE=MASS SPECTRUM\n##XYDATA=(XY..XY)\n1,2\n2,3\n3,4\n##END='), 'errOther');
  assert.equal(why('a.spa', new TextEncoder().encode('Spectral Data File' + '\0'.repeat(400))), 'errBroken');
  for (const k of [...read('read.js').matchAll(/'(err\w+|warn[A-Z]\w+)'/g)]) assert.ok(k[1] in TEXT.nl, k[1]);
});
const dx = (body, extra = '') => `##TITLE=test\n##JCAMP-DX=4.24\n##DATA TYPE=INFRARED SPECTRUM\n##XUNITS=1/CM\n##YUNITS=TRANSMITTANCE\n##XFACTOR=1\n##YFACTOR=0.01\n##FIRSTX=400\n##LASTX=407\n##NPOINTS=8\n${extra}##XYDATA=(X++(Y..Y))\n${body}\n##END=\n`;
test('JCAMP-DX: plain, packed, squeezed, difference and duplicate forms give the same spectrum', () => {
  const y = [10, 12, 12, 12, 9, -3, -3, 5].map((v) => v / 100);
  for (const body of ['400 10 12 12 12\n404 9 -3 -3 5', '400+10+12+12+12\n404+9-3-3+5', '400A0A2A2A2\n404IccE', '400A0A2U\n404IcTE', '400A0K%T\n403A2lj2%Q']) {
    const s = file('t.dx', dx(body))[0];
    s.y.forEach((v, i) => close(v, y[i]));
    assert.deepEqual([s.x[0], s.x[7], s.xUnit, s.yUnit, s.warn], [400, 407, 'cm-1', 'T', null], body);
  }
  assert.equal(file('t.dx', dx('400A0K%T\n403A3lj2%Q'))[0].warn, 'warnCheck');
  const cut = file('t.dx', dx('400 10 12 12 12').replace('LASTX=407', 'LASTX=500'))[0];
  assert.equal(cut.warn, 'warnPoints');
  assert.equal(file('t.dx', dx('400 10 12\n402 12 12\n404 9 -3').replace('LASTX=407', 'LASTX=500'))[0].warn, 'warnHeader');
});
function bytes(n, fill) { const b = new Uint8Array(n), v = new DataView(b.buffer); fill(v, (at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); }, b); return b; }
test('binary files, built here from the known layout', () => {
  const spa = bytes(700, (v, str, b) => { str(0, 'Spectral Data File'); str(30, 'Polymer'); b[304] = 2; v.setUint32(306, 400, true); b[320] = 3; v.setUint32(322, 600, true); v.setUint32(326, 16, true); v.setUint32(404, 4, true); b[408] = 1; b[412] = 16; v.setFloat32(416, 4000, true); v.setFloat32(420, 1000, true); [99, 50, 60, 70].forEach((q, i) => v.setFloat32(600 + 4 * i, q, true)); });
  let s = file('a.spa', spa)[0];
  assert.deepEqual([s.name, s.xUnit, s.yUnit, s.x, s.y], ['Polymer', 'cm-1', '%T', [1000, 2000, 3000, 4000], [70, 60, 50, 99]]);
  const spc = bytes(560, (v, str, b) => { b[1] = 0x4b; b[3] = 128; v.setUint32(4, 4, true); v.setFloat64(8, 200, true); v.setFloat64(16, 203, true); v.setUint32(24, 1, true); b[28] = 3; b[29] = 2; [1, 2, 3, 2].forEach((q, i) => v.setFloat32(544 + 4 * i, q, true)); });
  s = file('a.spc', spc)[0];
  assert.deepEqual([s.xUnit, s.yUnit, s.x, s.y], ['nm', 'A', [200, 201, 202, 203], [1, 2, 3, 2]]);
  const opus = (max) => bytes(900, (v, str, b) => {
    b.set([0x0a, 0x0a, 0xfe, 0xfe]);
    [[15, 16, 700, 4], [31, 16, 520, 30]].forEach(([type, ch, at, size], i) => { b[24 + 12 * i] = type; b[25 + 12 * i] = ch; v.setInt32(28 + 12 * i, size, true); v.setInt32(32 + 12 * i, at, true); });
    let p = 520;
    for (const [k, q] of [['NPT', 4], ['FXV', 4000.5], ['LXV', 1000.5], ['MXY', max]]) { str(p, k); const int = k === 'NPT'; v.setUint16(p + 4, int ? 0 : 1, true); v.setUint16(p + 6, int ? 2 : 4, true); if (int) v.setInt32(p + 8, q, true); else v.setFloat64(p + 8, q, true); p += int ? 12 : 16; }
    str(p, 'END');
    [0.1, 0.5, 0.25, 0.1].forEach((q, i) => v.setFloat32(700 + 4 * i, q, true));
  });
  s = file('a.0', opus(0.5))[0];
  assert.deepEqual([s.xUnit, s.yUnit, s.x[0], s.x[3], s.y[2]], ['cm-1', 'A', 1000.5, 4000.5, 0.5]);
  assert.equal(why('a.0', opus(7)), 'errOther'); // values that do not match the stated maximum are refused
});

// ---------- calculating ----------
test('units: wavelength and wavenumber, transmittance and absorbance', () => {
  close(Calc.convertX(400, 'nm', 'cm-1'), 25000); close(Calc.convertX(4000, 'cm-1', 'um'), 2.5);
  close(Calc.convertY(10, '%T', 'A'), 1); close(Calc.convertY(0.1, 'T', 'A'), 1); close(Calc.convertY(2, 'A', '%T'), 1);
  assert.equal(Calc.convertY(0, '%T', 'A'), null);
  assert.ok(!Calc.canX('raman', 'nm') && !Calc.canY('%R', 'A'));
});
const plain = { xUnit: 'nm', yUnit: 'A', from: 0, to: 1e4, base: 'none', baseAt: null, norm: 'none', normAt: null };
const curve = (y, yUnit = 'A') => ({ x: y.map((_, i) => 300 + i), y, xUnit: 'nm', yUnit });
test('baseline and scaling', () => {
  const s = curve([1, 2, 5, 4, 5]);
  assert.deepEqual(Calc.process(s, { ...plain, base: 'min' }).y, [0, 1, 4, 3, 4]);
  assert.deepEqual(Calc.process(s, { ...plain, base: 'at', baseAt: 300.5 }).y, [-0.5, 0.5, 3.5, 2.5, 3.5]);
  assert.deepEqual(Calc.process(s, { ...plain, base: 'band' }).y, [0, 0, 2, 0, 0]);
  assert.deepEqual(Calc.process(s, { ...plain, norm: 'max' }).y, [0.2, 0.4, 1, 0.8, 1]);
  assert.deepEqual(Calc.process(s, { ...plain, norm: 'at', normAt: 301 }).y, [0.5, 1, 2.5, 2, 2.5]);
  assert.deepEqual(Calc.process(s, { ...plain, base: 'at', baseAt: 900 }).problems, ['base']);
  assert.deepEqual(Calc.process(curve([-1, -2, -1]), { ...plain, norm: 'max' }).problems, ['norm']);
  const T = Calc.process(curve([80, 40, 80], '%T'), { ...plain, yUnit: '%T', base: 'min', norm: 'max' }); // divided, and never scaled
  assert.deepEqual(T.y, [100, 50, 100]);
  assert.deepEqual(Calc.process(s, { ...plain, from: 301, to: 303 }).index, [1, 2, 3]);
});
test('baseline through chosen points, or only drawn', () => {
  const s = curve([1, 2, 5, 4, 5]), at = (basePoints, more) => Calc.process(s, { ...plain, base: 'points', basePoints, ...more });
  assert.deepEqual(at([303, 301]).y, [-1, 0, 2, 0, 1]); // line 2..4 between 301 and 303, level outside
  assert.deepEqual(at([]), Calc.process(s, plain));
  assert.deepEqual([at([301, 900]).problems, at([301, 900]).y], [['base'], s.y]);
  const seen = at([301, 303], { baseShow: true, norm: 'max' });
  assert.deepEqual([seen.y, seen.line], [[0.2, 0.4, 1, 0.8, 1], [0.4, 0.4, 0.6, 0.8, 0.8]]);
  const T = Calc.process(curve([80, 45, 100], '%T'), { ...plain, yUnit: '%T', base: 'points', basePoints: [300, 302] });
  assert.deepEqual(T.y, [100, 50, 100]);
});
test('difference spectrum: factor, points in between, gaps and the shared range', () => {
  const p = (x, y) => Calc.process({ x, y, xUnit: 'nm', yUnit: 'A' }, plain);
  const a = p([300, 301, 302, 303, 304], [1, 2, 3, 4, 5]), d = Calc.difference(a, p([301, 303, 305], [1, 3, 5]), 0.5);
  assert.deepEqual([d.x, d.y, d.index, d.between], [[301, 302, 303, 304], [1.5, 2, 2.5, 3], [1, 2, 3, 4], true]);
  const same = Calc.difference(a, a, 1);
  assert.deepEqual([same.y, same.between], [[0, 0, 0, 0, 0], false]);
  assert.deepEqual(Calc.difference(a, p([300, 301, 302, 303, 304], [1, null, 1, 1, 1]), 1).y, [0, null, 2, 3, 4]);
  assert.deepEqual(Calc.difference(a, p([400, 401], [1, 1]), 1).problems, ['outside']);
  // Peaks above zero and dips below zero both get a label, drawn on their own side.
  const y = Array.from({ length: 200 }, (_, i) => Math.exp(-((i - 60) ** 2) / 50) - Math.exp(-((i - 140) ** 2) / 50)), w = Calc.process(curve(y), plain);
  const peaks = Calc.choose(w, { down: false, both: true, auto: true, least: 0.1, most: 9, added: [], removed: [] });
  assert.deepEqual(peaks, [60, 140]);
  const valley = Calc.process(curve(y.map((v) => Math.abs(v) - 0.01)), plain);
  assert.deepEqual(Calc.choose(valley, { down: false, both: true, auto: true, least: 0.1, most: 9, added: [], removed: [] }), [60, 140]);
  const f = Figure.draw([{ ...w, diff: true, name: 'd', colour: '#123456', width: 1, dash: '', peaks }], { w: 160, h: 95, font: 9, from: 300, to: 499, yMin: null, yMax: null, reverse: false, down: false, stack: 0, showY: true, names: 'none', vertical: false, decimals: 0, grid: false, box: false, comma: true, xLabel: 'x', yLabel: 'y' });
  const box = (i) => f.hits.find((h) => h.i === i).box;
  assert.ok(box(60)[3] < f.toY(1) && box(140)[1] > f.toY(-1) && f.svg.includes('#8a8a8a'));
});
test('peaks: prominence, flat tops, dips, and labels set by hand', () => {
  const y = [0, 1, 0.5, 3, 3, 3, 1, 2, 0];
  assert.deepEqual(Calc.peaks(y), [{ i: 1, prominence: 0.5 }, { i: 4, prominence: 3 }, { i: 7, prominence: 1 }]);
  assert.deepEqual(Calc.peaks(y.map((v) => -v), true).map((p) => p.i), [1, 4, 7]);
  assert.deepEqual(Calc.peaks([0, 2, 1, 2, 0]).map((p) => p.prominence), [2, 1]); // equal heights: one main peak
  assert.deepEqual(Calc.peaks([0, 2, null, 2, 0]), []); // a peak beside a gap is not certain
  const wide = Array.from({ length: 40 }, (_, i) => (i === 10 ? 5 : i === 30 ? 2 : 0)), p = Calc.process(curve(wide), plain), set = { down: false, auto: true, least: 0.1, most: 9, added: [], removed: [] };
  assert.deepEqual(Calc.choose(p, set), [10, 30]);
  assert.deepEqual(Calc.choose(p, { ...set, most: 1 }), [10]);
  assert.deepEqual(Calc.choose(p, { ...set, removed: [10], added: [20] }), [20, 30]);
  assert.equal(Calc.snap(p, 312, 4, false), 10);
  assert.equal(Calc.snap({ x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5] }, 3, 1, false), 2); // a slope: the clicked place
});

// ---------- drawing ----------
const spectra = (e) => Read.paste(e.name, e.text).spectra;
function draw(list, more = {}) {
  const xUnit = list[0].xUnit, yUnit = list[0].yUnit, down = Calc.isDown(yUnit), from = list[0].x[0], to = list[0].x.at(-1);
  const curves = list.map((s) => { const p = Calc.process(s, { ...plain, xUnit, yUnit, from, to }); return { ...p, name: s.name, colour: '#123456', width: 1, dash: '', peaks: Calc.choose(p, { down, auto: true, least: 0.024, most: 10, added: [], removed: [] }) }; });
  return Figure.draw(curves, { w: 160, h: 95, font: 9, from, to, yMin: null, yMax: null, reverse: xUnit === 'cm-1', down, stack: 0, showY: true, names: 'above', vertical: down, decimals: 0, grid: false, box: false, comma: true, xLabel: 'x (cm⁻¹)', yLabel: 'y', ...more });
}
test('the figure: size, escaping, and labels that touch nothing', () => {
  for (const [list, more] of [[spectra(Example.uv)], [spectra(Example.ir)], [spectra(Example.ir), { stack: 1.1, names: 'end' }], [spectra(Example.ir), { w: 80, h: 65, font: 8 }]]) {
    const f = draw(list, more);
    assert.doesNotMatch(f.svg, /NaN|undefined|Infinity/);
    assert.ok(f.hits.length > 5);
    const boxes = f.hits.map((h) => h.box), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    boxes.forEach((a, i) => { boxes.slice(i + 1).forEach((b) => assert.ok(!hit(a, b), 'two labels overlap')); f.cover.forEach((c) => { for (let q = Math.ceil(a[0]); q < Math.floor(a[2]); q++) if (c[q]) assert.ok(c[q][0] >= a[3] || c[q][1] <= a[1], 'a label lies on a line'); }); });
  }
  const s = spectra(Example.uv).slice(0, 1);
  s[0].name = '<script>"&';
  const { svg } = draw(s);
  assert.match(svg, /width="160mm" height="95mm"/);
  assert.match(svg, /&lt;script&gt;&quot;&amp;/);
  assert.match(svg, /<tspan dy="-[\d.]+" font-size="[\d.]+">−1<\/tspan>/);
});
test('ticks and the resolution in a PNG', () => {
  assert.deepEqual(Calc.ticks(0, 1.2, 6), { step: 0.2, digits: 1, values: [0, 1, 2, 3, 4, 5, 6].map((k) => k * 0.2) });
  assert.equal(Calc.ticks(0, 0.1, 4).digits, 3);
  const out = Figure.withDpi(new Uint8Array(40), 300);
  assert.equal(new DataView(out.buffer).getUint32(41), 11811);
  assert.equal(new DataView(out.buffer).getUint32(50), 0x78a53f76); // the known checksum for 300 dpi
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
