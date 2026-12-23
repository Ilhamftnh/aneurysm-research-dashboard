/* Every technical word the dashboard explains, in one place.
 *
 * TermTips.tsx finds these words on whatever page is open and shows the
 * definition on hover, focus or tap, so no page has to carry its own
 * glossary and no word can be defined two ways.
 *
 * Order matters: the first pattern that matches wins, so longer names come
 * before the words inside them.
 */
export interface Term { id: string; re: string; name: string; text: string; how?: string }

export const TERMS: Term[] = [
  { id: 'unet-only', re: '3D U-Net only', name: '3D U-Net only (stage 1)',
    text: 'The results of stage 1 by itself, before any filter is used. Every candidate is still there.' },
  { id: 'radiomics-filter', re: 'radiomics filters?|the filter', name: 'Radiomics filter (stage 2)',
    text: 'Checks every candidate from the 3D U-Net. It measures the candidate, gives it a score, and removes it if the score is too low. It cannot add new candidates.' },
  { id: 'unet', re: '3D U-Net|stage 1', name: '3D U-Net (stage 1)',
    text: 'A neural network that reads the whole 3D scan and marks every spot that could be an aneurysm. It is set to mark too many spots so that it misses few.' },
  { id: 'stage2', re: 'stage 2', name: 'Stage 2',
    text: 'The radiomics filter. It decides which candidates from stage 1 to keep and which to remove.' },
  { id: 'conservative', re: 'conservative', name: 'Conservative setting',
    text: 'The most careful setting. The cut-off was chosen to keep 100% of the real aneurysms that the 3D U-Net found in the training data, so it removes the fewest candidates.' },
  { id: 'primary', re: 'primary', name: 'Primary setting',
    text: 'The middle setting, and the one planned before testing. The cut-off was chosen to keep at least 95% of the real aneurysms that the 3D U-Net found in the training data.' },
  { id: 'aggressive', re: 'aggressive', name: 'Aggressive setting',
    text: 'The strictest setting. The cut-off was chosen to keep at least 90% of the real aneurysms that the 3D U-Net found in the training data, so it removes the most candidates and has the highest risk of removing a real aneurysm.' },
  { id: 'fp-scan', re: 'false positives per scan|FPs? per scan|FP ?/ ?scan', name: 'False positives per scan',
    text: 'How many wrong marks are left on an average scan. Lower is better.', how: 'false positives ÷ number of scans' },
  { id: 'fp-removed', re: 'false positives removed|FP rejected', name: 'False positives removed',
    text: 'The share of the 3D U-Net’s wrong marks that the filter took away. Higher is better.', how: 'removed false positives ÷ all false positives from stage 1' },
  { id: 'fp', re: 'false positives?|false alarms?', name: 'False positive',
    text: 'A spot marked as a possible aneurysm that is not one. Also called a false alarm.' },
  { id: 'tp', re: 'true positives?', name: 'True positive', text: 'A marked spot that really is an aneurysm.' },
  { id: 'fn', re: 'false negatives?', name: 'False negative',
    text: 'A real aneurysm that was missed, or that the filter removed by mistake.' },
  { id: 'tn', re: 'true negatives?', name: 'True negative',
    text: 'A spot that is not an aneurysm and was correctly removed.' },
  { id: 'sensitivity', re: 'sensitivity|recall', name: 'Sensitivity',
    text: 'Of all the real aneurysms, how many were found. Higher is better.', how: 'aneurysms found ÷ all aneurysms' },
  { id: 'specificity', re: 'specificity', name: 'Specificity (per scan)',
    text: 'Of all the scans without an aneurysm, how many were left with no marks at all. Higher is better.', how: 'healthy scans with no marks ÷ all healthy scans' },
  { id: 'precision', re: 'precision', name: 'Precision',
    text: 'Of all the spots that are still marked, how many are real aneurysms. Higher is better.', how: 'true positives ÷ (true positives + false positives)' },
  { id: 'f1', re: 'F1(?: score)?', name: 'F1 score',
    text: 'One number that combines precision and sensitivity. It runs from 0 to 1. Higher is better.', how: '2 × precision × sensitivity ÷ (precision + sensitivity)' },
  { id: 'accuracy', re: 'accuracy', name: 'Accuracy',
    text: 'The share of all decisions that were correct. It is misleading here, because almost all candidates are false positives.' },
  { id: 'cm', re: 'confusion matri(?:x|ces)', name: 'Confusion matrix',
    text: 'A table that compares the system’s decision with the truth. Blue cells are correct. Red and purple cells are mistakes.' },
  { id: 'candidate', re: 'candidate regions?|candidates?|flagged regions?', name: 'Candidate',
    text: 'A spot that the 3D U-Net marked as a possible aneurysm. It can be right or wrong.' },
  { id: 'healthy', re: 'healthy scans?|control scans?|controls', name: 'Healthy scan',
    text: 'A scan where the experts recorded no aneurysm. Also called a control scan.' },
  { id: 'radiomics', re: 'radiomics?', name: 'Radiomics',
    text: 'Turning a part of a medical image into numbers, such as how round it is, how bright it is and what pattern it has. A computer can then compare those numbers.' },
  { id: 'feature', re: 'radiomic features?|features?', name: 'Feature',
    text: 'One measurement of a candidate. For example, how round it is. The filter uses 11 of them.' },
  { id: 'rf', re: 'Random Forest', name: 'Random Forest',
    text: 'One of the two filters tested. It asks many small decision trees and combines their votes into one score. The thesis calls this system Hybrid-RF.' },
  { id: 'svm', re: 'Support Vector Machine|SVM', name: 'Support Vector Machine (SVM)',
    text: 'One of the two filters tested. It draws a boundary between aneurysms and false positives and scores each candidate by its side of the boundary. The thesis calls this system Hybrid-SVM.' },
  { id: 'size-rule', re: 'size rule|volume threshold', name: 'Size rule',
    text: 'A simple filter from earlier research. It removes candidates that are too small and uses no radiomics. It is here for comparison.' },
  { id: 'ci', re: '95% CI|confidence intervals?', name: '95% confidence interval',
    text: 'The range that the true value probably lies in. A wide range means less certainty.' },
  { id: 'threshold', re: 'thresholds?|cut-offs?', name: 'Cut-off',
    text: 'The lowest score a candidate can have and still be kept. It was fixed before testing.' },
  { id: 'score', re: 'filter scores?', name: 'Filter score',
    text: 'The number the filter gives a candidate. A higher score means it looks more like an aneurysm. It is not the chance of having one.' },
  { id: 'lasso', re: 'LASSO', name: 'LASSO',
    text: 'A method that picks the most useful measurements and drops the rest. It reduced 110 measurements to 11.' },
  { id: 'prior', re: 'location prior', name: 'Location',
    text: 'How often aneurysms were seen at this place in the brain in the training data.' },
  { id: 'sphericity', re: 'sphericity|roundness', name: 'Roundness (sphericity)', text: 'How close the shape is to a perfect ball. 1 is a ball.' },
  { id: 'flatness', re: 'flatness', name: 'Thickness (flatness)', text: 'How thick the shape is compared with its length. Near 0 is flat like a sheet. Near 1 is equally thick in every direction.' },
  { id: 'texture', re: 'texture', name: 'Texture', text: 'The pattern of bright and dark points inside the candidate: smooth, patchy or mixed.' },
  { id: 'tof', re: 'TOF-MRA', name: 'TOF-MRA',
    text: 'Time-of-flight magnetic resonance angiography. A type of MRI scan that makes moving blood look bright, so the arteries stand out. No dye is needed.' },
  { id: 'aneurysm', re: 'brain aneurysms?|aneurysms?', name: 'Aneurysm',
    text: 'A weak spot in an artery wall that bulges out like a small balloon.' },
  { id: 'internal', re: 'Lausanne|internal test(?: set)?', name: 'Lausanne test scans',
    text: 'Test scans from the same hospital as the training scans. None of them were used for training.' },
  { id: 'external', re: 'Royal Brisbane|external (?:test|validation)(?: set)?|independent test', name: 'Royal Brisbane test scans',
    text: 'Scans from a different hospital that the system had never seen. They test if it still works somewhere new.' },
  { id: 'axial', re: 'axial', name: 'Axial view', text: 'One horizontal slice of the head at a time.' },
  { id: 'coronal', re: 'coronal', name: 'Coronal view', text: 'Looking at the head from the front.' },
  { id: 'sagittal', re: 'sagittal', name: 'Sagittal view', text: 'Looking at the head from the side.' },
  { id: 'reference', re: 'reference annotations?|ground truth', name: 'Reference annotation',
    text: 'The aneurysms that experts marked by hand. They are used as the correct answer.' },
  { id: 'overfit', re: 'cross-validation', name: 'Cross-validation',
    text: 'Training and checking on different parts of the data in turn, so no patient is used for both at once.' },
  { id: 'bootstrap', re: 'bootstrap', name: 'Bootstrap', text: 'Repeating the calculation on many random re-draws of the scans, to see how much the result could vary.' },
  { id: 'cow', re: 'circle of Willis', name: 'Circle of Willis', text: 'A ring of arteries at the base of the brain. Most brain aneurysms form on it.' },
];
export const termById = new Map(TERMS.map(t => [t.id, t]));
const all = () => new RegExp(TERMS.map(t => `(?<![\\w-])(${t.re})(?![\\w-])`).join('|'), 'gi');

/** Every defined word in a piece of text, in order. */
export function findTerms(text: string) {
  const out: { term: Term; from: number; to: number }[] = [];
  for (const m of text.matchAll(all())) {
    const at = m.slice(1).findIndex(g => g !== undefined);
    if (at >= 0) out.push({ term: TERMS[at], from: m.index!, to: m.index! + m[0].length });
  }
  return out;
}
