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

/* These were three bullet lists of bare titles, eleven of them, pointing at
   pages that are not in the navigation. A title alone does not tell a
   reader whether "Feature analysis" is worth opening, so each now carries a
   line taken from what that page actually holds. */
type EvLink = { href: string; title: string; desc: string };

const EVIDENCE_LINKS: EvLink[] = [
  { href: '#limitations', title: 'Full limitations',
    desc: 'What these results do not support, and the three findings that block clinical use.' },
  { href: '#protocol', title: 'Evaluation protocol',
    desc: 'How each figure is defined and counted, so one page cannot disagree with another.' },
  { href: '#performance', title: 'Full results matrix',
    desc: 'Every recorded figure and column, at flag, aneurysm, scan and patient level.' },
  { href: '#exports', title: 'Exports and references',
    desc: 'The CSV tables every page here is read from, and the sources cited.' },
];

const BUILD_LINKS: EvLink[] = [
  { href: '#pipeline', title: 'Research pipeline',
    desc: 'Each stage, the file that implements it, and the output that proves it ran.' },
  { href: '#features', title: 'Feature analysis',
    desc: 'The 110 quantities PyRadiomics extracts, and the eleven LASSO kept.' },
  { href: '#training', title: 'Training and experiments',
    desc: 'Five-fold patient-grouped cross-validation, about 22 hours on one Apple M4.' },
  { href: '#comparison', title: 'Model comparison',
    desc: 'All eight systems and settings side by side, on both cohorts.' },
  { href: '#candidates', title: 'Candidate explorer',
    desc: 'Every flagged region in the cohort, one row each, filterable by model and setting.' },
  { href: '#examiner', title: 'Examiner questions',
    desc: '25 questions a sceptical examiner would ask, answered from the frozen results.' },
];

const LEARN_LINKS: EvLink[] = [
  { href: '#scan-guide', title: 'How to read the brain scan',
    desc: 'The three views of one scan, and what the marks on them mean.' },
  { href: '#aneurysms/brain', title: 'Understanding aneurysms',
    desc: 'Seven illustrated steps, from where the arteries run to what this detector looks for.' },
  { href: '#atlas', title: 'Artery atlas',
    desc: 'The circle of Willis and the vessels around it, where almost every aneurysm here sits.' },
  { href: '#rupture', title: 'What rupture is',
    desc: 'A healthy artery wall, a bulge in one, and what happens when it gives way.' },
];

function LinkCards({ links, label }: { links: EvLink[]; label: string }) {
  return (
    <nav className="evidence-next" aria-label={label}>
      {links.map(l => (
        <a className="evidence-next-card" key={l.href} href={l.href}>
          <span className="t">{l.title}</span>
          <span className="d">{l.desc}</span>
        </a>
      ))}
    </nav>
  );
}

function composition(counts: Counts, matrix: Maybe<Matrix>, unit: Unit): DistSlice[] | null {
  const baseline = matrix.available
    ? matrix.rows.find(row => row.family === 'baseline')
    : undefined;
  switch (unit) {
    case 'patients':
      return baseline ? [
        { label: 'With an aneurysm marked in the dataset', value: baseline.patient.positive, cls: 'has' },
        { label: 'No aneurysm marked in the dataset', value: baseline.patient.control, cls: 'mute' },
      ] : null;
    case 'scans':
      return [
        { label: 'With an aneurysm marked in the dataset', value: counts.scans_with_aneurysm, cls: 'has' },
        { label: 'No aneurysm marked in the dataset', value: counts.control_scans, cls: 'mute' },
      ];
    case 'lesions':
      return [
        { label: 'Found by the first model', value: counts.aneurysms - counts.missed_lesions, cls: 'found' },
        { label: 'Missed by the first model', value: counts.missed_lesions, cls: 'lost' },
      ];
    case 'candidates':
      return [
        { label: 'Flags that matched a dataset mark', value: counts.true_positives, cls: 'found' },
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
        <LinkCards links={EVIDENCE_LINKS} label="The evidence behind these pages" />
      </RevealSection>

      <RevealSection aria-labelledby="evidence-reference-heading">
        <h2 id="evidence-reference-heading">Reference material</h2>
        <h3 className="evidence-sub">How the system was built and checked</h3>
        <LinkCards links={BUILD_LINKS} label="How the system was built and checked" />
        <h3 className="evidence-sub">Background on aneurysms</h3>
        <LinkCards links={LEARN_LINKS} label="Background on aneurysms" />
      </RevealSection>
    </div>
  );
}
