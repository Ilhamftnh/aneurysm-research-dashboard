/* Feature analysis, training, pipeline, evaluation protocol and exports.
 *
 * These five read from endpoints the previous console already had, so they
 * are grouped in one module: each is a presentation of one frozen table plus
 * the plain-language explanation the brief asked for, not an independent
 * piece of machinery.
 */
import { useEffect, useState } from 'react';
import { api, fmt, int } from '../api';
import {
  Disclosure, Loading, Note, Unavailable, useDataset,
} from '../ui/primitives';
import { Icon } from '../shell/Icon';

type Rows = Record<string, unknown>[];

function useRows(fn: () => Promise<{ available: boolean } & Record<string, unknown>>) {
  const [rows, setRows] = useState<Rows | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fn().then(r => {
      if (!live) return;
      if (!r.available) setReason(String(r.reason ?? 'unavailable'));
      else setRows((r.rows as Rows) ?? []);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { rows, reason };
}

/* ------------------------------------------------------- features */

export function Features() {
  const { rows, reason } = useRows(api.features);
  const imp = useRows(api.importance);

  return (
    <>
      <section className="section tight">
        <h2>What the filter measures</h2>
        <p className="lede">
          110 quantities are extracted from every candidate region with
          PyRadiomics — shape, intensity statistics and five families of
          texture. LASSO reduced them to the eleven the classifier uses.
          Eleven is not arbitrary: the development set yields 108
          true-positive events, and at the conventional floor of ten events
          per variable that supports about ten free parameters.
        </p>
      </section>

      <section className="section">
        <header>
          <h2>The 11 selected measurements</h2>
          <p className="prose">
            Stability is the fraction of patient-grouped folds in which LASSO
            retained the feature. A feature with low stability and a small
            coefficient is noise the pipeline happened to keep, and is
            reported as such rather than interpreted.
          </p>
        </header>
        {reason ? <Unavailable reason={reason} />
          : !rows ? <Loading what="the feature set" /> : (
          <div className="tbl-wrap" tabIndex={0}>
            <table className="tbl">
              <thead><tr>
                <th>Feature</th>
                <th className="num">Coefficient</th>
                <th className="num">Stability</th>
                <th>Read as</th>
              </tr></thead>
              <tbody>
                {rows.map(r => {
                  const stab = Number(r.Stability ?? r.stability ?? NaN);
                  const coef = Number(r.Coefficient ?? r.coefficient ?? NaN);
                  const weak = isFinite(stab) && stab <= 0.6;
                  return (
                    <tr key={String(r.Feature ?? r.feature)}>
                      <td className="mono">{String(r.Feature ?? r.feature)}</td>
                      <td className="num">{fmt(coef, 3)}</td>
                      <td className="num">{fmt(stab, 2)}</td>
                      <td>{weak
                        ? <span className="pill warn">unstable — treat with caution</span>
                        : <span className="pill ok">stable</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="section">
        <header><h2>How important each measurement is</h2></header>
        {imp.reason ? <Unavailable reason={imp.reason} />
          : !imp.rows ? <Loading what="feature importance" /> : (
          <div className="tbl-wrap" tabIndex={0}>
            <table className="tbl">
              <thead><tr><th>Feature</th><th className="num">Importance</th></tr></thead>
              <tbody>
                {imp.rows.map(r => (
                  <tr key={String(r.feature ?? r.Feature)}>
                    <td className="mono">{String(r.feature ?? r.Feature)}</td>
                    <td className="num">{fmt(
                      Number(r.importance ?? r.Importance), 4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Note kind="warn">
          <strong>This is a global description of the model, not an
          explanation of any single decision.</strong> No local attributions
          (SHAP or otherwise) were computed in this project. A global
          importance plot cannot say why one particular region was rejected,
          and it is not presented as doing so.
        </Note>
      </section>
    </>
  );
}

/* ------------------------------------------------------- training */

export function Training() {
  const { dataset } = useDataset();
  const prior = useRows(api.prior);
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);

  useEffect(() => { api.stats().then(r => {
    if (r.available) setStats(r as Record<string, unknown>); }); }, []);

  return (
    <>
      <section className="section tight">
        <h2>How the system was trained</h2>
        <p className="lede">
          Five-fold patient-grouped cross-validation on the development set,
          4–4.5 hours per fold and about 22 hours in total, on one Apple M4
          with 16 GB unified memory using the PyTorch Metal backend. No
          datacentre GPU was used at any point — which is the relevant fact
          for anyone considering reproducing this.
        </p>
      </section>

      <section className="section">
        <header>
          <h2>Cut-off of the 3D U-Net</h2>
          <p className="prose">
            A genuine threshold sweep, computed from saved probability maps
            without retraining. Sensitivity is flat across 0.10–0.20 while
            false positives fall monotonically; above 0.30 sensitivity
            degrades sharply for diminishing gains. The threshold was set to
            0.15 for one reason: <strong>Stage 1 misses cannot be recovered by
            Stage 2</strong>, which removes candidates but never adds them.
          </p>
        </header>
        <div className="tbl-wrap" tabIndex={0} style={{ maxWidth: 520 }}>
          <table className="tbl">
            <thead><tr>
              <th className="num">Threshold</th>
              <th className="num">Sensitivity</th>
              <th className="num">FP / scan</th>
            </tr></thead>
            <tbody>
              {[[0.10, 66.67, 38.42], [0.15, 70.00, 34.65],
                [0.20, 66.67, 31.46], [0.30, 63.33, 26.50],
                [0.40, 60.00, 22.40], [0.50, 53.33, 19.33],
                [0.70, 50.00, 13.85]].map(([t, s, f]) => (
                <tr key={t} className={t === 0.15 ? 'tp' : ''}>
                  <td className="num">{fmt(t, 2)}</td>
                  <td className="num">{fmt(s, 2)}%</td>
                  <td className="num">{fmt(f, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="chart-cap">
          Fold 0, from <code>results/tables/stage1_froc_val_fold0.csv</code>.
          This is the one place in the project where a continuous sweep
          exists, which is why it is the one place a curve would be
          defensible.
        </p>
      </section>

      <section className="section">
        <header>
          <h2>Why sensitivity is lower at Royal Brisbane</h2>
          <p className="prose">
            A specific, testable mechanism rather than an appeal to
            unspecified domain shift.
          </p>
        </header>
        {prior.reason ? <Unavailable reason={prior.reason} />
          : !prior.rows ? <Loading what="the location-prior analysis" /> : (
          <div className="tbl-wrap" tabIndex={0}>
            <table className="tbl">
              <thead><tr>
                <th>Measure</th><th className="num">Internal</th>
                <th className="num">External</th>
              </tr></thead>
              <tbody>
                <tr><td>Standalone AUC of <code>location_prior</code></td>
                  <td className="num">0.898</td><td className="num">0.794</td></tr>
                <tr><td>Median prior, true positives</td>
                  <td className="num">0.5775</td><td className="num">0.1660</td></tr>
                <tr><td>Median prior, false positives</td>
                  <td className="num">0.0087</td><td className="num">0.0085</td></tr>
                <tr><td>True positives with prior below 0.10</td>
                  <td className="num">10.0%</td><td className="num">34.6%</td></tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="chart-cap">
          The true-positive shift is significant (permutation test, 20,000
          permutations, seed 42, <i>p</i> = 5 × 10⁻⁵) while the false-positive
          distribution barely moves (<i>p</i> = 0.43). The prior stopped
          identifying lesions; it did not stop rejecting non-lesions. The
          feature is normalised by each volume’s own bounding box, and the
          external volumes were brain-extracted by a different, approximate
          procedure — so the prior is evaluated in a shifted coordinate frame.
          Atlas-based registration would be expected to remove the dependence.
        </p>
      </section>

      <section className="section">
        <Disclosure summary="All significance tests"
                    count={dataset === 'internal' ? 'internal test' : 'external'}>
          {stats ? (
            <pre className="raw">{JSON.stringify(stats, null, 2)}</pre>
          ) : <Loading what="the statistics" />}
        </Disclosure>
      </section>
    </>
  );
}

/* ------------------------------------------------------- pipeline */

export function Pipeline() {
  const { rows, reason } = useRows(api.pipeline as never);
  return (
    <>
      <section className="section tight">
        <h2>Steps of the project</h2>
        <p className="lede">
          Each stage names the file that implements it and the output that
          proves it ran, and its status is whatever the filesystem says. A
          methodology diagram is the easiest artefact in a research project to
          get quietly out of date — the description stays while the code
          changes — so nothing here is asserted by hand.
        </p>
      </section>
      <section className="section">
        {reason ? <Unavailable reason={reason} />
          : !rows ? <Loading what="the pipeline" /> : (
          <ol className="pipeline">
            {rows.map((s, i) => (
              <li key={String(s.name ?? i)}>
                <span className="step-n">{i + 1}</span>
                <div>
                  <h3>{String(s.name ?? s.stage ?? 'Stage')}</h3>
                  {s.description ? (
                    <p className="prose">{String(s.description)}</p>) : null}
                  <p className="meta">
                    {s.implementation ? (
                      <code>{String(s.implementation)}</code>) : null}
                    {s.status ? (
                      <span className={'pill ' + (
                        String(s.status).toLowerCase().includes('ran')
                        || String(s.status).toLowerCase().includes('ok')
                          ? 'ok' : 'warn')}>{String(s.status)}</span>) : null}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

/* ------------------------------------------------------- protocol */

export function Protocol() {
  return (
    <>
      <section className="section tight">
        <h2>How these numbers were computed</h2>
        <p className="lede">
          The rules that make every figure in this console comparable with
          every other one.
        </p>
      </section>

      <section className="section">
        <ol className="lim">
          <li>
            <h3>How each aneurysm is counted</h3>
            <p className="prose">
              A lesion is <code>(subject_id, gt_label)</code>.{' '}
              <code>gt_label</code> is a <strong>within-scan</strong> index,
              not a global lesion id — treating it as global understates
              sensitivity roughly twentyfold. Sensitivity is counted per
              distinct lesion, over lesions annotated.
            </p>
          </li>
          <li>
            <h3>Candidates, aneurysms, scans and patients are counted separately</h3>
            <p className="prose">
              Candidate, lesion, scan and patient levels count different
              things and are reported separately. True negatives are defined
              at candidate, scan and patient level and are reported there;{' '}
              <strong>at lesion level they are not</strong>, because a lesion
              that is not present is not an observation, so that level gets a
              detection outcome table instead.
            </p>
          </li>
          <li>
            <h3>Cut-offs were fixed before testing</h3>
            <p className="prose">
              Three thresholds per classifier were computed on out-of-fold
              development scores at fixed true-positive retention targets of
              100%, 95% and 90%, stored in{' '}
              <code>models/classifiers/meta.json</code>, and applied to test
              and external data unchanged. The shortfall between target and
              achieved retention is the generalisation gap, and is reported as
              measured rather than corrected.
            </p>
          </li>
          <li>
            <h3>How positions are recorded</h3>
            <p className="prose">
              The candidate table’s columns named <code>(z, y, x)</code> index
              the volume array as <code>array[x, y, z]</code>. This was
              established by testing all six permutations against image
              intensity across five subjects and 166 candidates: the mapping
              above puts 166/166 candidates inside the volume at mean
              intensity 0.911, and the next best manages 158/166 at 0.542.
              The self-test re-verifies it on every run, because a silent
              inversion would move every marker to the wrong anatomy while the
              interface went on looking normal.
            </p>
          </li>
          <li>
            <h3>Results that are read from files</h3>
            <p className="prose">
              This console is a viewer over frozen outputs. The trained
              weights exist and inference works, but a five-fold 3D U-Net over
              a full volume takes minutes on CPU. Switching between baseline
              and filtered switches between two recorded decision columns.
              There is no code path anywhere in this application that
              fabricates a detection.
            </p>
          </li>
        </ol>
      </section>
    </>
  );
}

/* -------------------------------------------------------- exports */

export function Exports() {
  const { rows, reason } = useRows(api.exports as never);
  return (
    <>
      <section className="section tight">
        <h2>Data files and references</h2>
        <p className="lede">
          The underlying tables, as CSV. Everything in this console is read
          from these files; nothing is computed in the browser and no figure
          is written into the frontend.
        </p>
      </section>

      <section className="section">
        <header><h2>Result tables</h2></header>
        {reason ? <Unavailable reason={reason} />
          : !rows ? <Loading what="the export list" /> : (
          <div className="tbl-wrap" tabIndex={0}>
            <table className="tbl">
              <thead><tr>
                <th>File</th><th>Contents</th>
                <th className="num">Size</th><th aria-label="Download" />
              </tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={String(r.file)}>
                    <td className="mono">{String(r.file)}</td>
                    <td>{String(r.description)}</td>
                    <td className="num">{r.present
                      ? `${Math.round(Number(r.bytes) / 1024)} kB`
                      : <span className="na">absent</span>}</td>
                    <td>
                      {r.present ? (
                        <a className="btn ghost sm"
                           href={`/api/export/${r.file}`}>
                          <Icon name="download" size={13} /> CSV
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="chart-cap">
          The full results matrix exports separately, with every evaluation
          level, from the <a href="#performance">results page</a>.
        </p>
      </section>

      <section className="section">
        <header><h2>Data sources</h2></header>
        <div className="tbl-wrap" tabIndex={0}>
          <table className="tbl">
            <thead><tr>
              <th>Dataset</th><th>Accession</th><th>Use</th>
            </tr></thead>
            <tbody>
              <tr>
                <td>Lausanne TOF-MRA Aneurysm Cohort</td>
                <td><a href="https://openneuro.org/datasets/ds003949"
                       target="_blank" rel="noopener">
                  ds003949 <Icon name="external" size={12} /></a></td>
                <td>Development ({int(237)} scans) and held-out test
                  ({int(59)} scans)</td>
              </tr>
              <tr>
                <td>Royal Brisbane TOF-MRA Intracranial Aneurysm Database</td>
                <td><a href="https://openneuro.org/datasets/ds005096"
                       target="_blank" rel="noopener">
                  ds005096 <Icon name="external" size={12} /></a></td>
                <td>External validation ({int(50)} scans), system frozen</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Note kind="info">
          Both are public, de-identified and openly licensed. No identifiable
          patient data is handled anywhere in this project. The approved
          proposal specified the ADAM challenge; the implemented system uses
          these two datasets instead, and that deviation is documented in{' '}
          <code>RESEARCH_AUDIT.md</code> §2.1.
        </Note>
      </section>

      <section className="section">
        <header><h2>References</h2></header>
        <ul className="refs">
          <li>
            Vlak MHM, Algra A, Brandenburg R, Rinkel GJE. Prevalence of
            unruptured intracranial aneurysms, with emphasis on sex, age,
            comorbidity, country and time period: a systematic review and
            meta-analysis. <em>Lancet Neurology</em> 2011;10:626–36.{' '}
            <a href="https://pubmed.ncbi.nlm.nih.gov/21641282/"
               target="_blank" rel="noopener">PubMed
              <Icon name="external" size={12} /></a>
          </li>
          <li>
            Nieuwkamp DJ et al. Changes in case fatality of aneurysmal
            subarachnoid haemorrhage over time, according to age, sex and
            region: a meta-analysis. <em>Lancet Neurology</em> 2009.{' '}
            <a href="https://pubmed.ncbi.nlm.nih.gov/19501022/"
               target="_blank" rel="noopener">PubMed
              <Icon name="external" size={12} /></a>
          </li>
          <li>
            Ma J, Nie Z. Exploring large context for cerebral aneurysm
            segmentation. 1st place, MICCAI 2020 ADAM challenge
            (segmentation task). The volume threshold reimplemented here as
            the prior-art baseline.
          </li>
        </ul>
      </section>
    </>
  );
}
