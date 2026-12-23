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
    return <Unavailable reason="The results for this test set are not available." />;
  }

  return (
    <>
      <p className="examiner-cohort">
        {result.scans} scans · {result.lesions} annotated aneurysms
      </p>
      <dl className="examiner-metrics">
        <div>
          <dt>False positives per scan</dt>
          <dd>{fmt(baseline.fp_per_scan)} → {fmt(primary.fp_per_scan)}</dd>
          {primary.fp_rejected_pct != null && (
            <small>{pct(primary.fp_rejected_pct, 1)} of false positives removed</small>
          )}
        </div>
        <div>
          <dt>Aneurysms found</dt>
          <dd>{baseline.lesion.tp} → {primary.lesion.tp} of {primary.lesion.annotated}</dd>
          <small>{pct(baseline.sensitivity_pct, 1)} → {pct(primary.sensitivity_pct, 1)} sensitivity</small>
        </div>
      </dl>
      <p className="prose">
        {baseline.lesion.fn} missed by the 3D U-Net · {primary.lesion.lost_to_filter} lost during filtering.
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
        <h2 id="examiner-brief-title">Short summary for examiners</h2>
        <p className="lede">Can a radiomics filter remove false positives and still keep the aneurysms?</p>
        <p className="prose">
          The 3D U-Net marks possible aneurysms on TOF-MRA scans. The radiomics
          filter removes candidates that are probably false positives.
        </p>
      </header>

      <p className="examiner-setting">
        <strong>Comparison:</strong> 3D U-Net only, and 3D U-Net + Random Forest filter at the Primary setting
      </p>
      <ol className="examiner-steps">
        <li>
          <article>
            <h3>Results on Lausanne scans</h3>
            <DatasetResult result={results.internal} dataset="internal" />
          </article>
        </li>
        <li>
          <article>
            <h3>Results on Royal Brisbane scans</h3>
            <DatasetResult result={results.external} dataset="external" />
          </article>
        </li>
        <li>
          <article>
            <h3>See one real scan</h3>
            <p className="prose">
              Open the scan page and choose Random Forest and Primary. It shows the same scan
              before and after the filter.
            </p>
            <div className="examiner-actions">
              <a className="btn primary" href="#studio" onClick={() => setDataset('internal')}>
                Compare on real scans
              </a>
            </div>
          </article>
        </li>
      </ol>

      <section className="examiner-conclusion" aria-labelledby="examiner-conclusion-title">
        <h3 id="examiner-conclusion-title">What the results show</h3>
        <p className="prose">
          The filter removed most false positives at both hospitals. At Royal Brisbane, sensitivity
          was already lower before the filter, and fell further after it. The results do
          not show that the system helps patients, or that it is ready for screening.
        </p>
        <div className="examiner-actions">
          <a className="btn" href="#comparison">Model comparison</a>
          <a className="btn" href="#pipeline">Steps of the project</a>
          <a className="btn" href="#limitations">Limits of this study</a>
        </div>
      </section>
    </section>
  );
}
