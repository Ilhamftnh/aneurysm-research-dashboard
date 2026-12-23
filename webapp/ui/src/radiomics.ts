/* The filter's 11 measurements in plain words. The names on the left are the
   ones the model file uses; the grouping is by what is being measured. */
export type Group = 'shape' | 'brightness' | 'texture' | 'location' | 'confidence';
export interface Measure { key: string; name: string; asks: string; group: Group }

export const MEASURES: Measure[] = [
  { key: 'shape_Sphericity', group: 'shape', name: 'Roundness', asks: 'Is it shaped like a ball?' },
  { key: 'shape_Flatness', group: 'shape', name: 'Thickness', asks: 'Is it thick, or flat like a sheet?' },
  { key: 'firstorder_Kurtosis', group: 'brightness', name: 'Brightness extremes', asks: 'Does it have a few very bright or very dark points?' },
  { key: 'gldm_LargeDependenceEmphasis', group: 'texture', name: 'Smoothness', asks: 'Is it the same brightness inside?' },
  { key: 'gldm_DependenceVariance', group: 'texture', name: 'Changes in smoothness', asks: 'Are some parts smooth and others rough?' },
  { key: 'glszm_LargeAreaEmphasis', group: 'texture', name: 'Size of smooth areas', asks: 'Are the smooth parts large?' },
  { key: 'glszm_LowGrayLevelZoneEmphasis', group: 'texture', name: 'Dark areas', asks: 'Does it have many dark parts?' },
  { key: 'glcm_MCC', group: 'texture', name: 'Pattern complexity', asks: 'Is the pattern of light and dark complex?' },
  { key: 'glcm_JointEnergy', group: 'texture', name: 'Pattern repetition', asks: 'Does the same pattern appear again and again?' },
  { key: 'location_prior', group: 'location', name: 'Location', asks: 'Is it where aneurysms usually form?' },
  { key: 'unet_mean_prob', group: 'confidence', name: '3D U-Net confidence', asks: 'How sure was the 3D U-Net?' },
];
export const GROUPS: Record<Group, { name: string; radiomics: boolean; say: string }> = {
  shape: { name: 'Shape', radiomics: true, say: 'How round and how thick the candidate is. An aneurysm is usually a round bulge. A normal artery is a long tube.' },
  brightness: { name: 'Brightness', radiomics: true, say: 'How bright the points inside the candidate are, and how much they differ.' },
  texture: { name: 'Texture', radiomics: true, say: 'The pattern of bright and dark points. Two spots can be equally bright but have a different pattern.' },
  location: { name: 'Location', radiomics: false, say: 'Where the candidate is in the brain. Aneurysms form at some places much more often than at others.' },
  confidence: { name: '3D U-Net confidence', radiomics: false, say: 'How sure stage 1 was when it marked the candidate.' },
};
/** How many of the measurements point to an aneurysm, out of those that say anything. */
export function votes(values: FeatureValue[] | null) {
  const all = MEASURES.map(m => lean(values?.find(v => v.feature === m.key))).filter((t): t is number => t != null);
  return { yes: all.filter(t => t > 0.5).length, of: all.length };
}
export interface FeatureValue { feature: string; value: number; median_tp: number | null; median_fp: number | null }

/** Where a value sits between the usual false positive (0) and the usual
    aneurysm (1). Null when the two are so close that it says nothing. */
export function lean(f: FeatureValue | undefined): number | null {
  if (!f || f.median_tp == null || f.median_fp == null) return null;
  const gap = f.median_tp - f.median_fp;
  if (Math.abs(gap) < 0.03 * Math.max(Math.abs(f.median_tp), Math.abs(f.median_fp))) return null;
  return (f.value - f.median_fp) / gap;
}
