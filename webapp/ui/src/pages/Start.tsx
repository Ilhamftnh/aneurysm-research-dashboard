/* Start here.
 *
 * The first page, for someone who has never heard of the project. It answers
 * three things in order: what an aneurysm is, why software that looks for
 * them needs help, and what this project's filter did about it. One real
 * scan carries all three, and there is one thing to do on the first screen.
 *
 * The two stages are named here exactly as they are on every other page
 * (naming.ts). Figures are read from the API, never typed in.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type Candidate, type Geometry, type Matrix } from '../api';
import { VesselCompare } from '../live/VesselCompare';
import { NO_FILTER, WITH_FILTER } from '../naming';
import { CountUp, Switch } from '../live/bits';
import { Viewport } from '../three/Viewport';
import { createAnatomyScene, type AnatomyHandle, type Mode } from '../three/AnatomyScene';
import { Icon } from '../shell/Icon';
import { Loading, Unavailable } from '../ui/primitives';
import { RevealSection } from '../ui/Reveal';
import '../styles/start.css';

/* Chosen because its arteries are clear; it holds one aneurysm, and its mark
   count is close to the average for the set. The page says it was chosen. */
export const LEAD_SCAN = 'sub-470_ses-20140807';
const kept = (c: Candidate) => c.keep.rf.aggressive;

export function Start() {
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    api.geometry(LEAD_SCAN).then(r => { if (on) r.available ? setGeometry(r) : setProblem(r.reason); });
    api.matrix('internal').then(r => { if (on && r.available) setMatrix(r); });
    return () => { on = false; };
  }, []);

  return (
    <div className="start">
      <Hero g={geometry} problem={problem} />
      <WhatItIs />
      {geometry && <HowItWorks g={geometry} />}
      {matrix && <Outcome m={matrix} />}
    </div>
  );
}

function Hero({ g, problem }: { g: Geometry | null; problem: string | null }) {
  const real = g?.candidates.filter(c => c.label === 'TP').length ?? 0;
  const total = g?.candidates.length ?? 0, left = g?.candidates.filter(kept).length ?? 0;
  return (
    <section className="s-hero" aria-labelledby="hero-h">
      <div className="s-hero-copy">
        <h1 id="hero-h">Reducing false positives in TOF-MRA aneurysm detection</h1>
        <p>A 3D U-Net looks for aneurysms on brain scans. It finds most of them, but it also marks many
          spots that are not aneurysms. A radiomics filter checks every spot and removes most of the wrong ones.</p>
      </div>
      {g ? <VesselCompare geometry={g} kept={kept}
        left={<><h2>{NO_FILTER}</h2><p><b>{total}</b> spots marked: {real} aneurysm, {total - real} false positives</p></>}
        right={<><h2>{WITH_FILTER}</h2><p><b>{left}</b> spots kept, <b>{total - left}</b> removed</p></>} />
        : problem ? <Unavailable reason={problem} /> : <Loading what="a real brain scan" />}
      <ul className="key">
        <li><i className="real" />Real aneurysm</li><li><i className="false" />False positive</li><li><span className="x" aria-hidden="true">×</span>Removed by the filter</li>
        <li className="s-src">One real scan, seen from above, with its arteries made brighter. Drag to turn both. Filter: Random Forest, Aggressive.</li>
      </ul>
    </section>
  );
}

const MODES: { value: Mode; label: string; title: string; text: ReactNode }[] = [
  { value: 'normal', label: 'Healthy', title: 'A healthy artery',
    text: 'The wall is smooth and even, and blood flows through easily.' },
  { value: 'unruptured', label: 'Aneurysm', title: 'An aneurysm: the wall bulges out',
    text: <>A weak spot in the wall fills with blood and grows like a small balloon. About 3 in 100 adults have one in their brain, and most
      never cause symptoms. (<a href="https://pubmed.ncbi.nlm.nih.gov/21641282/">Vlak et al., 2011</a>)</> },
  { value: 'rupture', label: 'Burst', title: 'A burst aneurysm',
    text: 'Blood leaks around the brain. This is a medical emergency, so doctors want to find aneurysms early.' },
];

