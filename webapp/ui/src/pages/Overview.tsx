/* Overview: what the filter did, in plain language first.
 *
 * Order follows what a first-time reader needs rather than what the data
 * model looks like: one finding in a sentence, then why the two measures
 * pull against each other, then the figures, then the per-dataset detail,
 * then the glossary. Charts come after the explanation on purpose. An
 * earlier version opened with four of them above the fold and readers
 * reported not knowing where to look.
 *
 * Terminology follows Chapter 4 (Results and Findings): Baseline (3D U-Net),
 * Volume rule, Hybrid-SVM and Hybrid-RF at the Conservative, Primary and
 * Aggressive settings; false alarms are "removed", aneurysms "kept", "never
 * found by the first stage" or "removed by the filter".
 *
 * Every figure is read from /api/matrix. "False alarms removed" is
 * fp_removed (first-stage false alarms minus false alarms kept), never
 * candidates_rejected, which also counts candidates on real aneurysms. The
 * two plain-language metric explanations in "What this study trades off"
 * are the API's own metrics[] strings, so this page cannot drift away from
 * the definitions the thesis uses.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { api, fmt, int, pct, type Matrix, type MatrixRow, type MetricDef, type Maybe } from '../api';
import { DATASETS } from '../shell/routes';
import { Icon } from '../shell/Icon';
import { Disclosure, Loading, Unavailable } from '../ui/primitives';
import { useReveal, useTween, usePrefersReducedMotion } from '../ui/motion';
import '../styles/research-overview.css';

type Results = {
  scans: number;
  candidates: number;
  fpProposed: number;
  lesions: number;
  baseline: MatrixRow;
  filters: MatrixRow[];
  metrics: MetricDef[];
};
type Ready = Results & { available: true };

const CONTEXT: Record<string, { role: string; short: string }> = {
  internal: { role: 'Internal test', short: 'Held-out scans from the development source' },
  external: { role: 'External validation', short: 'Scans from a second hospital' },
};

const rowKey = (row: MatrixRow) => row.family + ':' + row.setting;

/* Chapter 4 names (Table 4.6). */
function systemName(row: MatrixRow) {
  if (row.family === 'baseline') return 'Baseline (3D U-Net)';
  if (row.family === 'prior-art') return 'Volume rule';
  return (row.family === 'rf' ? 'Hybrid-RF' : 'Hybrid-SVM') + ' · ' + row.setting;
}

const fpRemoved = (row: MatrixRow, baseline: MatrixRow) => row.family === 'baseline'
  ? null : row.fp_removed ?? baseline.candidate.fp - row.candidate.fp;

/* Primary ranking: fewest false alarms per scan; ties keep more aneurysms. */
const rank = (a: MatrixRow, b: MatrixRow) =>
  ((a.fp_per_scan ?? Infinity) - (b.fp_per_scan ?? Infinity)) || (b.lesion.tp - a.lesion.tp);
const lowest = (rows: MatrixRow[]) => [...rows].sort(rank)[0];

function readResults(response: Maybe<Matrix>): Maybe<Results> {
  if (!response.available) return response;
  const baseline = response.rows.find(row => row.family === 'baseline');
  const filters = response.rows.filter(row =>
    (row.family === 'rf' || row.family === 'svm' || row.family === 'prior-art')
      && row.fp_per_scan != null);
  return baseline && filters.length
    ? { available: true, scans: response.scans, candidates: response.candidates,
        fpProposed: response.fp_proposed, lesions: response.lesions, baseline, filters,
        metrics: response.metrics ?? [] }
    : { available: false, reason: 'Baseline or filter results for this dataset are missing from the results table.' };
}

const plural = (n: number, one: string, many = one + 's') => (n === 1 ? one : many);

/* Where to go next, and what is actually on each page.
 *
 * These were four bare pills. A title alone does not tell a reader whether a
 * page is worth opening — "Full results by level" could be anything — so
 * each one now carries a line describing what it holds. The wording is taken
 * from what those pages actually do, not from their route titles. */
const NEXT: { href: string; title: string; desc: string }[] = [
  { href: '#candidates', title: 'Candidate explorer',
    desc: 'Every flagged region in the cohort, one row each, filterable by model and setting.' },
  { href: '#performance', title: 'Full results by level',
    desc: 'Every recorded figure and column, at candidate, aneurysm, scan and patient level, with each denominator.' },
  { href: '#dataset', title: 'Datasets and methods',
    desc: 'The two cohorts broken down by patient, scan, aneurysm and candidate.' },
  { href: '#limitations', title: 'Study limitations',
    desc: 'Examiner questions, each marked by how far these results support it — directly, partially or not at all.' },
];

/* ------------------------------------------------------- inline glossary */

/* The full list still lives in the Terms section at the foot of the page.
   These are the five a reader meets before reaching it, so they are
   explained where they first appear instead. Focusable, so the definition
   is reachable without a mouse; the aria-label carries it for screen
   readers, which is why the bubble itself is hidden from them. */
