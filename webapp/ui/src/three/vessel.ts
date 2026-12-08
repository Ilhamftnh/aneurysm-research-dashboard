/* Parametric anatomy for the teaching scene.
 *
 * Everything here is generated at runtime. No mesh is downloaded, which
 * keeps the console runnable with no network and means there is no asset
 * licence to carry — but it also means these shapes are *illustrations*.
 * They are labelled as such everywhere they appear. The only patient-derived
 * geometry in this application is in the Scan Studio, which renders real
 * voxels from real volumes.
 *
 * Units are millimetres at roughly life scale: a 3.2 mm parent artery with a
 * 5.6 mm dome, on a brain about 165 mm front to back. Those are real
 * proportions for a middle cerebral artery and a medium aneurysm, not
 * exaggerations for effect.
 */
import * as THREE from 'three';

export const RINGS = 260;
export const SEGS = 56;

const T0 = 0.47;          // where the aneurysm sits along the parent vessel
const SIGMA_T = 0.055;    // its extent along the vessel
const SIGMA_A = 1.05;     // its extent around the circumference (radians)
const DOME_HEIGHT = 5.6;  // mm of outward displacement at full bulge

export const BULGE_DIR = new THREE.Vector3(0.12, 1, 0.22).normalize();

export function centreline(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(-26, -9.0, 1.5),
    new THREE.Vector3(-17, -4.0, -1.0),
    new THREE.Vector3(-8.5, -0.6, 0.4),
    new THREE.Vector3(0, 1.2, 1.6),
    new THREE.Vector3(8.5, 1.0, 0.2),
    new THREE.Vector3(17, -1.8, -1.6),
    new THREE.Vector3(25, -6.2, -1.0),
  ], false, 'catmullrom', 0.42);
}

const radiusAt = (t: number) => 1.6 - 0.38 * t;

function angDist(a: number, b: number) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

function bulgeAt(t: number, theta: number) {
  const dt = (t - T0) / SIGMA_T;
  const da = angDist(theta, Math.PI * 0.5) / SIGMA_A;
  return DOME_HEIGHT * Math.exp(-0.5 * (dt * dt + da * da));
}

/* The vessel wall.
 *
 * The aneurysm is a localised outward displacement of the artery's own
 * surface, not a sphere placed against a tube. That is what a saccular
 * aneurysm is — the wall balloons outward at a weak point, and the narrowing
 * where the balloon meets the parent vessel is the neck. Building it this way
 * gets three things a boolean union would not: a continuous lumen with no
 * seam at any camera angle, a neck that emerges from the geometry rather than
 * being modelled separately, and a healthy state that is the same mesh at a
 * different parameter value — so morphing between them cannot move anything
 * except the wall.
 */
export function vesselGeometry(): THREE.BufferGeometry {
  const curve = centreline();
  const frames = curve.computeFrenetFrames(RINGS - 1, false);
  const pos: number[] = [], bulged: number[] = [], field: number[] = [];
  const uv: number[] = [], idx: number[] = [];

  for (let i = 0; i < RINGS; i++) {
    const t = i / (RINGS - 1);
    const P = curve.getPointAt(t);
    const N = frames.normals[Math.min(i, frames.normals.length - 1)];
    const B = frames.binormals[Math.min(i, frames.binormals.length - 1)];
    const r = radiusAt(t);

    for (let j = 0; j <= SEGS; j++) {
      const th = (j / SEGS) * Math.PI * 2;
      const cx = Math.cos(th), sy = Math.sin(th);
      const bx = P.x + r * (cx * N.x + sy * B.x);
      const by = P.y + r * (cx * N.y + sy * B.y);
      const bz = P.z + r * (cx * N.z + sy * B.z);
      const b = bulgeAt(t, th);
      pos.push(bx, by, bz);
      bulged.push(bx + BULGE_DIR.x * b, by + BULGE_DIR.y * b,
                  bz + BULGE_DIR.z * b);
      field.push(b / DOME_HEIGHT);
      uv.push(j / SEGS, t);
    }
  }

  for (let i = 0; i < RINGS - 1; i++) {
    for (let j = 0; j < SEGS; j++) {
      const a = i * (SEGS + 1) + j;
      const b = a + SEGS + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPosBulged', new THREE.Float32BufferAttribute(bulged, 3));
  g.setAttribute('aField', new THREE.Float32BufferAttribute(field, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* Daughter branches. A bifurcation is not decoration here: it is where
   saccular aneurysms arise and where the detector produces most of its false
   alarms, so it is the anatomy the whole project is about. */
export function branchGeometry(): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.2, 0.9, 1.4),
    new THREE.Vector3(2.0, -3.4, 4.2),
    new THREE.Vector3(4.6, -8.2, 7.4),
    new THREE.Vector3(5.6, -13.6, 9.6),
  ], false, 'catmullrom', 0.4), 90, 0.92, 28, false);
}

