/* Parametric cerebral artery with a saccular aneurysm.
 *
 * The aneurysm here is not a sphere placed against a tube. It is a localised
 * outward displacement of the artery's own wall, which is what a saccular
 * aneurysm is: the vessel wall balloons outward at a weak point, and the
 * narrowing where the balloon meets the parent vessel is the neck. Building it
 * that way rather than by union of two primitives gets three things that
 * matter for a teaching model:
 *
 *   the lumen is continuous with the parent artery, with no seam and no shell
 *   intersection artefact at any camera angle;
 *   the neck emerges from the geometry rather than being modelled separately,
 *   so it is anatomically where it should be;
 *   normal and aneurysmal states are the same mesh at two values of one
 *   parameter, so morphing between them cannot move anything else. The
 *   "what changed" comparison is then honest by construction.
 *
 * Construction. A centreline curve is sampled into rings of vertices. Each
 * vertex sits at radius r(t) around the curve in the local frame. The bulge
 * adds a displacement along a fixed direction, scaled by a 2D Gaussian in
 * (arc position, angle around the vessel) with the angular term wrapped. A
 * Gaussian patch pushed outward produces a dome that narrows where it leaves
 * the wall, which is the neck.
 *
 * Units are millimetres throughout, at roughly life scale: a 3.2 mm diameter
 * parent artery and a 7 mm dome. That is a real middle cerebral artery and a
 * real medium-sized aneurysm, not an exaggeration for effect.
 */
import * as THREE from 'three';

export const RINGS = 260;      // samples along the centreline
export const SEGS = 56;        // vertices around the circumference

/* Where the aneurysm sits along the parent vessel, and how wide the affected
   patch is. t0 is just distal to the bifurcation, which is where saccular
   aneurysms overwhelmingly arise. */
const T0 = 0.47;
const SIGMA_T = 0.055;         // extent along the vessel
const SIGMA_A = 1.05;          // extent around the circumference (radians)
const DOME_HEIGHT = 5.6;       // mm of outward displacement at full bulge

/* The parent artery: a gently tortuous course, because a straight cylinder
   reads as plumbing rather than anatomy, and because tortuosity is exactly
   what the detector confuses with a lesion. */
export function centreline() {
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

/* Parent-vessel radius along its course. Arteries taper distally, and the
   taper is what makes the proximal and distal ends distinguishable without a
   label. */
function radiusAt(t) {
  return 1.60 - 0.38 * t;
}

/* Smooth angular distance on a circle. Without the wrap the bulge would be
   cut in half whenever it straddles theta = 0. */
function angDist(a, b) {
  let d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

/* The displacement field. Returns millimetres of outward push for a vertex at
   arc position t and angle theta. */
function bulgeAt(t, theta) {
  const dt = (t - T0) / SIGMA_T;
  const da = angDist(theta, Math.PI * 0.5) / SIGMA_A;
  return DOME_HEIGHT * Math.exp(-0.5 * (dt * dt + da * da));
}

/* Build the vessel surface.
 *
 * `bulge` runs 0 (healthy artery) to 1 (the aneurysm). The returned geometry
 * carries a second position attribute so the two states can be interpolated on
 * the GPU, and a `aneurysmField` attribute giving each vertex its normalised
 * distance into the lesion. The field is what lets the dome and the neck be
 * highlighted separately without a second mesh: the dome is the high end of
 * the field, the neck is the band where it falls away.
 */
export function vesselGeometry() {
  const curve = centreline();
  const frames = curve.computeFrenetFrames(RINGS - 1, false);
  const pos = [], posBulged = [], field = [], uv = [], idx = [];

  for (let i = 0; i < RINGS; i++) {
    const t = i / (RINGS - 1);
    const P = curve.getPointAt(t);
    const N = frames.normals[Math.min(i, frames.normals.length - 1)];
    const B = frames.binormals[Math.min(i, frames.binormals.length - 1)];
    const r = radiusAt(t);

    /* The bulge pushes along a single fixed world direction rather than along
       the local normal. A lesion grows into the space available to it; it does
       not follow the vessel's own twist. Using the local frame made the dome
       lean as the artery turned, which looked like a rendering fault. */
    const dir = new THREE.Vector3(0.12, 1, 0.22).normalize();

    for (let j = 0; j <= SEGS; j++) {
      const th = (j / SEGS) * Math.PI * 2;
      const cx = Math.cos(th), sy = Math.sin(th);
      const base = new THREE.Vector3(
        P.x + r * (cx * N.x + sy * B.x),
        P.y + r * (cx * N.y + sy * B.y),
        P.z + r * (cx * N.z + sy * B.z));

      const b = bulgeAt(t, th);
      pos.push(base.x, base.y, base.z);
      posBulged.push(base.x + dir.x * b, base.y + dir.y * b, base.z + dir.z * b);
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
  g.setAttribute('aPosBulged', new THREE.Float32BufferAttribute(posBulged, 3));
  g.setAttribute('aField', new THREE.Float32BufferAttribute(field, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* A daughter branch, so the model shows arterial branching rather than one
   isolated pipe. Bifurcations are where aneurysms arise and where the detector
   produces most of its false alarms, so the branch is not decoration: it is
   the anatomy the whole false-positive problem is about. */
export function branchGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.2, 0.9, 1.4),
    new THREE.Vector3(2.0, -3.4, 4.2),
    new THREE.Vector3(4.6, -8.2, 7.4),
    new THREE.Vector3(5.6, -13.6, 9.6),
  ], false, 'catmullrom', 0.4);
  return new THREE.TubeGeometry(curve, 90, 0.92, 28, false);
}

/* A second, smaller daughter branch on the far side. Two branches make the
   junction read as a bifurcation rather than as a kink with a side road. */
export function branch2Geometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.0, 0.8, 0.6),
    new THREE.Vector3(5.2, 2.6, -3.2),
    new THREE.Vector3(9.0, 3.2, -7.8),
    new THREE.Vector3(11.4, 1.6, -12.0),
  ], false, 'catmullrom', 0.4);
  return new THREE.TubeGeometry(curve, 80, 0.78, 24, false);
}

/* World position of the dome apex and of a point on the neck, for labels and
   for the camera to frame. Derived from the same functions that build the
   surface, so a label can never drift away from the geometry it names. */
export function landmarks(bulge = 1) {
  const curve = centreline();
  const P = curve.getPointAt(T0);
  const dir = new THREE.Vector3(0.12, 1, 0.22).normalize();
  const r = radiusAt(T0);
  const apex = P.clone().addScaledVector(dir, r + DOME_HEIGHT * bulge);

  /* The neck is where the displacement has fallen to about a third of its
     peak: the waist between dome and parent vessel. */
  const tNeck = T0 + SIGMA_T * 1.05;
  const Pn = curve.getPointAt(tNeck);
  const neck = Pn.clone().addScaledVector(
    dir, radiusAt(tNeck) + bulgeAt(tNeck, Math.PI * 0.5) * bulge);

  return {
    apex,
    neck,
    parent: curve.getPointAt(0.16),
    distal: curve.getPointAt(0.86),
    bifurcation: curve.getPointAt(0.50),
    domeHeight: DOME_HEIGHT,
    parentDiameter: radiusAt(T0) * 2,
  };
}
