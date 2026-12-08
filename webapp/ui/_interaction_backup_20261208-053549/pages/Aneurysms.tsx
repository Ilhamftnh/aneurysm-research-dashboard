/* "Inside the brain" — one continuous 3D scene, driven by scroll.
 *
 * The canvas is sticky and full-bleed; the text scrolls over and past it.
 * Each written section owns a stage, and an IntersectionObserver hands the
 * stage to the scene as that section reaches the middle of the viewport. The
 * camera eases between stages and the materials cross-fade, so the sequence
 * is one place seen from five positions rather than five pictures — the
 * aneurysm at the end is visibly the one inside the brain at the start.
 *
 * Scroll drives the scene rather than a timeline, which makes every
 * transition reversible for free: scrolling back up runs the sequence
 * backwards because it is the same observer firing in the other direction.
 * There is no scroll-jacking — the page scrolls at its natural speed and the
 * scene follows.
 *
 * Under prefers-reduced-motion the scene still changes stage, it simply
 * jumps rather than flies; that is handled inside the scene.
 */
import { useEffect, useRef, useState } from 'react';
import { api, type Fact } from '../api';
import { Disclosure, Loading, Note, Segmented, Toggle } from '../ui/primitives';
import { Viewport } from '../three/Viewport';
import {
  createAnatomyScene,
  type AnatomyHandle, type Detection, type Mode, type ModeInfo, type Stage,
} from '../three/AnatomyScene';

interface Act {
  stage: Stage;
  kicker: string;
  title: string;
  body: string;
  aside?: string;
}

/* The five acts. Deliberately short: the canvas is doing the explaining and
   a wall of text beside a 3D scene is a wall of text nobody reads. */
const ACTS: Act[] = [
  {
    stage: 'brain',
    kicker: '01 — Where',
    title: 'About 165 millimetres across.',
    body: 'This is roughly life size. The arteries this project cares about ' +
          'are not on the surface you can see — they run underneath, around ' +
          'the base, in the thin fluid-filled space between the brain and ' +
          'its coverings.',
  },
  {
    stage: 'arteries',
    kicker: '02 — What',
    title: 'The circulation underneath.',
    body: 'Two carotid arteries come up from the neck and a third vessel, ' +
          'the basilar artery, comes up the back. They meet in a ring at the ' +
          'base of the brain and branch outward from it.',
    aside: 'Almost every aneurysm in this project sits on that ring or on ' +
           'the first branches leading off it.',
  },
  {
    stage: 'vessel',
    kicker: '03 — Why here',
    title: 'Blood hits the wall where arteries divide.',
    body: 'At every junction, flowing blood strikes the far wall head-on. ' +
          'Over years that wall can give, and bulge outward.',
  },
  {
    stage: 'aneurysm',
    kicker: '04 — The thing itself',
    title: 'A pouch of the artery’s own wall.',
    body: 'About 5.6 mm across here, joined to the vessel by a narrower ' +
          'neck. That is the whole target: five millimetres, somewhere ' +
          'inside a 165 mm brain, on a scan of ninety-odd slices.',
    aside: 'Most aneurysms like this cause no symptoms and are found by ' +
           'accident on a scan ordered for something else.',
  },
  {
    stage: 'detection',
    kicker: '05 — The problem',
    title: 'A healthy junction bulges too.',
    body: 'The detector looks for a rounded outward bulge on a bright ' +
          'vessel. An aneurysm is one. So, at a glance, is the outer wall ' +
          'of a perfectly normal junction where two arteries divide — ' +
          'and so is a loop of tortuous vessel, and so is an imaging ' +
          'artefact.',
    aside: 'That resemblance is the entire reason this project exists.',
  },
];

