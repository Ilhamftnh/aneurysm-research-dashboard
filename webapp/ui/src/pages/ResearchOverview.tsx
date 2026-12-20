import { useEffect, useState } from 'react';
import { api, type Matrix, type Maybe } from '../api';
import { DATASETS } from '../shell/routes';
import { Loading, Unavailable } from '../ui/primitives';

export function ResearchOverview() {
  const [cohorts, setCohorts] = useState<(Maybe<Matrix> | null)[]>([null, null]);
  useEffect(() => {
    let active = true;
    DATASETS.forEach((dataset, index) => {
      api.matrix(dataset.key).then(result => {
        if (active) setCohorts(current => current.map((item, i) => i === index ? result : item));
      });
    });
    return () => { active = false; };
  }, []);
  return <div className="research-introduction">
    <header className="education-heading">
      <p className="eyebrow">02 · Research overview</p>
      <h1>Reducing false positives in aneurysm detection</h1>
      <p className="lede">False-positive reduction in TOF-MRA intracranial aneurysm detection using 3D U-Net and radiomics.</p>
    </header>
    <section className="research-purpose" aria-labelledby="purpose-title">
      <div><p className="eyebrow">The detection problem</p><h2 id="purpose-title">Suspicious regions need review</h2>
        <p>A false positive is a region marked as a possible aneurysm that does not match an annotated aneurysm. Normal branch points, vessel loops, and imaging artefacts can resemble an aneurysm.</p></div>
      <div><p className="eyebrow">The research objective</p><h2>Reduce false positives</h2>
        <p>A second-stage filter removes candidates likely to be false positives. Evaluation measures both false-positive reduction and aneurysms retained after filtering.</p></div>
    </section>
    <section className="section" aria-labelledby="workflow-title">
      <header><h2 id="workflow-title">From scan to retained candidates</h2></header>
      <ol className="research-workflow">
        <li><span className="eyebrow">Stage 1</span><h3>3D U-Net detector</h3><p>Proposes candidate regions on recorded TOF-MRA scans.</p></li>
        <li><span className="eyebrow">Stage 2</span><h3>Radiomics-based filter</h3><p>Classifies candidates using extracted features and removes likely false positives.</p></li>
        <li><span className="eyebrow">Evaluation</span><h3>Retained candidates</h3><p>Measures false positives per scan and annotated aneurysms detected.</p></li>
      </ol>
      <a className="research-method-link" href="#pipeline">View the research pipeline</a>
    </section>
    <section className="section" aria-labelledby="cohorts-title">
      <header><h2 id="cohorts-title">Evaluation datasets</h2></header>
      <div className="research-cohorts">{DATASETS.map((dataset, index) => {
        const result = cohorts[index];
        return <article key={dataset.key}><p className="eyebrow">{dataset.detail}</p><h3>{dataset.name}</h3>
          {!result ? <Loading what="dataset counts" /> : !result.available ? <Unavailable reason={result.reason} /> :
            <dl><div><dt>Scans</dt><dd>{result.scans}</dd></div><div><dt>Annotated aneurysms</dt><dd>{result.lesions}</dd></div></dl>}
        </article>;
      })}</div>
    </section>
    <p className="prose">Recorded research results on previously collected scans. Not clinically validated.</p>
  </div>;
}
