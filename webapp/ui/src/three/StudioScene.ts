/* The Scan Studio viewport: one real volume, its real candidates.
 *
 * Nothing in this scene is an illustration. The arterial tree is the set of
 * voxels at or above the 99th percentile of the non-zero intensity
 * distribution in the selected subject's own TOF-MRA volume. Every marker
 * sits at the voxel coordinate the evaluation recorded. There is no
 * registered atlas, no idealised anatomy, and no marker whose position was
 * chosen because it looked right.
 *
 * Coordinate convention, established empirically in webapp/geometry.py and
 * re-verified by the self-test on every run: the candidate table's columns
 * named (z, y, x) index the volume array as array[x, y, z]. The cloud, the
 * markers and the 2D slice crosshairs all go through that same mapping, which
 * is what makes a click traceable — the three are views of one point rather
 * than three approximations of it.
 *
 * Scene space is voxel space, recentred and scaled by one uniform factor, so
 * no axis is stretched and nothing in the picture misrepresents a distance.
 * Voxels are 1 mm isotropic in both datasets.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Candidate, Clf, Geometry, Setting } from '../api';

const C = {
  canvas: 0x192124,
  /* Near-neutral bone rather than arterial red. This is imaging data, not
     an anatomical illustration, and the two must not share a colour — the
     teaching scene's vessels are red precisely so that a reader can tell
     "this is a drawing" from "this is a scan". It also separates the cloud
     from the amber candidate markers sitting on top of it. */
  vessel: 0xC9A39A,
  /* The head shell. Far enough below the vessel tone that the two never
     compete, and neutral so it reads as "the rest of the scan". */
  head: 0x6E6A66,
  /* An annotated aneurysm the detector never proposed. It has no candidate
     record and no score - only a position from the expert mask. */
  gtMissed: 0xA32A1E,
  tpRetained: 0x1E6B3C,
  tpRejected: 0xA32A1E,
  fpRetained: 0xBD8B55,
  fpRejected: 0x4C565B,
  selected: 0x0E5E73,
};

export interface StudioCounts {
  total: number; kept: number;
  tp: number; tpKept: number; tpRejected: number;
  fp: number; fpKept: number; fpRejected: number;
  filtered: boolean; clf: Clf; setting: Setting;
}

export interface StudioOptions {
  onSelect?: (c: Candidate, fromScene: boolean) => void;
  onCounts?: (c: StudioCounts) => void;
}

export interface StudioHandle {
  load(g: Geometry): { points: number; voxels: number; threshold: number };
  select(id: string, fromScene?: boolean): void;
  focus(id: string): void;
  frameAll(): void;
  set(k: 'filtered' | 'showGroundTruth' | 'showRejected' | 'showVessel'
       | 'showHead',
      v: boolean): void;
  setModel(clf: Clf, setting: Setting): void;
  setVesselOpacity(v: number): void;
  destroy(): void;
}

