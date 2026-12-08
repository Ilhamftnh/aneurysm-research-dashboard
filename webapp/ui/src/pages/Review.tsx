/* Examiner view, limitations and readiness.
 *
 * Every answer carries how well the project supports it — directly,
 * partially, or not at all. The classification is part of the answer rather
 * than a footnote: an answer the project cannot support is more useful
 * labelled than dressed up.
 */
import { useEffect, useMemo, useState } from 'react';
import { api, type ExaminerQ, type Readiness } from '../api';
import { Disclosure, Loading, Note, Unavailable } from '../ui/primitives';
import { Icon } from '../shell/Icon';

const SUPPORT_LABEL: Record<string, string> = {
  directly: 'Directly supported',
  partially: 'Partially supported',
  not_evaluated: 'Not evaluated',
};

export function Examiner() {
  const [data, setData] = useState<{
    rows: ExaminerQ[]; sections: string[];
    counts: Record<string, number>; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    api.examiner().then(r => {
      if (!r.available) setErr(r.reason);
      else setData({ rows: r.rows, sections: r.sections,
                     counts: r.counts, total: r.total });
    });
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const n = q.trim().toLowerCase();
    if (!n) return data.rows;
    return data.rows.filter(r =>
      r.q.toLowerCase().includes(n) || r.a.toLowerCase().includes(n));
  }, [data, q]);

  if (err) return <Unavailable reason={err} />;
  if (!data) return <Loading what="the question bank" />;

  const bySection = data.sections
    .map(s => ({ s, rows: filtered.filter(r => r.section === s) }))
    .filter(g => g.rows.length);

  return (
    <>
      <section className="section tight">
        <h2>Hard questions, answered from the evidence</h2>
        <p className="lede">
          {data.total} questions a sceptical examiner, a clinical AI engineer
          or a neuroradiology reviewer would actually ask, answered from the
          frozen results with the source files named — including the ones the
          project cannot answer, which are labelled rather than dressed up.
        </p>
        <p className="support-key">
          <span className="pill ok">{data.counts.directly} directly supported</span>
          <span className="pill warn">{data.counts.partially} partially supported</span>
          <span className="pill mute">{data.counts.not_evaluated} not evaluated</span>
        </p>
      </section>

      <section className="section">
        <label className="search wide">
          <Icon name="search" size={16} />
          <input type="search" value={q} placeholder="Search the question bank…"
                 aria-label="Search examiner questions"
                 onChange={e => setQ(e.target.value)} />
        </label>

        {bySection.length === 0 ? (
          <p className="n" style={{ marginTop: 18 }}>
            No question matches that search.
          </p>
        ) : bySection.map(({ s, rows }) => (
          <div key={s} className="qa-section">
            <h3>{s}</h3>
            {rows.map(r => (
              <details className="qa" key={r.q} open={Boolean(q.trim())}>
                <summary>
                  <span className={'pill ' + (r.support === 'directly' ? 'ok'
                    : r.support === 'partially' ? 'warn' : 'mute')}>
                    {SUPPORT_LABEL[r.support]}
                  </span>
                  <span className="qt">{r.q}</span>
                  <Icon name="chevron" size={14} />
                </summary>
                <div className="qa-body">
                  <p className="prose">{r.a}</p>
                  <p className="prov">
                    <span className="eyebrow">Evidence</span>
                    {r.evidence.map(e => <code key={e}>{e}</code>)}
                    {r.goto ? <a href={`#${r.goto}`}>open the page →</a> : null}
                  </p>
                </div>
              </details>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}

/* ------------------------------------------------------ limitations */

export function Limitations() {
  const [rows, setRows] = useState<Readiness[] | null>(null);
  useEffect(() => {
    api.readiness().then(r => { if (r.available) setRows(r.rows); });
  }, []);

  return (
    <>
      <section className="section tight">
        <h2>What this does not show</h2>
        <p className="lede">
          The limits of the work, in one place. Every figure is from the final
          system; internal figures are the held-out test set of 59 scans and
          41 annotated aneurysms, evaluated once.
        </p>
      </section>

      <section className="section">
        <Note kind="bad">
          <strong>This is not ready for clinical use, and nothing here should
          be read as suggesting otherwise.</strong> Three findings block it
          independently: scan-level specificity is 0%, so no scan is ever
          cleared; external sensitivity falls to 45.78% with a statistically
          significant loss of true lesions; and no reader study exists, so the
          workflow benefit is modelled rather than measured.
        </Note>
      </section>

      <section className="section">
        <header><h2>The three blocking findings</h2></header>
        <ol className="lim">
          <li>
            <h3>The system never returns a clean scan</h3>
            <p className="prose">
              Scan-level specificity is <b>0%</b>. All 22 control scans in the
              test dataset still produce at least one flagged region at 5.53
              false positives per scan. A tool that cannot say “nothing here”
              cannot reduce a worklist, only reorder it. Externally it is
              undefined — every Brisbane subject has an aneurysm, so there are
              no negative scans to compute it from.
            </p>
          </li>
          <li>
            <h3>External sensitivity falls, and the loss is significant</h3>
            <p className="prose">
              Frozen and run on a second institution’s scans, false-positive
              reduction transfers (80.65% rejected, 20.46 → 3.96 FP/scan) but
              lesion detection does not: <b>63.86% → 45.78%</b>. Unlike the
              internal result this loss <b>is</b> significant — McNemar{' '}
              <i>p</i> = 0.016 for the Random Forest and <i>p</i> = 0.001 for
              the SVM. Under domain shift the filter removes true aneurysms
              along with false alarms.
            </p>
            <p className="prose">
              The project identifies a specific, testable mechanism rather
              than appealing to unspecified domain shift: the{' '}
              <code>location_prior</code> feature carries the largest LASSO
              coefficient and is normalised by each volume’s own bounding box.
              Its standalone AUC falls 0.898 → 0.794 and the median prior on
              true positives collapses 0.578 → 0.166 (permutation test, 20,000
              permutations, <i>p</i> = 5 × 10⁻⁵) while the false-positive
              distribution barely moves (<i>p</i> = 0.43).
            </p>
          </li>
          <li>
            <h3>No clinical benefit has been measured</h3>
            <p className="prose">
              Every “time saved” figure is candidates removed × 6.0 s of
              assumed review time. <b>No radiologist was timed. No reader
              study was performed.</b> Clinical time saving is unvalidated —
              not small, not uncertain, unmeasured.
            </p>
          </li>
        </ol>
      </section>

      <section className="section">
        <header><h2>Limitations of the method</h2></header>
        <Disclosure summary="The filter costs sensitivity" >
          <p className="prose">
            Stage 1 proposes candidates covering 40 of 41 test aneurysms
            (97.56%); Stage 2 reduces this to 38 (92.68%, Hybrid-RF) or 37
            (90.24%, Hybrid-SVM). Internally the change is not statistically
            significant (McNemar <i>p</i> = 0.25–0.50), but with 41 lesions the
            test has little power, so “not significant” is not “no loss”. That
            exchange is the central design decision of this work, not a free
            improvement, and whether it is acceptable is a clinical judgement
            rather than a statistical one.
          </p>
        </Disclosure>
        <Disclosure summary="One aneurysm is never proposed at all">
          <p className="prose">
            A single test lesion (<code>sub-480_ses-20140208</code>) is absent
            from the Stage-1 candidate set at every threshold and is
            unrecoverable by any Stage-2 classifier. Raising system
            sensitivity above 97.56% requires a stronger detector, not a
            better filter. The scan is inspectable in the{' '}
            <a href="#studio">Scan Studio</a>.
          </p>
        </Disclosure>
        <Disclosure summary="Feature stability is uneven">
          <p className="prose">
            Of the eleven deployed features, four are perfectly stable across
            patient-grouped folds and four reach 0.8, but three fall at or
            below 0.6: <code>firstorder_Kurtosis</code> (0.6),{' '}
            <code>glszm_LowGrayLevelZoneEmphasis</code> (0.4) and{' '}
            <code>glcm_JointEnergy</code> (0.2). The last carries a
            coefficient of 0.002 and should be read as noise the pipeline
            happened to retain, not as a finding.
          </p>
        </Disclosure>
        <Disclosure summary="No calibrated uncertainty, no abstention, no local explanation">
          <p className="prose">
            The system emits a score and a keep/reject flag at a fixed
            threshold. Global LASSO coefficients and Random Forest importances
            exist and describe the model overall; <b>they do not explain any
            individual decision</b> and are not presented as doing so. No SHAP
            or comparable attributions were computed.
          </p>
        </Disclosure>
        <Disclosure summary="Precision does not transfer to a screening setting">
          <p className="prose">
            It is computed at 62.7% scan-level prevalence against a true
            population prevalence of about 3.2%. It is a relative measure for
            comparing systems on the same dataset, not a predicted
            positive-predictive value.
          </p>
        </Disclosure>
      </section>

      <section className="section">
        <header>
          <h2>Clinical and industry readiness</h2>
          <p className="prose">
            Nine dimensions a neuroradiologist, a healthcare AI engineer, a
            hospital IT team and a product reviewer would each press on,
            assessed against this project’s own measurements.
          </p>
        </header>
        {rows ? (
          <div className="readiness">
            {rows.map(r => (
              <div key={r.dimension} className="r-row">
                <div className="dim">{r.dimension}</div>
                <div>
                  <span className={'pill ' + (r.level === 'strong' ? 'ok'
                    : r.level === 'moderate' ? 'warn' : 'bad')}>
                    {r.verdict}
                  </span>
                </div>
                <div className="n">{r.note}</div>
              </div>
            ))}
          </div>
        ) : <Loading what="the readiness assessment" />}
      </section>

      <section className="section">
        <header><h2>What would move this forward</h2></header>
        <ol className="prose numbered">
          <li>
            <b>Replace the bounding-box spatial prior with atlas-based
            registration.</b> The location-prior analysis is specific enough
            to predict this recovers most of the external sensitivity loss —
            and specific enough to be wrong, which makes it worth doing first.
          </li>
          <li>
            <b>Strengthen Stage 1, not Stage 2.</b> No filter can recover a
            candidate that was never generated, so the ceiling at 97.56% is a
            detector problem.
          </li>
          <li>
            <b>Run a prospective reader study.</b> Until a radiologist is
            timed, every workflow figure here is arithmetic on an assumption.
          </li>
          <li>
            <b>Obtain a dataset with enough negative scans</b> to make
            scan-level specificity a meaningful quantity rather than a
            degenerate one.
          </li>
          <li>
            <b>Add calibrated uncertainty and local explanation</b> before any
            claim about clinical interpretability is defensible.
          </li>
        </ol>
        <p className="chart-cap">
          None of this has been done, and nothing in this project claims
          otherwise.
        </p>
      </section>
    </>
  );
}
