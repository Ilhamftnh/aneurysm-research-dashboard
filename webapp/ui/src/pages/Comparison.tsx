/* Model comparison.
 *
 * The charts are controls as much as pictures: selecting a configuration in
 * either one drives the ledger, the reduction bar and the confusion matrix
 * below. That is the progressive-disclosure structure the brief asked for —
 * level one is a chart and a sentence, level two is everything behind it.
 *
 * The trade-off ledger gives gain and cost equal width, equal padding and
 * equal type scale, and that symmetry is enforced in CSS rather than left to
 * editorial discipline. The sensitivity cost cannot be made visually smaller
 * than the false-positive gain by a later edit.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  api, fmt, int, pct,
  type Matrix, type MetricDef,
} from '../api';
import {
  Disclosure, Explain, Loading, Note, Slider, Unavailable, useDataset,
} from '../ui/primitives';
import { RevealSection } from '../ui/Reveal';
import { FpBarChart } from '../charts/BarChart';
import { SensitivityScatter } from '../charts/Scatter';
import { ReductionChart } from '../charts/Reduction';
import { ConfusionMatrix } from '../charts/Confusion';
import { MissBreakdown } from '../charts/MissBreakdown';

export function Comparison() {
  const { dataset } = useDataset();
  const [m, setM] = useState<Matrix | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [secs, setSecs] = useState(6);

  useEffect(() => {
    let live = true;
    setM(null); setErr(null); setSel(null);
    api.matrix(dataset).then(r => {
      if (!live) return;
      if (!r.available) { setErr(r.reason); return; }
      setM(r);
      /* Default to the configuration the thesis leads with. */
      setSel(r.rows.find(x => x.model === 'Hybrid-RF'
        && x.setting === 'Aggressive')?.label ?? r.rows[0]?.label ?? null);
    });
    return () => { live = false; };
  }, [dataset]);

  const row = useMemo(
    () => m?.rows.find(r => r.label === sel) ?? null, [m, sel]);
  const base = useMemo(
    () => m?.rows.find(r => r.family === 'baseline') ?? null, [m]);

  const def = (name: string): MetricDef | undefined =>
    m?.metrics.find(x => x.name === name);

  if (err) return <Unavailable reason={err} />;
  if (!m || !row || !base) return <Loading what="the comparison" />;

  const savedPerScan = row.fp_rejected_pct == null ? 0
    : ((base.candidate.fp - row.candidate.fp) * secs) / m.scans;

  return (
    <>
      <RevealSection className="section">
        <header>
          <h2>False alarms per scan, across every recorded configuration</h2>
          <p className="prose">
            Select any bar to drive everything below it. Dataset:{' '}
            <strong>{m.cohort}</strong> — {m.scans} scans, {m.lesions}{' '}
            annotated aneurysms, {int(m.candidates)} candidate regions.
          </p>
        </header>
        <FpBarChart rows={m.rows} selected={sel} onSelect={setSel} />
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>The trade-off, both sides</h2>
          <p className="prose">
            Showing <strong>{row.label}</strong> against the unfiltered
            detector. Both columns are the same size, because both halves of
            this exchange are the result.
          </p>
        </header>

        <div className="ledger reveal is-in" key={dataset}>
          <article className="gain-side">
            <p className="eyebrow">False alarms eliminated</p>
            <p className="big num">
              {int(base.candidate.fp - row.candidate.fp)}</p>
            <p className="unit">
              of {int(base.candidate.fp)} false-positive regions removed —{' '}
              {row.fp_rejected_pct == null
                ? 'no filter applied' : pct(row.fp_rejected_pct)} — across{' '}
              {m.scans} scans.
            </p>
            <ul>
              <li>
                <Explain metric={def('FP per scan')!} /> :{' '}
                <code>{fmt(base.fp_per_scan)}</code> →{' '}
                <code>{fmt(row.fp_per_scan)}</code>
              </li>
              <li>
                <Explain metric={def('Precision')!} /> :{' '}
                <code>{pct(base.precision_pct)}</code> →{' '}
                <code>{pct(row.precision_pct)}</code> of flags are real
              </li>
              <li>
                <Explain metric={def('FP rejected')!} /> :{' '}
                <code>{row.fp_rejected_pct == null ? 'n/a'
                  : pct(row.fp_rejected_pct)}</code>
              </li>
            </ul>
          </article>

          <article className="cost-side">
            <p className="eyebrow">Real aneurysms lost</p>
            <p className="big num">{row.lesion.lost_to_filter}</p>
            <p className="unit">
              aneurysms the detector had found and the filter then discarded.
              {row.lesion.never_proposed > 0 ? (
                <> A further {row.lesion.never_proposed} lesion
                  {row.lesion.never_proposed > 1 ? 's were' : ' was'} never
                  proposed by the detector at all, so no filter could have
                  kept {row.lesion.never_proposed > 1 ? 'them' : 'it'}.</>
              ) : null}
            </p>
            <ul>
              <li>
                <Explain metric={def('Sensitivity')!} /> :{' '}
                <code>{pct(base.sensitivity_pct)}</code> →{' '}
                <code>{pct(row.sensitivity_pct)}</code>{' '}
                ({row.lesion.tp} of {row.lesion.annotated})
              </li>
              <li>
                Detected before filtering:{' '}
                <code>{base.lesion.tp}</code> of{' '}
                <code>{row.lesion.annotated}</code>
              </li>
              <li>
                Each lost lesion is a patient whose aneurysm this system would
                not have surfaced.
              </li>
            </ul>
          </article>
        </div>

        <Note kind="warn">
          <strong>How to read the exchange.</strong> A lower false-positive
          count is not by itself a better system. At this operating point the
          filter removes{' '}
          {row.fp_rejected_pct == null ? 'nothing' : pct(row.fp_rejected_pct)}{' '}
          of false alarms and gives up {row.lesion.lost_to_filter} of{' '}
          {base.lesion.tp} detections.{' '}
          {row.setting === 'Primary' ? (
            <>Internally that loss is not statistically significant — McNemar{' '}
              <i>p</i> = {row.family === 'rf' ? '0.50 on 2' : '0.25 on 3'}{' '}
              discordant lesions — but with {row.lesion.annotated} lesions the
              test has little power, so “not significant” is not “no loss”.</>
          ) : (
            <>Significance was tested at the <b>primary</b> operating point
              only (McNemar, baseline against each hybrid); no test was run
              for this threshold, so none is quoted here.</>
          )}{' '}
          On the external dataset the equivalent loss <b>is</b> significant.
        </Note>
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Where the misses happen</h2>
          <p className="prose">
            An aneurysm can be lost in two different ways, and they have
            different causes and different fixes. Counting them together
            hides which stage is actually responsible.
          </p>
        </header>
        <MissBreakdown c={{
          annotated: row.lesion.annotated,
          found: row.lesion.tp,
          lostAtFilter: row.lesion.lost_to_filter,
          neverProposed: row.lesion.never_proposed,
        }} />
        {row.lesion.never_proposed > row.lesion.lost_to_filter ? (
          <Note kind="warn">
            <strong>On this dataset the detector’s own misses outnumber the
            filter’s.</strong> {row.lesion.never_proposed} of{' '}
            {row.lesion.annotated} aneurysms were never flagged at the first
            stage at all, against {row.lesion.lost_to_filter} removed by the
            filter. Improving the filter cannot recover the first group —
            that needs a better detector.
          </Note>
        ) : null}
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Sensitivity against false positives</h2>
          <p className="prose">
            Every recorded operating point, on the two axes that matter.
          </p>
        </header>
        <SensitivityScatter rows={m.rows} selected={sel} onSelect={setSel} />
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>What happened to the candidate pool</h2>
          <p className="prose">
            {row.label}, {int(m.candidates)} candidate regions. The
            distinction that matters is between false candidates rejected —
            the gain — and true candidates rejected, which is the cost.
          </p>
        </header>
        <ReductionChart row={row} total={m.candidates} />
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Confusion matrices</h2>
          <p className="prose">
            Three levels, kept apart because their denominators count
            different things. True negatives are shown only where they are
            defined.
          </p>
        </header>

        <div className="cm-row">
          <div>
            <h3>Candidate level</h3>
            <ConfusionMatrix cells={row.candidate} unit="candidate"
              note={m.levels.candidate} specificity={
                row.candidate.tn != null && row.candidate.tn + row.candidate.fp
                  ? (100 * row.candidate.tn) /
                    (row.candidate.tn + row.candidate.fp) : null} />
          </div>
          <div>
            <h3>Scan level</h3>
            <ConfusionMatrix cells={row.scan} unit="scan"
              note={m.levels.scan} specificity={row.scan.specificity_pct} />
          </div>
          <div>
            <h3>Lesion level — detection</h3>
            <ConfusionMatrix
              cells={{ tp: row.lesion.tp, fp: row.candidate.fp,
                       fn: row.lesion.fn, tn: null, tn_defined: false }}
              unit="lesion" note={m.levels.lesion} />
          </div>
        </div>

        <Disclosure summary="Patient-level outcome, and why it is not the scan level renamed">
          <p className="prose">
            Two internal test patients were imaged twice, so grouping by
            person is not a relabelling of grouping by visit.
          </p>
          <div style={{ maxWidth: 520, marginTop: 16 }}>
            <ConfusionMatrix cells={row.patient} unit="patient"
              note={m.levels.patient}
              specificity={row.patient.specificity_pct} />
          </div>
        </Disclosure>
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Modelled review time</h2>
          <p className="prose">
            Candidates removed × an assumed review duration. No reader study
            was performed and no radiologist was timed, so this is arithmetic
            on an assumption — which is why the assumption is a control.
          </p>
        </header>
        <div className="time-model">
          <Slider label="Assumed review seconds per candidate" value={secs}
                  min={1} max={30} step={0.5} suffix="s"
                  onChange={setSecs} />
          <p className="big num">{fmt(savedPerScan, 1)}
            <small> seconds per scan</small></p>
          <p className="pill mute">modelled, not measured</p>
        </div>
        <p className="chart-cap">
          The saving is linear in a number nobody measured. Six seconds is the
          project’s stated figure; at two seconds the saving is a third of it.
          Nothing about the model changes.
        </p>
      </RevealSection>
    </>
  );
}
