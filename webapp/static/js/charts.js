/* Charts, drawn as SVG by hand.
 *
 * No charting library and no CDN. Three reasons, in order of how much they
 * matter here:
 *
 *   The application has to run on a laptop with no network during a viva. A
 *   script tag pointing at a CDN is the single most likely thing to turn a
 *   working demonstration into a blank panel.
 *
 *   Every chart on this project needs the same four shapes, and four shapes
 *   is less code than configuring a library to stop doing the things it does
 *   by default.
 *
 *   An SVG the page owns can be styled from app.css, printed, and read in
 *   the element inspector when someone asks where a number came from.
 *
 * Series colours come from CSS custom properties so a chart and the printed
 * figure of the same result cannot drift apart.
 *
 * All text is escaped on the way in. Feature names and subject identifiers
 * reach these functions from CSV files, and a CSV is data, not markup.
 */
const Charts = (() => {

  const NS = 'http://www.w3.org/2000/svg';

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function css(name, fallback) {
    const v = getComputedStyle(document.documentElement)
      .getPropertyValue(name).trim();
    return v || fallback;
  }

  /* System to colour. Kept here rather than in each caller so that adding a
     configuration later cannot give it a different colour on two pages. */
  function colourFor(system) {
    const s = String(system || '').toLowerCase();
    if (s.includes('baseline')) return css('--s-baseline', '#0072B2');
    if (s.includes('volume') || s.includes('threshold'))
      return css('--s-threshold', '#E69F00');
    if (s.includes('svm')) return css('--s-svm', '#009E73');
    if (s.includes('rf') || s.includes('forest')) return css('--s-rf', '#CC79A7');
    return css('--accent', '#0E5E73');
  }

  /* Axis ticks on round numbers. A scale ending at 31.56 with ticks every
     7.89 is arithmetically fine and unreadable; people read 0, 10, 20, 30. */
  function niceTicks(min, max, count = 5) {
    if (!isFinite(min) || !isFinite(max)) return [0];
    if (min === max) return [min];
    const span = max - min;
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.5 ? 2 : 1) * mag;
    const start = Math.ceil(min / step) * step;
    const out = [];
    for (let v = start; v <= max + step * 1e-9; v += step) {
      out.push(Math.abs(v) < 1e-12 ? 0 : +v.toFixed(10));
    }
    return out.length ? out : [min, max];
  }

  const fmt = (v, dp) => {
    if (v == null || !isFinite(v)) return '';
    if (dp != null) return v.toFixed(dp);
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 10) return v.toFixed(1);
    if (Math.abs(v) >= 1) return v.toFixed(2);
    return v.toFixed(3);
  };

  function frame(title, caption, svg, legend) {
    const leg = legend && legend.length
      ? `<div class="legend">${legend.map(l =>
          `<span><i style="background:${esc(l.colour)}"></i>${esc(l.label)}</span>`
        ).join('')}</div>`
      : '';
    return `<div class="chart">
      ${title ? `<h4>${esc(title)}</h4>` : ''}
      ${caption ? `<p class="cap">${esc(caption)}</p>` : ''}
      ${svg}${leg}</div>`;
  }

  /* ---------------------------------------------------- horizontal bars
   *
   * Horizontal by default for anything whose labels are words. A vertical bar
   * chart with "Hybrid-RF (Aggressive)" on the axis has to rotate its labels
   * to 45 degrees, which is harder to read than simply turning the chart.
   */
  function barsH(rows, opts = {}) {
    const {
      title, caption, valueKey = 'value', labelKey = 'label',
      unit = '', dp = null, width = 760, rowH = 28, colour = null,
      lowerBetter = false, baseline = null,
    } = opts;

    if (!rows || !rows.length) {
      return `<div class="chart"><div class="empty">No data for this chart.</div></div>`;
    }

    const padL = Math.min(260, 10 + Math.max(...rows.map(
      r => String(r[labelKey]).length)) * 6.6);
    const padR = 56, padT = 10, padB = 28;
    const h = padT + rows.length * rowH + padB;
    const innerW = width - padL - padR;
    const max = Math.max(0, ...rows.map(r => +r[valueKey] || 0));
    const ticks = niceTicks(0, max || 1, 5);
    const scale = v => (max ? (v / max) * innerW : 0);

    let body = '';
    ticks.forEach(t => {
      const x = padL + scale(t);
      body += `<line class="grid-line" x1="${x}" y1="${padT}" x2="${x}" y2="${padT + rows.length * rowH}"/>`;
      body += `<text x="${x}" y="${h - padB + 16}" text-anchor="middle">${esc(fmt(t, dp))}</text>`;
    });

    rows.forEach((r, i) => {
      const v = +r[valueKey] || 0;
      const y = padT + i * rowH + 4;
      const bh = rowH - 11;
      const w = Math.max(v > 0 ? 1.5 : 0, scale(v));
      const fill = r.colour || colour || colourFor(r[labelKey]);
      body += `<text class="bar-lbl" x="${padL - 8}" y="${y + bh * 0.72}" text-anchor="end">${esc(r[labelKey])}</text>`;
      body += `<rect x="${padL}" y="${y}" width="${w}" height="${bh}" rx="2" fill="${esc(fill)}"><title>${esc(r[labelKey])}: ${esc(fmt(v, dp))}${esc(unit)}</title></rect>`;
      body += `<text class="val" x="${padL + w + 6}" y="${y + bh * 0.76}">${esc(fmt(v, dp))}${esc(unit)}</text>`;
    });

    if (baseline != null && isFinite(baseline) && max) {
      const x = padL + scale(baseline);
      body += `<line x1="${x}" y1="${padT - 2}" x2="${x}" y2="${padT + rows.length * rowH}" stroke="${esc(css('--text-mute', '#5A626E'))}" stroke-width="1.2" stroke-dasharray="4 3"/>`;
      body += `<text x="${x}" y="${padT - 4}" text-anchor="middle" font-size="10">baseline</text>`;
    }

    const svg = `<svg viewBox="0 0 ${width} ${h}" role="img" aria-label="${esc(title || 'bar chart')}">
      <line class="axis" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + rows.length * rowH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      ${body}</svg>`;

    const cap = caption || (lowerBetter ? 'Lower is better.' : 'Higher is better.');
    return frame(title, cap, svg);
  }

  /* ---------------------------------------------------- scatter with paths
   *
   * The trade-off chart: sensitivity against false positives per scan. The
   * one picture the whole project reduces to, so it gets the most care.
   * Points of one system are joined in threshold order, which is what makes
   * the exchange legible as a movement rather than a scatter.
   */
  function scatter(series, opts = {}) {
    const {
      title, caption, xLabel = '', yLabel = '',
      width = 760, height = 400, xMinZero = true,
    } = opts;

    const pts = series.flatMap(s => s.points || []);
    if (!pts.length) {
      return `<div class="chart"><div class="empty">No data for this chart.</div></div>`;
    }

    const padL = 56, padR = 18, padT = 14, padB = 46;
    const innerW = width - padL - padR, innerH = height - padT - padB;

    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    let x0 = xMinZero ? 0 : Math.min(...xs), x1 = Math.max(...xs);
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    // Pad the y range so markers at the extremes are not clipped by the frame.
    const yPad = Math.max(1, (y1 - y0) * 0.12);
    y0 = Math.max(0, y0 - yPad); y1 = Math.min(100, y1 + yPad);
    if (x1 === x0) x1 = x0 + 1;
    if (y1 === y0) y1 = y0 + 1;

    const sx = v => padL + ((v - x0) / (x1 - x0)) * innerW;
    const sy = v => padT + innerH - ((v - y0) / (y1 - y0)) * innerH;

    let body = '';
    niceTicks(y0, y1, 5).forEach(t => {
      const y = sy(t);
      body += `<line class="grid-line" x1="${padL}" y1="${y}" x2="${padL + innerW}" y2="${y}"/>`;
      body += `<text x="${padL - 8}" y="${y + 3.5}" text-anchor="end">${esc(fmt(t, 0))}</text>`;
    });
    niceTicks(x0, x1, 6).forEach(t => {
      const x = sx(t);
      body += `<line class="grid-line" x1="${x}" y1="${padT}" x2="${x}" y2="${padT + innerH}"/>`;
      body += `<text x="${x}" y="${padT + innerH + 18}" text-anchor="middle">${esc(fmt(t, 0))}</text>`;
    });

    const SHAPE = { square: 0, diamond: 1, circle: 2, triangle: 3 };
    series.forEach(s => {
      const col = s.colour || colourFor(s.name);
      const p = (s.points || []).slice();
      if (p.length > 1) {
        const d = p.map((q, i) => `${i ? 'L' : 'M'}${sx(q.x).toFixed(1)},${sy(q.y).toFixed(1)}`).join(' ');
        body += `<path d="${d}" fill="none" stroke="${esc(col)}" stroke-width="1.5" opacity=".45"/>`;
      }
      p.forEach(q => {
        const x = sx(q.x), y = sy(q.y), r = 6;
        const tip = `${s.name}${q.label ? ' (' + q.label + ')' : ''}: ${fmt(q.y, 2)}% sensitivity at ${fmt(q.x, 2)} FP per scan`;
        const kind = SHAPE[s.shape] != null ? s.shape : 'circle';
        let shape;
        if (kind === 'square') {
          shape = `<rect x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}"`;
        } else if (kind === 'diamond') {
          shape = `<polygon points="${x},${y - r - 1} ${x + r + 1},${y} ${x},${y + r + 1} ${x - r - 1},${y}"`;
        } else if (kind === 'triangle') {
          shape = `<polygon points="${x},${y - r - 1} ${x + r + 1},${y + r} ${x - r - 1},${y + r}"`;
        } else {
          shape = `<circle cx="${x}" cy="${y}" r="${r}"`;
        }
        body += `${shape} fill="${esc(col)}" stroke="#fff" stroke-width="1.2"><title>${esc(tip)}</title></${kind === 'circle' ? 'circle' : kind === 'square' ? 'rect' : 'polygon'}>`;
      });
    });

    body += `<text x="${padL + innerW / 2}" y="${height - 6}" text-anchor="middle" font-size="11.5">${esc(xLabel)}</text>`;
    body += `<text transform="translate(14,${padT + innerH / 2}) rotate(-90)" text-anchor="middle" font-size="11.5">${esc(yLabel)}</text>`;

    const svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title || 'scatter chart')}">
      <line class="axis" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + innerH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      <line class="axis" x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      ${body}</svg>`;

    return frame(title, caption, svg,
      series.map(s => ({ label: s.name, colour: s.colour || colourFor(s.name) })));
  }

  /* ---------------------------------------------------- diverging bars
   *
   * For signed quantities such as a regression coefficient, where the sign is
   * the point. Zero sits in the middle and bars run both ways, so direction
   * is read from position rather than decoded from a colour key.
   */
  function diverging(rows, opts = {}) {
    const {
      title, caption, valueKey = 'value', labelKey = 'label',
      width = 760, rowH = 26, fadeBelow = null, fadeKey = 'stability',
    } = opts;

    if (!rows || !rows.length) {
      return `<div class="chart"><div class="empty">No data for this chart.</div></div>`;
    }

    const padL = Math.min(280, 10 + Math.max(...rows.map(
      r => String(r[labelKey]).length)) * 6.6);
    const padR = 54, padT = 10, padB = 28;
    const h = padT + rows.length * rowH + padB;
    const innerW = width - padL - padR;
    const max = Math.max(...rows.map(r => Math.abs(+r[valueKey] || 0))) || 1;
    const mid = padL + innerW / 2;
    const scale = v => (v / max) * (innerW / 2);

    const pos = css('--s-tp', '#009E73'), neg = css('--s-fp', '#D55E00');
    let body = '';
    niceTicks(-max, max, 4).forEach(t => {
      const x = mid + scale(t);
      body += `<line class="grid-line" x1="${x}" y1="${padT}" x2="${x}" y2="${padT + rows.length * rowH}"/>`;
      body += `<text x="${x}" y="${h - padB + 16}" text-anchor="middle">${esc(fmt(t, 2))}</text>`;
    });

    rows.forEach((r, i) => {
      const v = +r[valueKey] || 0;
      const y = padT + i * rowH + 3.5;
      const bh = rowH - 10;
      const w = Math.abs(scale(v));
      const x = v >= 0 ? mid : mid - w;
      // Low-stability features are drawn faded: they are reported for
      // completeness and explicitly not interpreted.
      const faded = fadeBelow != null && +r[fadeKey] < fadeBelow;
      body += `<text class="bar-lbl" x="${padL - 8}" y="${y + bh * 0.74}" text-anchor="end">${esc(r[labelKey])}</text>`;
      body += `<rect x="${x}" y="${y}" width="${Math.max(w, 1)}" height="${bh}" rx="2" fill="${esc(v >= 0 ? pos : neg)}" opacity="${faded ? 0.42 : 1}"><title>${esc(r[labelKey])}: ${esc(fmt(v, 3))}${faded ? ' (low selection stability, not interpreted)' : ''}</title></rect>`;
      const tx = v >= 0 ? x + w + 6 : x - 6;
      body += `<text class="val" x="${tx}" y="${y + bh * 0.76}" text-anchor="${v >= 0 ? 'start' : 'end'}">${esc(fmt(v, 3))}</text>`;
    });

    body += `<line x1="${mid}" y1="${padT}" x2="${mid}" y2="${padT + rows.length * rowH}" stroke="${esc(css('--text-mute', '#5A626E'))}" stroke-width="1.2"/>`;

    const svg = `<svg viewBox="0 0 ${width} ${h}" role="img" aria-label="${esc(title || 'diverging bar chart')}">${body}</svg>`;
    return frame(title, caption, svg, [
      { label: 'Raises the probability of being kept', colour: pos },
      { label: 'Lowers it', colour: neg },
    ]);
  }

  /* ---------------------------------------------------- histogram
   *
   * Two overlaid distributions, for showing how far apart true and false
   * candidates sit. Density rather than count, because the two classes differ
   * by more than an order of magnitude in size and raw counts would render
   * the smaller one invisible.
   */
  function histogram(groups, opts = {}) {
    const {
      title, caption, bins = 32, width = 760, height = 300, xLabel = '',
    } = opts;

    const all = groups.flatMap(g => g.values || []).filter(v => isFinite(v));
    if (!all.length) {
      return `<div class="chart"><div class="empty">No data for this chart.</div></div>`;
    }

    const padL = 48, padR = 14, padT = 12, padB = 42;
    const innerW = width - padL - padR, innerH = height - padT - padB;
    const lo = Math.min(...all), hi = Math.max(...all);
    const span = (hi - lo) || 1;
    const bw = span / bins;

    const hist = groups.map(g => {
      const counts = new Array(bins).fill(0);
      (g.values || []).forEach(v => {
        if (!isFinite(v)) return;
        let b = Math.floor((v - lo) / bw);
        if (b >= bins) b = bins - 1;
        if (b < 0) b = 0;
        counts[b]++;
      });
      const n = (g.values || []).length || 1;
      return { ...g, dens: counts.map(c => c / n / bw) };
    });

    const maxD = Math.max(...hist.flatMap(g => g.dens)) || 1;
    const sx = v => padL + ((v - lo) / span) * innerW;
    const sy = d => padT + innerH - (d / maxD) * innerH;

    let body = '';
    niceTicks(lo, hi, 6).forEach(t => {
      const x = sx(t);
      body += `<line class="grid-line" x1="${x}" y1="${padT}" x2="${x}" y2="${padT + innerH}"/>`;
      body += `<text x="${x}" y="${padT + innerH + 17}" text-anchor="middle">${esc(fmt(t, 2))}</text>`;
    });

    hist.forEach(g => {
      const col = g.colour || css('--accent', '#0E5E73');
      g.dens.forEach((d, i) => {
        if (d <= 0) return;
        const x = sx(lo + i * bw), w = Math.max(1, innerW / bins - 0.5);
        const y = sy(d);
        body += `<rect x="${x}" y="${y}" width="${w}" height="${padT + innerH - y}" fill="${esc(col)}" opacity=".6"><title>${esc(g.label)}: ${esc(fmt(lo + i * bw, 3))} to ${esc(fmt(lo + (i + 1) * bw, 3))}</title></rect>`;
      });
    });

    body += `<text x="${padL + innerW / 2}" y="${height - 6}" text-anchor="middle" font-size="11.5">${esc(xLabel)}</text>`;
    body += `<text transform="translate(13,${padT + innerH / 2}) rotate(-90)" text-anchor="middle" font-size="11.5">Density</text>`;

    const svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title || 'histogram')}">
      <line class="axis" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + innerH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      <line class="axis" x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      ${body}</svg>`;

    return frame(title, caption, svg, groups.map(g => ({
      label: `${g.label} (n=${(g.values || []).length})`,
      colour: g.colour || css('--accent', '#0E5E73'),
    })));
  }

  /* ---------------------------------------------------- grouped bars
   *
   * One metric across the two datasets side by side, for showing that
   * internal and external behave differently.
   */
  function grouped(rows, opts = {}) {
    const {
      title, caption, labelKey = 'label', series = [],
      width = 760, height = 320, dp = 2, unit = '',
    } = opts;

    if (!rows || !rows.length || !series.length) {
      return `<div class="chart"><div class="empty">No data for this chart.</div></div>`;
    }

    const padL = 52, padR = 14, padT = 14, padB = 64;
    const innerW = width - padL - padR, innerH = height - padT - padB;
    const max = Math.max(0, ...rows.flatMap(r => series.map(s => +r[s.key] || 0))) || 1;
    const ticks = niceTicks(0, max, 5);
    const sy = v => padT + innerH - (v / max) * innerH;
    const gw = innerW / rows.length;
    const bw = Math.min(42, (gw - 10) / series.length);

    let body = '';
    ticks.forEach(t => {
      const y = sy(t);
      body += `<line class="grid-line" x1="${padL}" y1="${y}" x2="${padL + innerW}" y2="${y}"/>`;
      body += `<text x="${padL - 8}" y="${y + 3.5}" text-anchor="end">${esc(fmt(t, null))}</text>`;
    });

    rows.forEach((r, i) => {
      const cx = padL + i * gw + gw / 2;
      series.forEach((s, j) => {
        const v = +r[s.key] || 0;
        const x = cx - (series.length * bw) / 2 + j * bw;
        const y = sy(v);
        body += `<rect x="${x}" y="${y}" width="${bw - 3}" height="${padT + innerH - y}" rx="2" fill="${esc(s.colour)}"><title>${esc(r[labelKey])} · ${esc(s.label)}: ${esc(fmt(v, dp))}${esc(unit)}</title></rect>`;
      });
      // Wrap long category labels onto two lines rather than rotating them.
      const words = String(r[labelKey]).split(' ');
      const half = Math.ceil(words.length / 2);
      const l1 = words.slice(0, half).join(' ');
      const l2 = words.slice(half).join(' ');
      body += `<text x="${cx}" y="${padT + innerH + 18}" text-anchor="middle" font-size="10.5">${esc(l1)}</text>`;
      if (l2) body += `<text x="${cx}" y="${padT + innerH + 31}" text-anchor="middle" font-size="10.5">${esc(l2)}</text>`;
    });

    const svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title || 'grouped bar chart')}">
      <line class="axis" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + innerH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      <line class="axis" x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" stroke="${esc(css('--border-hi', '#B6B1A6'))}"/>
      ${body}</svg>`;

    return frame(title, caption, svg, series.map(s => ({ label: s.label, colour: s.colour })));
  }

  return { barsH, scatter, diverging, histogram, grouped, colourFor, esc, fmt, css };
})();
