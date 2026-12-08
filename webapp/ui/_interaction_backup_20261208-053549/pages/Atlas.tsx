/* The artery atlas.
 *
 * A reader who has never heard of an aneurysm needs to see the arteries
 * before any of the results mean anything: where they are, that they form a
 * ring underneath the brain, and that they divide over and over. This page
 * is that, and nothing else.
 *
 * The model is a real anatomical mesh, not a drawing and not a patient. It
 * says so on the canvas.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import Lenis from 'lenis';
import { Viewport } from '../three/Viewport';
import {
  createAtlasScene, loadAtlasIndex, normKey,
  type AtlasHandle, type AtlasNode, type View,
} from '../three/AtlasScene';
import { Loading, Note, Segmented, Toggle, Unavailable } from '../ui/primitives';

/* The ring, named the way a radiologist names it. These are the vessels the
   detection work is about: most aneurysms arise on or near this ring. */
const RING: { name: string; short: string }[] = [
  { name: 'Internal carotid artery.l', short: 'Internal carotid (L)' },
  { name: 'Internal carotid artery.r', short: 'Internal carotid (R)' },
  { name: 'Middle cerebral artery (M1-segment).l', short: 'Middle cerebral (L)' },
  { name: 'Middle cerebral artery (M1-segment).r', short: 'Middle cerebral (R)' },
  { name: 'Anterior cerebral artery.l', short: 'Anterior cerebral (L)' },
  { name: 'Anterior cerebral artery.r', short: 'Anterior cerebral (R)' },
  { name: 'Anterior communicating artery', short: 'Anterior communicating' },
  { name: 'Posterior communicating artery.l', short: 'Posterior communicating (L)' },
  { name: 'Posterior communicating artery.r', short: 'Posterior communicating (R)' },
  { name: 'Posterior cerebral artery.l', short: 'Posterior cerebral (L)' },
  { name: 'Posterior cerebral artery.r', short: 'Posterior cerebral (R)' },
  { name: 'Basilar artery', short: 'Basilar' },
  { name: 'Vertebral artery.l', short: 'Vertebral (L)' },
  { name: 'Vertebral artery.r', short: 'Vertebral (R)' },
];

/* Landmarks a non-specialist can find, named as the model names them. The
   model is a research atlas: it has no "frontal lobe" mesh, it has a couple
   of hundred named gyri and sulci. These are the few that help someone
   orient themselves, and any that this particular file does not carry are
   dropped from the list rather than rendered as dead buttons. */
const PARTS: { name: string; short: string }[] = [
  { name: 'Pons', short: 'Pons' },
  { name: 'Medulla oblongata', short: 'Medulla' },
  { name: 'Midbrain', short: 'Midbrain' },
  { name: 'Thalamus.l', short: 'Thalamus' },
  { name: 'Caudate nucleus.l', short: 'Caudate nucleus' },
  { name: 'Hippocampus.l', short: 'Hippocampus' },
  { name: 'Precentral gyrus.l', short: 'Precentral gyrus' },
  { name: 'Superior temporal gyrus.l', short: 'Superior temporal gyrus' },
  { name: 'Angular gyrus.l', short: 'Angular gyrus' },
  { name: 'Culmen', short: 'Culmen (cerebellum)' },
];

/* Plain descriptions of the main vessels. Anatomy, not clinical advice: what
   it is and roughly where it runs. Anything not listed falls back to the
   model's own region label rather than to an invented sentence. */
const SAYS: Record<string, string> = {
  'Internal carotid artery':
    'One of the two big vessels up the front of the neck. It carries most of '
    + 'the blood to the front of the brain and ends by splitting into the '
    + 'middle and anterior cerebral arteries.',
  'Middle cerebral artery (M1-segment)':
    'The first stretch of the middle cerebral artery, running outward from '
    + 'the carotid towards the side of the brain. Its first big division is '
    + 'one of the places aneurysms are commonly found.',
  'Anterior cerebral artery':
    'Runs forward and then up between the two halves of the brain, supplying '
    + 'the inner surface of the frontal lobe.',
  'Anterior communicating artery':
    'A short bridge joining the left and right anterior cerebral arteries. '
    + 'It completes the front of the ring, and it is small, which is part of '
    + 'why it attracts attention.',
  'Posterior communicating artery':
    'Joins the carotid circulation at the front to the basilar circulation '
    + 'at the back, one on each side. These two links are what make the '
    + 'circle a circle.',
  'Posterior cerebral artery':
    'Sweeps backwards from the top of the basilar artery to supply the back '
    + 'of the brain, including the visual areas.',
  'Basilar artery':
    'Formed where the two vertebral arteries join. It runs up the front of '
    + 'the brainstem and divides at the top into the posterior cerebrals.',
  'Vertebral artery':
    'Comes up through the bones of the neck, one on each side, and the two '
    + 'merge into the basilar artery at the base of the skull.',
};

const VIEWS: { value: View; label: string }[] = [
  { value: 'brain', label: 'Brain' },
  { value: 'vessels', label: 'Arteries' },
  { value: 'together', label: 'Both' },
];

