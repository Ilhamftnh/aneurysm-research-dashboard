/* The anatomical reference: a real labelled brain and its arteries.
 *
 * Everything in this scene comes out of one file, `public/anatomy/brain.glb`
 * — 437 separately named meshes from Z-Anatomy / BodyParts3D, including the
 * whole circle of Willis: both internal carotids, the anterior and posterior
 * communicating arteries, the anterior, middle and posterior cerebrals, the
 * basilar and both vertebrals. Nothing here is drawn with tubes or curves.
 * If a vessel is on screen, it is a mesh someone segmented from a body.
 *
 * That also means it is NOT a patient. It is a textbook, in three
 * dimensions, and it is labelled "Anatomical reference" wherever it appears.
 * The only patient-derived geometry in this application is in the Scan
 * Studio, which renders voxels from a subject's own TOF-MRA volume.
 *
 * Attribution and licence (CC BY-SA 4.0) live beside the model in
 * public/anatomy/ATTRIBUTION.md and must travel with it.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type View = 'brain' | 'vessels' | 'together';

export interface AtlasNode {
  name: string;          // the mesh name in the glb
  label: string;         // the anatomical name, without the .l / .r suffix
  category: string;
  side: string;
  region: string;
}

export interface AtlasOptions {
  onSelect?: (n: AtlasNode | null) => void;
  onProgress?: (pct: number) => void;
  onReady?: (counts: { arteries: number; tissue: number }) => void;
  onError?: (reason: string) => void;
  onLabel?: (p: { x: number; y: number; text: string } | null) => void;
}

export interface AtlasHandle {
  setView(v: View): void;
  setBrainOpacity(o: number): void;
  setSpin(on: boolean): void;
  select(name: string | null): void;
  zoom(factor: number): void;
  reset(): void;
  destroy(): void;
}

/* The colours are fixed by the brief and are not themeable: arterial red has
   to stay arterial red for the picture to be readable as anatomy. */
const C = {
  artery: 0xA64137,
  tissue: 0xC5B8AA,
  selected: 0xBD8F72,
};

/* What belongs in the picture. Veins, dura, cranial nerves and white-matter
   tracts are all in the file and all correctly labelled, but this page is
   about where aneurysms form - a second network of vessels in a different
   colour would be read as more arteries, and that is worse than leaving
   them out. */
const TISSUE = new Set([
  'cortex', 'cerebellum', 'brainstem', 'diencephalon',
  'deep_grey', 'white_matter', 'ventricles',
]);
const ARTERIES = 'arteries';

const MODEL = '/static/app/anatomy/brain.glb';
const DRACO = '/static/app/anatomy/draco/';
const MANIFEST = '/static/app/anatomy/manifest.json';

/* GLTFLoader renames nodes on the way in: three's PropertyBinding sanitiser
   replaces dots, brackets and whitespace with underscores, so the mesh the
   file calls "Anterior cerebral artery.l" arrives as
   "Anterior_cerebral_arteryl" - whitespace becomes an underscore and the
   dot is deleted, not replaced. Keying the index on the raw manifest name
   therefore matches almost nothing - which looks exactly like a model that
   loaded and then drew six random blobs. Both sides are folded through the
   same normaliser instead, and the manifest's own spelling is kept on the
   node for display. */
export const normKey = (s: string) =>
  s.trim()
   .replace(/\s/g, '_')        // three turns whitespace into underscores
   .replace(/[.:/[\]]/g, '')   // ...and deletes these outright
   .toLowerCase();

export async function loadAtlasIndex(): Promise<Map<string, AtlasNode>> {
  const r = await fetch(MANIFEST);
  if (!r.ok) throw new Error(`manifest ${r.status}`);
  const j = await r.json() as { nodes: {
    name: string; label: string; category: string;
    side: string; region: string }[] };
  const m = new Map<string, AtlasNode>();
  for (const n of j.nodes) {
    m.set(normKey(n.name), { name: n.name.trim(), label: n.label,
      category: n.category, side: n.side, region: n.region });
  }
  return m;
}

