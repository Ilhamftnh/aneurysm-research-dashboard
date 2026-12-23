/* Compare on real scans.
 *
 * Everything needed for the comparison is on one screen: choose a scan, choose
 * the filter, and see the same view before and after it. A removed candidate
 * stays in the right-hand picture as a grey cross, so nothing has to be
 * remembered from one side to the other. The panel on the right explains the
 * selected candidate with its own measurements.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Icon } from '../shell/Icon';
import {
  api, type Candidate, type Clf, type Dataset, type Geometry, type Maybe,
  type ScanReview, type ScanRow, type Setting,
} from '../api';
import { Loading, Segmented, Unavailable, useDataset } from '../ui/primitives';
import { CountUp } from '../live/bits';
import { MeasureChart } from '../live/MeasureChart';
import { VesselCompare } from '../live/VesselCompare';
import { MODEL_NAME, NO_FILTER, SETTING_NAME, SETTING_NOTE, WITH_FILTER } from '../naming';
import type { FeatureValue } from '../radiomics';
import { LEAD_SCAN } from './Start';
import '../styles/scan-review.css';
import '../styles/radiomics.css';

type Coordinate = [number, number, number];
type Lesion = NonNullable<ScanReview['lesions']>[number];
type Filter = { classifier: Clf; setting: Setting };
type Picked = { kind: 'candidate'; item: Candidate } | { kind: 'missed'; item: Lesion };

const PLANES = [
  { key: 'axial', title: 'Axial', depth: 2, horizontal: 0, vertical: 1 },
  { key: 'coronal', title: 'Coronal', depth: 1, horizontal: 0, vertical: 2 },
  { key: 'sagittal', title: 'Sagittal', depth: 0, horizontal: 1, vertical: 2 },
] as const;
type Plane = (typeof PLANES)[number];
const SLAB = 6;                       // slices either side in the thick view
const OPPOSITE: Record<string, string> = { L: 'R', R: 'L', A: 'P', P: 'A', S: 'I', I: 'S' };
const DIRECTION: Record<string, string> = { L: 'Left', R: 'Right', A: 'Front', P: 'Back', S: 'Top', I: 'Bottom' };
const plural = (n: number, one: string) => (n === 1 ? one : one + 's');
const keep = (c: Candidate, f: Filter) => c.keep[f.classifier]?.[f.setting];
const bounded = (v: number, size: number) => Math.max(0, Math.min(size - 1, Math.round(v)));
const sliceAt = (p: Coordinate, s: Coordinate): Coordinate => [bounded(p[0], s[0]), bounded(p[1], s[1]), bounded(p[2], s[2])];

export function ScanStudio() {
  const { dataset, setDataset } = useDataset();
  return <ScanDataset key={dataset} dataset={dataset} onDataset={setDataset} />;
}

function ScanDataset({ dataset, onDataset }: { dataset: Dataset; onDataset: (d: Dataset) => void }) {
  const [result, setResult] = useState<Maybe<{ rows: ScanRow[] }> | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    api.scans(dataset).then(r => {
      if (!on) return;
      setResult(r);
      if (!r.available) return;
      const open = r.rows.filter(row => row.has_volume);
      setSubject((open.find(row => row.subject_id === LEAD_SCAN) ?? open.find(row => row.true_positives > 0) ?? open[0] ?? r.rows[0])?.subject_id ?? null);
    });
    return () => { on = false; };
  }, [dataset]);
  const scans = result?.available ? result.rows : [];
  const study = scans.find(row => row.subject_id === subject);
  return (
    <section className="scan-review" aria-label="Compare a scan before and after the filter">
      <header className="sc-head">
        <h1>Before and after the filter</h1>
        <label><span>Test scans from</span><select value={dataset} onChange={e => onDataset(e.target.value as Dataset)}>
          <option value="internal">Lausanne</option><option value="external">Royal Brisbane</option></select></label>
        <label className="sc-scan"><span>Scan</span>
          <select value={subject ?? ''} onChange={e => setSubject(e.target.value)}>
            {examples(scans).length > 0 && <optgroup label="Good examples to start with">
              {examples(scans).map(({ row, label }) => <option key={'x' + row.subject_id} value={row.subject_id}>{label}</option>)}</optgroup>}
            {groups(scans).map(g => <optgroup key={g.label} label={`${g.label} (${g.rows.length})`}>
              {g.rows.map(row => <option key={row.subject_id} value={row.subject_id}>{row.subject_id}: {row.false_positives} false positives</option>)}</optgroup>)}
          </select></label>
      </header>
      {!result ? <Loading what="the scans" /> : !result.available ? <Unavailable reason={result.reason} />
        : !study ? <Unavailable reason="This test set has no recorded scans." /> : <Study key={study.subject_id} study={study} />}
    </section>
  );
}

/* One example of each situation worth seeing, chosen by rule. */
function examples(scans: ScanRow[]) {
  const open = scans.filter(r => r.has_volume);
  return [
    { row: open.find(r => r.subject_id === LEAD_SCAN) ?? open.find(r => r.aneurysms === 1 && !r.missed), label: 'One aneurysm, found' },
    { row: open.find(r => r.aneurysms > 1 && !r.missed), label: 'More than one aneurysm' },
    { row: open.find(r => r.missed > 0), label: 'One aneurysm, missed' },
    { row: open.find(r => r.aneurysms === 0), label: 'Healthy scan, no aneurysm' },
  ].filter((e): e is { row: ScanRow; label: string } => !!e.row);
}
function groups(scans: ScanRow[]) {
  const ex = new Set(examples(scans).map(e => e.row.subject_id)), rest = scans.filter(r => !ex.has(r.subject_id));
  return [
    { label: '3D U-Net missed an aneurysm', rows: rest.filter(r => r.missed > 0) },
    { label: 'Aneurysm found', rows: rest.filter(r => r.aneurysms > 0 && !r.missed) },
    { label: 'Healthy scans', rows: rest.filter(r => r.aneurysms === 0) },
  ].filter(g => g.rows.length);
}