const GLOSS: Record<string, string> = {
  'false positive': 'A region the system retained that matches no annotated aneurysm. Chapter 4 reports these as FP.',
  'candidate': 'A region the first stage marked as worth a look. A candidate still kept after filtering is called a flagged region.',
  'sensitivity': 'Of the aneurysms actually present in the scans, the share the system managed to find.',
  'specificity': 'Of the scans that contain no aneurysm at all, the share the system left completely unflagged.',
  'control scan': 'A scan with no annotated aneurysm in it — a healthy case, used to see how often the system cries wolf.',
};

function Term({ k, children }: { k: keyof typeof GLOSS | string; children: ReactNode }) {
  const def = GLOSS[k];
  if (!def) return <>{children}</>;
  return (
    <dfn className="ro-term" tabIndex={0}>
      {children}
      {/* read inline by assistive technology, which cannot reach the bubble:
          visibility:hidden takes that out of the accessibility tree */}
      <span className="vh"> — {def}</span>
      <span className="ro-term-pop" aria-hidden="true">{def}</span>
    </dfn>
  );
}

export function Overview() {
  const [results, setResults] = useState<Array<Maybe<Results> | null>>(
    () => DATASETS.map(() => null));
  const [choice, setChoice] = useState('lowest');
  const [hot, setHot] = useState<string | null>(null);
  const whyRef = useReveal<HTMLDivElement>();
  const heroGrid = useReveal<HTMLDivElement>();
  const termsRef = useReveal<HTMLElement>();

  /* The one scan in this cohort the first pass missed something on. Found
     from the scan list rather than written in, so it cannot name a case
     that stops being the right one. */
  const [missed, setMissed] = useState<{ id: string; lesions: number; marked: number } | null>(null);
  useEffect(() => {
    let active = true;
    api.scans('internal').then(res => {
      if (!active || !res.available) return;
      const hit = res.rows.find(r => r.missed > 0);
      if (hit) setMissed({ id: hit.subject_id, lesions: hit.aneurysms, marked: hit.aneurysms - hit.missed });
    });
    return () => { active = false; };
  }, []);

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

  const pick = (data: Ready) => choice === 'lowest'
    ? lowest(data.filters)
    : data.filters.find(row => rowKey(row) === choice) ?? null;

  const internalIndex = DATASETS.findIndex(d => d.key === 'internal');
  const internal = results[internalIndex];
  const lead = internal?.available ? internal : null;
  const row = lead ? pick(lead) : null;
  const leadName = DATASETS[internalIndex]?.name ?? 'Internal test';

  return (
    <div className="research-overview">
      {/* --------------------------------------------- 1. header and answer
          The page opens with the question it answers, one sentence saying
          what the two stages are, and the configuration in view. The three
          actions beside it are the three places a reader goes next: the
          illustrated explainer first, because a reader who does not know
          what an aneurysm is cannot read anything below. */}
      <section className="ro-top" aria-labelledby="ro-title">
        <p className="ro-chip">
          <i aria-hidden="true" />
          Frozen configuration · {leadName} held-out test · {lead ? int(lead.scans) : '—'} scans · evaluated once
        </p>
        <div className="ro-top-row">
          <div className="ro-top-text">
            <h1 id="ro-title">False-positive reduction on the held-out test set</h1>
            <p className="ro-finding">
              Stage 1, a 3D U-Net, proposes every region that may be an aneurysm. Stage 2, a
              radiomics classifier, retains or rejects each one.{row && <> Figures below are
              for {systemName(row)}.</>} Retrospective results on previously collected scans;
              not clinically validated.
            </p>
          </div>
          <div className="ro-top-acts">
            <a className="btn primary ro-cta" href="#aneurysms/aneurysm">
              What is an aneurysm? <Icon name="chevron" size={15} />
            </a>
            <a className="btn" href="#studio">Scan review</a>
            <a className="btn" href="#performance">Full results</a>
          </div>
        </div>

        {!internal ? <Loading what="results" />
          : !lead ? <Unavailable reason={(internal as { reason: string }).reason} />
          : !row ? <Unavailable reason="This configuration was not evaluated on the internal test set." />
          : <Headline data={lead} row={row} />}
      </section>

      {/* ----------------------------------------------- 2. the three panels
          What the filter removed, at every setting; the share it removed;
          and what removing it cost. The cost card is dark and sits last on
          purpose: a reader who has taken in two percentages should meet the
          price of them before leaving the row. */}
      <h2 className="vh" id="ro-panels-l">Detection performance</h2>
      {lead && row && (
        <div className="ro-grid-3 reveal" ref={heroGrid} aria-labelledby="ro-panels-l">
          <ConfigPlot results={results} pick={pick} choice={choice} setChoice={setChoice} hot={hot} setHot={setHot} />
          <RemovedCard data={lead} row={row} />
          <CostCard row={row} missed={missed} />
        </div>
      )}

      {/* ---------------------------------------- 3. settings, and transfer */}
      <h2 className="vh" id="ro-more-l">Configuration comparison and external validation</h2>
      {lead && row && (
        <div className="ro-grid-3 ro-grid-3-b reveal" ref={whyRef} aria-labelledby="ro-more-l">
          <ConfigList data={lead} row={row} setChoice={setChoice} />
          <ComparePanels results={results} pick={pick} />
        </div>
      )}

      {/* ------------------------------------------------------- 5. glossary */}
      <section id="ro-terms" className="ro-terms-section reveal" ref={termsRef} aria-labelledby="ro-terms-title">
        <h2 id="ro-terms-title">Definitions</h2>
        <dl className="ro-terms">
          <div><dt>Candidate</dt><dd>A region proposed by stage 1 (3D U-Net). A candidate retained by stage 2 is a flagged region.</dd></div>
          <div><dt>Annotated aneurysm</dt><dd>An aneurysm marked in the study’s reference annotations.</dd></div>
          <div><dt>False positive</dt><dd>A retained candidate that matches no annotated aneurysm.</dd></div>
          <div><dt>Retained / rejected</dt><dd>The decision stage 2 makes on each candidate.</dd></div>
          <div><dt>Never proposed by stage 1</dt><dd>An annotated aneurysm with no matching candidate. No filter can recover it.</dd></div>
          <div><dt>Rejected by stage 2</dt><dd>An annotated aneurysm that had a matching candidate, none of which was retained.</dd></div>
          <div><dt>Sensitivity</dt><dd>Annotated aneurysms found, divided by all annotated aneurysms.</dd></div>
          <div><dt>Specificity (scan level)</dt><dd>Control scans with no flagged region, divided by all control scans. Undefined when a dataset has no control scans.</dd></div>
          <div><dt>Conservative, Primary, Aggressive</dt><dd>Second-stage thresholds fixed on development data before testing, from least to most strict.</dd></div>
        </dl>
        <nav className="ro-next-grid" aria-label="Where to go next">
          {NEXT.map(n => (
            <a className="ro-next-card" key={n.href} href={n.href}>
              <span className="ro-next-k">{n.title}</span>
              <Icon name="chevron" size={14} />
              <span className="ro-next-d">{n.desc}</span>
            </a>
          ))}
        </nav>
      </section>
    </div>
  );
}

