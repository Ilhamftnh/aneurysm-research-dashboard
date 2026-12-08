/* Overview & results.
 *
 * Reading order, each section answering one question:
 *   1. Key result    — how far did filtering cut false alarms on the internal
 *                      test, and how many recorded aneurysms did it keep?
 *   2. Cost          — where did aneurysms and candidates go at each stage?
 *   3. Compare       — how does the same setting behave on the external
 *                      validation set, a different evaluation context?
 *   4. Terms / scope — definitions and what the study did not measure.
 *
 * One filter-setting control at the top drives every section. Every figure
 * is read from /api/matrix rows; none is typed in here. In particular
 * "false alarms rejected" is row.fp_removed, never candidates_rejected,
 * which also counts true candidates the filter discarded.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { api, fmt, int, pct, type Matrix, type MatrixRow, type Maybe } from '../api';
import { DATASETS } from '../shell/routes';
import { Icon } from '../shell/Icon';
import { Loading, Unavailable } from '../ui/primitives';
import { useReveal, useTween, usePrefersReducedMotion } from '../ui/motion';
import '../styles/research-overview.css';

type Results = {
  scans: number;
  candidates: number;
  fpProposed: number;
  lesions: number;
  control: number;
  baseline: MatrixRow;
  filters: MatrixRow[];
};
type Ready = Results & { available: true };

/* The two datasets are different evaluation contexts, named the same way
   everywhere on the page. */
const CONTEXT: Record<string, { role: string; blurb: string }> = {
  internal: { role: 'Internal test',
    blurb: 'Held-out scans from the original data source.' },
  external: { role: 'External validation',
    blurb: 'Scans from a second hospital, a different evaluation context.' },
};

const rowKey = (row: MatrixRow) => row.family + ':' + row.setting;

/* False alarms rejected = first-pass false alarms − false alarms retained.
   Same definition as the server's fp_removed; derived here only when a
   server started before that field existed omits it. Never candidates_rejected. */
const fpRemoved = (row: MatrixRow, baseline: MatrixRow) => row.family === 'baseline'
  ? null : row.fp_removed ?? baseline.candidate.fp - row.candidate.fp;

function filterName(row: MatrixRow) {
  if (row.family === 'baseline') return 'First pass (no filter)';
  if (row.family === 'prior-art') return 'Size filter · reference method';
  const model = row.family === 'rf' ? 'Random Forest' : 'SVM';
  const strength = row.setting === 'Aggressive' ? 'strict'
    : row.setting === 'Primary' ? 'balanced' : 'conservative';
  return model + ' · ' + strength;
}

/* Primary goal: fewest false alarms per scan. Ties go to the setting that
   keeps more recorded aneurysms. */
function rank(a: MatrixRow, b: MatrixRow) {
  return ((a.fp_per_scan ?? Infinity) - (b.fp_per_scan ?? Infinity))
    || (b.lesion.tp - a.lesion.tp);
}
const lowest = (rows: MatrixRow[]) => [...rows].sort(rank)[0];

function readResults(response: Maybe<Matrix>): Maybe<Results> {
  if (!response.available) return response;
  const baseline = response.rows.find(row => row.family === 'baseline');
  const filters = response.rows.filter(row =>
    (row.family === 'rf' || row.family === 'svm' || row.family === 'prior-art')
      && row.fp_per_scan != null);
  return baseline && filters.length
    ? { available: true, scans: response.scans, candidates: response.candidates,
        fpProposed: response.fp_proposed, lesions: response.lesions,
        control: response.control_scans, baseline, filters }
    : { available: false, reason: 'The first-pass or filter results for this dataset are missing from the results table.' };
}

const s = (n: number, one: string, many = one + 's') => (n === 1 ? one : many);

