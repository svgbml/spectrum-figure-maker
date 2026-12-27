'use strict';
// Invented spectra for the example buttons. Never put real data here: it ends up in a public repository.
globalThis.Example = (() => {
  const noise = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const comma = (v, d) => v.toFixed(d).replace('.', ',');
  // Four dilutions of an invented dye, as an Excel export with decimal commas.
  function uv() {
    const bands = [[228, 11, 0.62], [276, 14, 0.38], [412, 24, 0.17], [518, 27, 1], [556, 17, 0.46]], r = noise(11);
    const rows = [['Absorbantie, verzonnen'], ['Golflengte (nm)', ...[10, 7.5, 5, 2.5].map((c) => `Kleurstof ${String(c).replace('.', ',')} mg/L`)]];
    for (let nm = 210; nm <= 700; nm++) rows.push([nm, ...[1, 0.75, 0.5, 0.25].map((c) => comma(c * 1.12 * bands.reduce((s, [m, w, h]) => s + h * Math.exp(-((nm - m) ** 2) / (2 * w * w)), 0) + 0.012 + r() * 0.002, 4))]);
    return rows.map((x) => x.join(';')).join('\n');
  }
  // Two invented fibres, as transmittance.
  function ir() {
    const A = [[3330, 130, 0.42], [2918, 22, 0.24], [2850, 16, 0.13], [1640, 26, 0.12], [1428, 18, 0.16], [1370, 16, 0.2], [1315, 14, 0.16], [1160, 16, 0.34], [1108, 18, 0.42], [1032, 34, 0.72], [898, 12, 0.12], [662, 34, 0.26]];
    const B = [[2968, 18, 0.07], [1713, 13, 0.78], [1578, 8, 0.05], [1505, 7, 0.09], [1408, 9, 0.22], [1339, 10, 0.24], [1242, 20, 0.86], [1094, 20, 0.82], [1017, 9, 0.42], [871, 9, 0.24], [723, 9, 0.88]];
    const r = noise(5), band = (list, v) => list.reduce((s, [m, w, h]) => s + h / (1 + ((v - m) / (w * 0.75)) ** 2), 0);
    const rows = [['Wavenumber (cm-1)', 'Fibre 1 (%T)', 'Fibre 2 (%T)']];
    for (let v = 4000; v >= 600; v -= 2) rows.push([v, ...[A, B].map((l, i) => (100 * 10 ** (-0.45 * band(l, v) - 0.012 - i * 0.008 - (4000 - v) * 4e-6) + r() * 0.12).toFixed(3))]);
    return rows.map((x) => x.join(',')).join('\n');
  }
  return { uv: { name: 'voorbeeld-uv-vis.csv', text: uv() }, ir: { name: 'voorbeeld-ftir.csv', text: ir() } };
})();
