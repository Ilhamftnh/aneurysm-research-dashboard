import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import {
  api, fmt, type Candidate, type Clf, type Dataset, type Geometry, type Maybe,
  type ScanReview, type ScanRow, type Setting,
} from '../api';
import { Loading, Segmented, Unavailable, useDataset } from '../ui/primitives';
import { Viewport } from '../three/Viewport';
import { createStudioScene, type StudioHandle } from '../three/StudioScene';
import '../styles/scan-review.css';

type Coordinate = [number, number, number];
type Lesion = NonNullable<ScanReview['lesions']>[number];
type Finding = { kind: 'candidate'; item: Candidate } | { kind: 'reference'; item: Lesion };
type Filter = { classifier: Clf; setting: Setting };
type LesionOutcome = 'missed' | 'kept' | 'removed' | 'unavailable';
const LESION_LABELS: Record<LesionOutcome, string> = {
  missed: 'Missed by the first model', kept: 'Kept a matching mark',
  removed: 'Removed by the filter', unavailable: 'Decision unavailable',
};

const PLANES = [
  { key: 'axial', title: 'Axial', description: 'Horizontal slices stack from the base to the top of the head.',
    depth: 2, horizontal: 0, vertical: 1 },
  { key: 'coronal', title: 'Coronal', description: 'Front-facing slices move from the front to the back of the head.',
    depth: 1, horizontal: 0, vertical: 2 },
  { key: 'sagittal', title: 'Sagittal', description: 'Side-facing slices move from one side of the head to the other.',
    depth: 0, horizontal: 1, vertical: 2 },
] as const;
type Plane = (typeof PLANES)[number];
const PLANE_OPTIONS = PLANES.map(({ key, title }) => ({ value: key, label: title }));
const MODEL_NAMES: Record<Clf, string> = { rf: 'Random Forest', svm: 'SVM' };
const CLASSIFIERS = ['rf', 'svm'] as const;
const DEFAULT_FILTER: Filter = { classifier: 'rf', setting: 'aggressive' };

const WINDOW_PRESETS = {
  standard: { label: 'Standard', low: 1, high: 99.5 },
  vessels: { label: 'High signal', low: 38, high: 99.9 },
} as const;
type WindowPreset = keyof typeof WINDOW_PRESETS;

const OPPOSITE: Record<string, string> = { L: 'R', R: 'L', A: 'P', P: 'A', S: 'I', I: 'S' };
const DIRECTION: Record<string, string> = {
  L: 'Left', R: 'Right', A: 'Anterior', P: 'Posterior', S: 'Superior', I: 'Inferior',
};

function keep(candidate: Candidate, filter: Filter): boolean | undefined {
  return candidate.keep[filter.classifier]?.[filter.setting];
}

function decision(candidate: Candidate, filter: Filter): string {
  const kept = keep(candidate, filter);
  if (kept === undefined) return 'Decision unavailable';
  return kept ? 'Kept' : 'Removed';
}

function shortId(id: string, studyId: string): string {
  return id.startsWith(studyId + '_') ? id.slice(studyId.length + 1) : id;
}

function bounded(value: number, size: number) {
  return Math.max(0, Math.min(size - 1, Math.round(value)));
}

function sliceAt(position: Coordinate, shape: Coordinate): Coordinate {
  return [bounded(position[0], shape[0]), bounded(position[1], shape[1]), bounded(position[2], shape[2])];
}

export function ScanStudio() {
  const { dataset } = useDataset();
  return <ScanDataset key={dataset} dataset={dataset} />;
}