function WhatItIs() {
  const [mode, setMode] = useState<Mode>('normal');
  const [near, setNear] = useState(false);
  const scene = useRef<AnatomyHandle | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {              // the 3D scene is built when it is about to be seen
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } },
      { rootMargin: '500px' });
    io.observe(host.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {              // and the bulge forms once it is on screen
    let t = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      t = window.setTimeout(() => { if (!touched.current) show('unruptured'); }, 1800);
    }, { threshold: 0.6 });
    io.observe(host.current!);
    return () => { io.disconnect(); clearTimeout(t); };
  }, []);
  const show = (m: Mode) => { setMode(m); scene.current?.setMode(m); };
  const now = MODES.find(m => m.value === mode)!;

  return (
    <RevealSection className="s-what" aria-labelledby="what-h">
      <div className="s-what-copy">
        <h2 id="what-h">What a brain aneurysm is</h2>
        <Switch label="State of the artery" value={mode} options={MODES}
                onChange={m => { touched.current = true; show(m); }} />
        <div className="s-what-say" aria-live="polite" key={mode}><h3>{now.title}</h3><p>{now.text}</p></div>
        <a className="more" href="#aneurysms">See more in 3D <Icon name="chevron" size={17} /></a>
      </div>
      <div className="s-what-view" ref={host}>
        {near && <Viewport create={el => createAnatomyScene(el, { spin: true, zoom: false })}
          onReady={h => { scene.current = h; h.setMode(mode); h.setStage('aneurysm', false); h.set('flow', !calm); }}
          badge="Illustration" hint="Drag to turn" />}
      </div>
    </RevealSection>
  );
}

/* One part of the scan, followed through the system. The pictures join 13
   slices so the arteries can be seen, and show only the candidates found in
   those slices. */
const HALF = 6;
function HowItWorks({ g }: { g: Geometry }) {
  const real = g.candidates.find(c => c.label === 'TP');
  if (!real) return null;
  const z = Math.round(real.pos[2]), [X, Y] = g.shape;
  const near = g.candidates.filter(c => Math.abs(Math.round(c.pos[2]) - z) <= HALF);
  const gone = near.filter(c => !kept(c)).length;
  const steps = [
    { t: 'The scan', d: 'A TOF-MRA scan. Moving blood looks bright, so the arteries stand out.', marks: [] as Candidate[] },
    { t: 'Stage 1: the 3D U-Net marks candidates', d: `It marks every spot that could be an aneurysm. There are ${near.length} in this part of the scan.`, marks: near },
    { t: 'Stage 2: the radiomics filter removes candidates', d: `It measures each candidate and removes the ones that do not look like an aneurysm. Here it removed ${gone} and kept ${near.length - gone}.`, marks: near },
  ];
  return (
    <RevealSection className="s-how" aria-labelledby="how-h">
      <h2 id="how-h">How the two stages work together</h2>
      <ol>{steps.map((s, i) => (
        <li key={s.t}>
          <div className="s-how-img" style={{ aspectRatio: `${X} / ${Y}` }}>
            <img src={`/api/scan/${g.subject_id}/slice.png?plane=axial&index=${z}&slab=${HALF}&hi=99.8&gamma=2.4`} loading="lazy"
                 alt={i === 0 ? 'Part of a real brain scan' : i === 1 ? `The same picture with ${near.length} candidates marked` : `The same picture with ${gone} candidates removed`} />
            {s.marks.map((c, n) => i === 2 && !kept(c)
              ? <span key={c.candidate_id} aria-hidden="true" className="gone" style={spot(c, X, Y, n)}>×</span>
              : <i key={c.candidate_id} aria-hidden="true" className={c.label === 'TP' ? 'real' : 'false'} style={spot(c, X, Y, n)} />)}
          </div>
          <h3>{s.t}</h3><p>{s.d}</p>
        </li>))}
      </ol>
      <a className="btn primary" href="#radiomics">See what the filter measures <Icon name="chevron" size={17} /></a>
    </RevealSection>
  );
}
const spot = (c: Candidate, X: number, Y: number, n: number) =>
  ({ left: `${(c.pos[0] + .5) / X * 100}%`, top: `${(Y - c.pos[1] - .5) / Y * 100}%`, '--n': n } as React.CSSProperties);

function Outcome({ m }: { m: Matrix }) {
  const base = m.rows.find(r => r.family === 'baseline');
  const best = m.rows.find(r => r.family === 'rf' && r.setting === 'Aggressive');
  if (!base || !best) return null;
  return (
    <RevealSection className="s-outcome" aria-labelledby="out-h">
      <h2 id="out-h">Results on {m.scans} test scans</h2>
      <div className="s-outcome-row">
        <div className="card">
          <h3>False positives per scan</h3>
          <p className="big"><s>{base.fp_per_scan?.toFixed(1)}</s><CountUp value={best.fp_per_scan ?? 0} from={base.fp_per_scan ?? 0} dp={1} ms={1800} /></p>
          <p>With the {NO_FILTER.replace(' only', '')} only, there were {base.fp_per_scan?.toFixed(1)}. With the radiomics filter, there were {best.fp_per_scan?.toFixed(1)}.</p>
        </div>
        <div className="card">
          <h3>Aneurysms found</h3>
          <p className="big"><CountUp value={best.lesion.tp} ms={1800} /><small> of {best.lesion.annotated}</small></p>
          <p>The filter removed {best.lesion.lost_to_filter} aneurysms by mistake. The 3D U-Net missed {best.lesion.never_proposed}.</p>
        </div>
      </div>
      <a className="btn primary" href="#overview">Open the results dashboard <Icon name="chevron" size={17} /></a>
    </RevealSection>
  );
}
