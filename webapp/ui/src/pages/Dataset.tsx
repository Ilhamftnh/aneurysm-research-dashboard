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
  { value: 'candidates', label: 'Candidates' },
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
  { href: '#limitations', title: 'Limits of this study',
    desc: 'What the results do not show, and why the system is not ready for clinics.' },
  { href: '#protocol', title: 'How each number is counted',
    desc: 'The definition of every measure on this dashboard.' },
  { href: '#performance', title: 'Full results table',
    desc: 'Every result, counted by candidate, aneurysm, scan and patient.' },
  { href: '#exports', title: 'Data files and references',
    desc: 'Download the result tables and see the sources.' },
];

const BUILD_LINKS: EvLink[] = [
  { href: '#pipeline', title: 'Steps of the project',
    desc: 'Each step, its code file and its output.' },
  { href: '#features', title: 'All radiomics measurements',
    desc: 'The 110 measurements that were taken, and the 11 that were kept.' },
  { href: '#training', title: 'How the models were trained',
    desc: 'Five training rounds, about 22 hours on one Apple M4 computer.' },
  { href: '#comparison', title: 'Model comparison details',
    desc: 'All 8 systems, at both hospitals.' },
  { href: '#candidates', title: 'List of all candidates',
    desc: 'Every spot the 3D U-Net marked, one row each.' },
  { href: '#examiner', title: 'Examiner questions',
    desc: '25 questions an examiner may ask, with answers.' },
];

const LEARN_LINKS: EvLink[] = [
  { href: '#scan-guide', title: 'How to read the brain scan',
    desc: 'The three views of one scan, and what the marks on them mean.' },
  { href: '#aneurysms/brain', title: 'What is an aneurysm?',
    desc: 'Seven steps with a 3D model.' },
  { href: '#atlas', title: 'Map of the brain arteries',
    desc: 'The main brain arteries, where aneurysms form.' },
  { href: '#rupture', title: 'How an aneurysm bursts',
    desc: 'What happens when the artery wall breaks.' },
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
        { label: 'With an aneurysm', value: baseline.patient.positive, cls: 'has' },
        { label: 'Healthy, no aneurysm', value: baseline.patient.control, cls: 'mute' },
      ] : null;
    case 'scans':
      return [
        { label: 'With an aneurysm', value: counts.scans_with_aneurysm, cls: 'has' },
        { label: 'Healthy, no aneurysm', value: counts.control_scans, cls: 'mute' },
      ];
    case 'lesions':
      return [
        { label: 'Found by the 3D U-Net', value: counts.aneurysms - counts.missed_lesions, cls: 'found' },
        { label: 'Missed by the 3D U-Net', value: counts.missed_lesions, cls: 'lost' },
      ];
    case 'candidates':
      return [
        { label: 'Real aneurysm', value: counts.true_positives, cls: 'found' },
        { label: 'False positives', value: counts.false_positives, cls: 'mute' },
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
            <div><dt>Aneurysms</dt><dd>{int(counts.aneurysms)}</dd></div>
          </dl>
          <p>
            {int(counts.scans_with_aneurysm)} scans with an aneurysm, {int(counts.control_scans)} healthy scans
          </p>
          <p>
            {counts.control_scans === 0
              ? 'Every scan here has an aneurysm. There are no healthy scans, so specificity cannot be calculated.'
              : aggressive?.scan.specificity_pct != null
                ? `With the Random Forest filter at Aggressive, ${int(aggressive.scan.tn)} of ${int(counts.control_scans)} healthy scans had no marks left (specificity ${pct(aggressive.scan.specificity_pct, 1)}).`
                : 'Specificity is not available.'}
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
    : 'Patient counts are not available.';
  const development = evidence?.internal.summary.available ? evidence.internal.summary.development
    : evidence?.external.summary.available ? evidence.external.summary.development
    : null;

  return (
    <div className="evidence-page">
      <header className="page-head">
        <h1>Data and methods</h1>
        <p>The scans used to test the system, how the tests were done, and the limits of the results.</p>
      </header>

      <RevealSection aria-labelledby="evidence-datasets-heading">
        <h2 id="evidence-datasets-heading">Test scans from two hospitals</h2>
        {evidence ? (
          <div className="evidence-cards">
            {DATASETS.map(item => <DatasetCard key={item.key} item={item} evidence={evidence[item.key]} />)}
          </div>
        ) : <Loading what="the test datasets" />}
        <Note kind="info">
          Many people in these test sets have an aneurysm. In the general population far fewer do, so a smaller share of the marked spots would be real aneurysms.
        </Note>
      </RevealSection>

      <RevealSection aria-labelledby="evidence-composition-heading">
        <h2 id="evidence-composition-heading">Number of patients, scans, aneurysms and candidates</h2>
        <div className="evidence-controls">
          <label className="evidence-dataset">
            <span>Test set</span>
            <select value={compositionDataset} onChange={event => setCompositionDataset(event.target.value as Dataset)}>
              {DATASETS.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
            </select>
          </label>
          <Segmented<Unit> label="Count by" size="sm" value={unit} onChange={setUnit} options={UNITS} />
        </div>
        {!selected && <Loading what="the dataset breakdown" />}
        {selected && !slices && <Unavailable reason={compositionError} />}
        {slices && <Distribution slices={slices} unit={unit === 'lesions' ? 'aneurysms' : unit === 'candidates' ? 'candidates' : unit} caption={selectedDataset.name} />}
      </RevealSection>

      <RevealSection aria-labelledby="evidence-method-heading">
        <h2 id="evidence-method-heading">How the tests were done</h2>
        <Disclosure summary="Training scans were kept separate from test scans">
          <p className="prose">
            The 3D U-Net and the filters were trained, and the settings were chosen, on a separate set:
            {development ? <> {int(development.patients)} patients and {int(development.scans)} scans.</>
              : ' the training scans.'}
            {' '}All scans from one person were kept together, so nobody was in both training and testing.
          </p>
        </Disclosure>
        <Disclosure summary="An earlier analysis was corrected">
          <p className="prose">
            The first analysis chose the filter settings using scans that the model had already seen in training. Those results were withdrawn. The corrected analysis used scans that the model had not seen, then used the same fixed settings on both test sets.
          </p>
        </Disclosure>
        <Disclosure summary="How aneurysms were marked, and which scans were left out">
          <ul className="prose">
            <li>In some Lausanne scans, the aneurysm was marked with a simple sphere, not its exact shape.</li>
            <li>The Royal Brisbane marks had to be lined up with the scans first.</li>
            <li>50 of the 61 marked Royal Brisbane scans were used. The others were left out because the images and marks did not line up, or had different numbers of slices.</li>
          </ul>
        </Disclosure>
        <LinkCards links={EVIDENCE_LINKS} label="The evidence behind these pages" />
      </RevealSection>

      <RevealSection aria-labelledby="evidence-reference-heading">
        <h2 id="evidence-reference-heading">More pages</h2>
        <h3 className="evidence-sub">How the system was built</h3>
        <LinkCards links={BUILD_LINKS} label="How the system was built" />
        <h3 className="evidence-sub">Background on aneurysms</h3>
        <LinkCards links={LEARN_LINKS} label="Background on aneurysms" />
      </RevealSection>
    </div>
  );
}
