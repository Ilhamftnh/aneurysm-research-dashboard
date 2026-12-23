/* The teaching scene: one continuous space holding brain, arterial tree and
 * a detailed vessel, with a guided camera that moves between them.
 *
 * The scene is continuous rather than a set of separate models swapped in
 * and out. Every stage of the guided sequence is the same world at a
 * different camera position and different material opacities, so the viewer
 * never loses track of where they are — the aneurysm they end on is visibly
 * the one that was inside the brain they started with. Cutting between
 * separate scenes would let scale, orientation and position all change at
 * once, and the viewer could not tell which change was the point.
 *
 * Three constraints the medical subject imposes.
 *
 *   The rupture state is a labelled schematic, not an event. No bursting, no
 *   spray, no red flood. It shows where blood collects — the subarachnoid
 *   space — with the anatomy still visible underneath. The clinically useful
 *   fact is where the blood goes and why that is dangerous; a dramatic
 *   animation teaches nothing and trades on alarm.
 *
 *   No probability, no prediction. The scene never implies that this
 *   aneurysm will rupture or assigns it a risk. Most never do.
 *
 *   Nothing here is patient data, and every view says so on the canvas.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ANEURYSM_SITE, ARTERIES, arteryMesh, brainGeometry,
  cerebellumGeometry, centreline, landmarks, vesselGeometry,
} from './vessel';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { loadAtlasIndex, normKey, type AtlasNode } from './AtlasScene';
import { RoomEnvironment }
  from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Stage = 'brain' | 'arteries' | 'vessel' | 'aneurysm'
                  | 'detection';

/* What the 3D U-Net did, on the same vessel. Three outcomes, and the whole
   point of the scene is that they are told apart by what is present, not by
   a caption:

     true     a real aneurysm is there and the AI flagged it
     false    the AI flagged a place where there is no aneurysm — here a
              normal bifurcation, which is what the wall actually looks like
              at a vessel junction
     missed   a real aneurysm is there and the AI did not flag it

   The vessel itself morphs between its healthy and aneurysmal state, so a
   false positive is shown on an artery that genuinely has nothing wrong with
   it. Drawing a false positive on a vessel that still has a bulge would teach
   the opposite of the intended lesson. */
export type Detection = 'none' | 'true' | 'false' | 'missed';
export type Mode = 'normal' | 'unruptured' | 'rupture';

/* A scrubbable, fully determined picture of the scene.
 *
 * setStage and setMode are a state machine: you ask for a state and the
 * scene eases itself there over a second or so. That is right for a reader
 * clicking between views, and useless for a timeline, where position must
 * be a pure function of time so that dragging the scrubber backwards is
 * exactly the reverse of dragging it forwards.
 *
 * drive() is that pure function. Every field is an absolute value, not a
 * target to approach, and while a drive is set it overrides the easing. */
export interface Drive {
  morph: number;   // 0 healthy wall .. 1 fully formed sac
  bleed: number;   // 0 .. 1, blood in the subarachnoid space
  zoom:  number;   // 0 the whole artery .. 1 the dome alone
  pulse: number;   // 0 .. 1, one expanding ring: the instant of rupture
  /* 0 .. 1, how much of the head is let back into frame. The final shot of
     the rupture sequence has to answer "where did the blood go?", and that
     answer is only legible once the artery is seen inside the brain again
     rather than floating on its own. */
  context: number;
}

export interface StageInfo {
  stage: Stage; title: string; body: string;
}

export interface ModeInfo {
  title: string; changed: string; caution: string | null;
}

const C = {
  brain: 0xD9C3B4,
  brainDeep: 0xB99C8C,
  vessel: 0xA35B52,
  highlight: 0xBD8B55,
  neck: 0x0E5E73,
  blood: 0x8E3B30,
  canvas: 0xF4F1EA,   /* warm ivory - matches --bg */
};

export const STAGES: StageInfo[] = [
  { stage: 'brain', title: 'The brain',
    body: 'Roughly 165 mm front to back. The arteries that matter here run ' +
          'underneath it and around its base, not through its surface.' },
  { stage: 'arteries', title: 'The arteries beneath',
    body: 'The brain is made transparent to show the cerebral circulation. ' +
          'The ring at the base is the circle of Willis, where the two ' +
          'carotid arteries and the basilar artery meet. Most aneurysms ' +
          'arise on or near it.' },
  { stage: 'vessel', title: 'One artery',
    body: 'Following the left middle cerebral artery outward from the ' +
          'circle of Willis to its first major division. Aneurysms form at ' +
          'these divisions, where flowing blood strikes the wall head-on.' },
  { stage: 'detection', title: 'What the AI sees',
    body: 'The 3D U-Net looks for bulges. A real aneurysm is one. So, at a ' +
          'glance, is the outside wall of a healthy junction where two ' +
          'arteries divide \u2014 which is why the same 3D U-Net that finds ' +
          'aneurysms also flags places where there is nothing wrong.' },
  { stage: 'aneurysm', title: 'The aneurysm',
    body: 'A saccular aneurysm: a pouch of the artery’s own wall, ' +
          'about 5.6 mm across, joined to the vessel by a narrower neck. ' +
          'Against a 165 mm brain, this is what the 3D U-Net is looking ' +
          'for.' },
];

export interface AnatomyOptions {
  onStage?: (s: StageInfo) => void;
  onMode?: (m: ModeInfo) => void;
  compact?: boolean;         // hero: no labels, gentle idle rotation
  /* Gentle idle rotation of the camera about the model. Defaults to on for
     the compact hero and off elsewhere; a page can opt in explicitly. Always
     suppressed under prefers-reduced-motion, and stops for good the first
     time the viewer drags the model. */
  spin?: boolean;
  /* Wheel zoom. Off where the model sits in a scrolling page. */
  zoom?: boolean;
  /* Load the Z-Anatomy reference brain for the first two stages. Off for
     the compact hero, which never shows the whole head. */
  realBrain?: boolean;
  /* Called once the reference model is in, or has failed and the
     schematic brain is being used instead. */
  onModel?: (s: 'real' | 'schematic') => void;
}

