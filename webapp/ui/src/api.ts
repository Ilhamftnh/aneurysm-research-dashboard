/* Typed access to the research API.
 *
 * Every endpoint answers either {available:true, ...} or
 * {available:false, reason}. That asymmetry is the backbone of this
 * application's honesty: an empty chart and a missing results file look
 * identical in a browser and mean entirely different things, so the second
 * form is rendered as a panel naming the file and the command that produces
 * it, never as a blank.
 *
 * Nothing here holds a research figure. Every number on screen is fetched.
 */

import { systemName } from './naming';

export type Maybe<T> = ({ available: true } & T) | { available: false; reason: string };

const cache = new Map<string, Promise<unknown>>();

async function get<T>(path: string): Promise<Maybe<T>> {
  const hit = cache.get(path);
  if (hit) return hit as Promise<Maybe<T>>;
  const p = (async (): Promise<Maybe<T>> => {
    try {
      const r = await fetch(path);
      if (!r.ok) {
        return {
          available: false,
          reason: `The server returned ${r.status} for ${path}. If this ` +
                  `persists, check the terminal running uvicorn for a traceback.`,
        };
      }
      return (await r.json()) as Maybe<T>;
    } catch (e) {
      return {
        available: false,
        reason: `Could not reach ${path}. Is the server still running? ` +
                `(${(e as Error).message})`,
      };
    }
  })();
  cache.set(path, p);
  void p.then(result => {
    if (!result.available && cache.get(path) === p) cache.delete(path);
  });
  return p;
}

/* Deliberately uncached: these change with a control the user is moving, and
   caching them would fill memory with single-use responses. */
async function live<T>(path: string): Promise<Maybe<T>> {
  try {
    const r = await fetch(path);
    if (!r.ok) return { available: false, reason: `HTTP ${r.status} for ${path}` };
    return (await r.json()) as Maybe<T>;
  } catch (e) {
    return { available: false, reason: (e as Error).message };
  }
}

