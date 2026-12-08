import { useEffect, useState } from 'react';
import { api, fmt, int, pct, type Matrix, type MatrixRow, type Maybe } from '../api';
import { DATASETS } from '../shell/routes';
import { Icon } from '../shell/Icon';
import { Loading, Unavailable } from '../ui/primitives';
import { useReveal } from '../ui/motion';
import '../styles/research-overview.css';

type Results = {
  scans: number;
  candidates: number;
  fpProposed: number;
  lesions: number;
  baseline: MatrixRow;
  filters: MatrixRow[];
};

const rowKey = (row: MatrixRow) => [row.family, row.setting].join(':');

function filterName(row: MatrixRow) {
  if (row.family === 'prior-art') return 'Size filter · reference method';
  const model = row.family === 'rf' ? 'Random Forest' : 'SVM';
  const strength = row.setting === 'Aggressive' ? 'strict'
    : row.setting === 'Primary' ? 'balanced' : 'conservative';
  return model + ' · ' + strength;
}

function bestFor(rows: MatrixRow[]) {
  return [...rows].sort((a, b) => {
    const alarms = (a.fp_per_scan ?? Infinity) - (b.fp_per_scan ?? Infinity);
    const found = b.lesion.tp - a.lesion.tp;
    return alarms || found;
  })[0];
}

function readResults(response: Maybe<Matrix>): Maybe<Results> {
  if (!response.available) return response;
  const baseline = response.rows.find(row => row.family === 'baseline');
  const filters = response.rows.filter(row =>
    (row.family === 'rf' || row.family === 'svm' || row.family === 'prior-art')
      && row.fp_per_scan != null);
  return baseline && filters.length
    ? { available: true, scans: response.scans, candidates: response.candidates,
        fpProposed: response.fp_proposed, lesions: response.lesions, baseline, filters }
    : { available: false, reason: 'The detector or the research filter results are unavailable.' };
}