export interface AnatomyHandle {
  setStage(s: Stage, animate?: boolean): void;
  setDetection(d: Detection): void;
  setMode(m: Mode): void;
  set(k: 'labels' | 'transparent' | 'section' | 'spin' | 'showBrain'
       | 'showArteries' | 'flow', v: boolean): void;
  setHighlight(h: 'none' | 'dome' | 'neck'): void;
  /* Pass null to hand control back to the state machine. */
  drive(d: Drive | null): void;
  reset(): void;
  describeMode(m: Mode): ModeInfo;
  destroy(): void;
  readonly stage: Stage;
}

/* Camera placement per stage: where to look and how big the thing being
   looked at is. Distance is computed from the viewport rather than fixed, so
   a tall narrow hero panel and a wide page both frame correctly. */
const FRAMING: Record<Stage, { target: THREE.Vector3; radius: number }> = {
  brain:     { target: new THREE.Vector3(0, 0, 0), radius: 96 },
  arteries:  { target: new THREE.Vector3(0, -8, 0), radius: 58 },
  vessel:    { target: ANEURYSM_SITE.clone(), radius: 30 },
  aneurysm:  { target: new THREE.Vector3(0, 3, 0), radius: 12.5 },
  /* Wide enough to hold the dome and the bifurcation at once: this scene is
     a comparison between two places on the same artery, so both have to be
     in frame together. */
  detection: { target: new THREE.Vector3(0, 2, 0), radius: 17 },
};