export function branch2Geometry(): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.0, 0.8, 0.6),
    new THREE.Vector3(5.2, 2.6, -3.2),
    new THREE.Vector3(9.0, 3.2, -7.8),
    new THREE.Vector3(11.4, 1.6, -12.0),
  ], false, 'catmullrom', 0.4), 80, 0.78, 24, false);
}

export interface Landmarks {
  apex: THREE.Vector3; neck: THREE.Vector3; parent: THREE.Vector3;
  distal: THREE.Vector3; bifurcation: THREE.Vector3;
  domeHeight: number; parentDiameter: number;
}

/* Landmark positions derived from the same functions that build the surface,
   so a label can never drift away from the geometry it names. */
export function landmarks(bulge = 1): Landmarks {
  const curve = centreline();
  const P = curve.getPointAt(T0);
  const r = radiusAt(T0);
  const apex = P.clone().addScaledVector(BULGE_DIR, r + DOME_HEIGHT * bulge);
  const tNeck = T0 + SIGMA_T * 1.05;
  const Pn = curve.getPointAt(tNeck);
  const neck = Pn.clone().addScaledVector(
    BULGE_DIR, radiusAt(tNeck) + bulgeAt(tNeck, Math.PI * 0.5) * bulge);
  return {
    apex, neck,
    parent: curve.getPointAt(0.16),
    distal: curve.getPointAt(0.86),
    bifurcation: curve.getPointAt(0.50),
    domeHeight: DOME_HEIGHT,
    parentDiameter: r * 2,
  };
}

/* ------------------------------------------------------------- brain */

/* An illustrative cerebrum.
 *
 * A deformed ellipsoid: the longitudinal fissure is a hard groove down the
 * midline, and the gyral folding is three octaves of smooth trigonometric
 * noise. This is not an anatomical atlas and is never presented as one — it
 * exists to give the guided sequence somewhere to start, so that an aneurysm
 * is first seen in the place it actually sits rather than floating in a void.
 *
 * Scale: about 165 mm front to back, which is life-size, so the 5.6 mm dome
 * reads as genuinely small against it. That contrast is the point of showing
 * the brain at all.
 */
export function brainGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 150, 110);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();

    // Cerebral proportions: longer than wide, wider than tall.
    v.set(n.x * 82, n.y * 56, n.z * 66);

    /* Gyral folding. Three octaves, finest last, damped near the poles so
       the folds do not pinch where the sphere's parametrisation converges.
       
       Amplitudes are in millimetres on an 82 mm radius. The first attempt
       used 1.5 mm and the surface read as a smooth ovoid — real gyri are
       several millimetres deep, and under the soft lighting this scene uses
       anything shallower simply disappears. 4.4 mm is close to life and is
       what makes the shape legible as a brain rather than as a potato. */
    const damp = 1 - Math.pow(Math.abs(n.y), 6);
    const fold =
      4.4 * Math.sin(n.x * 6.1 + n.z * 4.4) * Math.cos(n.y * 5.3) +
      2.6 * Math.sin(n.z * 9.8 - n.y * 8.1) * Math.cos(n.x * 8.7) +
      1.3 * Math.sin(n.x * 16.3 + n.y * 14.8 + n.z * 13.1);
    v.addScaledVector(n, fold * damp);

    /* The longitudinal fissure: a deep groove on the midline separating the
       hemispheres, and the single feature that most makes the shape read as
       a brain. Deepest at the vertex, shallowing toward the base. */
    const fissure = Math.exp(-Math.pow(v.x / 5.0, 2)) *
                    Math.max(0, n.y) * 11.0;
    v.addScaledVector(n, -fissure);

    /* The lateral (Sylvian) fissure, which separates the temporal lobe.
       A horizontal groove running back from the front on each side. */
    const lat = Math.exp(-Math.pow((v.y + 8) / 9.0, 2))
              * Math.exp(-Math.pow((v.z - 6) / 46.0, 2))
              * Math.pow(Math.abs(n.x), 1.5) * 5.2;
    v.addScaledVector(n, -lat);

    // Flatten the underside: a brain sits on its base, it is not an ovoid.
    if (v.y < -22) v.y = -22 + (v.y + 22) * 0.52;

    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* The cerebellum, as a separate smaller lobe below and behind. Its absence
   is more noticeable than its approximation. */
export function cerebellumGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 70, 48);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    v.set(n.x * 40, n.y * 20, n.z * 26);
    // Horizontal foliation, which is what distinguishes cerebellum at a
    // glance from cerebral gyri.
    v.addScaledVector(n, 0.85 * Math.sin(n.y * 26));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------- the arterial tree */

