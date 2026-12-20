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
    /* Order: the anatomy, then the lesion, then the healthy wall as its
       comparison, then rupture and why detection matters. */
    children: [
      { id: 'brain', title: 'The brain' },
      { id: 'arteries', title: 'Circle of Willis' },
      { id: 'aneurysm', title: 'The aneurysm' },
      { id: 'healthy', title: 'Healthy artery' },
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

export const DATASETS: { key: Dataset; name: string; detail: string; scans: number }[] = [
  { key: 'internal', name: 'Lausanne', detail: 'Held-out', scans: 59 },
  { key: 'external', name: 'Royal Brisbane', detail: 'External', scans: 50 },
];

/* The rail, grouped by what a reader is trying to do rather than by what
   the pages hold. The order of the groups is the order to read them in.
   Pages that were reachable only from inside Methods & evidence - Model
   comparison, Limitations, the Artery atlas, the Candidate explorer - are
   named here instead. */
export const NAV_GROUPS: {
  label: string;
  items: { id: string; label: string; icon: IconName }[];
}[] = [
  {
    label: 'Start here',
    items: [
      { id: 'overview', label: 'Overview', icon: 'home' },
      { id: 'aneurysms', label: 'Understanding aneurysms', icon: 'anatomy' },
      { id: 'atlas', label: 'Artery atlas', icon: 'droplet' },
    ],
  },
  {
    label: 'See it work',
    items: [
      { id: 'scan-guide', label: 'How to read a scan', icon: 'ruler' },
      { id: 'studio', label: 'Scan review', icon: 'scan' },
      { id: 'candidates', label: 'Candidate explorer', icon: 'list' },
    ],
  },
  {
    label: 'What it achieved',
    items: [
      { id: 'comparison', label: 'Model comparison', icon: 'compare' },
      { id: 'performance', label: 'Full results', icon: 'matrix' },
    ],
  },
  {
    label: 'How we know',
    items: [
      { id: 'dataset', label: 'Methods and evidence', icon: 'data' },
      { id: 'limitations', label: 'Limitations', icon: 'warn' },
    ],
  },
];

/* A page not named in the rail still marks the rail entry it belongs
   under, so the reader is never left with nothing highlighted. */
const RAIL_IDS = new Set(NAV_GROUPS.flatMap(g => g.items.map(i => i.id)));
const SECTION_OWNER: Record<string, string> = {
  overview: 'overview', studio: 'studio', 'scan-guide': 'scan-guide', dataset: 'dataset',
};
export function railCurrent(route: string) {
  if (RAIL_IDS.has(route)) return route;
  const section = byId(route)?.section;
  return section ? SECTION_OWNER[section] : undefined;
}

export function parseHash(hash: string): { route: string; sub: string | null } {
  const [id, sub] = hash.replace(/^#/, '').split('/');
  const route = byId(id);
  return {
    route: route?.id ?? DEFAULT_ROUTE,
    sub: route?.children?.some(child => child.id === sub) ? sub : null,
  };
}
