'use strict';
// The screen. kit.js supplies $, el, t, num, download, onFiles, seal, recall, remember and start.
const COLOURS = ['#0067a5', '#bd4510', '#222222', '#8a3fa0', '#0f7c86', '#8f6400', '#b3246b', '#1b7a4b'];
const DASHES = ['', '7 2.5', '1.6 2', '8 2 1.6 2', '4 1.6', '12 3', '1.6 4', '8 2 1.6 2 1.6 2'];
const SIZES = { page: [160, 95, 9, 1.2], half: [80, 65, 8, 1], slide: [254, 135, 18, 2.2] };
let list = [], nextId = 1, messages = [], said = null, shown = null; // shown: what is in the figure now
const opt = { xUnit: null, yUnit: 'auto', from: null, to: null, yMin: null, yMax: null, reverse: null, xLabel: '', yLabel: '', base: 'none', baseAt: null, norm: 'none', normAt: null, stack: 0,
  who: 'auto', auto: true, least: 45, most: 10, decimals: 0, vertical: null, size: 'page', w: 160, h: 95, font: 9, names: 'auto', line: 1.2, dash: null, grid: false, box: false, dpi: 300,
  ...recall('look', {}) };

// ---------- opening ----------
function put({ spectra, extra }, name) {
  for (const s of spectra) {
    const k = [...COLOURS.keys(), ...list.map((_, i) => i + 8)].find((i) => !list.some((q) => q.style === i)) ?? list.length;
    list.push({ ...s, id: nextId++, style: k, colour: COLOURS[k % 8], dash: DASHES[(k + Math.floor(k / 8)) % 8], hidden: false, added: [], removed: [], fileX: s.xUnit });
    if (s.warn) messages.push([s.warn, { name: s.name }]);
  }
  if (extra) messages.push(['more', { name, max: Read.MAX }]);
}
function tryOpen(name, read) {
  try { put(read(), name); return true; } catch (e) { if (!(e instanceof Read.ReadError)) throw e; messages.push(['failed', { name, why: e.message }]); return false; }
}
async function open(files) {
  messages = [];
  let n = 0;
  for (const file of files) { const bytes = await file.arrayBuffer(); if (tryOpen(file.name, () => Read.file(file.name, bytes))) n++; }
  said = ['opened', { n }];
  render();
}
onFiles(open);
document.addEventListener('paste', (e) => {
  if (e.target.closest?.('input, textarea')) return;
  const s = e.clipboardData.getData('text/plain');
  if (!s.trim()) return;
  e.preventDefault();
  seal();
  messages = [];
  if (tryOpen(t('pasted'), () => Read.paste(t('pasted'), s))) said = ['opened', { n: 1 }];
  render();
});
const example = (x) => { messages = []; tryOpen(x.name, () => Read.paste(x.name, x.text)); render(); };
$('example').onclick = () => example(Example.uv);
$('example2').onclick = () => example(Example.ir);

