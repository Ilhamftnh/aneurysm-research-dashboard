/* Overview: filter performance.
 *
 * Layout: heading and result ring, anatomical illustration with labelled
 * read-outs on the left; configuration bar and four cards on the right;
 * then a separate dataset comparison.
 *
 * Terminology follows Chapter 4 (Results and Findings): Baseline (3D U-Net),
 * Volume rule, Hybrid-SVM and Hybrid-RF at the Conservative, Primary and
 * Aggressive settings; false alarms are "removed", aneurysms "kept", "never
 * found by the first stage" or "removed by the filter".
 *
 * Every figure is read from /api/matrix. "False alarms removed" is
 * fp_removed (first-stage false alarms minus false alarms kept), never
 * candidates_rejected, which also counts candidates on real aneurysms.
 */
import { useEffect, useId, useState } from 'react';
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
  baseline: MatrixRow;
  filters: MatrixRow[];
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
        fpProposed: response.fp_proposed, lesions: response.lesions, baseline, filters }
    : { available: false, reason: 'Baseline or filter results for this dataset are missing from the results table.' };
}

const plural = (n: number, one: string, many = one + 's') => (n === 1 ? one : many);

export function Overview() {
  const [results, setResults] = useState<Array<Maybe<Results> | null>>(
    () => DATASETS.map(() => null));
  const [choice, setChoice] = useState('lowest');
  const [hot, setHot] = useState<string | null>(null);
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
      <section className="ro-hero" aria-labelledby="ro-title">
        <div className="ro-hero-left">
          <div className="ro-hero-head">
            <h1 id="ro-title">False-positive reduction in TOF-MRA intracranial aneurysm detection using 3D U-Net and radiomics</h1>
            {lead && row && <Ring value={row.fp_rejected_pct} />}
          </div>
          <p className="ro-scope">
            Recorded research results on previously collected TOF-MRA scans.
            Not clinically validated. No new scans are analysed.
          </p>

          <div className="ro-stage">
            {lead && row && <SensitivityScale baseline={lead.baseline} row={row} />}

            <figure className="ro-brain">
              <video autoPlay muted loop playsInline poster="/static/app/anatomy/brain-poster.png"
                     aria-label="Illustration: rotating model of the brain and cerebral arteries">
                <source src="/static/app/anatomy/brain-alpha.webm" type="video/webm" />
              </video>
              <img className="ro-brain-still" src="/static/app/anatomy/brain-poster.png"
                   alt="Illustration of the brain and cerebral arteries" />
            </figure>

            <span className="ro-chip-float"><i />Cerebral arteries (illustration)</span>

            {lead && (
              <aside className="ro-glass" aria-label="Dataset shown">
                <small>{CONTEXT.internal.role}</small>
                <b>{leadName}</b>
                <p>{int(lead.scans)} scans · {int(lead.lesions)} annotated aneurysms</p>
              </aside>
            )}

            {lead && row && (
              <div className="ro-mini">
                <span className="k">False alarms per scan</span>
                <b>{fmt(row.fp_per_scan)}<em>{systemName(row)}</em></b>
                <Lollipop rows={series} selected={row} hot={hot} setHot={setHot} />
                <span className="n">Baseline {fmt(lead.baseline.fp_per_scan)}. One stem per system, {series.length} in total. Lower is better.</span>
              </div>
            )}

            {lead && row && (
              <span className="ro-tag-float">{int(row.lesion.tp)} of {int(row.lesion.annotated)} found ({pct(row.lesion.sensitivity_pct, 1)})</span>
            )}
          </div>
          <p className="ro-stage-note">Anatomical illustration, not a participant scan. No detections are shown on it.</p>
        </div>

        <div className="ro-hero-right">
          <div className="ro-actionbar">
            <div className="ro-actionbar-box">
              <b id="ro-config-l">Configuration</b>
              <label className="ro-actionbar-select">
                <span className="vh">Filter configuration shown on this page</span>
                <select value={choice} onChange={e => setChoice(e.target.value)}
                        disabled={!options.length} aria-describedby="ro-config-note">
                  <option value="lowest">Fewest false alarms per scan</option>
                  {options.map(o => <option key={rowKey(o)} value={rowKey(o)}>{systemName(o)}</option>)}
                </select>
              </label>
            </div>
            <a className="btn primary ro-cta" href="#aneurysms/aneurysm">View 3D illustration <Icon name="chevron" size={15} /></a>
          </div>
          <p id="ro-config-note" className="ro-config-note">
            Applies to the whole page. Primary was the planned main setting; Aggressive was not chosen in advance and is not a recommendation.
          </p>

          <div className="ro-hero-grid reveal" ref={heroGrid}>
            {!internal ? <article className="ro-k ro-k-main"><Loading what="internal test results" /></article>
              : !lead ? <article className="ro-k ro-k-main"><Unavailable reason={(internal as { reason: string }).reason} /></article>
              : !row ? <article className="ro-k ro-k-main"><Unavailable reason="This configuration was not evaluated on the internal test set." /></article>
              : <>
                <MainCard data={lead} row={row} name={leadName} series={series} hot={hot} setHot={setHot} />
                <CandidateCard data={lead} row={row} />
                <ScanCard row={row} />
                <CostCard row={row} />
              </>}
          </div>
        </div>
      </section>

      <section id="ro-compare" className="ro-compare reveal" ref={compareRef} aria-labelledby="ro-compare-title">
        <header className="ro-section-head">
          <h2 id="ro-compare-title">Compare results by dataset</h2>
          <p>
            False alarms per scan before and after filtering, on the internal test set and the external
            validation set. Compare the size of each drop. The two datasets come from different hospitals and
            are not interchangeable.
          </p>
        </header>
        <Comparison results={results} pick={pick} />
        <p className="ro-next"><a href="#comparison">All systems and settings: Model comparison <Icon name="chevron" size={13} /></a></p>
      </section>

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
        <div className="ro-context-links">
          <a href="#dataset">Datasets and methods</a>
          <a href="#limitations">Study limitations</a>
        </div>
      </section>
    </div>
  );
}

