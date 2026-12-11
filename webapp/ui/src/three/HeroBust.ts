/* The Overview hero figure: a glass bust with the brain inside it.
 *
 * Two objects, from two different places.
 *
 * The brain is the real one — the same `public/anatomy/brain.glb` the Atlas
 * page draws, Z-Anatomy / BodyParts3D under CC BY-SA 4.0, with its
 * attribution in public/anatomy/ATTRIBUTION.md. Only the cortex, cerebellum,
 * brainstem and the arteries are kept; at this size anything finer is a
 * smudge. It is an anatomical reference and not a participant's scan, which
 * is what the caption beside it has to keep saying.
 *
 * The bust is generated here, in `bustGeometry()`, as a swept profile. There
 * is no head or body mesh in the atlas file and none is licensed into this
 * repository, so rather than import one the figure is built from a table of
 * cross-sections — crown, brow, nose, chin, neck, shoulders. It is a smooth
 * mannequin on purpose: a featureless form reads as "a person" without
 * implying a particular person, and the brain stays the thing being looked
 * at.
 *
 * Motion is a slow yaw oscillation between profile and three-quarter rear,
 * plus a shallow rise and fall of the brain's emissive term. Both stop dead
 * under prefers-reduced-motion, which renders one frame and never schedules
 * another.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { loadAtlasIndex, normKey } from './AtlasScene';

const MODEL = '/static/app/anatomy/brain.glb';
const DRACO = '/static/app/anatomy/draco/';

/* Matched to the page, not to the reference picture: the glass carries the
   warm grey of the surface tokens and the brain carries the accent, so the
   figure belongs to this dashboard rather than looking pasted in. */
/* Tuned towards the illustration this replaced: warm translucent flesh
   rather than cold grey glass, and a brain that carries more of the page's
   accent so it stays the thing being looked at. */
const C = {
  glass: 0xE6CFC4,
  rim: new THREE.Color(0.84, 0.72, 0.66),
  tissue: 0xC77A6B,
  tissueGlow: 0x9E4A42,
  artery: 0xC85A5A,
  arteryGlow: 0xA8343C,
};

const TISSUE = new Set(['cortex', 'cerebellum', 'brainstem', 'diencephalon', 'deep_grey']);

export interface HeroBustHandle {
  destroy(): void;
}

export interface HeroBustOptions {
  /** Called once the brain has loaded, so the host can fade the canvas in. */
  onReady?: () => void;
  /** Called if the brain cannot be loaded; the bust is shown without it. */
  onError?: () => void;
}

/* ------------------------------------------------------------- geometry */

/* Cross-sections down the figure: [y, halfWidth, frontDepth, backDepth], in
   head-radius units, crown first. The front and back depths are separate
   because a skull is not an ellipse — the back of the head carries further
   than the brow, and the neck sits well behind the chin. */
const RINGS: [number, number, number, number][] = [
  [1.000, 0.015, 0.015, 0.015],
  [0.962, 0.270, 0.265, 0.305],
  [0.900, 0.470, 0.455, 0.525],
  [0.800, 0.625, 0.590, 0.690],
  [0.660, 0.730, 0.675, 0.785],
  [0.500, 0.780, 0.715, 0.830],
  [0.330, 0.795, 0.735, 0.850],
  [0.170, 0.780, 0.755, 0.845],
  [0.020, 0.750, 0.775, 0.820],
  [-0.130, 0.705, 0.780, 0.780],
  [-0.270, 0.625, 0.700, 0.738],
  [-0.400, 0.535, 0.600, 0.695],
  [-0.510, 0.428, 0.485, 0.628],
  [-0.610, 0.330, 0.352, 0.522],
  [-0.700, 0.278, 0.283, 0.428],
  [-0.820, 0.268, 0.268, 0.382],
  [-0.950, 0.295, 0.280, 0.370],
  [-1.060, 0.345, 0.295, 0.385],
  [-1.160, 0.620, 0.325, 0.420],
  [-1.260, 1.000, 0.360, 0.455],
  [-1.360, 1.370, 0.400, 0.495],
  [-1.460, 1.680, 0.430, 0.525],
  [-1.570, 1.880, 0.450, 0.545],
  [-1.700, 1.980, 0.460, 0.555],
];

