import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Candidate, Geometry } from '../api';

/* The same scan twice, side by side, turned together.
 *
 * Left: every candidate the 3D U-Net marked. Right: the same candidates after
 * the radiomics filter, where a removed one becomes a grey cross. Nothing
 * disappears, so the two can be compared point for point.
 *
 * The picture is the scan itself, with its arteries made brighter by the
 * server (/api/scan/.../arteries). Each pixel shows the brightest voxel along
 * its line of sight, which is how radiologists usually view a TOF-MRA. It is
 * drawn once and copied to both halves, so they cannot fall out of step.
 */
const VERT = `varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FRAG = `
precision highp float; precision highp sampler3D;
uniform sampler3D vol; uniform vec3 size, eye; varying vec3 p;
void main(){
  vec3 d = normalize(p - eye), a = (-size * .5 - eye) / d, b = (size * .5 - eye) / d;
  vec3 lo = min(a, b), hi = max(a, b);
  float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(hi.x, min(hi.y, hi.z)), best = 0., mean = length(eye);
  for (int i = 0; i < 420; i++) {
    float t = t0 + float(i) * .75; if (t > t1) break;
    float v = texture(vol, (eye + d * t) / size + .5).r;
    v = smoothstep(.4, 1.12, v) * .94 + v * .06;
    best = max(best, v * clamp(1.12 - (t - mean + 70.) / 330., .5, 1.));
  }
  vec3 c = mix(vec3(.018, .05, .065), vec3(.30, .47, .53), smoothstep(0., .32, best));
  c = mix(c, vec3(1., .955, .89), smoothstep(.2, .85, best));
  gl_FragColor = vec4(c, 1.);
}`;
/* Voxels to scene: seen from above with the face at the top, like the scan images. */
const put = (p: number[], shape: number[]) => new THREE.Vector3(...p.map((v, i) => v + .5 - shape[i] / 2) as [number, number, number]);

export function VesselCompare({ geometry, kept, left, right, selected, onSelect, spin = true }: {
  geometry: Geometry;
  kept: (c: Candidate) => boolean;
  left: React.ReactNode; right: React.ReactNode;
  selected?: string; onSelect?: (c: Candidate) => void; spin?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const layers = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const views = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)];
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const act = useRef({ reset: () => {}, zoom: (_: number) => {} });

  useEffect(() => {
    const box = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false }); }
    catch { setState('failed'); return; }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [X, Y, Z] = geometry.shape, shape = new THREE.Vector3(X, Y, Z);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 1, 3000);
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide,
      uniforms: { vol: { value: null }, size: { value: shape }, eye: { value: camera.position } } });
    const cube = new THREE.BoxGeometry(X, Y, Z);
    scene.add(new THREE.Mesh(cube, mat));
    let texture: THREE.Data3DTexture | null = null, gone = false, dirty = true;
    fetch(`/api/scan/${encodeURIComponent(geometry.subject_id)}/arteries`).then(r => { if (!r.ok) throw r; return r.arrayBuffer(); }).then(data => {
      if (gone) return;
      texture = new THREE.Data3DTexture(new Uint8Array(data), X, Y, Z);
      texture.format = THREE.RedFormat; texture.minFilter = texture.magFilter = THREE.LinearFilter;
      texture.unpackAlignment = 1; texture.needsUpdate = true;
      mat.uniforms.vol.value = texture; dirty = true; setState('ready');
    }).catch(() => { if (!gone) setState('failed'); });

    const points = geometry.candidates.map(c => put(c.pos, geometry.shape));
    const frame = new THREE.Box3().setFromPoints(points.length ? points : [new THREE.Vector3()]);
    frame.expandByVector(new THREE.Vector3(8, 12, 0));
    const mid = frame.getCenter(new THREE.Vector3()), span = frame.getSize(new THREE.Vector3());
    span.x = Math.max(span.x, X * .62); span.y = Math.max(span.y, Y * .5);
    const controls = new OrbitControls(camera, box);
    controls.enableDamping = true; controls.enablePan = false; controls.enableZoom = false; controls.rotateSpeed = .7;
    controls.target.copy(mid);
    const home = new THREE.Vector3(0, -.12, 1).normalize();
    let W = 0, H = 0, near = 1, visible = true, touched = 0, t = 0, last = performance.now(), raf = 0;

    const place = (dir: THREE.Vector3) => {
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const far = Math.max(span.y / 2 / half, span.x / 2 / (half * camera.aspect)) * near + span.z * .3;
      camera.position.copy(dir).setLength(far).add(mid); dirty = true;
    };
    const now = () => camera.position.clone().sub(mid);
    const size = () => {
      const a = layers[0].current!.getBoundingClientRect(); if (!a.width || !a.height) return;
      W = a.width; H = a.height;
      renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(W, H, false);
      views.forEach(c => { c.current!.width = renderer.domElement.width; c.current!.height = renderer.domElement.height; });
      camera.aspect = W / H; camera.updateProjectionMatrix();
      place(now().lengthSq() > 4 ? now() : home);
    };
    camera.position.copy(mid);
    act.current = { reset: () => { near = 1; touched = 0; t = 0; place(home); },
      zoom: k => { near = THREE.MathUtils.clamp(near * k, .3, 1.6); place(now()); } };
    const v = new THREE.Vector3(), was = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

    const draw = (time: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(.05, (time - last) / 1000); last = time;
      if (!visible || !W) return;
      if (spin && !still && texture && time > touched) {
        t += dt; camera.position.sub(mid).applyAxisAngle(up, .16 * Math.cos(t * .4) * dt).add(mid);
      }
      controls.update();
      if (!dirty && was.distanceToSquared(camera.position) < 1e-4) return;
      was.copy(camera.position); dirty = false;
      if (texture) { renderer.render(scene, camera); views.forEach(c => c.current?.getContext('2d')?.drawImage(renderer.domElement, 0, 0)); }
      else camera.updateMatrixWorld();
      const at = points.map(p => { v.copy(p).project(camera); return `translate(${((v.x + 1) / 2 * W).toFixed(1)}px, ${((1 - v.y) / 2 * H).toFixed(1)}px)`; });
      layers.forEach(l => at.forEach((m, i) => { const el = l.current?.children[i] as HTMLElement | undefined; if (el) el.style.transform = m; }));
    };
    const hold = () => { touched = Infinity; }, free = () => { touched = performance.now() + 1600; };
    box.addEventListener('pointerdown', hold); box.addEventListener('pointerenter', hold); box.addEventListener('pointerleave', free);
    const ro = new ResizeObserver(size); ro.observe(box);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(box);
    size(); raf = requestAnimationFrame(draw);
    return () => {
      gone = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose();
      box.removeEventListener('pointerdown', hold); box.removeEventListener('pointerenter', hold); box.removeEventListener('pointerleave', free);
      texture?.dispose(); cube.dispose(); mat.dispose(); renderer.dispose(); renderer.forceContextLoss();
    };
  }, [geometry, spin]);

  const marks = (filtered: boolean) => geometry.candidates.map((c, i) => {
    const real = c.label === 'TP', gone = filtered && !kept(c);
    const name = `${real ? 'Real aneurysm' : 'False positive'}${filtered ? gone ? ', removed' : ', kept' : ''}`;
    const cls = 'vc-mark' + (real ? ' real' : '') + (gone ? ' gone' : '') + (selected === c.candidate_id ? ' on' : '');
    return <button key={c.candidate_id} type="button" className={cls} style={{ '--n': i } as React.CSSProperties}
      tabIndex={real || selected === c.candidate_id ? 0 : -1} aria-label={name} onClick={() => onSelect?.(c)}><i /><b>{name}</b></button>;
  });
  return (
    <div className="vc" ref={host} role="group" aria-label="The same scan before and after the filter. Drag to turn both.">
      {[left, right].map((title, i) => (
        <figure key={i}><figcaption>{title}</figcaption>
          <div className="vc-view"><canvas ref={views[i]} aria-hidden="true" /><div className="vc-layer" ref={layers[i]}>{marks(i === 1)}</div></div>
        </figure>))}
      {state !== 'ready' && <p className="vc-note" role="status">{state === 'loading' ? 'Loading the arteries' : 'The 3D view cannot be shown here. The scan images still work.'}</p>}
      <div className="vc-tools" onPointerDown={e => e.stopPropagation()}>
        <button type="button" aria-label="Zoom in" onClick={() => act.current.zoom(.8)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => act.current.zoom(1.25)}>−</button>
        <button type="button" onClick={() => act.current.reset()}>Reset view</button>
      </div>
    </div>
  );
}
