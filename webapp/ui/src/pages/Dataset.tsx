import { useEffect, useState } from 'react';
import { api, int, pct, type Counts, type Dataset, type Matrix, type Maybe, type Summary } from '../api';
import { Disclosure, Loading, Note, Segmented, Unavailable, useDataset } from '../ui/primitives';
import { RevealSection } from '../ui/Reveal';
import { Distribution, type DistSlice } from '../charts/Distribution';
import { DATASETS } from '../shell/routes';
import './evidence.css';

type Unit = 'patients' | 'scans' | 'lesions' | 'candidates';
const UNITS: { value: Unit; label: string }[] = [
  { value: 'patients', label: 'Patients' },
  { value: 'scans', label: 'Scans' },
  { value: 'lesions', label: 'Aneurysms' },
  { value: 'candidates', label: 'Flags' },
];

interface DatasetEvidence {
  summary: Maybe<Summary>;
  matrix: Maybe<Matrix>;
}

function composition(counts: Counts, matrix: Maybe<Matrix>, unit: Unit): DistSlice[] | null {
  const baseline = matrix.available
    ? matrix.rows.find(row => row.family === 'baseline')
    : undefined;
  switch (unit) {
    case 'patients':
      return baseline ? [
        { label: 'With an aneurysm marked in the dataset', value: baseline.patient.positive, cls: 'b' },
        { label: 'No aneurysm marked in the dataset', value: baseline.patient.control, cls: 'mute' },
      ] : null;
    case 'scans':
      return [
        { label: 'With an aneurysm marked in the dataset', value: counts.scans_with_aneurysm, cls: 'b' },
        { label: 'No aneurysm marked in the dataset', value: counts.control_scans, cls: 'mute' },
      ];
    case 'lesions':
      return [
        { label: 'Found by the first model', value: counts.aneurysms - counts.missed_lesions, cls: 'b' },
        { label: 'Missed by the first model', value: counts.missed_lesions, cls: 'c' },
      ];
    case 'candidates':
      return [
        { label: 'Flags that matched a dataset mark', value: counts.true_positives, cls: 'b' },
        { label: 'False alarms', value: counts.false_positives, cls: 'mute' },
      ];
  }
}

function DatasetCard({ item, evidence }: { item: (typeof DATASETS)[number]; evidence: DatasetEvidence }) {
  const counts = evidence.summary.available ? evidence.summary.counts : null;
  const aggressive = evidence.matrix.available
    ? evidence.matrix.rows.find(row => row.family === 'rf' && row.setting === 'Aggressive')
    : undefined;
  return (
    <article className="evidence-card">
      <p className="evidence-card-context">{item.detail}</p>
      <h3>{item.name}</h3>
      {counts ? (
        <>
          <dl className="evidence-counts">
            <div><dt>Patients</dt><dd>{int(counts.patients)}</dd></div>
            <div><dt>Scans</dt><dd>{int(counts.scans)}</dd></div>
            <div><dt>Marked aneurysms</dt><dd>{int(counts.aneurysms)}</dd></div>
          </dl>
          <p>
            {int(counts.scans_with_aneurysm)} scans with a marked aneurysm · {int(counts.control_scans)} with none marked
          </p>
          <p>
            {counts.control_scans === 0
              ? 'Every scan contains an annotated aneurysm, so scan-level specificity cannot be calculated.'
              : aggressive?.scan.specificity_pct != null
                ? `With Hybrid-RF at the Aggressive setting, ${int(aggressive.scan.tn)} of ${int(counts.control_scans)} control scans had no flagged region (scan-level specificity ${pct(aggressive.scan.specificity_pct, 1)}).`
                : 'Scan-level specificity is unavailable.'}
          </p>
          <p className="evidence-accession">OpenNeuro <code>{counts.accession}</code></p>
        </>
      ) : (
        <Unavailable reason={evidence.summary.available ? 'Dataset counts unavailable.' : evidence.summary.reason} />
      )}
    </article>
  );
}