/* ====================================================== lede and trade-off */

/* One sentence, built from the figures rather than written beside them, so
   it cannot fall out of step with the table. "About N in 10" keeps the
   proportion readable without implying more precision than a rounded
   percentage carries. */


/* The KPI row, after the reference mockup: four cards on one line — the
   reading load, the reduction, the aneurysms found and the aneurysms missed
   — with the healthy-scan card kept as a full-width strip beneath them.
   That last one is the figure a first-time reader otherwise meets as a bare
   "specificity 0.0%" further down and reads as a broken system, so it keeps
   its own sentence rather than being squeezed into a fifth column.

   Setting names are the row's own (Conservative, Primary, Aggressive), which
   are Chapter 4's. The mockup's "strict" and "balanced" appear nowhere in
   the manuscript, and the pre-registration argument needs a setting called
   Primary to point at.

   Every figure here comes off the matrix row; nothing is typed in. */
function Headline({ data, row }: { data: Ready; row: MatrixRow }) {
  const L = row.lesion;

  const base = data.baseline;
  const missed = Math.max(0, L.annotated - L.tp);
  const removed = fpRemoved(row, base) ?? 0;
  const delta = (base.fp_per_scan ?? 0) - (row.fp_per_scan ?? 0);
  const removedShare = data.fpProposed ? removed / data.fpProposed : 0;

  /* The planned setting is shown alongside whenever the reader is looking at
     another setting of the same classifier, so the comparison the thesis
     makes is always on screen. */
  const planned = (row.family === 'rf' || row.family === 'svm') && row.setting !== 'Primary'
    ? data.filters.find(r => r.family === row.family && r.setting === 'Primary') ?? null
    : null;
  const steps = [
    { key: 'base', label: 'Detector alone', v: base.fp_per_scan },
    ...(planned ? [{ key: 'mid', label: planned.setting, v: planned.fp_per_scan }] : []),
    { key: 'on', label: row.family === 'prior-art' ? 'Volume rule' : row.setting, v: row.fp_per_scan },
  ];
  const top = Math.max(1, ...steps.map(st => st.v ?? 0));

  /* One square per annotated aneurysm. Found is solid, removed by the filter
     is hatched, never found is hollow: three shapes, so the split survives
     greyscale and colour-blindness rather than living in the colour alone. */
  const squares = [
    ...Array.from({ length: L.tp }, () => 'found'),
    ...Array.from({ length: L.lost_to_filter }, () => 'lost'),
    ...Array.from({ length: L.never_proposed }, () => 'never'),
  ];
  const gridLabel = `${int(L.tp)} of ${int(L.annotated)} annotated aneurysms found; `
    + `${int(L.lost_to_filter)} removed by the filter; `
    + `${int(L.never_proposed)} never found by the first stage.`;

  return (
    <ul className="ro-kpis">
      <li>
        <div className="ro-kpi-h">
          <span className="k">False positives per scan</span>
          {delta > 0 && <span className="ro-kpi-chip">−{fmt(delta)}</span>}
        </div>
        <b className="v">{fmt(row.fp_per_scan)}</b>
        <div className="ro-kpi-steps">
          {steps.map(st => (
            <div key={st.key} className={'ro-kpi-step ' + st.key}>
              <span className="l">{st.label}</span>
              <span className="t"><i style={{ width: `${Math.max(3, ((st.v ?? 0) / top) * 100)}%` }} /></span>
              <span className="x">{fmt(st.v)}</span>
            </div>
          ))}
        </div>
        <span className="n">
          A <Term k="false positive">false positive</Term> is a retained region matching no
          annotated aneurysm.
        </span>
      </li>

      <li>
        <div className="ro-kpi-h">
          <span className="k">False positives removed</span>
          <span className="ro-kpi-chip">{pct(row.fp_rejected_pct, 1)}</span>
        </div>
        <b className="v">{int(removed)}<em>of {int(data.fpProposed)}</em></b>
        <span className="ro-kpi-bar" aria-hidden="true">
          <i style={{ width: `${(removedShare * 100).toFixed(1)}%` }} />
        </span>
        <span className="n">{int(row.candidate.fp)} are retained and reach the reader.</span>
      </li>

      <li>
        <div className="ro-kpi-h">
          <span className="k">Aneurysms detected</span>
          <span className="ro-kpi-chip">{pct(L.sensitivity_pct, 1)}</span>
        </div>
        <b className="v">{int(L.tp)}<em>of {int(L.annotated)}</em></b>
        <span className="ro-kpi-dots" role="img" aria-label={gridLabel}>
          {squares.map((kind, i) => <i key={i} className={kind} />)}
        </span>
        <span className="n">One square per annotated aneurysm.</span>
      </li>

      <li className={missed > 0 ? 'miss' : undefined}>
        <div className="ro-kpi-h">
          <span className="k">Aneurysms missed</span>
          <span className="ro-kpi-chip">{int(missed)} total</span>
        </div>
        <b className="v">{int(missed)}<em>of {int(L.annotated)}</em></b>
        <span className="ro-kpi-dots small" aria-hidden="true">
          {squares.filter(k => k !== 'found').map((kind, i) => <i key={i} className={kind} />)}
        </span>
        <span className="n">
          {int(L.lost_to_filter)} rejected by stage 2 · {int(L.never_proposed)} never proposed
          by stage 1.
        </span>
      </li>

    </ul>
  );
}


