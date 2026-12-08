/* Horizontal bar chart of false positives per scan, across configurations.
 *
 * Horizontal because the category labels are long ("Hybrid-SVM —
 * Conservative") and rotating them would make them harder to read than the
 * data. Selection drives the rest of the page, so this is a control as much
 * as a chart: clicking a bar is how the examiner chooses which configuration
 * everything else describes.
 *
 * Keyboard: each bar is a tab stop with its full reading as an accessible
 * name, so the chart is navigable without a pointer and legible to a screen
 * reader without a parallel table.
 */
import { useState } from 'react';
import { fmt, pct, type MatrixRow } from '../api';

const FAMILY_COLOUR: Record<string, string> = {
  baseline: 'var(--s-baseline)',
  'prior-art': 'var(--s-threshold)',
  svm: 'var(--s-svm)',
  rf: 'var(--s-rf)',
};

export function FpBarChart({ rows, selected, onSelect }: {
  rows: MatrixRow[];
  selected: string | null;
  onSelect: (label: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...rows.map(r => r.fp_per_scan ?? 0), 1);

  return (
    <div className="bars">
      {rows.map(r => {
        const v = r.fp_per_scan ?? 0;
        const w = (v / max) * 100;
        const on = selected === r.label;
        const hot = hover === r.label;
        const name =
          `${r.label}. ${fmt(v, 2)} false positives per scan, ` +
          `sensitivity ${pct(r.sensitivity_pct)}, ` +
          `precision ${pct(r.precision_pct)}` +
          (r.fp_rejected_pct == null ? ', no filter applied'
            : `, ${pct(r.fp_rejected_pct)} of false positives rejected`);

        return (
          <button key={r.label} type="button"
                  className={'bar-row' + (on ? ' on' : '') + (hot ? ' hot' : '')}
                  aria-pressed={on} aria-label={name}
                  onMouseEnter={() => setHover(r.label)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(r.label)}
                  onBlur={() => setHover(null)}
                  onClick={() => onSelect(r.label)}>
            <span className="bar-label">
              <span className="m">{r.model.replace(/ \(.*\)/, '')}</span>
              <span className="s">{r.setting}</span>
            </span>
            <span className="bar-track">
              <span className="bar-fill"
                    style={{ width: `${w}%`,
                             background: FAMILY_COLOUR[r.family] }} />
            </span>
            <span className="bar-value num">{fmt(v, 2)}</span>

            {hot && (
              <span className="bar-tip glass" role="presentation">
                <strong>{r.label}</strong>
                <span className="g">
                  <span>FP / scan</span><b className="num">{fmt(v, 2)}</b>
                  <span>Sensitivity</span>
                  <b className="num">{pct(r.sensitivity_pct)}</b>
                  <span>Precision</span>
                  <b className="num">{pct(r.precision_pct)}</b>
                  <span>FP rejected</span>
                  <b className="num">
                    {r.fp_rejected_pct == null ? 'n/a'
                      : pct(r.fp_rejected_pct)}</b>
                </span>
              </span>
            )}
          </button>
        );
      })}
      <div className="bars-axis" aria-hidden="true">
        <span>0</span><span>{fmt(max / 2, 1)}</span><span>{fmt(max, 1)}</span>
      </div>
      <p className="chart-cap">
        False positives per scan. Lower is better — but read it beside the
        sensitivity column, because the cheapest way to lower this number is
        to stop detecting things.
      </p>
    </div>
  );
}
