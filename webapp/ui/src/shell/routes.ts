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

/* The six steps of the journey, in reading order. JourneyNext walks this
   list to build the "Next - 0n of 06" footer, so the order here IS the
   order of the walkthrough. */
export const PRIMARY_LINKS: { id: string; title: string; short: string;
  caption: string; icon: IconName }[] = [
  { id: 'aneurysms', title: 'Understanding', short: 'Understanding',
    caption: 'What an aneurysm is', icon: 'anatomy' },
  { id: 'research', title: 'Research overview', short: 'Research',
    caption: 'The problem and the method', icon: 'flask' },
  { id: 'overview', title: 'Results analysis', short: 'Results',
    caption: 'What the filter achieved', icon: 'matrix' },
  { id: 'comparison', title: 'Model comparison', short: 'Compare',
    caption: 'Every configuration', icon: 'compare' },
  { id: 'studio', title: 'Scan review', short: 'Review',
    caption: 'One scan, two results', icon: 'scan' },
  { id: 'dataset', title: 'Methods and evidence', short: 'Methods',
    caption: 'Datasets and limits', icon: 'data' },
];

/* The rail's headings, over the same six. */
export const JOURNEY_GROUPS: { label: string; ids: string[] }[] = [
  { label: 'Start here', ids: ['aneurysms', 'research'] },
  { label: 'What it achieved', ids: ['overview', 'comparison'] },
  { label: 'See it work', ids: ['studio'] },
  { label: 'How we know', ids: ['dataset'] },
];

const ROUTES: Route[] = [
  { id: 'overview', title: 'Results analysis', section: 'overview' },
  { id: 'research', title: 'Research overview', section: 'overview' },
  { id: 'studio', title: 'Scan review', section: 'studio', scoped: true },
  { id: 'scan-guide', title: 'Aneurysms and scan views', section: 'scan-guide' },
  {
    id: 'dataset', title: 'Evidence', section: 'dataset',
    children: [
      { id: 'patients', title: 'By patient' },
      { id: 'scans', title: 'By scan' },
      { id: 'lesions', title: 'By lesion' },
      { id: 'candidates', title: 'By candidate' },
    ],
  },
  {
    id: 'performance', title: 'Full results', section: 'overview', scoped: true,
    children: [
      { id: 'headline', title: 'Headline' },
      { id: 'candidate', title: 'Candidate level' },
      { id: 'lesion', title: 'Lesion level' },
      { id: 'scan', title: 'Scan level' },
      { id: 'patient', title: 'Patient level' },
    ],
  },
  { id: 'comparison', title: 'Model comparison', section: 'overview', scoped: true },
  { id: 'candidates', title: 'Candidate explorer', section: 'studio', scoped: true },
  { id: 'features', title: 'Feature analysis', section: 'dataset', scoped: true },
  { id: 'training', title: 'Training and experiments', section: 'dataset' },
  { id: 'pipeline', title: 'Research pipeline', section: 'dataset' },
  { id: 'protocol', title: 'Evaluation protocol', section: 'dataset' },
  { id: 'examiner', title: 'Examiner view', section: 'dataset' },
  { id: 'limitations', title: 'Limitations and readiness', section: 'dataset' },
  { id: 'exports', title: 'Exports and references', section: 'dataset' },
  {
    id: 'aneurysms', title: 'Understanding aneurysms', section: 'scan-guide',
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
  { id: 'atlas', title: 'Artery atlas', section: 'scan-guide' },
  { id: 'rupture', title: 'Rupture education', section: 'scan-guide' },
];

export const DEFAULT_ROUTE = 'overview';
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