export function Overview() {
  const [results, setResults] = useState<Array<Maybe<Results> | null>>(
    () => DATASETS.map(() => null));
  const [choice, setChoice] = useState('best');

  /* Entrance refs. The hero grid is on screen at mount so it arrives at
     once; the three sections below it arrive as the reader reaches them. */
  const heroGrid = useReveal<HTMLDivElement>();
  const resultsSection = useReveal<HTMLElement>();
  const glossarySection = useReveal<HTMLElement>();
  const contextSection = useReveal<HTMLElement>();

  useEffect(() => {
    let active = true;
    DATASETS.forEach(({ key }, index) => {
      api.matrix(key).then(response => {
        if (!active) return;
        const next = readResults(response);
        setResults(current => current.map((item, i) => i === index ? next : item));
      });
    });
    return () => { active = false; };
  }, []);

  const available = results.flatMap(result => result?.available ? [result] : []);
  const options = [...new Map(available.flatMap(result => result.filters.map(row =>
    [rowKey(row), row] as const))).values()];
  const winners = available.map(result => bestFor(result.filters));
  const commonWinner = winners.length === DATASETS.length
    && winners.every(winner => rowKey(winner) === rowKey(winners[0])) ? winners[0] : null;
  /* The hero reads the first dataset with results, and the row the
     "Filter to compare" control already selects, so the headline figures and
     the comparison below can never disagree. */
  const hero = (() => {
    const index = results.findIndex(item => item?.available);
    if (index < 0) return null;
    const data = results[index] as Results & { available: true };
    const winner = bestFor(data.filters);
    const row = choice !== 'best'
      ? data.filters.find(item => rowKey(item) === choice) ?? winner
      : winner;
    /* Ranked by false alarms per scan. This is an ordering of recorded
       settings, not a series over time, so sorting it is a fair reading. */
    const all = [data.baseline, ...data.filters]
      .filter(item => item.fp_per_scan != null)
      .sort((a, b) => (b.fp_per_scan ?? 0) - (a.fp_per_scan ?? 0));
    return { data, row, all, name: DATASETS[index].name, detail: DATASETS[index].detail };
  })();

  const fpMax = Math.max(40, ...available.flatMap(result => [result.baseline, ...result.filters]
    .map(row => Math.ceil((row.fp_per_scan ?? 0) / 10) * 10)));

  return (
    <div className="research-overview">
      <section className="ro-hero" aria-labelledby="ro-title">
        <div className="ro-hero-left">
          <div className="ro-hero-head">
            <h1 id="ro-title">Research overview<span>False-alarm reduction and its detection cost</span></h1>
            {hero && <Ring pct={hero.row.fp_rejected_pct} />}
          </div>

          <div className="ro-stage">
            {hero?.row.sensitivity_pct != null && (
              <div className="ro-axis" aria-hidden="true">
                <span><i />100%</span>
                <span className="hi"><i />{pct(hero.row.sensitivity_pct, 1)}</span>
                <span><i />80%</span>
                <span><i />60%</span>
                <span><i />40%</span>
              </div>
            )}

            <figure className="ro-brain">
              <video autoPlay muted loop playsInline poster="/static/app/anatomy/brain-poster.png"
                     aria-label="Rotating anatomical animation of the cerebral arteries">
                <source src="/static/app/anatomy/brain-alpha.webm" type="video/webm" />
              </video>
              <img className="ro-brain-still" src="/static/app/anatomy/brain-poster.png" alt="" />
            </figure>

            <span className="ro-chip-float"><i />Cerebral arteries</span>

            {hero && (
              <aside className="ro-glass">
                <small>{hero.name === 'Lausanne' ? 'Held-out internal test' : 'Independent external validation'}</small>
                <b>{hero.name}</b>
                <p>{int(hero.data.scans)} scans · {int(hero.data.lesions)} recorded aneurysms</p>
              </aside>
            )}

            {hero?.row.fp_per_scan != null && (
              <div className="ro-mini">
                <span className="k">False alarms per scan</span>
                <b>{fmt(hero.row.fp_per_scan, 2)}<em>lowest shown</em></b>
                <Lollipop rows={hero.all} selected={hero.row} />
                <span className="n">First pass {fmt(hero.data.baseline.fp_per_scan, 2)} → {hero.data.filters.length} filter settings · lower is better</span>
              </div>
            )}

            {hero?.row.sensitivity_pct != null && (
              <span className="ro-tag-float">{pct(hero.row.sensitivity_pct, 1)} found</span>
            )}
          </div>
          <p className="ro-stage-note">Anatomical reference animation — not a participant scan. No marker is placed on it.</p>
          {hero && <p className="ro-summary-line">
            On the {hero.name} {hero.detail.toLowerCase()}, {filterName(hero.row)} reduced false alarms to{' '}
            {fmt(hero.row.fp_per_scan, 2)} per scan while finding {int(hero.row.lesion.tp)} of{' '}
            {int(hero.row.lesion.annotated)} recorded aneurysms ({pct(hero.row.sensitivity_pct, 1)}).
            {' '}{int(hero.row.lesion.lost_to_filter)} aneurysm{hero.row.lesion.lost_to_filter === 1 ? '' : 's'} lost during filtering.
          </p>}
        </div>

        <div className="ro-hero-right">
          <div className="ro-actionbar">
            <div className="ro-actionbar-box">
              <b>Filter</b>
              <label className="ro-actionbar-select">
                <span className="vh">Filter to compare</span>
                <select value={choice} onChange={event => setChoice(event.target.value)}>
                  <option value="best">Fewest false alarms per scan</option>
                  {options.map(row => (
                    <option key={rowKey(row)} value={rowKey(row)}>{filterName(row)}</option>
                  ))}
                </select>
              </label>
            </div>
            <a className="btn primary ro-cta" href="#studio">
              Open Scan Review <Icon name="chevron" size={15} />
            </a>
          </div>

          <div className="ro-hero-grid reveal" ref={heroGrid}
               style={{ '--reveal-step': '60ms' } as React.CSSProperties}>
            <article className="ro-k ro-k-main">
              {hero ? <>
                <div className="ro-k-top">
                  <div>
                    <span className="k">{filterName(hero.row)}</span>
                    <strong className="v">{pct(hero.row.fp_rejected_pct, 1)}<sup>removed</sup></strong>
                  </div>
                  <span className="ro-k-chip">{hero.name}</span>
                </div>
                <div className="ro-k-bars">
                  <Bars rows={hero.all} selected={hero.row} />
                  <div className="ro-k-bars-n">
                    <b>{fmt(hero.row.fp_per_scan, 2)}</b><span>FP / scan</span>
                  </div>
                </div>
                <p className="ro-k-note">
                  {int(hero.row.candidates_rejected)} of {int(hero.data.fpProposed)} false alarms removed.
                  {' '}{int(hero.row.candidate.fp)} still reach the reader.
                </p>
              </> : <Loading what="filter results" />}
            </article>

            <article className="ro-k ro-k-plain">
              <div className="ro-k-top">
                <span className="k wide">Candidate<br />regions</span>
                <span className="ro-k-arrow" aria-hidden="true"><Icon name="chevron" size={14} /></span>
              </div>
              <div className="grow" />
              {hero ? <>
                <strong className="v">{int(hero.data.candidates)}<sup>marks</sup></strong>
                <p className="ro-k-note">{int(hero.data.scans)} scans · {int(hero.data.baseline.candidate.tp)} are real</p>
              </> : <Loading what="candidate totals" />}
            </article>

            <article className="ro-k ro-k-plain">
              {hero ? <>
                <div className="ro-k-top">
                  <span className="k wide">Scan level</span>
                  {hero.row.scan.specificity_pct != null && (
                    <span className="ro-k-chip soft">{pct(hero.row.scan.specificity_pct, 1)} specificity</span>
                  )}
                </div>
                <dl className="ro-k-rows">
                  <div><dt>Scans where an aneurysm was found</dt>
                    <dd>{int(hero.row.scan.tp)}<em>of {int(hero.row.scan.positive)}</em></dd></div>
                  <div><dt>Clear scans left with no flag</dt>
                    <dd>{int(hero.row.scan.tn)}<em>of {int(hero.row.scan.control)}</em></dd></div>
                  <div><dt>Marks still shown to the reader</dt>
                    <dd>{int(hero.row.candidates_retained)}<em>of {int(hero.data.candidates)}</em></dd></div>
                </dl>
                <a className="ro-k-fab" href="#performance" aria-label="See the full results">
                  <Icon name="chevron" size={15} />
                </a>
              </> : <Loading what="scan-level results" />}
            </article>

            <article className="ro-k ro-k-dark">
              {hero ? <>
                <span className="ro-k-tag">
                  {int(hero.row.lesion.lost_to_filter)} lost · {int(hero.row.lesion.never_proposed)} never marked
                </span>
                <h3>What the filtering cost</h3>
                <p>
                  Read this before the percentages. Of {int(hero.row.lesion.annotated)} recorded
                  aneurysms, {int(hero.row.lesion.tp)} were found and kept.
                </p>
              </> : <Loading what="lesion accounting" />}
            </article>
          </div>
        </div>
      </section>

      <section className="ro-results reveal" ref={resultsSection}
               aria-labelledby="ro-results-title">
        <header className="ro-section-header">
          <h2 id="ro-results-title">Compare results by dataset</h2>
          <p>Primary goal: reduce false alarms per scan. Sensitivity remains visible to show the detection cost.</p>
        </header>

        <div className="ro-controls">
          <label className="ro-filter">
            <span>Filter setting to compare</span>
            <select value={choice} onChange={event => setChoice(event.target.value)}>
              <option value="best">Fewest false alarms per scan</option>
              {options.map(row => (
                <option key={rowKey(row)} value={rowKey(row)}>{filterName(row)}</option>
              ))}
            </select>
          </label>
          <details className="ro-filter-help">
            <summary>How do the filters differ?</summary>
            <p>
              Random Forest uses votes from many decision trees. A support vector machine (SVM)
              learns a boundary for deciding which marks to keep. The size filter removes marks
              below a set size. Stronger settings for Random Forest and SVM usually remove more marks.
            </p>
          </details>
        </div>

        <div className="ro-best" aria-live="polite">
          <p>
            <strong>Lowest false-alarm rate among tested settings</strong>
            {commonWinner && <> · {filterName(commonWinner)}</>}
          </p>
          <p>
            Settings are ranked by false alarms per scan; ties favor the setting that retains more recorded aneurysms. Sensitivity and missed-lesion counts below show the trade-off.
          </p>
        </div>

        <div className="ro-datasets">
          {DATASETS.map(({ key, name }, index) => {
            const data = results[index];
            const winner = data?.available ? bestFor(data.filters) : null;
            const selected = data?.available && choice !== 'best'
              ? data.filters.find(row => rowKey(row) === choice) : winner;
            return (
              <article className="ro-dataset" key={key} aria-labelledby={'ro-' + key}>
                <header className="ro-dataset-header">
                  <div>
                    <h3 id={'ro-' + key}>{name}</h3>
                    <p>
                      {key === 'internal' ? 'Test scans from the original data source' : 'Test scans from a second hospital'}
                      {data?.available && <> · {int(data.scans)} scans</>}
                    </p>
                  </div>
                  {selected && <div className="ro-model-name">
                    {winner && rowKey(selected) === rowKey(winner) && <span>Fewest false alarms</span>}
                    <strong>{filterName(selected)}</strong>
                  </div>}
                </header>
                {!data ? <Loading what={name + ' results'} /> : data.available
                  ? selected ? <DatasetMetrics baseline={data.baseline} selected={selected} fpMax={fpMax} />
                    : <Unavailable reason="This setting was unavailable on this dataset." />
                  : <Unavailable reason={data.reason} />}
              </article>
            );
          })}
        </div>
      </section>

      <section className="ro-explain-results reveal" ref={glossarySection}
               aria-labelledby="ro-glossary-title">
        <h2 id="ro-glossary-title">What do these terms mean?</h2>
        <div className="ro-definitions">
          <Definition title="First pass, baseline and two-step system">
            The first pass, also called the baseline, uses a model named 3D U-Net to mark spots for review.
            The two-step system sends those marks to a second model, which can keep or remove them.
          </Definition>
          <Definition title="False alarms and how many were removed">
            A false alarm is a computer mark without a matching aneurysm in the study records.
            The chart averages false alarms across all scans in the dataset. The percentage removed
            compares the filter with the first pass.
          </Definition>
          <Definition title="Aneurysms found, missed and sensitivity">
            Sensitivity is the share of aneurysms marked in the study records that the computer found.
            For example, 38 of 83 means the study records show 83 aneurysms and the computer flagged 38.
            The two miss counts show whether the first pass missed an aneurysm or the filter removed its mark.
          </Definition>
          <Definition title="Scans without aneurysms and specificity">
            Here, specificity is the share of scans without a recorded aneurysm that the system left
            completely unflagged. A control scan is a scan with no recorded aneurysm. Specificity cannot
            be calculated in a dataset with zero control scans.
          </Definition>
          <Definition title="TOF-MRA and reference annotations">
            Time-of-flight magnetic resonance angiography (TOF-MRA) is a type of MRI that shows blood vessels.
            Reference annotations are recorded marks on study scans used to check what the computer found.
          </Definition>
        </div>
      </section>

      <section className="ro-context reveal" ref={contextSection}
               aria-labelledby="ro-context-title">
        <div>
          <h2 id="ro-context-title">What the study measured</h2>
          <p>
            The team compared computer marks with records from saved research scans.
            Effects on reading time, specialists’ decisions, and patient outcomes were unmeasured.
          </p>
        </div>
        <div className="ro-context-links">
          <a href="#dataset">Datasets and methods</a>
          <a href="#limitations">Study limitations</a>
        </div>
      </section>
    </div>
  );
}