// ---------- from spectra to figure ----------
function prepare() {
  const notes = [...messages.map(([k, v]) => t(k, v.why ? { ...v, why: t(v.why) } : v))], visible = list.filter((s) => !s.hidden);
  for (const s of list) if (s.guessed) notes.push(t('noteGuess', { name: s.name, unit: t('x_' + s.xUnit) }));
  if (!visible.length) return { notes: [...notes, t('noteEmpty')] };
  const first = visible[0];
  const xUnit = opt.xUnit && Calc.canX(first.xUnit, opt.xUnit) ? opt.xUnit : first.xUnit;
  const yUnit = opt.yUnit !== 'auto' && Calc.canY(first.yUnit, opt.yUnit) ? opt.yUnit : first.yUnit;
  const down = Calc.isDown(yUnit), scale = opt.norm !== 'none' && !down;
  if (opt.norm !== 'none' && down) notes.push(t('noteNormT'));
  const used = visible.filter((s) => {
    if (!Calc.canX(s.xUnit, xUnit)) { notes.push(t('noteUnitX', { name: s.name })); return false; }
    if (!Calc.canY(s.yUnit, yUnit) && !(scale && !Calc.isDown(s.yUnit))) { notes.push(t('noteUnitY', { name: s.name })); return false; }
    return true;
  });
  const ends = used.flatMap((s) => [s.x.find((v) => v > 0 || s.xUnit === xUnit), s.x[s.x.length - 1]].map((v) => Calc.convertX(v, s.xUnit, xUnit)));
  const full = [Math.min(...ends), Math.max(...ends)];
  let from = opt.from ?? full[0], to = opt.to ?? full[1];
  if (!(to > from)) { notes.push(t('noteRange')); [from, to] = full; }
  const curves = [], few = used.length <= 2 || opt.stack > 0; // labels at every one of many overlapping lines are unreadable
  const everyone = opt.who === 'all' || (opt.who === 'auto' && few);
  for (const s of used) {
    const own = Calc.canY(s.yUnit, yUnit) ? yUnit : s.yUnit;
    const p = Calc.process(s, { ...opt, xUnit, yUnit: own, from, to });
    for (const k of p.problems) notes.push(t('note_' + k, { name: s.name }));
    if (p.x.length) curves.push({ ...p, s, name: s.name, colour: s.colour, peaks: Calc.choose(p, { down, auto: opt.auto && (everyone || !curves.length), least: least(), most: opt.most, added: s.added, removed: s.removed }) });
  }
  if (!curves.length) return { notes };
  const spectral = xUnit === 'nm' || xUnit === 'um', stacked = opt.stack > 0 && curves.length > 1;
  const names = opt.names !== 'auto' ? opt.names : curves.length < 2 ? 'none' : stacked ? 'end' : 'above';
  // Dashes would hide the narrow bands of an infrared spectrum, so they start off there.
  const dash = opt.dash ?? (spectral && !stacked && curves.length > 1), vertical = opt.vertical ?? !spectral, reverse = opt.reverse ?? xUnit === 'cm-1';
  curves.forEach((c) => { c.dash = dash ? c.s.dash : ''; c.width = opt.line; });
  let yLabel = t('labelY_' + yUnit);
  if (scale) yLabel = t('scaled', { y: yLabel });
  if (stacked) yLabel = t('shifted', { y: yLabel });
  const draw = { w: opt.w, h: opt.h, font: opt.font, from, to, yMin: opt.yMin, yMax: opt.yMax !== null && opt.yMin !== null && opt.yMax <= opt.yMin ? null : opt.yMax, reverse, down, stack: stacked ? opt.stack / 100 : 0, showY: true, names, vertical, decimals: opt.decimals,
    grid: opt.grid, box: opt.box, comma: lang === 'nl', xLabel: opt.xLabel || (xUnit ? t('label_' + xUnit) : first.rawX || t('label_')), yLabel: opt.yLabel || (yUnit || !first.rawY || scale || stacked ? yLabel : first.rawY), measure };
  const fig = Figure.draw(curves, draw);
  if (fig.unplaced) notes.push(t('noteUnplaced', { n: fig.unplaced }));
  if (opt.yUnit !== 'auto' && used.some((s) => !s.yUnit)) notes.push(t('noteUnknown'));
  return { notes, fig, curves, xUnit, yUnit, down, scale, stacked, names, dash, vertical, reverse, first, from, to, autoX: draw.xLabel, autoY: draw.yLabel, full, converted: used.some((s) => s.yUnit !== yUnit && Calc.canY(s.yUnit, yUnit)) };
}
const least = () => 0.002 * 250 ** (opt.least / 100); // slider 0..100 becomes 0.2 % .. 50 %
const pen = document.createElement('canvas').getContext('2d');
function measure(s, size) { pen.font = `100px Arial, Helvetica, "Liberation Sans", sans-serif`; return pen.measureText(s).width * size / 100; }
// Positions get no separator for thousands: 1.032 would look like a decimal number.
const plain = (v, digits) => String(Number(v.toFixed(digits))).replace('.', lang === 'nl' ? ',' : '.');
const xText = (v) => plain(v, opt.decimals);
const round = (v) => Number(v.toPrecision(4));