export function createAtlasScene(
  host: HTMLElement, index: Map<string, AtlasNode>, opts: AtlasOptions = {},
): AtlasHandle {
  const reduced = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)').matches ?? false;

  /* alpha: true, and no clear colour. The page's own background shows
     through, so the model sits on the page rather than in a dark box. */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label',
    'Anatomical reference model of the brain and the cerebral arteries. ' +
    'Drag to rotate. The named structure buttons beside the model select ' +
    'the same structures without clicking the model.');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(3.3, 1.3, 5.7);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.2;
  controls.maxDistance = 14;
  controls.target.set(0, 0, 0);
  /* The wheel belongs to the page, not to the model. Trapping a reader's
     scroll inside a canvas halfway down an article is the single most
     complained-about behaviour of 3D embeds; zoom is on the buttons and on
     pinch instead. */
  controls.enableZoom = false;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xB6B1A4, 2.1));
  const key = new THREE.DirectionalLight(0xFFF2DF, 3.4);
  key.position.set(4, 6, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 1.8);
  fill.position.set(-4, 1, -3);
  scene.add(fill);

  const root = new THREE.Group();
  root.rotation.y = Math.PI - 0.4;
  scene.add(root);

  /* A soft patch of shade on the floor rather than a shadow map. The model
     is one object on a plain ground; a real shadow pass costs a depth
     render per frame to produce something less controllable than this. */
  const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(128, 128, 4, 128, 128, 126);
    grad.addColorStop(0, 'rgba(90, 76, 60, 0.38)');
    grad.addColorStop(0.55, 'rgba(90, 76, 60, 0.13)');
    grad.addColorStop(1, 'rgba(90, 76, 60, 0)');
    g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  })();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true,
      depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  /* Materials are shared, so a view change is three assignments rather than
     a walk over four hundred meshes. */
  const arteryMat = new THREE.MeshStandardMaterial({
    color: C.artery, roughness: 0.38, metalness: 0 });
  const tissueMat = new THREE.MeshStandardMaterial({
    color: C.tissue, roughness: 0.72, metalness: 0,
    transparent: true, opacity: 1, depthWrite: true });
  const selArteryMat = new THREE.MeshStandardMaterial({
    color: C.artery, roughness: 0.3, metalness: 0,
    emissive: 0x4A1A14, emissiveIntensity: 0.9 });
  const selTissueMat = new THREE.MeshStandardMaterial({
    color: C.selected, roughness: 0.6, metalness: 0,
    transparent: true, opacity: 1, depthWrite: true });

  /* Descending vessels run a long way down the neck in this model. Clipped
     flat just under the cerebellum, so they stop cleanly instead of
     trailing out of frame and through the controls. */
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  for (const m of [arteryMat, selArteryMat]) m.clippingPlanes = [clip];

  const arteries: THREE.Mesh[] = [];
  const tissue: THREE.Mesh[] = [];
  const byName = new Map<string, THREE.Mesh[]>();

  const state = {
    view: 'together' as View,
    opacity: 0.48,
    spin: false,
    selected: null as string | null,
  };

  /* --------------------------------------------------------- loading */

  const draco = new DRACOLoader();
  draco.setDecoderPath(DRACO);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  let disposed = false;

  /* Why the load failed, in the message.
   *
   * GLTFLoader's error callback carries no status code, so a refused file, a
   * missing file and a corrupt file all arrive as the same silence. The
   * commonest cause by far is the server declining to serve the type at all
   * - `main.py` serves /static through an extension allow-list - and that
   * produces a 415 that nobody sees. So on failure the URL is probed and
   * the status is reported, with the fix for the two statuses that have
   * one. */
  async function explain(): Promise<string> {
    const files: [string, string][] = [
      ['the model', MODEL],
      ['the Draco decoder', DRACO + 'draco_decoder.wasm'],
    ];
    for (const [what, url] of files) {
      let status = 0;
      try {
        /* A one-byte ranged GET, not a HEAD. The static route is registered
           for GET only, so a HEAD returns 405 whatever the real problem is
           - which is exactly the kind of misleading diagnostic this function
           exists to avoid. Asking for the first byte gets the true status
           without pulling 4.6 MB. */
        const r = await fetch(url, { headers: { Range: 'bytes=0-0' } });
        status = r.status;
      } catch {
        return `The browser could not reach ${what} at ${url}. If the `
          + 'server is not running, start it with run_webapp.sh.';
      }
      /* 403 is what this server returns for an extension its media table
         does not list - not 415. Checked against the route rather than
         assumed, because getting it wrong here means the one message that
         would have explained the failure falls through to the generic
         branch. */
      if (status === 403 || status === 415) {
        return `The server refused to serve ${what} (${url}): HTTP `
          + `${status}. Its media table does not list that file type. If `
          + 'the table was edited while the server was running, restart the '
          + 'server — it is read once, at import.';
      }
      if (status === 404) {
        return `${what.charAt(0).toUpperCase()}${what.slice(1)} is missing `
          + `(${url}): HTTP 404. Rebuild the frontend with "npm run build" `
          + 'in webapp/ui, which copies webapp/ui/public/ into the served '
          + 'folder.';
      }
      if (status >= 400) {
        return `The server returned HTTP ${status} for ${what} (${url}).`;
      }
      /* 200 and 206 both mean the file is being served. */
    }
    return 'The model and the decoder are both being served, so the file '
      + 'itself could not be decoded. It may be truncated — check that '
      + 'webapp/ui/public/anatomy/brain.glb is about 4.6 MB.';
  }

  loader.load(MODEL, gltf => {
    if (disposed) return;

    /* Metadata is read from the mesh, or from the nearest parent that has
       any - several labelled structures are a group of child meshes, and
       keying only on the leaf loses them. */
    const lookup = (o: THREE.Object3D): AtlasNode | null => {
      let cur: THREE.Object3D | null = o;
      while (cur) {
        const hit = index.get(normKey(cur.name || ''));
        if (hit) return hit;
        cur = cur.parent;
      }
      return null;
    };

    gltf.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const node = lookup(m);
      if (!node) { m.visible = false; return; }
      if (node.category === ARTERIES) {
        m.material = arteryMat;
        arteries.push(m);
      } else if (TISSUE.has(node.category)) {
        m.material = tissueMat;
        tissue.push(m);
      } else {
        m.visible = false;
        return;
      }
      m.userData.atlas = node;
      const key = normKey(node.name);
      const list = byName.get(key) ?? [];
      list.push(m);
      byName.set(key, list);
    });

    if (!arteries.length && !tissue.length) {
      opts.onError?.('The anatomical model loaded but carried no structure '
        + 'this page knows how to draw.');
      return;
    }

    /* Centre and scale on the brain itself.
     *
     * The vertebral arteries descend most of the way down the neck. Fitting
     * the whole model puts the brain in the top third of the frame with an
     * empty column under it, so the fit is measured on brain tissue and the
     * vessels are allowed to run out of the bottom - where they are then
     * clipped. */
    /* Measured while the model is still unparented and untransformed, so
       the box is in the model's own space. Fitting it after adding it to a
       rotated parent measures a rotated world box and then applies the
       offset in the parent's space, which puts the brain somewhere off
       screen - the symptom being an empty canvas and no error. */
    gltf.scene.updateMatrixWorld(true);
    const fitBox = new THREE.Box3();
    const src = tissue.length ? tissue : arteries;
    for (const m of src) fitBox.expandByObject(m);
    const size = fitBox.getSize(new THREE.Vector3());
    const centre = fitBox.getCenter(new THREE.Vector3());
    const scale = 3.2 / Math.max(size.x, size.y, size.z);
    gltf.scene.scale.setScalar(scale);
    gltf.scene.position.copy(centre).multiplyScalar(-scale);
    root.add(gltf.scene);

    /* The clip and the shade are placed from the scaled brain, so they land
       in the same place whatever the model's own units were. */
    const half = (size.y * scale) / 2;
    clip.constant = half * 0.92;
    ground.position.y = -half * 1.04;
    const spread = Math.max(size.x, size.z) * scale * 1.5;
    ground.scale.set(spread, spread, 1);

    applyView();
    opts.onReady?.({ arteries: arteries.length, tissue: tissue.length });
  },
  ev => {
    if (ev.total) opts.onProgress?.(Math.round(100 * ev.loaded / ev.total));
  },
  () => {
    if (disposed) return;
    explain().then(why => opts.onError?.(why));
  });

  /* ----------------------------------------------------------- views */

  function applyView() {
    const showTissue = state.view !== 'vessels';
    const showArteries = state.view !== 'brain';
    for (const m of tissue) m.visible = showTissue;
    for (const m of arteries) m.visible = showArteries;

    /* Opaque in the brain-only view; translucent when the arteries are
       inside it, where depthWrite has to go off or the tissue in front
       punches holes in the vessels behind it. */
    const translucent = state.view === 'together';
    for (const m of [tissueMat, selTissueMat]) {
      m.opacity = translucent ? state.opacity : 1;
      m.transparent = translucent;
      m.depthWrite = !translucent;
      m.needsUpdate = true;
    }
  }

  function applySelection() {
    for (const m of [...arteries, ...tissue]) {
      const node = m.userData.atlas as AtlasNode;
      const on = state.selected === normKey(node.name);
      const art = node.category === ARTERIES;
      m.material = on ? (art ? selArteryMat : selTissueMat)
                      : (art ? arteryMat : tissueMat);
    }
  }

  /* ------------------------------------------------------- selection */

  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2();
  let downAt = { x: 0, y: 0 };

  function onDown(e: PointerEvent) { downAt = { x: e.clientX, y: e.clientY }; }

  function onUp(e: PointerEvent) {
    /* A drag that ends on a mesh is a rotation, not a click. */
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) return;
    const b = renderer.domElement.getBoundingClientRect();
    ptr.x = ((e.clientX - b.left) / b.width) * 2 - 1;
    ptr.y = -((e.clientY - b.top) / b.height) * 2 + 1;
    ray.setFromCamera(ptr, camera);
    const pool = [...arteries, ...tissue].filter(m => m.visible);
    const hit = ray.intersectObjects(pool, false)[0];
    if (!hit) { select(null); return; }
    select(((hit.object as THREE.Mesh).userData.atlas as AtlasNode).name);
  }

  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  function select(name: string | null) {
    const key = name ? normKey(name) : null;
    state.selected = key;
    if (key) {
      /* Selecting something the current view hides should show it rather
         than appear to do nothing. */
      const node = index.get(key);
      if (node) {
        if (node.category === ARTERIES && state.view === 'brain') {
          state.view = 'together'; applyView();
        } else if (node.category !== ARTERIES && state.view === 'vessels') {
          state.view = 'together'; applyView();
        }
      }
    }
    applySelection();
    opts.onSelect?.(key ? index.get(key) ?? null : null);
  }

  /* ------------------------------------------------------------ loop */

  /* The label follows the structure. A caption pinned to a fixed corner of
     the canvas is correct until the first drag and wrong after it, so the
     selected mesh's own centre is projected every frame and the page draws
     the label there. */
  const lblBox = new THREE.Box3();
  const lblPos = new THREE.Vector3();

  function updateLabel() {
    if (!state.selected || !opts.onLabel) { opts.onLabel?.(null); return; }
    const list = byName.get(state.selected);
    if (!list?.length || !list[0].visible) { opts.onLabel(null); return; }
    lblBox.makeEmpty();
    for (const m of list) lblBox.expandByObject(m);
    lblBox.getCenter(lblPos).project(camera);
    if (lblPos.z > 1) { opts.onLabel(null); return; }
    const node = index.get(state.selected)!;
    opts.onLabel({
      x: (lblPos.x * 0.5 + 0.5) * 100,
      y: (-lblPos.y * 0.5 + 0.5) * 100,
      text: node.label,
    });
  }

  let raf = 0, last = performance.now();
  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (state.spin && !reduced) root.rotation.y += dt * 0.22;
    controls.update();
    renderer.render(scene, camera);
    updateLabel();
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    /* Narrow viewports lose the sides of the head before the top of it, so
       the camera steps back as the frame gets thinner rather than cropping
       the temporal lobes. */
    camera.fov = w / h < 1 ? 35 + (1 - w / h) * 16 : 35;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  return {
    setView(v) { state.view = v; applyView(); },
    setBrainOpacity(o) {
      state.opacity = o;
      if (state.view === 'together') applyView();
    },
    setSpin(on) { state.spin = on; },
    select,
    zoom(factor) {
      const dir = camera.position.clone().sub(controls.target);
      const len = THREE.MathUtils.clamp(
        dir.length() * factor, controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target)
        .addScaledVector(dir.normalize(), len);
      controls.update();
    },
    reset() {
      camera.position.set(3.3, 1.3, 5.7);
      controls.target.set(0, 0, 0);
      root.rotation.y = Math.PI - 0.4;
      controls.update();
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      draco.dispose();
      scene.traverse(o => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
      [arteryMat, tissueMat, selArteryMat, selTissueMat,
       ground.material as THREE.Material].forEach(m => m.dispose());
      shadowTex.dispose();
      renderer.dispose();
      host.innerHTML = '';
    },
  };
}