function Definition({ title, children }: { title: string; children: string }) {
  return <details><summary>{title}</summary><p>{children}</p></details>;
}

function DatasetMetrics({ baseline, selected, fpMax }: {
  baseline: MatrixRow; selected: MatrixRow; fpMax: number;
}) {
  const { lesion, scan } = selected;
  const eliminated = baseline.candidate.fp - selected.candidate.fp;

  return (
    <>
      <div className="ro-metrics">
        <Metric label="False alarms per scan" scale={fpMax} scaleEnd={fpMax + ' per scan'}
          explanation="The average number of computer marks per scan that did not match a recorded aneurysm. Lower means fewer false alarms."
          before={baseline.fp_per_scan} after={selected.fp_per_scan}
          beforeText={fmt(baseline.fp_per_scan)} afterText={fmt(selected.fp_per_scan)} />
        <Metric label="Recorded aneurysms found" scale={100} scaleEnd="100%"
          explanation="This is the share of recorded aneurysms the computer found, also called sensitivity. The count shows how many it found out of all those recorded."
          before={baseline.lesion.sensitivity_pct} after={lesion.sensitivity_pct}
          beforeText={pct(baseline.lesion.sensitivity_pct, 1)} afterText={pct(lesion.sensitivity_pct, 1)}
          beforeNote={int(baseline.lesion.tp) + '/' + int(lesion.annotated)}
          afterNote={int(lesion.tp) + '/' + int(lesion.annotated)} />
      </div>
      <div className="ro-outcomes" aria-live="polite">
        <div className="ro-removed">
          <strong>{int(eliminated)} false alarms removed</strong>
          <p>{int(baseline.candidate.fp)} false alarms on the first pass
            {selected.fp_rejected_pct != null && <> · {pct(selected.fp_rejected_pct, 1)} removed</>}
          </p>
        </div>
        <div className="ro-misses">
          <strong>{int(lesion.fn)} of {int(lesion.annotated)} recorded aneurysms missed</strong>
          <p>{int(lesion.never_proposed)} missed on the first pass · {int(lesion.lost_to_filter)} lost during filtering</p>
        </div>
      </div>
      <p className="ro-specificity">
        <strong>Scans with no aneurysm recorded.</strong>{' '}
        {scan.control === 0
          ? 'This dataset had none, so the study could not measure how often the system correctly left those scans unflagged.'
          : int(scan.tn) + ' of ' + int(scan.control) + ' were left unflagged after the filter.'}
      </p>
    </>
  );
}