function caption(r) {
  const names = r.curves.map((c) => c.name), last = names.pop(), unit = r.xUnit ? t('x_' + r.xUnit) : '';
  const at = (v) => `${plain(v, 2)} ${unit}`.trim(), out = [t(names.length ? 'cap_more' : 'cap_one', { names: names.length ? `${names.join(', ')} ${t('and')} ${last}` : last })];
  if (r.converted) out.push(t('cap_converted'));
  // Name the spectra that a step could not be done for; leave the step out if it failed everywhere.
  const step = (problem, text) => { const not = r.curves.filter((c) => c.problems.includes(problem)).map((c) => c.name); if (not.length < r.curves.length) out.push(not.length ? `${text} ${t('cap_except', { names: not.join(', ') })}` : text); };
  const kind = r.down ? 'T' : r.yUnit === 'A' ? '' : 'I', full = Calc.full(r.yUnit || 'T') === 100 ? '100%' : '1';
  if (opt.base === 'min') step('base', t('cap_min' + kind, { full }));
  if (opt.base === 'at') step('base', t('cap_at' + kind, { x: at(opt.baseAt ?? 0), full }));
  if (opt.base === 'band') step('base', t('cap_band'));
  if (r.scale) step('norm', opt.norm === 'max' ? t('cap_max') : t('cap_normAt', { x: at(opt.normAt ?? 0) }));
  if (r.stacked) out.push(t('cap_stack'));
  if (r.curves.some((c) => c.peaks.length) && unit) out.push(t('cap_peaks', { unit }));
  return out.join(' ');
}

// ---------- screen ----------
function options(id, keys, prefix, value) { $(id).replaceChildren(...keys.map((k) => el('option', { value: k }, t(prefix + k)))); $(id).value = value; }
function field(id, value, auto) { if (document.activeElement !== $(id)) $(id).value = value === null ? '' : String(value).replace('.', lang === 'nl' ? ',' : '.'); $(id).placeholder = auto; }
function select(label, keys, prefix, value, onchange) {
  const e = el('select', { ariaLabel: label, title: label, onchange: () => onchange(e.value) }, ...keys.map((k) => el('option', { value: k }, t(prefix + k))));
  e.value = value;
  return e;
}
function cuvette(s, i) {
  const vars = { name: s.name }, small = (key, sign, onclick, disabled = false) => el('button', { type: 'button', className: 'mini', ariaLabel: t(key, vars), title: t(key, vars), onclick, disabled }, sign);
  const glass = el('button', { type: 'button', className: 'glass', ariaPressed: String(!s.hidden), ariaLabel: t(s.hidden ? 'hidden' : 'shown', vars), title: t(s.hidden ? 'hidden' : 'shown', vars), onclick: () => { s.hidden = !s.hidden; render(`#s${s.id} .glass`); } }, el('span', { className: 'liquid' }));
  glass.style.setProperty('--dye', s.colour);
  const colour = el('input', { type: 'color', value: s.colour, ariaLabel: t('colour', vars), title: t('colour', vars), oninput: () => { s.colour = colour.value; glass.style.setProperty('--dye', s.colour); drawFigure(); } });
  const name = el('input', { type: 'text', className: 'name', value: s.name, ariaLabel: t('name'), maxLength: 80, oninput: () => { s.name = name.value; drawFigure(); }, onchange: () => render() });
  const move = (d) => { list.splice(i, 1); list.splice(i + d, 0, s); render(`#s${s.id} .mini:not(:disabled)`); };
  const li = el('li', { id: `s${s.id}`, className: s.hidden ? 'empty' : '' }, glass, el('div', { className: 'about' }, name,
    el('div', { className: 'units' }, select(t('unitY', vars), ['A', '%T', 'T', '%R', 'R', 'I', ''], 'y_', s.yUnit, (v) => { s.yUnit = v; render(); }),
      ...(s.guessed || !s.fileX ? [select(t('unitX', vars), ['nm', 'cm-1', 'um', 'raman', ''], 'x_', s.xUnit, (v) => { s.xUnit = v; s.guessed = false; opt.from = opt.to = null; render(); })] : [])),
    el('div', { className: 'acts' }, colour, small('earlier', '◀', () => move(-1), i === 0), small('later', '▶', () => move(1), i === list.length - 1), small('remove', '✕', () => { list.splice(i, 1); render(); }))));
  return li;
}