/* ================================================================ cards */

function MainCard({ data, row, name, series, hot, setHot }: {
  data: Ready; row: MatrixRow; name: string; series: MatrixRow[];
  hot: string | null; setHot: (k: string | null) => void;
}) {
  const removed = useTween(row.fp_rejected_pct);
  return (
    <article className="ro-k ro-k-main" aria-labelledby="ro-main-l">
      <div className="ro-k-top">
        <div>
          <span className="k" id="ro-main-l">{systemName(row)}</span>
          <strong className="v">{fmt(removed, 1)}%</strong>
          <span className="v-l">of false alarms removed</span>
        </div>
        <span className="ro-k-chip">{name}</span>
      </div>
      <div className="ro-k-bars">
        <Bars rows={series} selected={row} hot={hot} setHot={setHot} />
        <div className="ro-k-bars-n"><b>{fmt(row.fp_per_scan)}</b><span>false alarms / scan</span></div>
      </div>
      <p className="ro-k-note">
        {int(fpRemoved(row, data.baseline))} of {int(data.fpProposed)} false alarms removed; {int(row.candidate.fp)} kept.
        Bars: false alarms per scan for each system, highest first.
      </p>
    </article>
  );
}

function CandidateCard({ data, row }: { data: Ready; row: MatrixRow }) {
  const trueCand = data.baseline.candidate.tp;
  return (
    <article className="ro-k ro-k-plain">
      <div className="ro-k-top">
        <span className="k wide">Candidate regions</span>
        <a className="ro-k-arrow" href="#candidates" aria-label="Open the candidate explorer"><Icon name="chevron" size={14} /></a>
      </div>
      <dl className="ro-k-rows stacked">
        <div><dt>Marked by the first stage</dt>
          <dd>{int(data.candidates)}<em>{int(trueCand)} on an annotated aneurysm · {int(data.fpProposed)} false alarms</em></dd></div>
        <div><dt>Kept after filtering (flagged regions)</dt>
          <dd>{int(row.candidates_retained)}<em>{int(row.candidate.tp)} on an annotated aneurysm · {int(row.candidate.fp)} false alarms</em></dd></div>
      </dl>
      <p className="ro-k-note">{int(data.scans)} internal test scans.</p>
    </article>
  );
}

function ScanCard({ row }: { row: MatrixRow }) {
  const sc = row.scan;
  return (
    <article className="ro-k ro-k-plain">
      <div className="ro-k-top">
        <span className="k wide">Scan level</span>
        {sc.control > 0 && (
          <span className={'ro-k-chip' + (sc.tn === 0 ? ' warn' : '')}>
            Specificity {pct(sc.specificity_pct, 1)} ({int(sc.tn)} of {int(sc.control)})
          </span>
        )}
      </div>
      <dl className="ro-k-rows">
        <div><dt>Aneurysm scans with a flagged region</dt><dd>{int(sc.tp)}<em>of {int(sc.positive)}</em></dd></div>
        <div><dt>Control scans with no flagged region</dt><dd>{int(sc.tn)}<em>of {int(sc.control)}</em></dd></div>
      </dl>
      {sc.control > 0 && sc.tn === 0 && (
        <p className="ro-k-note">Every control scan still had at least one flagged region.</p>
      )}
      <a className="ro-k-fab" href="#performance" aria-label="Open full results by level"><Icon name="chevron" size={15} /></a>
    </article>
  );
}