type MetricProps = {
  label: string;
  explanation: string;
  scale: number;
  scaleEnd: string;
  before: number | null;
  after: number | null;
  beforeText: string;
  afterText: string;
  beforeNote?: string;
  afterNote?: string;
};

function Metric(props: MetricProps) {
  const { label, explanation, scale, scaleEnd, before, after, beforeText, afterText, beforeNote, afterNote } = props;
  const rows = [
    { label: 'First pass', value: before, text: beforeText, note: beforeNote },
    { label: 'After filter', value: after, text: afterText, note: afterNote },
  ];

  return (
    <figure className="ro-metric">
      <figcaption>{label}</figcaption>
      <details className="ro-term">
        <summary aria-label={'Explain ' + label.toLowerCase()}><span aria-hidden="true">?</span></summary>
        <p>{explanation}</p>
      </details>
      {rows.map(row => (
        <div className="ro-metric-row" key={row.label}>
          <span>{row.label}</span>
          <div className="ro-track" aria-hidden="true">
            {row.value != null && (
              <div className="ro-fill" style={{ width: row.value / scale * 100 + '%' }} />
            )}
          </div>
          <span className="ro-value">
            <strong>{row.text}</strong>
            {row.note && <small>{row.note}</small>}
          </span>
        </div>
      ))}
      <div className="ro-axis" aria-hidden="true"><span>0</span><span>{scaleEnd}</span></div>
    </figure>
  );
}

