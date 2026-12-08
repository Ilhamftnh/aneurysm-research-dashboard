/* The teaching scene: one artery, three states, nothing dramatised.
 *
 * Design constraints, in the order they constrained things.
 *
 * The same mesh in every state. Normal artery, unruptured aneurysm and the
 * rupture explanation are one geometry at different values of a single morph
 * parameter plus an overlay. A visitor comparing two states is then looking at
 * the same anatomy from the same angle, which is the only way the comparison
 * teaches anything. Swapping models between states would let the camera, the
 * scale and the vessel course all change at once and the visitor could not
 * tell which difference was the point.
 *
 * The rupture state is a labelled schematic, not an event. There is no
 * bursting, no spray, no red flood and no sound. What it shows is a
 * translucent region in the space where blood collects when an aneurysm
 * ruptures, which is the subarachnoid space, with the anatomy underneath
 * still visible. The clinical fact worth teaching is where the blood goes and
 * why that is dangerous; a dramatic animation teaches nothing and trades on
 * alarm.
 *
 * No probability, no prediction. The scene never implies that this aneurysm
 * will rupture or assigns it a risk. Most unruptured aneurysms never rupture.
 *
 * Labels are HTML, not sprites. Projected DOM elements stay crisp at every
 * zoom, inherit the application's type, and are readable by a screen reader,
 * which a canvas-drawn label is not.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { vesselGeometry, branchGeometry, branch2Geometry, landmarks, centreline }
  from './vessel.js';

/* Restrained, anatomical. A natural arterial red rather than the saturated
   crimson of a stock illustration, and a single accent for whatever is being
   pointed at. These match the application's tokens. */
const C = {
  vessel: 0xA35D52,
  vesselDeep: 0x7E443C,
  highlight: 0xBD8B55,
  neck: 0x0E5E73,
  blood: 0x8E3B30,
  canvas: 0x192225,
};