function Study({ study }: { study: ScanRow }) {
  const [review, setReview] = useState<Maybe<ScanReview> | null>(null);
  useEffect(() => {
    if (!study.has_volume) return;
    let on = true;
    api.review(study.subject_id).then(r => { if (on) setReview(r); });
    return () => { on = false; };
  }, [study]);
  if (!study.has_volume) return <Unavailable reason={`The image file for ${study.subject_id} is not available.`} />;
  if (!review) return <Loading what="the scan" />;
  if (!review.available) return <Unavailable reason={review.reason} />;
  return <Workspace review={review} study={study} />;
}

function Workspace({ review, study }: { review: ScanReview; study: ScanRow }) {
  const [filter, setFilter] = useState<Filter>({ classifier: 'rf', setting: 'aggressive' });
  const [view, setView] = useState<'slices' | '3d'>('slices');
  const [planeKey, setPlane] = useState<Plane['key']>('axial');
  const [thick, setThick] = useState<'thick' | 'thin'>('thick');
  const [geometry, setGeometry] = useState<Maybe<Geometry> | null>(null);
  const plane = PLANES.find(p => p.key === planeKey)!;
  const marks = review.candidates;
  const missed = review.lesions?.filter(l => !l.candidate_ids.length) ?? [];
  const wrong = useMemo(() => marks.filter(c => c.label === 'FP'), [marks]);
  const found = useMemo(() => marks.filter(c => c.label === 'TP'), [marks]);
  const removed = wrong.filter(c => keep(c, filter) === false), left = wrong.filter(c => keep(c, filter));
  const foundLesions = review.lesions?.filter(l => l.candidate_ids.length) ?? [];
  const byId = new Map(marks.map(c => [c.candidate_id, c]));
  const stillFound = review.lesions ? foundLesions.filter(l => l.candidate_ids.some(id => { const c = byId.get(id); return c && keep(c, filter); })).length : found.filter(c => keep(c, filter)).length;
  const foundBefore = study.aneurysms - study.missed;

  const [picked, setPicked] = useState<Picked | null>(() => {
    const c = found[0] ?? (missed.length ? undefined : wrong[0]);
    return c ? { kind: 'candidate', item: c } : missed[0] ? { kind: 'missed', item: missed[0] } : null;
  });
  const [cursor, setCursor] = useState<Coordinate>(() => sliceAt(picked?.item.pos ?? review.shape.map(n => n / 2) as Coordinate, review.shape));
  const pick = (p: Picked) => { setPicked(p); setCursor(sliceAt(p.item.pos, review.shape)); };
  const next = (list: Candidate[]) => {
    const at = picked?.kind === 'candidate' ? list.findIndex(c => c.candidate_id === picked.item.candidate_id) : -1;
    pick({ kind: 'candidate', item: list[(at + 1) % list.length] });
  };
  /* One row per kind of spot. Each click moves to the next one, and the count
     says which one is on screen. */
  const jump = (list: Candidate[], mark: ReactNode, name: string) => {
    const at = picked?.kind === 'candidate' ? list.findIndex(c => c.candidate_id === picked.item.candidate_id) : -1;
    return <button type="button" className={at >= 0 ? 'on' : ''} onClick={() => next(list)}>{mark}{name}
      <small>{at >= 0 ? `${at + 1} of ${list.length}` : list.length}</small><Icon name="chevron" size={14} /></button>;
  };
  useEffect(() => {
    if (view !== '3d' || geometry) return;
    let on = true;
    api.geometry(review.subject_id).then(r => { if (on) setGeometry(r); });
    return () => { on = false; };
  }, [view, geometry, review.subject_id]);

  const capBefore = <><h2>{NO_FILTER}</h2><p><b>{marks.length}</b> {plural(marks.length, 'candidate')} on this scan</p></>;
  const keptAll = marks.filter(c => keep(c, filter)).length;
  const capAfter = <><h2>{WITH_FILTER}</h2><p><b>{keptAll}</b> kept, <b>{marks.length - keptAll}</b> removed</p></>;
  const half = thick === 'thick' ? SLAB : 0;

  return (
    <>
      <div className="sc-tools">
        <div><span>Filter model</span><Segmented<Clf> label="Filter model" value={filter.classifier} onChange={classifier => setFilter(f => ({ ...f, classifier }))}
          options={[{ value: 'rf', label: MODEL_NAME.rf }, { value: 'svm', label: MODEL_NAME.svm }]} /></div>
        <div><span>Setting</span><Segmented<Setting> label="Setting" value={filter.setting} onChange={setting => setFilter(f => ({ ...f, setting }))}
          options={(Object.keys(SETTING_NAME) as Setting[]).map(value => ({ value, label: SETTING_NAME[value] }))} /></div>
        <p>{keptAll === marks.length ? 'This filter setting removed nothing on this scan.' : SETTING_NOTE[filter.setting].plain}</p>
      </div>

      <div className="sc-work">
        <div className="sc-stage panel-dark">
          {view === '3d' ? (!geometry ? <Loading what="the arteries" /> : !geometry.available ? <Unavailable reason={geometry.reason} />
            : <VesselCompare geometry={geometry} kept={c => !!keep(byId.get(c.candidate_id) ?? c, filter)} left={capBefore} right={capAfter} spin={false}
                selected={picked?.kind === 'candidate' ? picked.item.candidate_id : undefined}
                onSelect={c => pick({ kind: 'candidate', item: byId.get(c.candidate_id) ?? c })} />)
            : <>
              <div className="sc-panes">
                <SliceView caption={capBefore} name={NO_FILTER} plane={plane} review={review} cursor={cursor} half={half} picked={picked} onCursor={setCursor} onPick={pick} filter={null} missed={missed} />
                <SliceView caption={capAfter} name={WITH_FILTER} plane={plane} review={review} cursor={cursor} half={half} picked={picked} onCursor={setCursor} onPick={pick} filter={filter} missed={missed} />
              </div>
              <SharedSlider plane={plane} shape={review.shape} cursor={cursor} onCursor={setCursor} />
            </>}
          <div className="sc-foot">
            <Segmented<'slices' | '3d'> label="View" value={view} onChange={setView} options={[{ value: 'slices', label: 'Scan images' }, { value: '3d', label: '3D arteries' }]} />
            {view === 'slices' ? <><Segmented<Plane['key']> label="Direction of view" value={planeKey} onChange={setPlane} options={PLANES.map(p => ({ value: p.key, label: p.title }))} />
              <Segmented<'thick' | 'thin'> label="Slice thickness" value={thick} onChange={setThick} options={[{ value: 'thick', label: `${SLAB * 2 + 1} slices` }, { value: 'thin', label: '1 slice' }]} /></>
              : <span>Drag to turn both pictures</span>}
            <ul className="key"><li><i className="real" />Real aneurysm</li><li><i className="false" />False positive</li><li><span className="x" aria-hidden="true">×</span>Removed</li>
              {missed.length > 0 && <li><i className="sq-miss" />Missed by the 3D U-Net</li>}</ul>
          </div>
        </div>

        <aside className="card sc-side" aria-label="Counts and selected candidate">
          <table aria-live="polite">
            <thead><tr><td /><th scope="col">Before</th><th scope="col">After</th></tr></thead>
            <tbody>
              <tr><th scope="row">False positives</th><td>{wrong.length}</td><td><CountUp value={left.length} from={wrong.length} /></td></tr>
              <tr><th scope="row">Aneurysms found</th><td>{study.aneurysms ? foundBefore : '—'}</td><td className={stillFound < foundBefore ? 'bad' : ''}>{study.aneurysms ? stillFound : '—'}</td></tr>
            </tbody>
          </table>
          <p className="sc-sum">{study.aneurysms ? <>This scan has {study.aneurysms} {plural(study.aneurysms, 'aneurysm')}.</> : 'This is a healthy scan. It has no aneurysm.'}</p>
          <div className="sc-jump">
            <h3>Show me on the scan</h3>
            <div className="sc-go">
              {found.length > 0 && jump(found, <i className="dot real" />, 'Real aneurysm')}
              {removed.length > 0 && jump(removed, <span className="x" aria-hidden="true">×</span>, 'False positive, removed')}
              {left.length > 0 && jump(left, <i className="dot" />, 'False positive, not removed')}
              {missed.length > 0 && <button type="button" className={picked?.kind === 'missed' ? 'on' : ''} onClick={() => pick({ kind: 'missed', item: missed[0] })}><i className="sq-miss" />Aneurysm the 3D U-Net missed</button>}
            </div>
          </div>
          <Why picked={picked} filter={filter} />
        </aside>
      </div>
    </>
  );
}