/* ---------------------------------------------------------------- hero figures
 * Each one is driven entirely by the rows the API returned. None of them
 * holds a number of its own.
 */

function Ring({ pct: value }: { pct: number | null }) {
  if (value == null) return null;
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className="ro-ring">
      <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--ro-track)" strokeWidth="9" />
        <circle cx="52" cy="52" r={r} fill="none" stroke="var(--ro-accent)" strokeWidth="9"
                strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`}
                strokeDashoffset={0} className="ro-ring-arc"
                style={{ '--ro-arc': (c * value) / 100 } as React.CSSProperties}
                transform="rotate(-90 52 52)" />
      </svg>
      <span className="ro-ring-v">
        <b>{value.toFixed(1)}<sup>%</sup></b>
        <em>removed</em>
      </span>
    </div>
  );
}

function Lollipop({ rows, selected }: { rows: MatrixRow[]; selected: MatrixRow }) {
  const values = rows.map(row => row.fp_per_scan ?? 0);
  const max = Math.max(1, ...values);
  const step = rows.length > 1 ? 186 / (rows.length - 1) : 0;
  return (
    <svg viewBox="0 0 204 44" className="ro-lollipop" role="img"
         aria-label={`False alarms per scan across ${rows.length} recorded settings`}>
      <line x1="0" y1="39" x2="204" y2="39" stroke="var(--ro-track)" strokeWidth="1" />
      {rows.map((row, i) => {
        const x = 9 + i * step;
        const y = 39 - ((row.fp_per_scan ?? 0) / max) * 33;
        const on = rowKey(row) === rowKey(selected);
        return (
          <g key={rowKey(row) + i}>
            <line x1={x} y1="39" x2={x} y2={y} strokeLinecap="round"
                  stroke={on ? 'var(--ro-accent)' : 'var(--rg-200)'} strokeWidth={on ? 3 : 2.5} />
            <circle cx={x} cy={y} r={on ? 5 : 3.4}
                    fill={on ? 'var(--ro-accent)' : 'var(--rg-300)'}
                    stroke={on ? '#fff' : 'none'} strokeWidth={on ? 2 : 0} />
          </g>
        );
      })}
    </svg>
  );
}

function Bars({ rows, selected }: { rows: MatrixRow[]; selected: MatrixRow }) {
  const max = Math.max(1, ...rows.map(row => row.fp_per_scan ?? 0));
  return (
    <div className="ro-bars" role="img"
         aria-label={`False alarms per scan, ${rows.length} recorded settings`}>
      {rows.map((row, i) => (
        <i key={rowKey(row) + i}
           className={rowKey(row) === rowKey(selected) ? 'on' : undefined}
           style={{ height: `${Math.max(6, ((row.fp_per_scan ?? 0) / max) * 100)}%` }} />
      ))}
    </div>
  );
}
