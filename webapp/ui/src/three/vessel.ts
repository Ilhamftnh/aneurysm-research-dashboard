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

const T0 = 0.47;          // where the aneurysm sits along the parent vessel
const SAC_R = 2.8;        // mm: a 5.6 mm sac
const SAC_LIFT = 2.45;    // mm from the artery wall to the centre of the sac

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

/* Daughter branches. A bifurcation is not decoration here: it is where
   saccular aneurysms arise and where the detector produces most of its false
   alarms, so it is the anatomy the whole project is about. */
const branchA = () => new THREE.CatmullRomCurve3([
  new THREE.Vector3(-0.4, 1.1, 1.5),
  new THREE.Vector3(2.0, -3.4, 4.2),
  new THREE.Vector3(4.6, -8.2, 7.4),
  new THREE.Vector3(5.6, -13.6, 9.6),
], false, 'catmullrom', 0.4);

const branchB = () => new THREE.CatmullRomCurve3([
  new THREE.Vector3(1.6, 1.2, 1.4),
  new THREE.Vector3(5.6, 2.6, -3.2),
  new THREE.Vector3(9.0, 3.2, -7.8),
  new THREE.Vector3(11.4, 1.6, -12.0),
], false, 'catmullrom', 0.4);

/* ----------------------------------------------- one continuous surface
 *
 * The artery, its branches and the sac are one distance field: distance to
 * each tube, and to a sphere on the wall, joined with a smooth minimum. The
 * surface is where that field is zero. So the branches grow out of the
 * parent with no seam at any camera angle, and the sac is round, with a
 * narrower neck where it meets the artery.
 *
 * `m` is how far the sac has formed. At 0 the sphere has shrunk to nothing
 * inside the artery, which leaves a healthy wall. */
type Tube = { p: Float32Array; r: Float32Array; n: number };

function tube(curve: THREE.Curve<THREE.Vector3>, n: number,
              radius: (t: number) => number): Tube {
  const p = new Float32Array(n * 3), r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = curve.getPointAt(i / (n - 1));
    p.set([v.x, v.y, v.z], i * 3);
    r[i] = radius(i / (n - 1));
  }
  return { p, r, n };
}

function tubeDistance(q: Tube, x: number, y: number, z: number) {
  let best = 1e9;
  for (let i = 0; i < q.n - 1; i++) {
    const o = i * 3, p = q.p;
    const ax = p[o], ay = p[o + 1], az = p[o + 2];
    const bx = p[o + 3] - ax, by = p[o + 4] - ay, bz = p[o + 5] - az;
    const h = Math.min(1, Math.max(0,
      ((x - ax) * bx + (y - ay) * by + (z - az) * bz)
      / (bx * bx + by * by + bz * bz)));
    const d = Math.hypot(x - ax - bx * h, y - ay - by * h, z - az - bz * h)
      - (q.r[i] + (q.r[i + 1] - q.r[i]) * h);
    if (d < best) best = d;
  }
  return best;
}

function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sacCentre(m = 1) {
  return centreline().getPointAt(T0)
    .addScaledVector(BULGE_DIR, (radiusAt(T0) + SAC_LIFT) * m);
}

type Field = (x: number, y: number, z: number, m: number) => number;

function vesselField(): Field {
  const parent = tube(centreline(), 48, radiusAt);
  const a = tube(branchA(), 20, () => 0.95);
  const b = tube(branchB(), 20, () => 0.82);
  const c0 = sacCentre(0), c1 = sacCentre(1);
  return (x, y, z, m) => {
    const wall = smin(smin(tubeDistance(parent, x, y, z),
      tubeDistance(a, x, y, z), 1.1), tubeDistance(b, x, y, z), 1.1);
    const sac = Math.hypot(
      x - c0.x - (c1.x - c0.x) * m,
      y - c0.y - (c1.y - c0.y) * m,
      z - c0.z - (c1.z - c0.z) * m) - SAC_R * m;
    return smin(wall, sac, 0.9);
  };
}

/* Moves a point onto the surface and leaves the outward normal in `n`. */
function settle(f: Field, v: THREE.Vector3, m: number, n: THREE.Vector3,
                steps: number) {
  const e = 0.02;
  for (let s = 0; s <= steps; s++) {
    n.set(f(v.x + e, v.y, v.z, m) - f(v.x - e, v.y, v.z, m),
          f(v.x, v.y + e, v.z, m) - f(v.x, v.y - e, v.z, m),
          f(v.x, v.y, v.z + e, m) - f(v.x, v.y, v.z - e, m)).normalize();
    if (s < steps) v.addScaledVector(n, -f(v.x, v.y, v.z, m));
  }
}

/* The surface, meshed once with the sac fully formed (surface nets). Each
   vertex is then followed back as the sac shrinks, so the healthy artery is
   the same mesh in a different position and the two can be blended. */