function render(focus) { // called at the start, after a change of language and after every change in the list
  const any = list.length > 0;
  $('start').hidden = any;
  $('work').hidden = !any;
  document.body.classList.toggle('working', any);
  $('clear').disabled = !any && !messages.length;
  document.querySelectorAll('[data-label]').forEach((e) => { e.ariaLabel = t(e.dataset.label); });
  $('status').textContent = any ? (said ? t(...said) : '') : messages.map(([k, v]) => t(k, v.why ? { ...v, why: t(v.why) } : v)).join(' ');
  $('sources').replaceChildren(...TEXT[lang].sources.map((x) => { const [, a, u] = /^(.*, )(\S+)$/.exec(x); return el('li', {}, a, el('a', { href: 'https://' + u, target: '_blank', rel: 'noreferrer' }, u)); }));
  if (!any) return;
  $('rack').replaceChildren(...list.map(cuvette));
  drawFigure();
  if (focus) document.querySelector(focus)?.focus();
}
function drawFigure() {
  const r = shown = prepare(), ok = !!r.fig;
  $('notes').replaceChildren(...r.notes.map((n) => el('li', {}, n)));
  $('sheet').innerHTML = ok ? r.fig.svg : ''; // Figure.draw escapes every name and label
  for (const id of ['png', 'svg', 'copy', 'copyCaption', 'add']) $(id).disabled = !ok;
  $('caption').textContent = ok ? caption(r) : '';
  $('sheet').style.maxWidth = `${Math.min(1100, opt.w * 5.6)}px`;

  // settings
  options('base', ['none', 'min', 'at', 'band'], 'base_', opt.base);
  options('who', ['auto', 'all', 'first'], 'who_', opt.who);
  $('whoBox').hidden = !ok || r.curves.length < 2;
  options('norm', ['none', 'max', 'at'], 'norm_', opt.norm);
  options('names', ['auto', 'above', 'end', 'none'], 'names_', opt.names);
  options('size', ['page', 'half', 'slide', 'own'], 'size_', opt.size);
  const unit = r.xUnit ? t('x_' + r.xUnit) : 'x', digits = r.xUnit === 'um' ? 2 : 0;
  const xs = ok ? ['nm', 'cm-1', 'um'].filter((u) => Calc.canX(r.first.xUnit, u)) : [], ys = ok ? ['A', '%T', 'T', '%R', 'R'].filter((u) => r.first.yUnit !== u && Calc.canY(r.first.yUnit, u)) : [];
  options('xUnit', xs.length ? xs : [r.xUnit ?? ''], 'x_', r.xUnit ?? '');
  $('yUnit').replaceChildren(el('option', { value: 'auto' }, ok && r.first.yUnit ? t('y_' + r.first.yUnit) : t('asFile')), ...ys.map((u) => el('option', { value: u }, t('y_' + u))));
  $('yUnit').value = ys.includes(opt.yUnit) ? opt.yUnit : 'auto';
  $('baseAtLabel').textContent = t('baseAt', { unit }); $('normAtLabel').textContent = t('normAt', { unit });
  $('baseAtBox').hidden = opt.base !== 'at'; $('normAtBox').hidden = opt.norm !== 'at';
  field('baseAt', opt.baseAt, ''); field('normAt', opt.normAt, '');
  field('from', opt.from, ok ? plain(r.full[0], digits) : ''); field('to', opt.to, ok ? plain(r.full[1], digits) : '');
  field('yMin', opt.yMin, t('automatic')); field('yMax', opt.yMax, t('automatic'));
  for (const id of ['xLabel', 'yLabel']) { if (document.activeElement !== $(id)) $(id).value = opt[id]; $(id).placeholder = ok ? r[id === 'xLabel' ? 'autoX' : 'autoY'] : ''; }
  for (const id of ['w', 'h', 'font', 'line', 'most']) if (document.activeElement !== $(id)) $(id).value = opt[id];
  for (const id of ['least', 'stack', 'decimals', 'dpi']) $(id).value = opt[id];
  for (const id of ['auto', 'grid', 'box']) $(id).checked = opt[id];
  for (const id of ['dash', 'vertical', 'reverse']) $(id).checked = opt[id] ?? r[id] ?? false;
  $('leastOut').textContent = `${num(least() * 100, 1)}%`;
  $('stackOut').textContent = opt.stack ? `${opt.stack}%` : t('off');
  $('least').disabled = $('most').disabled = !opt.auto;
  $('stack').disabled = !ok || r.curves.length < 2;
  $('resetPeaks').hidden = !list.some((s) => s.added.length || s.removed.length);
  const to = $('addTo').value;
  $('addTo').replaceChildren(...(ok ? r.curves : []).map((c) => el('option', { value: c.s.id }, c.name)));
  if (ok && r.curves.some((c) => String(c.s.id) === to)) $('addTo').value = to;
  $('addToBox').hidden = !ok || r.curves.length < 2;

  // table
  const rows = ok ? r.curves.flatMap((c) => (r.reverse ? [...c.peaks].reverse() : c.peaks).map((i) => ({ c, i }))) : [];
  $('peakBox').hidden = !rows.length;
  $('headX').textContent = ok ? r.autoX : ''; $('headY').textContent = ok ? r.autoY : '';
  $('peakRows').replaceChildren(...rows.map(({ c, i }) => { const label = t('removePeak', { x: xText(c.x[i]) }); return el('tr', {}, el('th', { scope: 'row' }, c.name), el('td', { className: 'n' }, xText(c.x[i])), el('td', { className: 'n' }, plain(round(c.y[i]), 6)),
    el('td', {}, el('button', { type: 'button', className: 'mini', ariaLabel: label, title: label, onclick: () => { unlabel(c, i); drawFigure(); } }, '✕'))); }));
}