export function createAnatomyScene(host, opts = {}) {
  const state = {
    morph: 1,            // 0 healthy, 1 aneurysmal
    mode: 'unruptured',  // normal | unruptured | rupture
    labels: true,
    transparent: false,
    section: false,
    highlight: 'none',   // none | dome | neck
    spin: !prefersReduced(),
  };

  const renderer = new THREE.WebGLRenderer({
    antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(C.canvas, 1);
  renderer.localClippingEnabled = true;
  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label',
    'Interactive three-dimensional model of a cerebral artery with a ' +
    'saccular aneurysm. Drag to rotate, scroll to zoom. The anatomical ' +
    'labels beside the model carry the same information in text.');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 900);
  /* The model's half-extents, not a bounding sphere. The vessel is long and
     thin — roughly 56 wide, 24 tall and 28 deep including the dome and both
     daughter branches — so fitting a sphere around it wastes most of a tall
     viewport and leaves the anatomy small and marooned in empty space.
     Fitting the box uses the width against the horizontal field of view and
     the height against the vertical one, and takes whichever is binding. */
  const HALF = { w: 29, h: 12.5, d: 14 };
  const MODEL_RADIUS = 34;   // still used when framing the whole vessel

  /* The direction the default view looks from. The distance is computed from
     the viewport, not fixed: the hero panel is tall and narrow while the
     anatomy page is wide, and a distance chosen from the vertical field of
     view alone framed the model correctly in one and cropped the dome off the
     top in the other. */
  const HOME_DIR = new THREE.Vector3(0.30, 0.38, 0.87).normalize();

  function fovs() {
    const v = THREE.MathUtils.degToRad(camera.fov);
    return { v, h: 2 * Math.atan(Math.tan(v / 2) * camera.aspect) };
  }

  /* Distance at which a box of the given half-extents fits the frame. The
     depth term accounts for the near face of the model sitting closer to the
     camera than its centre. */
  function fitBox(half) {
    const f = fovs();
    return half.d + 1.06 * Math.max(
      half.w / Math.tan(f.h / 2),
      half.h / Math.tan(f.v / 2));
  }

  function fitDistance(radius) {
    const f = fovs();
    return 1.1 * radius / Math.sin(Math.min(f.v, f.h) / 2);
  }

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 16;
  controls.maxDistance = 130;
  controls.target.set(0, 4.0, 0);

  /* Three lights, none of them coloured. A clinical illustration is lit to
     show form, so the key is high and slightly forward, the fill is weak and
     opposite to keep the shadow side readable, and the rim separates the
     vessel from a dark canvas. Coloured lights would make the arterial red
     unreliable, and the colour is carrying meaning. */
  scene.add(new THREE.HemisphereLight(0xdfe5e8, 0x20292c, 0.52));
  const key = new THREE.DirectionalLight(0xffffff, 1.45);
  key.position.set(16, 26, 22); scene.add(key);
  const fill = new THREE.DirectionalLight(0xbfd0d6, 0.45);
  fill.position.set(-20, -6, -14); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffe9d8, 0.55);
  rim.position.set(-8, 14, -26); scene.add(rim);

  /* ---------------------------------------------------------- materials */

  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

  function vesselMaterial() {
    const m = new THREE.MeshStandardMaterial({
      color: C.vessel, roughness: 0.46, metalness: 0.02,
      side: THREE.DoubleSide, transparent: true, opacity: 1,
      /* DoubleSide from the start, not only in section view. A vessel is a
         tube; with front faces alone the inside of the dome vanishes when the
         camera looks into the neck, which reads as a hole in the wall. */
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHighlight = uniforms.uHighlight;
      sh.uniforms.uHiColor = uniforms.uHiColor;

      /* The vertex stage only hands the lesion field through to the
         fragment stage. The morph itself is applied on the CPU in
         refreshNormals(), not here: a GPU morph would need the normals
         recomputed in the shader too, and an approximated normal on a
         curved dome shows up immediately as banding across the one surface
         the whole page is about. Writing the positions on the CPU lets
         computeVertexNormals() do it exactly, and the geometry is 15k
         vertices morphing for under a second, which is not a budget worth
         optimising against correctness. */
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aField;
          varying float vField;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vField = aField;`);

      /* Dome and neck are tinted from the same field rather than being
         separate meshes, so a highlight cannot land anywhere the geometry
         is not. The dome is the high end of the field; the neck is the
         band where it falls away, which is the waist by definition. */
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vField;
          uniform float uHighlight;
          uniform vec3 uHiColor;`)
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

  /* uMorph is deliberately not a shader uniform. It is the single source of
     truth for which state the model is in, read by the label positions, the
     landmark maths and the CPU morph alike, so those three can never
     disagree about where the dome currently is. */
  const uniforms = {
    uMorph: { value: 1 },
    uHighlight: { value: 0 },
    uHiColor: { value: new THREE.Color(C.highlight) },
  };

  /* ------------------------------------------------------------ meshes */

  const geo = vesselGeometry();
  const matVessel = vesselMaterial();
  const vessel = new THREE.Mesh(geo, matVessel);
  scene.add(vessel);

  const matBranch = new THREE.MeshStandardMaterial({
    color: C.vesselDeep, roughness: 0.5, metalness: 0.02,
    side: THREE.DoubleSide, transparent: true, opacity: 1 });
  const b1 = new THREE.Mesh(branchGeometry(), matBranch);
  const b2 = new THREE.Mesh(branch2Geometry(), matBranch);
  scene.add(b1, b2);

  /* Blood-flow direction, shown as motion along the parent vessel rather than
     as arrows pasted on top. Particles are confined to the lumen axis and are
     the only animated element in the normal state, because flow is the one
     thing about a healthy artery a still image cannot convey. */
  const flow = makeFlow();
  scene.add(flow.points);

  /* The subarachnoid overlay, for the rupture explanation. A soft lens around
     the dome, not a splash: it marks the region blood occupies. */
  const sub = new THREE.Mesh(
    new THREE.SphereGeometry(9.2, 48, 32),
    new THREE.MeshStandardMaterial({
      color: C.blood, transparent: true, opacity: 0, roughness: 0.9,
      depthWrite: false, side: THREE.DoubleSide }));
  const L = landmarks(1);
  sub.position.copy(L.apex).add(new THREE.Vector3(0, 1.4, 0));
  sub.scale.set(1.25, 0.86, 1.05);
  scene.add(sub);

  /* ------------------------------------------------------------ labels */

  /* Callouts, drawn the way an anatomical plate draws them: the boxes live in
     a column down each side of the frame and a leader line runs from each box
     to the exact point it names.
     
     The first attempt floated each box beside its own anchor. That is fine
     until two anchors are close together, which here is always — the dome,
     the neck and the bifurcation are within a few millimetres of each other
     on a real artery, so at most camera angles three boxes landed on top of
     one another, directly over the structure they were describing. Pushing
     them apart vertically helped and was still not enough, because they also
     overlapped horizontally.
     
     Pinning them to the edges solves it completely: boxes never cover the
     anatomy, never cover each other, and the leader line keeps the
     association exact. A box can move; what it points at cannot. */
  const labelHost = document.createElement('div');
  labelHost.className = 'an-labels';
  host.appendChild(labelHost);

  const leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  leaders.setAttribute('class', 'an-leaders');
  leaders.setAttribute('aria-hidden', 'true');
  labelHost.appendChild(leaders);

  const LABELS = [
    { key: 'dome', text: 'Aneurysm dome',
      note: 'The outpouching itself. Here about 5.6 mm across.',
      side: 'right',
      at: () => landmarks(state.morph).apex, states: ['unruptured', 'rupture'] },
    { key: 'neck', text: 'Aneurysm neck',
      note: 'The waist where the dome leaves the parent artery.',
      side: 'right',
      at: () => landmarks(state.morph).neck, states: ['unruptured', 'rupture'] },
    { key: 'parent', text: 'Parent artery',
      note: 'The vessel the aneurysm arises from. 3.2 mm across.',
      side: 'left',
      at: () => landmarks(1).parent, states: ['normal', 'unruptured', 'rupture'] },
    { key: 'bif', text: 'Bifurcation',
      note: 'Where the artery divides. Saccular aneurysms arise here, and so '
          + 'do most of the detector\u2019s false alarms.',
      side: 'left',
      at: () => landmarks(1).bifurcation,
      states: ['normal', 'unruptured', 'rupture'] },
    { key: 'sub', text: 'Subarachnoid space',
      note: 'Blood collects here after a rupture, around the brain itself.',
      side: 'right',
      at: () => landmarks(1).apex.clone().add(new THREE.Vector3(7.5, 5.0, 0)),
      states: ['rupture'] },
  ];

  const labelEls = new Map();
  LABELS.forEach(l => {
    const el = document.createElement('div');
    el.className = 'an-label ' + l.side;
    el.innerHTML = `<b>${l.text}</b><span>${l.note}</span>`;
    labelHost.appendChild(el);
    labelEls.set(l.key, el);
  });

  const GUTTER = 10;      // distance from the frame edge
  const V_GAP = 8;        // minimum vertical space between two boxes

  function placeLabels() {
    const w = host.clientWidth, hh = host.clientHeight;
    if (!w || !hh) { leaders.innerHTML = ''; return; }
    leaders.setAttribute('viewBox', `0 0 ${w} ${hh}`);

    const cols = { left: [], right: [] };
    LABELS.forEach(l => {
      const el = labelEls.get(l.key);
      const on = state.labels && l.states.includes(state.mode);
      if (!on) { el.style.display = 'none'; return; }
      const p = l.at().clone().project(camera);
      if (p.z > 1) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      cols[l.side].push({
        el, side: l.side,
        ax: (p.x * 0.5 + 0.5) * w,          // anchor, in pixels
        ay: (-p.y * 0.5 + 0.5) * hh,
        h: el.offsetHeight || 54,
      });
    });

    const lines = [];
    Object.keys(cols).forEach(side => {
      const items = cols[side];
      /* Order by the anchor's own height so the leader lines do not cross
         each other, then resolve collisions downward and, if that overruns
         the frame, lift the whole stack. */
      items.sort((a, b) => a.ay - b.ay);
      let y = GUTTER;
      items.forEach(it => {
        it.y = Math.max(y, it.ay - it.h / 2);
        y = it.y + it.h + V_GAP;
      });
      const overflow = items.length
        ? (items[items.length - 1].y + items[items.length - 1].h + GUTTER) - hh
        : 0;
      if (overflow > 0) {
        items.forEach(it => { it.y = Math.max(GUTTER, it.y - overflow); });
      }

      items.forEach(it => {
        const bw = it.el.offsetWidth || 200;
        const x = side === 'left' ? GUTTER : w - GUTTER - bw;
        it.el.style.left = x.toFixed(1) + 'px';
        it.el.style.top = it.y.toFixed(1) + 'px';

        /* The leader leaves the box on the side facing the anatomy, runs
           horizontally for a short stub, then straight to the anchor. */
        const ex = side === 'left' ? x + bw : x;
        const ey = it.y + it.h / 2;
        const stub = side === 'left' ? ex + 12 : ex - 12;
        lines.push(
          `<path d="M${ex.toFixed(1)} ${ey.toFixed(1)} ` +
          `L${stub.toFixed(1)} ${ey.toFixed(1)} ` +
          `L${it.ax.toFixed(1)} ${it.ay.toFixed(1)}" />` +
          `<circle cx="${it.ax.toFixed(1)}" cy="${it.ay.toFixed(1)}" r="3"/>`);
      });
    });
    leaders.innerHTML = lines.join('');
  }

  /* ------------------------------------------------------------- flow */

  function makeFlow() {
    const N = 260;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const curve = centreline();   // the same curve the wall is built on
    const seeds = new Float32Array(N);
    for (let i = 0; i < N; i++) seeds[i] = Math.random();
    const mat = new THREE.PointsMaterial({
      color: 0xF0D9CF, size: 0.42, sizeAttenuation: true,
      transparent: true, opacity: 0.8, depthWrite: false });
    const points = new THREE.Points(g, mat);
    return { points, curve, seeds, N, attr: g.attributes.position };
  }

  function stepFlow(dt) {
    const { curve, seeds, N, attr } = flow;
    for (let i = 0; i < N; i++) {
      seeds[i] = (seeds[i] + dt * 0.085) % 1;
      const pt = curve.getPointAt(seeds[i]);
      /* A small random offset inside the lumen so the particles read as a
         column of blood rather than a string of beads on the axis. */
      const r = 0.52 * Math.sin(i * 2.399);
      attr.array[i * 3] = pt.x;
      attr.array[i * 3 + 1] = pt.y + r * 0.6;
      attr.array[i * 3 + 2] = pt.z + r;
    }
    attr.needsUpdate = true;
  }

  /* ------------------------------------------------------------ public */

  let morphTarget = 1, raf = 0, last = performance.now();

  function setMode(mode) {
    state.mode = mode;
    morphTarget = mode === 'normal' ? 0 : 1;
    if (opts.onChange) opts.onChange(describe(mode));
  }

  function describe(mode) {
    if (mode === 'normal') return {
      title: 'Normal artery',
      changed: 'The wall is uniform along its whole course and the lumen is ' +
               'the same width throughout. Blood passes the bifurcation ' +
               'without pooling.',
      caution: null,
    };
    if (mode === 'unruptured') return {
      title: 'Unruptured saccular aneurysm',
      changed: 'One patch of the same wall has ballooned outward into a dome ' +
               'about 5.6 mm across, joined to the artery by a narrower neck. ' +
               'The wall is still intact: nothing has leaked. Most aneurysms ' +
               'like this cause no symptoms and are found by chance on a scan ' +
               'ordered for another reason.',
      caution: 'This model does not predict whether any aneurysm will ' +
               'rupture, and most never do.',
    };
    return {
      title: 'Rupture, explained',
      changed: 'The anatomy is unchanged. What is added is the shaded region ' +
               'marking the subarachnoid space — the thin fluid-filled gap ' +
               'between the brain and its coverings, which is where the ' +
               'arteries run. If an aneurysm wall gives way, blood enters ' +
               'that space and spreads around the brain rather than staying ' +
               'inside the vessel. That is a subarachnoid haemorrhage.',
      caution: 'Rupture is a medical emergency. Reported case fatality varies ' +
               'widely between studies (8.3–66.7%, Nieuwkamp et al., Lancet ' +
               'Neurology 2009), and outcome depends on factors this ' +
               'illustration cannot represent.',
    };
  }

  function set(k, v) {
    state[k] = v;
    if (k === 'transparent') {
      matVessel.opacity = v ? 0.34 : 1;
      matBranch.opacity = v ? 0.3 : 1;
      matVessel.depthWrite = !v;
    }
    if (k === 'section') {
      matVessel.clippingPlanes = v ? [clipPlane] : null;
      matBranch.clippingPlanes = v ? [clipPlane] : null;
      matVessel.needsUpdate = matBranch.needsUpdate = true;
    }
    if (k === 'highlight') {
      uniforms.uHighlight.value =
        v === 'dome' ? 1 : v === 'neck' ? 2 : 0;
      uniforms.uHiColor.value.set(v === 'neck' ? C.neck : C.highlight);
    }
  }

  /* Centred a little above the vessel axis, because the dome rises and the
     branches fall: the geometry is not symmetric about its own centreline. */
  const FOCUS = new THREE.Vector3(-1, 1.5, 0);

  function reset() {
    controls.target.copy(FOCUS);
    camera.position.copy(FOCUS).addScaledVector(HOME_DIR, fitBox(HALF));
    controls.update();
  }

  function frame(what) {
    const L2 = landmarks(state.morph);
    const p = what === 'dome' ? L2.apex
      : what === 'neck' ? L2.neck : new THREE.Vector3(0, 4.0, 0);
    /* Distances chosen so the named structure fills roughly half the frame
       with its surroundings still visible. A dome filling the whole viewport
       teaches nothing about where it sits. */
    /* Framing a named structure means fitting a sphere around it, not moving
       to a fixed distance: the same distance that frames the dome nicely in a
       wide viewport buries it in a narrow one. */
    const radius = what === 'dome' ? 11 : what === 'neck' ? 9 : MODEL_RADIUS;
    controls.target.copy(p);
    const dir = camera.position.clone().sub(p);
    if (dir.lengthSq() < 1e-6) dir.copy(HOME_DIR);
    dir.normalize();
    camera.position.copy(p).addScaledVector(dir, fitDistance(radius));
    controls.update();
  }

  /* A host that has been detached measures zero in both dimensions, and
     zero/zero in the aspect ratio puts NaN into the projection matrix, which
     three.js only reports much later and from somewhere unrelated. Bail out
     instead; the scene is about to be disposed of anyway. */
  let userMoved = false;

  function resize() {
    const w = host.clientWidth, hh = host.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
    /* Re-fit on a shape change, but only while the camera is still the one
       this module chose. Once someone has dragged it, re-framing on a window
       resize would throw away their view. */
    if (!userMoved) reset();
  }

  /* Normals are recomputed only while the morph is actually moving. Doing it
     every frame costs a full geometry pass for no visible gain once the shape
     has settled; not doing it at all leaves the healthy artery lit as though
     it still had a dome. */
  const basePos = geo.attributes.position.array.slice();
  const bulgePos = geo.attributes.aPosBulged.array.slice();
  function refreshNormals(m) {
    const a = geo.attributes.position.array;
    for (let i = 0; i < a.length; i++) {
      a[i] = basePos[i] + (bulgePos[i] - basePos[i]) * m;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;

    const d = morphTarget - uniforms.uMorph.value;
    if (Math.abs(d) > 0.0008) {
      uniforms.uMorph.value += d * Math.min(1, dt * 5.5);
      state.morph = uniforms.uMorph.value;
      refreshNormals(state.morph);
    } else if (state.morph !== morphTarget) {
      uniforms.uMorph.value = state.morph = morphTarget;
      refreshNormals(state.morph);
    }

    const wantSub = state.mode === 'rupture' ? 0.3 : 0;
    sub.material.opacity += (wantSub - sub.material.opacity)
                            * Math.min(1, dt * 4);
    sub.visible = sub.material.opacity > 0.004;

    flow.points.visible = !state.section;
    if (flow.points.visible) stepFlow(dt);

    if (state.spin && !controlsActive) {
      const a = dt * 0.12;
      const c = Math.cos(a), s = Math.sin(a);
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

  let controlsActive = false;
  controls.addEventListener('start', () => {
    controlsActive = true; userMoved = true;
  });
  controls.addEventListener('end', () => { controlsActive = false; });

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  reset();
  refreshNormals(1);
  raf = requestAnimationFrame(tick);
  if (opts.onChange) opts.onChange(describe(state.mode));

  return {
    state, setMode, set, reset, frame, describe,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      geo.dispose(); matVessel.dispose(); matBranch.dispose();
      renderer.dispose();
      host.innerHTML = '';
    },
  };
}

function prefersReduced() {
  return window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