export function DatasetPage({ sub }: { sub?: string | null }) {
  const { dataset } = useDataset();
  const [compositionDataset, setCompositionDataset] = useState<Dataset>(dataset);
  const [evidence, setEvidence] = useState<Record<Dataset, DatasetEvidence> | null>(null);
  const [unit, setUnit] = useState<Unit>(() => UNITS.find(item => item.value === sub)?.value ?? 'scans');

  useEffect(() => {
    const linkedUnit = UNITS.find(item => item.value === sub);
    if (linkedUnit) setUnit(linkedUnit.value);
  }, [sub]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.summary('internal'), api.matrix('internal'),
      api.summary('external'), api.matrix('external'),
    ]).then(([internalSummary, internalMatrix, externalSummary, externalMatrix]) => {
      if (!active) return;
      setEvidence({
        internal: { summary: internalSummary, matrix: internalMatrix },
        external: { summary: externalSummary, matrix: externalMatrix },
      });
    });
    return () => { active = false; };
  }, []);

  const selected = evidence?.[compositionDataset];
  const selectedDataset = DATASETS.find(item => item.key === compositionDataset)!;
  const slices = selected?.summary.available
    ? composition(selected.summary.counts, selected.matrix, unit)
    : null;
  const compositionError = selected && !selected.summary.available ? selected.summary.reason
    : selected && !selected.matrix.available ? selected.matrix.reason
    : 'Baseline patient counts are unavailable.';
  const development = evidence?.internal.summary.available ? evidence.internal.summary.development
    : evidence?.external.summary.available ? evidence.external.summary.development
    : null;

  return (
    <div className="evidence-page">
      <header className="evidence-title">
        <h1>Datasets and evidence</h1>
        <p>See which scans were evaluated, how results were calculated, and where the evidence is limited.</p>
      </header>

      <RevealSection aria-labelledby="evidence-datasets-heading">
        <h2 id="evidence-datasets-heading">The two test datasets</h2>
        {evidence ? (
          <div className="evidence-cards">
            {DATASETS.map(item => <DatasetCard key={item.key} item={item} evidence={evidence[item.key]} />)}
          </div>
        ) : <Loading what="the test datasets" />}
        <Note kind="info">
          These datasets contain a high share of people with aneurysms. If the software were tested in a general screening population, the share of flags that are correct could differ.
        </Note>
      </RevealSection>

      <RevealSection aria-labelledby="evidence-composition-heading">
        <h2 id="evidence-composition-heading">What’s in each dataset?</h2>
        <div className="evidence-controls">
          <label className="evidence-dataset">
            <span>Dataset</span>
            <select value={compositionDataset} onChange={event => setCompositionDataset(event.target.value as Dataset)}>
              {DATASETS.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
            </select>
          </label>
          <Segmented<Unit> label="Count by" size="sm" value={unit} onChange={setUnit} options={UNITS} />
        </div>
        {!selected && <Loading what="the dataset breakdown" />}
        {selected && !slices && <Unavailable reason={compositionError} />}
        {slices && <Distribution slices={slices} unit={unit === 'lesions' ? 'aneurysms' : unit === 'candidates' ? 'flags' : unit} caption={selectedDataset.name} />}
      </RevealSection>

      <RevealSection aria-labelledby="evidence-method-heading">
        <h2 id="evidence-method-heading">Methods and limitations</h2>
        <Disclosure summary="Development and patient-level split">
          <p className="prose">
            The researchers trained the detector and chose the filters and their settings using the
            {development ? <> development dataset of {int(development.patients)} patients and {int(development.scans)} scans.</>
              : ' development dataset.'}
            {' '}They kept all scans from the same person together when splitting examples for training and testing.
          </p>
        </Disclosure>
        <Disclosure summary="Evaluation provenance">
          <p className="prose">
            The first analysis used predictions from scans the model had already trained on to choose filter settings. Its results were withdrawn. The corrected analysis used predictions on examples held out from training, then applied the same fixed settings to both test datasets.
          </p>
        </Disclosure>
        <Disclosure summary="Reference annotations and exclusions">
          <ul className="prose">
            <li>In some Lausanne scans, the source dataset marked the aneurysm with an approximate sphere.</li>
            <li>The Brisbane markings had to be aligned with the scans before comparison.</li>
            <li>Brisbane contributed 50 of 61 scans with markings. Some scans were excluded because the images and markings did not line up or had different numbers of slices.</li>
          </ul>
        </Disclosure>
        <ul className="evidence-links">
          <li><a href="#limitations">Full limitations</a></li>
          <li><a href="#protocol">Metric definitions and evaluation protocol</a></li>
          <li><a href="#performance">Full results matrix</a></li>
          <li><a href="#exports">Exports and references</a></li>
        </ul>
      </RevealSection>

      <RevealSection aria-labelledby="evidence-reference-heading">
        <h2 id="evidence-reference-heading">Reference material</h2>
        <Disclosure summary="Model development and audit details">
          <ul className="evidence-links">
            <li><a href="#pipeline">Research pipeline</a></li>
            <li><a href="#features">Feature analysis</a></li>
            <li><a href="#training">Training and experiments</a></li>
            <li><a href="#comparison">Model comparison</a></li>
            <li><a href="#candidates">Candidate explorer</a></li>
            <li><a href="#examiner">Examiner questions</a></li>
          </ul>
        </Disclosure>
        <Disclosure summary="Aneurysm and anatomy education">
          <ul className="evidence-links">
            <li><a href="#scan-guide">What an aneurysm is and how to read a scan</a></li>
            <li><a href="#aneurysms/brain">Guided anatomy tour</a></li>
            <li><a href="#atlas">Artery atlas</a></li>
            <li><a href="#rupture">Rupture education</a></li>
          </ul>
        </Disclosure>
      </RevealSection>
    </div>
  );
}
