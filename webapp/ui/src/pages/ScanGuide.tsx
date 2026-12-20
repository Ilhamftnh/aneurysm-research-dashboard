import { useEffect, useState, type ReactNode } from 'react';
import { api, type Maybe, type ScanReview } from '../api';
import '../styles/scan-guide.css';

const PLANES = [
  {
    key: 'axial', name: 'Axial', view: 'Top-down view',
    description: 'A horizontal slice across the head. Move through these slices to explore different levels from the base to the top of the head.',
    depth: 2, horizontal: 0, vertical: 1,
  },
  {
    key: 'coronal', name: 'Coronal', view: 'Front view',
    description: 'A front-facing slice through the head. Move through these slices to explore layers between the face and the back of the head.',
    depth: 1, horizontal: 0, vertical: 2,
  },
  {
    key: 'sagittal', name: 'Sagittal', view: 'Side view',
    description: 'A side-facing slice through the head. Move through these slices to explore layers between the person’s left and right sides.',
    depth: 0, horizontal: 1, vertical: 2,
  },
] as const;

type Plane = (typeof PLANES)[number];
type PlaneKey = Plane['key'];

const DIRECTIONS: Record<string, { opposite: string; name: string; plain: string }> = {
  R: { opposite: 'L', name: 'Right', plain: 'the person’s right' },
  L: { opposite: 'R', name: 'Left', plain: 'the person’s left' },
  A: { opposite: 'P', name: 'Anterior', plain: 'the front of the head' },
  P: { opposite: 'A', name: 'Posterior', plain: 'the back of the head' },
  S: { opposite: 'I', name: 'Superior', plain: 'the top of the head' },
  I: { opposite: 'S', name: 'Inferior', plain: 'the base of the head' },
};

export function ScanGuide() {
  const [planeKey, setPlaneKey] = useState<PlaneKey>('axial');
  const [slice, setSlice] = useState<Partial<Record<PlaneKey, number>>>({});
  const [example, setExample] = useState<Maybe<ScanReview> | null>(null);
  const plane = PLANES.find(item => item.key === planeKey)!;

  useEffect(() => {
    let active = true;
    async function loadExample() {
      const scans = await api.scans('internal');
      if (!active) return;
      if (!scans.available) { setExample(scans); return; }

      const recorded = scans.rows.find(row => row.has_volume && row.aneurysms > 0)
        ?? scans.rows.find(row => row.has_volume);
      if (!recorded) {
        setExample({ available: false, reason: 'An example image is unavailable.' });
        return;
      }

      const review = await api.review(recorded.subject_id);
      if (active) {
        setExample(review.available && review.subject_id !== recorded.subject_id
          ? { available: false, reason: 'The example image does not match the selected study.' }
          : review);
      }
    }
    void loadExample();
    return () => { active = false; };
  }, []);

  return (
    <div className="scan-guide">
      <header className="guide-intro">
        <div>
          <h1>How to read the brain scan</h1>
          <p>Explore three views of the same recorded scan and learn what the marks in Scan Review mean.</p>
        </div>
        <a className="btn primary" href="#studio">Open Scan Review</a>
      </header>

      {/* This page is about reading a scan. What an aneurysm IS has a page of
          its own, with the illustration to show it, so this says the one
          sentence a reader needs here and hands the rest over rather than
          starting a second explanation beside a flat CSS diagram of a tube
          with a blob on it. */}
      <section className="guide-aneurysm" aria-labelledby="guide-aneurysm-title">
        <div>
          <h2 id="guide-aneurysm-title">What is a brain aneurysm?</h2>
          <p>An aneurysm is a bulge in a weakened part of an artery wall. Brain arteries are blood
            vessels that supply blood to the brain. If an aneurysm bursts, it can cause bleeding
            around the brain.</p>
          <p className="guide-handoff">
            That is as much as this page needs. The illustrated version — where the arteries run,
            how a wall gives way, and what this project’s detector is looking for — is seven short
            steps on its own page.
          </p>
          <a className="btn primary" href="#aneurysms/aneurysm">Understanding aneurysms</a>
        </div>
      </section>

      <section className="guide-planes" aria-labelledby="guide-planes-title">
        <header>
          <h2 id="guide-planes-title">Three views of the same scan</h2>
          <p>A slice is one thin layer of the scan. Choose a view, then move the slider to see other layers.</p>
        </header>
        <fieldset className="guide-plane-options">
          <legend>Brain view</legend>
          {PLANES.map(option => (
            <label key={option.key} className="guide-plane-option">
              <input type="radio" name="scan-guide-plane" value={option.key}
                checked={option.key === planeKey} onChange={() => setPlaneKey(option.key)} />
              <span><strong>{option.name}</strong><small>{option.view}</small></span>
            </label>
          ))}
        </fieldset>

        <div className="guide-example">
          {example?.available ? (
            <ExampleScan review={example} plane={plane} index={slice[plane.key]}
              setIndex={index => setSlice(previous => ({ ...previous, [plane.key]: index }))} />
          ) : (
            <div className="guide-example-placeholder" role="status">
              {example ? 'The example image is unavailable.' : 'Loading the example scan…'}
            </div>
          )}

          <div className="guide-example-context">
            <p className="guide-plane-description" aria-live="polite">
              <strong>{plane.name} · {plane.view}</strong>{' '}{plane.description}
            </p>
            <h3>Use the letters to find your bearings</h3>
            <dl className="guide-direction-list">
              <div><dt>L / R</dt><dd>The person’s left / right</dd></div>
              <div><dt>A / P</dt><dd>Front / back of the head</dd></div>
              <div><dt>S / I</dt><dd>Top / base of the head</dd></div>
            </dl>
            <p>The letters describe the person in the scan, regardless of which side of the screen they appear on.</p>
          </div>
        </div>
      </section>

      <section className="guide-interpretation" aria-labelledby="guide-interpretation-title">
        <h2 id="guide-interpretation-title">What the scan and its marks show</h2>
        <dl>
          <div>
            <dt>Bright areas</dt>
            <dd>Time-of-flight MR angiography (TOF-MRA) is an MRI technique that helps show blood vessels. Flowing blood often looks bright, and other bright areas can appear on the scan too.</dd>
          </div>
          <div>
            <dt>Computer flag</dt>
            <dd>A location the computer marked for a closer look. In the study results, a false alarm is a flag without a matching expert reference mark.</dd>
          </div>
          <div>
            <dt>Expert reference mark</dt>
            <dd>A recorded location of an aneurysm in the original research dataset. It gives the study a known location to compare with the computer’s flags.</dd>
          </div>
        </dl>
      </section>

      <footer className="guide-references" aria-label="Scan guide sources">
        <a href="https://www.ninds.nih.gov/sites/default/files/2025-05/cerebral-aneurysms.pdf" target="_blank" rel="noreferrer">NIH aneurysm guide (PDF)</a>
        <a href="https://training.seer.cancer.gov/anatomy/body/terminology.html" target="_blank" rel="noreferrer">NCI anatomy terms</a>
        <a href="https://pubmed.ncbi.nlm.nih.gov/34374455/" target="_blank" rel="noreferrer">TOF-MRA research</a>
      </footer>
    </div>
  );
}

