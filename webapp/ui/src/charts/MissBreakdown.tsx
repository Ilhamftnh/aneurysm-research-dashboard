/* Where the misses happen — two different failure modes, counted separately.
 *
 * "1 aneurysm never proposed by the 3D U-Net" is accurate and nearly
 * meaningless to a reader who does not already know the pipeline has two
 * stages. The two ways a lesion can be lost have different causes and
 * different fixes, and collapsing them into one "missed" number hides which
 * stage is actually responsible:
 *
 *   missed during detection   the first model never flagged the region at
 *                             all, so the filter never saw it. No filter,
 *                             however good, could have saved it.
 *   missed during filtering   the first model found it and the second model
 *                             threw it away. This one IS the filter's fault,
 *                             and it is the cost of the trade-off.
 *
 * The split matters most on the external dataset, where the 3D U-Net's own
 * misses dominate the filter's by two to one — so "the filter loses
 * aneurysms abroad" is true but is not the main story.
 *
 * Every count comes from the API, which recomputes it from the candidate
 * records. Nothing here is written into the component.
 */
import { int, pct } from '../api';

export interface MissCounts {
  annotated: number;
  found: number;
  lostAtFilter: number;
  neverProposed: number;
}

export function MissBreakdown({ c, compact = false }:
  { c: MissCounts; compact?: boolean }) {
  const seg = (n: number) => `${(n / Math.max(c.annotated, 1)) * 100}%`;

  return (
    <div className={'miss' + (compact ? ' compact' : '')}>
      <div className="miss-bar" role="img"
           aria-label={
             `Of ${c.annotated} aneurysms: ${c.found} found, ` +
             `${c.lostAtFilter} removed by the filter, ` +
             `${c.neverProposed} never marked by the 3D U-Net.`}>
        <span className="s-found" style={{ width: seg(c.found) }} />
        <span className="s-filter" style={{ width: seg(c.lostAtFilter) }} />
        <span className="s-detect" style={{ width: seg(c.neverProposed) }} />
      </div>

      <ol className="miss-list">
        <li className="found">
          <span className="sw" aria-hidden="true" />
          <span className="n num">{int(c.found)}</span>
          <span className="k">Found</span>
          <span className="d">
            The 3D U-Net marked it and the filter kept it.
          </span>
          <span className="p num">{pct((c.found / c.annotated) * 100, 1)}</span>
        </li>
        <li className="filter">
          <span className="sw" aria-hidden="true" />
          <span className="n num">{int(c.lostAtFilter)}</span>
          <span className="k">Removed by the filter</span>
          <span className="d">
            The 3D U-Net marked {c.lostAtFilter === 1 ? 'it' : 'them'}, but the
            filter removed {c.lostAtFilter === 1 ? 'it' : 'them'} by mistake.
          </span>
          <span className="p num">
            {pct((c.lostAtFilter / c.annotated) * 100, 1)}</span>
        </li>
        <li className="detect">
          <span className="sw" aria-hidden="true" />
          <span className="n num">{int(c.neverProposed)}</span>
          <span className="k">Missed by the 3D U-Net</span>
          <span className="d">
            The 3D U-Net never marked {c.neverProposed === 1 ? 'it' : 'them'}, so
            the filter could not check {c.neverProposed === 1 ? 'it' : 'them'}.
          </span>
          <span className="p num">
            {pct((c.neverProposed / c.annotated) * 100, 1)}</span>
        </li>
      </ol>
    </div>
  );
}
