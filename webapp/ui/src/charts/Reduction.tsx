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
    { k: 'Aneurysms kept', v: c.tp, cls: 'tp-keep',
      note: 'correct' },
    { k: 'False positives kept', v: c.fp, cls: 'fp-keep',
      note: 'still marked after the filter' },
    { k: 'False positives removed', v: c.tn ?? 0, cls: 'fp-drop',
      note: 'correct' },
    { k: 'Aneurysms removed', v: c.fn, cls: 'tp-drop',
      note: 'removed by mistake' },
  ];

  return (
    <div className="reduction">
      <div className="red-bar" role="img"
           aria-label={
             `Of ${int(total)} candidates: ${int(c.tp)} aneurysms kept, ` +
             `${int(c.fp)} false positives kept, ${int(c.tn ?? 0)} false positives removed, ` +
             `${int(c.fn)} aneurysms removed.`}>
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
