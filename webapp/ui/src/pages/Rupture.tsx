/* "What happens if one gives way" - the rupture sequence.
 *
 * This page is deliberately the opposite of the results pages. There is one
 * object, one sentence at a time, and one control bar. Everything else is
 * folded away until asked for.
 *
 * Three decisions are worth stating, because each one was a choice against
 * an easier alternative:
 *
 *   The timeline is the single source of truth. Scroll scrubs it, the
 *   slider scrubs it, and Play runs it - but all three move the same
 *   GSAP timeline, which drives a pure function of the scene (see Drive in
 *   AnatomyScene). Nothing is animated twice, so scrubbing backwards is
 *   exactly the reverse of scrubbing forwards and the scene can never end
 *   up in a state the timeline does not describe.
 *
 *   Scroll and playback do not fight. While Play is running, ScrollTrigger
 *   is disabled outright rather than being out-competed. A timeline with
 *   two owners is the most common way these pages break.
 *
 *   The rupture is a cut, not a catastrophe. One ring opens from the dome,
 *   and a soft translucent region appears where blood collects. There is no
 *   spray, no tearing and no red flood, because the fact worth teaching is
 *   *where the blood goes*, and a dramatic effect teaches the wrong thing
 *   while implying a physical fidelity this does not have.
 */
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { Viewport } from '../three/Viewport';
import { createAnatomyScene, type AnatomyHandle, type Drive }
  from '../three/AnatomyScene';
import { Disclosure, Note } from '../ui/primitives';
import { Reveal } from '../ui/Reveal';

gsap.registerPlugin(ScrollTrigger);

/* ----------------------------------------------------------------- script
 *
 * Four beats. The copy is the whole lesson: if a reader only ever sees
 * these four sentences, they have the correct picture.
 */
interface Beat {
  at: number;             // position in the timeline, 0..1
  label: string;          // the chapter name, for the control bar
  title: string;
  body: string;
}

const BEATS: Beat[] = [
  { at: 0.00, label: 'Normal',
    title: 'A healthy artery.',
    body: 'The wall is the same thickness the whole way along, and blood ' +
          'passes the division without pooling. Most people live their ' +
          'whole lives with arteries that look exactly like this.' },
  { at: 0.34, label: 'Aneurysm',
    title: 'A sac forms at the division.',
    body: 'A weak spot in the wall balloons outward. It has a dome and a ' +
          'neck where it joins the artery. This takes years, not seconds - ' +
          'the growth here is compressed so you can see what changes.' },
  { at: 0.62, label: 'Rupture',
    title: 'The wall gives way.',
    body: 'Blood leaves the artery at the dome. Nothing explodes: the ' +
          'opening is small, and what matters is not the tearing but ' +
          'where the blood goes next.' },
  { at: 0.82, label: 'Afterwards',
    title: 'Blood fills the space around the brain.',
    body: 'The shaded region is the subarachnoid space - the thin ' +
          'fluid-filled gap between the brain and its coverings, where ' +
          'these arteries run. Blood there is a subarachnoid haemorrhage, ' +
          'and it is a medical emergency.' },
];

const beatAt = (p: number) =>
  BEATS.reduce((acc, b) => (p >= b.at - 0.001 ? b : acc), BEATS[0]);

