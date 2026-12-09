/* One colour per recorded configuration.
 *
 * Colouring by family put three SVM settings on one rose and three RF
 * settings on one brown, so six of the eight points could only be told
 * apart by reading their labels. Each configuration now carries its own
 * colour, and within a family the ramp runs light to dark in the order the
 * thresholds run: Conservative, Primary, Aggressive. The hue still says
 * which classifier it is, and the lightness says how strict the setting is.
 *
 * Values live in tokens.css. They stay inside the Overview page's register
 * — warm greys, roses and one ochre — rather than reintroducing a bright
 * categorical set.
 */
import type { MatrixRow } from '../api';

const STEP: Record<string, number> = {
  Conservative: 1, Primary: 2, Aggressive: 3,
};

export function seriesColour(r: MatrixRow): string {
  if (r.family === 'baseline') return 'var(--k-detector)';
  if (r.family === 'prior-art') return 'var(--k-threshold)';
  const n = STEP[r.setting] ?? 2;
  if (r.family === 'svm') return `var(--k-svm-${n})`;
  if (r.family === 'rf') return `var(--k-rf-${n})`;
  return 'var(--text-3)';
}