function CostCard({ row }: { row: MatrixRow }) {
  const L = row.lesion;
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
      <p>Sensitivity {pct(L.sensitivity_pct, 1)} ({int(L.tp)} of {int(L.annotated)}).</p>
    </article>
  );
}

/* ================================================================ left stage */

/* Vertical sensitivity scale, 40–100 %. Two labelled markers: baseline and
   the selected configuration. Values under 40 % sit at the bottom edge and
   say so. */
function SensitivityScale({ baseline, row }: { baseline: MatrixRow; row: MatrixRow }) {
  const pos = (v: number | null) => v == null ? null : Math.max(0, Math.min(100, ((100 - v) / 60) * 100));
  const b = pos(baseline.lesion.sensitivity_pct);
  const a = pos(row.lesion.sensitivity_pct);
  return (
    <div className="ro-scale" role="img"
         aria-label={`Sensitivity: baseline ${pct(baseline.lesion.sensitivity_pct, 1)}, ${systemName(row)} ${pct(row.lesion.sensitivity_pct, 1)}`}>
      <span className="ro-scale-title">Sensitivity</span>
      <div className="ro-scale-track">
        {[100, 80, 60, 40].map(t => (
          <span key={t} className="tick" style={{ top: pos(t) + '%' }}><i />{t}%</span>
        ))}
        {b != null && <span className="mark base" style={{ top: b + '%' }}><i />Baseline {pct(baseline.lesion.sensitivity_pct, 1)}</span>}
        {a != null && <span className="mark after" style={{ top: a + '%' }}><i />After filter {pct(row.lesion.sensitivity_pct, 1)}</span>}
      </div>
    </div>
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
  const ticks = Array.from({ length: max / 10 + 1 }, (_, i) => i * 10);
  const captionId = 'ro-cmp-cap';

  return (
    <>
      <figure className="ro-cmp" aria-describedby={captionId}>
        <div className="ro-cmp-legend" aria-hidden="true">
          <span><i className="k-base" />Baseline (3D U-Net)</span>
          <span><i className="k-after" />Selected configuration</span>
        </div>
        <div className="ro-cmp-plot" role="img"
             aria-label={groups.map(g => g.data?.available && g.row
               ? `${g.name}: baseline ${fmt(g.data.baseline.fp_per_scan)}, ${systemName(g.row)} ${fmt(g.row.fp_per_scan)} false alarms per scan`
               : `${g.name}: not available`).join('. ')}>
          <div className="ro-cmp-grid" aria-hidden="true">
            {ticks.map(t => <span key={t} style={{ left: (t / max) * 100 + '%' }} />)}
          </div>
          {groups.map(g => (
            <div className="ro-cmp-group" key={g.key}>
              <div className="ro-cmp-label">
                <small>{CONTEXT[g.key]?.role}</small>
                <b>{g.name}</b>
              </div>
              {g.data?.available && g.row ? (
                <div className="ro-cmp-bars">
                  <Bar cls="base" label="Baseline" v={g.data.baseline.fp_per_scan} max={max} />
                  <Bar cls="after" label={systemName(g.row)} v={g.row.fp_per_scan} max={max} />
                </div>
              ) : <p className="ro-na">{g.data && !g.data.available ? g.data.reason : 'Configuration not evaluated on this dataset.'}</p>}
            </div>
          ))}
          <div className="ro-cmp-axis" aria-hidden="true">
            {ticks.map(t => <span key={t} style={{ left: (t / max) * 100 + '%' }}>{t}</span>)}
          </div>
          <p className="ro-cmp-unit" aria-hidden="true">False alarms per scan (shared scale)</p>
        </div>
        <figcaption id={captionId}>
          Bars show false alarms per scan, the study’s primary measure; shorter is better. Both datasets use one scale.
          Sensitivity and aneurysm counts in the table below show what each reduction cost.
        </figcaption>
      </figure>

      <div className="ro-table-wrap">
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
    </>
  );
}

function Bar({ cls, label, v, max }: { cls: string; label: string; v: number | null; max: number }) {
  return (
    <div className={'ro-cmp-bar ' + cls}>
      <span className="name">{label}</span>
      <span className="track"><i style={{ width: v == null ? 0 : Math.min(100, (v / max) * 100) + '%' }} /></span>
      <b>{fmt(v)}</b>
    </div>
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
  const shown = useTween(value, { fromZero: true, duration: 900 });
  if (value == null) return null;
  const r = 75, c = 2 * Math.PI * r;
  return (
    <div className="ro-ring" role="img" aria-label={pct(value, 1) + ' of false alarms removed'}>
      <svg width="180" height="180" viewBox="0 0 180 180" aria-hidden="true">
        <circle cx="90" cy="90" r={r} fill="none" stroke="#E0CFCA" strokeWidth="13" />
        <circle cx="90" cy="90" r={r} fill="none" stroke="#C2667A" strokeWidth="13"
                strokeLinecap="round" strokeDasharray={c}
                strokeDashoffset={drawn ? c * (1 - value / 100) : c}
                className="ro-ring-arc" transform="rotate(-90 90 90)" />
      </svg>
      <span className="ro-ring-v" aria-hidden="true"><b>{fmt(shown, 1)}<sup>%</sup></b><em>false alarm<br />removed</em></span>
    </div>
  );
}

function Lollipop({ rows, selected, hot, setHot }: {
  rows: MatrixRow[]; selected: MatrixRow; hot: string | null; setHot: (k: string | null) => void;
}) {
  const max = Math.max(1, ...rows.map(r => r.fp_per_scan ?? 0));
  const W = 210, H = 48, base = 43;
  const step = rows.length > 1 ? (W - 18) / (rows.length - 1) : 0;
  const tip = rows.find(r => rowKey(r) === hot) ?? null;
  return (
    <div className="ro-lolli">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="False alarms per scan for each system">
        <line x1="0" y1={base} x2={W} y2={base} stroke="var(--divider-firm)" />
        {rows.map((r, i) => {
          const x = 9 + i * step, y = base - ((r.fp_per_scan ?? 0) / max) * 36, k = rowKey(r);
          const cls = 'stem' + (k === rowKey(selected) ? ' on' : '') + (r.family === 'baseline' ? ' base' : '') + (hot === k ? ' hot' : '');
          return (
            <g key={k} className={cls} tabIndex={0} role="img"
               aria-label={`${systemName(r)}: ${fmt(r.fp_per_scan)} false alarms per scan, sensitivity ${pct(r.lesion.sensitivity_pct, 1)}`}
               onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)}
               onFocus={() => setHot(k)} onBlur={() => setHot(null)}>
              <rect x={x - step / 2} y="0" width={Math.max(step, 14)} height={H} fill="transparent" />
              <line x1={x} y1={base} x2={x} y2={y} strokeLinecap="round" />
              <circle cx={x} cy={y} r={k === rowKey(selected) ? 4.6 : 3.4} />
            </g>
          );
        })}
      </svg>
      {tip && (
        <div className="ro-tip show" role="tooltip"
             style={{ left: ((9 + rows.indexOf(tip) * step) / W) * 100 + '%' }}>
          <b>{systemName(tip)}</b>
          {fmt(tip.fp_per_scan)} false alarms per scan · sensitivity {pct(tip.lesion.sensitivity_pct, 1)}
        </div>
      )}
    </div>
  );
}