const DETECTIONS: {
  value: Detection; label: string; title: string; body: string;
  tone: 'ok' | 'warn' | 'bad';
}[] = [
  { value: 'true', label: 'True detection', tone: 'ok',
    title: 'A real aneurysm, and the AI found it.',
    body: 'There is a bulge, it is an aneurysm, and the detector marked it. ' +
          'The dark ring is the reference annotation a radiologist drew; ' +
          'the bracket is where the AI looked. They agree. This is the ' +
          'outcome everything else is measured against.' },
  { value: 'false', label: 'False alarm', tone: 'warn',
    title: 'Nothing is wrong here, and the AI flagged it anyway.',
    body: 'The artery is healthy — the bulge the detector reacted to is ' +
          'just the outside of a normal junction where the vessel divides. ' +
          'The AI thinks this might be an aneurysm; the reference scan does ' +
          'not label one here. Nobody is harmed, but a radiologist has to ' +
          'look, decide it is nothing, and move on. Thirty-one times per ' +
          'scan.' },
  { value: 'missed', label: 'Missed aneurysm', tone: 'bad',
    title: 'A real aneurysm, and the AI said nothing.',
    body: 'The reference annotation is there in red. There is no bracket, ' +
          'because the detector never flagged the region at all. This is ' +
          'the failure that matters clinically, and it is the one a ' +
          'false-alarm filter can make worse rather than better.' },
];