export function Rupture() {
  const scene = useRef<AnatomyHandle | null>(null);
  const tl = useRef<gsap.core.Timeline | null>(null);
  const st = useRef<ScrollTrigger | null>(null);
  const track = useRef<HTMLDivElement>(null);

  const [p, setP] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);

  /* The object GSAP actually animates. The scene reads it; nothing else
     writes to it. */
  const drive = useRef<Drive>(
    { morph: 0, bleed: 0, zoom: 0, pulse: 0, context: 0 });

  /* ---- Lenis, on the one ticker.
     Two animation loops racing each other is the usual cause of jitter on
     pages like this, so Lenis is driven from GSAP's ticker rather than
     from its own requestAnimationFrame. */
  useEffect(() => {
    const lenis = new Lenis({ duration: 0.9, smoothWheel: true });
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    lenis.on('scroll', ScrollTrigger.update);
    return () => { gsap.ticker.remove(tick); lenis.destroy(); };
  }, []);

  /* ---- the one timeline */
  useEffect(() => {
    if (!ready || !scene.current || !track.current) return;
    const s = scene.current;
    const d = drive.current;

    const apply = () => {
      s.drive({ ...d });
      setP(tl.current ? tl.current.progress() : 0);
    };

    const t = gsap.timeline({ paused: true, onUpdate: apply });
    /* 0.00 - 0.34  the healthy artery, drifting slowly closer */
    t.to(d, { zoom: 0.25, duration: 0.34, ease: 'none' }, 0);
    /* 0.34 - 0.58  the sac grows. Eased, because a wall does not bulge
       linearly, and because the ease is what makes it read as growth
       rather than as a slider being dragged. */
    t.to(d, { morph: 1, duration: 0.24, ease: 'power2.inOut' }, 0.34);
    t.to(d, { zoom: 0.72, duration: 0.24, ease: 'power1.inOut' }, 0.34);
    /* 0.62 - 0.70  the instant. One ring, once. */
    t.to(d, { zoom: 0.95, duration: 0.08, ease: 'power2.out' }, 0.62);
    t.fromTo(d, { pulse: 0 }, { pulse: 1, duration: 0.1, ease: 'none' }, 0.62);
    /* 0.66 - 0.86  blood appears, and the camera withdraws to show where
       it has gone. The withdrawal is the point of the shot. */
    t.to(d, { bleed: 1, duration: 0.2, ease: 'power1.out' }, 0.66);
    t.to(d, { zoom: 0.18, duration: 0.3, ease: 'power2.inOut' }, 0.7);
    /* 0.82 - 1.00  the last shot: the brain comes back as a ghost and the
       camera withdraws to head scale, so the question the whole page is
       answering - where does the blood end up - is finally visible. */
    t.to(d, { context: 1, duration: 0.18, ease: 'power2.inOut' }, 0.82);
    /* The beats above are written as fractions of the whole so that the
       scrubber and the chapter marks can be read straight off them.
       Playback needs real seconds, and GSAP rescales the children in
       proportion, so neither the fractions nor ScrollTrigger change. */
    t.duration(16);
    tl.current = t;

    st.current = ScrollTrigger.create({
      trigger: track.current,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.6,
      onUpdate: self => { if (!playing) t.progress(self.progress); },
    });

    apply();
    return () => {
      st.current?.kill(); st.current = null;
      t.kill(); tl.current = null;
      s.drive(null);
    };
    // `playing` is read through a ref-like closure below, not a dependency:
    // rebuilding the timeline on play would restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /* ---- playback. While it runs, scroll control is switched off rather
     than left to lose a tug of war. */
  useEffect(() => {
    const t = tl.current; if (!t) return;
    if (playing) {
      st.current?.disable(false);
      if (t.progress() > 0.999) t.progress(0);
      t.play();
      const done = () => setPlaying(false);
      t.eventCallback('onComplete', done);
      return () => { t.eventCallback('onComplete', null); };
    }
    t.pause();
    st.current?.enable(false);
  }, [playing]);

  function seek(v: number) {
    setPlaying(false);
    tl.current?.progress(v);
  }
  /* Lands late in the chapter, where the thing it names has happened. */
  function jump(b: Beat) {
    const i = BEATS.indexOf(b), end = BEATS[i + 1]?.at ?? 1;
    seek(i === 0 ? 0 : b.at + (end - b.at) * 0.8);
  }

  const beat = beatAt(p);

  return (
    <div className="rupture">
      {/* The stage is sticky; the track below it is what the scroll
          scrubs. */}
      <div className="rup-stage">
        <Viewport<AnatomyHandle>
          className="rup-vp"
          create={h => createAnatomyScene(h, { compact: true })}
          onReady={h => {
            scene.current = h;
            /* Only the artery in question. The arterial tree behind it is
               context on the story page; here it is four more tubes to
               mistake for the one that matters. */
            h.setStage('aneurysm', false);
            h.set('showBrain', false);
            h.set('showArteries', false);
            h.set('spin', false);
            setReady(true);
          }}
          badge={<>Schematic illustration — <b>not patient imaging</b></>}
          hint="drag to rotate · scroll to move through"
        />

        <div className="rup-copy">
          <Reveal k={beat.label}>
            <span className="kicker">{beat.label}</span>
            <h2>{beat.title}</h2>
            <p className="body">{beat.body}</p>
          </Reveal>
        </div>

        {/* One control bar. Chapters, transport, scrubber. */}
        <div className="rup-bar" role="group"
             aria-label="Rupture sequence controls">
          <div className="rup-chapters">
            {BEATS.map(b => (
              <button key={b.label} type="button"
                      className={'chip' + (b.label === beat.label ? ' on' : '')}
                      aria-current={b.label === beat.label ? 'step' : undefined}
                      onClick={() => jump(b)}>{b.label}</button>
            ))}
          </div>
          <div className="rup-transport">
            <button type="button" className="btn sm primary"
                    onClick={() => setPlaying(x => !x)}>
              {playing ? 'Pause' : p > 0.999 ? 'Play again' : 'Play'}
            </button>
            <button type="button" className="btn sm ghost"
                    onClick={() => { seek(0); }}>Restart</button>
            <button type="button" className="btn sm ghost"
                    onClick={() => scene.current?.reset()}>Reset view</button>
          </div>
          <label className="rup-scrub">
            <span className="sr-only">Position in the sequence</span>
            <input type="range" min={0} max={1} step={0.001} value={p}
                   onChange={e => seek(parseFloat(e.target.value))} />
          </label>
        </div>
      </div>

      <div className="rup-track" ref={track} aria-hidden="true" />

      <div className="rup-after">
        <Note>
          This is a <b>schematic educational animation</b>, not a physically
          validated simulation of blood flow or of how a wall fails. It does
          not predict whether or when any particular aneurysm will rupture.
        </Note>

        <Disclosure summary="Do all aneurysms burst?">
          <p>
            No, and this is the thing most worth taking away. Most unruptured
            aneurysms never rupture. Whether one is likely to is judged from
            its size, its shape, where it sits and the person's own history —
            and that judgement belongs to a clinician, not to an animation.
            What this sequence shows is why a radiologist wants to know an
            aneurysm is there, not what is going to happen to it.
          </p>
        </Disclosure>

        <Disclosure summary="How this project relates to burst aneurysms">
          <p>
            Nothing, directly, and the separation is deliberate. This page is
            anatomy. The detection results elsewhere in this dashboard are
            measured on unruptured aneurysms in routine scans, and no model
            here is trained to predict rupture or asked to. The two are kept
            apart so that neither borrows credibility from the other.
          </p>
        </Disclosure>
      </div>
    </div>
  );
}