/* Why the filter kept or removed it: the decision, then the measurements. */
function Why({ picked, filter }: { picked: Picked | null; filter: Filter }) {
  const { dataset } = useDataset();
  const id = picked?.kind === 'candidate' ? picked.item.candidate_id : null;
  const [values, setValues] = useState<{ id: string; f: FeatureValue[] } | null>(null);
  useEffect(() => {
    if (!id) return; let on = true;
    api.candidateFeatures(id, dataset).then(r => { if (on && r.available) setValues({ id, f: r.features }); });
    return () => { on = false; };
  }, [id, dataset]);
  if (!picked) return <p className="sc-why">Select a mark in either picture.</p>;
  if (picked.kind === 'missed') return <div className="sc-why"><h3>Missed aneurysm</h3><p>The 3D U-Net did not mark this aneurysm. The filter only checks marked spots, so it could not bring it back.</p></div>;
  const c = picked.item, real = c.label === 'TP', on = keep(c, filter);
  const right = real === !!on;
  return (
    <div className="sc-why" aria-live="polite">
      <h3>{real ? 'Real aneurysm' : 'False positive'}: <span className={right ? 'yes' : 'no'}>{on ? 'kept' : 'removed'}</span></h3>
      <p>{right ? 'The filter made the right decision.' : real ? 'The filter made a mistake.' : 'The filter did not catch this one.'}</p>
      <MeasureChart compact groups={['shape', 'texture', 'location']} series={[{ id: 'c', name: real ? 'This aneurysm' : 'This false positive', values: values?.id === id ? values.f : null }]} />
      <a href="#radiomics">What these measurements mean</a>
    </div>
  );
}