// ---------- peaks by hand ----------
const near = (a, b) => Math.abs(a - b) <= 3;
function unlabel(c, i) { const at = c.index[i]; c.s.added = c.s.added.filter((q) => !near(q, at)); c.s.removed.push(at); }
function label(c, x, reach) {
  const i = Calc.snap(c, x, reach, shown.down), at = c.index[i];
  c.s.removed = c.s.removed.filter((q) => !near(q, at));
  if (!c.peaks.some((p) => near(c.index[p], at))) c.s.added.push(at);
}
$('sheet').onclick = (e) => {
  const { fig, curves } = shown ?? {}, box = $('sheet').firstElementChild?.getBoundingClientRect();
  if (!fig || !box) return;
  const X = (e.clientX - box.left) / box.width * fig.W, Y = (e.clientY - box.top) / box.height * fig.H, m = 2;
  const hit = fig.hits.find(({ box: b }) => X > b[0] - m && X < b[2] + m && Y > b[1] - m && Y < b[3] + m);
  if (hit) { unlabel(curves[hit.k], hit.i); return drawFigure(); }
  if (X < fig.plot.left || X > fig.plot.right || Y < fig.plot.top || Y > fig.plot.bottom) return;
  // The nearest spectrum, measured from the click to its line.
  let best = null;
  curves.forEach((c, k) => c.x.forEach((x, i) => { if (fig.Y[k][i] === null) return; const dx = fig.toX(x) - X; if (Math.abs(dx) > 25) return; const d = Math.hypot(dx, fig.toY(fig.Y[k][i]) - Y); if (!best || d < best.d) best = { d, c }; }));
  if (!best || best.d > 40) return;
  label(best.c, fig.fromX(X), Math.abs(fig.fromX(X + 6) - fig.fromX(X)));
  drawFigure();
};
$('add').onclick = () => {
  const x = Kit.number($('addAt').value), c = shown.curves?.find((q) => String(q.s.id) === $('addTo').value);
  if (x === null || !c || x < shown.from || x > shown.to) { $('addAt').setAttribute('aria-invalid', 'true'); return; }
  $('addAt').removeAttribute('aria-invalid');
  label(c, x, (shown.to - shown.from) * 0.006);
  $('addAt').value = '';
  drawFigure();
};
$('addAt').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('add').click(); } };
$('resetPeaks').onclick = () => { for (const s of list) { s.added = []; s.removed = []; } drawFigure(); };

