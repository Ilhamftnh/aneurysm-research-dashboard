/* Plain-language names for the recorded systems.
 *
 * "Hybrid-RF · Aggressive" is the thesis's own key, and examiners use it, so
 * it stays. But it is two pieces of jargon joined by a dot, and a visitor
 * reaching this dashboard from the poster's QR code can decode neither half.
 * Every page therefore shows the short name AND this gloss, never the short
 * name alone.
 *
 * One module, so the two pages that name a system cannot drift into
 * describing the same configuration differently.
 */
import type { MatrixRow } from './api';

const SETTING_PLAIN: Record<string, string> = {
  Conservative: 'lightest setting',
  Primary: 'planned setting',
  Aggressive: 'strictest setting',
};

/** The short name, as the thesis tables key it. */
export function systemName(row: MatrixRow) {
  if (row.family === 'baseline') return 'Baseline (3D U-Net)';
  if (row.family === 'prior-art') return 'Volume rule';
  return (row.family === 'rf' ? 'Hybrid-RF' : 'Hybrid-SVM') + ' · ' + row.setting;
}

/** The same system, said without the shorthand. */
export function systemPlain(row: MatrixRow) {
  if (row.family === 'baseline') return 'the detector on its own, with no filter';
  if (row.family === 'prior-art') return 'a plain size rule instead of a filter';
  const engine = row.family === 'rf' ? 'Random Forest filter' : 'support-vector filter';
  return `${engine}, ${SETTING_PLAIN[row.setting] ?? row.setting.toLowerCase()}`;
}

/** Just the threshold, for places that already name the classifier. */
export function settingPlain(setting: string) {
  return SETTING_PLAIN[setting] ?? setting.toLowerCase();
}
