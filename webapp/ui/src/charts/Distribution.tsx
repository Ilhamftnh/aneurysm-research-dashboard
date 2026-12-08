/* Dataset composition, switchable between units.
 *
 * Patients, scans, lesions and candidates are four different things, and the
 * commonest way a detection paper becomes unreadable is to put them on one
 * axis. The unit is a control here, and only one unit is ever drawn at a
 * time.
 */
import { int, pct } from '../api';

export interface DistSlice { label: string; value: number; cls: string;
                             note?: string }

export function Distribution({ slices, unit, caption }:
  { slices: DistSlice[]; unit: string; caption?: string }) {
  const total = slices.reduce((a, s) => a + s.value, 0) || 1;
  return (
    <div className="dist">
      <div className="dist-bar" role="img"
           aria-label={slices.map(s =>
             `${s.label}: ${int(s.value)} ${unit}`).join('; ')}>
        {slices.map(s => s.value > 0 && (
          <span key={s.label} className={`dist-seg ${s.cls}`}
                style={{ width: `${(s.value / total) * 100}%` }} />
        ))}
      </div>
      <ul className="dist-key">
        {slices.map(s => (
          <li key={s.label}>
            <span className={`sw ${s.cls}`} aria-hidden="true" />
            <span className="k">{s.label}</span>
            <span className="v num">{int(s.value)}</span>
            <span className="p num">{pct((s.value / total) * 100, 1)}</span>
            {s.note ? <span className="n">{s.note}</span> : null}
          </li>
        ))}
      </ul>
      {caption ? <p className="chart-cap">{caption}</p> : null}
    </div>
  );
}