// ---------- settings ----------
$('settings').onsubmit = (e) => e.preventDefault();
const keep = () => { const { size, w, h, font, line, dpi } = opt; remember('look', { size, w, h, font, line, dpi }); };
function on(id, set, event = 'oninput') { $(id)[event] = () => { set($(id)); drawFigure(); }; }
for (const id of ['from', 'to', 'yMin', 'yMax', 'baseAt', 'normAt']) on(id, (e) => {
  const v = Kit.number(e.value), bad = e.value.trim() !== '' && v === null;
  if (bad) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid');
  if (!bad) opt[id] = v;
}, 'onchange');
for (const id of ['auto', 'grid', 'box', 'dash', 'vertical', 'reverse']) on(id, (e) => { opt[id] = e.checked; });
for (const id of ['base', 'norm', 'names', 'who', 'yUnit']) on(id, (e) => { opt[id] = e.value; if (id === 'yUnit') opt.yMin = opt.yMax = null; });
on('xUnit', (e) => { opt.xUnit = e.value; opt.from = opt.to = opt.baseAt = opt.normAt = opt.reverse = null; });
for (const id of ['least', 'stack', 'decimals']) on(id, (e) => { opt[id] = Number(e.value); });
for (const id of ['xLabel', 'yLabel']) on(id, (e) => { opt[id] = e.value.trim(); });
for (const id of ['w', 'h', 'font', 'line', 'most']) on(id, (e) => {
  const v = Kit.number(e.value);
  if (v === null || v < Number(e.min) || v > Number(e.max)) { e.setAttribute('aria-invalid', 'true'); return; }
  e.removeAttribute('aria-invalid');
  opt[id] = id === 'most' ? Math.round(v) : v;
  if (['w', 'h', 'font'].includes(id)) { opt.size = 'own'; keep(); }
});
on('size', (e) => { opt.size = e.value; if (SIZES[e.value]) [opt.w, opt.h, opt.font, opt.line] = SIZES[e.value]; for (const id of ['w', 'h', 'font', 'line']) $(id).removeAttribute('aria-invalid'); keep(); });
$('dpi').onchange = () => { opt.dpi = Number($('dpi').value); keep(); };

// ---------- saving ----------
const tell = (key) => { $('done').textContent = t(key); clearTimeout(tell.timer); tell.timer = setTimeout(() => { $('done').textContent = ''; }, 6000); };
async function png() {
  const { svg, W, H } = shown.fig, k = opt.dpi / 72, image = new Image();
  image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await image.decode();
    const c = el('canvas', { width: Math.round(W * k), height: Math.round(H * k) });
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
    const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
    if (!blob) throw new Error('too large');
    return new Blob([Figure.withDpi(new Uint8Array(await blob.arrayBuffer()), opt.dpi)], { type: 'image/png' });
  } finally { URL.revokeObjectURL(image.src); }
}
$('png').onclick = async () => { try { download(`${t('outFile')}.png`, await png(), 'image/png'); tell('saved'); } catch { tell('saveFail'); } };
$('svg').onclick = () => { download(`${t('outFile')}.svg`, shown.fig.svg, 'image/svg+xml'); tell('saved'); };
$('copy').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]); tell('copied'); } catch { tell('copyFail'); } };
$('copyCaption').onclick = async () => { try { await navigator.clipboard.writeText($('caption').textContent); tell('copied'); } catch { tell('copyFail'); } };
$('csv').onclick = () => { download(`${t('outPeaks')}.csv`, Kit.toCsv([[t('spectrum'), shown.autoX, shown.autoY], ...shown.curves.flatMap((c) => c.peaks.map((i) => [c.name, round8(c.x[i]), round8(c.y[i])]))], lang)); tell('saved'); };
const round8 = (v) => Number(v.toPrecision(8));
start();
