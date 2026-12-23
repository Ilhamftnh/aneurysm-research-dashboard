import type { ComponentType } from 'react';

/* Every page may receive the deep-linked child from the route, e.g.
   `#performance/lesion` -> sub = "lesion". Pages that have no such state
   ignore it. */
export interface PageProps { sub?: string | null }
import { Start } from './Start';
import { Overview } from './Overview';
import { Aneurysms } from './Aneurysms';
import { Rupture } from './Rupture';
import { Atlas } from './Atlas';
import { ScanStudio } from './ScanStudio';
import { Radiomics } from './Radiomics';
import { ScanGuide } from './ScanGuide';
import { Comparison } from './Comparison';
import { Candidates } from './Candidates';
import { Performance } from './Performance';
import { DatasetPage } from './Dataset';
import { Examiner, Limitations } from './Review';
import { Exports, Features, Pipeline, Protocol, Training } from './Method';

export const PAGES: Record<string, ComponentType<PageProps>> = {
  start: Start,
  overview: Overview,
  aneurysms: Aneurysms,
  rupture: Rupture,
  atlas: Atlas,
  studio: ScanStudio,
  radiomics: Radiomics,
  'scan-guide': ScanGuide,
  comparison: Comparison,
  candidates: Candidates,
  performance: Performance,
  dataset: DatasetPage,
  features: Features,
  training: Training,
  pipeline: Pipeline,
  protocol: Protocol,
  examiner: Examiner,
  limitations: Limitations,
  exports: Exports,
};
