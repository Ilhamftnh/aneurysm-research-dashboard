import { useEffect, useState } from 'react';
import { api, fmt, int, pct, type Matrix, type MatrixRow, type Maybe } from '../api';
import { DATASETS } from '../shell/routes';
import { Icon } from '../shell/Icon';
import { Loading, Unavailable } from '../ui/primitives';
import '../styles/research-overview.css';

type Goal = 'quiet' | 'detect';
type Results = {
  scans: number;
  baseline: MatrixRow;
  filters: MatrixRow[];
};

const GOALS: { key: Goal; label: string }[] = [
  { key: 'quiet', label: 'Fewer false alarms' },
  { key: 'detect', label: 'More aneurysms found' },
];

const rowKey = (row: MatrixRow) => [row.family, row.setting].join(':');

function filterName(row: MatrixRow) {
  if (row.family === 'prior-art') return 'Size filter · reference method';
  const model = row.family === 'rf' ? 'Random Forest' : 'SVM';
  const strength = row.setting === 'Aggressive' ? 'strict'
    : row.setting === 'Primary' ? 'balanced' : 'conservative';
  return model + ' · ' + strength;
}

function bestFor(rows: MatrixRow[], goal: Goal) {
  return [...rows].sort((a, b) => {
    const alarms = (a.fp_per_scan ?? Infinity) - (b.fp_per_scan ?? Infinity);
    const found = b.lesion.tp - a.lesion.tp;
    return goal === 'quiet' ? alarms || found : found || alarms;
  })[0];
}

function readResults(response: Maybe<Matrix>): Maybe<Results> {
  if (!response.available) return response;
  const baseline = response.rows.find(row => row.family === 'baseline');
  const filters = response.rows.filter(row =>
    (row.family === 'rf' || row.family === 'svm' || row.family === 'prior-art')
      && row.fp_per_scan != null);
  return baseline && filters.length
    ? { available: true, scans: response.scans, baseline, filters }
    : { available: false, reason: 'The detector or the research filter results are unavailable.' };
}

export function Overview() {
  const [results, setResults] = useState<Array<Maybe<Results> | null>>(
    () => DATASETS.map(() => null));
  const [goal, setGoal] = useState<Goal>('quiet');
  const [choice, setChoice] = useState('best');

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
  const winners = available.map(result => bestFor(result.filters, goal));
  const commonWinner = winners.length === DATASETS.length
    && winners.every(winner => rowKey(winner) === rowKey(winners[0])) ? winners[0] : null;
  const fpMax = Math.max(40, ...available.flatMap(result => [result.baseline, ...result.filters]
    .map(row => Math.ceil((row.fp_per_scan ?? 0) / 10) * 10)));

  return (
    <div className="research-overview">
      <section className="ro-intro" aria-labelledby="ro-title">
        <div>
          <h1 id="ro-title">How well did the computer find brain aneurysms?</h1>
          <p>
            A computer first marks suspicious areas on a brain blood-vessel scan.
            A second step filters those marks. Explore how many false alarms it
            removes and how many aneurysms it still finds.
          </p>
          <div className="ro-actions">
            <a className="btn primary" href="#studio">
              Compare a scan <Icon name="chevron" size={15} />
            </a>
            <a className="btn ghost" href="#performance">See the full results</a>
          </div>
        </div>
        <aside className="ro-explainer">
          <h2>What is a brain aneurysm?</h2>
          <p>A bulge in a weakened area of an artery wall in the brain.</p>
          <a href="#scan-guide">Learn how to read the scan <Icon name="chevron" size={14} /></a>
        </aside>
      </section>

      <section className="ro-results" aria-labelledby="ro-results-title">
        <header className="ro-section-header">
          <h2 id="ro-results-title">Compare results by dataset</h2>
          <p>Each dataset is a group of saved scans. Both charts compare the first pass with the selected filter.</p>
        </header>

        <div className="ro-controls">
          <fieldset>
            <legend>What matters most?</legend>
            <div className="ro-goals">
              {GOALS.map(item => (
                <label className={goal === item.key ? 'ro-active' : ''} key={item.key}>
                  <input type="radio" name="result-goal" value={item.key}
                    checked={goal === item.key} onChange={() => {
                      setGoal(item.key);
                      setChoice('best');
                    }} />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="ro-filter">
            <span>Filter to compare</span>
            <select value={choice} onChange={event => setChoice(event.target.value)}>
              <option value="best">Best for the selected goal</option>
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
            <strong>{goal === 'quiet' ? 'Best for fewer false alarms' : 'Best for finding more aneurysms'}</strong>
            {commonWinner && <> · {filterName(commonWinner)}</>}
          </p>
          <p>
            {goal === 'quiet'
              ? 'We rank the tested filters by fewest false alarms. A tie goes to the filter that finds more aneurysms.'
              : 'We rank the tested filters by how many recorded aneurysms they keep from the first pass. A tie goes to the filter with fewer false alarms.'}
          </p>
        </div>

        <div className="ro-datasets">
          {DATASETS.map(({ key, name }, index) => {
            const data = results[index];
            const winner = data?.available ? bestFor(data.filters, goal) : null;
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
                    {winner && rowKey(selected) === rowKey(winner) && <span>Best for this goal</span>}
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

      <section className="ro-explain-results" aria-labelledby="ro-glossary-title">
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

      <section className="ro-context" aria-labelledby="ro-context-title">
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