export function Aneurysms({ sub }: { sub?: string | null }) {
  const scene = useRef<AnatomyHandle | null>(null);
  const initial = ACTS.some(a => a.stage === sub)
    ? (sub as Stage) : 'brain';

  const [stage, setStage] = useState<Stage>(initial);
  const [mode, setMode] = useState<Mode>('unruptured');
  const [modeInfo, setModeInfo] = useState<ModeInfo | null>(null);
  const [detection, setDetection] = useState<Detection>('true');
  const [transparent, setTransparent] = useState(false);
  const [facts, setFacts] = useState<Fact[] | null>(null);

  const actRefs = useRef<(HTMLElement | null)[]>([]);
  /* Set while a click is flying the camera, so the observer does not fight
     the deliberate jump with whatever happens to cross the viewport. */
  const steering = useRef(false);

  useEffect(() => {
    api.facts().then(f => { if (f.available) setFacts(f.rows); });
  }, []);

  /* Scroll drives the stage. The observer fires on the band across the
     middle of the viewport, so a section takes over when it is the one
     being read, not when its first pixel appears. */
  useEffect(() => {
    const io = new IntersectionObserver(entries => {
      if (steering.current) return;
      const hit = entries
        .filter(e => e.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!hit) return;
      const s = (hit.target as HTMLElement).dataset.stage as Stage;
      if (!s) return;
      setStage(prev => {
        if (prev !== s) {
          scene.current?.setStage(s, true);
          history.replaceState(null, '', `#aneurysms/${s}`);
        }
        return s;
      });
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });

    actRefs.current.forEach(el => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  /* Arriving by deep link or sidebar child: scroll to that act.
   * On the very first paint the sticky stage has not been laid out yet,
   * so a smooth scroll issued now is cancelled by the layout that follows.
   * The first jump is therefore instant and deferred by two frames; every
   * later one (sidebar child click) animates. */
  const landed = useRef(false);
  useEffect(() => {
    if (!sub) return;
    const i = ACTS.findIndex(a => a.stage === sub);
    if (i < 0) return;
    const first = !landed.current;
    landed.current = true;
    steering.current = true;
    setStage(sub as Stage);
    scene.current?.setStage(sub as Stage, true);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        actRefs.current[i]?.scrollIntoView({ block: 'center',
          behavior: first ? 'auto' : 'smooth' });
      });
    });
    const t = setTimeout(() => { steering.current = false; }, 900);
    return () => { clearTimeout(t); cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2); };
  }, [sub]);

  function jump(i: number) {
    steering.current = true;
    const s = ACTS[i].stage;
    setStage(s);
    scene.current?.setStage(s, true);
    actRefs.current[i]?.scrollIntoView({ block: 'center',
      behavior: 'smooth' });
    setTimeout(() => { steering.current = false; }, 900);
  }

  const det = DETECTIONS.find(d => d.value === detection)!;

  return (
    <>
      {/* The canvas is sticky and the acts scroll past it. */}
      <div className="story">
        <div className="story-stage">
          <Viewport
            className="story-vp"
            create={host => createAnatomyScene(host, {
              onMode: setModeInfo,
            })}
            onReady={h => {
              scene.current = h;
              h.setStage(initial, false);
              h.setDetection('true');
            }}
            badge={<>Illustration — not patient data</>}
            hint="drag to rotate · scroll to continue"
          />

          {/* Progress, as five ticks rather than a scrollbar. */}
          <nav className="story-ticks" aria-label="Sequence">
            {ACTS.map((a, i) => (
              <button key={a.stage} type="button"
                      className={'tick' + (a.stage === stage ? ' on' : '')}
                      aria-current={a.stage === stage ? 'step' : undefined}
                      aria-label={`${a.kicker.split('—')[0].trim()}: ${a.title}`}
                      onClick={() => jump(i)}>
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="story-acts">
          {ACTS.map((a, i) => (
            <section key={a.stage} className="act"
                     data-stage={a.stage}
                     ref={el => { actRefs.current[i] = el; }}>
              <p className="kicker">{a.kicker}</p>
              <h2>{a.title}</h2>
              <p className="body">{a.body}</p>
              {a.aside ? <p className="aside">{a.aside}</p> : null}

              {/* Controls appear only in the act that needs them. */}
              {a.stage === 'aneurysm' ? (
                <div className="act-ctl">
                  <Segmented<Mode>
                    label="Vessel state" size="sm" value={mode}
                    onChange={m => { setMode(m); scene.current?.setMode(m); }}
                    options={[
                      { value: 'normal', label: 'Healthy' },
                      { value: 'unruptured', label: 'Aneurysm' },
                      { value: 'rupture', label: 'If it ruptures' },
                    ]} />
                  <Toggle checked={transparent} label="See through the wall"
                          onChange={v => { setTransparent(v);
                            scene.current?.set('transparent', v); }} />
                  {modeInfo ? (
                    <div className="act-note">
                      <p className="t">{modeInfo.title}</p>
                      <p>{modeInfo.changed}</p>
                      {modeInfo.caution
                        ? <p className="caution">{modeInfo.caution}</p> : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {a.stage === 'detection' ? (
                <div className="act-ctl">
                  <Segmented<Detection>
                    label="What the detector did" size="sm" value={detection}
                    onChange={d => { setDetection(d);
                      scene.current?.setDetection(d); }}
                    options={DETECTIONS.map(d => ({ value: d.value,
                      label: d.label }))} />
                  <div className={'act-note ' + det.tone}>
                    <p className="t">{det.title}</p>
                    <p>{det.body}</p>
                  </div>
                  <p className="legend-inline">
                    <span><i className="k-ai" />bracket — where the AI looked</span>
                    <span><i className="k-gt" />ring — the reference annotation</span>
                  </p>
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </div>

      {/* --------------------------------------------- after the story */}

      <section className="section after">
        <header>
          <h2>So what is a false alarm, exactly?</h2>
        </header>
        <p className="lede">
          A place the AI marked as possibly an aneurysm, where the reference
          scan does not have one. It is not a lie and it is usually not a
          silly mistake — it is a normal piece of anatomy that genuinely looks
          like the target.
        </p>
        <div className="fa-figures">
          <div className="figure">
            <span className="k">The detector alone</span>
            <span className="v">31.56</span>
            <span className="n">
              false alarms per scan, at 97.56% of aneurysms found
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
              false alarms per scan, at 92.68% of aneurysms found
            </span>
          </div>
        </div>
        <Note kind="info">
          A prompt that is wrong forty-nine times out of fifty is a prompt a
          reader learns to ignore — which removes whatever benefit the
          detector offered. Cutting them is the point of this project. The
          cost is on the <a href="#comparison">comparison page</a>, at the
          same size as the gain.
        </Note>
      </section>

      <section className="section">
        <header>
          <h2>The numbers, with their provenance</h2>
          <p className="prose">
            Each figure carries its population, its denominator, its source
            and its caveat, because a medical statistic without those is not
            evidence. Two are from the published literature and were read at
            source; two are measurements from this project.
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