export function createStudioScene(
  host: HTMLElement, opts: StudioOptions = {},
): StudioHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(C.canvas, 1);
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('role', 'application');
  renderer.domElement.setAttribute('tabindex', '0');
  renderer.domElement.setAttribute('aria-label',
    'Three-dimensional view of the selected scan. The arterial tree is ' +
    'rendered from the scan’s own voxels and each marker is a recorded ' +
    'candidate detection. The candidate table beside this view is a ' +
    'keyboard-accessible equivalent.');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  /* The cloud needed no lighting; a surface does. Filmic tone mapping keeps
     the lit side of a vessel from clipping to flat white, which on a shape
     this convoluted is what turns branches into one solid mass. */
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  scene.add(new THREE.HemisphereLight(0xdde4e7, 0x1b2427, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(1, 1.4, 1.1); scene.add(key);
  const fill = new THREE.DirectionalLight(0xc8d6dc, 0.4);
  fill.position.set(-1, -0.6, -0.9); scene.add(fill);

  const root = new THREE.Group();
  scene.add(root);

  const state = {
    shape: [1, 1, 1] as [number, number, number],
    scale: 1,
    centre: new THREE.Vector3(),
    clf: 'rf' as Clf,
    setting: 'aggressive' as Setting,
    filtered: false,
    showGroundTruth: true,
    showRejected: true,
    showHead: true,
    selected: null as string | null,
  };

  let cloud: THREE.Points | null = null;
  let surface: THREE.Mesh | null = null;
  let head: THREE.Points | THREE.Mesh | null = null;
  let markerGroup: THREE.Group | null = null;
  let lesionGroup: THREE.Group | null = null;
  let planes: { group: THREE.Group; axial: THREE.Mesh;
                coronal: THREE.Mesh; sagittal: THREE.Mesh } | null = null;
  const markers = new Map<string, {
    mesh: THREE.Mesh; rec: Candidate; halo: THREE.Mesh | null }>();

  /* The volume is scaled so its longest axis is 90 units, so its half
     extent is 45 and the bounding sphere of a typical (non-cubic) volume is
     a little over that. 54 frames it with margin; the first value, 80, left
     the arterial tree small and marooned in the middle of the viewport. */
  const SCENE_RADIUS = 54;
  const HOME_DIR = new THREE.Vector3(0.55, 0.42, 0.72).normalize();

  function fitDistance(radius: number) {
    const v = THREE.MathUtils.degToRad(camera.fov);
    const h = 2 * Math.atan(Math.tan(v / 2) * camera.aspect);
    return 1.08 * radius / Math.sin(Math.min(v, h) / 2);
  }

  const toScene = (a0: number, a1: number, a2: number) =>
    new THREE.Vector3(
      (a0 - state.centre.x) * state.scale,
      (a1 - state.centre.y) * state.scale,
      (a2 - state.centre.z) * state.scale);

  /* ------------------------------------------------------------ load */

  function clear() {
    markers.clear();
    [cloud, surface, head, markerGroup, lesionGroup,
     planes?.group].forEach(o => {
      if (!o) return;
      root.remove(o);
      o.traverse?.(ch => {
        const m = ch as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach(x => x.dispose());
        else mat?.dispose?.();
      });
    });
    cloud = null; surface = null; head = null; markerGroup = null;
    lesionGroup = null;
    planes = null;
  }

  function load(g: Geometry) {
    clear();
    state.shape = g.shape;
    state.centre.set(g.shape[0] / 2, g.shape[1] / 2, g.shape[2] / 2);
    /* One scale derived from the longest axis, so framing is consistent
       between volumes of different field of view without ever scaling one
       axis differently from another. */
    state.scale = 90 / Math.max(...g.shape);

    /* The surface is the vessel view. The point cloud stays as the fallback
       for a volume too sparse to close a surface on, and for an environment
       without the mesher installed - in both cases the viewer degrades to
       the old picture rather than to an empty frame. */
    if (g.surface && g.surface.n_faces > 0) {
      surface = buildSurface(g.surface);
      root.add(surface);
    } else {
      cloud = buildCloud(g.vessel);
      root.add(cloud);
    }

    if (g.head?.surface && g.head.surface.n_faces > 0) {
      head = buildHeadSurface(g.head.surface);
      root.add(head);
      head.visible = state.showHead;
    } else if (g.head && g.head.points.length) {
      head = buildHead(g.head);
      root.add(head);
      head.visible = state.showHead;
    }

    markerGroup = new THREE.Group();
    root.add(markerGroup);
    lesionGroup = new THREE.Group();
    root.add(lesionGroup);
    g.candidates.forEach(addMarker);
    (g.lesions ?? []).forEach(addLesion);

    planes = buildPlanes(g.shape);
    root.add(planes.group);
    planes.group.visible = false;

    frameAll();
    applyDecisions(true);
    return { points: g.vessel.n_points_sent, voxels: g.vessel.n_voxels_total,
             threshold: g.vessel.threshold };
  }

  function buildCloud(v: Geometry['vessel']) {
    const n = v.intensity.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const base = new THREE.Color(C.vessel);
    for (let i = 0; i < n; i++) {
      const p = toScene(v.points[i * 3], v.points[i * 3 + 1],
                        v.points[i * 3 + 2]);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      /* Shaded by actual voxel intensity, with the floor well above black.
         The intensity range inside the thresholded tree is narrow, so
         mapping it across the full brightness ramp dims most of the cloud
         into the background and it reads as speckle rather than vessels. */
      const t = 0.46 + 0.54 * v.intensity[i];
      col[i * 3] = base.r * t; col[i * 3 + 1] = base.g * t;
      col[i * 3 + 2] = base.b * t;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    /* Small and opaque. Large translucent points overlap into a haze that
       reads as speckle; small opaque ones at this density resolve into
       branches, which is the whole point of showing the tree at all. */
    return new THREE.Points(g, new THREE.PointsMaterial({
      size: Math.max(0.95, state.scale * 2.1), vertexColors: true,
      sizeAttenuation: true, transparent: false, opacity: 1,
      depthWrite: true }));
  }

  function buildSurface(sf: NonNullable<Geometry['surface']>) {
    const n = sf.vertices.length / 3;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = toScene(sf.vertices[i * 3], sf.vertices[i * 3 + 1],
                        sf.vertices[i * 3 + 2]);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(sf.faces), 1));
    g.computeVertexNormals();
    /* Matte, not glossy. A specular highlight on a surface this convoluted
       turns into a field of white sparkles and hides the branching, which is
       the one thing the surface exists to show. */
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: C.vessel, roughness: 0.62, metalness: 0.0,
      side: THREE.DoubleSide, flatShading: false,
      transparent: true, opacity: 1 }));
  }

  function buildHeadSurface(
      hs: NonNullable<NonNullable<Geometry['head']>['surface']>) {
    const n = hs.vertices.length / 3;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = toScene(hs.vertices[i * 3], hs.vertices[i * 3 + 1],
                        hs.vertices[i * 3 + 2]);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(hs.faces), 1));
    g.computeVertexNormals();
    /* Back faces only, and no depth writing. Drawing the near side of a
       translucent head puts a veil over the arteries it is meant to be
       containing; drawing only the far side leaves the tree clear and still
       reads as a head, because the silhouette is what carries the shape. */
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: 0x8E9398, roughness: 0.95, metalness: 0,
      side: THREE.BackSide, transparent: true, opacity: 0.16,
      depthWrite: false }));
  }

  function buildHead(h: NonNullable<Geometry['head']>) {
    const n = h.points.length / 3;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = toScene(h.points[i * 3], h.points[i * 3 + 1],
                        h.points[i * 3 + 2]);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    /* Large, faint, and it does not write depth: the shell is a hint at the
       shape of the head, and anything in front of the arteries that writes
       depth would punch holes in them. */
    return new THREE.Points(g, new THREE.PointsMaterial({
      size: Math.max(2.4, state.scale * 7.0), color: C.head,
      sizeAttenuation: true, transparent: true, opacity: 0.1,
      depthWrite: false }));
  }

  /* An annotated aneurysm, drawn from the expert mask rather than from a
     proposal. Two of these can look identical on screen and mean opposite
     things, so they are drawn differently: one the detector proposed carries
     a quiet ring sitting on top of its candidate marker, and one it never
     proposed is a hollow red cage standing on its own. Without the second,
     a reader counts the markers on a scan with a missed aneurysm and
     concludes the system handled it perfectly. */
  function addLesion(l: NonNullable<Geometry['lesions']>[number]) {
    const r = Math.max(1.3, Math.cbrt(Math.max(l.n_voxels, 1)) * 0.34)
            * state.scale * 1.9;
    const at = toScene(l.pos[0], l.pos[1], l.pos[2]);
    if (l.proposed_by) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r * 2.4, r * 0.13, 8, 44),
        new THREE.MeshBasicMaterial({ color: 0xE8E3DA, transparent: true,
          opacity: 0.5, side: THREE.DoubleSide }));
      ring.position.copy(at);
      ring.userData.annotation = true;
      lesionGroup!.add(ring);
      return;
    }
    const cage = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: C.gtMissed,
      transparent: true, opacity: 0.9 });
    const t = r * 0.16, L = r * 1.5;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(L, t, t), mat);
      h.position.set(sx * (r * 1.7 - L / 2), sy * r * 1.7, 0);
      const v = new THREE.Mesh(new THREE.BoxGeometry(t, L, t), mat);
      v.position.set(sx * r * 1.7, sy * (r * 1.7 - L / 2), 0);
      cage.add(h, v);
    }
    cage.position.copy(at);
    cage.userData.annotation = true;
    cage.userData.billboard = true;
    lesionGroup!.add(cage);
  }

  function addMarker(rec: Candidate) {
    /* Radius from the cube root of the voxel count, so drawn size tracks a
       linear dimension of the region rather than its volume. Scaling by
       volume makes a 1,156-voxel false alarm forty times wider than a
       99-voxel lesion and buries the small true positives, which are exactly
       the ones that matter. */
    const r = Math.max(0.8, Math.cbrt(Math.max(rec.n_voxels, 1)) * 0.26)
            * state.scale * 1.5;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(r, 18, 14),
      new THREE.MeshStandardMaterial({
        color: C.fpRetained, roughness: 0.4, metalness: 0.05,
        transparent: true, opacity: 0.95 }));
    mesh.position.copy(toScene(rec.pos[0], rec.pos[1], rec.pos[2]));
    mesh.userData.candidate_id = rec.candidate_id;
    markerGroup!.add(mesh);

    /* A ring on every true positive, kept or not. Colour alone cannot carry
       this: a reader with a red-green deficiency must still be able to tell
       a real lesion from a false alarm. */
    let halo: THREE.Mesh | null = null;
    if (rec.label === 'TP') {
      halo = new THREE.Mesh(
        new THREE.TorusGeometry(r * 2.1, r * 0.17, 8, 40),
        new THREE.MeshBasicMaterial({ color: 0xF2EFE9, transparent: true,
          opacity: 0.85, side: THREE.DoubleSide }));
      halo.position.copy(mesh.position);
      markerGroup!.add(halo);
    }
    markers.set(rec.candidate_id, { mesh, rec, halo });
  }

  function buildPlanes(sh: [number, number, number]) {
    /* Outlines, plus a barely-there fill. Filled planes at any usable
       opacity read as stray translucent geometry competing with the anatomy
       they annotate; the frame says "the slice viewer is looking here" and
       gets out of the way. */
    const group = new THREE.Group();
    const mk = (w: number, h: number) => {
      const geo = new THREE.PlaneGeometry(w * state.scale, h * state.scale);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0x7FB2C4, transparent: true, opacity: 0.035,
        side: THREE.DoubleSide, depthWrite: false }));
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: 0x7FB2C4, transparent: true,
          opacity: 0.5, depthWrite: false })));
      group.add(m);
      return m;
    };
    const axial = mk(sh[0], sh[1]);
    const coronal = mk(sh[0], sh[2]); coronal.rotation.x = Math.PI / 2;
    const sagittal = mk(sh[1], sh[2]); sagittal.rotation.y = Math.PI / 2;
    return { group, axial, coronal, sagittal };
  }

  /* ------------------------------------------------------- decisions */

  /* The recorded keep/reject flags. Nothing is computed: rec.keep[clf][setting]
     is the flag written during evaluation. With filtering off the scene shows
     the detector's raw output, which is every candidate retained. */
  function applyDecisions(immediate = false) {
    markers.forEach(({ mesh, rec, halo }) => {
      const kept = !state.filtered || !!rec.keep[state.clf]?.[state.setting];
      const isTP = rec.label === 'TP';
      mesh.material = mesh.material as THREE.MeshStandardMaterial;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(isTP ? (kept ? C.tpRetained : C.tpRejected)
                         : (kept ? C.fpRetained : C.fpRejected));
      const target = kept ? (isTP ? 1 : 0.9)
        : (state.showRejected ? (isTP ? 0.95 : 0.12) : 0);
      mesh.userData.targetOpacity = target;
      mesh.userData.kept = kept;
      if (immediate) mat.opacity = target;

      if (halo) {
        const hm = halo.material as THREE.MeshBasicMaterial;
        hm.color.set(kept ? 0xF2EFE9 : C.tpRejected);
        halo.userData.targetOpacity = state.showGroundTruth
          ? (kept ? 0.85 : 1) : 0;
        if (immediate) hm.opacity = halo.userData.targetOpacity;
      }
    });
    opts.onCounts?.(counts());
  }

  function counts(): StudioCounts {
    let total = 0, kept = 0, tp = 0, tpKept = 0, fp = 0, fpKept = 0;
    markers.forEach(({ rec, mesh }) => {
      total++;
      const k = Boolean(mesh.userData.kept);
      if (k) kept++;
      if (rec.label === 'TP') { tp++; if (k) tpKept++; }
      else { fp++; if (k) fpKept++; }
    });
    return { total, kept, tp, tpKept, tpRejected: tp - tpKept,
             fp, fpKept, fpRejected: fp - fpKept,
             filtered: state.filtered, clf: state.clf,
             setting: state.setting };
  }

  /* ----------------------------------------------------- interaction */

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function pick(ev: PointerEvent | MouseEvent): string | null {
    const b = renderer.domElement.getBoundingClientRect();
    ndc.x = ((ev.clientX - b.left) / b.width) * 2 - 1;
    ndc.y = -((ev.clientY - b.top) / b.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    const targets = [...markers.values()]
      .map(m => m.mesh)
      .filter(m => (m.material as THREE.MeshStandardMaterial).opacity > 0.2);
    const hits = ray.intersectObjects(targets, false);
    return hits.length
      ? (hits[0].object.userData.candidate_id as string) : null;
  }

  const onClick = (ev: MouseEvent) => {
    const id = pick(ev);
    if (id) select(id, true);
  };
  const onMove = (ev: PointerEvent) => {
    renderer.domElement.style.cursor = pick(ev) ? 'pointer' : 'grab';
  };
  renderer.domElement.addEventListener('click', onClick);
  renderer.domElement.addEventListener('pointermove', onMove);

  /* `fromScene` means the user clicked a marker in the viewport.
   *
   * The callback fires ONLY in that case. React owns the selected candidate
   * and calls back into select() to keep the scene in sync; notifying on
   * that programmatic call would send the selection straight back to React,
   * which would call select() again — an infinite loop that blows the stack
   * and takes the whole page down with it. The scene tells React about user
   * input; React tells the scene about state. One direction each. */
  function select(id: string, fromScene = false) {
    if (state.selected === id && !fromScene) {
      /* Already showing this one; nothing to do and nothing to announce. */
      return;
    }
    state.selected = id;
    markers.forEach(({ mesh }, k) => {
      const on = k === id;
      mesh.scale.setScalar(on ? 1.85 : 1);
      const m = mesh.material as THREE.MeshStandardMaterial;
      m.emissive = new THREE.Color(on ? C.selected : 0x000000);
      m.emissiveIntensity = on ? 0.55 : 0;
    });
    const m = markers.get(id);
    if (!m) return;
    if (planes) {
      /* The slice frames are no longer drawn. They existed to say "the
         three slice viewers are looking here"; the page now shows one slice
         beside the viewer, and a translucent quad across the anatomy costs
         more than it explains. */
      planes.group.visible = false;
    }
    if (fromScene) opts.onSelect?.(m.rec, true);
  }

  function focus(id: string) {
    const m = markers.get(id);
    if (!m) return;
    controls.target.copy(m.mesh.position);
    const dir = camera.position.clone().sub(m.mesh.position);
    if (dir.lengthSq() < 1e-6) dir.copy(HOME_DIR);
    dir.normalize();
    camera.position.copy(m.mesh.position)
      .addScaledVector(dir, fitDistance(16));
    controls.update();
  }

  function frameAll() {
    /* Frame the arteries, not the volume.
     *
     * SCENE_RADIUS fits the whole field of view of the scan, most of which
     * is skull, neck and air. The thing the reader came to look at occupies
     * the middle third of that, so framing the volume leaves the tree small
     * and marooned. The vessel surface's own bounds are measured instead,
     * with the head shell deliberately ignored: the head is context and is
     * allowed to run off the edges. */
    const target = new THREE.Vector3();
    let radius = SCENE_RADIUS;
    const subject = surface ?? cloud;
    const attr = subject?.geometry.getAttribute('position');
    if (attr) {
      /* A trimmed radius, not the bounding box.
       *
       * Thresholding at the 99th percentile picks up the arterial tree and
       * also a scatter of isolated bright voxels out at the skull. Those
       * outliers are a handful of vertices and they roughly double the
       * bounding sphere, which is why framing the "vessel bounds" still left
       * the tree small. Taking the distance that covers 88% of the vertices
       * instead ignores the scatter and frames the mass of the tree. */
      const n = attr.count;
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < n; i++) {
        cx += attr.getX(i); cy += attr.getY(i); cz += attr.getZ(i);
      }
      target.set(cx / n, cy / n, cz / n);
      const d = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const dx = attr.getX(i) - target.x;
        const dy = attr.getY(i) - target.y;
        const dz = attr.getZ(i) - target.z;
        d[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      d.sort();
      radius = Math.max(8, d[Math.floor(n * 0.88)] * 1.12);
    }
    controls.target.copy(target);
    camera.position.copy(target)
      .addScaledVector(HOME_DIR, fitDistance(radius));
    controls.update();
  }

  /* ------------------------------------------------------------ loop */

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let raf = 0, last = performance.now();
  function tick(now: number) {
    /* Clamped at zero as well as at the top. requestAnimationFrame hands
       back the timestamp of the start of the frame, which can precede the
       performance.now() that seeded `last` when the scene was created — so
       the first delta can be negative. A negative delta drove the flow
       parameter below zero, and CatmullRomCurve3.getPointAt on a negative u
       indexes past the start of its control points and throws from inside
       three.js. */
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    /* Markers ease to their target opacity rather than cutting. The fade is
       the one piece of motion here that carries information: it is how a
       reader sees which flags the filter removed. */
    markers.forEach(({ mesh, halo }) => {
      [mesh, halo].forEach(o => {
        if (!o || o.userData.targetOpacity === undefined) return;
        const mat = o.material as THREE.Material & { opacity: number };
        const d = (o.userData.targetOpacity as number) - mat.opacity;
        if (Math.abs(d) > 0.002) mat.opacity += d * Math.min(1, dt * 4.5);
        else mat.opacity = o.userData.targetOpacity as number;
        o.visible = mat.opacity > 0.01
          && (o !== halo || state.showGroundTruth);
      });
      if (halo) halo.quaternion.copy(camera.quaternion);
    });
    /* The annotation markers follow the ground-truth toggle, and the ones
       drawn as flat brackets face the camera - a bracket seen edge-on is a
       line. */
    if (lesionGroup) {
      lesionGroup.visible = state.showGroundTruth;
      lesionGroup.children.forEach(o => {
        if (o.userData.billboard) o.quaternion.copy(camera.quaternion);
      });
    }
    controls.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  raf = requestAnimationFrame(tick);

  return {
    load, select, focus, frameAll,
    set(k, v) {
      (state as unknown as Record<string, boolean>)[k] = v;
      if (k === 'showVessel') {
        if (cloud) cloud.visible = v;
        if (surface) surface.visible = v;
      }
      else if (k === 'showHead' && head) head.visible = v;
      else applyDecisions(false);
    },
    setModel(clf, setting) {
      state.clf = clf; state.setting = setting; applyDecisions(false);
    },
    setVesselOpacity(v) {
      if (cloud) (cloud.material as THREE.PointsMaterial).opacity = v;
      if (surface) {
        const m = surface.material as THREE.MeshStandardMaterial;
        m.opacity = v; m.transparent = v < 0.999;
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('pointermove', onMove);
      controls.dispose();
      clear();
      renderer.dispose();
      host.innerHTML = '';
    },
  };
}
