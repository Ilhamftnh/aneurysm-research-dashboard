import type { Dataset } from '../api';
import type { IconName } from './Icon';

interface Child {
  id: string;
  title: string;
}

type Section = 'overview' | 'studio' | 'scan-guide' | 'dataset';

interface Route {
  id: string;
  title: string;
  section: Section;
  scoped?: boolean;
  children?: Child[];
}

/* The navigation, in reading order. Five pages carry the story for anyone;
   two hold the detail an examiner wants, and are set quieter so a first
   visitor is not asked to choose between seven equal things. JourneyNext walks
   the same list. */
export const PRIMARY_LINKS: { id: string; title: string; next: string; icon: IconName;
  depth?: boolean }[] = [
  { id: 'start', title: 'Start here', next: '', icon: 'home' },
  { id: 'aneurysms', title: 'What is an aneurysm?', icon: 'anatomy',
    next: 'See how one forms, in 3D' },
  { id: 'radiomics', title: 'How the filter works', icon: 'feature',
    next: 'See what radiomics measures and how the filter decides' },
  { id: 'studio', title: 'Compare on real scans', icon: 'scan',
    next: 'Before and after the filter, side by side' },
  { id: 'overview', title: 'Results dashboard', icon: 'matrix',
    next: 'Charts, model comparison and confusion matrices' },
  { id: 'comparison', title: 'Model comparison', icon: 'compare', depth: true,
    next: 'Every model and setting in full' },
  { id: 'dataset', title: 'Data and methods', icon: 'data', depth: true,
    next: 'The scans used, how testing was done, and the limits' },
];

const ROUTES: Route[] = [
  { id: 'start', title: 'Start here', section: 'overview' },
  { id: 'overview', title: 'Results dashboard', section: 'overview' },
  { id: 'studio', title: 'Compare on real scans', section: 'studio', scoped: true },
  { id: 'radiomics', title: 'How the filter works', section: 'dataset' },
  { id: 'scan-guide', title: 'How to read a brain scan', section: 'scan-guide' },
  {
    id: 'dataset', title: 'Data and methods', section: 'dataset',
    children: [
      { id: 'patients', title: 'By patient' },
      { id: 'scans', title: 'By scan' },
      { id: 'lesions', title: 'By aneurysm' },
      { id: 'candidates', title: 'By candidate' },
    ],
  },
  {
    id: 'performance', title: 'Full results table', section: 'overview', scoped: true,
    children: [
      { id: 'headline', title: 'Summary' },
      { id: 'candidate', title: 'Candidate level' },
      { id: 'lesion', title: 'By aneurysm' },
      { id: 'scan', title: 'Scan level' },
      { id: 'patient', title: 'Patient level' },
    ],
  },
  { id: 'comparison', title: 'Model comparison details', section: 'overview', scoped: true },
  { id: 'candidates', title: 'List of all candidates', section: 'studio', scoped: true },
  { id: 'features', title: 'The 11 measurements the filter uses', section: 'dataset', scoped: true },
  { id: 'training', title: 'How the system was trained', section: 'dataset' },
  { id: 'pipeline', title: 'Steps of the research', section: 'dataset' },
  { id: 'protocol', title: 'How the results were calculated', section: 'dataset' },
  { id: 'examiner', title: 'Questions and answers for examiners', section: 'dataset' },
  { id: 'limitations', title: 'Limits of this study', section: 'dataset' },
  { id: 'exports', title: 'Data files and references', section: 'dataset' },
  {
    id: 'aneurysms', title: 'What is an aneurysm?', section: 'scan-guide',
    children: [
      { id: 'brain', title: 'The brain' },
      { id: 'arteries', title: 'Circle of Willis' },
      { id: 'healthy', title: 'Healthy artery' },
      { id: 'aneurysm', title: 'The aneurysm' },
      { id: 'rupture', title: 'Rupture' },
      { id: 'detection', title: 'Why detection matters' },
      { id: 'research', title: 'This research' },
    ],
  },
  { id: 'atlas', title: 'Map of the brain arteries', section: 'scan-guide' },
  { id: 'rupture', title: 'What happens when an aneurysm bursts', section: 'scan-guide' },
];

/* The beginning. An address with no page in it, or one that no longer
   exists, lands here. */
export const DEFAULT_ROUTE = 'start';
export const byId = (id: string) => ROUTES.find(route => route.id === id);

export const DATASETS: { key: Dataset; name: string; detail: string }[] = [
  { key: 'internal', name: 'Lausanne', detail: 'Internal test' },
  { key: 'external', name: 'Royal Brisbane', detail: 'Independent test' },
];

export function parseHash(hash: string): { route: string; sub: string | null } {
  const [id, sub] = hash.replace(/^#/, '').split('/');
  const route = byId(id);
  return {
    route: route?.id ?? DEFAULT_ROUTE,
    sub: route?.children?.some(child => child.id === sub) ? sub : null,
  };
}