export function vesselGeometry(): THREE.BufferGeometry {
  const f = vesselField();
  const H = 0.36, BLOCK = 6;
  const lo = [-28.5, -15.6, -14], hi = [27.5, 9.6, 11.8];
  const [nx, ny, nz] = lo.map((l, i) =>
    Math.ceil((hi[i] - l) / H / BLOCK) * BLOCK + 1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const val = new Float32Array(nx * ny * nz).fill(1);

  /* Most of the box is empty, so whole blocks far from the surface are
     skipped on one sample at their centre. */
  const reach = BLOCK * H * 0.87 + 0.6;
  for (let K = 0; K < nz - 1; K += BLOCK)
    for (let J = 0; J < ny - 1; J += BLOCK)
      for (let I = 0; I < nx - 1; I += BLOCK) {
        const half = BLOCK / 2;
        const d = f(lo[0] + (I + half) * H, lo[1] + (J + half) * H,
                    lo[2] + (K + half) * H, 1);
        if (Math.abs(d) > reach) continue;
        for (let k = K; k <= K + BLOCK; k++)
          for (let j = J; j <= J + BLOCK; j++)
            for (let i = I; i <= I + BLOCK; i++)
              if (val[at(i, j, k)] === 1)
                val[at(i, j, k)] =
                  f(lo[0] + i * H, lo[1] + j * H, lo[2] + k * H, 1);
      }

  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const verts: THREE.Vector3[] = [];
  const idx: number[] = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++)
          if (val[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0)
            inside++;
        if (inside === 0 || inside === 8) continue;
        cell[at(i, j, k)] = verts.length;
        verts.push(new THREE.Vector3(lo[0] + (i + 0.5) * H,
          lo[1] + (j + 0.5) * H, lo[2] + (k + 0.5) * H));
      }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v = val[at(i, j, k)] < 0;
        if (v !== val[at(i + 1, j, k)] < 0)
          quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)],
               cell[at(i, j, k)], cell[at(i, j - 1, k)], !v);
        if (v !== val[at(i, j + 1, k)] < 0)
          quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)],
               cell[at(i, j, k)], cell[at(i, j, k - 1)], !v);
        if (v !== val[at(i, j, k + 1)] < 0)
          quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)],
               cell[at(i, j, k)], cell[at(i - 1, j, k)], !v);
      }

  const N = verts.length;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3);
  const bulged = new Float32Array(N * 3), bulgedN = new Float32Array(N * 3);
  const field = new Float32Array(N);
  const n = new THREE.Vector3(), c = sacCentre(1), rel = new THREE.Vector3();
  verts.forEach((v, i) => {
    settle(f, v, 1, n, 3);
    v.toArray(bulged, i * 3); n.toArray(bulgedN, i * 3);
    /* 1 over the sac, falling to 0 across the neck. */
    rel.copy(v).sub(c);
    const up = rel.dot(BULGE_DIR);
    const near = rel.length() < SAC_R + 1.3;
    field[i] = near ? THREE.MathUtils.smoothstep(up, -SAC_LIFT - 0.5, -0.4) : 0;
    if (rel.length() < SAC_R + 2.2)
      for (let s = 11; s >= 0; s--) settle(f, v, s / 12, n, 2);
    v.toArray(pos, i * 3); n.toArray(nor, i * 3);
  });

  const g = new THREE.BufferGeometry();
  const put = (name: string, a: Float32Array, size: number) =>
    g.setAttribute(name, new THREE.BufferAttribute(a, size));
  put('position', pos, 3); put('normal', nor, 3);
  put('aPosBulged', bulged, 3); put('aNorBulged', bulgedN, 3);
  put('aField', field, 1);
  g.setIndex(idx);
  return g;
}

export interface Landmarks {
  apex: THREE.Vector3; neck: THREE.Vector3; parent: THREE.Vector3;
  distal: THREE.Vector3; bifurcation: THREE.Vector3; sac: THREE.Vector3;
  domeHeight: number; parentDiameter: number;
}

/* Landmark positions derived from the same numbers that build the surface,
   so a label can never drift away from the geometry it names. */
export function landmarks(bulge = 1): Landmarks {
  const curve = centreline();
  const P = curve.getPointAt(T0);
  const r = radiusAt(T0);
  const lift = SAC_LIFT + SAC_R;
  const along = curve.getTangentAt(T0);
  return {
    apex: P.clone().addScaledVector(BULGE_DIR, r + lift * bulge),
    sac: sacCentre(bulge),
    neck: P.clone().addScaledVector(BULGE_DIR, r + 0.45)
      .addScaledVector(along, -1.5),
    parent: curve.getPointAt(0.3),
    distal: curve.getPointAt(0.7),
    bifurcation: curve.getPointAt(0.50),
    domeHeight: lift,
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
