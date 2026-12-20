/* The full results matrix.
 *
 * Every valid recorded result, every column, sortable and filterable, with
 * each metric's definition and denominator one click away and the source
 * file named on every row. The homepage shows four numbers; this page shows
 * all of them, which is the division the brief asked for.
 *
 * Two things are deliberately absent and are labelled rather than omitted
 * silently:
 *
 *   Processing time. Never instrumented. Shown as "not evaluated", not as a
 *   plausible figure.
 *
 *   ROC, PR and FROC curves. Only three locked operating points exist per
 *   classifier; a continuous curve through three points would be an
 *   interpolation presented as a measurement.
 *
 * The published precision in this project uses a lesion-level numerator with
 * a candidate-level denominator. That is reproduced here so nothing
 * contradicts the thesis, and the strict candidate-level figure is shown
 * beside it wherever the two differ — which is on the external cohort, where
 * 55 true candidates cover 53 distinct lesions.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  api, fmt, int, pct, type Dataset, type Matrix, type MatrixRow, type Maybe,
} from '../api';
import {
  Disclosure, Explain, Loading, Note, Segmented, Unavailable, useDataset,
} from '../ui/primitives';
import { Icon } from '../shell/Icon';
import { DATASETS } from '../shell/routes';

type Level = 'headline' | 'candidate' | 'lesion' | 'scan' | 'patient';
/* Only the numeric columns are sortable, so the key type is narrowed to
   them rather than to every key of the row. */
type SortKey =
  | 'sensitivity_pct' | 'precision_pct' | 'f1' | 'fp_per_scan'
  | 'fp_rejected_pct' | 'none';

const LEVELS: { value: Level; label: string }[] = [
  { value: 'headline', label: 'Summary' },
  { value: 'candidate', label: 'By flag' },
  { value: 'lesion', label: 'By aneurysm' },
  { value: 'scan', label: 'By scan' },
  { value: 'patient', label: 'By person' },
];

const LEVEL_GUIDE: Record<Level, string> = {
  headline: 'Compare what each setup found and how many false alarms it left.',
  candidate: 'Each flag is one spot marked by the first model. One aneurysm can have several flags.',
  lesion: 'Each marked aneurysm counts once, even if several flags point to it.',
  scan: 'Each scan counts once. On scans with an aneurysm, finding at least one counts as a hit.',
  patient: 'Each person counts once, including people who had more than one scan.',
};

const METRIC_GUIDE: Record<string, string> = {
  Sensitivity: 'Out of all aneurysms marked in the dataset, the percentage the system found.',
  Precision: 'How often a flag corresponds to a marked aneurysm. This study’s headline version counts distinct aneurysms, which can differ from counting all matching flags.',
  'FP per scan': 'The average number of false alarms left on each scan. A false alarm is a flag that did not match a marked aneurysm in the dataset.',
  'FP rejected': 'The percentage of the first model’s false alarms removed by the extra filter.',
  F1: 'One score that combines precision and sensitivity. It ranges from zero to one, with higher values when both measures are higher.',
  Specificity: 'Among scans with no aneurysm marked in the dataset, the share the software left with zero flags.',
  Accuracy: 'The share of decisions that agree with the study’s labels. It can look high when most flagged spots are false alarms.',
};

const settingLabel = (setting: string) =>
  ({ Reference: 'For comparison', Primary: 'Primary (planned)' })[setting] ?? setting;

const MODEL_LABELS: Record<string, string> = {
  baseline: 'Baseline · first model only',
  'prior-art': 'Size filter · reference method',
  rf: 'Two-stage · Random Forest',
  svm: 'Two-stage · Support Vector Machine',
};
const modelLabel = (row: MatrixRow) => MODEL_LABELS[row.family] ?? row.model;

function metricsAtLevel(row: MatrixRow, level: Exclude<Level, 'headline'>) {
  const cells = level === 'lesion'
    ? { tp: row.lesion.tp, fp: null, fn: row.lesion.fn, tn: null }
    : row[level];
  const rate = (part: number, total: number) => total ? (100 * part) / total : null;
  return {
    ...cells,
    sensitivity: rate(cells.tp, cells.tp + cells.fn),
    specificity: cells.tn == null || cells.fp == null ? null
      : rate(cells.tn, cells.tn + cells.fp),
    precision: cells.fp == null ? null : rate(cells.tp, cells.tp + cells.fp),
  };
}