/* Catmull-Rom through the table, clamped at both ends. */
function sample(t: number, i: number): number {
  const n = RINGS.length;
  const span = RINGS[0][0] - RINGS[n - 1][0];
  const y = RINGS[0][0] - t * span;
  let k = 0;
  while (k < n - 2 && RINGS[k + 1][0] > y) k++;
  const a = RINGS[Math.max(0, k - 1)], b = RINGS[k];
  const c = RINGS[Math.min(n - 1, k + 1)], d = RINGS[Math.min(n - 1, k + 2)];
  const denom = b[0] - c[0];
  const u = denom === 0 ? 0 : (b[0] - y) / denom;
  const p0 = a[i], p1 = b[i], p2 = c[i], p3 = d[i];
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * ((2 * p1) + (-p0 + p2) * u
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

const yAt = (t: number) => RINGS[0][0] - t * (RINGS[0][0] - RINGS[RINGS.length - 1][0]);

/* The face. Three bumps on the front of the sweep — brow, nose, lips and
   chin — each a gaussian in height times a gaussian in azimuth, so they sit
   on the centre line and die out before the cheeks. Without them the figure
   reads as an egg in profile, and profile is where it spends half its time. */
function faceRelief(y: number, theta: number): number {
  const g = (v: number, mu: number, s: number) => Math.exp(-(((v - mu) / s) ** 2));
  const across = Math.exp(-((theta / 0.34) ** 2));
  const nose = 0.150 * g(y, -0.135, 0.105);
  const brow = 0.034 * g(y, 0.085, 0.085);
  const lips = 0.058 * g(y, -0.335, 0.070);
  const chin = 0.080 * g(y, -0.455, 0.070);
  return (nose + brow + lips + chin) * across;
}

function bustGeometry(rows = 150, cols = 108): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const y = yAt(t);
    const w = Math.max(0, sample(t, 1));
    const fd = Math.max(0, sample(t, 2));
    const bd = Math.max(0, sample(t, 3));
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      /* theta measured from the front (+z), signed, so the face relief is
         symmetric about it. */
      const theta = (u - 0.5) * Math.PI * 2;
      const ct = Math.cos(theta), st = Math.sin(theta);
      const depth = ct >= 0 ? fd : bd;
      const relief = faceRelief(y, Math.abs(theta) > Math.PI ? 0 : theta);
      pos.push(w * st, y, depth * ct + relief * Math.max(ct, 0));
      uv.push(u, 1 - t);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c, b = a + cols + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();

  /* The seam column is a duplicate of column 0, so its two normals are each
     averaged over half a neighbourhood and the join catches the light as a
     stripe. Average the pair and write it to both. */
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let r = 0; r <= rows; r++) {
    const a = r * (cols + 1), b = a + cols;
    const x = (n.getX(a) + n.getX(b)) / 2;
    const y = (n.getY(a) + n.getY(b)) / 2;
    const z = (n.getZ(a) + n.getZ(b)) / 2;
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
  return g;
}

/* ---------------------------------------------------------------- scene */

export function createHeroBust(host: HTMLElement, opts: HeroBustOptions = {}): HeroBustHandle {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  camera.position.set(0, -0.25, 5.85);
  camera.lookAt(0, -0.25, 0);

  /* Lit from above and behind on both sides, so the glass is read by its
     edges. A single key would flatten it to a silhouette. */
  scene.add(new THREE.HemisphereLight(0xFFFFFF, 0x9A8F93, 1.45));
  const key = new THREE.DirectionalLight(0xFFF4EE, 2.1);
  key.position.set(2.6, 3.4, 3.2);
  scene.add(key);
  const rimL = new THREE.DirectionalLight(0xE8DCE4, 2.4);
  rimL.position.set(-3.4, 1.4, -2.2);
  scene.add(rimL);
  const rimR = new THREE.DirectionalLight(0xF2E6E2, 1.5);
  rimR.position.set(3.2, 0.4, -2.6);
  scene.add(rimR);

  const root = new THREE.Group();
  scene.add(root);

  /* ------------------------------------------------------------- glass */

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: C.glass,
    roughness: 0.16,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.14,
    transparent: true,
    opacity: 0.19,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  /* Two things the stock material cannot do: fade the figure out at the
     bottom so the torso ends in air rather than on a cut edge, and lift the
     grazing angles so the silhouette holds against a white page. Both are
     cheaper here than as extra geometry or a post pass. */
  glassMat.onBeforeCompile = shader => {
    shader.uniforms.uFadeLo = { value: -1.62 };
    shader.uniforms.uFadeHi = { value: -1.25 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',
        '#include <common>\nvarying vec3 vLocal;\nuniform float uFadeLo;\nuniform float uFadeHi;')
      .replace('#include <opaque_fragment>', `
        float fade = smoothstep(uFadeLo, uFadeHi, vLocal.y);
        float fres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
        diffuseColor.a = clamp(diffuseColor.a + fres * 0.74, 0.0, 1.0) * fade;
        outgoingLight += fres * vec3(${C.rim.r.toFixed(3)}, ${C.rim.g.toFixed(3)}, ${C.rim.b.toFixed(3)}) * 0.62 * fade;
        #include <opaque_fragment>
      `);
  };

  const bustGeo = bustGeometry();
  const bust = new THREE.Mesh(bustGeo, glassMat);
  /* The ring table is written in depth units; a head is about four-fifths
     as wide as it is deep, and left round it reads as a balloon. */
  bust.scale.x = 0.80;
  bust.renderOrder = 2;
  root.add(bust);

  /* ------------------------------------------------------------- brain */

  const tissueMat = new THREE.MeshStandardMaterial({
    color: C.tissue, emissive: C.tissueGlow, emissiveIntensity: 0.30,
    roughness: 0.52, metalness: 0.02,
  });
  const arteryMat = new THREE.MeshStandardMaterial({
    color: C.artery, emissive: C.arteryGlow, emissiveIntensity: 0.42,
    roughness: 0.38, metalness: 0.05,
  });

  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  let disposed = false;
  let brain: THREE.Group | null = null;

  (async () => {
    try {
      /* The atlas index, and the key normaliser that goes with it. Mesh
         names are not the manifest's names: three turns whitespace into
         underscores and drops dots, so the two only meet through normKey.
         Matching on the raw strings quietly finds almost nothing. */
      const index = await loadAtlasIndex();
      if (disposed) return;

      const gltf = await loader.loadAsync(MODEL);
      if (disposed) { gltf.scene.traverse(disposeOf); return; }

      const keep: THREE.Mesh[] = [];
      gltf.scene.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        let cat: string | undefined;
        for (let cur: THREE.Object3D | null = m; cur && !cat; cur = cur.parent) {
          cat = index.get(normKey(cur.name || ''))?.category;
        }
        if (cat === 'arteries') { m.material = arteryMat; keep.push(m); }
        else if (cat && TISSUE.has(cat)) { m.material = tissueMat; keep.push(m); }
        else m.visible = false;
      });
      if (!keep.length) { opts.onError?.(); return; }

      /* Fit on the brain tissue alone and seat it in the cranium. The
         vertebral arteries run most of the way down the neck in this model,
         so fitting the whole thing would shrink the brain to a pea. */
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3();
      for (const m of keep) if (m.material === tissueMat) box.expandByObject(m);
      if (box.isEmpty()) for (const m of keep) box.expandByObject(m);
      const size = box.getSize(new THREE.Vector3());
      const centre = box.getCenter(new THREE.Vector3());
      const s = 1.26 / Math.max(size.x, size.y, size.z);
      gltf.scene.scale.setScalar(s);
      gltf.scene.position.copy(centre).multiplyScalar(-s);

      brain = new THREE.Group();
      brain.add(gltf.scene);
      /* The atlas already faces +Z, the same way as the bust. Rotating it
         half a turn puts the occipital lobe behind the brow and the
         cerebellum under the chin, which is wrong in a way that is easy to
         miss at this size — check the cerebellum against the nose. */
      brain.rotation.y = 0;
      brain.position.set(0, 0.30, 0.0);
      brain.renderOrder = 1;
      root.add(brain);
      opts.onReady?.();
      if (reduced) renderer.render(scene, camera);
    } catch {
      if (!disposed) opts.onError?.();
    }
  })();

  /* ------------------------------------------------------------ motion */

  /* A full half-turn: left profile through full face to right profile, then
     back. 180 degrees is the whole point of having geometry here rather
     than an image — a flat picture cannot pass 90 without showing its own
     edge, and past that its mirror, which would put the brain on the wrong
     side of the head.
     Eased so it settles at each profile rather than snapping through, and
     slow: a 30-second there-and-back is 12 degrees a second, which reads as
     a figure being turned rather than as a spinning prop. */
  const A0 = -Math.PI / 2, A1 = Math.PI / 2, PERIOD = 30;
  const ease = (x: number) => x * x * (3 - 2 * x);
  root.rotation.y = A0 + (A1 - A0) * 0.22;

  let raf = 0;
  const clock = new THREE.Clock();

  function frame() {
    if (disposed) return;
    const t = clock.getElapsedTime();
    const saw = (t % PERIOD) / PERIOD;
    const tri = saw < 0.5 ? saw * 2 : 2 - saw * 2;
    root.rotation.y = A0 + (A1 - A0) * ease(tri);
    const pulse = 0.5 + 0.5 * Math.sin((t / 5.2) * Math.PI * 2);
    tissueMat.emissiveIntensity = 0.24 + 0.14 * pulse;
    arteryMat.emissiveIntensity = 0.34 + 0.20 * pulse;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------ sizing */

  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    /* Hold the figure's height as the box narrows, so a phone gets the same
       bust cropped at the sides rather than a distant speck. */
    camera.fov = w / h < 0.78 ? 30 : 26;
    camera.updateProjectionMatrix();
    if (disposed) return;
    if (reduced || !raf) renderer.render(scene, camera);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  if (!reduced) raf = requestAnimationFrame(frame);

  /* --------------------------------------------------------- teardown */

  function disposeOf(o: THREE.Object3D) {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.geometry?.dispose();
  }

  return {
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (brain) brain.traverse(disposeOf);
      bustGeo.dispose();
      glassMat.dispose();
      tissueMat.dispose();
      arteryMat.dispose();
      draco.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
