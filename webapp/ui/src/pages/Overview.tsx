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
import { systemName, systemPlain } from '../naming';
import { DATASETS } from '../shell/routes';
import { Icon } from '../shell/Icon';
import { Disclosure, Loading, Unavailable } from '../ui/primitives';
import { HeroFigure } from '../three/HeroFigure';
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
/* systemName and systemPlain live in ../naming so this page and Model
   comparison cannot describe the same configuration differently. */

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
  'false alarm': 'A region the system flagged that turned out not to be an aneurysm. The thesis tables call this a false positive.',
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
  const whyRef = useReveal<HTMLElement>();
  const heroGrid = useReveal<HTMLDivElement>();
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

  const internalIndex = DATASETS.findIndex(d => d.key === 'internal');
  const internal = results[internalIndex];
  const lead = internal?.available ? internal : null;
  const row = lead ? pick(lead) : null;
  const leadName = DATASETS[internalIndex]?.name ?? 'Internal test';
  const series = lead ? [lead.baseline, ...lead.filters].sort((a, b) => -rank(a, b)) : [];

  return (
    <div className="research-overview">
      {/* ------------------------------------------- 1. the finding, in words */}
      <section className="ro-lede" aria-labelledby="ro-title">
        <h1 id="ro-title">Results analysis</h1>
        <p className="ro-scope">
          Recorded research results on previously collected TOF-MRA scans.
          Not clinically validated. No new scans are analysed.
        </p>

        {!internal ? <Loading what="results" />
          : !lead ? <Unavailable reason={(internal as { reason: string }).reason} />
          : !row ? <Unavailable reason="This configuration was not evaluated on the internal test set." />
          : <>
            <div className="ro-lede-main">
              <p className="ro-finding">{findingText(lead, row, leadName)}</p>
              <HeroFigure />
              <Ring value={row.fp_rejected_pct} caption={`${systemName(row)} — ${systemPlain(row)} · ${leadName} ${CONTEXT.internal.role.toLowerCase()}`} />
            </div>
            <Headline data={lead} row={row} />
          </>}
      </section>

      {/* ------------------------------------ 2. why these two numbers lead */}
      <section id="ro-why" className="ro-why reveal" ref={whyRef} aria-labelledby="ro-why-title">
        <header className="ro-section-head">
          <h2 id="ro-why-title">False-positive reduction and aneurysms retained</h2>
          <p>
            Two numbers pull against each other here. Tightening the filter throws out more
            false alarms, but every step risks discarding an aneurysm the detector had already
            found. Every result on this page is one point on that trade-off.
          </p>
        </header>
        <TradeOff lead={lead} row={row} />
      </section>

      {/* ------------------------------------------- 3. every other setting
          The cards above report one configuration. This section exists to
          show the others and let the reader change which one the whole page
          reports, so it holds only what is not already said above: the
          picker, the eight systems side by side, and what the filtering
          cost in aneurysms. An earlier version repeated the headline figure,
          the sensitivity and the false-alarm rate here a second and third
          time beside a decorative anatomical render. */}
      <section id="ro-detail" className="ro-detail" aria-labelledby="ro-detail-title">
        <header className="ro-section-head">
          <h2 id="ro-detail-title">Filter configurations and missed aneurysms</h2>
          <p>
            Eight systems were recorded on this dataset. Change the setting here and every
            figure on the page follows it.
          </p>
        </header>

        <div className="ro-actionbar">
          <div className="ro-actionbar-box">
            <b id="ro-config-l">Showing</b>
            <label className="ro-actionbar-select">
              <span className="vh">Filter configuration shown on this page</span>
              <select value={choice} onChange={e => setChoice(e.target.value)}
                      disabled={!options.length} aria-describedby="ro-config-note">
                <option value="lowest">Fewest false alarms per scan</option>
                {options.map(o => (
                  <option key={rowKey(o)} value={rowKey(o)}>
                    {systemName(o)} — {systemPlain(o)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <a className="btn primary ro-cta" href="#aneurysms/aneurysm">View 3D illustration <Icon name="chevron" size={15} /></a>
        </div>
        <p id="ro-config-note" className="ro-config-note">
          Primary was the setting planned in advance; Conservative and Aggressive were fixed on
          development data alongside it.
        </p>

        <div className="ro-hero-grid reveal" ref={heroGrid}>
          {!internal ? <article className="ro-k ro-k-main"><Loading what="internal test results" /></article>
            : !lead ? <article className="ro-k ro-k-main"><Unavailable reason={(internal as { reason: string }).reason} /></article>
            : !row ? <article className="ro-k ro-k-main"><Unavailable reason="This configuration was not evaluated on the internal test set." /></article>
            : <>
              <SystemsCard data={lead} row={row} name={leadName} series={series} hot={hot} setHot={setHot} />
              <CostCard row={row} />
            </>}
        </div>
      </section>

      {/* ------------------------------------------- 4. the two datasets */}
      <section id="ro-compare" className="ro-compare reveal" ref={compareRef} aria-labelledby="ro-compare-title">
        <header className="ro-section-head">
          <h2 id="ro-compare-title">Results by dataset</h2>
          <p>
            The same configuration, run on the internal test set and then on scans from a
            different hospital it had never seen. Compare the size of each drop. The two
            datasets are not interchangeable, so the point is the pattern, not a head-to-head.
          </p>
        </header>
        <Comparison results={results} pick={pick} />
        <p className="ro-next">
          <a className="btn primary" href="#comparison">
            All systems and settings: Model comparison <Icon name="chevron" size={15} />
          </a>
        </p>
      </section>

      {/* ------------------------------------------------------- 5. glossary */}
      <section id="ro-terms" className="ro-terms-section reveal" ref={termsRef} aria-labelledby="ro-terms-title">
        <h2 id="ro-terms-title">Terms</h2>
        <dl className="ro-terms">
          <div><dt>Candidate</dt><dd>A region marked by the first stage (3D U-Net). A candidate kept after filtering is a flagged region.</dd></div>
          <div><dt>Annotated aneurysm</dt><dd>An aneurysm marked in the study’s reference annotations.</dd></div>
          <div><dt>False alarm</dt><dd>A candidate that matches no annotated aneurysm.</dd></div>
          <div><dt>Kept / removed</dt><dd>What the second stage does to each candidate.</dd></div>
          <div><dt>Never found by the first stage</dt><dd>An annotated aneurysm with no matching candidate. No filter can recover it.</dd></div>
          <div><dt>Removed by the filter</dt><dd>An annotated aneurysm that had a matching candidate, but none was kept.</dd></div>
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
/* "its Aggressive setting", or just the system's name where there is no
   setting to name. Used in the opening sentence so the headline figure is
   never quoted without the configuration it belongs to. */
function settingPhrase(row: MatrixRow) {
  if (row.family === 'prior-art') return 'the volume rule';
  if (row.family === 'rf' || row.family === 'svm') return `its ${row.setting} setting`;
  return systemName(row);
}

function findingText(data: Ready, row: MatrixRow, name: string) {
  const before = data.baseline.fp_per_scan;
  const after = row.fp_per_scan;
  const share = row.fp_rejected_pct;
  const inTen = share == null ? null : Math.round(share / 10);
  const L = row.lesion;
  return `On ${int(data.scans)} TOF-MRA ${plural(data.scans, 'scan')} from ${name}, `
    + `the detector on its own marked about ${Math.round(before ?? 0)} false alarms on an `
    + `average scan. Adding the radiomics filter at ${settingPhrase(row)} removed `
    + (inTen != null ? `about ${inTen} in every 10 of them` : 'a large share of them')
    + `, bringing the average down to ${fmt(after)} — and it still found `
    + `${int(L.tp)} of the ${int(L.annotated)} aneurysms those scans contained.`;
}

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
  const sc = row.scan;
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
          <span className="k">False alarms per scan</span>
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
          A <Term k="false alarm">false alarm</Term> is a flagged region that is not an aneurysm.
        </span>
      </li>

      <li>
        <div className="ro-kpi-h">
          <span className="k">False alarms removed</span>
          <span className="ro-kpi-chip">{pct(row.fp_rejected_pct, 1)}</span>
        </div>
        <b className="v">{int(removed)}<em>of {int(data.fpProposed)}</em></b>
        <span className="ro-kpi-bar" aria-hidden="true">
          <i style={{ width: `${(removedShare * 100).toFixed(1)}%` }} />
        </span>
        <span className="n">{int(row.candidate.fp)} still reach the reader.</span>
      </li>

      <li>
        <div className="ro-kpi-h">
          <span className="k">Aneurysms found</span>
          <span className="ro-kpi-chip">{pct(L.sensitivity_pct, 1)}</span>
        </div>
        <b className="v">{int(L.tp)}<em>of {int(L.annotated)}</em></b>
        <span className="ro-kpi-dots" role="img" aria-label={gridLabel}>
          {squares.map((kind, i) => <i key={i} className={kind} />)}
        </span>
        <ul className="ro-dot-key" aria-hidden="true">
          <li><i className="found" />Found</li>
          <li><i className="lost" />Removed by the filter</li>
          <li><i className="never" />Never flagged</li>
        </ul>
        <span className="n">Each square is one annotated aneurysm.</span>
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
          {int(L.lost_to_filter)} removed by the filter · {int(L.never_proposed)} never
          found by the first stage, which no filter can recover.
        </span>
      </li>

      <li className={'ro-kpi-spec' + (sc.control > 0 && sc.tn === 0 ? ' warn' : '')}>
        <span className="k">Healthy scans left unflagged</span>
        <b className="v">{sc.control > 0 ? <>{int(sc.tn)}<em>of {int(sc.control)}</em></> : <>n/a</>}</b>
        <span className="n">
          {sc.control === 0
            ? <>This dataset has no <Term k="control scan">control scans</Term>, so this cannot be measured here.</>
            : sc.tn === 0
              ? <>Every <Term k="control scan">control scan</Term> still ends up with at least one
                  flagged region. The filter thins the pile; it does not clear a scan.</>
              : <>Control scans the system left completely alone
                  (<Term k="specificity">specificity</Term> {pct(sc.specificity_pct, 1)}).</>}
        </span>
      </li>
    </ul>
  );
}

/* The two plain-language definitions come from the API's metrics[] block,
   which is generated from the same source as the thesis definitions. If a
   metric is missing the card is simply not rendered rather than filled with
   wording invented here. */
function TradeOff({ lead, row }: { lead: Ready | null; row: MatrixRow | null }) {
  if (!lead) return null;
  const find = (name: string) => lead.metrics.find(m => m.name.toLowerCase() === name);
  const sens = find('sensitivity');
  const fps = find('fp per scan');
  const planned = row && (row.family === 'rf' || row.family === 'svm')
    ? lead.filters.find(r => r.family === row.family && r.setting === 'Primary')
    : null;
  const matchesPlanned = !!(row && planned && row.setting !== 'Primary'
    && row.lesion.tp === planned.lesion.tp
    && (row.fp_rejected_pct ?? 0) > (planned.fp_rejected_pct ?? 0));

  return (
    <>
      <div className="ro-why-grid">
        {sens && (
          <article>
            <h3>Sensitivity — the aneurysms found</h3>
            <p className="ro-why-plain">{sens.plain}</p>
            <p className="ro-why-note">{sens.note}</p>
          </article>
        )}
        {fps && (
          <article>
            <h3>False alarms per scan — the reading load</h3>
            <p className="ro-why-plain">{fps.plain}</p>
            <p className="ro-why-note">{fps.note}</p>
          </article>
        )}
      </div>
      {matchesPlanned && row && planned && (
        <p className="ro-why-foot">
          The setting shown, {row.setting}, removes more false alarms than {planned.setting},
          the setting planned in advance ({pct(row.fp_rejected_pct, 1)} against {pct(planned.fp_rejected_pct, 1)}),
          and on this dataset it finds the same {int(row.lesion.tp)} of {int(row.lesion.annotated)} aneurysms.
          The extra reduction is not paid for in missed aneurysms here. {planned.setting} remains
          the pre-planned setting and is one click away above.
        </p>
      )}
    </>
  );
}

/* ================================================================ cards */

/* The eight recorded systems on one scale, with the selected one picked
   out. The headline share, the false-alarm rate and the sensitivity all
   appear in the KPI row above, so none of them is repeated here as a
   display figure: what this card adds is where the chosen setting sits
   among the others. */
function SystemsCard({ data, row, name, series, hot, setHot }: {
  data: Ready; row: MatrixRow; name: string; series: MatrixRow[];
  hot: string | null; setHot: (k: string | null) => void;
}) {
  return (
    <article className="ro-k ro-k-main" aria-labelledby="ro-main-l">
      <div className="ro-k-top">
        <div>
          <span className="k" id="ro-main-l">False alarms per scan</span>
          <strong className="v-sub">Every recorded system and setting</strong>
        </div>
        <span className="ro-k-chip">{name}</span>
      </div>
      <div className="ro-k-bars">
        <Bars rows={series} selected={row} hot={hot} setHot={setHot} />
      </div>
      <p className="ro-k-note">
        Highest first, so shorter is better. The highlighted row is {systemName(row)}
        {' '}— {systemPlain(row)} — at {fmt(row.fp_per_scan)} false alarms per scan.
        The detector alone is {fmt(data.baseline.fp_per_scan)}.
      </p>
    </article>
  );
}

function CostCard({ row }: { row: MatrixRow }) {
  const L = row.lesion;
  const sc = row.scan;
  const found = L.annotated - L.never_proposed;
  return (
    <article className="ro-k ro-k-dark" aria-labelledby="ro-cost-l">
      <span className="ro-k-tag">
        {int(L.lost_to_filter)} removed by the filter · {int(L.never_proposed)} never found
      </span>
      <h3 id="ro-cost-l">What the filtering cost</h3>
      <ol className="ro-cost-flow">
        <li><b>{int(L.annotated)}</b><span>annotated aneurysms</span></li>
        <li><b>{int(found)}</b><span>found by the first stage</span></li>
        <li><b>{int(L.tp)}</b><span>kept after filtering</span></li>
      </ol>
      <p>
        Sensitivity {pct(L.sensitivity_pct, 1)} ({int(L.tp)} of {int(L.annotated)}).
        {sc.control > 0 && (
          <> Scan level: {int(sc.tn)} of {int(sc.control)} control scans cleared
            (specificity {pct(sc.specificity_pct, 1)})
            {sc.tn === 0 && <> — at least one region is still flagged on every healthy scan</>}.</>
        )}
      </p>
    </article>
  );
}

/* ================================================================ comparison */

function Comparison({ results, pick }: {
  results: Array<Maybe<Results> | null>; pick: (d: Ready) => MatrixRow | null;
}) {
  const groups = DATASETS.map(({ key, name }, i) => {
    const data = results[i];
    const row = data?.available ? pick(data) : null;
    return { key, name, data, row };
  });
  const ready = groups.flatMap(g => (g.data?.available ? [g.data] : []));
  if (groups.some(g => g.data == null)) return <Loading what="dataset comparison" />;
  if (!ready.length) return <Unavailable reason="Neither dataset has results available." />;

  const max = Math.max(10, ...ready.map(d => Math.ceil((d.baseline.fp_per_scan ?? 0) / 10) * 10));

  /* Two panels, not one. The false-alarm panel alone made the external
     cohort look like the better result, because its reading load drops to a
     smaller number there. The measure that does not transfer is sensitivity,
     which the limitations page calls a blocking finding, so it is shown
     beside it at the same size rather than folded into the counts table. */
  const panels: Panel[] = [
    {
      key: 'fp',
      title: 'False alarms per scan',
      hint: 'Lower is better',
      max,
      value: r => r.fp_per_scan,
      text: r => fmt(r.fp_per_scan),
      spoken: r => `${fmt(r.fp_per_scan)} false alarms per scan`,
    },
    {
      key: 'sens',
      title: 'Aneurysms found',
      hint: 'Higher is better',
      max: 100,
      value: r => r.lesion.sensitivity_pct,
      text: r => `${int(r.lesion.tp)} of ${int(r.lesion.annotated)}`,
      note: r => pct(r.lesion.sensitivity_pct, 1),
      spoken: r => `${int(r.lesion.tp)} of ${int(r.lesion.annotated)} aneurysms found, ${pct(r.lesion.sensitivity_pct, 1)}`,
    },
  ];

  return (
    <>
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
    </>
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
    ? `The false-alarm reduction transfers: ${pct(removes(a), 1)} of them removed on `
      + `${a.name}, ${pct(removes(b), 1)} on ${b.name}. Detection does not. On ${b.name} the `
      + `detector already found fewer aneurysms before any filtering `
      + `(${pct(b.base.lesion.sensitivity_pct, 1)} against ${pct(a.base.lesion.sensitivity_pct, 1)}), `
      + `and the filter takes it to ${pct(b.row.lesion.sensitivity_pct, 1)}, a further `
      + `${fmt(sensDrop(b), 1)} points. A threshold fixed on one hospital's scores does not `
      + `behave the same way on another's.`
    : `Compare the size of each change rather than the two cohorts directly: they contain `
      + `different patients, and ${b.name} has no control scans.`;
}

/* ================================================================ figures */

function Ring({ value, caption }: { value: number | null; caption: string }) {
  const reduced = usePrefersReducedMotion();
  const [drawn, setDrawn] = useState(reduced);
  useEffect(() => {
    if (reduced) { setDrawn(true); return; }
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  const shown = useTween(value, { fromZero: true, duration: 900 });
  if (value == null) return null;
  const r = 75, c = 2 * Math.PI * r;
  return (
    <div className="ro-ring" role="img" aria-label={pct(value, 1) + ' of false alarms removed, ' + caption}>
      <svg width="180" height="180" viewBox="0 0 180 180" aria-hidden="true">
        <circle cx="90" cy="90" r={r} fill="none" stroke="#E0CFCA" strokeWidth="13" />
        <circle cx="90" cy="90" r={r} fill="none" stroke="#C2667A" strokeWidth="13"
                strokeLinecap="round" strokeDasharray={c}
                strokeDashoffset={drawn ? c * (1 - value / 100) : c}
                className="ro-ring-arc" transform="rotate(-90 90 90)" />
      </svg>
      <span className="ro-ring-v" aria-hidden="true"><b>{fmt(shown, 1)}<sup>%</sup></b><em>false alarms<br />removed</em></span>
      {/* The headline number is one configuration on one cohort. Saying which
          one, right under it, is the difference between a reported result and
          a number an examiner has to go looking for. */}
      <span className="ro-ring-cap" aria-hidden="true">{caption}</span>
    </div>
  );
}

function Bars({ rows, selected, hot, setHot }: {
  rows: MatrixRow[]; selected: MatrixRow; hot: string | null; setHot: (k: string | null) => void;
}) {
  const max = Math.max(1, ...rows.map(r => r.fp_per_scan ?? 0));
  void hot; void setHot;
  /* Every bar carries its own name and figure.
   *
   * These were eight unlabelled columns whose names arrived only on hover,
   * which is a gesture a phone does not have: on a touch screen the chart
   * was eight anonymous bars. Horizontal rows have room for the full name
   * at a readable size, and they match the same chart on Model comparison,
   * so the two pages now read as one system rather than two. */
  return (
    <ol className="ro-rank" aria-label="False alarms per scan for each recorded system">
      {rows.map(r => {
        const k = rowKey(r);
        const on = k === rowKey(selected);
        const v = r.fp_per_scan ?? 0;
        return (
          <li key={k} className={[on && 'on', r.family === 'baseline' && 'base']
            .filter(Boolean).join(' ') || undefined}>
            {/* The short name only. The card is barely 390px wide, and
                carrying the gloss here as well truncated both of them to
                nothing — "Hybrid-SVM · Conser…" over "support-vector filter,
                lig…". The plain wording for the selected system is directly
                under this chart and in the picker above it, where there is
                room to read it. */}
            <span className="ro-rank-l">{systemName(r)}</span>
            <span className="ro-rank-t" aria-hidden="true">
              <i style={{ width: Math.max(1.5, (v / max) * 100) + '%' }} />
            </span>
            <span className="ro-rank-v num">{fmt(v)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export { plural };