function ExampleScan({ review, plane, index, setIndex }: {
  review: ScanReview; plane: Plane; index?: number; setIndex: (index: number) => void;
}) {
  const total = review.shape[plane.depth];
  const selected = index ?? Math.floor(total / 2);
  const source = `/api/scan/${encodeURIComponent(review.subject_id)}/slice.png?plane=${plane.key}&index=${selected}`;
  const horizontal = review.axes?.[plane.horizontal];
  const vertical = review.axes?.[plane.vertical];
  const moving = review.axes?.[plane.depth];
  const ratio = review.shape[plane.horizontal] * (review.spacing_mm?.[plane.horizontal] ?? 1)
    / (review.shape[plane.vertical] * (review.spacing_mm?.[plane.vertical] ?? 1));
  const oriented = horizontal && vertical && DIRECTIONS[horizontal] && DIRECTIONS[vertical];

  return (
    <figure className="guide-scan">
      <figcaption><strong>{plane.name}</strong><span>Recorded research scan</span></figcaption>
      <div className="guide-scan-stage">
        <ExampleImage key={source} src={source} ratio={ratio} alt={`${plane.name} slice ${selected + 1} of ${total}`}>
          {oriented && (
            <>
              <Direction letter={DIRECTIONS[horizontal].opposite} edge="left" />
              <Direction letter={horizontal} edge="right" />
              <Direction letter={vertical} edge="top" />
              <Direction letter={DIRECTIONS[vertical].opposite} edge="bottom" />
            </>
          )}
        </ExampleImage>
      </div>
      <div className="guide-slice-control">
        <label htmlFor="guide-slice">Slice <span>{selected + 1} of {total}</span></label>
        <input type="range" id="guide-slice" min={0} max={total - 1} value={selected}
          aria-valuetext={`${selected + 1} of ${total}`}
          onChange={event => setIndex(Number(event.target.value))} />
        {moving && DIRECTIONS[moving] && <p>Higher numbers move toward {DIRECTIONS[moving].plain}.</p>}
        {!oriented && <p>Orientation letters are unavailable for this scan.</p>}
        {review.obliquity_deg != null && review.obliquity_deg > 1 && (
          <p>This scan was taken at an angle. Letters show the closest direction.</p>
        )}
      </div>
    </figure>
  );
}

function Direction({ letter, edge }: { letter: string; edge: string }) {
  return <abbr className={`guide-orientation guide-orientation-${edge}`} title={DIRECTIONS[letter].name}>{letter}</abbr>;
}

function ExampleImage({ src, alt, ratio, children }: {
  src: string; alt: string; ratio: number; children: ReactNode;
}) {
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  return (
    <div className="guide-scan-slice" style={{ width: `min(100%, ${290 * ratio}px)`, aspectRatio: ratio }}>
      <img src={src} alt={alt} hidden={state !== 'ready'}
        onLoad={() => setState('ready')} onError={() => setState('unavailable')} />
      {state === 'ready' ? children : (
        <span className="guide-image-status" role="status">{state === 'loading' ? 'Loading slice…' : 'Slice unavailable.'}</span>
      )}
    </div>
  );
}
