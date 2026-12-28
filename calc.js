'use strict';
// The calculations on spectra, without anything from the screen.
const Calc = {
  // ---------- units ----------
  convertX(v, from, to) { // nm, um and cm-1 describe the same thing; a Raman shift does not
    if (from === to) return v;
    const nm = from === 'nm' ? v : from === 'um' ? v * 1000 : 1e7 / v;
    return to === 'nm' ? nm : to === 'um' ? nm / 1000 : 1e7 / nm;
  },
  canX: (from, to) => from === to || (['nm', 'um', 'cm-1'].includes(from) && ['nm', 'um', 'cm-1'].includes(to)),
  canY: (from, to) => from === to || (['A', '%T', 'T'].includes(from) && ['A', '%T', 'T'].includes(to)) || (/R$/.test(from) && /R$/.test(to)),
  // A = -log10(T). A transmittance of zero or less has no absorbance and becomes a gap.
  convertY(v, from, to) {
    if (v === null || from === to) return v;
    if (/R$/.test(from)) return from === '%R' ? v / 100 : v * 100;
    const T = from === 'A' ? 10 ** -v : from === '%T' ? v / 100 : v;
    if (to === 'A') return T > 0 ? -Math.log10(T) : null;
    return to === '%T' ? T * 100 : T;
  },
  // Transmittance and reflectance: bands point down and the empty level is 100 % (or 1), not 0.
  isDown: (unit) => ['%T', 'T', '%R', 'R'].includes(unit),
  full: (unit) => (unit[0] === '%' ? 100 : 1),

  // ---------- baseline and scaling ----------
  valueAt(x, y, at) { // on the straight line between the two nearest points; null outside the data
    if (at < x[0] || at > x[x.length - 1]) return null;
    let a = 0, b = x.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (x[m] <= at) a = m; else b = m; }
    if (x[a] === at) return y[a];
    if (x[b] === at) return y[b];
    return y[a] === null || y[b] === null ? null : y[a] + (y[b] - y[a]) * (at - x[a]) / (x[b] - x[a]);
  },
  // Rubber band: a line stretched along the underside (or top) that touches the spectrum but never crosses it.
  rubberband(x, y, top = false) {
    const s = top ? -1 : 1, hull = [];
    for (let i = 0; i < x.length; i++) {
      if (y[i] === null) continue;
      while (hull.length > 1) {
        const a = hull[hull.length - 2], b = hull[hull.length - 1];
        if ((x[b] - x[a]) * s * (y[i] - y[a]) - (x[i] - x[a]) * s * (y[b] - y[a]) > 0) break;
        hull.pop();
      }
      hull.push(i);
    }
    const out = new Array(x.length).fill(null);
    for (let k = 0; k + 1 < hull.length; k++) {
      const a = hull[k], b = hull[k + 1];
      for (let i = a; i <= b; i++) out[i] = y[a] + (y[b] - y[a]) * (x[i] - x[a]) / (x[b] - x[a]);
    }
    return out;
  },
  // Straight lines through the spectrum at the chosen x values; level before the first and after the last one.
  // null if one of the values lies outside the spectrum.
  through(X, Y, x, points) {
    const p = [...points].sort((a, b) => a - b), v = p.map((q) => Calc.valueAt(X, Y, q));
    if (v.includes(null)) return null;
    let k = 0;
    return x.map((q) => {
      while (k < p.length - 1 && q > p[k + 1]) k++;
      return q <= p[0] ? v[0] : k === p.length - 1 ? v[k] : q >= p[p.length - 1] ? v[p.length - 1] : v[k] + (v[k + 1] - v[k]) * (q - p[k]) / (p[k + 1] - p[k]);
    });
  },
  // Does everything for one spectrum. opt: { xUnit, yUnit, from, to, base, baseAt, basePoints, baseShow, norm, normAt }
  // Returns { x, y, line, index, problems }: only the points inside from..to, x rising; index gives each point's place in the file.
  // With baseShow the baseline is not taken off but returned as line, to be drawn.
  process(s, opt) {
    const problems = [], pts = [];
    for (let i = 0; i < s.x.length; i++) {
      const x = Calc.convertX(s.x[i], s.xUnit, opt.xUnit);
      if (Number.isFinite(x) && !(s.x[i] <= 0 && s.xUnit !== opt.xUnit)) pts.push([x, Calc.convertY(s.y[i], s.yUnit, opt.yUnit), i]);
    }
    pts.sort((a, b) => a[0] - b[0]);
    const X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]);
    if (s.y.some((v, i) => v !== null && pts[i] && Calc.convertY(v, s.yUnit, opt.yUnit) === null)) problems.push('gaps');
    const down = Calc.isDown(opt.yUnit), full = Calc.full(opt.yUnit), part = pts.filter((p) => p[0] >= opt.from && p[0] <= opt.to);
    const x = part.map((p) => p[0]), index = part.map((p) => p[2]);
    let y = part.map((p) => p[1]);
    const values = y.filter((v) => v !== null);
    if (values.length < 2) return { x: [], y: [], line: null, index: [], problems: ['outside'] };
    const each = (f) => { y = y.map((v, i) => (v === null ? null : f(v, i))); };
    const lowest = (v) => v.reduce((a, b) => Math.min(a, b)), highest = (v) => v.reduce((a, b) => Math.max(a, b));
    let line = null;
    if (opt.base === 'min') line = new Array(x.length).fill(down ? highest(values) : lowest(values));
    if (opt.base === 'at') line = opt.baseAt === null ? null : Calc.through(X, Y, x, [opt.baseAt]);
    if (opt.base === 'band') line = Calc.rubberband(x, y, down);
    if (opt.base === 'points' && opt.basePoints.length) line = Calc.through(X, Y, x, opt.basePoints);
    if (line && down && line.some((v) => v !== null && v <= 0)) line = null;
    if (!line && opt.base !== 'none' && !(opt.base === 'points' && !opt.basePoints.length)) problems.push('base');
    // Absorbance and signals: subtract. Transmittance: divide, because a loss of light multiplies.
    if (line && !opt.baseShow) { const b = line; each((v, i) => (down ? v / b[i] * full : v - b[i])); line = null; }
    if (opt.norm !== 'none' && !down) {
      const ref = opt.norm === 'max' ? highest(y.filter((v) => v !== null)) : opt.normAt === null ? null : Calc.valueAt(x, y, opt.normAt);
      if (ref === null || ref <= 0) problems.push('norm'); else { each((v) => v / ref); line = line && line.map((v) => (v === null ? null : v / ref)); }
    }
    return { x, y, line, index, problems };
  },
  // a - k * b at the points of a, for two results of process. Where b has no point at the same x, the value lies on
  // the straight line between its two neighbours. Only the part that both spectra cover.
  difference(a, b, k) {
    const x = [], y = [], index = [], problems = [...new Set([...a.problems, ...b.problems])], lo = b.x[0], hi = b.x[b.x.length - 1], eps = (hi - lo) * 1e-9;
    let j = 0, between = false;
    a.x.forEach((q, i) => {
      if (!b.x.length || q < lo - eps || q > hi + eps) return;
      while (j < b.x.length - 1 && b.x[j + 1] <= q + eps) j++;
      const same = Math.abs(b.x[j] - q) <= eps, v = same ? b.y[j] : Calc.valueAt(b.x, b.y, q);
      if (!same) between = true;
      x.push(q); index.push(a.index[i]);
      y.push(a.y[i] === null || v === null ? null : a.y[i] - k * v);
    });
    if (y.filter((v) => v !== null).length < 2) return { x: [], y: [], line: null, index: [], problems: ['outside'], between };
    return { x, y, line: null, index, problems, between };
  },

  // ---------- peaks ----------
  // Every local maximum with its prominence: how far it stands out above the higher of the two valleys beside it.
  // Same definition as SciPy, except that of two equally high peaks only the first counts as the main one:
  // rounded data would otherwise label one band twice. A flat top counts once, in the middle.
  peaks(y, down = false) {
    const v = y.map((q) => (q === null ? -Infinity : down ? -q : q)), out = [];
    for (let i = 1; i < v.length - 1; i++) {
      if (!(v[i] > v[i - 1])) continue;
      let j = i;
      while (j + 1 < v.length && v[j + 1] === v[i]) j++;
      if (j + 1 >= v.length || v[j + 1] > v[i] || v[i - 1] === -Infinity || v[j + 1] === -Infinity) { i = j; continue; }
      let left = v[i], right = v[i];
      for (let k = i - 1; k >= 0 && v[k] < v[i] && v[k] !== -Infinity; k--) left = Math.min(left, v[k]);
      for (let k = j + 1; k < v.length && v[k] <= v[i] && v[k] !== -Infinity; k++) right = Math.min(right, v[k]);
      out.push({ i: (i + j) >> 1, prominence: v[i] - Math.max(left, right) });
      i = j;
    }
    return out;
  },
  // The peaks to label: automatic ones at or above `least` (part of the height of the spectrum), at most `most`,
  // without those the person removed, plus those the person added. added and removed hold places in the file.
  // both: a difference spectrum, with peaks above zero and dips below zero. Each must also stand that far from zero,
  // or the valley between two bands would count as a dip.
  choose(p, { down, both = false, auto, least, most, added, removed }) {
    const values = p.y.filter((v) => v !== null);
    if (!values.length) return [];
    const span = values.reduce((a, b) => Math.max(a, b)) - values.reduce((a, b) => Math.min(a, b));
    const near = (list, i) => list.some((q) => Math.abs(q - p.index[i]) <= 3);
    const all = !auto || !(span > 0) ? [] : both ? [...Calc.peaks(p.y).filter((q) => p.y[q.i] >= least * span), ...Calc.peaks(p.y, true).filter((q) => -p.y[q.i] >= least * span)] : Calc.peaks(p.y, down);
    const found = all.filter((q) => q.prominence >= least * span).sort((a, b) => b.prominence - a.prominence).slice(0, most).map((q) => q.i);
    const own = added.map((q) => p.index.indexOf(q)).filter((i) => i >= 0 && p.y[i] !== null);
    return [...own, ...found.filter((i) => !near(removed, i) && !near(added, i))].sort((a, b) => a - b);
  },
  // Where a click means a peak: the highest (or lowest) point nearby. On a shoulder, where the highest
  // point is only the edge of the window, it is the clicked place itself.
  snap(p, at, reach, down) {
    let nearest = -1, best = -1;
    p.x.forEach((x, i) => {
      if (p.y[i] === null) return;
      if (nearest < 0 || Math.abs(x - at) < Math.abs(p.x[nearest] - at)) nearest = i;
      if (Math.abs(x - at) <= reach && (best < 0 || (down ? p.y[i] < p.y[best] : p.y[i] > p.y[best]))) best = i;
    });
    if (best < 0) return nearest;
    const a = p.y[best - 1] ?? null, b = p.y[best + 1] ?? null, v = p.y[best];
    const isTop = a !== null && b !== null && (down ? a >= v && b >= v : a <= v && b <= v);
    return isTop ? best : nearest;
  },

  // ---------- axes ----------
  ticks(from, to, about) {
    const raw = (to - from) / Math.max(1, about), p = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw * 0.999), out = [];
    for (let k = Math.ceil(from / step - 1e-9); k * step <= to + step * 1e-9; k++) out.push(k * step === 0 ? 0 : k * step);
    const digits = Math.max(0, Math.min(8, -Math.floor(Math.log10(step) + 1e-9) + (Math.abs(step / p - 2.5) < 1e-9 ? 1 : 0)));
    return { step, digits, values: out };
  },
};
globalThis.Calc = Calc;
