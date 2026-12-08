/* Sensitivity against false positives per scan.
 *
 * Points are NOT joined. A line between them would read as an FROC curve,
 * which is a claim about a continuous threshold sweep. Only three locked
 * operating points exist per classifier, so the curve would be an
 * interpolation presented as a measurement. The points are placed, labelled
 * and left unjoined.
 */
import { useState } from 'react';
import { fmt, pct, type MatrixRow } from '../api';

const FAMILY_COLOUR: Record<string, string> = {
  baseline: 'var(--s-baseline)',
  'prior-art': 'var(--s-threshold)',
  svm: 'var(--s-svm)',
  rf: 'var(--s-rf)',
};

export function SensitivityScatter({ rows, selected, onSelect }: {
  rows: MatrixRow[]; selected: string | null;
  onSelect: (label: string) => void;
}) {
  const [hover, setHover] = useState<MatrixRow | null>(null);

  const W = 680, H = 400;
  const PAD = { l: 58, r: 22, t: 18, b: 48 };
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

  return (
    <div className="scatter-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="scatter"
           role="img"
           aria-label={
             'Scatter plot of lesion sensitivity against false positives per ' +
             'scan for each recorded operating point. The points are not ' +
             'joined, because only three locked thresholds exist per ' +
             'classifier and a curve through them would imply a measured ' +
             'threshold sweep that was not performed. The same values are in ' +
             'the results matrix below.'}>
        {yTicks.map(t => (
          <g key={`y${t}`}>
            <line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)}
                  className="grid" />
            <text x={PAD.l - 10} y={Y(t) + 4} className="tick end">
              {t.toFixed(0)}%</text>
          </g>
        ))}
        {xTicks.map(t => (
          <text key={`x${t}`} x={X(t)} y={H - PAD.b + 20} className="tick mid">
            {t.toFixed(0)}</text>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b}
              className="axis" />
        <text x={(W + PAD.l) / 2} y={H - 10} className="axis-label mid">
          False positives per scan →
        </text>
        <text transform={`rotate(-90 16 ${H / 2})`} x={16} y={H / 2}
              className="axis-label mid">Lesion sensitivity →</text>

        {/* Better is up and to the left. Saying so in the chart saves the
            reader working out the orientation of a two-axis trade-off. */}
        <text x={PAD.l + 8} y={PAD.t + 14} className="hint">
          ← better: fewer false alarms, more lesions found
        </text>

        {rows.map(r => {
          const on = selected === r.label;
          const hot = hover?.label === r.label;
          return (
            <g key={r.label}
               className={'pt' + (on ? ' on' : '') + (hot ? ' hot' : '')}
               tabIndex={0} role="button"
               aria-label={
                 `${r.label}: ${pct(r.sensitivity_pct)} sensitivity at ` +
                 `${fmt(r.fp_per_scan, 2)} false positives per scan`}
               onMouseEnter={() => setHover(r)}
               onMouseLeave={() => setHover(null)}
               onFocus={() => setHover(r)}
               onBlur={() => setHover(null)}
               onClick={() => onSelect(r.label)}
               onKeyDown={e => {
                 if (e.key === 'Enter' || e.key === ' ') {
                   e.preventDefault(); onSelect(r.label);
                 }
               }}>
              <circle cx={X(r.fp_per_scan ?? 0)} cy={Y(r.sensitivity_pct ?? 0)}
                      r={on || hot ? 9 : 6}
                      fill={FAMILY_COLOUR[r.family]} />
              {/* A white ring so overlapping points stay countable. */}
              <circle cx={X(r.fp_per_scan ?? 0)} cy={Y(r.sensitivity_pct ?? 0)}
                      r={on || hot ? 9 : 6} className="ring" />
            </g>
          );
        })}
      </svg>

      {hover && (
        <div className="scatter-tip glass">
          <strong>{hover.label}</strong>
          <span className="g">
            <span>Sensitivity</span>
            <b className="num">{pct(hover.sensitivity_pct)}</b>
            <span>FP / scan</span><b className="num">{fmt(hover.fp_per_scan, 2)}</b>
            <span>Aneurysms found</span>
            <b className="num">{hover.lesion.tp} / {hover.lesion.annotated}</b>
            <span>FP rejected</span>
            <b className="num">
              {hover.fp_rejected_pct == null ? 'n/a'
                : pct(hover.fp_rejected_pct)}</b>
          </span>
        </div>
      )}

      <p className="chart-cap">
        Fewer false positives is desirable, but reducing them can also make
        the model miss additional aneurysms — which is why both axes are
        shown together. <strong>The points are deliberately not joined:</strong>{' '}
        only three locked thresholds exist per classifier, so a curve through
        them would imply a threshold sweep that was never measured.
      </p>
    </div>
  );
}
