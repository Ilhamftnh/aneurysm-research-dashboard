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

export const PRIMARY_LINKS: { id: Section; title: string; short: string;
  icon: IconName }[] = [
  { id: 'overview', title: 'Overview & results', short: 'Overview', icon: 'matrix' },
  { id: 'studio', title: 'Scan review', short: 'Review', icon: 'scan' },
  { id: 'scan-guide', title: 'Learn: aneurysms', short: 'Learn', icon: 'anatomy' },
  { id: 'dataset', title: 'Methods & evidence', short: 'Methods', icon: 'data' },
];

const ROUTES: Route[] = [
  { id: 'overview', title: 'Results', section: 'overview' },
  { id: 'studio', title: 'Scan Review', section: 'studio', scoped: true },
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
