/* The 3D viewport of the Scan Studio: one real volume, its real candidates.
 *
 * Nothing in this scene is an illustration. The arterial tree is the set of
 * voxels at or above the 99th percentile of the non-zero intensity
 * distribution in the selected subject's own TOF-MRA volume, sent by
 * `/api/scan/{id}/geometry`. Every marker sits at the voxel coordinate the
 * evaluation recorded for that candidate. There is no registered atlas, no
 * idealised brain and no marker whose position was chosen to look right.
 *
 * The coordinate convention is the one established in `webapp/geometry.py`
 * and verified there against image intensity: the candidate table's columns
 * named (z, y, x) index the volume array as array[x, y, z]. The cloud and the
 * markers are placed through the same mapping, and the 2D viewer below the
 * viewport uses the same mapping again via `imaging.candidate_overlays`. That
 * single shared convention is what makes a click traceable: the 3D marker,
 * the slice crosshair and the candidate record are three views of one point,
 * not three approximations of it.
 *
 * Scene space is voxel space, recentred on the volume's own midpoint and
 * scaled by a single factor so a 165x210x112 volume and a 210x210x78 volume
 * both frame sensibly. The scale is uniform, so no axis is stretched and
 * nothing in the picture misrepresents a distance. Voxels are 1 mm isotropic
 * throughout both cohorts, so one scene unit is one millimetre before that
 * scale factor.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const C = {
  canvas: 0x192225,
  vessel: 0xD8C9BC,
  tpRetained: 0x1E6B3C,     // real lesion, kept by the filter
  tpRejected: 0xA32A1E,     // real lesion, discarded — the thing to notice
  fpRetained: 0xBD8B55,     // false alarm still on screen
  fpRejected: 0x4C565B,     // false alarm removed
  selected: 0x0E5E73,
};

export function createStudioScene(host, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(C.canvas, 1);
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('role', 'application');
  renderer.domElement.setAttribute('tabindex', '0');
  renderer.domElement.setAttribute('aria-label',
    'Three-dimensional view of the selected scan. The arterial tree is ' +
    'rendered from the scan’s own voxels and each marker is a recorded ' +
    'candidate detection. Use the candidate table beside this view for a ' +
    'keyboard-accessible equivalent.');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  scene.add(new THREE.HemisphereLight(0xdde4e7, 0x1b2427, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(1, 1.4, 1.1); scene.add(key);
  const fill = new THREE.DirectionalLight(0xc8d6dc, 0.4);
  fill.position.set(-1, -0.6, -0.9); scene.add(fill);

  const root = new THREE.Group();
  scene.add(root);

  const state = {
    shape: null, scale: 1, centre: new THREE.Vector3(),
    candidates: [], clf: 'rf', setting: 'aggressive',
    filtered: false,          // false = show the detector's raw output
    showGroundTruth: true,
    showRejected: true,
    selected: null,
    spin: false,
  };

  let cloud = null, markerGroup = null, planes = null, raf = 0;
  const markers = new Map();   // candidate_id -> { mesh, rec, halo }

  /* ------------------------------------------------------------- loading */

  function load(geom) {
    clear();
    const sh = geom.shape;                       // [x, y, z] array extents
    state.shape = sh;
    state.centre.set(sh[0] / 2, sh[1] / 2, sh[2] / 2);
    /* One scale for every volume, derived from its longest axis, so the
       framing is consistent between scans of different field of view without
       ever scaling axes differently from one another. */
    state.scale = 90 / Math.max(sh[0], sh[1], sh[2]);

    cloud = buildCloud(geom.vessel);
    root.add(cloud);

    markerGroup = new THREE.Group();
    root.add(markerGroup);
    state.candidates = geom.candidates || [];
    state.candidates.forEach(addMarker);

    planes = buildPlanes(sh);
    root.add(planes.group);
    planes.group.visible = false;

    frameAll();
    applyDecisions(true);
    return { points: geom.vessel.n_points_sent,
             voxels: geom.vessel.n_voxels_total,
             threshold: geom.vessel.threshold };
  }

  function buildCloud(v) {
    const n = v.intensity.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const base = new THREE.Color(C.vessel);
    for (let i = 0; i < n; i++) {
      /* v.points is a flat [axis0, axis1, axis2] triple per point, i.e.
         already in array-index space, which is the space the markers use. */
      const p = toScene(v.points[i * 3], v.points[i * 3 + 1],
                        v.points[i * 3 + 2]);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      /* Shaded by signal rather than flat-filled. A uniform cloud reads as
         noise; brightness variation is what makes it read as vessels, and the
         brightness is the actual voxel intensity rather than a gradient. */
      /* Floor the shading well above black. The intensity range within the
         thresholded tree is narrow, so mapping it to the full 0-1 brightness
         ramp dimmed most of the cloud into the background and the tree read
         as speckle rather than as vessels. */
      const t = 0.62 + 0.38 * v.intensity[i];
      col[i * 3] = base.r * t; col[i * 3 + 1] = base.g * t;
      col[i * 3 + 2] = base.b * t;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    /* Point size is tuned so neighbouring voxels just touch at the default
       camera distance. Smaller and the tree disperses into speckle that reads
       as noise rather than as vessels; larger and the distal branches merge
       into a solid mass and the candidates lose their anatomical context. */
    return new THREE.Points(g, new THREE.PointsMaterial({
      size: Math.max(1.9, state.scale * 4.0), vertexColors: true,
      sizeAttenuation: true, transparent: true, opacity: 0.95,
      depthWrite: true }));
  }

  function toScene(ax0, ax1, ax2) {
    return new THREE.Vector3(
      (ax0 - state.centre.x) * state.scale,
      (ax1 - state.centre.y) * state.scale,
      (ax2 - state.centre.z) * state.scale);
  }

  function addMarker(rec) {
    /* Marker radius from the candidate's own voxel count, as a cube root, so
       the drawn size is proportional to a linear dimension of the region
       rather than to its volume. A radius proportional to volume makes a
       1,156-voxel false alarm forty times wider than a 99-voxel lesion and
       buries the small true positives, which are the ones that matter. */
      const r = Math.max(1.05, Math.cbrt(Math.max(rec.n_voxels, 1)) * 0.30)
              * state.scale * 1.9;
    const geo = new THREE.SphereGeometry(r, 18, 14);
    const mat = new THREE.MeshStandardMaterial({
      color: C.fpRetained, roughness: 0.4, metalness: 0.05,
      transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(toScene(rec.pos[0], rec.pos[1], rec.pos[2]));
    mesh.userData.candidate_id = rec.candidate_id;
    markerGroup.add(mesh);

    /* A ring around the true positives, drawn whether or not the filter keeps
       them. Colour alone cannot carry this: a reader with a red-green
       deficiency has to be able to tell a real lesion from a false alarm, and
       the shape difference does that without depending on hue. */
    let halo = null;
    if (rec.label === 'TP') {
      halo = new THREE.Mesh(
        new THREE.TorusGeometry(r * 2.1, r * 0.17, 8, 40),
        new THREE.MeshBasicMaterial({ color: 0xF2EFE9, transparent: true,
          opacity: 0.85, side: THREE.DoubleSide }));
      halo.position.copy(mesh.position);
      markerGroup.add(halo);
    }
    markers.set(rec.candidate_id, { mesh, rec, halo });
  }

  function buildPlanes(sh) {
    /* The three reading planes through the selected point. Thin, unlit and
       barely opaque: they are there to say where the 2D viewer below is
       looking, not to be looked at. */
    const group = new THREE.Group();
    /* An outline, plus a barely-there fill. Filled planes at any usable
       opacity read as stray translucent geometry floating in the scene and
       compete with the anatomy they are supposed to annotate; the frame alone
       says "the slice viewer is looking here" and then gets out of the way. */
    const mk = (w, h, colour) => {
      const geo = new THREE.PlaneGeometry(w * state.scale, h * state.scale);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: colour, transparent: true, opacity: 0.035,
        side: THREE.DoubleSide, depthWrite: false }));
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: colour, transparent: true,
          opacity: 0.5, depthWrite: false }));
      m.add(edge);
      group.add(m); return m;
    };
    const axial = mk(sh[0], sh[1], 0x7FB2C4);
    const coronal = mk(sh[0], sh[2], 0x7FB2C4);
    coronal.rotation.x = Math.PI / 2;
    const sagittal = mk(sh[1], sh[2], 0x7FB2C4);
    sagittal.rotation.y = Math.PI / 2;
    return { group, axial, coronal, sagittal };
  }

  /* ----------------------------------------------------------- decisions */

  /* Apply the recorded keep/reject flags for the current classifier and
     operating point. Nothing is computed: `rec.keep[clf][setting]` is the
     flag written during evaluation. When `state.filtered` is false the scene
     shows the detector's raw output, which is every candidate retained,
     because that is what the baseline is. */
  function applyDecisions(immediate = false) {
    markers.forEach(({ mesh, rec, halo }) => {
      const kept = !state.filtered
        || !!(rec.keep[state.clf] && rec.keep[state.clf][state.setting]);
      const isTP = rec.label === 'TP';

      const colour = isTP
        ? (kept ? C.tpRetained : C.tpRejected)
        : (kept ? C.fpRetained : C.fpRejected);
      const target = kept ? (isTP ? 1 : 0.9)
        : (state.showRejected ? (isTP ? 0.95 : 0.12) : 0);

      mesh.userData.targetOpacity = target;
      mesh.userData.kept = kept;
      mesh.material.color.set(colour);
      if (immediate) mesh.material.opacity = target;

      if (halo) {
        halo.visible = state.showGroundTruth;
        halo.material.color.set(kept ? 0xF2EFE9 : C.tpRejected);
        halo.userData.targetOpacity = state.showGroundTruth
          ? (kept ? 0.85 : 1) : 0;
        if (immediate) halo.material.opacity = halo.userData.targetOpacity;
      }
    });
    if (opts.onCounts) opts.onCounts(counts());
  }

  /* Scene-level tallies. Reported per scan and labelled as such by the
     caller: a per-scan sensitivity on a scan with one lesion is 0% or 100%
     and means nothing on its own, which is why the cohort figures live
     elsewhere and are never mixed with these. */
  function counts() {
    let total = 0, kept = 0, tp = 0, tpKept = 0, fp = 0, fpKept = 0;
    markers.forEach(({ rec, mesh }) => {
      total++;
      const k = mesh.userData.kept;
      if (k) kept++;
      if (rec.label === 'TP') { tp++; if (k) tpKept++; }
      else { fp++; if (k) fpKept++; }
    });
    return { total, kept, tp, tpKept, tpRejected: tp - tpKept,
             fp, fpKept, fpRejected: fp - fpKept,
             filtered: state.filtered, clf: state.clf,
             setting: state.setting };
  }

  /* --------------------------------------------------------- interaction */

  const ray = new THREE.Raycaster();
  ray.params.Points.threshold = 0;
  const ndc = new THREE.Vector2();

  function pick(ev) {
    const b = renderer.domElement.getBoundingClientRect();
    ndc.x = ((ev.clientX - b.left) / b.width) * 2 - 1;
    ndc.y = -((ev.clientY - b.top) / b.height) * 2 + 1;
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(
      [...markers.values()].map(m => m.mesh).filter(m => m.material.opacity > .2),
      false);
    return hits.length ? hits[0].object.userData.candidate_id : null;
  }

  renderer.domElement.addEventListener('click', (ev) => {
    const id = pick(ev);
    if (id) select(id, true);
  });

  let moved = false;
  renderer.domElement.addEventListener('pointermove', (ev) => {
    const id = pick(ev);
    renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
    moved = true;
  });

  /* Selecting a candidate is the one action the whole studio is built
     around. It moves the planes, scales the marker, and hands the record up
     so the 2D viewer and the inspector panel can follow it. Those three
     consumers all receive the same record, so they cannot disagree. */
  function select(id, fromScene = false) {
    state.selected = id;
    markers.forEach(({ mesh }, key) => {
      const on = key === id;
      mesh.scale.setScalar(on ? 1.85 : 1);
      mesh.material.emissive = new THREE.Color(on ? C.selected : 0x000000);
      mesh.material.emissiveIntensity = on ? 0.55 : 0;
    });
    const m = markers.get(id);
    if (!m) return;
    if (planes) {
      planes.group.visible = true;
      const p = m.mesh.position;
      planes.axial.position.set(0, 0, p.z);
      planes.coronal.position.set(0, p.y, 0);
      planes.sagittal.position.set(p.x, 0, 0);
    }
    if (opts.onSelect) opts.onSelect(m.rec, { fromScene });
  }

  function focus(id) {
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

  /* The scene is scaled so the volume's longest axis is 90 units, giving a
     bounding sphere of about 78 for a cubic field of view. The distance is
     computed from the viewport rather than fixed, so a narrow panel does not
     crop the volume the way a fixed distance did on the anatomy page. */
  const SCENE_RADIUS = 80;
  const HOME_DIR = new THREE.Vector3(0.55, 0.42, 0.72).normalize();

  function fitDistance(radius) {
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    return 1.08 * radius / Math.sin(Math.min(vFov, hFov) / 2);
  }

  function frameAll() {
    controls.target.set(0, 0, 0);
    camera.position.copy(HOME_DIR)
      .multiplyScalar(fitDistance(SCENE_RADIUS));
    controls.update();
  }

  function set(k, v) {
    state[k] = v;
    if (k === 'filtered' || k === 'clf' || k === 'setting'
        || k === 'showGroundTruth' || k === 'showRejected') {
      applyDecisions(false);
    }
    if (k === 'vesselOpacity' && cloud) cloud.material.opacity = v;
    if (k === 'showVessel' && cloud) cloud.visible = v;
  }

  function clear() {
    markers.clear();
    [cloud, markerGroup, planes && planes.group].forEach(o => {
      if (!o) return;
      root.remove(o);
      o.traverse && o.traverse(ch => {
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      });
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    cloud = markerGroup = planes = null;
  }

  /* Zero width means the host is detached; see the note in anatomy.js. An
     aspect ratio of NaN surfaces as an exception from deep inside three.js
     long after the cause. */
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    /* Markers ease to their target opacity rather than cutting. The fade is
       the one piece of motion that carries information here: it is how a
       reader sees which flags the filter removed, and a cut would simply
       replace one picture with another. */
    markers.forEach(({ mesh, halo }) => {
      [mesh, halo].forEach(o => {
        if (!o || o.userData.targetOpacity === undefined) return;
        const d = o.userData.targetOpacity - o.material.opacity;
        if (Math.abs(d) > 0.002) {
          o.material.opacity += d * Math.min(1, dt * 4.5);
        } else o.material.opacity = o.userData.targetOpacity;
        o.visible = o.material.opacity > 0.01
          && (o !== halo || state.showGroundTruth);
      });
      if (halo) halo.quaternion.copy(camera.quaternion);
    });
    controls.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  raf = requestAnimationFrame(tick);

  return {
    state, load, set, select, focus, frameAll, counts,
    applyDecisions,
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect();
      controls.dispose(); clear(); renderer.dispose(); host.innerHTML = '';
    },
  };
}