export function Atlas() {
  const scene = useRef<AtlasHandle | null>(null);
  const [index, setIndex] = useState<Map<string, AtlasNode> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [ready, setReady] = useState<{ arteries: number;
                                       tissue: number } | null>(null);

  const [view, setView] = useState<View>('together');
  const [opacity, setOpacity] = useState(0.48);
  const [spin, setSpin] = useState(false);
  const [sel, setSel] = useState<AtlasNode | null>(null);
  const [label, setLabel] = useState<{ x: number; y: number;
                                       text: string } | null>(null);

  /* Smooth page scrolling, driven from GSAP's ticker so there is one loop
     on the page rather than two racing each other. */
  useEffect(() => {
    const lenis = new Lenis({ duration: 0.9, smoothWheel: true });
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(tick); lenis.destroy(); };
  }, []);

  useEffect(() => {
    let live = true;
    loadAtlasIndex()
      .then(m => { if (live) setIndex(m); })
      .catch(() => { if (live) setErr(
        'The anatomical index (public/anatomy/manifest.json) could not be '
        + 'read, so the model cannot be labelled and is not shown.'); });
    return () => { live = false; };
  }, []);

  const choose = useCallback((name: string) => {
    scene.current?.select(name);
  }, []);

  if (err) return <Unavailable reason={err} />;
  if (!index) return <Loading what="the anatomical index" />;

  const says = sel
    ? SAYS[sel.label] ?? `A structure of the ${sel.region.toLowerCase()}`
      + `${sel.side && sel.side !== 'median' ? `, ${sel.side} side` : ''}.`
    : null;

  return (
    <>
      <section className="atlas">
        <div className="atlas-text">
          <h2>The arteries this project looks at</h2>
          <p className="prose">
            Blood reaches the brain through a handful of large arteries that
            meet in a ring underneath it. The ring is called the circle of
            Willis, and almost every aneurysm this project deals with sits on
            it or on a branch just off it.
          </p>
          <p className="prose">
            Turn the model. Switch between the brain, the arteries on their
            own, and both together. Click any vessel, or use the names below,
            to see what it is.
          </p>

          <div className="atlas-names">
            <p className="atlas-h">The ring, and what feeds it</p>
            <div className="chips">
              {RING.map(r => (
                <button key={r.name} type="button"
                        className={'chip' + (sel?.name === r.name ? ' on' : '')}
                        onClick={() => choose(r.name)}>{r.short}</button>
              ))}
            </div>
            <p className="atlas-h">Brain structures</p>
            <div className="chips">
              {PARTS.filter(p => index.has(normKey(p.name))).map(p => (
                <button key={p.name} type="button"
                        className={'chip' + (sel?.name === p.name ? ' on' : '')}
                        onClick={() => choose(p.name)}>{p.short}</button>
              ))}
            </div>
          </div>

          <div className={'atlas-sel' + (sel ? '' : ' empty')}>
            {sel ? (
              <>
                <p className="atlas-sel-n">{sel.label}</p>
                <p>{says}</p>
              </>
            ) : (
              <p>Nothing selected. Click a vessel on the model, or pick a
                 name above.</p>
            )}
          </div>
        </div>

        <div className="atlas-stage">
          <Viewport<AtlasHandle>
            className="atlas-vp"
            create={host => createAtlasScene(host, index, {
              onSelect: setSel,
              onProgress: setPct,
              onReady: setReady,
              onError: setErr,
              onLabel: setLabel,
            })}
            onReady={h => {
              scene.current = h;
              h.setView(view);
              h.setBrainOpacity(opacity);
            }}
            badge={<>Anatomical reference — <b>not a patient scan</b></>}
            hint="drag to rotate · pinch or use + / − to zoom"
          />

          {!ready ? (
            <div className="atlas-load">
              <span>Loading the anatomical model… {pct}%</span>
            </div>
          ) : null}

          {/* The label is positioned from the structure's own projected
              centre every frame, so it stays on the thing it names when the
              model turns. */}
          {label ? (
            <span className="atlas-label"
                  style={{ left: `${label.x}%`, top: `${label.y}%` }}>
              {label.text}
            </span>
          ) : null}

          <div className="atlas-ctl">
            <Segmented<View> label="What to show" value={view}
              options={VIEWS}
              onChange={v => { setView(v); scene.current?.setView(v); }} />

            <label className="atlas-slider">
              <span>Brain opacity</span>
              <input type="range" min={0.08} max={1} step={0.01}
                     value={opacity}
                     disabled={view !== 'together'}
                     onChange={e => {
                       const v = parseFloat(e.target.value);
                       setOpacity(v); scene.current?.setBrainOpacity(v);
                     }} />
            </label>

            <div className="atlas-btns">
              <button type="button" className="btn ghost sm"
                      aria-label="Zoom in"
                      onClick={() => scene.current?.zoom(0.82)}>+</button>
              <button type="button" className="btn ghost sm"
                      aria-label="Zoom out"
                      onClick={() => scene.current?.zoom(1.22)}>−</button>
              <button type="button" className="btn ghost sm"
                      onClick={() => scene.current?.reset()}>Reset</button>
              <Toggle checked={spin} label="Rotate"
                      onChange={v => { setSpin(v);
                        scene.current?.setSpin(v); }} />
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <Note kind="info">
          <b>This model is an anatomical reference.</b> It is a textbook in
          three dimensions — a labelled mesh from Z-Anatomy / BodyParts3D,
          used under CC BY-SA 4.0 — and it is not reconstructed from anyone's
          TOF-MRA scan. No number anywhere in this dashboard is derived from
          it. To see real arteries from a real volume, open the{' '}
          <a href="#studio">Scan Studio</a>.
          {ready ? (
            <> It is carrying {ready.arteries} artery meshes and{' '}
              {ready.tissue} brain structures.</>
          ) : null}
        </Note>
      </section>
    </>
  );
}