export function Overview() {
  const [results, setResults] = useState<Array<Maybe<Results> | null>>(
    () => DATASETS.map(() => null));
  const [choice, setChoice] = useState('lowest');
  /* The setting under the pointer or keyboard focus, shared by every chart
     so the same setting lights up wherever it appears. */
  const [hot, setHot] = useState<string | null>(null);

  const keyRef = useReveal<HTMLElement>();
  const costRef = useReveal<HTMLElement>();
  const compareRef = useReveal<HTMLElement>();
  const termsRef = useReveal<HTMLElement>();

  useEffect(() => {
    let active = true;
    DATASETS.forEach(({ key }, index) => {
      api.matrix(key).then(response => {
        if (!active) return;
        const next = readResults(response);
        setResults(current => current.map((item, i) => (i === index ? next : item)));
      });
    });
    return () => { active = false; };
  }, []);

  const available = results.flatMap(r => (r?.available ? [r] : []));
  const options = [...new Map(available.flatMap(r =>
    r.filters.map(row => [rowKey(row), row] as const))).values()];

  const pick = (data: Ready) => choice === 'lowest'
    ? lowest(data.filters)
    : data.filters.find(row => rowKey(row) === choice) ?? null;

  /* One shared false-alarm axis for every comparison chart. */
  const fpMax = Math.max(10, ...available.flatMap(r => [r.baseline, ...r.filters]
    .map(row => Math.ceil((row.fp_per_scan ?? 0) / 10) * 10)));

  const internalIndex = DATASETS.findIndex(d => d.key === 'internal');
  const internal = results[internalIndex];
  const lead = internal?.available ? internal : null;
  const leadRow = lead ? pick(lead) : null;
  const leadName = DATASETS[internalIndex]?.name ?? '';

  return (
    <div className="research-overview">
      <header className="ro-head">
        <div>
          <h1>Research overview</h1>
          <p className="ro-lede">
            How much a second-stage filter reduced false alarms from a 3D U-Net aneurysm
            detector, and what it cost in recorded aneurysms.
          </p>
          <p className="ro-scope">
            <Icon name="info" size={14} /> Recorded research results on previously collected
            TOF-MRA scans. This dashboard does not analyse new scans and is not clinically validated.
          </p>
        </div>
        <nav className="ro-toc" aria-label="On this page">
          <a href="#ro-key">Key result</a>
          <a href="#ro-cost">What filtering cost</a>
          <a href="#ro-compare">Compare by dataset</a>
          <a href="#ro-terms">Terms</a>
        </nav>
      </header>

      <div className="ro-control" role="group" aria-label="Filter setting shown on this page">
        <label>
          <span>Filter setting</span>
          <select value={choice} onChange={e => setChoice(e.target.value)}
                  disabled={!options.length} aria-describedby="ro-control-note">
            <option value="lowest">Lowest false alarms per scan (per dataset)</option>
            {options.map(row => (
              <option key={rowKey(row)} value={rowKey(row)}>{filterName(row)}</option>
            ))}
          </select>
        </label>
        <p id="ro-control-note">
          Drives every section below. “Lowest false alarms” is the study’s primary
          ranking, not a clinical recommendation.
        </p>
        <ul className="ro-legend" aria-label="Colour key">
          <li><i className="k-base" />First pass</li>
          <li><i className="k-after" />After filter</li>
          <li><i className="k-lost" />Lost or missed aneurysm</li>
        </ul>
      </div>

      {/* ----------------------------------------------------- 1. key result */}
      <section id="ro-key" className="ro-section reveal" ref={keyRef} aria-labelledby="ro-key-title">
        <header className="ro-section-head">
          <p className="ro-eyebrow">1 · Key result · {CONTEXT.internal.role}</p>
          <h2 id="ro-key-title">How far did filtering cut false alarms?</h2>
        </header>
        {!internal ? <Loading what="internal test results" />
          : !lead ? <Unavailable reason={(internal as { reason: string }).reason} />
          : !leadRow ? <Unavailable reason="The selected filter setting was not evaluated on the internal test." />
          : <KeyResult data={lead} row={leadRow} name={leadName}
                       isLowest={rowKey(leadRow) === rowKey(lowest(lead.filters))}
                       hot={hot} setHot={setHot} />}
      </section>

      {/* ---------------------------------------------------- 2. the cost */}
      <section id="ro-cost" className="ro-section reveal" ref={costRef} aria-labelledby="ro-cost-title">
        <header className="ro-section-head">
          <p className="ro-eyebrow">2 · What filtering cost · {CONTEXT.internal.role}</p>
          <h2 id="ro-cost-title">Where did the aneurysms and candidates go?</h2>
          <p>Read this before the percentages. Each stage shows counts out of the stage before it.</p>
        </header>
        {lead && leadRow ? <Cost data={lead} row={leadRow} />
          : internal ? null : <Loading what="lesion accounting" />}
        <p className="ro-next"><a href="#ro-compare">Next: does this hold on the external validation set? <Icon name="chevron" size={13} /></a></p>
      </section>

      {/* ------------------------------------------------- 3. compare */}
      <section id="ro-compare" className="ro-section ro-compare reveal" ref={compareRef}
               aria-labelledby="ro-compare-title">
        <header className="ro-section-head">
          <p className="ro-eyebrow">3 · Compare results by dataset</p>
          <h2 id="ro-compare-title">Does the reduction hold on a second hospital’s scans?</h2>
          <p>
            The internal test and external validation are different evaluation contexts: different
            hospitals, scan counts and numbers of recorded aneurysms. Compare the direction and size of
            each change, not just the final values.
          </p>
          <p className="ro-rule">
            <strong>How settings are ranked.</strong> Fewest false alarms per scan first; ties go to the
            setting that keeps more recorded aneurysms. Aneurysms found are shown as the cost of each
            setting, not as a second goal. Both charts share one axis.
          </p>
        </header>
        <div className="ro-datasets">
          {DATASETS.map(({ key, name }, index) => {
            const data = results[index];
            const ctx = CONTEXT[key] ?? { role: key, blurb: '' };
            return (
              <article className="ro-dataset" key={key} aria-labelledby={'ro-ds-' + key}>
                <header className="ro-dataset-head">
                  <p className="ro-eyebrow">{ctx.role}</p>
                  <h3 id={'ro-ds-' + key}>{name}</h3>
                  <p>{ctx.blurb}{data?.available && <> {int(data.scans)} scans · {int(data.lesions)} recorded aneurysms.</>}</p>
                </header>
                {!data ? <Loading what={name + ' results'} />
                  : !data.available ? <Unavailable reason={data.reason} />
                  : <DatasetCard data={data} selected={pick(data)} fpMax={fpMax}
                                 hot={hot} setHot={setHot} onPick={setChoice} />}
              </article>
            );
          })}
        </div>
        <p className="ro-next">
          <a href="#comparison">All settings, curves and confusion matrices: Model comparison <Icon name="chevron" size={13} /></a>
        </p>
      </section>

      {/* --------------------------------------------------- 4. terms */}
      <section id="ro-terms" className="ro-section reveal" ref={termsRef} aria-labelledby="ro-terms-title">
        <header className="ro-section-head">
          <p className="ro-eyebrow">4 · Terms and scope</p>
          <h2 id="ro-terms-title">What the words on this page mean</h2>
        </header>
        <dl className="ro-terms">
          <div><dt>Candidate</dt><dd>A region proposed by the first-stage detector (a 3D U-Net). Also called a mark.</dd></div>
          <div><dt>Recorded aneurysm</dt><dd>An aneurysm present in the study’s reference annotations.</dd></div>
          <div><dt>False alarm</dt><dd>A candidate that does not match a recorded aneurysm under the project’s evaluation rules.</dd></div>
          <div><dt>Retained / rejected</dt><dd>What the filter does to a candidate. Rejected candidates include both false alarms and, sometimes, candidates on real aneurysms.</dd></div>
          <div><dt>Missed by the detector</dt><dd>A recorded aneurysm with no matching candidate from the first stage. No filter can recover it.</dd></div>
          <div><dt>Lost during filtering</dt><dd>A recorded aneurysm that had a matching candidate before filtering but none retained after.</dd></div>
          <div><dt>Sensitivity</dt><dd>Recorded aneurysms found, divided by all recorded aneurysms.</dd></div>
          <div><dt>Specificity (scan level)</dt><dd>Scans with no recorded aneurysm that were left with no retained candidate, divided by all such scans. Undefined when a dataset has none.</dd></div>
        </dl>
        <div className="ro-scope-box">
          <p>
            <strong>What the study measured.</strong> Computer candidates compared with reference annotations on
            saved research scans. Reading time, specialists’ decisions and patient outcomes were not measured.
          </p>
          <div className="ro-links">
            <a href="#dataset">Datasets and methods</a>
            <a href="#limitations">Study limitations</a>
            <a href="#studio">Open Scan review</a>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ================================================================ 1 */

function KeyResult({ data, row, name, isLowest, hot, setHot }: {
  data: Ready; row: MatrixRow; name: string; isLowest: boolean;
  hot: string | null; setHot: (k: string | null) => void;
}) {
  const L = row.lesion;
  const fpTween = useTween(row.fp_per_scan);
  const series = [data.baseline, ...data.filters].sort((a, b) => -rank(a, b));

  return (
    <div className="ro-key">
      <div className="ro-key-main">
        <p className="ro-takeaway" aria-live="polite">
          On the {name} internal test ({int(data.scans)} scans), <strong>{filterName(row)}</strong> cut
          false alarms from <strong>{fmt(data.baseline.fp_per_scan)}</strong> to{' '}
          <strong>{fmt(row.fp_per_scan)} per scan</strong> and kept{' '}
          <strong>{int(L.tp)} of {int(L.annotated)}</strong> recorded aneurysms.{' '}
          {int(L.never_proposed)} {s(L.never_proposed, 'was', 'were')} missed by the detector and{' '}
          <span className="ro-loss">{int(L.lost_to_filter)} {s(L.lost_to_filter, 'was', 'were')} lost during filtering</span>.
        </p>
        <p className="ro-focus"><strong>Focus on:</strong> the drop in false alarms per scan, then the lost-during-filtering count beside it.</p>

        <div className="ro-stats">
          <div className="ro-stat">
            <span className="k">False alarms per scan</span>
            <b className="v">{fmt(fpTween)}</b>
            <span className="n">First pass {fmt(data.baseline.fp_per_scan)} · lower is better</span>
            <Lollipop rows={series} selected={row} hot={hot} setHot={setHot} />
            <span className="n">Each stem is one tested setting{isLowest ? '; the highlighted one is the lowest' : ''}.</span>
          </div>
          <div className="ro-stat ro-stat-ring">
            <Ring value={row.fp_rejected_pct} />
            <div>
              <span className="k">First-pass false alarms rejected</span>
              <b className="v sm">{int(fpRemoved(row, data.baseline))} <em>of {int(data.fpProposed)}</em></b>
              <span className="n">{int(row.candidate.fp)} false alarms still retained</span>
            </div>
          </div>
          <div className="ro-stat">
            <span className="k">Recorded aneurysms found</span>
            <b className="v">{int(L.tp)} <em>of {int(L.annotated)}</em></b>
            <span className="n">Sensitivity {pct(L.sensitivity_pct, 1)} · first pass {int(data.baseline.lesion.tp)} of {int(L.annotated)}</span>
          </div>
          <div className="ro-stat ro-stat-loss">
            <span className="k">Lost during filtering</span>
            <b className="v"><span aria-hidden="true">▼ </span>{int(L.lost_to_filter)}</b>
            <span className="n">Had a candidate before filtering, none after</span>
          </div>
        </div>
      </div>

      <figure className="ro-illustration">
        <video autoPlay muted loop playsInline poster="/static/app/anatomy/brain-poster.png"
               aria-label="Illustration: rotating model of the brain and cerebral arteries">
          <source src="/static/app/anatomy/brain-alpha.webm" type="video/webm" />
        </video>
        <img className="ro-brain-still" src="/static/app/anatomy/brain-poster.png"
             alt="Illustration of the brain and cerebral arteries" />
        <figcaption>Anatomical illustration, not a participant scan. Nothing on it is a detection.</figcaption>
      </figure>
    </div>
  );
}

/* ================================================================ 2 */

function Cost({ data, row }: { data: Ready; row: MatrixRow }) {
  const L = row.lesion;
  const C = row.candidate;
  const proposed = L.annotated - L.never_proposed;
  const sc = row.scan;
  const trueCand = data.baseline.candidate.tp;
  return (
    <div className="ro-cost">
      <figure className="ro-flow" aria-labelledby="ro-flow-l">
        <figcaption id="ro-flow-l"><b>Recorded aneurysms</b> through each stage</figcaption>
        <ol>
          <li><span className="k">In reference annotations</span><b>{int(L.annotated)}</b></li>
          <li><span className="k">Matched by a detector candidate</span><b>{int(proposed)}</b>
            <span className="drop">{int(L.never_proposed)} missed by the detector</span></li>
          <li className="end"><span className="k">Still matched after filtering</span><b>{int(L.tp)}</b>
            <span className="drop">{int(L.lost_to_filter)} lost during filtering</span></li>
        </ol>
      </figure>

      <figure className="ro-flow" aria-labelledby="ro-cand-l">
        <figcaption id="ro-cand-l"><b>Candidates</b> (all detector marks)</figcaption>
        <ol>
          <li><span className="k">Proposed by the detector</span><b>{int(data.candidates)}</b>
            <span className="sub">{int(trueCand)} match a recorded aneurysm · {int(data.fpProposed)} false alarms</span></li>
          <li><span className="k">Rejected by the filter</span><b>{int(row.candidates_rejected)}</b>
            <span className="sub">{int(fpRemoved(row, data.baseline))} false alarms · <span className="ro-loss">{int(C.fn)} matching a recorded aneurysm</span></span></li>
          <li className="end"><span className="k">Retained, shown to a reader</span><b>{int(row.candidates_retained)}</b>
            <span className="sub">{int(C.tp)} match a recorded aneurysm · {int(C.fp)} false alarms</span></li>
        </ol>
        {trueCand !== proposed && (
          <p className="ro-caveat">{int(trueCand)} candidates match {int(proposed)} distinct aneurysms: some aneurysms have more than one matching candidate.</p>
        )}
      </figure>

      <figure className="ro-flow ro-scanlevel" aria-labelledby="ro-scan-l">
        <figcaption id="ro-scan-l"><b>Scans</b> after filtering</figcaption>
        <ol>
          <li><span className="k">Scans with a recorded aneurysm that still had at least one retained candidate</span>
            <b>{int(sc.tp)} <em>of {int(sc.positive)}</em></b></li>
          <li><span className="k">Scans with no recorded aneurysm left with no retained candidate</span>
            <b>{int(sc.tn)} <em>of {int(sc.control)}</em></b>
            {sc.control > 0 && <span className="sub">Specificity {pct(sc.specificity_pct, 1)}</span>}</li>
        </ol>
        {sc.control > 0 && sc.tn === 0 && (
          <p className="ro-caveat warn">
            Every scan without a recorded aneurysm still had at least one retained false alarm, so scan-level
            specificity is 0%. Fewer false alarms per scan did not yet mean clean scans.
          </p>
        )}
      </figure>
    </div>
  );
}

/* ================================================================ 3 */

function DatasetCard({ data, selected, fpMax, hot, setHot, onPick }: {
  data: Ready; selected: MatrixRow | null; fpMax: number;
  hot: string | null; setHot: (k: string | null) => void; onPick: (k: string) => void;
}) {
  if (!selected) return <Unavailable reason="The selected filter setting was not evaluated on this dataset." />;
  const L = selected.lesion;
  const best = lowest(data.filters);
  const ranked = [...data.filters].sort(rank);
  const sc = selected.scan;
  return (
    <>
      <div className="ro-ds-summary">
        <p className="ro-ds-setting">
          {filterName(selected)}
          {rowKey(selected) === rowKey(best) && <span className="ro-badge">Lowest false alarms here</span>}
        </p>
        <dl className="ro-ds-figs">
          <div><dt>False alarms per scan <Help label="false alarms per scan">Retained candidates that match no recorded aneurysm, averaged over all scans in this dataset. Lower is better.</Help></dt><dd>{fmt(data.baseline.fp_per_scan)} → <b>{fmt(selected.fp_per_scan)}</b></dd></div>
          <div><dt>False alarms rejected</dt><dd><b>{int(fpRemoved(selected, data.baseline))}</b> of {int(data.fpProposed)} ({pct(selected.fp_rejected_pct, 1)})</dd></div>
          <div><dt>Recorded aneurysms found <Help label="recorded aneurysms found">Sensitivity: recorded aneurysms with at least one retained matching candidate, out of all recorded aneurysms.</Help></dt><dd><b>{int(L.tp)}</b> of {int(L.annotated)} ({pct(L.sensitivity_pct, 1)})</dd></div>
          <div className="loss"><dt>Not found</dt>
            <dd><b>{int(L.fn)}</b>: {int(L.never_proposed)} missed by the detector, <span className="ro-loss">{int(L.lost_to_filter)} lost during filtering</span></dd></div>
          <div><dt>Specificity (scan level) <Help label="scan-level specificity">Scans with no recorded aneurysm that were left with no retained candidate, out of all such scans.</Help></dt>
            <dd>{sc.control === 0
              ? <span className="ro-na">Cannot be calculated: this dataset has no scans without a recorded aneurysm.</span>
              : <>{int(sc.tn)} of {int(sc.control)} scans left unflagged ({pct(sc.specificity_pct, 1)})</>}</dd></div>
        </dl>
      </div>

      <div className="ro-ranked">
        <p className="ro-ranked-title" id={'ro-rank-' + data.scans}>All tested settings, ranked by false alarms per scan</p>
        <ul aria-labelledby={'ro-rank-' + data.scans}>
          <RankRow row={data.baseline} fpMax={fpMax} total={L.annotated} baseline />
          {ranked.map(row => (
            <RankRow key={rowKey(row)} row={row} fpMax={fpMax} total={L.annotated}
                     selected={rowKey(row) === rowKey(selected)}
                     lowest={rowKey(row) === rowKey(best)}
                     hot={hot === rowKey(row)}
                     onHot={setHot} onPick={onPick} />
          ))}
        </ul>
        <div className="ro-ranked-axis" aria-hidden="true"><span>0</span><span>{fpMax} per scan</span></div>
      </div>
    </>
  );
}

function RankRow({ row, fpMax, total, baseline, selected, lowest: isLowest, hot, onHot, onPick }: {
  row: MatrixRow; fpMax: number; total: number; baseline?: boolean; selected?: boolean;
  lowest?: boolean; hot?: boolean; onHot?: (k: string | null) => void; onPick?: (k: string) => void;
}) {
  const w = Math.min(100, ((row.fp_per_scan ?? 0) / fpMax) * 100);
  const tipId = useId();
  const label = filterName(row);
  const body = (
    <>
      <span className="name">{label}{isLowest && <span className="ro-badge sm">Lowest</span>}</span>
      <span className="track" aria-hidden="true"><i style={{ width: w + '%' }} /></span>
      <span className="val"><b>{fmt(row.fp_per_scan)}</b>
        <small>{int(row.lesion.tp)}/{int(total)} found
          {row.lesion.lost_to_filter > 0 && <span className="ro-loss"> · ▼{int(row.lesion.lost_to_filter)}</span>}</small></span>
      <span className="ro-tip" role="tooltip" id={tipId}>
        <b>{label}</b>
        {fmt(row.fp_per_scan)} false alarms per scan · sensitivity {pct(row.lesion.sensitivity_pct, 1)} ({int(row.lesion.tp)}/{int(total)})
        {!baseline && <> · {int(row.lesion.lost_to_filter)} lost during filtering</>}
      </span>
    </>
  );
  if (baseline) return <li className="ro-rank base"><div className="ro-rank-row">{body}</div></li>;
  const k = rowKey(row);
  return (
    <li className={'ro-rank' + (selected ? ' on' : '') + (hot ? ' hot' : '')}>
      <button type="button" className="ro-rank-row" aria-pressed={!!selected} aria-describedby={tipId}
              onMouseEnter={() => onHot?.(k)} onMouseLeave={() => onHot?.(null)}
              onFocus={() => onHot?.(k)} onBlur={() => onHot?.(null)}
              onClick={() => onPick?.(k)}>
        {body}
      </button>
    </li>
  );
}

/* ================================================================ figures */

function Ring({ value }: { value: number | null }) {
  const reduced = usePrefersReducedMotion();
  const [drawn, setDrawn] = useState(reduced);
  useEffect(() => {
    if (reduced) { setDrawn(true); return; }
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  /* The printed value counts up from 0 in step with the arc on first load,
     then tweens between settings. Both land exactly on `value`. */
  const shown = useTween(value, { fromZero: true, duration: 900 });
  if (value == null) return <div className="ro-ring na"><span>Not applicable to the first pass</span></div>;
  const r = 44;
  const c = 2 * Math.PI * r;
  const offset = drawn ? c * (1 - value / 100) : c;
  return (
    <div className="ro-ring" role="img" aria-label={pct(value, 1) + ' of first-pass false alarms rejected'}>
      <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--ro-track)" strokeWidth="9" />
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--ro-after)" strokeWidth="9"
                strokeLinecap="round" strokeDasharray={c} strokeDashoffset={offset}
                className="ro-ring-arc" transform="rotate(-90 52 52)" />
      </svg>
      <span className="ro-ring-v" aria-hidden="true">
        <b>{fmt(shown, 1)}<sup>%</sup></b><em>rejected</em>
      </span>
    </div>
  );
}

function Lollipop({ rows, selected, hot, setHot }: {
  rows: MatrixRow[]; selected: MatrixRow; hot: string | null; setHot: (k: string | null) => void;
}) {
  const max = Math.max(1, ...rows.map(row => row.fp_per_scan ?? 0));
  const W = 240, H = 56, base = 50;
  const step = rows.length > 1 ? (W - 24) / (rows.length - 1) : 0;
  const tipRow = rows.find(r => rowKey(r) === hot) ?? null;
  const tipIndex = tipRow ? rows.indexOf(tipRow) : -1;
  return (
    <div className="ro-lolli">
      <svg viewBox={`0 0 ${W} ${H}`} role="group"
           aria-label={`False alarms per scan for ${rows.length} settings, first pass on the left`}>
        <line x1="0" y1={base} x2={W} y2={base} stroke="var(--divider-firm)" strokeWidth="1" />
        {rows.map((row, i) => {
          const x = 12 + i * step;
          const y = base - ((row.fp_per_scan ?? 0) / max) * 40;
          const k = rowKey(row);
          const on = k === rowKey(selected);
          const isBase = row.family === 'baseline';
          const cls = 'stem' + (on ? ' on' : '') + (isBase ? ' base' : '') + (hot === k ? ' hot' : '');
          return (
            <g key={k} className={cls} tabIndex={0} role="img"
               aria-label={`${filterName(row)}: ${fmt(row.fp_per_scan)} false alarms per scan, sensitivity ${pct(row.lesion.sensitivity_pct, 1)}`}
               onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)}
               onFocus={() => setHot(k)} onBlur={() => setHot(null)}>
              <rect x={x - step / 2} y="0" width={Math.max(step, 16)} height={H} fill="transparent" />
              <line x1={x} y1={base} x2={x} y2={y} strokeLinecap="round" />
              <circle cx={x} cy={y} r={on ? 5 : 3.6} />
            </g>
          );
        })}
      </svg>
      {tipRow && (
        <div className="ro-tip show" role="tooltip"
             style={{ left: `${((12 + tipIndex * step) / W) * 100}%` }}>
          <b>{filterName(tipRow)}</b>
          {fmt(tipRow.fp_per_scan)} false alarms per scan · sensitivity {pct(tipRow.lesion.sensitivity_pct, 1)}
        </div>
      )}
    </div>
  );
}

export function Help({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className={'ro-help' + (open ? ' open' : '')}
          onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" aria-label={'Explain ' + label} aria-describedby={id}
              aria-expanded={open} onClick={() => setOpen(o => !o)}>?</button>
      <span role="tooltip" id={id} className="ro-help-tip">{children}</span>
    </span>
  );
}
