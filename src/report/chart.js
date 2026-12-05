// SGPA bars + running CGPA line, as a static SVG that prints cleanly.
import {esc} from './html.js';

export function trendChart(history, useEstimates) {
  const points = history
    .map(h => ({term: h.term, sgpa: useEstimates ? h.sgpaWithEstimates : h.sgpa, cgpa: useEstimates ? h.cgpaWithEstimates : h.cgpa}))
    .filter(p => p.sgpa.value !== null);
  if (points.length < 2) return '';

  const W = 540, H = 250, padL = 26, padR = 8, padT = 12, padB = 26;
  const lowest = Math.min(...points.flatMap(p => [Number(p.sgpa.value), Number(p.cgpa.value)]));
  const floor = Math.max(0, Math.min(4, Math.floor(lowest - 0.5)));
  const y = v => padT + (10 - v) / (10 - floor) * (H - padT - padB);
  const slot = (W - padL - padR) / points.length;
  const x = i => padL + slot * (i + 0.5);
  const barW = Math.min(56, slot * 0.45);

  const grid = [];
  for (let v = floor; v <= 10; v += 2) {
    grid.push(`<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" class="ch-grid"/><text x="${padL - 5}" y="${y(v) + 3}" class="ch-axis" text-anchor="end">${v}</text>`);
  }
  const bars = points.map((p, i) => {
    const v = Number(p.sgpa.value);
    return `<rect x="${x(i) - barW / 2}" y="${y(v)}" width="${barW}" height="${y(floor) - y(v)}" class="ch-bar${p.sgpa.estimated ? ' ch-bar-est' : ''}"/>
      <text x="${x(i)}" y="${y(floor) - 4}" class="ch-value" text-anchor="middle">${p.sgpa.value}</text>
      <text x="${x(i)}" y="${H - 8}" class="ch-axis" text-anchor="middle">${esc(p.term)}</text>`;
  }).join('');
  const line = points.map((p, i) => `${x(i)},${y(Number(p.cgpa.value))}`).join(' ');
  const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(Number(p.cgpa.value))}" r="3" class="ch-dot"/>`).join('');

  return `<figure class="chart">
    <figcaption><strong>Trend</strong><span><i class="lg lg-bar"></i>SGPA <i class="lg lg-line"></i>CGPA after each semester${useEstimates ? ' <i class="lg lg-est"></i>includes grades you estimated' : ''}</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="SGPA per semester and running CGPA">${grid.join('')}${bars}<polyline points="${line}" class="ch-line"/>${dots}</svg>
  </figure>`;
}
