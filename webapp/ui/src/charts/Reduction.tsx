/* What happened to the candidate pool, as one stacked bar.
 *
 * Four outcomes, and the distinction that matters is between "false
 * candidates rejected" (the gain) and "true candidates rejected" (the cost).
 * A single "rejected" total would hide the second inside the first, which is
 * precisely the elision this page exists to prevent.
 */
import { int, pct, type MatrixRow } from '../api';

export function ReductionChart({ row, total }:
  { row: MatrixRow; total: number }) {
  const c = row.candidate;
  const parts = [
    { k: 'True kept', v: c.tp, cls: 'tp-keep',
      note: 'real aneurysm candidates retained' },
    { k: 'False kept', v: c.fp, cls: 'fp-keep',
      note: 'false alarms that still reach the reader' },
    { k: 'False rejected', v: c.tn ?? 0, cls: 'fp-drop',
      note: 'the gain — false alarms removed' },
    { k: 'True rejected', v: c.fn, cls: 'tp-drop',
      note: 'the cost — real aneurysm candidates discarded' },
  ];

  return (
    <div className="reduction">
      <div className="red-bar" role="img"
           aria-label={
             `Of ${int(total)} candidate regions: ${int(c.tp)} true kept, ` +
             `${int(c.fp)} false kept, ${int(c.tn ?? 0)} false rejected, ` +
             `${int(c.fn)} true rejected.`}>
        {parts.map(p => p.v > 0 && (
          <span key={p.k} className={`seg-${p.cls}`}
                style={{ width: `${(p.v / total) * 100}%` }}
                title={`${p.k}: ${int(p.v)}`} />
        ))}
      </div>
      <ul className="red-key">
        {parts.map(p => (
          <li key={p.k}>
            <span className={`sw sw-${p.cls}`} aria-hidden="true" />
            <span className="k">{p.k}</span>
            <span className="v num">{int(p.v)}</span>
            <span className="p num">{pct((p.v / total) * 100, 1)}</span>
            <span className="n">{p.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
