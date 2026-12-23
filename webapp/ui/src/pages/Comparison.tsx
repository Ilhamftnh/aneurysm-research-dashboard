/* Model comparison.
 *
 * Reading order is answer first, evidence second. The findings block at the
 * top says what happened in three plain sentences; every chart below it is
 * the working behind one of those sentences. A reader who stops after the
 * first screen should still leave with the right impression, including the
 * parts that are not flattering.
 *
 * The charts are controls as much as pictures: selecting a configuration in
 * either one drives the findings, the ledger, the reduction bar and the
 * confusion matrices below.
 *
 * The trade-off ledger gives gain and cost equal width, equal padding and
 * equal type scale, and that symmetry is enforced in CSS rather than left to
 * editorial discipline. The sensitivity cost cannot be made visually smaller
 * than the false-positive gain by a later edit.
 *
 * Wording rule for this page: two stages, called "the detector" and "the
 * filter" throughout. Not "first model" here and "the AI" there.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  api, fmt, int, pct,
  type Dataset, type Matrix, type MetricDef,
} from '../api';
import {
  Disclosure, Explain, Loading, Note, Slider, Unavailable, useDataset,
} from '../ui/primitives';
import { systemPlain } from '../naming';
import { RevealSection } from '../ui/Reveal';
import { FpBarChart } from '../charts/BarChart';
import { SensitivityScatter } from '../charts/Scatter';
import { ReductionChart } from '../charts/Reduction';
import { ConfusionMatrix } from '../charts/Confusion';
import { MissBreakdown } from '../charts/MissBreakdown';
import { DatasetCompare, type CohortPair } from '../charts/DatasetCompare';

/* "10.44% of flags are real" is a number. "about 1 in 10" is a picture. */
const oneIn = (p: number | null | undefined) =>
  p == null || p <= 0 ? null : Math.round(100 / p);

/* The one published reading-time measurement this project cites.
 *
 * Di Noto, T., Goranci, G., Cavedon, C., & Sardanelli, F. (2025).
 * Evaluating workflow contribution and clinical utility of AI in the
 * detection of brain aneurysms: a multi-reader study. NeuroImage: Clinical,
 * 47, 103835. A 15-second reading penalty per scan, on a detector raising
 * 1.62 false alarms per scan. Both numbers are kept here, together, because
 * the penalty is meaningless without the rate it was measured at: dividing
 * one by the other is the only way to compare that study with this one. */
const DI_NOTO_PENALTY_S = 15;
const DI_NOTO_FP_PER_SCAN = 1.62;

