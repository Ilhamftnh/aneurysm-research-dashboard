/* Sensitivity against false alarms per scan.
 *
 * Points are NOT joined. A line between them would read as an FROC curve,
 * which is a claim about a continuous threshold sweep. Only three locked
 * operating points exist per classifier, so the curve would be an
 * interpolation presented as a measurement.
 *
 * Every point is labelled on the chart. Eight unlabelled dots are only
 * readable by hovering each one, which is no use in a printed figure or to
 * anyone reading with a keyboard, and it made the family colours the sole
 * carrier of meaning.
 *
 * Operating points that landed on identical numbers are drawn as ONE marker
 * naming both, not as two markers nudged apart. Hybrid-RF conservative
 * rejects nothing, so it sits exactly on the baseline: jittering them would
 * invent a difference the data does not contain, and stacking them hid one
 * of the eight points completely.
 */
import { useMemo, useState } from 'react';
import { fmt, pct, type MatrixRow } from '../api';
import { seriesColour } from './series';

/* Short enough to sit beside a point, plain enough to read cold. */
function shortName(r: MatrixRow): string {
  if (r.family === 'baseline') return 'Detector alone';
  if (r.family === 'prior-art') return 'Volume threshold';
  return `${r.model.replace('Hybrid-', '')} ${r.setting}`;
}

/* A marker that stands for more than one configuration is split into a
   wedge per configuration, so its colour still matches the bar chart for
   every result hiding under it. */