export function Performance({ sub }: { sub?: string | null }) {
  const { dataset } = useDataset();
  const [loaded, setLoaded] = useState<{ dataset: Dataset; result: Maybe<Matrix> } | null>(null);
  const result = loaded?.dataset === dataset ? loaded.result : null;
  const m = result?.available ? result : null;
  /* The route's child is the evaluation level: `#performance/lesion`. */
  const [level, setLevel] = useState<Level>(
    () => (LEVELS.some(l => l.value === sub) ? (sub as Level) : 'headline'));
  useEffect(() => {
    if (sub && LEVELS.some(l => l.value === sub)) setLevel(sub as Level);
  }, [sub]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>(
    { k: 'none', dir: 1 });
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.matrix(dataset).then(r => {
      if (!live) return;
      setLoaded({ dataset, result: r });
    });
    return () => { live = false; };
  }, [dataset]);

  const rows = useMemo(() => {
    if (!m) return [];
    let out = m.rows;
    if (q.trim()) {
      const n = q.trim().toLowerCase();
      out = out.filter(r => r.label.toLowerCase().includes(n)
        || modelLabel(r).toLowerCase().includes(n)
        || settingLabel(r.setting).toLowerCase().includes(n)
        || r.rule.toLowerCase().includes(n));
    }
    if (sort.k !== 'none') {
      out = [...out].sort((a, b) => {
        const k = sort.k as Exclude<SortKey, 'none'>;
        const av = a[k];
        const bv = b[k];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        return (av - bv) * sort.dir;
      });
    }
    return out;
  }, [m, q, sort]);

  if (result?.available === false) return <Unavailable reason={result.reason} />;
  if (!m) return <Loading what="the results matrix" />;

  const def = (n: string) => {
    const metric = m.metrics.find(x => x.name === n)!;
    return { ...metric, plain: METRIC_GUIDE[n] ?? metric.plain };
  };
  const datasetName = DATASETS.find(item => item.key === dataset)!.name;

  const th = (k: SortKey, label: string, metric?: string) => (
    <th className="num sortable" key={label}
        aria-sort={sort.k === k
          ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <div className="matrix-sort-controls">
        <button className="matrix-sort" type="button" onClick={() => setSort(s =>
          s.k === k ? { k, dir: s.dir === 1 ? -1 : 1 } : { k, dir: -1 })}>
          {label}
          <span className="arrow" aria-hidden="true">
            {sort.k === k ? (sort.dir === 1 ? '↑' : '↓') : '↕'}</span>
        </button>
        {metric && <Explain metric={def(metric)} label="" />}
      </div>
    </th>
  );

  function csv() {
    if (!m) return;
    const head = [
      'model', 'setting', 'dataset', 'level', 'tp', 'fp', 'fn', 'tn',
      'sensitivity_pct', 'precision_pct', 'precision_candidate_pct',
      'recall_pct', 'f1', 'fp_per_scan', 'fp_rejected_pct',
      'specificity_pct', 'processing_time_s',
      'modelled_review_time_s_per_scan', 'decision_rule', 'source',
    ];
    const lines: string[] = [head.join(',')];
    const esc = (v: unknown) =>
      v == null ? '' : `"${String(v).replace(/"/g, '""')}"`;
    for (const r of m.rows) {
      const prefix = [esc(r.model), esc(r.setting), esc(r.cohort)];
      const suffix = [esc(r.rule), esc(r.source)];
      lines.push([
        ...prefix, 'headline', '', '', '', '', r.sensitivity_pct, r.precision_pct,
        r.precision_candidate_pct, r.recall_pct, r.f1, r.fp_per_scan, r.fp_rejected_pct,
        '', '', r.modelled_review_time_s_per_scan, ...suffix,
      ].join(','));
      for (const name of ['candidate', 'lesion', 'scan', 'patient'] as const) {
        const cells = metricsAtLevel(r, name);
        lines.push([
          ...prefix, name, cells.tp, cells.fp, cells.fn, cells.tn,
          cells.sensitivity, cells.precision, '', cells.sensitivity,
          '', '', '', cells.specificity, '', '', ...suffix,
        ].join(','));
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `results_matrix_${m.dataset}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <section className="section tight">
        <h2>Compare all model settings</h2>
        <p className="lede">
          <strong>{datasetName}</strong> · {m.rows.length} model settings, {m.scans} scans
          from {m.patients} people, and {m.lesions} aneurysms marked in the dataset.
          Use the information buttons to see what each measure means.
        </p>
      </section>

      <section className="section">
        <div className="matrix-tools">
          <Segmented<Level> label="Count results by" size="sm" value={level}
                            onChange={setLevel} options={LEVELS} />
          <label className="search">
            <Icon name="search" size={15} />
            <input type="search" value={q} placeholder="Search model settings…"
                   aria-label="Search model settings"
                   onChange={e => setQ(e.target.value)} />
          </label>
          <button className="btn ghost sm" type="button" onClick={csv}>
            <Icon name="download" size={14} /> Export CSV
          </button>
        </div>

        <p className="chart-cap" style={{ marginTop: 0, marginBottom: 14 }}>
          {LEVEL_GUIDE[level]}
        </p>
        {level !== 'headline' && (
          <Disclosure summary="What do the count headings mean?">
            <p className="prose">A hit agrees with a marked aneurysm. A false alarm is a flag without a match. A miss is a marked aneurysm or positive case that the software failed to find. A correct clear is a negative case with no flag left. The table shows where a measure cannot be calculated.</p>
          </Disclosure>
        )}

        <div className="tbl-wrap" tabIndex={0}>
          <table className="tbl matrix">
            <thead>
              <tr>
                <th>Model and setting</th>
                {level === 'headline' ? (
                  <>
                    {th('sensitivity_pct', 'Aneurysms found', 'Sensitivity')}
                    {th('precision_pct', 'Precision', 'Precision')}
                    {th('f1', 'F1 score', 'F1')}
                    {th('fp_per_scan', 'False alarms / scan', 'FP per scan')}
                    {th('fp_rejected_pct', 'False alarms removed', 'FP rejected')}
                    <th className="num">Flags left</th>
                  </>
                ) : (
                  <>
                    <th className="num">Hits</th>
                    <th className="num">False alarms</th>
                    <th className="num">Misses</th>
                    <th className="num">Correct clears</th>
                    <th className="num">Hit rate</th>
                    <th className="num">Clear rate</th>
                  </>
                )}
                <th scope="col"><span className="vh">Evidence</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const cells = level === 'headline' ? null : metricsAtLevel(r, level);
                const isOpen = open === r.label;
                return (
                  <Fragment key={r.label}>
                    <tr className={r.family}>
                      <td>
                        <span className="cfg-model" title={r.model}>{modelLabel(r)}</span>
                        <span className="cfg-set">{settingLabel(r.setting)}</span>
                      </td>
                      {level === 'headline' ? (
                        <>
                          <td className="num">{pct(r.sensitivity_pct, 2)}</td>
                          <td className="num">
                            {pct(r.precision_pct, 2)}
                            {!r.precision_definitions_agree ? (
                              <sup title={
                                'The published definition uses a lesion-level ' +
                                'numerator. The strict candidate-level figure ' +
                                `is ${pct(r.precision_candidate_pct, 2)}.`}>†</sup>
                            ) : null}
                          </td>
                          <td className="num">{fmt(r.f1, 4)}</td>
                          <td className="num">{fmt(r.fp_per_scan)}</td>
                          <td className="num">{r.fp_rejected_pct == null
                            ? <span className="na">n/a</span>
                            : pct(r.fp_rejected_pct, 2)}</td>
                          <td className="num">{int(r.candidates_retained)}</td>
                        </>
                      ) : (
                        <>
                          <td className="num">{int(cells!.tp)}</td>
                          <td className="num">{cells!.fp == null
                            ? <span className="na">n/a</span>
                            : int(cells!.fp)}</td>
                          <td className="num">{int(cells!.fn)}</td>
                          <td className="num">{cells!.tn == null
                            ? <span className="na" title={
                                'A true negative is undefined at this level.'
                              }>undefined</span>
                            : int(cells!.tn)}</td>
                          <td className="num">{pct(cells!.sensitivity, 2)}</td>
                          <td className="num">{cells!.specificity == null
                            ? <span className="na">undefined</span>
                            : pct(cells!.specificity, 2)}</td>
                        </>
                      )}
                      <td>
                        <button className="icon-btn" type="button"
                                aria-expanded={isOpen}
                                aria-label={`Evidence for ${r.label}`}
                                onClick={() => setOpen(isOpen ? null : r.label)}>
                          <Icon name="info" size={15} />
                        </button>
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr key={r.label + '-ev'} className="evidence">
                        <td colSpan={8}>
                          <dl>
                            <dt>Decision rule</dt><dd>{r.rule}</dd>
                            <dt>Source</dt><dd><code>{r.source}</code></dd>
                            <dt>Dataset</dt>
                            <dd>{datasetName} · {m.scans} scans ·{' '}
                              {m.lesions} marked aneurysms</dd>
                            <dt>Aneurysms</dt>
                            <dd>
                              {r.lesion.tp} found of {r.lesion.annotated};{' '}
                              {r.lesion.lost_to_filter} discarded by the
                              filter; {r.lesion.never_proposed} never proposed
                              by the detector
                            </dd>
                            <dt>Precision</dt>
                            <dd>
                              published {pct(r.precision_pct, 2)}
                              {r.precision_definitions_agree
                                ? ' (both definitions agree)'
                                : `, strict candidate-level ${pct(r.precision_candidate_pct)}`}
                            </dd>
                            <dt>Processing time</dt>
                            <dd><span className="na">
                              not evaluated — never instrumented</span></dd>
                            <dt>Modelled review time</dt>
                            <dd>
                              {fmt(r.modelled_review_time_s_per_scan, 1)} s per
                              scan at {m.seconds_per_candidate} s per candidate{' '}
                              <span className="pill mute">assumption</span>
                            </dd>
                          </dl>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {m.rows.some(r => !r.precision_definitions_agree) ? (
          <p className="chart-cap">
            † The project’s published precision counts distinct{' '}
            <em>lesions</em> in its numerator and false <em>candidates</em> in
            its denominator. It is reproduced here so nothing contradicts the
            thesis; the strict candidate-level figure is in the evidence panel
            on each row. The two agree on the internal dataset, where every
            detected lesion has exactly one matching candidate, and differ
            externally, where 55 true candidates cover 53 distinct lesions.
          </p>
        ) : null}
      </section>

      <section className="section">
        <Disclosure summary="Why we compare these measures">
          <Note kind="info">
            <strong>Accuracy alone can be misleading.</strong>{' '}
            Rejecting every flag would score {pct(100 * m.fp_proposed / m.candidates)}
            {' '}accuracy here while missing every aneurysm. This table shows how many aneurysms each setting found and how many false alarms were left.
          </Note>
          <p className="prose">Each filter was evaluated at three saved settings. See the <a href="#training">model development page</a> for the first model’s separate experiment with more settings.</p>
        </Disclosure>
      </section>

      <section className="section">
        <Disclosure summary="Metric definitions, formulas and denominators"
                    count={`${m.metrics.length} metrics`}>
          <div className="metric-defs">
            {m.metrics.map(d => (
              <article key={d.name}>
                <h4>{d.name} <span className="pill mute">{d.level} level</span></h4>
                <p className="plain">{METRIC_GUIDE[d.name] ?? d.plain}</p>
                <dl>
                  <dt>Formula</dt><dd className="mono">{d.formula}</dd>
                  <dt>Numerator</dt><dd>{d.numerator}</dd>
                  <dt>Denominator</dt><dd>{d.denominator}</dd>
                  <dt>In this project</dt><dd>{d.note}</dd>
                </dl>
              </article>
            ))}
          </div>
        </Disclosure>

        <Disclosure summary="How these numbers were produced">
          <ul className="prose">
            {m.notes.map(n => <li key={n}>{n}</li>)}
          </ul>
        </Disclosure>
      </section>
    </>
  );
}
