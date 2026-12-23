/* Model comparison details: one system at a time, against the 3D U-Net only.
 * The gain (false positives removed) and the cost (aneurysms removed by
 * mistake) are shown at the same size on purpose. */
import { useEffect, useMemo, useState } from 'react';
import {
  api, fmt, int, pct,
  type Dataset, type Matrix,
} from '../api';
import {
  Disclosure, Loading, Note, Slider, Unavailable, useDataset,
} from '../ui/primitives';
import { NO_FILTER, systemName } from '../naming';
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

  if (err) return <Unavailable reason={err} />;
  if (!m || !row || !base) return <Loading what="the comparison" />;

  const sc = row.scan;
  const lost = row.lesion.lost_to_filter;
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
  const secsBefore = (base.candidate.fp / m.scans) * secs;
  const secsAfter = (row.candidate.fp / m.scans) * secs;
  const savedPerScan = row.fp_rejected_pct == null ? 0 : secsBefore - secsAfter;

  /* A filter that keeps everything draws a bar the same length as the
     baseline. That looks like a bug unless the page says otherwise. */
  const noEffect = m.rows.filter(r => r.family !== 'baseline'
    && r.fp_rejected_pct != null && r.fp_rejected_pct < 0.05);

  const name = systemName(row), filtered = row.family !== 'baseline';
  return (
    <div className="mc-page">
      <header className="page-head">
        <h1>Model comparison details</h1>
        <p>The 3D U-Net was tested alone, with a size rule, and with two radiomics filters at three settings each.
          Choose one to see its results on the {m.scans} {m.cohort} scans.</p>
        <label className="mc-pick"><span>System to show</span>
          <select value={sel ?? ''} onChange={e => setSel(e.target.value)}>
            {m.rows.map(r => <option key={r.label} value={r.label}>{systemName(r)}</option>)}
          </select></label>
      </header>

      <RevealSection className="section">
        <h2 className="vh">Charts of all 8 systems</h2>
        <div className="mc-grid">
          <article className="card mc-chart">
            <header className="mc-chart-h"><h3>False positives per scan for each system</h3>
              <p>A shorter bar is better. Select a bar to show that system on this page.</p></header>
            <FpBarChart rows={m.rows} selected={sel} onSelect={setSel} />
            {noEffect.length > 0 && <p className="chart-cap"><strong>{noEffect.map(systemName).join(' and ')} removed nothing.</strong> Its
              cut-off is so low that every candidate passed, so its result is the same as the {NO_FILTER}.</p>}
          </article>
          <article className="card mc-chart">
            <header className="mc-chart-h"><h3>Sensitivity and false positives per scan</h3>
              <p>Higher means more aneurysms found. Further left means fewer false positives. The top left is best.</p></header>
            <SensitivityScatter rows={m.rows} selected={sel} onSelect={setSel} />
          </article>
          <article className="card mc-chart mc-wide">
            <header className="mc-chart-h"><h3>Results at Lausanne and Royal Brisbane</h3>
              <p>The same 3D U-Net, filter and cut-off were used at both hospitals. Nothing was trained again.</p></header>
            {pairs.length === 2 ? <>
              <DatasetCompare pairs={pairs} setting={row.setting} />
              <p className="chart-cap"><strong>The filter works at both hospitals, but fewer aneurysms are found at Royal Brisbane.</strong> Sensitivity
                was already lower there before the filter, because the 3D U-Net had not seen scans from that hospital.</p>
            </> : <Note>The other test set could not be loaded, so only {m.cohort} is shown.</Note>}
          </article>
        </div>
      </RevealSection>

      <RevealSection className="section">
        <header><h2>What {name} changed</h2>
          <p className="prose">Compared with the {NO_FILTER}, on the same {m.scans} scans.</p></header>
        <div className="ledger reveal is-in" key={dataset}>
          <article className="gain-side">
            <h3>False positives removed</h3>
            <p className="big num">{int(base.candidate.fp - row.candidate.fp)}</p>
            <p className="unit">of {int(base.candidate.fp)} false positives{row.fp_rejected_pct == null ? '' : ` (${pct(row.fp_rejected_pct)})`}</p>
            <ul>
              <li>False positives per scan: <code>{fmt(base.fp_per_scan)}</code> → <code>{fmt(row.fp_per_scan)}</code></li>
              <li>Precision: <code>{pct(base.precision_pct)}</code> → <code>{pct(row.precision_pct)}</code>{oneIn(row.precision_pct)
                ? <>. About <strong>1 in {oneIn(row.precision_pct)}</strong> marked spots is a real aneurysm.</> : null}</li>
            </ul>
          </article>
          <article className="cost-side">
            <h3>Aneurysms removed by mistake</h3>
            <p className="big num">{lost}</p>
            <p className="unit">of {base.lesion.tp} aneurysms that the 3D U-Net found</p>
            <ul>
              <li>Sensitivity: <code>{pct(base.sensitivity_pct)}</code> → <code>{pct(row.sensitivity_pct)}</code> ({row.lesion.tp} of {row.lesion.annotated} found)</li>
              <li>{sc.fn === 0 ? `All ${int(sc.positive)} scans with an aneurysm still have at least one mark. The mark can be a false positive.`
                : `${int(sc.fn)} of the ${int(sc.positive)} scans with an aneurysm have no marks left.`}</li>
            </ul>
          </article>
        </div>
        <Note kind="warn">
          <strong>Read both numbers together.</strong> A filter that removes everything would leave no false positives, but it would also miss every aneurysm.{' '}
          {!filtered ? null : row.setting === 'Primary' && dataset === 'internal'
            ? <>The loss of aneurysms at this setting was not statistically significant on the Lausanne scans (McNemar test, <i>p</i> = {row.family === 'rf' ? '0.50' : '0.25'}).
              With only {row.lesion.annotated} aneurysms, the test could easily miss a real loss.</>
            : row.setting === 'Primary' ? <>The loss of aneurysms on the Royal Brisbane scans was statistically significant.</>
            : <>A significance test was done for the Primary setting only.</>}
        </Note>
        {sc.control > 0 && sc.tn === 0 && <Note kind="warn"><strong>Every healthy scan still has a mark.</strong> All {int(sc.control)} healthy scans have at least
          one false positive. The filter makes the list shorter, but it does not tell a doctor that a scan is healthy.</Note>}
      </RevealSection>

      <RevealSection className="section">
        <header><h2>Aneurysms found and missed</h2>
          <p className="prose">An aneurysm can be missed at two points: the 3D U-Net never marks it, or the filter removes it.</p></header>
        <MissBreakdown c={{ annotated: row.lesion.annotated, found: row.lesion.tp, lostAtFilter: row.lesion.lost_to_filter, neverProposed: row.lesion.never_proposed }} />
        {row.lesion.never_proposed > row.lesion.lost_to_filter && <Note kind="warn"><strong>The 3D U-Net missed more aneurysms than the filter removed.</strong> It
          never marked {row.lesion.never_proposed} of {row.lesion.annotated}. The filter removed {row.lesion.lost_to_filter}. A better filter cannot bring back
          an aneurysm that was never marked.</Note>}
      </RevealSection>

      <RevealSection className="section">
        <header><h2>Confusion matrices for candidates, scans, aneurysms and patients</h2>
          <p className="prose">The same result, counted in four ways. The totals differ because each table counts a different thing.</p></header>
        <div className="cm-row">
          <div><h3>Candidates</h3><ConfusionMatrix cells={row.candidate} unit="candidate" note={m.levels.candidate}
            specificity={row.candidate.tn != null && row.candidate.tn + row.candidate.fp ? 100 * row.candidate.tn / (row.candidate.tn + row.candidate.fp) : null} /></div>
          <div><h3>Scans</h3><ConfusionMatrix cells={row.scan} unit="scan" note={m.levels.scan} specificity={row.scan.specificity_pct} /></div>
          <div><h3>Aneurysms</h3><ConfusionMatrix cells={{ tp: row.lesion.tp, fp: row.candidate.fp, fn: row.lesion.fn, tn: null, tn_defined: false }} unit="lesion" note={m.levels.lesion} /></div>
          <div><h3>Patients</h3><ConfusionMatrix cells={row.patient} unit="patient" note={m.levels.patient} specificity={row.patient.specificity_pct} /></div>
        </div>
        <Disclosure summary={`All ${int(m.candidates)} candidates: kept or removed`}><ReductionChart row={row} total={m.candidates} /></Disclosure>
      </RevealSection>

      <RevealSection className="section">
        <header><h2>Reading time the filter could save</h2>
          <p className="prose">This is a calculation, not a measurement. No radiologist was timed. Choose how long it takes to check one marked spot.</p></header>
        <div className="time-model">
          <Slider label="Time to check one marked spot" value={secs} min={1} max={30} step={0.5} suffix="s" onChange={setSecs} />
          <p className="big num">{fmt(savedPerScan, 1)}<small> seconds saved per scan</small></p>
          <p className="pill mute">Calculated, not measured</p>
        </div>
        <p className="chart-cap">At {fmt(secs, 1)} seconds for each spot, checking takes {fmt(secsBefore, 0)} seconds per scan before the filter and {fmt(secsAfter, 0)} after.</p>
        <Note kind="info">
          One published study measured the extra time: {DI_NOTO_PENALTY_S} seconds per scan, for a system with {DI_NOTO_FP_PER_SCAN} false positives per scan (Di Noto et al., 2025).
          That is about {fmt(DI_NOTO_PENALTY_S / DI_NOTO_FP_PER_SCAN, 1)} seconds for each one. The 3D U-Net here has {fmt(base.candidate.fp / m.scans, 1)} per scan. In practice a
          doctor would stop checking long before the end of such a list, so the real saving would be smaller.
        </Note>
      </RevealSection>
    </div>
  );
}