function SharedSlider({ plane, shape, cursor, onCursor }: {
  plane: Plane; shape: Coordinate; cursor: Coordinate; onCursor: (next: Coordinate) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const index = cursor[plane.depth];
  const count = shape[plane.depth];
  const latest = useRef({ cursor, onCursor });
  latest.current = { cursor, onCursor };
  const go = (value: number) => {
    const location = [...latest.current.cursor] as Coordinate;
    location[plane.depth] = bounded(value, count);
    latest.current.onCursor(location);
  };
  useEffect(() => {
    if (!playing) return;
    let step = 1;
    const timer = setInterval(() => {
      if (document.hidden) return;
      const at = latest.current.cursor[plane.depth];
      if (at + step >= count || at + step < 0) step = -step;
      go(at + step);
    }, 90);
    return () => clearInterval(timer);
  }, [playing, plane, count]);
  return (
    <div className="sr-slice-input">
      <button type="button" onClick={() => setPlaying(value => !value)} aria-label={playing ? 'Pause' : 'Play through the scan'}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor">
          {playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 4.8v14.4L19.5 12z" />}</svg>
      </button>
      <label htmlFor="sr-slice-index" className="vh">{plane.title} slice</label>
      <input id="sr-slice-index" type="range" min={1} max={count} value={index + 1}
        style={{ '--fill': `${index / Math.max(1, count - 1) * 100}%` } as React.CSSProperties}
        aria-valuetext={`${index + 1} of ${count}`}
        onChange={event => { setPlaying(false); go(Number(event.target.value) - 1); }} />
      <output aria-hidden="true">{index + 1} / {count}</output>
    </div>
  );
}

function SliceView({ caption, name, plane, review, cursor, half, picked, onCursor, onPick, filter, missed }: {
  caption: ReactNode; name: string; plane: Plane; review: ScanReview; cursor: Coordinate; half: number; picked: Picked | null;
  onCursor: (c: Coordinate) => void; onPick: (p: Picked) => void; filter: Filter | null; missed: Lesion[];
}) {
  const { horizontal, vertical, depth, key, title } = plane;
  const count = review.shape[depth], index = cursor[depth];
  const width = review.shape[horizontal], height = review.shape[vertical];
  const ratio = width * (review.spacing_mm?.[horizontal] ?? 1) / (height * (review.spacing_mm?.[vertical] ?? 1));
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setBox({ width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }, []);
  const w = Math.min(box.width, box.height * ratio);
  const h = review.axes?.[horizontal], v = review.axes?.[vertical];
  const at = (c: Coordinate) => ({ left: `${(c[horizontal] + .5) / width * 100}%`, top: `${(height - c[vertical] - .5) / height * 100}%` });
  const near = (p: Coordinate) => Math.abs(bounded(p[depth], count) - index) <= half;
  const jump = (e: MouseEvent<HTMLImageElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), to = [...cursor] as Coordinate;
    to[horizontal] = bounded((e.clientX - r.left) / r.width * width - .5, width);
    to[vertical] = bounded((r.bottom - e.clientY) / r.height * height - .5, height);
    onCursor(to);
  };
  const src = `/api/scan/${encodeURIComponent(review.subject_id)}/slice.png?plane=${key}&index=${index}&slab=${half}&hi=99.8&gamma=2.4`;
  return (
    <figure className="sc-pane">
      <figcaption>{caption}</figcaption>
      <div ref={stage}>
        <SliceImage key={review.subject_id + key} src={src} label={`${name}, ${title.toLowerCase()} view, slice ${index + 1} of ${count}`} width={w} height={w / ratio} onClick={jump}>
          {review.candidates.filter(c => near(c.pos)).map(c => {
            const gone = filter ? keep(c, filter) === false : false, real = c.label === 'TP';
            const on = picked?.kind === 'candidate' && picked.item.candidate_id === c.candidate_id;
            return <button key={c.candidate_id} type="button" className={'sc-mark' + (real ? ' real' : '') + (gone ? ' gone' : '') + (on ? ' on' : '')} style={at(c.pos)}
              aria-pressed={on} aria-label={`${real ? 'Real aneurysm' : 'False positive'}${filter ? gone ? ', removed' : ', kept' : ''}`} onClick={() => onPick({ kind: 'candidate', item: c })}>{gone && '×'}</button>;
          })}
          {missed.filter(l => near(l.pos)).map(l => <button key={l.lesion_id} type="button" className="sc-mark miss" style={at(l.pos)} aria-label="Aneurysm missed by the 3D U-Net" onClick={() => onPick({ kind: 'missed', item: l })} />)}
          {h && v && <>
            <abbr title={DIRECTION[OPPOSITE[h]]} className="sr-orientation sr-ori-left">{OPPOSITE[h]}</abbr><abbr title={DIRECTION[h]} className="sr-orientation sr-ori-right">{h}</abbr>
            <abbr title={DIRECTION[v]} className="sr-orientation sr-ori-top">{v}</abbr><abbr title={DIRECTION[OPPOSITE[v]]} className="sr-orientation sr-ori-bottom">{OPPOSITE[v]}</abbr></>}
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
  /* The previous slice stays up until the next one has arrived, so scrolling
     never flashes to an empty frame. */
  const [shown, setShown] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    const next = new Image();
    next.onload = () => { if (on) { setShown(src); setFailed(false); } };
    next.onerror = () => { if (on) setFailed(true); };
    next.src = src;
    return () => { on = false; };
  }, [src]);
  return (
    <>
      <div className="sr-slice-content" style={{ width, height }}>
        {shown && !failed && <img alt={label} src={shown} onClick={onClick} />}
        {shown && !failed && width > 0 && children}
      </div>
      {!shown && !failed && <span className="sr-slice-status" aria-hidden="true">Loading slice</span>}
      {failed && <span className="sr-slice-status" role="status">Slice unavailable</span>}
    </>
  );
}