function ScanDataset({ dataset }: { dataset: Dataset }) {
  const [result, setResult] = useState<Maybe<{ rows: ScanRow[] }> | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api.scans(dataset).then(response => {
      if (!current) return;
      setResult(response);
      if (!response.available) return;
      const viewable = response.rows.filter(row => row.has_volume);
      const initial = viewable.find(row => row.missed > 0 && row.true_positives > 0)
        ?? viewable.find(row => row.missed > 0)
        ?? viewable.find(row => row.true_positives > 0)
        ?? viewable[0] ?? response.rows[0];
      setSubject(initial?.subject_id ?? null);
    });
    return () => { current = false; };
  }, [dataset, attempt]);

  const scans = result?.available ? result.rows : [];
  const study = scans.find(row => row.subject_id === subject);

  return (
    <section className="scan-review" aria-label="Retrospective scan review">
      <div className="sr-study">
        <div>
          <h1>Compare results on a brain scan</h1>
          <p>See which spots the first model marked and what the second model kept.</p>
        </div>
        {scans.length > 0 && (
          <label className="sr-control sr-study-select">
            <span>Recorded scan</span>
            <select value={subject ?? ''} onChange={event => setSubject(event.target.value)}>
              {scanGroups(scans).map(group => (
                <optgroup key={group.label} label={`${group.label} (${group.rows.length})`}>
                  {group.rows.map(row => (
                    <option key={row.subject_id} value={row.subject_id}>
                      {row.subject_id} — {scanSummary(row)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
      </div>

      {!result && <Loading what="the study list" />}
      {result && !result.available && (
        <ReviewError reason={result.reason} onRetry={() => {
          setResult(null);
          setAttempt(previous => previous + 1);
        }} />
      )}
      {result?.available && scans.length === 0 && (
        <Unavailable reason="This dataset has no recorded scans." />
      )}
      {study && <StudyReview key={study.subject_id} study={study} />}
    </section>
  );
}

function ReviewError({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  return (
    <div className="sr-error">
      <Unavailable reason={reason} />
      <button type="button" className="sr-button" onClick={onRetry}>Retry</button>
    </div>
  );
}

function StudyReview({ study }: { study: ScanRow }) {
  const [result, setResult] = useState<Maybe<ScanReview> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!study.has_volume) return;
    let current = true;
    api.review(study.subject_id).then(response => {
      if (!current) return;
      setResult(response.available && response.subject_id !== study.subject_id
        ? { available: false, reason: 'The response did not match the selected study.' }
        : response);
    });
    return () => { current = false; };
  }, [study.subject_id, study.has_volume, attempt]);

  if (!study.has_volume) return <Unavailable reason={`The image volume for ${study.subject_id} is unavailable.`} />;
  if (!result) return <Loading what={`study ${study.subject_id}`} />;
  if (!result.available) return (
    <ReviewError reason={`${study.subject_id} · ${result.reason}`} onRetry={() => {
      setResult(null);
      setAttempt(previous => previous + 1);
    }} />
  );
  return <StudyWorkspace review={result} study={study} />;
}

function StudyWorkspace({ review, study }: { review: ScanReview; study: ScanRow }) {
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [planeKey, setPlaneKey] = useState<Plane['key']>('axial');
  const [windowPreset, setWindowPreset] = useState<WindowPreset>('standard');
  const [showReference, setShowReference] = useState(true);
  const [showRemoved, setShowRemoved] = useState(false);
  const [show3D, setShow3D] = useState(false);
  const [selection, setSelection] = useState<Finding | null>(() => {
    const candidate = review.candidates.find(item => item.label === 'FP' && keep(item, DEFAULT_FILTER) === false)
      ?? review.candidates.find(item => item.label === 'TP') ?? review.candidates[0];
    return candidate ? { kind: 'candidate', item: candidate } : null;
  });
  const [startingExample, setStartingExample] = useState(selection !== null);
  const [cursor, setCursor] = useState<Coordinate>(() => selection ? sliceAt(selection.item.pos, review.shape) : [
    Math.floor(review.shape[0] / 2), Math.floor(review.shape[1] / 2),
    Math.floor(review.shape[2] / 2),
  ]);

  const ordered = [...review.candidates].sort((a, b) =>
    a.candidate_id.localeCompare(b.candidate_id, undefined, { numeric: true }));
  const matches = new Map(ordered.map(candidate => [candidate.candidate_id, candidate]));
  const falseAlarms = ordered.filter(candidate => candidate.label === 'FP');
  const summaries = CLASSIFIERS.map(classifier => ({
    classifier,
    ...summarizeFilter(review.lesions, falseAlarms, matches, { classifier, setting: filter.setting }),
  }));
  const activeSummary = summaries.find(summary => summary.classifier === filter.classifier) ?? summaries[0];
  const { removedAlarms, falseAlarmsRemaining, unknownAlarms, lost, aneurysmsKept, unknownAneurysms } = activeSummary;
  const missed = review.lesions?.filter(lesion => lesion.candidate_ids.length === 0) ?? [];
  const aneurysmsMarked = study.aneurysms - study.missed;
  const exampleMatch = ordered.find(candidate => candidate.label === 'TP' && keep(candidate, filter))
    ?? ordered.find(candidate => candidate.label === 'TP');
  const plane = PLANES.find(item => item.key === planeKey) ?? PLANES[0];

  const selectFinding = (finding: Finding) => {
    setStartingExample(false);
    if (finding.kind === 'reference') setShowReference(true);
    setSelection(finding);
    setCursor(sliceAt(finding.item.pos, review.shape));
  };
  const moveCursor = (location: Coordinate) => {
    setStartingExample(false);
    setCursor(location);
  };

  const orientationNote = review.axes
    ? review.obliquity_deg != null && review.obliquity_deg > 1
      ? 'This scan was taken at an angle, so the letters show the closest head directions.'
      : 'The letters show directions on the person’s head.'
    : 'Head direction labels are unavailable for this scan.';

  const n = study.aneurysms;
  const beforeAneurysmText = n ? `${aneurysmsMarked} of ${n}` : 'None in reference';
  const afterAneurysmText = !n ? beforeAneurysmText
    : aneurysmsKept === undefined || unknownAneurysms ? 'Unavailable' : `${aneurysmsKept} of ${n}`;
  const afterFalseAlarmText = unknownAlarms ? 'unavailable' : falseAlarmsRemaining;
  const removalText = unknownAlarms ? 'Unavailable' : `${removedAlarms.length} of ${falseAlarms.length}`;
  const falseAlarmRate = falseAlarms.length && !unknownAlarms
    ? `${Math.round(100 * removedAlarms.length / falseAlarms.length)}% removed`
    : falseAlarms.length ? 'Some filter decisions are missing' : 'No false alarms to remove';

  return (
    <>
      <div className="sr-controls" aria-label="Comparison settings">
        <label className="sr-control sr-control-inline">
          <span>Second-stage model</span>
          <select value={filter.classifier} onChange={event => {
            const classifier = event.target.value as Clf;
            setStartingExample(false);
            setFilter(current => ({ ...current, classifier }));
          }}>
            <option value="rf">Random Forest</option>
            <option value="svm">Support Vector Machine (SVM)</option>
          </select>
        </label>
        <label className="sr-control sr-control-inline">
          <span>Filter setting</span>
          <select value={filter.setting} onChange={event => {
            const setting = event.target.value as Setting;
            setStartingExample(false);
            setFilter(current => ({ ...current, setting }));
          }}>
            <option value="conservative">Conservative</option>
            <option value="primary">Primary (planned)</option>
            <option value="aggressive">Aggressive</option>
          </select>
        </label>
        <details className="sr-inline-help">
          <summary>How the models differ</summary>
          <p>The detector makes the first list of spots. Random Forest combines votes from many decision trees. An SVM uses a boundary between patterns learned during training. A stricter setting removes more marks on average and can remove marks that match aneurysms.</p>
        </details>
      </div>

      <dl className="sr-metrics" aria-label="Results on this scan" aria-live="polite">
        <div><dt>Aneurysms marked</dt>
          <dd><span className="n">{beforeAneurysmText}{n > 0 && <> <span aria-hidden="true">→</span><span className="vh"> to </span> {afterAneurysmText}</>}</span>
            <small>{n ? 'First model only → after the filter' : 'The study recorded none on this scan'}</small></dd></div>
        <div><dt>False alarms left</dt>
          <dd><span className="n">{falseAlarms.length} <span aria-hidden="true">→</span><span className="vh"> to </span> {afterFalseAlarmText}</span>
            <small>Marks that did not match an aneurysm</small></dd></div>
        <div className="sr-metric-removal"><dt>False alarms removed</dt>
          <dd><span className="n">{removalText}</span><small>{falseAlarmRate}</small></dd></div>
      </dl>
      <p className="sr-comparison-note">
        {study.missed > 0 && <>The first model missed <strong>{study.missed}</strong>.{' '}</>}
        {review.lesions && !unknownAneurysms && n > 0 &&
          <>The filter removed the last matching mark for <strong>{lost.length}</strong>.{' '}</>}
        The models are scored against aneurysm locations recorded in the study. <a href="#scan-guide">What is an aneurysm?</a>
      </p>

      <div className="sr-workspace">
        <section className="sr-viewer" aria-label="Side-by-side scan comparison">
          <div className="sr-viewer-header">
            <h2>Same scan, two results</h2>
            <span title={review.subject_id}>{review.subject_id}</span>
          </div>
          <div className="sr-view-tools">
            <Segmented options={PLANE_OPTIONS} value={planeKey} onChange={setPlaneKey} label="Brain section" />
            <label className="sr-control sr-control-inline">
              <span>Image contrast</span>
              <select value={windowPreset} onChange={event => setWindowPreset(event.target.value as WindowPreset)}>
                {Object.entries(WINDOW_PRESETS).map(([value, preset]) =>
                  <option key={value} value={value}>{preset.label}</option>)}
              </select>
            </label>
          </div>
          <p className="sr-plane-intro"><strong>{plane.title}</strong> · {plane.description} <a href="#scan-guide">How to read the scan</a></p>
          <div className="sr-planes">
            <SliceView plane={plane} review={review} cursor={cursor} selection={selection} preset={windowPreset}
              onCursor={moveCursor} onSelect={selectFinding} showReference={showReference} showRemoved={false} filter={null} />
            <SliceView plane={plane} review={review} cursor={cursor} selection={selection} preset={windowPreset}
              onCursor={moveCursor} onSelect={selectFinding} showReference={showReference} showRemoved={showRemoved} filter={filter} />
          </div>
          <SharedSlider plane={plane} shape={review.shape} cursor={cursor} onCursor={moveCursor} />
          <ul className="sr-legend" aria-label="Map symbols">
            <li><span aria-hidden="true" className="sr-key-ring" /> Model mark</li>
            {showReference && <li><span aria-hidden="true" className="sr-key-reference" /> Aneurysm recorded in study</li>}
            {showRemoved && <li><span aria-hidden="true" className="sr-key-removed">×</span> Removed mark (comparison only)</li>}
          </ul>
          <div className="sr-overlays">
            <label className="sr-check">
              <input type="checkbox" checked={showReference} onChange={event => {
                setShowReference(event.target.checked);
                if (!event.target.checked && selection?.kind === 'reference') setSelection(null);
              }} /> Show study annotations
            </label>
            <label className="sr-check">
              <input type="checkbox" checked={showRemoved} onChange={event => setShowRemoved(event.target.checked)} /> Show removed marks in comparison
            </label>
          </div>
          <p className="sr-viewer-note">The slider changes both images. Click either image to move the shared crosshair. Marks show the centers of model flags or study annotations. {orientationNote}</p>
          <details className="sr-reading-help">
            <summary>What am I looking at?</summary>
            <p>The scan is a stack of thin images of the head. Bright branching lines often show flowing blood. Brightness alone cannot identify an aneurysm. Use the squares to locate aneurysms recorded in the study and the letters on the image to tell left, right, front, back, top, and bottom.</p>
          </details>
        </section>

        <aside className="sr-findings" aria-label="Locations to explore">
          <div className="sr-findings-header">
            <h2>Explore locations</h2>
          </div>
          {startingExample && selection?.kind === 'candidate' && selection.item.label === 'FP'
            && keep(selection.item, filter) === false && <p className="sr-start-example">
              The scan opens at a false alarm. The highlighted ring in the baseline image shows the mark the filter removed.
            </p>}
          <div className="sr-examples">
            {removedAlarms[0] && <button type="button" className="sr-button" onClick={() =>
              selectFinding({ kind: 'candidate', item: removedAlarms[0] })}>Show a removed false alarm</button>}
            {exampleMatch && <button type="button" className="sr-button" onClick={() => {
              setShowReference(true);
              selectFinding({ kind: 'candidate', item: exampleMatch });
            }}>Show a mark matching an aneurysm</button>}
            {lost[0] && <button type="button" className="sr-button" onClick={() =>
              selectFinding({ kind: 'reference', item: lost[0] })}>Show an aneurysm lost to the filter</button>}
            {missed[0] && <button type="button" className="sr-button" onClick={() =>
              selectFinding({ kind: 'reference', item: missed[0] })}>Show an aneurysm the first model missed</button>}
          </div>
          <FindingDetail selection={selection} marks={matches} filter={filter} showReference={showReference} />
          <details className="sr-findings-list">
            <summary>Show all {ordered.length} model marks</summary>
            <div className="sr-findings-scroll">
              {ordered.map((candidate, index) => (
                <button key={candidate.candidate_id} type="button" className="sr-finding"
                  aria-pressed={selection?.kind === 'candidate' && selection.item.candidate_id === candidate.candidate_id}
                  onClick={() => selectFinding({ kind: 'candidate', item: candidate })}>
                  <span>Mark {index + 1}</span>
                  <span>{decision(candidate, filter)}{showReference && candidate.label === 'TP' ? ' · Aneurysm match' : ''}</span>
                </button>
              ))}
              {ordered.length === 0 && <p className="sr-list-note">The detector made no marks on this scan.</p>}
            </div>
          </details>
          {showReference && <details className="sr-findings-list">
            <summary>Show aneurysms recorded in the study</summary>
            <div className="sr-findings-scroll">
              {review.lesions?.map((lesion, index) => {
                const outcome = referenceDecision(lesion, matches, filter);
                return <button key={lesion.lesion_id} type="button" className={`sr-finding${outcome === 'kept' ? '' : ' sr-finding-missed'}`}
                  aria-pressed={selection?.kind === 'reference' && selection.item.lesion_id === lesion.lesion_id}
                  onClick={() => selectFinding({ kind: 'reference', item: lesion })}>
                  <span>Aneurysm {index + 1}</span><span>{LESION_LABELS[outcome]}</span>
                </button>;
              })}
              {review.lesions?.length === 0 && <p className="sr-list-note">The study recorded no aneurysms on this scan.</p>}
              {!review.lesions && <p className="sr-list-note">{review.annotation_reason ?? 'Study locations are unavailable.'}</p>}
            </div>
          </details>}
        </aside>
      </div>

      <details className="sr-3d sr-outcomes">
        <summary>Compare both second-stage models on this scan</summary>
        <div className="sr-outcome-table" tabIndex={0} aria-label="Model counts table">
          <table>
            <thead><tr><th scope="col">Framework</th><th scope="col">Aneurysms marked</th>
              <th scope="col">False alarms left</th><th scope="col">False alarms removed</th></tr></thead>
            <tbody>
              <tr><th scope="row">Detector only</th><td>{beforeAneurysmText}</td><td>{falseAlarms.length}</td><td>0</td></tr>
              {summaries.map(summary => <tr key={summary.classifier}>
                <th scope="row">Detector + {MODEL_NAMES[summary.classifier]}</th>
                <td>{!n ? beforeAneurysmText : summary.aneurysmsKept == null || summary.unknownAneurysms
                  ? 'Unavailable' : `${summary.aneurysmsKept} of ${n}`}</td>
                <td>{summary.unknownAlarms ? 'Unavailable' : summary.falseAlarmsRemaining}</td>
                <td>{summary.unknownAlarms ? 'Unavailable' : summary.removedAlarms.length}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <p>Both second-stage rows use the filter strength selected above.</p>
      </details>

      <details className="sr-3d" onToggle={event => setShow3D(event.currentTarget.open)}>
        <summary>Explore the scan in 3D</summary>
        <p>A view made from the brightest regions of this scan with the selected two-stage result.</p>
        {show3D && <Reconstruction review={review} filter={filter} showReference={showReference} showRemoved={showRemoved}
          selected={selection?.kind === 'candidate' ? selection.item.candidate_id : undefined}
          choose={candidate => selectFinding({ kind: 'candidate', item: matches.get(candidate.candidate_id) ?? candidate })} />}
      </details>
    </>
  );
}

const plural = (n: number, one: string) => (n === 1 ? one : one + 's');

/* 59 identifiers in a row told a reader nothing about which scan was worth
   opening, so the one that happens to sort first was the only one anyone
   saw. Each is now described by what is in it, and the list is grouped with
   the scans that cost the detector something at the top — those are the
   ones an examiner asks about. */
function scanSummary(row: ScanRow) {
  const parts: string[] = [];
  if (row.aneurysms === 0) parts.push('control scan, no aneurysm');
  else parts.push(`${row.aneurysms} ${plural(row.aneurysms, 'aneurysm')}`);
  if (row.missed > 0) parts.push(`${row.missed} missed by the detector`);
  parts.push(`${row.false_positives} ${plural(row.false_positives, 'false alarm')}`);
  if (!row.has_volume) parts.push('volume unavailable');
  return parts.join(' · ');
}

function scanGroups(scans: ScanRow[]) {
  const groups = [
    { label: 'Detector missed an aneurysm', rows: scans.filter(r => r.missed > 0) },
    { label: 'Aneurysm found by the detector',
      rows: scans.filter(r => r.aneurysms > 0 && r.missed === 0) },
    { label: 'Control scans, no aneurysm recorded', rows: scans.filter(r => r.aneurysms === 0) },
  ];
  return groups.filter(g => g.rows.length > 0);
}

function summarizeFilter(lesions: ScanReview['lesions'], falseAlarms: Candidate[], marks: ReadonlyMap<string, Candidate>, filter: Filter) {
  const removedAlarms = falseAlarms.filter(candidate => keep(candidate, filter) === false);
  const falseAlarmsRemaining = falseAlarms.filter(candidate => keep(candidate, filter) === true).length;
  const decisions = lesions?.map(lesion => ({ lesion, outcome: referenceDecision(lesion, marks, filter) }));
  return {
    removedAlarms, falseAlarmsRemaining,
    unknownAlarms: falseAlarms.length - removedAlarms.length - falseAlarmsRemaining,
    lost: decisions?.filter(item => item.outcome === 'removed').map(item => item.lesion) ?? [],
    aneurysmsKept: decisions?.filter(item => item.outcome === 'kept').length,
    unknownAneurysms: decisions?.some(item => item.outcome === 'unavailable'),
  };
}

function referenceDecision(lesion: Lesion, marks: ReadonlyMap<string, Candidate>, filter: Filter): LesionOutcome {
  if (lesion.candidate_ids.length === 0) return 'missed';
  const decisions = lesion.candidate_ids.map(id => {
    const candidate = marks.get(id);
    return candidate ? keep(candidate, filter) : undefined;
  });
  if (decisions.some(value => value === true)) return 'kept';
  return decisions.every(value => value === false) ? 'removed' : 'unavailable';
}

function FindingDetail({ selection, marks, filter, showReference }: {
  selection: Finding | null; marks: ReadonlyMap<string, Candidate>; filter: Filter; showReference: boolean;
}) {
  if (!selection) return <p className="sr-inspector-empty">Choose an example to move both images to the same spot.</p>;
  const candidate = selection.kind === 'candidate' ? selection.item : null;
  const score = candidate && (filter.classifier === 'rf' ? candidate.rf_score : candidate.svm_score);
  return (
    <div className="sr-inspector" aria-live="polite">
      <p><strong>{selection.kind === 'reference' ? 'Study aneurysm' : 'Model mark'}</strong></p>
      <dl>
        <div><dt>Detector only</dt><dd>{selection.kind === 'reference' && !selection.item.candidate_ids.length ? 'Missed' : 'Marked'}</dd></div>
        <div><dt>After the filter</dt><dd>{selection.kind === 'candidate'
          ? decision(selection.item, filter)
          : LESION_LABELS[referenceDecision(selection.item, marks, filter)]}</dd></div>
        <div><dt>Study annotation</dt><dd>{!showReference ? 'Hidden' : !candidate || candidate.label === 'TP' ? 'Aneurysm match' : 'No match (false alarm)'}</dd></div>
      </dl>
      {score != null && <details className="sr-score">
        <summary>Model score</summary>
        <p>{fmt(score, 4)}. The filter uses this number to decide which marks to keep. A score is different from a chance of having an aneurysm.</p>
      </details>}
    </div>
  );
}

function SharedSlider({ plane, shape, cursor, onCursor }: {
  plane: Plane; shape: Coordinate; cursor: Coordinate; onCursor: (next: Coordinate) => void;
}) {
  const index = cursor[plane.depth];
  const count = shape[plane.depth];
  return (
    <div className="sr-slice-input">
      <div><label htmlFor="sr-slice-index">{plane.title} slice</label><output aria-hidden="true">{index + 1} of {count}</output></div>
      <input id="sr-slice-index" type="range" min={1} max={count} value={index + 1}
        aria-valuetext={`${index + 1} of ${count}`}
        onChange={event => {
          const location = [...cursor] as Coordinate;
          location[plane.depth] = bounded(Number(event.target.value) - 1, count);
          onCursor(location);
        }} />
    </div>
  );
}

function SliceView({ plane, review, cursor, selection, preset, onCursor, onSelect, showReference, showRemoved, filter }: {
  plane: Plane; review: ScanReview; cursor: Coordinate; selection: Finding | null;
  preset: WindowPreset; onCursor: (next: Coordinate) => void; onSelect: (finding: Finding) => void;
  showReference: boolean; showRemoved: boolean; filter: Filter | null;
}) {
  const { horizontal, vertical, depth, key, title } = plane;
  const numSlices = review.shape[depth];
  const index = cursor[depth];
  const width = review.shape[horizontal];
  const height = review.shape[vertical];
  const ratio = width * (review.spacing_mm?.[horizontal] ?? 1)
    / (height * (review.spacing_mm?.[vertical] ?? 1));
  const stage = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setStageSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const imageWidth = Math.min(stageSize.width, stageSize.height * ratio);
  const horizontalDirection = review.axes?.[horizontal];
  const verticalDirection = review.axes?.[vertical];
  const left = horizontalDirection ? OPPOSITE[horizontalDirection] : '';
  const bottom = verticalDirection ? OPPOSITE[verticalDirection] : '';
  const toPercent = (coordinate: Coordinate) => ({
    left: `${(coordinate[horizontal] + 0.5) / width * 100}%`,
    top: `${(height - coordinate[vertical] - 0.5) / height * 100}%`,
  });
  const jump = (event: MouseEvent<HTMLImageElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const location = [...cursor] as Coordinate;
    location[horizontal] = bounded((event.clientX - rect.left) / rect.width * width - 0.5, width);
    location[vertical] = bounded((rect.bottom - event.clientY) / rect.height * height - 0.5, height);
    onCursor(location);
  };

  const { low, high } = WINDOW_PRESETS[preset];
  const src = `/api/scan/${encodeURIComponent(review.subject_id)}/slice.png?plane=${key}&index=${index}&lo=${low}&hi=${high}`;
  const inSlice = (pos: Coordinate) => bounded(pos[depth], numSlices) === index;
  const sliceMarks = review.candidates.filter(candidate => inSlice(candidate.pos));
  const visible = filter ? sliceMarks.filter(candidate => keep(candidate, filter) === true) : sliceMarks;
  const removed = filter && showRemoved ? sliceMarks.filter(candidate => keep(candidate, filter) === false) : [];
  const reference = showReference ? review.lesions?.filter(lesion => inSlice(lesion.pos)) : [];
  const caption = filter ? `Detector + ${MODEL_NAMES[filter.classifier]}` : 'Detector only';
  const candidateMark = (candidate: Candidate, wasRemoved = false) => {
    const selected = selection?.kind === 'candidate' && selection.item.candidate_id === candidate.candidate_id;
    const name = shortId(candidate.candidate_id, review.subject_id);
    return <button type="button" key={candidate.candidate_id} tabIndex={selected ? 0 : -1}
      className={`sr-point${wasRemoved ? ' sr-removed-point' : ''}${selected ? ' sr-point-active' : ''}`}
      style={toPercent(candidate.pos)} aria-label={wasRemoved ? `Removed mark ${name} (comparison only)` : `Model mark ${name}`}
      aria-pressed={selected} onClick={() => onSelect({ kind: 'candidate', item: candidate })}>
      {wasRemoved && <span aria-hidden="true">×</span>}
    </button>;
  };
  return (
    <figure className="sr-plane">
      <figcaption>
        <span><strong>{caption}</strong><small>{filter ? 'Two-stage framework' : 'Baseline'}</small></span>
        <span className="sr-slice-count">{visible.length} {visible.length === 1 ? 'mark' : 'marks'} on this slice</span>
      </figcaption>
      <div className="sr-plane-stage" ref={stage}>
        <SliceImage key={src} src={src} label={`${caption}, ${title.toLowerCase()} slice ${index + 1} of scan ${review.subject_id}`}
          width={imageWidth} height={imageWidth / ratio} onClick={jump}>
          <span className="sr-crosshair" style={toPercent(cursor)} aria-hidden="true" />
          {visible.map(candidate => candidateMark(candidate))}
          {removed.map(candidate => candidateMark(candidate, true))}
          {reference?.map(lesion => {
            const active = selection?.kind === 'reference' && selection.item.lesion_id === lesion.lesion_id;
            return <button type="button" key={lesion.lesion_id} tabIndex={active ? 0 : -1}
              className={`sr-point sr-reference-point${active ? ' sr-point-active' : ''}`}
              style={toPercent(lesion.pos)} aria-label="Aneurysm recorded in the study" aria-pressed={active}
              onClick={() => onSelect({ kind: 'reference', item: lesion })} />;
          })}
          {horizontalDirection && verticalDirection && (
            <>
              <abbr title={DIRECTION[left]} className="sr-orientation sr-ori-left">{left}</abbr>
              <abbr title={DIRECTION[horizontalDirection]} className="sr-orientation sr-ori-right">{horizontalDirection}</abbr>
              <abbr title={DIRECTION[verticalDirection]} className="sr-orientation sr-ori-top">{verticalDirection}</abbr>
              <abbr title={DIRECTION[bottom]} className="sr-orientation sr-ori-bottom">{bottom}</abbr>
            </>
          )}
        </SliceImage>
      </div>
    </figure>
  );
}

function SliceImage({ src, label, width, height, onClick, children }: {
  src: string; label: string; width: number; height: number;
  onClick: (event: MouseEvent<HTMLImageElement>) => void;
  children: ReactNode;
}) {
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  return (
    <>
      <div className="sr-slice-content" style={{ width, height }}>
        <img alt={label} src={src} hidden={state !== 'ready'} onClick={onClick}
          onLoad={() => setState('ready')} onError={() => setState('unavailable')} />
        {state === 'ready' && width > 0 && children}
      </div>
      {state === 'loading' && <span className="sr-slice-status" aria-hidden="true">Loading slice</span>}
      {state === 'unavailable' && <span className="sr-slice-status" role="status">Slice unavailable</span>}
    </>
  );
}

function Reconstruction({ review, filter, showReference, showRemoved, selected, choose }: {
  review: ScanReview; filter: Filter; showReference: boolean; showRemoved: boolean;
  selected?: string; choose: (candidate: Candidate) => void;
}) {
  const [result, setResult] = useState<Maybe<Geometry> | null>(null);
  const scene = useRef<StudioHandle | null>(null);
  useEffect(() => {
    let current = true;
    api.geometry(review.subject_id).then(response => {
      if (current) setResult(response);
    });
    return () => { current = false; };
  }, [review.subject_id]);

  useEffect(() => {
    const handle = scene.current;
    if (!handle || !result?.available || result.subject_id !== review.subject_id) return;
    handle.load({
      ...result,
      candidates: showReference ? review.candidates
        : review.candidates.map(candidate => ({ ...candidate, label: 'FP' })),
      lesions: showReference ? review.lesions ?? [] : [],
    });
    handle.set('showGroundTruth', showReference);
    handle.setModel(filter.classifier, filter.setting);
    handle.set('filtered', true);
    handle.set('showRejected', showRemoved);
    handle.select('');
    if (selected) handle.select(selected);
  }, [result, review, showReference]);

  useEffect(() => {
    const handle = scene.current;
    if (!handle) return;
    handle.setModel(filter.classifier, filter.setting);
    handle.set('filtered', true);
    handle.set('showRejected', showRemoved);
    handle.select(selected ?? '');
  }, [filter, selected, showRemoved]);

  if (!result) return <Loading what="the reconstruction" />;
  if (!result.available) return <Unavailable reason={result.reason} />;
  if (result.subject_id !== review.subject_id) {
    return <Unavailable reason="The reconstruction did not match the selected study." />;
  }
  return (
    <Viewport className="sr-reconstruction-view"
      create={host => createStudioScene(host, { onSelect: choose })}
      onReady={handle => { scene.current = handle; }}
      badge={review.subject_id} hint="Drag to rotate · scroll to zoom · select a marker" />
  );
}