/* ================================================================ cards */

/* The eight recorded systems on one scale, with the selected one picked
   out. The headline share, the false-alarm rate and the sensitivity all
   appear in the KPI row above, so none of them is repeated here as a
   display figure: what this card adds is where the chosen setting sits
   among the others. */
/* ------------------------------------------------------------ the panels */

/* Every recorded configuration on one scale, as a dot plot rather than a
   bar chart: the reading here is where the chosen setting sits among the
   others, and eight bars of solid colour make that a length comparison
   when it is a position comparison. Clicking a stem selects it, which is
   the picker; hue names the classifier, so the two families can be told
   apart without reading the labels. */
function ConfigPlot({ results, pick, choice, setChoice, hot, setHot }: {
  results: Array<Maybe<Results> | null>;
  pick: (d: Ready) => MatrixRow | null;
  choice: string; setChoice: (c: string) => void;
  hot: string | null; setHot: (k: string | null) => void;
}) {
  const [which, setWhich] = useState<'internal' | 'external'>('internal');
  const index = DATASETS.findIndex(d => d.key === which);
  const data = results[index];
  const name = DATASETS[index]?.name ?? '';
  if (!data) return <article className="ro-p"><Loading what="configurations" /></article>;
  if (!data.available) return <article className="ro-p"><Unavailable reason={data.reason} /></article>;

  const rows = [data.baseline, ...data.filters].sort((a, b) =>
    (b.fp_per_scan ?? 0) - (a.fp_per_scan ?? 0));
  const top = Math.ceil(Math.max(...rows.map(r => r.fp_per_scan ?? 0)) / 10) * 10;
  const ticks = Array.from({ length: top / 10 + 1 }, (_, i) => i * 10);
  const W = 100, H = 62, PAD = 7;
  const x = (i: number) => PAD + (i * (W - PAD * 2)) / Math.max(1, rows.length - 1);
  const y = (v: number) => H - (v / top) * H;
  const shown = pick(data);
  const tip = rows.find(r => rowKey(r) === hot) ?? null;

  return (
    <article className="ro-p ro-plot" aria-labelledby="ro-plot-l">
      <div className="ro-p-head">
        <div>
          <h3 id="ro-plot-l">False positives per scan, by configuration</h3>
          <p>One point per recorded configuration, all on the same {int(data.scans)} scans. Lower is better.</p>
        </div>
        <div className="seg seg-sm ro-plot-seg" role="radiogroup" aria-label="Dataset for this chart">
          {DATASETS.map(d => (
            <button key={d.key} type="button" role="radio" aria-checked={which === d.key}
                    className={which === d.key ? 'on' : undefined}
                    onClick={() => setWhich(d.key)}>{d.name.replace('Royal ', '')}</button>
          ))}
        </div>
      </div>

      <div className="ro-plot-body">
        <svg viewBox={`0 0 ${W} ${H + 2}`} className="ro-plot-svg" role="group"
             aria-label={`False alarms per scan on ${name}. ` + rows.map(r =>
               `${systemName(r)} ${fmt(r.fp_per_scan)}`).join('; ')}>
          {ticks.map(t => (
            <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} className="ro-plot-grid" />
          ))}
          {rows.map((r, i) => {
            const k = rowKey(r);
            const on = shown ? k === rowKey(shown) : false;
            const cls = ['ro-plot-pt', famClass(r), on && 'on', hot === k && 'hot']
              .filter(Boolean).join(' ');
            return (
              <g key={k} className={cls} tabIndex={0} role="button"
                 aria-label={`${systemName(r)}, ${fmt(r.fp_per_scan)} false positives per scan, `
                   + `${int(r.lesion.tp)} of ${int(r.lesion.annotated)} aneurysms found. Select it.`}
                 onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)}
                 onFocus={() => setHot(k)} onBlur={() => setHot(null)}
                 onClick={() => r.family !== 'baseline' && setChoice(k)}
                 onKeyDown={e => {
                   if ((e.key === 'Enter' || e.key === ' ') && r.family !== 'baseline') {
                     e.preventDefault(); setChoice(k);
                   }
                 }}>
                <rect x={x(i) - 6} y="0" width="12" height={H} fill="transparent" />
                <line x1={x(i)} y1={H} x2={x(i)} y2={y(r.fp_per_scan ?? 0)} />
                <circle cx={x(i)} cy={y(r.fp_per_scan ?? 0)} r={on ? 3 : 2} />
              </g>
            );
          })}
        </svg>
        <div className="ro-plot-y" aria-hidden="true">
          {[...ticks].reverse().map(t => <span key={t}>{t}</span>)}
        </div>
        <ol className="ro-plot-x" aria-hidden="true">
          {rows.map(r => <li key={rowKey(r)}>{shortName(r).split('\n').map(t => <span key={t}>{t}</span>)}</li>)}
        </ol>
        {tip && (
          <p className="ro-plot-tip" role="status">
            <b>{systemName(tip)}</b> {fmt(tip.fp_per_scan)} per scan ·{' '}
            {int(tip.lesion.tp)} of {int(tip.lesion.annotated)} found
          </p>
        )}
      </div>

      <ul className="ro-plot-key" aria-hidden="true">
        <li className="k-base"><i />Stage 1 only</li>
        <li className="k-prior"><i />Volume threshold</li>
        <li className="k-rf"><i />Random Forest</li>
        <li className="k-svm"><i />SVM</li>
      </ul>
      {choice !== 'lowest' && (
        <button type="button" className="ro-plot-reset" onClick={() => setChoice('lowest')}>
          Reset to the lowest false-positive rate
        </button>
      )}
      <p className="vh">Selecting a configuration here updates every figure on this page.</p>
    </article>
  );
}

