'use strict';
// Reads spectra from instrument files. Every reader returns a list of
//   { name, x, y, xUnit, yUnit, rawX, rawY, guessed, warn }
// x always rises. xUnit: 'cm-1', 'nm', 'um', 'raman' or ''. yUnit: 'A', '%T', 'T', '%R', 'R', 'I' or ''. A missing value in y is null.
const Read = (() => {
  class ReadError extends Error {} // message: a key in text.js
  const fail = (key) => { throw new ReadError(key); };
  const MAX = 24; // more curves than this cannot be told apart in one figure

  function xUnit(s) {
    s = String(s ?? '').toLowerCase().replace(/[−–⁻]/g, '-').replace(/¹/g, '1');
    if (/raman/.test(s)) return 'raman';
    if (/cm\s*\^?\s*\{?\(?-\s*1|1\s*\/\s*cm|wave\s*number|golfgetal/.test(s)) return 'cm-1';
    if (/nanomet|\bnm\b/.test(s)) return 'nm';
    if (/micromet|micron|[µμ]m|\bum\b/.test(s)) return 'um';
    return '';
  }
  function yUnit(s, max = 0) {
    s = String(s ?? '').toLowerCase();
    if (/\(micromol/.test(s)) return '';
    if (/transm|%\s*t\b|^\s*t\s*$/.test(s)) return max > 2 || /%/.test(s) ? '%T' : 'T';
    if (/log\s*\(?\s*1\s*\/\s*r/.test(s)) return '';
    if (/reflec|%\s*r\b/.test(s)) return max > 2 || /%/.test(s) ? '%R' : 'R';
    if (/absor|\babs\b|extin|optical density|\bod\b|^\s*a\s*$|\ba\.?u\.?\b.*abs/.test(s)) return 'A';
    if (/intens|count|raman/.test(s)) return 'I';
    return '';
  }
  // Without a unit in the file: UV-Vis runs from about 190 to 1100 nm, FTIR from about 400 to 4000 cm-1.
  const guessX = (x) => { const a = x[0], b = x[x.length - 1]; return a >= 150 && b <= 1150 ? 'nm' : a >= 200 && b > 1150 && b <= 15000 ? 'cm-1' : ''; };

  function finish(s) {
    const pts = [];
    for (let i = 0; i < s.x.length; i++) if (Number.isFinite(s.x[i])) pts.push([s.x[i], Number.isFinite(s.y[i]) ? s.y[i] : null]);
    pts.sort((a, b) => a[0] - b[0]);
    // The same x twice (some programs repeat the last point): keep the first.
    const kept = pts.filter((p, i) => !i || p[0] !== pts[i - 1][0]);
    if (kept.filter((p) => p[1] !== null).length < 3) return null;
    const x = kept.map((p) => p[0]), y = kept.map((p) => p[1]);
    const max = y.reduce((a, b) => (b === null ? a : Math.max(a, b)), -Infinity);
    const out = { name: s.name, x, y, xUnit: s.xUnit ?? xUnit(s.rawX), yUnit: s.yUnit ?? yUnit(s.rawY, max), rawX: (s.rawX ?? '').trim(), rawY: (s.rawY ?? '').trim(), warn: s.warn ?? null, guessed: false };
    if (!out.xUnit && !out.rawX) { out.xUnit = guessX(x); out.guessed = !!out.xUnit; }
    return out;
  }

  // ---------- text: CSV, TXT, DPT, pasted cells ----------
  const missing = /^(nan|n\/?a|[-*#]+|over(flow|range)?|sat(urated)?|[-+]?inf(inity)?)$/i;
  const cellNumber = (s) => (/\s/.test(s) ? null : Kit.number(s));
  function split(line, sep) {
    if (sep === ' ') return line.trim().split(/\s+/).map((c) => c.replace(/^"|"$/g, ''));
    const out = [];
    let cell = '', quoted = false;
    for (const c of line) {
      if (c === '"') quoted = !quoted;
      else if (c === sep && !quoted) { out.push(cell.trim()); cell = ''; } else cell += c;
    }
    out.push(cell.trim());
    return out;
  }
  const isWord = (s) => /^\W*(wave\s*(length|number)s?|golf(lengte|getal)|abs(orban[ct]i?e)?|absorptie|trans(mittance|mission|missie)|reflec\w*|intensit\w*|nm|cm-1|%?\s*[tra]|\d+\s*mm abs\w*)\W*$/i.test(s);
  const isData = (cells) => {
    const filled = cells.filter(Boolean);
    return filled.length >= 2 && filled.every((c) => cellNumber(c) !== null || missing.test(c)) && filled.some((c) => cellNumber(c) !== null);
  };
  function longestRun(rows) {
    let best = [0, 0], from = -1;
    for (let i = 0; i <= rows.length; i++) {
      if (i < rows.length && isData(rows[i])) { if (from < 0) from = i; } else if (from >= 0) { if (i - from > best[1] - best[0]) best = [from, i]; from = -1; }
    }
    return best;
  }
  const monotone = (v) => v.length > 2 && (v.every((a, i) => !i || a > v[i - 1]) || v.every((a, i) => !i || a < v[i - 1]));

  function text(name, content) {
    const lines = content.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    let best = null;
    for (const sep of ['\t', ';', ',', ' ']) {
      const rows = lines.map((l) => split(l, sep)), [a, b] = longestRun(rows);
      if (b > a && (!best || b - a > best.b - best.a)) best = { sep, rows, a, b };
    }
    if (!best) fail('errNoData');
    const { sep, rows, a, b } = best;
    let data = rows.slice(a, b);
    // "200,0,123": a decimal comma and a comma between the columns cannot be told apart.
    if (sep === ',' && !data.some((r) => r.some((c) => c.includes('.'))) && data.some((r) => r.some((c) => /^0\d/.test(c)))) fail('errComma');
    let table = data.map((r) => r.map((c) => (c ? cellNumber(c) : null)));
    // Two or more long rows instead of columns.
    if (table[0].length > 20 && table.length < 20 && monotone(table[0].filter((v) => v !== null))) table = table[0].map((_, i) => table.map((r) => r[i] ?? null));
    if (table.length < 3) fail('errNoData');
    const width = table.reduce((m, r) => Math.max(m, r.length), 0), col = (i) => table.map((r) => r[i] ?? null);
    const heads = rows.slice(0, a).filter((r) => r.some(Boolean));
    const near = heads.slice(-2).filter((r) => r.filter(Boolean).length > 1 || width === 1);
    const isX = (s) => /wave|golf|lambda|λ|raman|cm-1|\bnm\b/i.test(s ?? '');
    const isUnit = (s) => !s || isX(s) || xUnit(s) || yUnit(s) || /^[[(].*[\])]$/.test(s);
    const unitRow = near.length ? near[near.length - 1] : [];
    const keyed = (r) => r !== unitRow && r[0] && !isUnit(r[0]) && !(isX(unitRow[0]) && isX(unitRow[2])); // such as "Date;1-2-2026"
    const nameRow = near.find((r) => !keyed(r) && r.some((c, i) => i && !isUnit(c))) ?? (near.length > 1 && !keyed(near[0]) ? near[0] : unitRow);
    const all = heads.map((r) => r.join(' ')).join('\n');
    const same = (p, q) => { const n = p.filter((v, i) => v !== null && v === q[i]).length; return n > p.length * 0.8; };
    const paired = width >= 4 && ((isX(unitRow[0]) && isX(unitRow[2])) || same(col(0), col(2)));
    const named = unitRow.findIndex(isX), xCol = named > 0 && !paired ? named : 0;
    const list = [];
    const add = (cx, cy, title) => {
      const label = isUnit(title) ? (title ?? '').replace(/\s*[[(][^\])]*[\])]/g, '').trim() : title; // "Sample 1 (%T)" is a name as well
      const x = col(cx), y = col(cy);
      if (!y.some((v) => v !== null)) return;
      const rawX = unitRow[cx] && isX(unitRow[cx]) ? unitRow[cx] : '', ownY = unitRow[cy] ?? '';
      const top = y.reduce((m, v) => (v === null ? m : Math.max(m, v)), -Infinity);
      const s = finish({ name: label && (label !== title || !isUnit(label)) && !isWord(label) ? label : '', x, y, rawX: xUnit(rawX) ? rawX : '', rawY: yUnit(ownY) ? ownY : '', xUnit: xUnit(rawX) || xUnit(all), yUnit: yUnit(ownY, top) || yUnit(all, top) });
      if (!s) return;
      if (!s.xUnit) { s.xUnit = guessX(s.x); s.guessed = true; }
      list.push(s);
    };
    if (paired) for (let i = 0; i + 1 < width; i += 2) add(i, i + 1, nameRow[i] || nameRow[i + 1]);
    else for (let i = xCol + 1; i < width; i++) add(xCol, i, nameRow[i]);
    return list;
  }

  // ---------- JCAMP-DX ----------
  const SQZ = '@ABCDEFGHI', sqz = 'abcdefghi', DIF = '%JKLMNOPQR', dif = 'jklmnopqr', DUP = 'STUVWXYZs';
  // One line of (X++(Y..Y)): returns the x at the start and pushes the values onto y.
  function asdf(line, y, state) {
    const tokens = line.match(/[@A-Ia-i%J-Rj-rS-Zs?]\d*(?:\.\d+)?|[+-]?\d*\.?\d+(?:[eE][+-]\d+)?/g);
    if (!tokens) return null;
    const x = Number(tokens[0]);
    const check = state.dif; // after a line that ends in differences, the next line repeats its last value
    let first = true, last = null, step = null;
    const push = (v) => { if (first && check) { first = false; last = v; if (v !== null && y.length && Math.abs(v - y[y.length - 1]) > 1e-6 * Math.max(1, Math.abs(v))) state.bad = true; return; } first = false; y.push(v); last = v; };
    for (const tok of tokens.slice(1)) {
      const c = tok[0], rest = tok.slice(1);
      let i;
      if (c === '?') { push(null); step = null; }
      else if ((i = SQZ.indexOf(c)) >= 0) { push(Number(i + rest)); step = null; }
      else if ((i = sqz.indexOf(c)) >= 0) { push(-Number(i + 1 + rest)); step = null; }
      else if ((i = DIF.indexOf(c)) >= 0) { step = Number(i + rest); push(last + step); }
      else if ((i = dif.indexOf(c)) >= 0) { step = -Number(i + 1 + rest); push(last + step); }
      else if ((i = DUP.indexOf(c)) >= 0) { for (let n = Number(i + 1 + rest); n > 1; n--) push(step === null ? last : last + step); }
      else { push(Number(tok)); step = null; }
    }
    state.dif = step !== null;
    return x;
  }
  function jcamp(name, content) {
    const list = [], blocks = [{}];
    let sawOther = false;
    for (const part of content.replace(/\r\n?/g, '\n').split(/^\s*##/m).slice(1)) {
      const eq = part.indexOf('=');
      if (eq < 0) continue;
      const key = part.slice(0, eq).toUpperCase().replace(/[\s\-/_]/g, ''), value = part.slice(eq + 1).replace(/\$\$.*$/gm, '');
      if (key === 'TITLE') { blocks.push({ TITLE: value.trim().split('\n')[0] }); continue; }
      const b = blocks[blocks.length - 1];
      if (key === 'END') { if (blocks.length > 1) blocks.pop(); continue; }
      if (!['XYDATA', 'XYPOINTS', 'PEAKTABLE', 'NTUPLES'].includes(key)) { b[key] ??= value.trim(); continue; }
      const [form, ...rows] = value.trim().split('\n');
      if (key === 'PEAKTABLE' || key === 'NTUPLES' || /NMR|MASS|MOBILITY|FID/i.test(b.DATATYPE ?? '')) { sawOther = true; continue; }
      const xf = Number(b.XFACTOR ?? 1) || 1, yf = Number(b.YFACTOR ?? 1) || 1;
      let x = [], y = [], warn = null;
      if (/XY\.\.XY/i.test(form.replace(/\s/g, ''))) {
        for (const row of rows) { const v = (row.match(/[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?/g) ?? []).map(Number); for (let i = 0; i + 1 < v.length; i += 2) { x.push(v[i] * xf); y.push(v[i + 1] * yf); } }
      } else {
        const state = { dif: false, bad: false }, starts = [];
        for (const row of rows) { if (!row.trim()) continue; const at = state.dif ? y.length - 1 : y.length, x0 = asdf(row, y, state); if (x0 !== null) starts.push([at, x0 * xf]); }
        // A last line with only the check value of a DIF block adds nothing.
        const n = y.length, first = Number(b.FIRSTX), last = Number(b.LASTX), declared = Number(b.NPOINTS);
        const step = (last - first) / (n - 1), end = starts[starts.length - 1] ?? [0, first];
        const fits = Number.isFinite(step) && step !== 0 && Math.abs(first + step * end[0] - end[1]) <= Math.max(2 * Math.abs(step), Math.abs(xf));
        if (fits) x = y.map((_, i) => first + step * i);
        else { // the header does not match the data: use the x at the start of each line
          if (starts.length < 2) fail('errBroken');
          let k = 0;
          x = y.map((_, i) => { while (k < starts.length - 2 && i >= starts[k + 1][0]) k++; const [i0, x0] = starts[k], [i1, x1] = starts[k + 1]; return x0 + (x1 - x0) * (i - i0) / (i1 - i0); });
          warn = 'warnHeader';
        }
        if (state.bad) warn = 'warnCheck';
        if (Number.isFinite(declared) && declared !== n) warn ??= 'warnPoints';
        y = y.map((v) => (v === null ? null : v * yf));
      }
      const raman = /RAMAN/i.test(b.DATATYPE ?? '');
      const s = finish({ name: b.TITLE, x, y, rawX: b.XUNITS, rawY: b.YUNITS, warn, xUnit: raman && xUnit(b.XUNITS) === 'cm-1' ? 'raman' : undefined });
      if (s) list.push(s);
    }
    if (!list.length) fail(sawOther ? 'errOther' : 'errNoData');
    return list;
  }

  // ---------- binary ----------
  const latin = (b, from, len) => { const part = b.subarray(from, from + len), end = part.indexOf(0); return new TextDecoder('windows-1252').decode(end < 0 ? part : part.subarray(0, end)).replace(/\s+/g, ' ').trim(); };
  const line = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
  const floats = (v, at, n) => { if (n < 3 || at < 0 || at + 4 * n > v.byteLength) fail('errBroken'); return Array.from({ length: n }, (_, i) => v.getFloat32(at + 4 * i, true)); };

  // Thermo OMNIC .spa: a table of 16-byte entries at 304 points to the header (2) and the values (3).
  function spa(name, b, v) {
    let head = null, data = null;
    for (let p = 304; p + 16 <= b.length; p += 16) {
      const key = b[p];
      if (key === 2) head = v.getUint32(p + 2, true);
      else if (key === 3) data ??= [v.getUint32(p + 2, true), v.getUint32(p + 6, true)];
      else if (key === 0 || key === 1) break;
    }
    if (head === null || !data || head + 24 > b.length) fail('errBroken');
    const n = v.getUint32(head + 4, true);
    if (n * 4 > data[1]) fail('errBroken');
    const y = floats(v, data[0], n), kx = b[head + 8], ky = b[head + 12];
    if (kx === 2) fail('errOther');
    return [finish({ name: latin(b, 30, 256), x: line(v.getFloat32(head + 16, true), v.getFloat32(head + 20, true), n), y,
      xUnit: { 1: 'cm-1', 3: 'nm', 4: 'um', 32: 'raman' }[kx] ?? '', yUnit: { 16: '%T', 17: 'A', 11: '%R', 21: 'R', 31: 'I' }[ky] ?? '' })];
  }
  // PerkinElmer .sp: blocks of id (2 bytes), size (4 bytes) and content, inside one outer block.
  function sp(name, b, v) {
    let range = null, y = null;
    const parts = {};
    for (let p = 50; p + 6 <= b.length;) {
      const id = v.getUint16(p, true), size = v.getInt32(p + 2, true);
      p += 6;
      if (size < 0 || p + size > b.length) break;
      parts[id] ??= [p, size];
      p += size;
    }
    if (parts[35698]) range = [v.getFloat64(parts[35698][0] + 2, true), v.getFloat64(parts[35698][0] + 10, true)];
    if (parts[35708]) { const [p] = parts[35708], n = v.getUint32(p + 2, true) / 8; if (p + 6 + 8 * n > b.length) fail('errBroken'); y = Array.from({ length: n }, (_, i) => v.getFloat64(p + 6 + 8 * i, true)); }
    if (!range || !y) fail('errBroken');
    const str = (id) => (parts[id] ? latin(b, parts[id][0] + 4, v.getUint16(parts[id][0] + 2, true)) : '');
    return [finish({ name: str(35713), x: line(range[0], range[1], y.length), y, rawX: str(35703), rawY: str(35704) })];
  }
  // Galactic/Thermo GRAMS .spc, new (0x4B) and old (0x4D) version, little-endian.
  function spc(name, b, v) {
    const flags = b[0], version = b[1], list = [];
    const short = flags & 1, ownExp = flags & 4, xyxy = flags & 64, xvals = flags & 128;
    const X = { 1: 'cm-1', 2: 'um', 3: 'nm', 13: 'raman' }, Y = { 2: 'A', 4: 'I', 11: '%T', 12: 'I', 128: 'T', 129: 'R' };
    const unitY = (code, y) => { const max = y.reduce((m, q) => Math.max(m, q), -Infinity), u = Y[code] ?? ''; return code === 11 ? '' : (u === 'T' || u === 'R') && max > 2 ? '%' + u : u; };
    if (version === 0x4b) {
      if (b.length < 544) fail('errBroken');
      const exp = v.getInt8(3), n = v.getUint32(4, true), first = v.getFloat64(8, true), last = v.getFloat64(16, true), subs = v.getUint32(24, true), kx = b[28], ky = b[29];
      if ([4, 5, 6, 7, 8, 9, 10].includes(kx)) fail('errOther');
      const comment = latin(b, 88, 130);
      let p = 512, x = null;
      if (xvals && !xyxy) { x = floats(v, p, n); p += 4 * n; } else if (!xyxy) x = line(first, last, n);
      for (let i = 0; i < Math.min(subs, MAX + 1); i++) {
        if (p + 32 > b.length) break;
        const subExp = v.getInt8(p + 1), e = b[3] === 128 ? -128 : ownExp && subs > 1 ? subExp : exp, m = xyxy ? v.getUint32(p + 16, true) : n;
        p += 32;
        let own = x;
        if (xyxy) { own = floats(v, p, m); p += 4 * m; }
        let y;
        if (e === -128) { y = floats(v, p, m); p += 4 * m; }
        else if (short) { if (p + 2 * m > b.length) fail('errBroken'); y = Array.from({ length: m }, (_, k) => v.getInt16(p + 2 * k, true) * 2 ** (e - 16)); p += 2 * m; }
        else { if (p + 4 * m > b.length) fail('errBroken'); y = Array.from({ length: m }, (_, k) => v.getInt32(p + 4 * k, true) * 2 ** (e - 32)); p += 4 * m; }
        const s = finish({ name: subs > 1 ? '' : comment, x: own, y, xUnit: X[kx] ?? '', yUnit: unitY(ky, y) });
        if (s) list.push(s);
      }
    } else if (version === 0x4d) {
      const exp = v.getInt16(2, true), n = v.getFloat32(4, true), first = v.getFloat32(8, true), last = v.getFloat32(12, true);
      let p = 224;
      while (p + 32 + 4 * n <= b.length && list.length <= MAX) {
        const own = v.getInt8(p + 1), e = own > 0 ? own : exp;
        p += 32;
        const y = b[p - 31] === 128 ? floats(v, p, n) : Array.from({ length: n }, (_, k) => ((v.getUint16(p + 4 * k, true) << 16) | v.getUint16(p + 4 * k + 2, true)) * 2 ** (e - 32));
        const s = finish({ name: '', x: line(first, last, n), y, xUnit: X[b[16]] ?? '', yUnit: unitY(b[17], y) });
        if (s) list.push(s);
        p += 4 * n;
      }
      if (list.length === 1) list[0].name = latin(b, 64, 130);
    } else fail('errSpc');
    return list;
  }
  // Bruker OPUS: a directory of 12-byte entries at 24 points to values and to the parameters that belong to them.
  function opus(name, b, v) {
    const blocks = [];
    for (let p = 24; p + 12 <= 504; p += 12) {
      const at = v.getInt32(p + 8, true), size = v.getInt32(p + 4, true) * 4;
      if (at <= 0) break;
      blocks.push({ type: b[p], channel: b[p + 1], text: b[p + 2], extra: b[p + 3], at, size });
    }
    const params = (block) => {
      const out = {};
      for (let p = block.at; p + 8 <= Math.min(block.at + block.size, b.length);) {
        const key = latin(b, p, 3), type = v.getUint16(p + 4, true), len = v.getUint16(p + 6, true) * 2;
        if (key === 'END' || !key) break;
        out[key] = type === 0 ? v.getInt32(p + 8, true) : type === 1 ? v.getFloat64(p + 8, true) : latin(b, p + 8, len);
        p += 8 + len;
      }
      return out;
    };
    // Result spectra first; a single-beam sample spectrum only if there is no result.
    const wanted = blocks.filter((q) => q.type === 15 && [16, 48].includes(q.channel) && ![104, 112].includes(q.text)).sort((p, q) => p.extra - q.extra);
    // Some blocks carry the same type but hold something else, so the stated size and highest and lowest value must fit.
    for (const data of [...wanted, ...blocks.filter((q) => q.type === 7 && q.channel === 4)]) {
      const infos = blocks.filter((q) => q.type === data.type + 16 && q.channel === data.channel).sort((p, q) => (q.extra === data.extra) - (p.extra === data.extra));
      for (const { NPT, FXV, LXV, CSF = 1, DXU = 'WN', PLF = '', MXY, MNY } of infos.map(params)) {
        if (!(NPT >= 3) || data.size < 4 * NPT || !Number.isFinite(FXV) || !Number.isFinite(LXV)) continue;
        const y = floats(v, data.at, NPT).map((q) => q * CSF), max = y.reduce((m, q) => Math.max(m, q), -Infinity), min = y.reduce((m, q) => Math.min(m, q), Infinity);
        const off = (q, said) => said !== undefined && Math.abs(q - said * CSF) > 0.01 * (max - min) && Math.abs(q - said) > 0.01 * (max - min);
        if (!Number.isFinite(max - min) || off(max, MXY) || off(min, MNY)) continue;
        const sample = blocks.find((q) => q.type === 160), label = sample ? params(sample).SNM : '';
        const unit = data.type === 7 ? '' : data.channel === 16 ? 'A' : /^R/.test(PLF) ? 'R' : 'T';
        return [finish({ name: label ?? '', x: line(FXV, LXV, NPT), y, xUnit: { WN: 'cm-1', MI: 'um', RSH: 'raman' }[DXU] ?? '', yUnit: max > 2 && /^[TR]$/.test(unit) ? '%' + unit : unit })];
      }
    }
    return fail(blocks.length ? 'errOther' : 'errBroken');
  }

  function decode(b) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } }
  // The content decides which reader is used, not the extension.
  function file(name, buffer) {
    const b = new Uint8Array(buffer), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let list;
    try {
      if (latin(b, 0, 18) === 'Spectral Data File') list = spa(name, b, v);
      else if (latin(b, 0, 4) === 'PEPE') list = sp(name, b, v);
      else if (b[0] === 0x0a && b[1] === 0x0a && b[2] === 0xfe && b[3] === 0xfe) list = opus(name, b, v);
      else if (/\.spc$/i.test(name) && b[1] !== 0x0a && b.subarray(0, 512).includes(0)) list = spc(name, b, v);
      else if (b[0] === 0x50 && b[1] === 0x4b) fail('errExcel');
      else {
        const wide = (b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff);
        if (!wide && b.subarray(0, 2000).includes(0)) fail('errFormat');
        const s = wide ? new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b) : decode(b);
        list = /^\s*##\s*TITLE\s*=/im.test(s.slice(0, 5000)) ? jcamp(name, s) : text(name, s);
      }
    } catch (e) { if (e instanceof ReadError) throw e; throw new ReadError('errBroken'); } // e.g. reading past the end
    return tidy(name, list);
  }
  function tidy(name, list) {
    list = list.filter(Boolean);
    if (!list.length) fail('errNoData');
    const dated = /^\w{3} \w{3} \d\d \d\d:/; // OMNIC uses the date as the name if nobody typed one; the file name says more
    const base = name.replace(/\.[^.]{1,5}$/, ''), extra = Math.max(0, list.length - MAX);
    return { extra, spectra: list.slice(0, MAX).map((s, i) => ({ ...s, name: ((dated.test(s.name) ? '' : s.name) || (list.length > 1 ? `${base} ${i + 1}` : base)).slice(0, 80) })) };
  }
  return { file, paste: (name, s) => tidy(name, text(name, s)), text, jcamp, ReadError, MAX };
})();
globalThis.Read = Read;