export function createAnatomyScene(
  host: HTMLElement, opts: AnatomyOptions = {},
): AnatomyHandle {
  const reduced = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)').matches ?? false;

  const renderer = new THREE.WebGLRenderer({
    antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x0E1D23, 1);
  /* Soft realism comes from two things, and neither is a bigger light rig.
     Filmic tone mapping rolls highlights off instead of clipping them to
     flat white, which is what makes a lit sphere read as plastic; and the
     exposure is pulled below 1 because the page behind the model is ivory
     rather than near-black, so the same material now sits in a bright room. */
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.localClippingEnabled = true;
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label',
    'Interactive three-dimensional illustration of the brain, the cerebral ' +
    'arteries and a saccular aneurysm. Drag to rotate, scroll to zoom. The ' +
    'text beside the model carries the same information.');

  /* Callouts. Plain DOM over the canvas rather than sprites: they stay
     crisp at any pixel ratio, use the page's own type, and cost nothing to
     restyle. They repeat what the text beside the model already says, so
     they are hidden from assistive technology rather than read twice. */
  const labelLayer = document.createElement('div');
  labelLayer.className = 'anat-labels';
  labelLayer.setAttribute('aria-hidden', 'true');
  host.appendChild(labelLayer);
  const labelEls = new Map<string, HTMLSpanElement>();

  const scene = new THREE.Scene();

  /* A studio sweep rather than a flat fill.
   *
   * Against a single flat ivory the brain - which is itself a pale warm
   * colour - loses its silhouette and reads as a smudge. A photographer
   * would not light a pale object against a wall of the same value; they
   * would put it in front of a cyclorama that falls off towards the floor.
   * This is that cyclorama: one vertical gradient, two stops, no texture
   * file. It gives every pale form an edge to sit against without tinting
   * the anatomy, because it never touches the model's own material. */
  const sweep = document.createElement('canvas');
  sweep.width = 4; sweep.height = 512;
  {
    const g2 = sweep.getContext('2d')!;
    const grad = g2.createLinearGradient(0, 0, 0, 512);
    /* Deep ink, the same as every other imagery panel. The pale tissue and
       the red arteries both read against it. */
    grad.addColorStop(0.00, '#1D3640');
    grad.addColorStop(0.55, '#11242B');
    grad.addColorStop(1.00, '#0B171C');
    g2.fillStyle = grad; g2.fillRect(0, 0, 4, 512);
  }
  const sweepTex = new THREE.CanvasTexture(sweep);
  sweepTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = sweepTex;

  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 3000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enableZoom = opts.zoom ?? true;
  controls.minDistance = 8;
  controls.maxDistance = 420;

  /* Lighting: three sources, none of them coloured. A clinical illustration
     is lit to show form — key high and forward, weak fill opposite to keep
     the shadow side readable, rim to separate tissue from a dark canvas.
     Coloured lights would make the arterial red unreliable, and that colour
     carries meaning. */
  /* The real work is done by an environment map rather than by lamps. A
     single soft room, pre-filtered, gives every curve of the vessel a
     gradient to roll across, which is the difference between tissue and
     painted plastic. The directional lights are kept only to place a
     direction - they are much weaker than they were against a dark canvas,
     because the ivory ground is now doing most of the filling. */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.045);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.82;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xFFF6E8, 0xC9BCA8, 0.38));
  const key = new THREE.DirectionalLight(0xFFF4E4, 0.95);
  key.position.set(60, 90, 80); scene.add(key);
  const fill = new THREE.DirectionalLight(0xE2E8EC, 0.3);
  fill.position.set(-70, -20, -50); scene.add(fill);
  /* Against ivory a rim light no longer separates the object from the
     ground - it blows the silhouette out. It is kept, faint, only to keep
     the far side of the dome from going muddy. */
  const rim = new THREE.DirectionalLight(0xDDF1F2, 1.1);
  rim.position.set(-30, 50, -90); scene.add(rim);

  /* ------------------------------------------------------------ world */

  const world = new THREE.Group();
  scene.add(world);

  const brainMat = new THREE.MeshStandardMaterial({
    color: C.brain, roughness: 0.78, metalness: 0.0,
    transparent: true, opacity: 1, side: THREE.FrontSide });
  const brain = new THREE.Mesh(brainGeometry(), brainMat);
  const cereb = new THREE.Mesh(cerebellumGeometry(),
    new THREE.MeshStandardMaterial({ color: C.brainDeep, roughness: 0.8,
      transparent: true, opacity: 1 }));
  cereb.position.set(0, -30, -44);
  world.add(brain, cereb);

  const treeMat = new THREE.MeshStandardMaterial({
    color: C.vessel, roughness: 0.42, metalness: 0.03,
    transparent: true, opacity: 0 });
  const tree = new THREE.Group();
  ARTERIES.forEach(a => {
    const m = new THREE.Mesh(arteryMesh(a), treeMat);
    m.userData.name = a.name;
    tree.add(m);
  });
  world.add(tree);

  /* --------------------------------------------- the reference brain
   *
   * The schematic brain above is a deformed ellipsoid: fine as somewhere
   * for the sequence to start, but it does not read as a brain at a glance,
   * and the first two stages are where a reader decides whether to trust
   * the rest. So when it can be loaded, the same Z-Anatomy / BodyParts3D
   * model the Atlas page uses (CC BY-SA 4.0, see public/anatomy/
   * ATTRIBUTION.md) replaces it for the brain and circle-of-Willis stages.
   * The close-up stages keep the schematic vessel: it is the only geometry
   * that can be morphed between healthy, aneurysm and rupture.
   *
   * The model is re-oriented from its own anatomy rather than from a
   * hard-coded rotation: left/right from the hemisphere labels, up from
   * cortex over brainstem. Its axes then match this scene's (+x left,
   * +y up, +z front), so the camera flight into the left middle cerebral
   * artery lands where the reader expects. */
  const real = new THREE.Group();
  real.visible = false;
  world.add(real);
  const realTissueMat = new THREE.MeshStandardMaterial({
    color: 0xCDAE9C, roughness: 0.66, metalness: 0,
    envMapIntensity: 0.6, transparent: false, opacity: 1 });
  const realArteryMat = new THREE.MeshStandardMaterial({
    color: 0xB0362C, roughness: 0.34, metalness: 0.02,
    transparent: true, opacity: 1 });
  const realClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
  realArteryMat.clippingPlanes = [realClip];
  let realReady = false;
  /* Named anchors for callouts, filled in once the model is placed. */
  const realAnchors: Record<string, THREE.Vector3> = {};
  let loadDisposed = false;

  if (opts.realBrain) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/static/app/anatomy/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    const TISSUE = new Set(['cortex', 'cerebellum', 'brainstem',
      'diencephalon']);
    loadAtlasIndex().then(index => {
      loader.load('/static/app/anatomy/brain.glb', gltf => {
        if (loadDisposed) return;
        const lookup = (o: THREE.Object3D): AtlasNode | null => {
          let cur: THREE.Object3D | null = o;
          while (cur) {
            const hit = index.get(normKey(cur.name || ''));
            if (hit) return hit;
            cur = cur.parent;
          }
          return null;
        };
        const tissue: THREE.Mesh[] = [], arteries: THREE.Mesh[] = [];
        const groups: Record<string, THREE.Mesh[]> = {};
        const put = (k: string, m: THREE.Mesh) =>
          (groups[k] ??= []).push(m);
        gltf.scene.traverse(o => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const n = lookup(m);
          if (!n) { m.visible = false; return; }
          if (n.category === 'arteries') {
            m.material = realArteryMat; arteries.push(m);
            const l = n.label.toLowerCase();
            if (l.includes('basilar')) put('basilar', m);
            if (l.includes('internal carotid')) put('ica', m);
            if (l.includes('middle cerebral') && n.side === 'left')
              put('mca', m);
            if (l.includes('communicating')) put('cow', m);
          } else if (TISSUE.has(n.category)) {
            m.material = realTissueMat; tissue.push(m);
            put(n.category, m);
            if (n.category === 'cortex') put('cortex-' + n.side, m);
          } else { m.visible = false; }
        });
        if (!tissue.length || !arteries.length) {
          opts.onModel?.('schematic'); return;
        }
        gltf.scene.updateMatrixWorld(true);
        const centreOf = (ms: THREE.Mesh[] | undefined) => {
          const b = new THREE.Box3();
          (ms ?? []).forEach(m => b.expandByObject(m));
          return b.isEmpty() ? null : b.getCenter(new THREE.Vector3());
        };
        const cL = centreOf(groups['cortex-left']);
        const cR = centreOf(groups['cortex-right']);
        const cC = centreOf(groups['cortex']);
        const cS = centreOf(groups['brainstem']) ?? centreOf(groups['cerebellum']);
        if (cL && cR && cC && cS) {
          const L = cL.clone().sub(cR).normalize();
          const U = cC.clone().sub(cS);
          U.addScaledVector(L, -U.dot(L)).normalize();
          const F = new THREE.Vector3().crossVectors(L, U).normalize();
          const basis = new THREE.Matrix4().makeBasis(L, U, F).invert();
          gltf.scene.quaternion.setFromRotationMatrix(basis);
        }
        const holder = new THREE.Group();
        holder.add(gltf.scene);
        holder.updateMatrixWorld(true);
        const box = new THREE.Box3();
        tissue.forEach(m => box.expandByObject(m));
        const size = box.getSize(new THREE.Vector3());
        const k = 165 / Math.max(size.z, size.x, 1e-6);
        const c = box.getCenter(new THREE.Vector3());
        holder.scale.setScalar(k);
        holder.position.copy(c).multiplyScalar(-k).add(
          new THREE.Vector3(0, -4, 2));
        real.add(holder);
        real.updateMatrixWorld(true);
        const wb = new THREE.Box3();
        tissue.forEach(m => wb.expandByObject(m));
        /* The vertebral and carotid arteries run down the neck in the file;
           they are cut just under the brain so they end cleanly. */
        realClip.constant = -(wb.min.y - 8);
        const anchor = (key: string, ms?: THREE.Mesh[]) => {
          if (!ms?.length) return;
          const b = new THREE.Box3();
          ms.forEach(m => b.expandByObject(m));
          const p = b.getCenter(new THREE.Vector3());
          if (p.y < wb.min.y + 4) p.y = Math.min(b.max.y, wb.min.y + 10);
          realAnchors[key] = p;
        };
        anchor('cortex', groups['cortex-left']);
        anchor('cerebellum', groups['cerebellum']);
        if (groups['cerebellum']) {
          /* Its box includes the peduncles, which sit up against the
             brainstem; the callout belongs on the lobe itself, low and
             at the back. */
          const b = new THREE.Box3();
          groups['cerebellum'].forEach(m => b.expandByObject(m));
          realAnchors.cerebellum = new THREE.Vector3(
            (b.min.x + b.max.x) / 2 + (b.max.x - b.min.x) * 0.3,
            b.min.y + (b.max.y - b.min.y) * 0.35,
            b.min.z + (b.max.z - b.min.z) * 0.25);
        }
        anchor('brainstem', groups['brainstem']);
        anchor('basilar', groups['basilar']);
        anchor('ica', groups['ica']);
        anchor('mca', groups['mca']);
        anchor('cow', groups['cow']);
        if (realAnchors.cortex) realAnchors.cortex.y = wb.max.y - 14;
        /* Seen from below, the neck vessels point straight at the camera
           and bury the ring. Cut them a little under the ring instead. */
        if (realAnchors.cow) {
          const cut = Math.max(wb.min.y - 8, realAnchors.cow.y - 22);
          realClip.constant = -cut;
          if (realAnchors.ica && realAnchors.ica.y < cut + 6) {
            realAnchors.ica.y = cut + 6;
          }
        }
        realReady = true;
        real.visible = true;
        opts.onModel?.('real');
        if (!userMoved) frame(state.stage, false);
      }, undefined, () => { opts.onModel?.('schematic'); });
    }).catch(() => opts.onModel?.('schematic'));
  }

  /* The detailed vessel lives at the aneurysm site, oriented along the
     parent artery's own direction there, so zooming in from the tree arrives
     at an artery that continues the one being followed. */
  const detail = new THREE.Group();
  detail.position.copy(ANEURYSM_SITE);
  detail.scale.setScalar(0.52);
  detail.rotation.set(0, -0.42, 0.22);
  world.add(detail);

  const uniforms = {
    uHighlight: { value: 0 },
    uHiColor: { value: new THREE.Color(C.highlight) },
  };

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

  function wallMaterial() {
    const m = new THREE.MeshStandardMaterial({
      color: C.vessel, roughness: 0.46, metalness: 0.02,
      side: THREE.DoubleSide, transparent: true, opacity: 1 });
    m.onBeforeCompile = sh => {
      sh.uniforms.uHighlight = uniforms.uHighlight;
      sh.uniforms.uHiColor = uniforms.uHiColor;
      /* The vertex stage only passes the lesion field through. The morph
         itself is applied on the CPU, because an approximated normal on a
         curved dome shows immediately as banding across the one surface this
         page is about; vessel.ts supplies exact normals for both ends. */
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>',
          '#include <common>\nattribute float aField;\nvarying float vField;')
        .replace('#include <begin_vertex>',
          '#include <begin_vertex>\nvField = aField;');
      /* Dome and neck are tinted from the same field rather than being
         separate meshes, so a highlight cannot land where the geometry is
         not. The dome is the high end; the neck is the band where it falls
         away, which is the waist by definition. */
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>',
          '#include <common>\nvarying float vField;\n' +
          'uniform float uHighlight;\nuniform vec3 uHiColor;')
        .replace('#include <dithering_fragment>', `
          #include <dithering_fragment>
          float band = 0.0;
          if (uHighlight > 0.5 && uHighlight < 1.5) {
            band = smoothstep(0.34, 0.72, vField);
          } else if (uHighlight > 1.5) {
            band = smoothstep(0.08, 0.26, vField)
                 * (1.0 - smoothstep(0.30, 0.52, vField));
          }
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uHiColor, band * 0.72);`);
    };
    return m;
  }

  const geo = vesselGeometry();
  const wallMat = wallMaterial();
  const wall = new THREE.Mesh(geo, wallMat);
  detail.add(wall);

  /* Blood flow along the lumen. The only animated element in the normal
     state, because direction of flow is the one thing about a healthy artery
     a still image cannot show. */
  const flowCurve = centreline();
  const FLOW_N = 240;
  let sway = 0;
  const flowSeed = new Float32Array(FLOW_N);
  for (let i = 0; i < FLOW_N; i++) flowSeed[i] = Math.random();
  const flowGeo = new THREE.BufferGeometry();
  flowGeo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(FLOW_N * 3), 3));
  const flow = new THREE.Points(flowGeo, new THREE.PointsMaterial({
    color: 0xF0D9CF, size: 0.46, sizeAttenuation: true,
    transparent: true, opacity: 0.8, depthWrite: false }));
  detail.add(flow);

  /* The subarachnoid overlay for the rupture explanation: a soft lens around
     the dome marking where blood collects. Not a splash. */
  const L1 = landmarks(1);
  /* Sized against the dome, not against the frame. At twice the dome's
     radius it swallowed the artery at close range and read as a balloon
     rather than as the space the blood has spread into - which is exactly
     the misreading this overlay exists to prevent. */
  const sub = new THREE.Mesh(new THREE.SphereGeometry(5.4, 48, 32),
    new THREE.MeshStandardMaterial({ color: C.blood, transparent: true,
      opacity: 0, roughness: 0.9, depthWrite: false,
      side: THREE.DoubleSide }));
  sub.position.copy(L1.apex).add(new THREE.Vector3(0, 0.5, 0));
  sub.scale.set(1.35, 0.95, 1.15);
  detail.add(sub);

  /* The rupture instant. One ring that opens outward from the dome and
     fades - the visual equivalent of a cut, marking *when* rather than
     dramatising *what*. No spray, no tearing, nothing that would imply
     this is a simulation of how the wall actually fails. */
  const pulseRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.16, 8, 64),
    new THREE.MeshBasicMaterial({ color: C.blood, transparent: true,
      opacity: 0, depthWrite: false }));
  pulseRing.position.copy(sub.position);
  pulseRing.visible = false;
  detail.add(pulseRing);

  /* ------------------------------------------------- detection markers */

  /* A 3D U-Net marker is four corner brackets on a plane that faces the
     camera — the way a detection box reads on an imaging workstation.
     
     The first attempt was a cube of 24 bars. Geometrically it was a cage,
     but at this scale and in perspective the far corners read as loose
     debris floating near the vessel rather than as one object pointing at
     one place. A billboarded square says "the model looked HERE" in a
     single glance, which is the whole job of the mark. */
  function bracket(colour: number, r: number) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: colour,
      transparent: true, opacity: 0, side: THREE.DoubleSide });
    const t = r * 0.13;        // bar thickness
    const L = r * 0.62;        // arm length
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(L, t, t), mat);
      h.position.set(sx * (r - L / 2), sy * r, 0);
      const v = new THREE.Mesh(new THREE.BoxGeometry(t, L, t), mat);
      v.position.set(sx * r, sy * (r - L / 2), 0);
      g.add(h, v);
    }
    g.visible = false;
    return { group: g, mat };
  }

  const MARK_R = 3.7;
  const aiMark = bracket(0xE58F88, MARK_R);
  const gtMark = new THREE.Mesh(
    new THREE.TorusGeometry(MARK_R * 1.0, MARK_R * 0.07, 10, 48),
    /* Ink, not white. The reference annotation used to be drawn white
       against a near-black canvas; on ivory that ring disappears. Ink is
       the one value that is legible on this ground and is neither arterial
       red nor any classification colour, so it cannot be misread as either
       tissue or a decision. */
    new THREE.MeshBasicMaterial({ color: 0xF1F4F3, transparent: true,
      opacity: 0 }));
  gtMark.visible = false;
  detail.add(aiMark.group, gtMark);

  const MARK_AT: Record<string, () => THREE.Vector3> = {
    dome: () => landmarks(1).sac,
    /* On the junction itself, where a healthy bifurcation bulges slightly
       and where this 3D U-Net's false positives concentrate. The mark is a
       billboarded square that frames the point, so it wants the point
       itself — an offset "just outside the wall" left it floating in space
       beside the vessel instead of on it. */
    bifurcation: () => landmarks(1).bifurcation.clone(),
  };

  /* ------------------------------------------------------------ state */

  const state = {
    stage: 'aneurysm' as Stage,
    mode: 'unruptured' as Mode,
    morph: 1, morphTarget: 1,
    labels: !opts.compact,
    transparent: false,
    section: false,
    spin: (opts.spin ?? Boolean(opts.compact)) && !reduced,
    showBrain: true,
    showArteries: true,
    highlight: 'none' as 'none' | 'dome' | 'neck',
    detection: 'none' as Detection,
    drive: null as Drive | null,
    flow: !reduced,
  };

  /* Target opacities per stage. The brain fades rather than vanishing, so
     the arteries are always seen *inside* something. */
  const STAGE_OPACITY: Record<Stage, {
    brain: number; tree: number; detail: number }> = {
    brain:    { brain: 1,    tree: 0,    detail: 0 },
    /* The brain stays readable as a brain behind the vessels: at 0.17 it
       disappeared against the dark canvas and the arteries floated in a
       void, which is the opposite of the point. */
    arteries: { brain: 0.26, tree: 1,    detail: 0 },
    detection:{ brain: 0,    tree: 0,    detail: 1 },
    vessel:   { brain: 0.07, tree: 0.85, detail: 1 },
    aneurysm: { brain: 0,    tree: 0,    detail: 1 },
  };

  /* ---------------------------------------------------------- camera */

  function fovs() {
    const v = THREE.MathUtils.degToRad(camera.fov);
    return { v, h: 2 * Math.atan(Math.tan(v / 2) * camera.aspect) };
  }
  function fitDistance(radius: number) {
    const f = fovs();
    return 1.12 * radius / Math.sin(Math.min(f.v, f.h) / 2);
  }

  const camFrom = new THREE.Vector3();
  const camTo = new THREE.Vector3();
  const tgtFrom = new THREE.Vector3();
  const tgtTo = new THREE.Vector3();
  let camT = 1;              // 1 = settled
  let camDur = 1200;
  let camStart = 0;

  const VIEW_DIR = new THREE.Vector3(0.42, 0.34, 0.84).normalize();
  /* The two wide stages get their own viewpoints: a lateral view of the
     left hemisphere reads as "a brain" at once, and the circle of Willis
     can only be seen from underneath. */
  const VIEW_BY_STAGE: Partial<Record<Stage, THREE.Vector3>> = {
    brain: new THREE.Vector3(0.93, 0.16, 0.33).normalize(),
    arteries: new THREE.Vector3(0.3, -0.62, 0.72).normalize(),
  };

  function frame(stage: Stage, animate: boolean) {
    const f = FRAMING[stage];
    /* The detailed vessel sits inside a scaled group, so its framing target
       has to be taken in world space rather than in its own local space. */
    /* The detailed vessel sits inside a scaled, rotated group, so the two
       close stages take their target in the group's local space and convert
       it, rather than guessing a world position. */
    const close = stage === 'aneurysm' || stage === 'detection';
    let target: THREE.Vector3;
    if (stage === 'aneurysm') {
      /* One fixed target for healthy, aneurysm and rupture, so the three
         views compare like for like: only the wall changes, not the
         framing. Midway between the dome and the branch point keeps both
         the sac and the parent artery in frame. */
      const L1 = landmarks(1);
      target = detail.localToWorld(
        L1.apex.clone().lerp(L1.bifurcation, 0.8));
    } else if (stage === 'detection') {
      /* Midway between the two places being compared: the dome, and the
         junction where the false positive sits. */
      const a = landmarks(1).apex;
      const b = MARK_AT.bifurcation();
      target = detail.localToWorld(
        a.clone().add(b).multiplyScalar(0.5));
    } else {
      target = f.target.clone();
    }
    const dist = fitDistance(close ? f.radius * detail.scale.x : f.radius);

    camFrom.copy(camera.position);
    tgtFrom.copy(controls.target);
    if (stage === 'arteries' && realReady && realAnchors.cow) {
      target = realAnchors.cow.clone();
    }
    let dir = VIEW_BY_STAGE[stage] ?? VIEW_DIR;
    if (close) {
      /* Side-on to the bulge: the dome reads by its silhouette, which is
         lost when it points at the camera. Taken in the vessel's own frame
         so it survives any change to the group's rotation. */
      detail.updateMatrixWorld(true);
      dir = new THREE.Vector3(0.18, 0.32, 1)
        .applyQuaternion(detail.getWorldQuaternion(new THREE.Quaternion()))
        .normalize();
    }
    camTo.copy(target).addScaledVector(dir, dist);
    tgtTo.copy(target);

    if (!animate || reduced) {
      camera.position.copy(camTo); controls.target.copy(tgtTo);
      controls.update(); camT = 1; return;
    }
    camT = 0; camStart = performance.now();
    /* Longer for the big moves between stages, shorter within one. A camera
       flight that outlasts the viewer's patience is worse than a cut. */
    camDur = 1150;
  }

  function easeInOut(t: number) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  /* ------------------------------------------------------- morph (CPU) */

  const basePos = Float32Array.from(
    geo.attributes.position.array as Float32Array);
  const bulgePos = Float32Array.from(
    geo.attributes.aPosBulged.array as Float32Array);

  const baseNor = Float32Array.from(
    geo.attributes.normal.array as Float32Array);
  const bulgeNor = geo.attributes.aNorBulged.array as Float32Array;

  function refreshNormals(m: number) {
    const a = geo.attributes.position.array as Float32Array;
    const n = geo.attributes.normal.array as Float32Array;
    for (let i = 0; i < a.length; i++) {
      a[i] = basePos[i] + (bulgePos[i] - basePos[i]) * m;
      n[i] = baseNor[i] + (bulgeNor[i] - baseNor[i]) * m;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }
  refreshNormals(1);

  /* ------------------------------------------------------------ copy */

  function describeMode(m: Mode): ModeInfo {
    if (m === 'normal') return {
      title: 'Normal artery',
      changed: 'The wall is the same thickness along its whole course and ' +
               'the channel inside is the same width throughout. Blood ' +
               'passes the division without pooling.',
      caution: null,
    };
    if (m === 'unruptured') return {
      title: 'Unruptured saccular aneurysm',
      changed: 'One patch of that same wall has ballooned outward into a ' +
               'pouch about 5.6 mm across, joined to the artery by a ' +
               'narrower neck. The wall is still intact — nothing has ' +
               'leaked. Most aneurysms like this cause no symptoms and are ' +
               'found by chance on a scan ordered for something else.',
      caution: 'This illustration does not predict whether any aneurysm ' +
               'will rupture, and most never do.',
    };
    return {
      title: 'Rupture, explained',
      changed: 'The anatomy is unchanged. What is added is the shaded ' +
               'region marking the subarachnoid space — the thin ' +
               'fluid-filled gap between the brain and its coverings, where ' +
               'these arteries run. If an aneurysm wall gives way, blood ' +
               'enters that space and spreads around the brain instead of ' +
               'staying inside the vessel. That is a subarachnoid ' +
               'haemorrhage.',
      caution: 'Rupture is a medical emergency. Reported case fatality ' +
               'varies widely between studies (8.3–66.7%, Nieuwkamp ' +
               'et al., Lancet Neurology 2009) and outcome depends on ' +
               'factors this illustration cannot represent.',
    };
  }

  /* ------------------------------------------------------------ loop */

  let raf = 0, last = performance.now(), userMoved = false;
  controls.addEventListener('start', () => { userMoved = true; camT = 1; });

  function approach(mat: THREE.Material & { opacity: number },
                    target: number, dt: number) {
    const d = target - mat.opacity;
    if (Math.abs(d) > 0.004) mat.opacity += d * Math.min(1, dt * 3.4);
    else mat.opacity = target;
    mat.visible = mat.opacity > 0.008;
  }

  function tick(now: number) {
    /* Clamped at zero as well as at the top. requestAnimationFrame hands
       back the timestamp of the start of the frame, which can precede the
       performance.now() that seeded `last` when the scene was created — so
       the first delta can be negative. A negative delta drove the flow
       parameter below zero, and CatmullRomCurve3.getPointAt on a negative u
       indexes past the start of its control points and throws from inside
       three.js. */
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;

    if (camT < 1) {
      camT = Math.min(1, (now - camStart) / camDur);
      const e = easeInOut(camT);
      camera.position.lerpVectors(camFrom, camTo, e);
      controls.target.lerpVectors(tgtFrom, tgtTo, e);
    }

    /* ------------------------------------------------- driven timeline
     * Everything below the state machine is skipped while a drive is set:
     * position in the sequence is read straight off the drive, so the
     * sequence is reversible by construction rather than by careful
     * bookkeeping. */
    const dv = state.drive;
    if (dv) {
      if (Math.abs(state.morph - dv.morph) > 0.0015) {
        state.morph = dv.morph;
        refreshNormals(state.morph);
      }
      /* The camera flies between a view of the whole artery and a view of
         the dome alone. Both ends are measured from the geometry, so the
         framing stays correct when the sac changes size under it. */
      /* Both ends of the move are taken inside the detail group. Mixing a
         world-space target for the wide shot with a group-local one for the
         close shot puts the camera somewhere between two different
         coordinate systems, which looks like a bug in the anatomy. */
      const apex = detail.localToWorld(landmarks(state.morph).apex.clone());
      const mid = detail.localToWorld(new THREE.Vector3(0, 0, 0));
      const tgt = mid.lerp(apex, dv.zoom);
      /* Both ends measured against the artery itself: wide enough to hold
         it end to end, close enough that the dome has a wall around it. */
      const DRIVE_WIDE = 11.5;
      const DRIVE_CLOSE = 6;
      /* Far enough that the head reads as a head, near enough that the
         shaded region at the dome is still discernible - past about 60 it
         becomes a speck, and the closing line refers to it. */
      const DRIVE_HEAD = 50;
      const near = DRIVE_WIDE + (DRIVE_CLOSE - DRIVE_WIDE) * dv.zoom;
      const dist = fitDistance(near + (DRIVE_HEAD - near) * dv.context);
      /* Pulling out also means re-centring: at head scale the frame belongs
         to the brain, not to one artery on its edge. */
      tgt.lerp(new THREE.Vector3(0, -6, 0), dv.context * 0.85);
      if (!userMoved) {
        controls.target.copy(tgt);
        camera.position.copy(tgt).addScaledVector(VIEW_DIR, dist);
      }
      /* approach() is what normally keeps material.visible in step with
         opacity, and it is skipped while driving - so the flag has to be
         set here too, or the subarachnoid region stays switched off at
         whatever opacity the timeline gives it. */
      /* The brain and the arterial tree come back only for the last shot,
         and only as a ghost: they are context, not the subject. */
      brainMat.opacity = dv.context * 0.26;
      brainMat.visible = brainMat.opacity > 0.008;
      const cerebMat = cereb.material as THREE.MeshStandardMaterial;
      cerebMat.opacity = brainMat.opacity;
      cerebMat.visible = brainMat.visible;
      treeMat.opacity = dv.context * 0.5;
      treeMat.visible = treeMat.opacity > 0.008;

      const subMat = sub.material as THREE.MeshStandardMaterial;
      subMat.opacity = dv.bleed * 0.34;
      subMat.visible = subMat.opacity > 0.008;
      const pm = pulseRing.material as THREE.MeshBasicMaterial;
      pulseRing.visible = dv.pulse > 0.001 && dv.pulse < 0.999;
      if (pulseRing.visible) {
        const k = 0.55 + dv.pulse * 2.1;
        pulseRing.scale.set(k, k, k);
        pm.opacity = 0.85 * (1 - dv.pulse) * Math.min(1, dv.pulse * 6);
        pulseRing.quaternion.copy(camera.quaternion);
      }
      camT = 1;
    }

    /* The easing below is the state machine's, and it must not run while a
       drive is set - its settle branch would snap the wall back to the
       state machine's target on the very next frame, silently undoing the
       timeline's morph. */
    if (!dv) {
      const d = state.morphTarget - state.morph;
      if (Math.abs(d) > 0.0008) {
        state.morph += d * Math.min(1, dt * 5.5);
        refreshNormals(state.morph);
      } else if (state.morph !== state.morphTarget) {
        state.morph = state.morphTarget;
        refreshNormals(state.morph);
      }
    }

    const baseWant = STAGE_OPACITY[state.stage];
    const want = realReady && (state.stage === 'brain' ||
      state.stage === 'arteries')
      ? { ...baseWant, brain: 0, tree: 0 } : baseWant;
    if (!dv) {
      approach(brainMat, state.showBrain ? want.brain : 0, dt);
      approach(cereb.material as THREE.MeshStandardMaterial,
               state.showBrain ? want.brain : 0, dt);
      approach(treeMat, state.showArteries ? want.tree : 0, dt);
    }
    if (realReady) {
      const wide = state.stage === 'brain' || state.stage === 'arteries';
      const tT = dv ? 0 : !wide ? 0 : state.stage === 'brain' ? 1 : 0;
      const aT = dv ? 0 : !wide ? 0 : 1;
      approach(realTissueMat, tT, dt);
      approach(realArteryMat, aT, dt);
      /* Opaque tissue writes depth; translucent tissue must not, or it
         punches holes in the arteries behind it. Switched only at the
         threshold so the shader is not recompiled every frame. */
      const solid = realTissueMat.opacity > 0.985;
      if (realTissueMat.transparent === solid) {
        realTissueMat.transparent = !solid;
        realTissueMat.depthWrite = solid;
        realTissueMat.needsUpdate = true;
      }
      real.visible = realTissueMat.visible || realArteryMat.visible;
    }
    const detailTarget = state.transparent ? want.detail * 0.34 : want.detail;
    approach(wallMat, detailTarget, dt);

    if (!dv) {
      approach(sub.material as THREE.MeshStandardMaterial,
               state.mode === 'rupture' && want.detail > 0.5 ? 0.3 : 0, dt);
    }

    /* Markers only exist while the detailed vessel does. */
    const live = want.detail > 0.5 && state.stage === 'detection';
    const det = state.detection;
    approach(aiMark.mat,
      live && (det === 'true' || det === 'false') ? 0.95 : 0, dt);
    approach(gtMark.material as THREE.MeshBasicMaterial,
      live && (det === 'missed' || det === 'true') ? 0.9 : 0, dt);
    aiMark.group.visible = aiMark.mat.opacity > 0.01;
    gtMark.visible = (gtMark.material as THREE.MeshBasicMaterial).opacity > 0.01;
    /* The ground-truth ring faces the camera so it reads as a ring rather
       than as an edge-on line. */
    /* Both marks face the camera: a bracket seen edge-on is a line, and a
       ring seen edge-on is also a line. */
    if (gtMark.visible) gtMark.quaternion.copy(camera.quaternion);
    if (aiMark.group.visible) aiMark.group.quaternion.copy(camera.quaternion);

    flow.visible = state.flow && !state.section && wallMat.opacity > 0.3;
    if (flow.visible) {
      const attr = flowGeo.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < FLOW_N; i++) {
        /* JS `%` keeps the sign of its left operand, so a wrap has to be
           corrected explicitly rather than trusted to land in [0, 1). */
        let u = (flowSeed[i] + dt * 0.085) % 1;
        if (u < 0) u += 1;
        flowSeed[i] = u;
        const pt = flowCurve.getPointAt(u);
        const r = 0.52 * Math.sin(i * 2.399);
        arr[i * 3] = pt.x; arr[i * 3 + 1] = pt.y + r * 0.6;
        arr[i * 3 + 2] = pt.z + r;
      }
      attr.needsUpdate = true;
    }

    if (state.spin && !userMoved && camT >= 1) {
      /* A slow sway, not a full turn: from behind or end-on the sac hides
         and the picture stops explaining anything. */
      sway += dt * 0.24;
      const a = dt * 0.24 * 0.6 * Math.cos(sway), c = Math.cos(a), s = Math.sin(a);
      const o = camera.position.clone().sub(controls.target);
      camera.position.set(
        controls.target.x + o.x * c - o.z * s,
        camera.position.y,
        controls.target.z + o.x * s + o.z * c);
    }

    controls.update();
    renderer.render(scene, camera);
    placeLabels();
    raf = requestAnimationFrame(tick);
  }

  /* --------------------------------------------------------- callouts */

  type Callout = { id: string; text: string; p: THREE.Vector3;
                   side?: 'l' | 'r' };
  const dl = (v: THREE.Vector3) => detail.localToWorld(v.clone());

  function callouts(): Callout[] {
    if (!state.labels || state.drive || camT < 0.9) return [];
    const st = state.stage;
    if (st === 'brain') {
      return realReady ? [
        realAnchors.cortex && { id: 'cx', text: 'Cerebrum',
          p: realAnchors.cortex },
        realAnchors.cerebellum && { id: 'cb', text: 'Cerebellum',
          p: realAnchors.cerebellum, side: 'l' },
        realAnchors.brainstem && { id: 'bs', text: 'Brainstem',
          p: realAnchors.brainstem, side: 'l' },
      ].filter(Boolean) as Callout[] : [
        { id: 'cx', text: 'Cerebrum', p: new THREE.Vector3(30, 44, 10) },
        { id: 'cb', text: 'Cerebellum', p: new THREE.Vector3(0, -30, -44),
          side: 'l' },
      ];
    }
    if (st === 'arteries') {
      const a = realReady ? realAnchors : {
        cow: new THREE.Vector3(0, -11, -4),
        ica: new THREE.Vector3(16, -18, -1),
        basilar: new THREE.Vector3(0, -20, -20),
        mca: new THREE.Vector3(30, -9, 2),
      } as Record<string, THREE.Vector3>;
      return ([
        a.cow && { id: 'cow', text: 'Circle of Willis', p: a.cow },
        a.ica && { id: 'ica', text: 'Internal carotid artery', p: a.ica,
          side: 'l' },
        a.basilar && { id: 'ba', text: 'Basilar artery', p: a.basilar,
          side: 'l' },
        a.mca && { id: 'mca', text: 'Middle cerebral artery', p: a.mca },
      ].filter(Boolean)) as Callout[];
    }
    if (st === 'aneurysm' || st === 'vessel') {
      const L = landmarks(state.morph);
      if (state.mode === 'normal' || state.morph < 0.35) {
        return [
          { id: 'wall', text: 'Artery wall', p: dl(L.parent.clone()
              .add(new THREE.Vector3(0, L.parentDiameter * 0.5, 0))) },
          { id: 'flow', text: 'Blood flow', p: dl(L.distal), side: 'l' },
          { id: 'fork', text: 'Branch point', p: dl(L.bifurcation) },
        ];
      }
      if (state.mode === 'rupture') {
        return [
          { id: 'rs', text: 'Rupture site (illustrative)', p: dl(L.apex) },
          { id: 'sah', text: 'Blood in the space around the brain',
            p: dl(sub.position.clone().add(new THREE.Vector3(-5.6, 3.6, 0))),
            side: 'l' },
        ];
      }
      return [
        { id: 'dome', text: 'Dome (the sac)', p: dl(L.apex) },
        { id: 'neck', text: 'Neck', p: dl(L.neck), side: 'l' },
        { id: 'par', text: 'Parent artery', p: dl(L.parent), side: 'l' },
      ];
    }
    return [];
  }

  function placeLabels() {
    const w = host.clientWidth, h = host.clientHeight;
    const list = callouts();
    const seen = new Set<string>();
    const v = new THREE.Vector3();
    /* Rectangles already placed this frame. A label that would land on
       one is pushed down until it clears it. Only happens on small
       canvases, where two anchors can project a few pixels apart. */
    const boxes: { x0: number; x1: number; y: number }[] = [];
    for (const c of list) {
      v.copy(c.p).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue;
      let el = labelEls.get(c.id);
      if (!el) {
        el = document.createElement('span');
        el.className = 'anat-label';
        el.innerHTML = '<i></i><b></b>';
        labelLayer.appendChild(el);
        labelEls.set(c.id, el);
      }
      el.querySelector('b')!.textContent = c.text;
      /* Flip to whichever side has room, so a label never runs off the
         canvas edge. */
      const px = (v.x + 1) / 2 * w;
      const room = el.offsetWidth || 160;
      let side = c.side ?? 'r';
      if (side === 'r' && px + room > w - 8) side = 'l';
      if (side === 'l' && px - room < 8) side = 'r';
      c.side = side;
      el.classList.toggle('l', side === 'l');
      const x0 = side === 'l' ? px - room : px, x1 = x0 + room;
      let py = (1 - v.y) / 2 * h;
      for (let k = 0; k < 6; k++) {
        const hit = boxes.find(b => x0 < b.x1 && x1 > b.x0
          && Math.abs(b.y - py) < 24);
        if (!hit) break;
        py = hit.y + 26;
      }
      boxes.push({ x0, x1, y: py });
      el.style.transform =
        `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)` +
        (side === 'l' ? ' translateX(-100%)' : '');
      el.classList.add('on');
      seen.add(c.id);
    }
    labelEls.forEach((el, id) => { if (!seen.has(id)) el.classList.remove('on'); });
  }

  /* ---------------------------------------------------------- resize */

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;             // detached: nothing to frame
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!userMoved) frame(state.stage, false);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  frame(state.stage, false);
  raf = requestAnimationFrame(tick);
  opts.onMode?.(describeMode(state.mode));

  /* ---------------------------------------------------------- handle */

  return {
    get stage() { return state.stage; },

    setStage(s, animate = true) {
      state.stage = s;
      userMoved = false;
      frame(s, animate);
      opts.onStage?.(STAGES.find(x => x.stage === s)!);
    },

    setDetection(d) {
      state.detection = d;
      /* A false positive is shown on a HEALTHY artery. The morph carries that:
         there is no bulge to point at, and the marker sits on a normal
         junction instead. */
      state.morphTarget = d === 'false' ? 0 : 1;
      const aiAt = d === 'false' ? MARK_AT.bifurcation() : MARK_AT.dome();
      aiMark.group.position.copy(aiAt);
      aiMark.mat.color.set(d === 'false' ? 0xE58F88 : 0xB5D3E3);
      gtMark.position.copy(MARK_AT.dome());
      (gtMark.material as THREE.MeshBasicMaterial).color.set(
        d === 'missed' ? 0xB3A2DC : 0xF1F4F3);
    },

    setMode(m) {
      state.mode = m;
      state.morphTarget = m === 'normal' ? 0 : 1;
      opts.onMode?.(describeMode(m));
    },

    set(k, v) {
      (state as unknown as Record<string, boolean>)[k] = v;
      if (k === 'section') {
        wallMat.clippingPlanes = v ? [clipPlane] : null;
        wallMat.needsUpdate = true;
      }
      if (k === 'spin' && v) userMoved = false;
    },

    setHighlight(h) {
      state.highlight = h;
      uniforms.uHighlight.value = h === 'dome' ? 1 : h === 'neck' ? 2 : 0;
      uniforms.uHiColor.value.set(h === 'neck' ? C.neck : C.highlight);
    },

    drive(d) {
      state.drive = d;
      if (!d) {
        /* Handing control back: the state machine's targets may be stale
           after a scrub, so re-settle from wherever the timeline left the
           scene rather than snapping. */
        state.morphTarget = state.mode === 'normal' ? 0 : 1;
        (pulseRing.material as THREE.MeshBasicMaterial).opacity = 0;
        pulseRing.visible = false;
        frame(state.stage, true);
      } else {
        userMoved = false;
      }
    },

    reset() { userMoved = false; frame(state.stage, true); },

    describeMode,

    destroy() {
      loadDisposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      scene.traverse(o => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach(x => x.dispose());
        else mat?.dispose?.();
      });
      envRT.dispose();
      sweepTex.dispose();
      renderer.dispose();
      host.innerHTML = '';
    },
  };
}