const qs = (o: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();

/* ------------------------------------------------------------- types */

export type Dataset = 'internal' | 'external';
export type Clf = 'rf' | 'svm';
export type Setting = 'conservative' | 'primary' | 'aggressive';

export interface Meta {
  title: string; modality: string; status: string; disclaimer: string;
  datasets: { key: Dataset; label: string }[];
  models: { name: string; present: boolean; count: number; pattern: string }[];
}

export interface Counts {
  key: string; label: string; accession: string; modality: string;
  patients: number; scans: number; aneurysms: number;
  scans_with_aneurysm: number; control_scans: number; candidates: number;
  true_positives: number; false_positives: number; missed_lesions: number;
  axial_slices?: number; mean_slices?: number;
}

export interface Summary {
  counts: Counts;
  headline: {
    baseline: { sensitivity: number; fp_per_scan: number; precision: number };
    best: { setting: string; sensitivity: number; fp_per_scan: number;
            precision: number; fp_rejected: number };
    sensitivity_cost_pp: number;
  };
  development: { scans: number; aneurysms: number; candidates: number;
                 folds: number; patients: number };
}

export interface GainLoss {
  label: string; classifier: string; setting: string;
  scans: number; lesions_annotated: number;
  gain: {
    fp_before: number; fp_after: number; fp_removed: number;
    fp_rejected_pct: number | null;
    fp_per_scan_before: number; fp_per_scan_after: number;
    precision_before_pct: number; precision_after_pct: number;
  };
  loss: {
    lesions_annotated: number;
    lesions_detected_before: number; lesions_detected_after: number;
    lesions_lost_to_filter: number; lesions_never_proposed: number;
    sensitivity_before_pct: number | null; sensitivity_after_pct: number | null;
  };
  modelled_time: { seconds_per_candidate: number;
                   seconds_saved_per_scan: number; status: string; basis: string };
  missed_lesion_scans: { subject_id: string; n_gt_lesions: number;
                         n_detected_lesions: number; n_missed_lesions: number;
                         n_candidates: number }[];
  source: string;
}

export interface Cell2x2 {
  tp: number; fp: number; fn: number; tn: number | null;
  tn_defined: boolean;
  [k: string]: number | boolean | null;
}

export interface MatrixRow {
  model: string; setting: string; family: string; label: string;
  dataset: string; cohort: string; rule: string; source: string;
  candidate: Cell2x2 & { total: number; accuracy_pct: number | null;
                         precision_pct: number | null };
  lesion: { tp: number; fn: number; tn: null; annotated: number;
            never_proposed: number; lost_to_filter: number;
            sensitivity_pct: number | null; tn_defined: false };
  scan: Cell2x2 & { scans: number; positive: number; control: number;
                    specificity_pct: number | null };
  patient: Cell2x2 & { patients: number; positive: number; control: number;
                       specificity_pct: number | null };
  sensitivity_pct: number | null;
  precision_pct: number | null;
  precision_candidate_pct: number | null;
  precision_definitions_agree: boolean;
  recall_pct: number | null;
  f1: number | null;
  fp_per_scan: number | null;
  fp_rejected_pct: number | null;
  candidates_retained: number;
  candidates_rejected: number;
  /** False alarms rejected by the filter (first-pass false alarms minus those retained). Null for the baseline. */
  fp_removed: number | null;
  processing_time_s: number | null;
  modelled_review_time_s_per_scan: number | null;
}

export interface MetricDef {
  name: string; level: string; plain: string; formula: string;
  numerator: string; denominator: string; note: string;
}

export interface Matrix {
  dataset: string; cohort: string; accession: string; modality: string;
  scans: number; patients: number; lesions: number; candidates: number;
  positive_scans: number; control_scans: number; fp_proposed: number;
  seconds_per_candidate: number;
  levels: Record<string, string>;
  metrics: MetricDef[];
  rows: MatrixRow[];
  notes: string[];
}

export interface Candidate {
  candidate_id: string;
  pos: [number, number, number];
  voxel: { z: number; y: number; x: number };
  label: 'TP' | 'FP';
  n_voxels: number;
  location_prior: number | null;
  unet_mean_prob: number | null;
  unet_max_prob: number | null;
  rf_score: number | null;
  svm_score: number | null;
  keep: Record<Clf, Record<Setting, boolean>>;
}

export interface Geometry {
  subject_id: string; shape: [number, number, number]; spacing: number[];
  vessel: { threshold: number; percentile: number; n_voxels_total: number;
            n_points_sent: number; points: number[]; intensity: number[] };
  /* The vessel mask as a triangle mesh: the same thresholded voxels as the
     point cloud, turned into a surface so the tree reads as arteries. */
  surface?: { sigma: number; level: number; n_vertices: number;
              n_faces: number; vertices: number[]; faces: number[] } | null;
  /* Everything with signal in it, heavily decimated: a faint shell so the
     arteries are seen inside a head. Same volume, same subject. */
  head?: { threshold: number; percentile: number; n_points_sent: number;
           points: number[];
           surface?: { sigma: number; level: number; step: number;
                       n_vertices: number; n_faces: number;
                       vertices: number[]; faces: number[] } | null };
  /* Every annotated aneurysm on this scan, from the expert mask.
     `proposed_by` is null when the detector never put a region near it -
     which is the only way such an aneurysm can appear on screen at all. */
  lesions?: { lesion_id: string; pos: [number, number, number];
              n_voxels: number; proposed_by: string | null }[];
  candidates: Candidate[];
}

export interface ScanReview {
  subject_id: string;
  shape: [number, number, number];
  spacing_mm: [number, number, number] | null;
  axes: [string, string, string] | null;
  obliquity_deg: number | null;
  candidates: Candidate[];
  lesions: { lesion_id: string; pos: [number, number, number]; n_voxels: number;
             proposed_by: string | null; candidate_ids: string[] }[] | null;
  annotation_reason: string | null;
}

/** One candidate's recorded scores and decisions, from /api/candidates. */
export interface FieldMark {
  candidate_id: string; subject_id: string; label: 'TP' | 'FP';
  rf_score: number; svm_score: number;
  rf_keep_conservative: number; rf_keep_primary: number; rf_keep_aggressive: number;
  svm_keep_conservative: number; svm_keep_primary: number; svm_keep_aggressive: number;
}
export interface StatRow {
  Cohort: string; Test: string; Comparison: string; Metric: string;
  Value: number | null; CI_low: number | null; CI_high: number | null; p_value: number | null;
}

export interface ScanRow {
  subject_id: string; patient: string; aneurysms: number; candidates: number;
  true_positives: number; false_positives: number; missed: number;
  has_volume: boolean; has_mask: boolean;
}

export interface Fact {
  value: string; ci: string | null; headline: string; population: string;
  denominator: string; source: string; year: number; url: string | null;
  explanation: string; caveat: string;
}

export interface ExaminerQ {
  section: string; support: 'directly' | 'partially' | 'not_evaluated';
  q: string; a: string; evidence: string[]; goto: string;
}

export interface Readiness {
  dimension: string; verdict: string; level: 'strong' | 'moderate' | 'weak';
  note: string;
}

/* --------------------------------------------------------------- api */

export const api = {
  meta: () => get<Meta>('/api/meta'),
  summary: (d: Dataset) => get<Summary>(`/api/summary?dataset=${d}`),
  /* Rows are renamed here, once, so no page can show the API's own keys. */
  matrix: (d: Dataset) => get<Matrix>(`/api/matrix?dataset=${d}`).then(r => r.available
    ? { ...r, rows: r.rows.map(row => ({ ...row, label: systemName(row) })) } : r),
  gainLoss: (q: { dataset: Dataset; clf: Clf; setting: Setting;
                  seconds_per_candidate?: number }) =>
    get<GainLoss>('/api/gain-loss?' + qs(q)),
  gainLossLive: (q: { dataset: Dataset; clf: Clf; setting: Setting;
                      seconds_per_candidate: number }) =>
    live<GainLoss>('/api/gain-loss?' + qs(q)),
  scans: (d: Dataset) => get<{ rows: ScanRow[]; with_volume: number }>(
    `/api/scans?dataset=${d}`),
  fieldMarks: (d: Dataset) => get<{ rows: FieldMark[] }>(
    `/api/candidates?dataset=${d}&limit=5000`),
  review: (id: string) => get<ScanReview>(`/api/scan/${encodeURIComponent(id)}/review`),
  geometry: (id: string) => get<Geometry>(
    `/api/scan/${encodeURIComponent(id)}/geometry`),
  facts: () => get<{ rows: Fact[] }>('/api/medical-facts'),
  glossary: () => get<{ rows: { term: string; plain: string }[] }>(
    '/api/glossary'),
  examiner: () => get<{ rows: ExaminerQ[]; sections: string[];
                        counts: Record<string, number>; total: number }>(
    '/api/examiner'),
  readiness: () => get<{ rows: Readiness[] }>('/api/readiness'),
  datasets: () => get<{ rows: Record<string, unknown>[] }>('/api/datasets'),
  pipeline: () => get<{ stages: Record<string, unknown>[] }>('/api/pipeline'),
  features: () => get<{ rows: Record<string, unknown>[] }>('/api/features'),
  importance: () => get<{ rows: Record<string, unknown>[];
                          reason?: string }>('/api/feature-importance'),
  stats: () => get<Record<string, unknown>>('/api/statistics'),
  prior: () => get<{ rows: Record<string, unknown>[] }>('/api/location-prior'),
  exports: () => get<{ rows: { file: string; description: string;
                               present: boolean; bytes: number }[] }>(
    '/api/exports'),
  candidateFeatures: (id: string, d: Dataset) => get<{
    candidate_id: string;
    features: { feature: string; value: number;
                median_tp: number | null; median_fp: number | null }[];
  }>(`/api/candidate/${encodeURIComponent(id)}/features?dataset=${d}`),
};

/* ------------------------------------------------------------ format */

export const fmt = (v: number | null | undefined, dp = 2): string =>
  v == null || !isFinite(v) ? '—' : v.toFixed(dp);

export const int = (v: number | null | undefined): string =>
  v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString();

/* One decimal place by default. Percentages were written at two decimals
   here and at one on the Overview, so the same figure read as 92.68% on one
   page and 92.7% on another. The full results matrix and the confusion
   summaries pass 2 explicitly: those are the tables an examiner checks
   against the manuscript, and the extra digit belongs there. */
export const pct = (v: number | null | undefined, dp = 1): string =>
  v == null || !isFinite(v) ? '—' : `${v.toFixed(dp)}%`;