function Bars({ rows, selected, hot, setHot }: {
  rows: MatrixRow[]; selected: MatrixRow; hot: string | null; setHot: (k: string | null) => void;
}) {
  const max = Math.max(1, ...rows.map(r => r.fp_per_scan ?? 0));
  const id = useId();
  const tip = rows.find(r => rowKey(r) === hot) ?? null;
  return (
    <div className="ro-bars-wrap">
      <div className="ro-bars" role="group" aria-label="False alarms per scan for each system">
        {rows.map(r => {
          const k = rowKey(r);
          const cls = [k === rowKey(selected) && 'on', r.family === 'baseline' && 'base', hot === k && 'hot'].filter(Boolean).join(' ');
          return (
            <i key={k} className={cls || undefined} tabIndex={0} role="img" aria-describedby={tip && rowKey(tip) === k ? id : undefined}
               aria-label={`${systemName(r)}: ${fmt(r.fp_per_scan)} false alarms per scan`}
               style={{ height: Math.max(6, ((r.fp_per_scan ?? 0) / max) * 100) + '%' }}
               onMouseEnter={() => setHot(k)} onMouseLeave={() => setHot(null)}
               onFocus={() => setHot(k)} onBlur={() => setHot(null)} />
          );
        })}
      </div>
      {tip && (
        <div className="ro-tip show" role="tooltip" id={id}
             style={{ left: ((rows.indexOf(tip) + 0.5) / rows.length) * 100 + '%' }}>
          <b>{systemName(tip)}</b>
          {fmt(tip.fp_per_scan)} false alarms per scan · {int(tip.lesion.tp)} of {int(tip.lesion.annotated)} aneurysms found
        </div>
      )}
    </div>
  );
}

export { plural };
