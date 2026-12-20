import { useEffect, useState } from 'react';
import { api, fmt, pct, type Dataset, type Matrix, type Maybe } from '../api';
import { DATASETS } from '../shell/routes';
import { Loading, Unavailable, useDataset } from '../ui/primitives';

function DatasetResult({ result, dataset }: {
  result: Maybe<Matrix> | null;
  dataset: Dataset;
}) {
  if (!result) return <Loading what="the results" />;
  if (!result.available) return <Unavailable reason={result.reason} />;

  const baseline = result.rows.find(row => row.family === 'baseline');
  const primary = result.rows.find(row => row.family === 'rf' && row.setting === 'Primary');
  if (!baseline || !primary || baseline.fp_per_scan == null || primary.fp_per_scan == null) {
    return <Unavailable reason="The detector baseline or Hybrid-RF Primary result is unavailable." />;
  }

  return (
    <>
      <p className="examiner-cohort">
        {result.scans} scans · {result.lesions} annotated aneurysms
      </p>
      <dl className="examiner-metrics">
        <div>
          <dt>False alarms per scan</dt>
          <dd>{fmt(baseline.fp_per_scan)} → {fmt(primary.fp_per_scan)}</dd>
          {primary.fp_rejected_pct != null && (
            <small>{pct(primary.fp_rejected_pct, 1)} of false alarms removed</small>
          )}
        </div>
        <div>
          <dt>Aneurysms found</dt>
          <dd>{baseline.lesion.tp} → {primary.lesion.tp} of {primary.lesion.annotated}</dd>
          <small>{pct(baseline.sensitivity_pct, 1)} → {pct(primary.sensitivity_pct, 1)} sensitivity</small>
        </div>
      </dl>
      <p className="prose">
        {baseline.lesion.fn} missed by the detector · {primary.lesion.lost_to_filter} lost during filtering.
      </p>
      <p className="examiner-source">Chapter 4, Table {dataset === 'internal' ? '4.8' : '4.10'}</p>
    </>
  );
}

export function ExaminerBrief() {
  const [results, setResults] = useState<Record<Dataset, Maybe<Matrix> | null>>({
    internal: null, external: null,
  });
  const { setDataset } = useDataset();

  useEffect(() => {
    let active = true;
    for (const { key } of DATASETS) {
      api.matrix(key).then(result => {
        if (active) setResults(current => ({ ...current, [key]: result }));
      });
    }
    return () => { active = false; };
  }, []);

  return (
    <section className="section examiner-brief" aria-labelledby="examiner-brief-title">
      <header>
        <h2 id="examiner-brief-title">Examiner walkthrough</h2>
        <p className="lede">Can we reduce false alarms while keeping aneurysm detections?</p>
        <p className="prose">
          The 3D U-Net detector marks suspicious regions on TOF-MRA scans. The radiomics
          filter removes likely false alarms.
        </p>
      </header>

      <p className="examiner-setting">
        <strong>Comparison:</strong> 3D U-Net detector alone → Hybrid-RF at the planned Primary setting
      </p>
      <ol className="examiner-steps">
        <li>
          <article>
            <h3>Lausanne · Internal test</h3>
            <DatasetResult result={results.internal} dataset="internal" />
          </article>
        </li>
        <li>
          <article>
            <h3>Royal Brisbane · External validation</h3>
            <DatasetResult result={results.external} dataset="external" />
          </article>
        </li>
        <li>
          <article>
            <h3>Show one recorded scan</h3>
            <p className="prose">
              Select Random Forest and Primary in Scan review. Compare the detector and
              filter panels, then turn on study annotations and removed marks to show what
              the filter kept and removed.
            </p>
            <div className="examiner-actions">
              <a className="btn primary" href="#studio" onClick={() => setDataset('internal')}>
                Open Lausanne scan review
              </a>
            </div>
          </article>
        </li>
      </ol>

      <section className="examiner-conclusion" aria-labelledby="examiner-conclusion-title">
        <h3 id="examiner-conclusion-title">What the results support</h3>
        <p className="prose">
          The filter reduced false alarms on both datasets. Sensitivity was lower in Brisbane
          even before filtering and fell further after it. These retrospective findings do
          not establish clinical benefit or support screening use.
        </p>
        <div className="examiner-actions">
          <a className="btn" href="#comparison">Model comparison</a>
          <a className="btn" href="#pipeline">Research pipeline</a>
          <a className="btn" href="#limitations">Study limitations</a>
        </div>
      </section>
    </section>
  );
}