function wedge(cx: number, cy: number, r: number, i: number, n: number) {
  const a0 = (-90 + (360 * i) / n) * (Math.PI / 180);
  const a1 = (-90 + (360 * (i + 1)) / n) * (Math.PI / 180);
  const big = 360 / n > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} `
    + `A ${r} ${r} 0 ${big} 1 `
    + `${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)} Z`;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const hits = (a: Box, b: Box) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function SensitivityScatter({ rows, selected, onSelect }: {
  rows: MatrixRow[]; selected: string | null;
  onSelect: (label: string) => void;
}) {
  const [hover, setHover] = useState<MatrixRow[] | null>(null);

  const W = 680, H = 420;
  /* Label metrics, in viewBox units, kept beside the geometry that uses
     them rather than only in the stylesheet. The SVG scales, so these are
     not the pixel sizes a reader sees: .scatter .pt-l in charts.css sets
     the same 15 and explains what it comes out at on screen. */
  const LBL_PX = 15;
  const LBL_CH = LBL_PX * 0.56;   /* this face's average advance width */
  const LBL_H = LBL_PX;
  const PAD = { l: 58, r: 26, t: 30, b: 50 };
  const xs = rows.map(r => r.fp_per_scan ?? 0);
  const ys = rows.map(r => r.sensitivity_pct ?? 0);
  const xMax = Math.ceil(Math.max(...xs, 1) / 5) * 5;
  const yMin = Math.max(0, Math.floor((Math.min(...ys) - 6) / 10) * 10);
  const yMax = 100;

  const X = (v: number) => PAD.l + (v / xMax) * (W - PAD.l - PAD.r);
  const Y = (v: number) =>
    H - PAD.b - ((v - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b);

  const xTicks = Array.from({ length: 6 }, (_, i) => (xMax / 5) * i);
  const yTicks = Array.from({ length: 5 },
    (_, i) => yMin + ((yMax - yMin) / 4) * i);

  const base = rows.find(r => r.family === 'baseline') ?? null;

  /* One marker per distinct result, and the labels placed so none of them
     cover another. Both are derived from the rows, so a dataset with a
     different spread re-solves rather than inheriting fixed offsets. */
  const marks = useMemo(() => {
    const by = new Map<string, MatrixRow[]>();
    for (const r of rows) {
      const k = `${(r.fp_per_scan ?? 0).toFixed(3)}|`
        + `${(r.sensitivity_pct ?? 0).toFixed(3)}`;
      const at = by.get(k);
      if (at) at.push(r); else by.set(k, [r]);
    }

    const groups = [...by.values()].map(g => ({
      rows: g,
      x: X(g[0].fp_per_scan ?? 0),
      y: Y(g[0].sensitivity_pct ?? 0),
      text: g.map(shortName).join(' = '),
    }));

    /* Topmost first, so the labels that have the most room are placed
       before the crowded ones. */
    groups.sort((a, b) => a.y - b.y);

    /* Everything a label must not cover: every marker (its own included,
       so a label never sits on a point), the baseline annotation and the
       orientation hint. A label that covers another point is worse than no
       label at all, because it hides a result. */
    const blocked: Box[] = groups.map(g => (
      { x0: g.x - 10, y0: g.y - 10, x1: g.x + 10, y1: g.y + 10 }));
    if (base && base.sensitivity_pct != null) {
      const ry = Y(base.sensitivity_pct);
      blocked.push({ x0: PAD.l, y0: ry - (LBL_H + 8), x1: W - PAD.r, y1: ry - 2 });
    }
    blocked.push({ x0: PAD.l, y0: PAD.t - (LBL_H + 10), x1: W - PAD.r, y1: PAD.t - 4 });

    const placed: Box[] = [];
    return groups.map(g => {
      /* Measured, not guessed: a short estimate is what puts a label on top
         of a marker. LBL_PX below is the one place the label size lives, and
         these two constants are derived from it — raising the type without
         raising them silently narrows every box the solver reasons about,
         which is exactly how the baseline caption ended up printed through
         "Volume threshold". */
      const w = g.text.length * LBL_CH + 4;
      const half = w / 2;
      const up = g.y - (LBL_H + 4), down = g.y + LBL_H + 12, mid = g.y + 4;
      const asc = LBL_H - 4, desc = 3;
      const candidates: { lx: number; ly: number; anchor: string; box: Box }[] = [
        { lx: g.x, ly: up, anchor: 'middle',
          box: { x0: g.x - half, y0: up - asc, x1: g.x + half, y1: up + desc } },
        { lx: g.x, ly: down, anchor: 'middle',
          box: { x0: g.x - half, y0: down - asc, x1: g.x + half, y1: down + desc } },
        { lx: g.x + 12, ly: mid, anchor: 'start',
          box: { x0: g.x + 10, y0: mid - asc, x1: g.x + 10 + w, y1: mid + desc } },
        { lx: g.x - 12, ly: mid, anchor: 'end',
          box: { x0: g.x - 10 - w, y0: mid - asc, x1: g.x - 10, y1: mid + desc } },
        { lx: g.x + 9, ly: up + 1, anchor: 'start',
          box: { x0: g.x + 7, y0: up + 1 - asc, x1: g.x + 7 + w, y1: up + 1 + desc } },
        { lx: g.x - 9, ly: up + 1, anchor: 'end',
          box: { x0: g.x - 7 - w, y0: up + 1 - asc, x1: g.x - 7, y1: up + 1 + desc } },
        { lx: g.x + 9, ly: down - 1, anchor: 'start',
          box: { x0: g.x + 7, y0: down - 1 - asc, x1: g.x + 7 + w, y1: down - 1 + desc } },
        { lx: g.x - 9, ly: down - 1, anchor: 'end',
          box: { x0: g.x - 7 - w, y0: down - 1 - asc, x1: g.x - 7, y1: down - 1 + desc } },
      ];
      const inside = (b: Box) =>
        b.x0 >= 4 && b.x1 <= W - 4 && b.y0 >= 4 && b.y1 <= H - PAD.b - 2;
      const free = (b: Box) =>
        !blocked.some(o => hits(o, b)) && !placed.some(o => hits(o, b));
      const pick = candidates.find(c => inside(c.box) && free(c.box));
      const use = pick ?? candidates.find(c => inside(c.box)) ?? candidates[0];
      placed.push(use.box);
      return { ...g, lx: use.lx, ly: use.ly, anchor: use.anchor };
    });
  }, [rows, xMax, yMin, base]);

  return (
    <div className="scatter-wrap">
      {/* role="group", not "img": every point below is a focusable button,
          and an image may not contain focusable children. The description
          that was the image's label is the group's label. */}
      <svg viewBox={`0 0 ${W} ${H}`} className="scatter"
           role="group"
           aria-label={
             'Scatter plot of lesion sensitivity against false alarms per ' +
             'scan for each recorded operating point, every point labelled. ' +
             'The points are not joined, because only three locked ' +
             'thresholds exist per classifier and a curve through them would ' +
             'imply a measured threshold sweep that was not performed. The ' +
             'same values are in the results matrix below.'}>
        {yTicks.map(t => (
          <g key={`y${t}`}>
            <line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)}
                  className="grid" />
            <text x={PAD.l - 10} y={Y(t) + 4} className="tick end">
              {t.toFixed(0)}%</text>
          </g>
        ))}
        {xTicks.map(t => (
          <g key={`x${t}`}>
            <line x1={X(t)} x2={X(t)} y1={PAD.t} y2={H - PAD.b}
                  className="grid faint" />
            <text x={X(t)} y={H - PAD.b + 20} className="tick mid">
              {t.toFixed(0)}</text>
          </g>
        ))}

        {/* The reference the whole page is about: what the detector found
            before any filtering. Every point below this line is an aneurysm
            cost paid for the move left. */}
        {base && base.sensitivity_pct != null ? (
          <g>
            <line x1={PAD.l} x2={W - PAD.r}
                  y1={Y(base.sensitivity_pct)} y2={Y(base.sensitivity_pct)}
                  className="ref" />
            {/* Shortened with the type size: the old wording ran the full
                width of the plot, which at this size leaves nowhere for a
                point sitting near the baseline to put its own label. */}
            <text x={PAD.l + 4} y={Y(base.sensitivity_pct) - 7}
                  className="ref-l">
              detector alone, {pct(base.sensitivity_pct)} — below it the
              filter has cost aneurysms
            </text>
          </g>
        ) : null}

        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b}
              className="axis" />
        <text x={(W + PAD.l) / 2} y={H - 12} className="axis-label mid">
          False alarms per scan →
        </text>
        <text transform={`rotate(-90 16 ${H / 2})`} x={16} y={H / 2}
              className="axis-label mid">Aneurysms found →</text>

        <text x={PAD.l + 4} y={PAD.t - 12} className="hint">
          ← better: fewer false alarms, more aneurysms found
        </text>

        {marks.map(mk => {
          const on = mk.rows.some(r => r.label === selected);
          const hot = hover != null && hover[0].label === mk.rows[0].label;
          const r0 = mk.rows[0];
          /* Clicking a shared marker walks through the results that landed
             on it, so the hidden one is still reachable. */
          const next = mk.rows.find(r => r.label !== selected) ?? r0;
          return (
            <g key={mk.text}
               className={'pt' + (on ? ' on' : '') + (hot ? ' hot' : '')}
               tabIndex={0} role="button"
               aria-label={
                 `${mk.text}: ${pct(r0.sensitivity_pct)} of aneurysms found `
                 + `at ${fmt(r0.fp_per_scan, 2)} false alarms per scan`
                 + (mk.rows.length > 1
                   ? '. These settings produced identical results.' : '')}
               onMouseEnter={() => setHover(mk.rows)}
               onMouseLeave={() => setHover(null)}
               onFocus={() => setHover(mk.rows)}
               onBlur={() => setHover(null)}
               onClick={() => onSelect(next.label)}
               onKeyDown={e => {
                 if (e.key === 'Enter' || e.key === ' ') {
                   e.preventDefault(); onSelect(next.label);
                 }
               }}>
              {mk.rows.length === 1 ? (
                <circle cx={mk.x} cy={mk.y} r={on || hot ? 9 : 6}
                        fill={seriesColour(r0)} />
              ) : mk.rows.map((r, i) => (
                <path key={r.label}
                      d={wedge(mk.x, mk.y, on || hot ? 9 : 6, i,
                               mk.rows.length)}
                      fill={seriesColour(r)} />
              ))}
              <circle cx={mk.x} cy={mk.y} r={on || hot ? 9 : 6}
                      className="ring" />
              <text x={mk.lx} y={mk.ly}
                    className={'pt-l' + (on ? ' on' : '')}
                    textAnchor={mk.anchor as 'middle' | 'start' | 'end'}>
                {mk.text}
              </text>
            </g>
          );
        })}
      </svg>

      {hover && (
        <div className="scatter-tip glass">
          <strong>{hover.map(shortName).join(' = ')}</strong>
          <span className="g">
            <span>Aneurysms found</span>
            <b className="num">
              {hover[0].lesion.tp} of {hover[0].lesion.annotated}</b>
            <span>Sensitivity</span>
            <b className="num">{pct(hover[0].sensitivity_pct)}</b>
            <span>False alarms / scan</span>
            <b className="num">{fmt(hover[0].fp_per_scan, 2)}</b>
            <span>False alarms removed</span>
            <b className="num">
              {hover[0].fp_rejected_pct == null ? 'n/a'
                : pct(hover[0].fp_rejected_pct)}</b>
          </span>
        </div>
      )}

      <p className="chart-cap">
        Each point is one version of the system; the dashed line is what the
        detector found on its own.{' '}
        <strong>The points are deliberately not joined:</strong> only three
        locked thresholds exist per classifier, so a curve drawn through them
        would imply a threshold sweep that was never measured.
      </p>
    </div>
  );
}