const famClass = (r: MatrixRow) => r.family === 'baseline' ? 'k-base'
  : r.family === 'prior-art' ? 'k-prior' : r.family === 'rf' ? 'k-rf' : 'k-svm';

/* Axis labels: the classifier, then the setting as its initial. Spelling
   the setting out at this size truncated every label to "Conse." */
const shortName = (r: MatrixRow) => r.family === 'baseline' ? 'First\npass'
  : r.family === 'prior-art' ? 'Volume\nrule'
  : (r.family === 'rf' ? 'RF' : 'SVM') + '\n' + r.setting[0];

/* The share removed, and the four things that happened to a mark. The ring
   carries one number; the three cells under it carry the rest, because a
   share on its own says nothing about what was in the part that stayed. */
function RemovedCard({ data, row }: { data: Ready; row: MatrixRow }) {
  const removed = fpRemoved(row, data.baseline) ?? 0;
  const shown = useTween(row.fp_rejected_pct, { fromZero: true, duration: 900 });
  const reduced = usePrefersReducedMotion();
  const [drawn, setDrawn] = useState(reduced);
  useEffect(() => {
    if (reduced) { setDrawn(true); return; }
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  const v = row.fp_rejected_pct ?? 0;
  const r = 52, c = 2 * Math.PI * r;

  return (
    <article className="ro-p ro-removed" aria-labelledby="ro-removed-l">
      <div className="ro-p-head">
        <div>
          <h3 id="ro-removed-l">False positives removed</h3>
          <p>{int(removed)} of the {int(data.fpProposed)} raised by stage 1</p>
        </div>
      </div>
      <div className="ro-donut" role="img"
           aria-label={`${pct(row.fp_rejected_pct, 1)} of stage 1 false positives removed`}>
        <svg width="128" height="128" viewBox="0 0 128 128" aria-hidden="true">
          <circle cx="64" cy="64" r={r} fill="none" stroke="rgba(255,255,255,.62)" strokeWidth="16" />
          <circle cx="64" cy="64" r={r} fill="none" stroke="var(--rg-900)" strokeWidth="16"
                  strokeLinecap="round" strokeDasharray={c}
                  strokeDashoffset={drawn ? c * (1 - v / 100) : c}
                  className="ro-ring-arc" transform="rotate(-90 64 64)" />
        </svg>
        <span aria-hidden="true"><b>{fmt(shown, 1)}%</b><em>removed</em></span>
      </div>
      <ul className="ro-removed-split">
        <li><b>{int(row.lesion.tp)}</b><span>true positives retained</span></li>
        <li><b>{int(row.candidate.fp)}</b><span>false positives retained</span></li>
        <li className="loss"><b>{int(row.lesion.lost_to_filter)}</b><span>true positives rejected</span></li>
      </ul>
    </article>
  );
}

/* The dark card. It is last in the row and it is the one with the caveats
   in it, so a reader who has just taken in two percentages meets the price
   of them before the row ends. */
function CostCard({ row, missed }: {
  row: MatrixRow; missed: { id: string; lesions: number; marked: number } | null;
}) {
  const L = row.lesion;
  const sc = row.scan;
  const prec = row.precision_pct ?? null;
  return (
    <article className="ro-p ro-cost" aria-labelledby="ro-cost-l">
      <div className="ro-p-head">
        <div>
          <h3 id="ro-cost-l">Cost of filtering</h3>
          <p>Sensitivity, precision and scan-level specificity</p>
        </div>
      </div>
      <ul className="ro-cost-two">
        <li>
          <b>{int(L.lost_to_filter)}</b>
          <span>detected by stage 1, then rejected by stage 2</span>
        </li>
        <li>
          <b>{int(L.never_proposed)}</b>
          <span>never proposed by stage 1, so no filter could recover {L.never_proposed === 1 ? 'it' : 'them'}</span>
        </li>
      </ul>
      <dl className="ro-cost-bars">
        <div>
          <dt>Sensitivity</dt>
          <dd>{int(L.tp)} of {int(L.annotated)}
            <span className="t"><i style={{ width: `${L.sensitivity_pct ?? 0}%` }} /></span></dd>
        </div>
        <div>
          <dt>Precision</dt>
          <dd>{pct(prec, 1)}
            <span className="t"><i style={{ width: `${Math.max(1.5, prec ?? 0)}%` }} /></span></dd>
        </div>
        <div className={sc.control > 0 && sc.tn === 0 ? 'warn' : undefined}>
          <dt>Specificity (scan level)</dt>
          <dd>{sc.control > 0 ? <>{int(sc.tn)} of {int(sc.control)}</> : 'n/a'}
            <span className="t"><i style={{ width: `${sc.control && sc.tn != null ? (sc.tn / sc.control) * 100 : 0}%` }} /></span></dd>
        </div>
      </dl>
      <p className="ro-cost-note">
        {sc.control > 0 && sc.tn === 0
          ? <>Every <Term k="control scan">control scan</Term> retains at least one flagged region.
              Stage 2 shortens a worklist; it never returns a scan as clear.</>
          : <>Scan-level <Term k="specificity">specificity</Term> is {pct(sc.specificity_pct, 1)} on this cohort.</>}
      </p>
      {missed && (
        <div className="ro-cost-case">
          <span className="i" aria-hidden="true">!</span>
          <p>
            <b>{missed.id}</b><br />
            {int(missed.lesions)} annotated {plural(missed.lesions, 'aneurysm')} · stage 1
            proposed a candidate for {int(missed.marked)}
          </p>
          <a className="btn" href="#studio">Open scan <Icon name="chevron" size={14} /></a>
        </div>
      )}
    </article>
  );
}

/* Every configuration as a row, with what choosing it costs against the one
   in view. This is the detail behind the dot plot, and the way to the page
   that holds the rest. */
function ConfigList({ data, row, setChoice }: {
  data: Ready; row: MatrixRow; setChoice: (c: string) => void;
}) {
  const rows = [...data.filters].sort(rank);
  const best = row.lesion.tp;
  return (
    <article className="ro-p ro-cfg" aria-labelledby="ro-cfg-l">
      <div className="ro-p-head">
        <div>
          <h3 id="ro-cfg-l">Configuration comparison</h3>
          <p>{rows.length} recorded configurations on this cohort, ranked by false positives per scan</p>
        </div>
      </div>
      <ul className="ro-cfg-list">
        {rows.map(r => {
          const on = rowKey(r) === rowKey(row);
          const diff = r.lesion.tp - best;
          const tag = on ? 'Shown'
            : r.setting === 'Primary' && (r.family === 'rf' || r.family === 'svm') ? 'Planned'
            : diff === 0 ? 'Same losses'
            : diff < 0 ? `${-diff} more lost`
            : `${diff} more found`;
          return (
            <li key={rowKey(r)}>
              <button type="button" onClick={() => setChoice(rowKey(r))}
                      aria-pressed={on} className={on ? 'on' : undefined}>
                <span className={'f ' + famClass(r)} aria-hidden="true">
                  {r.family === 'rf' ? 'RF' : r.family === 'svm' ? 'SV' : 'VR'}
                </span>
                <span className="n">
                  <b>{systemName(r)}</b>
                  <small>{fmt(r.fp_per_scan)} per scan · {int(r.lesion.tp)} of {int(r.lesion.annotated)} found</small>
                </span>
                <span className={'tag' + (diff < 0 ? ' loss' : '')}>{tag}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <a className="btn primary ro-cfg-cta" href="#comparison">
        All systems and settings: Model comparison <Icon name="chevron" size={15} />
      </a>
    </article>
  );
}

/* Both cohorts, both measures. Kept as its own panel rather than folded
   into the configuration chart's dataset toggle: the toggle answers "what
   is the reading load over there", and the question an examiner asks is
   whether the detection transfers, which it does not. */
function ComparePanels({ results, pick }: {
  results: Array<Maybe<Results> | null>; pick: (d: Ready) => MatrixRow | null;
}) {
  const groups = DATASETS.map(({ key, name }, i) => {
    const data = results[i];
    const row = data?.available ? pick(data) : null;
    return { key, name, data, row };
  });
  const ready = groups.flatMap(g => (g.data?.available ? [g.data] : []));
  if (groups.some(g => g.data == null)) return <article className="ro-p"><Loading what="dataset comparison" /></article>;
  if (!ready.length) return <article className="ro-p"><Unavailable reason="Neither dataset has results available." /></article>;

  const max = Math.max(10, ...ready.map(d => Math.ceil((d.baseline.fp_per_scan ?? 0) / 10) * 10));

  /* Two panels, not one. The false-alarm panel alone made the external
     cohort look like the better result, because its reading load drops to a
     smaller number there. The measure that does not transfer is sensitivity,
     which the limitations page calls a blocking finding, so it is shown
     beside it at the same size rather than folded into the counts table. */
  const panels: Panel[] = [
    {
      key: 'fp',
      title: 'False positives per scan',
      hint: 'Lower is better',
      max,
      value: r => r.fp_per_scan,
      text: r => fmt(r.fp_per_scan),
      spoken: r => `${fmt(r.fp_per_scan)} false positives per scan`,
    },
    {
      key: 'sens',
      title: 'Aneurysms detected',
      hint: 'Higher is better',
      max: 100,
      value: r => r.lesion.sensitivity_pct,
      text: r => `${int(r.lesion.tp)} of ${int(r.lesion.annotated)}`,
      note: r => pct(r.lesion.sensitivity_pct, 1),
      spoken: r => `${int(r.lesion.tp)} of ${int(r.lesion.annotated)} aneurysms found, ${pct(r.lesion.sensitivity_pct, 1)}`,
    },
  ];

  return (
    <article className="ro-p ro-transfer" aria-labelledby="ro-transfer-l">
      <div className="ro-p-head">
        <div>
          <h3 id="ro-transfer-l">External validation</h3>
          <p>The same frozen configuration applied to the internal test set and then to an
            independent cohort. The two differ in case mix, so each is read on its own terms
            rather than against the other.</p>
        </div>
      </div>
      <div className="ro-cmp-pair">
        {panels.map(panel => <ComparePanel key={panel.key} panel={panel} groups={groups} />)}
      </div>
      <p className="ro-cmp-read">{compareReading(groups)}</p>

      {/* The full counts are what an examiner checks and what a first-time
          reader skips. Collapsed, not removed. */}
      <Disclosure summary="Show all counts and denominators" count={`${ready.length * 2} rows`}>
        <div className="ro-table-wrap" tabIndex={0}>
          <table className="ro-table">
            <caption>Values plotted above, with counts and denominators</caption>
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">System</th>
                <th scope="col">False alarms per scan</th>
                <th scope="col">False alarms removed</th>
                <th scope="col">Aneurysms found (sensitivity)</th>
                <th scope="col">Never found by first stage</th>
                <th scope="col">Removed by the filter</th>
                <th scope="col">Specificity (scan level)</th>
              </tr>
            </thead>
            <tbody>
              {groups.flatMap(g => {
                if (!g.data?.available || !g.row) return [];
                const d = g.data;
                return [d.baseline, g.row].map((r, j) => (
                  <tr key={g.key + j} className={j ? 'after' : 'base'}>
                    {j === 0 && <th scope="rowgroup" rowSpan={2}>{g.name}<small>{CONTEXT[g.key]?.role} · {int(d.scans)} scans</small></th>}
                    <td>{systemName(r)}</td>
                    <td className="num"><b>{fmt(r.fp_per_scan)}</b></td>
                    <td className="num">{j === 0 ? '—' : <>{int(fpRemoved(r, d.baseline))} of {int(d.fpProposed)} ({pct(r.fp_rejected_pct, 1)})</>}</td>
                    <td className="num">{int(r.lesion.tp)} of {int(r.lesion.annotated)} ({pct(r.lesion.sensitivity_pct, 1)})</td>
                    <td className="num">{int(r.lesion.never_proposed)}</td>
                    <td className={'num' + (r.lesion.lost_to_filter ? ' loss' : '')}>{j === 0 ? '—' : int(r.lesion.lost_to_filter)}</td>
                    <td className="num">{r.scan.control === 0
                      ? <span className="ro-na">Undefined: no control scans</span>
                      : <>{int(r.scan.tn)} of {int(r.scan.control)} ({pct(r.scan.specificity_pct, 1)})</>}</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
        <ul className="ro-notes">
          <li>Every Royal Brisbane scan contains an aneurysm, so scan-level specificity cannot be calculated there.</li>
          <li>The first stage found fewer Royal Brisbane aneurysms (never found counts above), so lower sensitivity there is mostly a first-stage result.</li>
        </ul>
      </Disclosure>
    </article>
  );
}

type Group = { key: string; name: string; data: Maybe<Results> | null; row: MatrixRow | null };

type Panel = {
  key: string;
  title: string;
  hint: string;
  max: number;
  value: (r: MatrixRow) => number | null;
  text: (r: MatrixRow) => string;
  note?: (r: MatrixRow) => string;
  spoken: (r: MatrixRow) => string;
};

/* One measure, both cohorts, detector and filter. Both panels are built from
   the same component so the two cannot drift apart in layout or wording. */
function ComparePanel({ panel, groups }: { panel: Panel; groups: Group[] }) {
  const label = groups.map(g => g.data?.available && g.row
    ? `${g.name}: detector alone ${panel.spoken(g.data.baseline)}, `
      + `${systemName(g.row)} ${panel.spoken(g.row)}`
    : `${g.name}: not available`).join('. ');

  return (
    <figure className="ro-cmp">
      <figcaption className="ro-cmp-h">
        <b>{panel.title}</b><span>{panel.hint}</span>
      </figcaption>
      <div className="ro-cmp-plot" role="img" aria-label={`${panel.title}. ${label}`}>
        {groups.map(g => (
          <div className="ro-cmp-group" key={g.key}>
            <div className="ro-cmp-label">
              <small>{CONTEXT[g.key]?.role}</small>
              <b>{g.name}</b>
            </div>
            {g.data?.available && g.row ? (
              <div className="ro-cmp-bars">
                <Bar cls="base" label="Detector alone" r={g.data.baseline} panel={panel} />
                <Bar cls="after" label={systemName(g.row)} r={g.row} panel={panel} />
              </div>
            ) : <p className="ro-na">{g.data && !g.data.available ? g.data.reason : 'Configuration not evaluated on this dataset.'}</p>}
          </div>
        ))}
      </div>
    </figure>
  );
}

function Bar({ cls, label, r, panel }: { cls: string; label: string; r: MatrixRow; panel: Panel }) {
  const v = panel.value(r);
  return (
    <div className={'ro-cmp-bar ' + cls}>
      <span className="name">{label}</span>
      <span className="track"><i style={{ width: v == null ? 0 : Math.min(100, (v / panel.max) * 100) + '%' }} /></span>
      <b>{panel.text(r)}{panel.note && <small>{panel.note(r)}</small>}</b>
    </div>
  );
}

/* What the two panels add up to, written from the figures rather than beside
   them. The pattern this dataset shows — the reduction transfers, the
   detection does not — is asserted only when the numbers still say so. */
function compareReading(groups: Group[]) {
  const pairs = groups.flatMap(g => (g.data?.available && g.row
    ? [{ name: g.name, base: g.data.baseline, row: g.row }] : []));
  if (pairs.length < 2) return 'Both cohorts are needed before the two can be compared.';
  const [a, b] = pairs;
  const sensDrop = (p: typeof a) => (p.base.lesion.sensitivity_pct ?? 0) - (p.row.lesion.sensitivity_pct ?? 0);
  const removes = (p: typeof a) => p.row.fp_rejected_pct ?? 0;
  const bothRemove = removes(a) > 50 && removes(b) > 50;
  const worseOutside = (b.row.lesion.sensitivity_pct ?? 0) < (a.row.lesion.sensitivity_pct ?? 0);

  return bothRemove && worseOutside
    ? `False-positive reduction transfers: ${pct(removes(a), 1)} removed on ${a.name}, `
      + `${pct(removes(b), 1)} on ${b.name}. Sensitivity does not. Stage 1 detected fewer `
      + `aneurysms on ${b.name} before any filtering (${pct(b.base.lesion.sensitivity_pct, 1)} `
      + `against ${pct(a.base.lesion.sensitivity_pct, 1)}), and stage 2 reduces it further to `
      + `${pct(b.row.lesion.sensitivity_pct, 1)}, a loss of ${fmt(sensDrop(b), 1)} points. `
      + `Thresholds fixed on one cohort's score distribution do not hold on another's.`
    : `Read the change within each cohort rather than between them: the case mix differs and `
      + `${b.name} contains no control scans.`;
}

/* ================================================================ figures */



export { plural };
