'use strict';
// Draws the figure as SVG text. All sizes are in points (1/72 inch); the figure gets its real size in millimetres.
const Figure = (() => {
  const PT = 72 / 25.4, INK = '#1a1a1a';
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const f = (n) => String(Math.round(n * 100) / 100);
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻', SUB = '₀₁₂₃₄₅₆₇₈₉₊₋', FLAT = '0123456789+−';
  // Raised and lowered characters become smaller normal ones: many fonts lack a raised minus.
  const parts = (s) => (s.match(new RegExp(`[${SUP}]+|[${SUB}]+|[^${SUP}${SUB}]+`, 'g')) ?? []).map((p) => {
    const shift = SUP.includes(p[0]) ? -1 : SUB.includes(p[0]) ? 1 : 0, from = shift < 0 ? SUP : SUB;
    return { shift, s: shift ? [...p].map((c) => FLAT[from.indexOf(c)]).join('') : p };
  });
  // A rough width for when there is no browser to measure in (tests).
  const guess = (s, size) => [...s].reduce((w, c) => w + (/[ilj.,:;'|!]/.test(c) ? 0.28 : /[mwMW%]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.68 : 0.556), 0) * size;

  function draw(curves, opt) {
    const measure = opt.measure ?? guess, size = opt.font, small = size;
    const width = (s, z = size) => parts(s).reduce((w, p) => w + measure(p.s, p.shift ? z * 0.72 : z), 0);
    const cut = (s, max, z = size) => { if (width(s, z) <= max) return s; while (s.length > 1 && width(s + '…', z) > max) s = s.slice(0, -1); return s.trimEnd() + '…'; };
    const W = opt.w * PT, H = opt.h * PT, out = [], hits = [];
    const text = (x, y, s, { anchor = 'start', fill = INK, rotate = 0, z = size } = {}) => {
      let moved = 0;
      const body = parts(s).map((p) => { const dy = p.shift * z * 0.33 - moved; moved = p.shift * z * 0.33; return !p.shift && !dy ? esc(p.s) : `<tspan dy="${f(dy)}" font-size="${f(p.shift ? z * 0.72 : z)}">${esc(p.s)}</tspan>`; }).join('');
      out.push(`<text x="${f(x)}" y="${f(y)}" font-size="${f(z)}" fill="${fill}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}${rotate ? ` transform="rotate(${rotate} ${f(x)} ${f(y)})"` : ''}>${body}</text>`);
    };
    const stroke = (d, colour, w, dash = '') => out.push(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${f(w)}" stroke-linejoin="round" stroke-linecap="${dash ? 'butt' : 'round'}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
    const number = (v, digits) => { const s = Math.abs(v).toFixed(digits); return (v < 0 && Number(s) !== 0 ? '−' : '') + (opt.comma ? s.replace('.', ',') : s); };

    // ---------- values ----------
    const span = Math.max(...curves.map((c) => { const v = c.y.filter((q) => q !== null); return v.reduce((a, b) => Math.max(a, b)) - v.reduce((a, b) => Math.min(a, b)); }), 0) || 1;
    const lift = (k) => (opt.stack ? (curves.length - 1 - k) * opt.stack * span : 0); // the first spectrum is on top
    const Y = curves.map((c, k) => c.y.map((v) => (v === null ? null : v + lift(k))));
    const points = (k, i) => (curves[k].diff ? curves[k].y[i] < 0 : opt.down); // does this peak point down?
    let lo = Infinity, hi = -Infinity;
    for (const y of Y) for (const v of y) if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (lo === hi) { lo -= 0.5; hi += 0.5; }

    // ---------- names above the figure ----------
    const pad = size * 0.5, lineH = size * 1.35, key = size * 2.4;
    let top = pad, rows = [];
    if (opt.names === 'above') {
      let row = [], used = 0;
      const room = W - 2 * pad;
      curves.forEach((c, k) => {
        const s = cut(c.name, room - key - size * 0.5), w = key + size * 0.5 + width(s);
        if (row.length && used + size * 1.4 + w > room) { rows.push(row); row = []; used = 0; }
        const x = used + (row.length ? size * 1.4 : 0);
        row.push({ k, s, x }); used = x + w;
      });
      if (row.length) rows.push(row);
      top += rows.length * lineH + size * 0.3;
    }

    // ---------- plot area ----------
    const showY = !opt.stack && opt.showY;
    const bottom = H - pad - (opt.xLabel ? lineH * 1.05 : 0) - lineH - size * 0.35;
    const plotH = Math.max(20, bottom - top - size * 0.3);
    top = bottom - plotH;
    // Room for the peak labels, on the side to which the peaks point.
    const digits = opt.decimals, labelText = (v) => number(v, digits);
    const long = Math.max(0, ...curves.flatMap((c) => c.peaks.map((i) => width(labelText(c.x[i]), small))));
    const need = long ? (opt.vertical ? long : small * 0.8) + size * 1.1 : 0;
    const r = hi - lo;
    let y0 = opt.yMin ?? (!opt.stack && lo >= 0 && lo < 0.35 * hi && !opt.down ? 0 : lo - r * 0.05), y1 = opt.yMax ?? hi + r * 0.05;
    for (let n = 0; n < 6 && need && need < plotH * 0.6; n++) {
      const perPt = (y1 - y0) / plotH;
      curves.forEach((c, k) => c.peaks.forEach((i) => {
        const v = Y[k][i];
        if (points(k, i)) { if (opt.yMin === null && v - need * perPt < y0) y0 = v - need * perPt; } else if (opt.yMax === null && v + need * perPt > y1) y1 = v + need * perPt;
      }));
    }
    if (!(y1 > y0)) y1 = y0 + 1;
    const yt = Calc.ticks(y0, y1, plotH / (size * 3.4));
    const tickW = showY ? Math.max(...yt.values.map((v) => width(number(v, yt.digits)))) + size * 0.65 : 0;
    const left = pad + (opt.yLabel ? lineH : 0) + tickW + (showY ? 0 : size * 0.3);
    // Names at the end of the lines need room on the right; so does half of the last number on the axis.
    const names = opt.names === 'end' ? curves.map((c) => cut(c.name, W * 0.32)) : [];
    const right = W - pad - (names.length ? Math.max(...names.map((s) => width(s))) + size * 0.6 : size * 1.2);
    const plotW = Math.max(20, right - left);
    const toX = (x) => left + (opt.reverse ? opt.to - x : x - opt.from) / (opt.to - opt.from) * plotW;
    const toY = (y) => bottom - (y - y0) / (y1 - y0) * plotH;

    // ---------- axes ----------
    const long2 = Math.max(width(number(opt.from, 0)), width(number(opt.to, 0)));
    const xt = Calc.ticks(opt.from, opt.to, plotW / Math.max(size * 4.2, long2 * 1.9)), tick = size * 0.35;
    if (opt.grid) stroke(xt.values.map((v) => `M${f(toX(v))} ${f(top)}V${f(bottom)}`).join('') + (showY ? yt.values.map((v) => `M${f(left)} ${f(toY(v))}H${f(right)}`).join('') : ''), '#dcdcdc', 0.5);
    stroke(opt.box ? `M${f(left)} ${f(top)}H${f(right)}V${f(bottom)}H${f(left)}Z` : `M${f(left)} ${f(top)}V${f(bottom)}H${f(right)}`, INK, 0.8);
    const minor = [];
    for (let k = Math.ceil(opt.from / (xt.step / 2) - 1e-9); k * xt.step / 2 <= opt.to + 1e-9; k++) minor.push(k * xt.step / 2);
    stroke(xt.values.map((v) => `M${f(toX(v))} ${f(bottom)}v${f(tick)}`).join('') + minor.map((v) => `M${f(toX(v))} ${f(bottom)}v${f(tick * 0.6)}`).join('') + (showY ? yt.values.map((v) => `M${f(left)} ${f(toY(v))}h${f(-tick)}`).join('') : ''), INK, 0.8);
    xt.values.forEach((v) => text(toX(v), bottom + tick + size * 0.95, number(v, xt.digits), { anchor: 'middle' }));
    if (showY) yt.values.forEach((v) => text(left - tick - size * 0.25, toY(v) + size * 0.35, number(v, yt.digits), { anchor: 'end' }));
    if (opt.xLabel) text((left + right) / 2, H - pad - size * 0.25, cut(opt.xLabel, W - 2 * pad), { anchor: 'middle' });
    if (opt.yLabel) text(pad + size * 0.8, (top + bottom) / 2, cut(opt.yLabel, H - 2 * pad), { anchor: 'middle', rotate: -90 });

    // ---------- curves ----------
    // cover[k][column]: highest and lowest place of curve k in each column of 1 pt, to keep labels off the lines.
    const cover = curves.map(() => []);
    const mark = (k, xa, ya, xb, yb) => {
      const [p, q, r1, r2] = xa <= xb ? [xa, xb, ya, yb] : [xb, xa, yb, ya];
      for (let c = Math.floor(p); c <= Math.floor(q); c++) {
        const at = (x) => (q === p ? r1 : r1 + (r2 - r1) * (Math.min(q, Math.max(p, x)) - p) / (q - p)), u = at(c), w = at(c + 1), one = q === p;
        const lowY = one ? Math.min(ya, yb) : Math.min(u, w), highY = one ? Math.max(ya, yb) : Math.max(u, w), e = (cover[k][c] ??= [Infinity, -Infinity]);
        e[0] = Math.min(e[0], lowY); e[1] = Math.max(e[1], highY);
      }
    };
    const order = curves.map((_, k) => k).reverse(); // the first spectrum is drawn last, so it lies on top
    const trace = (at, X, V, colour, w, dash) => { // at: the place in cover
      const P = [];
      // At most four points per 0.1 pt: first, highest, lowest and last. That keeps every peak and makes the file small.
      let bin = null, group = [];
      const flush = () => { if (!group.length) return; const s = [...group].sort((a, b) => a[1] - b[1]); P.push(...group.filter((p, i) => i === 0 || i === group.length - 1 || p === s[0] || p === s[s.length - 1])); group = []; };
      X.forEach((x, i) => {
        if (V[i] === null) { flush(); P.push(null); bin = null; return; }
        const p = [toX(x), toY(V[i])], b = Math.floor(p[0] * 10);
        if (b !== bin) { flush(); bin = b; }
        group.push(p);
      });
      flush();
      let d = '', pen = null;
      for (let i = 1; i < P.length; i++) {
        if (!P[i - 1] || !P[i]) { pen = null; continue; }
        let [xa, ya] = P[i - 1], [xb, yb] = P[i];
        if ((ya < top && yb < top) || (ya > bottom && yb > bottom)) { pen = null; continue; }
        const clip = (x1, q1, x2, q2) => { for (const e of [top, bottom]) if ((e === top ? q1 < e : q1 > e)) { x1 += (x2 - x1) * (e - q1) / (q2 - q1); q1 = e; } return [x1, q1]; };
        const a = clip(xa, ya, xb, yb), b = clip(xb, yb, xa, ya);
        if (!pen || pen[0] !== a[0] || pen[1] !== a[1]) d += `M${f(a[0])} ${f(a[1])}`;
        d += `L${f(b[0])} ${f(b[1])}`;
        pen = b;
        mark(at, a[0], a[1], b[0], b[1]);
      }
      if (d) stroke(d, colour, w, dash);
    };
    for (const k of order) if (curves[k].diff) trace(cover.push([]) - 1, [opt.from, opt.to], [lift(k), lift(k)], '#8a8a8a', 0.5, ''); // zero
    for (const k of order) {
      const c = curves[k];
      trace(k, c.x, Y[k], c.colour, c.width, c.dash);
      if (!c.line) continue;
      trace(cover.push([]) - 1, c.x, c.line.map((v) => (v === null ? null : v + lift(k))), c.colour, 0.8, '2 2');
      for (const q of c.marks ?? []) { const v = Calc.valueAt(c.x, c.line, q); if (v !== null && toY(v + lift(k)) >= top && toY(v + lift(k)) <= bottom) out.push(`<circle cx="${f(toX(q))}" cy="${f(toY(v + lift(k)))}" r="${f(size * 0.28)}" fill="#fff" stroke="${c.colour}" stroke-width="1"/>`); }
    }

    // ---------- names ----------
    rows.forEach((row, n) => row.forEach(({ k, s, x }) => {
      const base = pad + n * lineH + size * 0.95;
      stroke(`M${f(pad + x)} ${f(base - size * 0.33)}h${f(key)}`, curves[k].colour, Math.max(curves[k].width, 1.2), curves[k].dash);
      text(pad + x + key + size * 0.5, base, s);
    }));
    if (names.length) {
      const ends = curves.map((c, k) => {
        const list = c.x.map((_, i) => i).filter((i) => Y[k][i] !== null), n = Math.max(1, Math.ceil(list.length / 50));
        const last = opt.reverse ? list.slice(0, n) : list.slice(-n), mid = last.map((i) => Y[k][i]).sort((a, b) => a - b)[n >> 1];
        return { k, y: Math.min(bottom, Math.max(top, toY(mid))) };
      }).sort((a, b) => a.y - b.y);
      const step = size * 1.15;
      for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + step);
      let floor = bottom;
      for (let i = ends.length - 1; i >= 0; i--) { ends[i].y = Math.min(ends[i].y, floor); floor = ends[i].y - step; }
      ends.forEach((e) => text(right + size * 0.6, e.y + size * 0.35, names[e.k], { fill: curves[e.k].colour }));
    }

    // ---------- peak labels ----------
    // Each label looks for the nearest free place: off every line, off the other labels and their pointers.
    const boxes = [], pointers = [];
    const overlap = (a, b, m = 0.8) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
    const crosses = ([xa, ya, xb, yb], box) => { for (let i = 0; i <= 12; i++) { const x = xa + (xb - xa) * i / 12, y = ya + (yb - ya) * i / 12; if (x > box[0] - 0.8 && x < box[2] + 0.8 && y > box[1] - 0.8 && y < box[3] + 0.8) return true; } return false; };
    const meet = ([a, b, c, d], [e, g, h, i]) => { const s = (x1, y1, x2, y2, x, y) => Math.sign((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)); return s(a, b, c, d, e, g) !== s(a, b, c, d, h, i) && s(e, g, h, i, a, b) !== s(e, g, h, i, c, d); };
    const free = (box) => cover.every((c) => { for (let q = Math.floor(box[0] - 0.8); q <= Math.floor(box[2] + 0.8); q++) if (c[q] && c[q][0] < box[3] + 0.8 && c[q][1] > box[1] - 0.8) return false; return true; });
    const all = curves.flatMap((c, k) => c.peaks.map((i) => ({ k, i, x: toX(c.x[i]), y: toY(Y[k][i]), s: labelText(c.x[i]), dir: points(k, i) ? 1 : -1 }))).filter((p) => p.y >= top - 0.5 && p.y <= bottom + 0.5);
    all.sort((a, b) => b.dir * b.y - a.dir * a.y); // the highest peaks choose first
    const moves = [];
    for (let up = 0; up < plotH; up += 2) for (let side = 0; side <= size * 7; side += 1.5) moves.push([up + side * 1.6, up, side], ...(side ? [[up + side * 1.6, up, -side]] : []));
    moves.sort((a, b) => a[0] - b[0]);
    let unplaced = 0;
    for (const p of all) {
      const { dir } = p, w = opt.vertical ? small * 0.74 : width(p.s, small), h = opt.vertical ? width(p.s, small) : small * 0.74, gap = size * 0.45;
      let place = null;
      for (const [, up, side] of moves) {
        const x = p.x + side, near = p.y + dir * (gap + up), box = [x - w / 2, dir < 0 ? near - h : near, x + w / 2, dir < 0 ? near : near + h];
        if (box[1] < top || box[3] > bottom || box[0] < left + 1 || box[2] > right + (names.length ? 0 : size)) continue;
        const pointer = [p.x, p.y + dir * 1.2, x, near - dir * 0.8];
        if (boxes.some((b) => overlap(box, b) || crosses(pointer, b)) || pointers.some((q) => crosses(q, box) || meet(q, pointer)) || !free(box)) continue;
        place = { box, pointer, long: up + Math.abs(side) > 1 };
        break;
      }
      if (!place) { unplaced++; continue; }
      boxes.push(place.box); pointers.push(place.pointer);
      const { box, pointer, long: far } = place, colour = curves.length > 1 ? curves[p.k].colour : INK;
      if (far) stroke(`M${f(pointer[0])} ${f(pointer[1])}L${f(pointer[2])} ${f(pointer[3])}`, colour, 0.5);
      if (opt.vertical) text((box[0] + box[2]) / 2 + small * 0.36, box[3], p.s, { fill: colour, rotate: -90, z: small });
      else text((box[0] + box[2]) / 2, box[3], p.s, { anchor: 'middle', fill: colour, z: small });
      hits.push({ k: p.k, i: p.i, box });
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(opt.w)}mm" height="${f(opt.h)}mm" viewBox="0 0 ${f(W)} ${f(H)}" font-family="Arial, Helvetica, 'Liberation Sans', sans-serif">${opt.clear ? '' : `<rect width="${f(W)}" height="${f(H)}" fill="#fff"/>`}${out.join('')}</svg>`;
    return { svg, W, H, plot: { left, right, top, bottom }, toX, toY, Y, unplaced, hits, y0, y1, boxes, cover,
      fromX: (px) => { const q = (px - left) / (right - left) * (opt.to - opt.from); return opt.reverse ? opt.to - q : opt.from + q; } };
  }

  // Writes the resolution into a PNG, so that Word gives the picture its real size.
  function withDpi(bytes, dpi) {
    const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    const chunk = new Uint8Array(21), v = new DataView(chunk.buffer), ppm = Math.round(dpi / 0.0254);
    v.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); chunk[16] = 1; // "pHYs", per metre
    let crc = 0xffffffff;
    for (const b of chunk.subarray(4, 17)) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
    v.setUint32(17, (crc ^ 0xffffffff) >>> 0);
    const out = new Uint8Array(bytes.length + 21); // directly after the header, which always takes 33 bytes
    out.set(bytes.subarray(0, 33)); out.set(chunk, 33); out.set(bytes.subarray(33), 54);
    return out;
  }
  return { draw, withDpi, PT };
})();
globalThis.Figure = Figure;
