/* One name for each thing, used on every page.
 *
 *   Stage 1            3D U-Net                 "3D U-Net only" = no filter
 *   Stage 2            radiomics filter         Random Forest or SVM
 *   Setting            Conservative / Primary / Aggressive
 *
 * The API keeps the thesis's keys (Baseline, Hybrid-RF, Hybrid-SVM); they are
 * turned into these names in one place, here.
 */
import type { MatrixRow, Setting } from './api';

export const NO_FILTER = '3D U-Net only';
export const WITH_FILTER = '3D U-Net + radiomics filter';
export const SETTING_NAME: Record<Setting, string> = { conservative: 'Conservative', primary: 'Primary', aggressive: 'Aggressive' };
export const SETTING_NOTE: Record<Setting, { keep: string; plain: string }> = {
  conservative: { keep: '100%', plain: 'Most careful. Removes the fewest candidates.' },
  primary: { keep: '95%', plain: 'In the middle. The main setting, chosen before testing.' },
  aggressive: { keep: '90%', plain: 'Strictest. Removes the most candidates.' },
};
export const MODEL_NAME = { rf: 'Random Forest', svm: 'SVM' } as const;

export function systemName(row: Pick<MatrixRow, 'family' | 'setting'>) {
  if (row.family === 'baseline') return NO_FILTER;
  if (row.family === 'prior-art') return '3D U-Net + size rule';
  return `3D U-Net + ${row.family === 'rf' ? 'Random Forest' : 'SVM'}, ${row.setting}`;
}
/** Short form for chart labels. */
export function systemShort(row: Pick<MatrixRow, 'family' | 'setting'>) {
  if (row.family === 'baseline') return NO_FILTER;
  if (row.family === 'prior-art') return 'Size rule';
  return `${row.family === 'rf' ? 'Random Forest' : 'SVM'}, ${row.setting}`;
}
export function systemPlain(row: MatrixRow) {
  if (row.family === 'baseline') return 'the 3D U-Net on its own, with no filter';
  if (row.family === 'prior-art') return 'a size rule instead of a radiomics filter';
  const key = row.setting.toLowerCase() as Setting;
  return SETTING_NOTE[key]?.plain ?? row.setting;
}
export function settingPlain(setting: string) {
  return SETTING_NOTE[setting.toLowerCase() as Setting]?.plain ?? setting;
}
