/* Understanding aneurysms — a guided sequence beside one 3D scene.
 *
 * Seven steps, each with one job: where the arteries are, what a healthy
 * artery looks like, what an aneurysm is, what rupture means, why finding
 * one may matter, and where this project's detector fits. The canvas sits
 * beside the text (above it on narrow screens), never under it, so the
 * anatomy is never veiled by a reading scrim.
 *
 * Scroll still drives the scene, but nothing snaps: each step is an
 * ordinary block of the page, and an IntersectionObserver hands the scene
 * to whichever one is being read. The step bar jumps straight to any step.
 * Steps 3-5 share one camera position and one vessel, so healthy, aneurysm
 * and rupture differ only in the thing that changes.
 *
 * Everything in the canvas is an illustration and is labelled as one. The
 * statistics are the cited ones served by /api/medical-facts and the
 * project figures reported in Chapter 4.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type Fact } from '../api';
import { Disclosure, Loading, Note, Segmented, Toggle } from '../ui/primitives';
import { Viewport } from '../three/Viewport';
import {
  createAnatomyScene,
  type AnatomyHandle, type Detection, type Mode, type Stage,
} from '../three/AnatomyScene';

type StepId = 'brain' | 'arteries' | 'healthy' | 'aneurysm' | 'rupture'
            | 'detection' | 'research';

interface Step {
  id: StepId;
  short: string;          // step-bar label
  stage: Stage;
  mode?: Mode;
  title: string;
  body: ReactNode;
  look: string;           // "what to look at" caption
  alt: string;            // text equivalent of the illustration
}

const REDUCED = typeof window !== 'undefined' &&
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

const STEPS: Step[] = [
  {
    id: 'brain', short: 'Brain', stage: 'brain',
    title: 'The brain and its arteries',
    body: <>The brain is supplied by arteries that run over its surface and
      underneath it. The ones this project studies lie at the base of the
      brain, in the thin fluid-filled space between the brain and its
      coverings.</>,
    look: 'Look for the red arteries branching over the pale brain surface.',
    alt: 'Side view of an anatomical brain model with red arteries running ' +
         'over the surface, and the cerebellum and brainstem below.',
  },
  {
    id: 'arteries', short: 'Circle of Willis', stage: 'arteries',
    title: 'A ring of arteries at the base',
    body: <>Two internal carotid arteries come up the front of the neck and
      the basilar artery comes up the back. At the base of the brain they
      join in a ring, the <b>Circle of Willis</b>, and branch outward from
      it. Most brain aneurysms form on this ring or on the first branches
      leading off it.</>,
    look: 'The brain is hidden and the view is from below, so the ring shows.',
    alt: 'The arteries alone, seen from below, showing the circle of Willis ' +
         'with the carotid, basilar and middle cerebral arteries ' +
         'labelled.',
  },
  {
    id: 'healthy', short: 'Healthy', stage: 'aneurysm', mode: 'normal',
    title: 'A healthy artery',
    body: <>Close up, one artery divides into two. The wall is smooth and
      even all the way round, and blood passes the branch point without
      pooling. Branch points matter because flowing blood strikes the wall
      there head-on.</>,
    look: 'Follow the moving dots: that is the direction of blood flow.',
    alt: 'Close-up of one artery dividing into two branches, with a smooth ' +
         'wall of even thickness and dots showing blood flowing through.',
  },
  {
    id: 'aneurysm', short: 'Aneurysm', stage: 'aneurysm', mode: 'unruptured',
    title: 'An aneurysm: a bulge in the wall',
    body: <>The same artery, the same view. One weakened patch of wall has
      ballooned outward into a pouch, joined to the artery by a narrower
      neck. In this illustration it is about 5.6&nbsp;mm across. The wall is
      still intact. Most aneurysms like this cause no symptoms and are found
      by chance on a scan done for another reason.</>,
    look: 'Compare with the healthy view: only the bulge has changed.',
    alt: 'The same artery with a rounded pouch bulging from the wall at the ' +
         'branch point, labelled dome, neck and parent artery.',
  },
  {
    id: 'rupture', short: 'Rupture', stage: 'aneurysm', mode: 'rupture',
    title: 'If the wall gives way',
    body: <>When an aneurysm ruptures, blood escapes from the artery into the
      space around the brain. This is called a <b>subarachnoid
      haemorrhage</b> and it is a medical emergency. Most aneurysms never
      rupture, and this illustration does not predict whether any one will.</>,
    look: 'The shaded region marks where blood collects, not how it moves.',
    alt: 'The same aneurysm with a softly shaded region around its dome ' +
         'marking blood in the space around the brain.',
  },
  {
    id: 'detection', short: 'Why detect', stage: 'detection',
    title: 'Why finding one may matter',
    body: <>An aneurysm that has been found can be assessed: its size, shape
      and location help doctors judge the risk and decide whether to monitor
      or treat it. One that is missed on a scan cannot be assessed. That is
      why a detector must find aneurysms reliably, and also why it must not
      bury the reader in false alarms.</>,
    look: 'Switch between the three outcomes a detector can produce.',
    alt: 'The artery with markers showing where an AI detector flagged a ' +
         'region and where the reference annotation lies.',
  },
  {
    id: 'research', short: 'This research', stage: 'detection',
    title: 'Where this project fits',
    body: <>This project works on recorded TOF-MRA scans. A first-stage
      detector proposes candidate regions; a second-stage filter removes the
      ones that are likely false positives. It detects and filters. It does
      not measure rupture risk, recommend treatment, or diagnose
      anyone.</>,
    look: 'The figures below are from the held-out test set (Chapter 4).',
    alt: 'The same detection illustration as the previous step.',
  },
];

const DETECTIONS: {
  value: Detection; label: string; title: string; body: string;
  tone: 'ok' | 'warn' | 'bad';
}[] = [
  { value: 'true', label: 'True detection', tone: 'ok',
    title: 'A real aneurysm, and the detector flagged it.',
    body: 'The bracket (where the AI looked) sits on the ring (the ' +
          'reference annotation). This is the outcome everything else is ' +
          'measured against.' },
  { value: 'false', label: 'False alarm', tone: 'warn',
    title: 'Nothing is wrong, and the detector flagged it anyway.',
    body: 'The bulge it reacted to is the outer wall of a normal branch ' +
          'point. No harm is done, but a reader has to stop, check and ' +
          'dismiss it.' },
  { value: 'missed', label: 'Missed aneurysm', tone: 'bad',
    title: 'A real aneurysm, and no flag.',
    body: 'The reference ring is there but no bracket. This is the error ' +
          'that matters most, and a false-alarm filter can add to it.' },
];

export function Aneurysms({ sub }: { sub?: string | null }) {
  const scene = useRef<AnatomyHandle | null>(null);
  const subId = (sub === 'vessel' ? 'healthy' : sub) as StepId | undefined;
  const initialIdx = Math.max(0, STEPS.findIndex(s => s.id === subId));

  const [cur, setCur] = useState(initialIdx);
  const [detection, setDetection] = useState<Detection>('true');
  const [transparent, setTransparent] = useState(false);
  const [flowOn, setFlowOn] = useState(!REDUCED);
  const [model, setModel] = useState<'loading' | 'real' | 'schematic'>(
    'loading');
  const [facts, setFacts] = useState<Fact[] | null>(null);

  const refs = useRef<(HTMLElement | null)[]>([]);
  const steering = useRef(false);
  const curRef = useRef(cur);

  useEffect(() => {
    api.facts().then(f => { if (f.available) setFacts(f.rows); });
  }, []);

  function apply(i: number, animate = true) {
    const s = STEPS[i];
    curRef.current = i;
    setCur(i);
    const h = scene.current;
    if (!h) return;
    if (s.mode) h.setMode(s.mode);
    h.setStage(s.stage, animate);
    history.replaceState(null, '', `#aneurysms/${s.id}`);
  }

  /* Scroll hands the scene to the step being read. The reading band is
     the middle of the viewport on wide screens and the strip below the
     sticky canvas on narrow ones. */
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 999px)').matches;
    const io = new IntersectionObserver(entries => {
      if (steering.current) return;
      const hit = entries.filter(e => e.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!hit) return;
      const i = Number((hit.target as HTMLElement).dataset.i);
      if (!Number.isNaN(i) && i !== curRef.current) apply(i);
    }, { rootMargin: narrow ? '-62% 0px -26% 0px' : '-42% 0px -42% 0px',
         threshold: 0 });
    refs.current.forEach(el => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  /* Deep link: land on that step without animation. */
  useEffect(() => {
    if (!subId) return;
    const i = STEPS.findIndex(s => s.id === subId);
    if (i < 0) return;
    steering.current = true;
    apply(i, false);
    const r = requestAnimationFrame(() => requestAnimationFrame(() =>
      refs.current[i]?.scrollIntoView({ block: 'start', behavior: 'auto' })));
    const t = setTimeout(() => { steering.current = false; }, 500);
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub]);

  function jump(i: number) {
    steering.current = true;
    apply(i);
    refs.current[i]?.scrollIntoView({ block: 'start',
      behavior: REDUCED ? 'auto' : 'smooth' });
    const head = refs.current[i]?.querySelector('h2') as HTMLElement | null;
    head?.focus({ preventScroll: true });
    setTimeout(() => { steering.current = false; }, 900);
  }

  const step = STEPS[cur];
  const det = DETECTIONS.find(d => d.value === detection)!;
  const compareIdx = { normal: 2, unruptured: 3, rupture: 4 } as const;

  return (
    <>
      <div className="learn">
        <div className="learn-stage">
          <Viewport
            className="learn-vp"
            create={host => createAnatomyScene(host, {
              realBrain: true, onModel: setModel, spin: true })}
            onReady={h => {
              scene.current = h;
              const s = STEPS[curRef.current];
              if (s.mode) h.setMode(s.mode);
              h.setStage(s.stage, false);
              h.setDetection('true');
              h.set('flow', !REDUCED);
            }}
            badge={<>Illustration — not patient data{model === 'schematic'
              ? ' · schematic' : ''}</>}
            hint="Drag to rotate"
            fallback={
              <figure className="learn-fallback">
                <img src="/static/app/anatomy/brain-poster.png"
                     alt="Anatomical illustration of the brain with its
                          arteries shown in red." />
                <figcaption>The 3D view needs WebGL, which this browser does
                  not provide. Each step's text describes what the
                  illustration would show.</figcaption>
              </figure>
            }
          />
          <p className="learn-look" aria-live="polite">
            <span className="n">Step {cur + 1} of {STEPS.length}</span>
            {step.look}
          </p>
        </div>

        <nav className="learn-steps" aria-label="Steps in this guide">
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.id}>
                <button type="button"
                        aria-current={i === cur ? 'step' : undefined}
                        onClick={() => jump(i)}>
                  <span className="n">{i + 1}</span>
                  <span className="t">{s.short}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {/* The intro is its own grid area rather than the first thing inside
            the scrolling column. On a phone the stage sits above that column,
            so keeping the heading inside it put the 3D brain on screen before
            anything had said what the page was: a reader arriving from the
            poster's QR code met a rotating illustration and no title. As its
            own area it can be placed first on narrow screens and stay beside
            the stage on wide ones. */}
        <header className="learn-intro">
          <p className="eyebrow">Learn · Illustrated guide</p>
          <h1>What is a brain aneurysm?</h1>
          <p>Seven short steps, from where the arteries are to what this
            project's detector does. Scroll at your own pace or jump with
            the step bar.</p>
        </header>

        <div className="learn-acts">
          {STEPS.map((s, i) => (
            <section key={s.id} id={`learn-${s.id}`}
                     className={'learn-act' + (i === cur ? ' is-on' : '')}
                     data-i={i}
                     aria-labelledby={`learn-h-${s.id}`}
                     ref={el => { refs.current[i] = el; }}>
              <p className="kicker">Step {i + 1} of {STEPS.length}</p>
              <h2 id={`learn-h-${s.id}`} tabIndex={-1}>{s.title}</h2>
              <p className="body">{s.body}</p>
              <p className="sr-only">Illustration: {s.alt}</p>

              {s.mode ? (
                <div className="learn-ctl">
                  <Segmented<Mode>
                    label="Compare the same artery" size="sm"
                    value={s.mode}
                    onChange={m => jump(compareIdx[m])}
                    options={[
                      { value: 'normal', label: 'Healthy' },
                      { value: 'unruptured', label: 'Aneurysm' },
                      { value: 'rupture', label: 'Ruptured' },
                    ]} />
                  {s.id === 'healthy' ? (
                    <Toggle checked={flowOn} label="Animate blood flow"
                            onChange={v => { setFlowOn(v);
                              scene.current?.set('flow', v); }} />
                  ) : null}
                  {s.id === 'aneurysm' ? (
                    <Toggle checked={transparent} label="See through the wall"
                            onChange={v => { setTransparent(v);
                              scene.current?.set('transparent', v); }} />
                  ) : null}
                </div>
              ) : null}

              {s.id === 'rupture' ? (
                <p className="learn-cite">
                  Reported case fatality after aneurysmal subarachnoid
                  haemorrhage ranges from 8.3% to 66.7% across 33 studies
                  (1973–2002); outcome depends on factors this illustration
                  cannot show.{' '}
                  <a href="https://pubmed.ncbi.nlm.nih.gov/19501022/"
                     target="_blank" rel="noopener">Nieuwkamp et al.,
                     Lancet Neurology, 2009</a>
                </p>
              ) : null}

              {s.id === 'detection' ? (
                <>
                  <div className="learn-stat">
                    <p className="v">3.2%</p>
                    <p>of adults are estimated to have an unruptured brain
                      aneurysm (95% CI 1.9–5.2), in a pooled reference
                      population without other conditions, mean age 50. Most
                      never rupture.{' '}
                      <a href="https://pubmed.ncbi.nlm.nih.gov/21641282/"
                         target="_blank" rel="noopener">Vlak et al., Lancet
                         Neurology, 2011</a></p>
                  </div>
                  <div className="learn-ctl">
                    <Segmented<Detection>
                      label="What the detector did" size="sm" value={detection}
                      onChange={d => { setDetection(d);
                        scene.current?.setDetection(d); }}
                      options={DETECTIONS.map(d => ({ value: d.value,
                        label: d.label }))} />
                    <div className={'act-note ' + det.tone} aria-live="polite">
                      <p className="t">{det.title}</p>
                      <p>{det.body}</p>
                    </div>
                    <p className="legend-inline">
                      <span><i className="k-ai" />Bracket: where the AI
                        looked</span>
                      <span><i className="k-gt" />Ring: reference
                        annotation</span>
                    </p>
                  </div>
                  <p className="learn-note">Screening is not shown to prevent
                    rupture here, and nothing on this page estimates any
                    person's risk.</p>
                </>
              ) : null}

              {s.id === 'research' ? (
                <>
                  <dl className="learn-figs">
                    <div>
                      <dt>Stage 1 detector</dt>
                      <dd><b>40 of 41</b> aneurysms proposed (97.56%), with
                        <b> 31.56</b> false positives per scan</dd>
                    </div>
                    <div className="gain">
                      <dt>After the filter (Hybrid-RF, aggressive)</dt>
                      <dd><b>38 of 41</b> kept (92.68%), with <b>5.53</b>{' '}
                        false positives per scan</dd>
                    </div>
                  </dl>
                  <div className="learn-two">
                    <div>
                      <p className="t">Never proposed: 1 aneurysm</p>
                      <p>The detector never marked it at any threshold, so no
                        filter could recover it.</p>
                    </div>
                    <div>
                      <p className="t">Proposed, then removed: 2 aneurysms</p>
                      <p>The detector found them, but the filter rejected
                        them along with the false positives. This is the cost
                        of the 82.49% false-positive reduction.</p>
                    </div>
                  </div>
                  <p className="learn-note">Held-out test set: 59 TOF-MRA
                    scans, 41 annotated aneurysms (Lausanne cohort).
                    Source: Chapter 4, Table 4.2. Results are research
                    measurements, not clinically validated.</p>
                </>
              ) : null}
            </section>
          ))}
        </div>
      </div>

      <section className="section after">
        <header>
          <h2>So what is a false alarm, exactly?</h2>
        </header>
        <p className="lede">
          A place the AI marked as possibly an aneurysm, where the reference
          scan does not have one. It is usually a normal piece of anatomy that
          genuinely looks like the target: a branch point, a loop of vessel,
          or an imaging artefact.
        </p>
        <div className="fa-figures">
          <div className="figure">
            <span className="k">The detector alone</span>
            <span className="v">31.56</span>
            <span className="n">
              false positives per scan, at 97.56% of aneurysms found
            </span>
          </div>
          <div className="figure">
            <span className="k">Of every 50 flags</span>
            <span className="v">49</span>
            <span className="n">
              are not an aneurysm — that is what 2.10% precision means
            </span>
          </div>
          <div className="figure gain">
            <span className="k">After the second stage</span>
            <span className="v">5.53</span>
            <span className="n">
              false positives per scan, at 92.68% of aneurysms found
            </span>
          </div>
        </div>
        <Note kind="info">
          Cutting false alarms is the point of this project. The cost, two
          aneurysms the filter removed, is on the{' '}
          <a href="#comparison">comparison page</a> at the same size as the
          gain.
        </Note>
      </section>

      <section className="section">
        <header>
          <h2>The numbers, with their provenance</h2>
          <p className="prose">
            Each figure carries its population, its denominator, its source
            and its caveat. Two are from the published literature and were
            read at source; two are measurements from this project.
          </p>
        </header>
        {facts ? (
          <div className="facts">
            {facts.map(f => (
              <article key={f.headline} className="fact">
                <p className="v num">{f.value}</p>
                {f.ci ? <p className="ci num">{f.ci}</p> : null}
                <p className="hd">{f.headline}</p>
                <p className="ex">{f.explanation}</p>
                <Disclosure summary="Population, denominator and caveat">
                  <dl className="fact-dl">
                    <dt>Population</dt><dd>{f.population}</dd>
                    <dt>Denominator</dt><dd>{f.denominator}</dd>
                    <dt>Caveat</dt><dd>{f.caveat}</dd>
                  </dl>
                </Disclosure>
                <p className="cite">
                  {f.url
                    ? <a href={f.url} target="_blank" rel="noopener">
                        {f.source}</a>
                    : f.source} · {f.year}
                </p>
              </article>
            ))}
          </div>
        ) : <Loading what="the cited statistics" />}
      </section>
    </>
  );
}
