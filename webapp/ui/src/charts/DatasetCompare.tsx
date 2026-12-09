/* The same system on both hospitals' scans, one small multiple per measure.
 *
 * The two measures are deliberately NOT on one axis. False alarms per scan is
 * a count that runs to about 30; sensitivity is a percentage. Drawing them
 * against a shared scale would make a 20-point sensitivity collapse look like
 * a rounding error beside a 26-point drop in false alarms. Each panel
 * therefore carries its own scale and its own "which way is better" label.
 *
 * Both stages are shown for each cohort, because the external sensitivity
 * drop is not all the filter's doing: the detector itself finds far less on
 * the external scans before any filtering happens. Showing only the filtered
 * figure would charge the filter for the detector's domain shift.
 *
 * Values are labelled on every bar, so no reading of this chart depends on
 * judging a length, on a tooltip, or on telling two colours apart.
 */
import { fmt, int, pct, type MatrixRow } from '../api';

export interface CohortPair {
  cohort: string;
  role: string;
  baseline: MatrixRow;
  filtered: MatrixRow;
}

type Panel = {
  key: string;
  title: string;
  better: string;
  counts: string;
  /* value, bar width share (0-1), and the label printed on the row */
  read: (r: MatrixRow) => { v: number; share: number; label: string };
};

export function DatasetCompare({ pairs, setting }:
  { pairs: CohortPair[]; setting: string }) {
  const fpMax = Math.max(
    ...pairs.flatMap(p => [p.baseline.fp_per_scan ?? 0,
                           p.filtered.fp_per_scan ?? 0]), 1);

  const panels: Panel[] = [
    {
      key: 'fp',
      title: 'False alarms per scan',
      better: 'Lower is better',
      counts: 'Flagged regions that are not aneurysms, divided by the number '
        + 'of scans in that cohort.',
      read: r => {
        const v = r.fp_per_scan ?? 0;
        return { v, share: v / fpMax, label: fmt(v, 2) };
      },
    },
    {
      key: 'sens',
      title: 'Aneurysms found',
      better: 'Higher is better',
      counts: 'Annotated aneurysms with a matching flagged region, out of all '
        + 'annotated aneurysms in that cohort.',
      read: r => {
        const v = r.sensitivity_pct ?? 0;
        return {
          v, share: v / 100,
          label: `${int(r.lesion.tp)} of ${int(r.lesion.annotated)}`
            + ` (${pct(v, 1)})`,
        };
      },
    },
  ];

  return (
    <div className="dcmp">
      {panels.map(panel => (
        <figure className="dcmp-panel" key={panel.key}>
          <figcaption>
            <b>{panel.title}</b>
            <span className="dcmp-dir">{panel.better}</span>
          </figcaption>

          {pairs.map(p => {
            const stages = [
              { k: 'Detector alone', r: p.baseline, cls: 'base' },
              { k: `After filter (${setting})`, r: p.filtered, cls: 'filt' },
            ];
            return (
              <div className="dcmp-group" key={p.cohort}>
                <p className="dcmp-cohort">
                  <b>{p.cohort}</b><span>{p.role}</span>
                </p>
                {stages.map(s => {
                  const d = panel.read(s.r);
                  return (
                    <div className={'dcmp-row ' + s.cls} key={s.k}>
                      <span className="dcmp-k">{s.k}</span>
                      <span className="dcmp-track">
                        <span className="dcmp-fill"
                              style={{ width: `${Math.max(d.share * 100, 1)}%` }} />
                      </span>
                      <span className="dcmp-v num">{d.label}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}

          <p className="dcmp-what">{panel.counts}</p>
        </figure>
      ))}
    </div>
  );
}