export function Comparison() {
  const { dataset } = useDataset();
  const [m, setM] = useState<Matrix | null>(null);
  const [other, setOther] = useState<Matrix | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [secs, setSecs] = useState(6);

  const counterpart: Dataset = dataset === 'internal' ? 'external' : 'internal';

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

  /* The other hospital's set, read only so this page can say out loud that
     these numbers do not carry over. Failure is silent: the caveat simply
     does not appear rather than breaking the page. */
  useEffect(() => {
    let live = true;
    setOther(null);
    api.matrix(counterpart).then(r => {
      if (live && r.available) setOther(r);
    });
    return () => { live = false; };
  }, [counterpart]);

  const row = useMemo(
    () => m?.rows.find(r => r.label === sel) ?? null, [m, sel]);
  const base = useMemo(
    () => m?.rows.find(r => r.family === 'baseline') ?? null, [m]);

  const def = (name: string): MetricDef | undefined =>
    m?.metrics.find(x => x.name === name);

  if (err) return <Unavailable reason={err} />;
  if (!m || !row || !base) return <Loading what="the comparison" />;

  const sc = row.scan;
  const lost = row.lesion.lost_to_filter;
  const role = dataset === 'internal'
    ? 'Internal test set' : 'External validation set';
  /* How many filter operating points were locked before testing: counted
     from the rows, not written down, so it cannot drift from the data. */
  const lockedCount = m.rows.filter(
    r => r.family === 'svm' || r.family === 'rf').length;

  /* Both cohorts side by side, always internal first. Every figure is read
     from the API rows; nothing about either cohort is written in here. */
  const internalM = dataset === 'internal' ? m : other;
  const externalM = dataset === 'internal' ? other : m;
  const pairFor = (mx: Matrix | null, role: string): CohortPair | null => {
    if (!mx) return null;
    const b = mx.rows.find(r => r.family === 'baseline');
    const f = mx.rows.find(r => r.model === row.model
      && r.setting === row.setting);
    return b && f ? { cohort: mx.cohort, role, baseline: b, filtered: f } : null;
  };
  const pairs = [
    pairFor(internalM, 'Internal test set'),
    pairFor(externalM, 'External validation set'),
  ].filter((p): p is CohortPair => p !== null);
  const removesNothing = row.fp_rejected_pct == null
    || row.fp_rejected_pct < 0.05;
  const secsBefore = (base.candidate.fp / m.scans) * secs;
  const secsAfter = (row.candidate.fp / m.scans) * secs;
  const savedPerScan = row.fp_rejected_pct == null ? 0 : secsBefore - secsAfter;

  /* A filter that keeps everything draws a bar the same length as the
     baseline. That looks like a bug unless the page says otherwise. */
  const noEffect = m.rows.filter(r => r.family !== 'baseline'
    && r.fp_rejected_pct != null && r.fp_rejected_pct < 0.05);

  return (
    <div className="mc-page">
      {/* ------------------------------------------- heading and summary */}
      <RevealSection className="section tight">
        <header className="mc-head">
          <h2>Model comparison</h2>
          <p className="prose">
            One detector finds suspicious regions; one filter then removes
            the regions it judges not to be aneurysms. A flagged region that
            is not an aneurysm is a <strong>false alarm</strong> here, and a
            false positive in the thesis tables. A flagged region is not a
            confirmed aneurysm. These are recorded research results, not a
            clinically validated system. The cards below describe the
            configuration in view; select a bar in the first chart to change
            it.
          </p>
        </header>

        <ul className="mc-kpis">
          <li className="card">
            <p className="mc-k">Dataset</p>
            <p className="mc-v">{m.cohort}</p>
            <p className="mc-s">
              {role} · {m.scans} scans · {m.lesions} annotated aneurysms ·{' '}
              {int(m.candidates)} candidate regions
            </p>
          </li>

          <li className="card">
            <p className="mc-k">Model and setting</p>
            <p className="mc-v">{row.model}</p>
            <p className="mc-plain">{systemPlain(row)}</p>
            <p className="mc-s">
              {row.setting}
              {row.family === 'svm' || row.family === 'rf'
                ? ` — one of ${lockedCount} filter thresholds locked before `
                  + 'testing'
                : row.family === 'baseline'
                  ? ' — the detector with no filter applied'
                  : ' — a published heuristic, reimplemented for comparison'}
            </p>
          </li>

          <li className="card">
            <p className="mc-k">False alarms per scan</p>
            <p className="mc-v">
              <span className="was">{fmt(base.fp_per_scan)}</span>
              {' → '}{fmt(row.fp_per_scan)}
            </p>
            <p className={'mc-s' + (removesNothing ? '' : ' gain')}>
              {removesNothing ? 'No false alarms removed at this setting'
                : `↓ ${int(base.candidate.fp - row.candidate.fp)} removed `
                  + `(${pct(row.fp_rejected_pct)} of ${int(base.candidate.fp)})`}
            </p>
          </li>

          <li className="card">
            <p className="mc-k">Aneurysms found</p>
            <p className="mc-v">
              {row.lesion.tp} of {row.lesion.annotated}
              <span className="was"> ({pct(row.sensitivity_pct)})</span>
            </p>
            <p className={'mc-s' + (lost > 0 ? ' cost' : '')}>
              {lost > 0
                ? `↓ ${lost} lost to the filter, from ${base.lesion.tp} found `
                  + 'by the detector'
                : `No aneurysms lost to the filter, from ${base.lesion.tp} `
                  + 'found by the detector'}
            </p>
          </li>
        </ul>

        {sc.control > 0 && sc.tn === 0 ? (
          <Note kind="warn">
            <strong>No healthy scan is cleared.</strong> All {int(sc.control)}{' '}
            scans with no aneurysm still had at least one region flagged
            (scan-level specificity {pct(sc.specificity_pct, 1)}). The filter
            shortens the list a radiologist reads; it does not report a scan
            as clear.
          </Note>
        ) : null}
      </RevealSection>

      {/* ------------------------------------------------- main charts */}
      <RevealSection className="section">
        <h2 className="vh">Main comparisons</h2>
        <div className="mc-grid">
          <article className="card mc-chart">
            <header className="mc-chart-h">
              <h3>False alarms per scan</h3>
              <p>
                Every recorded version of the system, on the same scans.
                Shorter bars mean fewer false alarms, which is better. Select
                a bar to describe that version on the rest of the page.
              </p>
            </header>
            <FpBarChart rows={m.rows} selected={sel} onSelect={setSel} />
            {noEffect.length > 0 ? (
              <p className="chart-cap">
                <strong>{noEffect.map(r => r.label).join(' and ')} removes
                nothing.</strong> At that setting the filter kept every region
                the detector proposed, so the bar matches the baseline.
              </p>
            ) : null}
          </article>

          <article className="card mc-chart">
            <header className="mc-chart-h">
              <h3>Sensitivity against false alarms</h3>
              <p>
                The same versions on both measures at once. Higher means more
                aneurysms found; further left means fewer false alarms. Top
                left is preferred. The selected version is ringed.
              </p>
            </header>
            <SensitivityScatter rows={m.rows} selected={sel}
                                onSelect={setSel} />
          </article>

          <article className="card mc-chart mc-wide">
            <header className="mc-chart-h">
              <h3>Lausanne against Royal Brisbane</h3>
              <p>
                The same detector, filter and frozen threshold on both
                cohorts, with nothing retrained between them. The panels use
                separate scales: one counts false alarms per scan, the other
                is a percentage of annotated aneurysms.
              </p>
            </header>
            {pairs.length === 2 ? (
              <>
                <DatasetCompare pairs={pairs} setting={row.setting} />
                <p className="chart-cap">
                  <strong>The false-alarm reduction transfers; the detection
                  does not.</strong> A similar share of false alarms is
                  removed on both cohorts, but sensitivity is far lower
                  externally — and it was already lower before filtering,
                  because the detector finds less on unfamiliar scans. A
                  threshold fixed on one hospital's scores does not behave the
                  same way on another's.
                </p>
              </>
            ) : (
              <Note>
                The other cohort could not be loaded, so only {m.cohort} is
                shown.
              </Note>
            )}
          </article>
        </div>
      </RevealSection>

      {/* -------------------------------------------- detailed results */}
      <RevealSection className="section">
        <header>
          <h2>What it gained, and what it cost</h2>
          <p className="prose">
            <strong>{row.label}</strong> against the detector on its own. The
            two columns are the same size on purpose. The gain is counted in
            false alarms and the cost in aneurysms; they are not the same
            kind of thing.
          </p>
        </header>

        <div className="ledger reveal is-in" key={dataset}>
          <article className="gain-side">
            <p className="eyebrow">False alarms removed</p>
            <p className="big num">
              {int(base.candidate.fp - row.candidate.fp)}</p>
            <p className="unit">
              of the {int(base.candidate.fp)} false alarms the detector
              raised across {m.scans} scans —{' '}
              {row.fp_rejected_pct == null
                ? 'no filter applied' : pct(row.fp_rejected_pct)} of them.
            </p>
            <ul>
              <li>
                <Explain metric={def('FP per scan')!} /> :{' '}
                <code>{fmt(base.fp_per_scan)}</code> →{' '}
                <code>{fmt(row.fp_per_scan)}</code> per scan
              </li>
              <li>
                <Explain metric={def('Precision')!} /> :{' '}
                {oneIn(row.precision_pct) && oneIn(base.precision_pct) ? (
                  <>about <strong>1 in {oneIn(row.precision_pct)}</strong>{' '}
                    flagged regions is a real aneurysm, from 1 in{' '}
                    {oneIn(base.precision_pct)}</>
                ) : (
                  <><code>{pct(base.precision_pct)}</code> →{' '}
                    <code>{pct(row.precision_pct)}</code></>
                )}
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
            <p className="big num">{lost}</p>
            <p className="unit">
              aneurysms the detector had found, which the filter then
              discarded.
              {row.lesion.never_proposed > 0 ? (
                <> A further {row.lesion.never_proposed} was never flagged by
                  the detector at all, so no filter could have kept{' '}
                  {row.lesion.never_proposed > 1 ? 'them' : 'it'}.</>
              ) : null}
            </p>
            <ul>
              <li>
                <Explain metric={def('Sensitivity')!} /> :{' '}
                <code>{pct(base.sensitivity_pct)}</code> →{' '}
                <code>{pct(row.sensitivity_pct)}</code>{' '}
                ({row.lesion.tp} of {row.lesion.annotated} found)
              </li>
              <li>
                Found before filtering:{' '}
                <code>{base.lesion.tp}</code> of{' '}
                <code>{row.lesion.annotated}</code>
              </li>
              <li>
                {sc.fn === 0 ? (
                  <>No scan lost its flag: all {int(sc.positive)} scans
                    containing an aneurysm still had a region flagged. With{' '}
                    {int(row.candidate.fp)} false alarms remaining, a scan can
                    stay flagged for the wrong reason.</>
                ) : (
                  <>{int(sc.fn)} of the {int(sc.positive)} scans containing an
                    aneurysm ended with no region flagged.</>
                )}
              </li>
            </ul>
          </article>
        </div>

        <Note kind="warn">
          <strong>Fewer false alarms is not by itself better.</strong> The
          cheapest way to cut false alarms is to flag less of everything,
          which loses real aneurysms as well, so the two columns must be read
          together. At this setting the filter removes{' '}
          {row.fp_rejected_pct == null ? 'nothing' : pct(row.fp_rejected_pct)}{' '}
          of false alarms and gives up {lost} of the {base.lesion.tp}{' '}
          aneurysms the detector found.{' '}
          {row.setting === 'Primary' ? (
            <>A significance test was run at this setting and was not
              significant (McNemar, <i>p</i> ={' '}
              {row.family === 'rf' ? '0.50 on 2' : '0.25 on 3'} discordant
              aneurysms). With {row.lesion.annotated} aneurysms the test has
              little power, so "not significant" is not "no loss".</>
          ) : (
            <>The significance test was run at the <b>Primary</b> setting
              only, so no result is quoted for this one.</>
          )}{' '}
          On the external cohort the equivalent loss is significant.
        </Note>
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Why each missed aneurysm was missed</h2>
          <p className="prose">
            An aneurysm can be missed in two ways, and the remedy differs.
            Counting them together hides which stage is responsible.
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
            <strong>On this cohort the detector misses more than the filter
            does.</strong> {row.lesion.never_proposed} of{' '}
            {row.lesion.annotated} aneurysms were never flagged at the first
            stage, against {row.lesion.lost_to_filter} discarded by the
            filter. Improving the filter cannot recover the first group; that
            requires a better detector.
          </Note>
        ) : null}
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>What happened to all {int(m.candidates)} flagged regions</h2>
          <p className="prose">
            Every region the detector flagged, grouped by what the filter did
            with it and whether that was correct. The two middle bands are
            the errors: false alarms kept, and real aneurysm candidates
            discarded.
          </p>
        </header>
        {/* Folded by default. Nothing here is new — every figure in this
            band is one already stated above, counted a second way — so it
            is reference material for an examiner checking the arithmetic,
            not part of the argument a first reader has to walk through. */}
        <Disclosure summary="Show the full breakdown of every flagged region"
                    count={`${int(m.candidates)} regions`}>
          <ReductionChart row={row} total={m.candidates} />
        </Disclosure>
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Detailed counts, four ways</h2>
          <p className="prose">
            The same result counted once per flagged region, once per scan,
            once per aneurysm and once per patient. The totals differ because
            each table counts a different thing, and the four are not
            interchangeable. Nothing new is introduced here.
          </p>
        </header>

        <Disclosure summary="Show the four confusion matrices"
                    count="4 tables">
        <div className="cm-row">
          <div>
            <h3>Per flagged region</h3>
            <ConfusionMatrix cells={row.candidate} unit="candidate"
              note={m.levels.candidate} specificity={
                row.candidate.tn != null && row.candidate.tn + row.candidate.fp
                  ? (100 * row.candidate.tn) /
                    (row.candidate.tn + row.candidate.fp) : null} />
          </div>
          <div>
            <h3>Per scan</h3>
            <ConfusionMatrix cells={row.scan} unit="scan"
              note={m.levels.scan} specificity={row.scan.specificity_pct} />
          </div>
          <div>
            <h3>Per aneurysm</h3>
            <ConfusionMatrix
              cells={{ tp: row.lesion.tp, fp: row.candidate.fp,
                       fn: row.lesion.fn, tn: null, tn_defined: false }}
              unit="lesion" note={m.levels.lesion} />
          </div>
          <div>
            <h3>Per patient</h3>
            <ConfusionMatrix cells={row.patient} unit="patient"
              note={m.levels.patient}
              specificity={row.patient.specificity_pct} />
          </div>
        </div>
        </Disclosure>
      </RevealSection>

      <RevealSection className="section">
        <header>
          <h2>Estimated reading time saved</h2>
          <p className="prose">
            An estimate, not a measurement. No radiologist was timed here.
            The figure that does not depend on any assumption is the
            proportional one: the filter removes{' '}
            <strong>{pct(row.fp_rejected_pct, 1)}</strong> of the false
            alarms, so whatever time a reader spends dismissing them falls
            by that same share. Everything below converts that into seconds,
            and the conversion is where the assumptions live.
          </p>
        </header>

        {/* Why the seconds here and the seconds in the proposal differ.
         *
         * The proposal cites Di Noto et al. (2025): a 15-second reading
         * penalty per scan, measured on a system raising 1.62 false alarms
         * per scan. That is a measurement of a different system, not of
         * this one, and the two are not interchangeable — this detector
         * raises roughly twenty times as many false alarms, so multiplying
         * a per-region time across all of them gives minutes. The page now
         * says so rather than quietly reporting the larger number. */}
        <div className="time-model">
          <Slider label="Assume each flagged region takes" value={secs}
                  min={1} max={30} step={0.5} suffix="s"
                  onChange={setSecs} />
          <p className="big num">{fmt(savedPerScan, 1)}
            <small> seconds saved per scan</small></p>
          <p className="pill mute">arithmetic upper bound, not measured</p>
        </div>

        <Note kind="warn">
          <strong>This is not the 15 seconds in the proposal, and should not
          be read as it.</strong> Di Noto et al. (2025) measured a 15-second
          reading penalty per scan on a detector raising 1.62 false alarms
          per scan — about {fmt(DI_NOTO_PENALTY_S / DI_NOTO_FP_PER_SCAN, 1)}{' '}
          seconds for each one. The detector here raises{' '}
          {fmt(base.candidate.fp / m.scans)} per scan on this cohort, around{' '}
          {fmt((base.candidate.fp / m.scans) / DI_NOTO_FP_PER_SCAN, 0)} times
          as many, so multiplying any per-region time across all of them
          runs to minutes. No radiologist spends minutes per scan dismissing
          flags; they stop reading them. Treat the figure above as what the
          arithmetic gives, not as a saving a clinic would see.
        </Note>

        <p className="chart-cap">
          At {fmt(secs, 1)} seconds a region, that works out at{' '}
          {fmt(secsBefore, 0)} seconds of checking per scan before filtering
          and {fmt(secsAfter, 0)} after. Six seconds is the figure this
          project assumed; the {fmt(DI_NOTO_PENALTY_S / DI_NOTO_FP_PER_SCAN, 1)}{' '}
          seconds implied by Di Noto et al. is the only value on the slider
          taken from a published measurement. Only the assumption changes,
          never the system.
        </p>
      </RevealSection>
    </div>
  );
}