/* A schematic circle of Willis with its major branches, in brain-space
 * coordinates. Vessel calibres are approximately correct relative to one
 * another (internal carotid about 4 mm, anterior communicating about 1.5 mm).
 * The courses are simplified: this is a teaching schematic of the
 * configuration, not a segmentation, and the Scan Studio is where real
 * vascular anatomy is shown.
 *
 * The aneurysm in the detailed view sits at the left middle cerebral
 * bifurcation, which is among the commonest sites.
 */
export interface Artery {
  name: string; radius: number; points: THREE.Vector3[]; major?: boolean;
}

export const ARTERIES: Artery[] = [
  { name: 'Basilar artery', radius: 1.7, major: true, points: [
    new THREE.Vector3(0, -30, -30), new THREE.Vector3(0, -22, -22),
    new THREE.Vector3(0, -15, -15), new THREE.Vector3(0, -11, -9)] },
  { name: 'Right internal carotid', radius: 2.0, major: true, points: [
    new THREE.Vector3(-17, -34, 6), new THREE.Vector3(-18, -24, 2),
    new THREE.Vector3(-16, -16, -1), new THREE.Vector3(-13, -11, 0)] },
  { name: 'Left internal carotid', radius: 2.0, major: true, points: [
    new THREE.Vector3(17, -34, 6), new THREE.Vector3(18, -24, 2),
    new THREE.Vector3(16, -16, -1), new THREE.Vector3(13, -11, 0)] },
  { name: 'Right posterior cerebral', radius: 1.3, points: [
    new THREE.Vector3(0, -11, -9), new THREE.Vector3(-8, -11, -14),
    new THREE.Vector3(-17, -10, -26), new THREE.Vector3(-22, -5, -40)] },
  { name: 'Left posterior cerebral', radius: 1.3, points: [
    new THREE.Vector3(0, -11, -9), new THREE.Vector3(8, -11, -14),
    new THREE.Vector3(17, -10, -26), new THREE.Vector3(22, -5, -40)] },
  { name: 'Right posterior communicating', radius: 0.8, points: [
    new THREE.Vector3(-13, -11, 0), new THREE.Vector3(-11, -11, -5),
    new THREE.Vector3(-8, -11, -9)] },
  { name: 'Left posterior communicating', radius: 0.8, points: [
    new THREE.Vector3(13, -11, 0), new THREE.Vector3(11, -11, -5),
    new THREE.Vector3(8, -11, -9)] },
  { name: 'Right middle cerebral', radius: 1.6, major: true, points: [
    new THREE.Vector3(-13, -11, 0), new THREE.Vector3(-22, -9, 2),
    new THREE.Vector3(-33, -5, 4), new THREE.Vector3(-44, 2, 2),
    new THREE.Vector3(-52, 10, -4)] },
  { name: 'Left middle cerebral', radius: 1.6, major: true, points: [
    new THREE.Vector3(13, -11, 0), new THREE.Vector3(22, -9, 2),
    new THREE.Vector3(33, -5, 4), new THREE.Vector3(44, 2, 2),
    new THREE.Vector3(52, 10, -4)] },
  { name: 'Right anterior cerebral', radius: 1.2, points: [
    new THREE.Vector3(-13, -11, 0), new THREE.Vector3(-8, -8, 10),
    new THREE.Vector3(-4, -2, 22), new THREE.Vector3(-3, 10, 34),
    new THREE.Vector3(-3, 22, 36)] },
  { name: 'Left anterior cerebral', radius: 1.2, points: [
    new THREE.Vector3(13, -11, 0), new THREE.Vector3(8, -8, 10),
    new THREE.Vector3(4, -2, 22), new THREE.Vector3(3, 10, 34),
    new THREE.Vector3(3, 22, 36)] },
  { name: 'Anterior communicating', radius: 0.7, points: [
    new THREE.Vector3(-4, -2, 22), new THREE.Vector3(0, -1.5, 23),
    new THREE.Vector3(4, -2, 22)] },
  { name: 'Right MCA branch', radius: 0.9, points: [
    new THREE.Vector3(-44, 2, 2), new THREE.Vector3(-48, 12, 8),
    new THREE.Vector3(-50, 22, 12)] },
  { name: 'Left MCA branch', radius: 0.9, points: [
    new THREE.Vector3(44, 2, 2), new THREE.Vector3(48, 12, 8),
    new THREE.Vector3(50, 22, 12)] },
];

/* Where the illustrative aneurysm sits on the tree: the left middle cerebral
   bifurcation, one of the commonest sites. */
export const ANEURYSM_SITE = new THREE.Vector3(44, 2, 2);

export function arteryMesh(a: Artery): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(a.points, false, 'catmullrom', 0.4);
  return new THREE.TubeGeometry(
    curve, Math.max(24, a.points.length * 16), a.radius, 14, false);
}
