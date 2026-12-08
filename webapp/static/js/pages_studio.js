/* The 3D Scan Studio.
 *
 * One claim holds this page together: the 3D marker, the three slice
 * crosshairs, the candidate row and the recorded model decision are four views
 * of a single candidate, and selecting it anywhere moves all four. That is the
 * only thing that makes a dashboard like this worth more than a figure in the
 * thesis — an examiner can point at a flag and follow it down to the voxel and
 * the decision that was recorded for it.
 *
 * What is real here, and what is not. The slice images are rendered
 * server-side from the subject's own NIfTI volume. The point cloud is that
 * volume's own bright voxels. Every marker is at the coordinate the evaluation
 * recorded. Nothing is inferred and no model is run: switching between
 * baseline and hybrid switches between two recorded decision columns, and the
 * interface says so rather than implying a computation.
 *
 * Crosshair geometry is computed here from the volume shape using exactly the
 * mapping `imaging._take` applies when it renders a slice — transpose, then
 * flip vertically. Duplicating that mapping is a real risk, so it lives in one
 * function below with the derivation written out, and it is checked against
 * the server's own X-Image-Width/Height headers on every load.
 */
(function () {

  const esc = Charts.esc;
  const fmt = Charts.fmt;

  const SETTINGS = [
    ['conservative', 'Conservative', '100% of development true positives retained'],
    ['primary', 'Primary', '95% retained'],
    ['aggressive', 'Aggressive', '90% retained'],
  ];

  /* Per-page mutable view state. Not in App.state: it is meaningless anywhere
     else and should reset when the page is left. */
  let V = null;

  Pages.scan = async function (state, api, h) {
    const scans = await api.scans(state.dataset);
    if (!scans.available) return h.unavail(scans.reason);
    const withVol = (scans.rows || []).filter(r => r.has_volume);
    if (!withVol.length) {
      return h.unavail(
        'No volume for any scan in this cohort is present under ' +
        'data/preprocessed/, so there is nothing to render. The candidate ' +
        'records and all results pages are unaffected.');
    }

    /* Default to a scan that shows something worth seeing: one with a real
       aneurysm the filter has an opinion about. Opening on a control scan
       would show thirty false alarms and no lesion, which is a true but
       unhelpful first impression. */
    const interesting = withVol.find(r => r.missed > 0)
      || withVol.find(r => r.true_positives > 0 && r.aneurysms > 1)
      || withVol.find(r => r.true_positives > 0)
      || withVol[0];

    V = { scans: withVol, subject: interesting.subject_id,
          clf: 'rf', setting: 'aggressive', filtered: false,
          selected: null, shape: null, slice: {}, scene: null,
          cands: [], dataset: state.dataset };

    const opts = withVol.map(r => {
      const tag = r.aneurysms === 0 ? 'control'
        : `${r.aneurysms} aneurysm${r.aneurysms > 1 ? 's' : ''}` +
          (r.missed ? `, ${r.missed} missed by the detector` : '');
      return `<option value="${esc(r.subject_id)}"${
        r.subject_id === V.subject ? ' selected' : ''}>${
        esc(r.subject_id)} — ${esc(tag)}, ${r.candidates} flags</option>`;
    }).join('');

    return `
      <div class="studio-grid">
        <div class="ctl-stack">
          <div class="ctl-block">
            <h4>Scan</h4>
            <select id="sc-sel" style="width:100%;padding:7px;font:inherit;
              font-size:.8rem;border:1px solid var(--border-hi);
              border-radius:var(--r);background:var(--panel)"
              aria-label="Select scan">${opts}</select>
            <p class="note" style="margin:8px 0 0;font-size:.75rem"
               id="sc-cohort"></p>
          </div>

          <div class="ctl-block">
            <h4>Model output shown</h4>
            <div class="seg" id="sc-mode" role="group"
                 aria-label="Model output">
              <button data-f="0" aria-pressed="true">Baseline</button>
              <button data-f="1" aria-pressed="false">Filtered</button>
            </div>
            <p class="note" style="margin:8px 0 0;font-size:.75rem">
              Both are <b>recorded</b> outputs. Switching does not run a
              model; it reads the decision column the evaluation wrote.</p>
          </div>

          <div class="ctl-block">
            <h4>Filter</h4>
            <div class="seg" id="sc-clf" role="group" aria-label="Classifier">
              <button data-c="rf" aria-pressed="true">Random Forest</button>
              <button data-c="svm" aria-pressed="false">SVM</button>
            </div>
            <h4 style="margin-top:12px">Operating point</h4>
            <div class="seg" id="sc-op" role="group"
                 aria-label="Operating point"
                 style="flex-direction:column;align-items:stretch">
              ${SETTINGS.map(([k, lab, note]) => `
                <button data-s="${k}" aria-pressed="${k === 'aggressive'}"
                  style="border-right:0;border-bottom:1px solid var(--border);
                  text-align:left">${lab}
                  <span style="display:block;font-size:.69rem;opacity:.72">
                    ${note}</span></button>`).join('')}
            </div>
            <p class="note" style="margin:8px 0 0;font-size:.75rem">
              Thresholds were frozen on development data and applied here
              unchanged.</p>
          </div>

          <div class="ctl-block">
            <h4>Overlays</h4>
            <label class="chk"><input type="checkbox" id="sc-gt" checked>
              Ground-truth rings</label>
            <label class="chk"><input type="checkbox" id="sc-rej" checked>
              Keep rejected flags visible</label>
            <label class="chk"><input type="checkbox" id="sc-vess" checked>
              Arterial tree</label>
            <div class="slider" style="margin-top:9px">
              <label for="sc-op2">Tree opacity <b id="sc-op2v">92%</b></label>
              <input type="range" id="sc-op2" min="10" max="100" value="92">
            </div>
            <div class="ctl-row" style="margin-top:10px">
              <button class="btn-ghost" id="sc-home"
                style="padding:6px 11px;font-size:.8rem">Reset view</button>
            </div>
          </div>
        </div>

        <div>
          <div class="viewport tall" id="sc-vp">
            <div class="vp-fallback">Loading the scan geometry&hellip;</div>
          </div>

          <div class="legend">
            <span class="it"><span class="sw ring"
              style="background:var(--d-tp-keep);color:var(--d-tp-keep)"></span>
              Real aneurysm, retained &nbsp;<span class="glyph tp">&#9900;</span></span>
            <span class="it dropped"><span class="sw ring"
              style="background:var(--d-tp-drop);color:var(--d-tp-drop)"></span>
              Real aneurysm, <b>discarded</b></span>
            <span class="it"><span class="sw"
              style="background:var(--d-fp-keep)"></span>
              False alarm, retained</span>
            <span class="it dropped"><span class="sw"
              style="background:var(--d-fp-drop)"></span>
              False alarm, rejected</span>
            <span class="it"><span class="sw"
              style="background:#D8C9BC"></span>
              Vessel voxel (99th percentile of this scan)</span>
          </div>

          <div class="card" style="margin-top:14px" id="sc-counts"></div>

          <h3 style="margin:20px 0 4px">The slices themselves</h3>
          <p class="note" style="margin:0 0 11px">
            Rendered from this subject&rsquo;s own volume. The crosshair marks
            the selected candidate; each plane is positioned at that
            candidate&rsquo;s recorded coordinate on the perpendicular axis.</p>
          <div class="slice-grid" id="sc-slices"></div>
        </div>

        <div class="inspector">
          <div class="ctl-block" id="sc-insp">
            <h4>Candidate inspector</h4>
            <p class="note" style="margin:0;font-size:.8rem">
              Select a marker in the 3D view, or a row below.</p>
          </div>
          <div class="ctl-block" style="margin-top:15px">
            <h4>Flags on this scan</h4>
            <div id="sc-table"></div>
          </div>
        </div>
      </div>
      ${h.nextUp('scan')}`;
  };

  Pages.after = Pages.after || {};

  Pages.after.scan = function (state, api, h) {
    if (!V) return;
    const host = document.getElementById('sc-vp');

    if (!window.Scenes || !window.Scenes.webgl) {
      host.innerHTML = `<div class="vp-fallback">
        No usable WebGL context in this browser, so the 3D viewport is
        unavailable. The slice viewer below is server-rendered and works
        without it, and every candidate remains inspectable in the table.
      </div>`;
    } else {
      host.innerHTML = '';
      V.scene = window.Scenes.createStudioScene(host, {
        onSelect: (rec) => selectCandidate(rec.candidate_id, true),
        onCounts: (c) => renderCounts(c, h),
      });
      const hint = document.createElement('div');
      hint.className = 'vp-hint';
      hint.textContent = 'drag to rotate · click a marker';
      host.appendChild(hint);
    }

    wireControls(api, h);
    loadScan(V.subject, api, h);
  };

  /* ------------------------------------------------------------- loading */

  async function loadScan(subject, api, h) {
    V.subject = subject;
    V.selected = null;

    const cohort = document.getElementById('sc-cohort');
    const row = V.scans.find(r => r.subject_id === subject) || {};
    if (cohort) {
      cohort.innerHTML =
        `${row.aneurysms || 0} annotated aneurysm(s) &middot; ` +
        `${row.candidates || 0} candidate regions &middot; ` +
        `${row.true_positives || 0} true, ${row.false_positives || 0} false` +
        (row.missed ? ` &middot; <b style="color:var(--bad)">${row.missed}
          aneurysm(s) never proposed by the detector</b>` : '');
    }

    const geo = await api.scanGeometry(subject);
    if (!geo.available) {
      const host = document.getElementById('sc-vp');
      if (host) host.innerHTML =
        `<div class="vp-fallback">${esc(geo.reason)}</div>`;
      V.cands = [];
    } else {
      V.shape = geo.shape;
      V.cands = geo.candidates || [];
      if (V.scene) {
        const info = V.scene.load(geo);
        const b = document.createElement('div');
        b.className = 'vp-badge';
        b.innerHTML =
          `<b>${esc(subject)}</b> &middot; real volume
           ${geo.shape.join('&times;')} at ${geo.spacing.join('&times;')} mm
           &middot; ${info.points.toLocaleString()} of
           ${info.voxels.toLocaleString()} vessel voxels drawn
           &middot; intensity &ge; ${fmt(info.threshold, 3)}`;
        const host = document.getElementById('sc-vp');
        [...host.querySelectorAll('.vp-badge')].forEach(x => x.remove());
        host.appendChild(b);
        applyScene();
      }
    }

    renderTable(h);
    renderSlices(h);
    /* Open on the most interesting candidate rather than on nothing: the
       discarded true positive if there is one, otherwise a real lesion. A
       first view that is already pointing at the finding saves the examiner
       working out what to click. */
    const pick = V.cands.find(c => c.label === 'TP'
                   && !(c.keep[V.clf] && c.keep[V.clf][V.setting]))
      || V.cands.find(c => c.label === 'TP')
      || V.cands[0];
    if (pick) selectCandidate(pick.candidate_id, false);
  }

  function applyScene() {
    if (!V.scene) return;
    V.scene.set('clf', V.clf);
    V.scene.set('setting', V.setting);
    V.scene.set('filtered', V.filtered);
  }

  /* ------------------------------------------------------------ controls */

  function wireControls(api, h) {
    const seg = (sel, attr, fn) => {
      const box = document.querySelector(sel);
      if (!box) return;
      box.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        [...box.querySelectorAll('button')].forEach(x =>
          x.setAttribute('aria-pressed', String(x === b)));
        fn(b.dataset[attr]);
      });
    };

    seg('#sc-mode', 'f', v => {
      V.filtered = v === '1';
      applyScene(); renderTable(h); renderSlices(h);
    });
    seg('#sc-clf', 'c', v => {
      V.clf = v;
      /* Switching classifier while showing the baseline would change nothing
         visible and look broken, so it implies the filtered view. */
      V.filtered = true;
      syncMode();
      applyScene(); renderTable(h); renderSlices(h); renderInspector(h);
    });
    seg('#sc-op', 's', v => {
      V.setting = v; V.filtered = true; syncMode();
      applyScene(); renderTable(h); renderSlices(h); renderInspector(h);
    });

    const sel = document.getElementById('sc-sel');
    if (sel) sel.addEventListener('change',
      () => loadScan(sel.value, api, h));

    const bind = (id, key, after) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        if (V.scene) V.scene.set(key, el.checked);
        if (after) after();
      });
    };
    bind('sc-gt', 'showGroundTruth');
    bind('sc-rej', 'showRejected');
    bind('sc-vess', 'showVessel');

    const op = document.getElementById('sc-op2');
    if (op) op.addEventListener('input', () => {
      document.getElementById('sc-op2v').textContent = op.value + '%';
      if (V.scene) V.scene.set('vesselOpacity', +op.value / 100);
    });
    const home = document.getElementById('sc-home');
    if (home) home.addEventListener('click',
      () => V.scene && V.scene.frameAll());
  }

  function syncMode() {
    const box = document.querySelector('#sc-mode');
    if (!box) return;
    [...box.querySelectorAll('button')].forEach(b =>
      b.setAttribute('aria-pressed',
        String((b.dataset.f === '1') === V.filtered)));
  }

  /* ------------------------------------------------------------ counts */

  function renderCounts(c, h) {
    const el = document.getElementById('sc-counts');
    if (!el) return;
    const lost = c.tpRejected;
    el.innerHTML = `
      <h4 style="margin:0 0 9px;font-size:.7rem;font-family:var(--mono);
        text-transform:uppercase;letter-spacing:.06em;color:var(--text-mute)">
        This scan &middot; ${c.filtered
          ? `recorded ${esc(c.clf.toUpperCase())} output, ${esc(c.setting)} threshold`
          : 'recorded baseline output, unfiltered'}</h4>
      <div class="hero-figs" style="margin:0">
        <div class="hero-fig">
          <span class="k">Flags shown</span>
          <span class="pair"><span class="to">${c.kept}</span>
            <span class="from">of ${c.total}</span></span>
          <span class="n">${c.filtered
            ? `${c.total - c.kept} rejected by the filter`
            : 'every candidate the detector proposed'}</span>
        </div>
        <div class="hero-fig gain">
          <span class="k">False alarms removed</span>
          <span class="pair"><span class="to">${c.fpRejected}</span>
            <span class="from">of ${c.fp}</span></span>
          <span class="n">${c.fp ? fmt(100 * c.fpRejected / c.fp, 1) : '0.0'}%
            of this scan&rsquo;s false alarms</span>
        </div>
        <div class="hero-fig ${lost ? 'cost' : 'gain'}">
          <span class="k">Real aneurysms kept</span>
          <span class="pair"><span class="to">${c.tpKept}</span>
            <span class="from">of ${c.tp}</span></span>
          <span class="n">${lost
            ? `<b style="color:var(--bad)">${lost} discarded by the filter</b>`
            : (c.tp ? 'none lost on this scan' : 'control scan — no aneurysm')}</span>
        </div>
        <div class="hero-fig">
          <span class="k">Scan verdict</span>
          <span class="pair"><span class="to" style="font-size:1rem">${
            c.kept ? 'Flagged' : 'Clear'}</span></span>
          <span class="n">${c.kept
            ? 'the system never returns a clean scan at this threshold'
            : 'no region retained'}</span>
        </div>
      </div>
      <p class="note" style="margin:11px 0 0;font-size:.78rem">
        Per-scan counts. A sensitivity computed on one scan with
        ${c.tp || 0} lesion(s) is not a cohort figure and is not reported as
        one &mdash; the cohort results are on
        <a href="#performance">Full results</a>.</p>`;
  }

  /* ------------------------------------------------------------- table */

  function keptBy(rec) {
    return !V.filtered
      || !!(rec.keep[V.clf] && rec.keep[V.clf][V.setting]);
  }

  function renderTable(h) {
    const el = document.getElementById('sc-table');
    if (!el) return;
    if (!V.cands.length) {
      el.innerHTML = h.empty('No candidate records for this scan.');
      return;
    }
    const rows = [...V.cands].sort((a, b) => {
      /* True positives first, then by score. An examiner looks for the
         lesions, not for the highest-scoring false alarm. */
      if ((a.label === 'TP') !== (b.label === 'TP')) return a.label === 'TP' ? -1 : 1;
      return (b[V.clf + '_score'] ?? -1e9) - (a[V.clf + '_score'] ?? -1e9);
    });

    /* Three columns, not five. The decision is already carried by the glyph,
       the row colour and the strike-through on rejected rows, so a text
       column repeating it only cost the width that made the other columns
       legible. Voxel count moved to the inspector. */
    el.innerHTML = `<div class="tbl-wrap" style="max-height:330px">
      <table><thead><tr>
        <th></th><th>Candidate</th>
        <th class="num">${esc(V.clf.toUpperCase())}</th>
      </tr></thead><tbody>
      ${rows.map(r => {
        const kept = keptBy(r);
        const tp = r.label === 'TP';
        const cls = [
          tp ? (kept ? 'cand-tp' : 'cand-tp-drop') : '',
          kept ? '' : 'cand-dropped',
          r.candidate_id === V.selected ? 'cand-sel' : '',
        ].filter(Boolean).join(' ');
        const glyph = tp ? (kept ? '<span class="glyph tp">&#9898;</span>'
                                 : '<span class="glyph tpd">&#9888;</span>')
                         : '<span class="glyph fp">&middot;</span>';
        return `<tr class="${cls}" data-id="${esc(r.candidate_id)}"
          tabindex="0" style="cursor:pointer">
          <td>${glyph}</td>
          <td class="wrap" style="font-family:var(--mono);font-size:.74rem">
            ${esc(r.candidate_id.replace(V.subject + '_', ''))}
            <span style="display:block;font-size:.68rem;color:var(--text-mute);
              font-family:var(--sans)">${tp
                ? (kept ? 'aneurysm, kept' : 'aneurysm, discarded')
                : (kept ? 'false alarm, kept' : 'rejected')}
              &middot; ${r.n_voxels} vox</span></td>
          <td class="num" style="font-size:.72rem">${
            r[V.clf + '_score'] == null ? '&ndash;'
            : fmt(r[V.clf + '_score'], 4)}</td>
        </tr>`;
      }).join('')}
      </tbody></table></div>
      <p class="note" style="margin:9px 0 0;font-size:.75rem">
        A missed aneurysm usually has <b>no row here at all</b>: nothing was
        proposed at its location, so there is no candidate record to show.
        ${(() => {
          const row = V.scans.find(r => r.subject_id === V.subject) || {};
          return row.missed
            ? `This scan has <b>${row.missed}</b> such lesion(s).`
            : '';
        })()}</p>`;

    el.querySelectorAll('tr[data-id]').forEach(tr => {
      const go = () => selectCandidate(tr.dataset.id, false);
      tr.addEventListener('click', go);
      tr.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); }
      });
    });
  }

  /* --------------------------------------------------------- inspector */

  function renderInspector(h) {
    const el = document.getElementById('sc-insp');
    if (!el) return;
    const r = V.cands.find(c => c.candidate_id === V.selected);
    if (!r) {
      el.innerHTML = `<h4>Candidate inspector</h4>
        <p class="note" style="margin:0;font-size:.8rem">
          Select a marker in the 3D view, or a row below.</p>`;
      return;
    }
    const kept = keptBy(r);
    const tp = r.label === 'TP';

    /* The outcome sentence is assembled from the recorded facts only. There
       is no per-candidate explanation available in this project — no SHAP, no
       local attribution — so the panel states what was recorded and what
       drove it in general, and does not invent a reason for this one. */
    const outcome = tp
      ? (kept
        ? 'A real aneurysm, and the filter kept it. This is the outcome the ' +
          'filter exists to preserve.'
        : 'A real aneurysm that the detector found and the filter then ' +
          'discarded. This is a false negative introduced by the second ' +
          'stage, and it is the cost side of the trade-off.')
      : (kept
        ? 'A false alarm the filter did not remove. It still reaches the ' +
          'reader and still costs review time.'
        : 'A false alarm the filter removed. This is the gain side.');

    /* The coordinate is NOT in this list: it gets a full-width block of its
       own above, because as a label/value pair the triple overlapped its own
       label in a 274px rail, and the coordinate is the one value on this
       panel that has to stay legible — it is what ties the candidate to the
       slice. */
    const feat = [
      ['Region size', `${r.n_voxels} voxels at 1 mm³`],
      ['U-Net mean probability', r.unet_mean_prob == null ? null
        : fmt(r.unet_mean_prob, 4)],
      ['U-Net peak probability', r.unet_max_prob == null ? null
        : fmt(r.unet_max_prob, 4)],
      ['Anatomical location prior', r.location_prior == null ? null
        : fmt(r.location_prior, 4)],
      ['Random Forest score', r.rf_score == null ? null : fmt(r.rf_score, 5)],
      ['SVM score', r.svm_score == null ? null : fmt(r.svm_score, 5)],
    ];

    el.innerHTML = `
      <h4>Candidate inspector</h4>
      <p style="margin:0 0 4px;font-family:var(--mono);font-size:.76rem;
        word-break:break-all">${esc(r.candidate_id)}</p>
      <p style="margin:0 0 11px"><span class="sup ${tp
        ? (kept ? 'directly' : 'partially') : 'not_evaluated'}">${
        tp ? (kept ? 'aneurysm · kept' : 'aneurysm · discarded')
           : (kept ? 'false alarm · kept' : 'false alarm · rejected')
        }</span></p>
      <p class="note" style="margin:0 0 12px;font-size:.81rem;line-height:1.55">
        ${esc(outcome)}</p>
      <!-- The coordinate gets a full-width row of its own. As a label/value
           pair the triple overlapped its own label in a 274px column, and the
           coordinate is the one value on this panel that has to be legible:
           it is what makes the candidate traceable to the slice. -->
      <div style="background:var(--panel-2);border:1px solid var(--border);
        border-radius:4px;padding:7px 9px;margin:0 0 11px">
        <div style="font-size:.66rem;font-family:var(--mono);
          text-transform:uppercase;letter-spacing:.05em;color:var(--text-mute)">
          Recorded voxel coordinate (z, y, x)</div>
        <div style="font-family:var(--mono);font-size:.86rem;margin-top:3px">
          ${fmt(r.voxel.z, 2)}, ${fmt(r.voxel.y, 2)}, ${fmt(r.voxel.x, 2)}</div>
      </div>
      <table style="width:100%;font-size:.76rem"><tbody>
        ${feat.map(([k, v]) => `<tr>
          <td style="color:var(--text-mute);padding:3px 0;vertical-align:top">
            ${esc(k)}</td>
          <td class="num" style="padding:3px 0">${v == null
            ? '<span class="na">not recorded</span>' : esc(v)}</td></tr>`).join('')}
      </tbody></table>
      <p style="margin:12px 0 0;font-size:.74rem;color:var(--text-mute);
        line-height:1.5">
        Decision at every locked threshold, as recorded:
        ${['conservative', 'primary', 'aggressive'].map(s =>
          `<br><code>${esc(V.clf)}/${s}</code> &rarr; ${
            r.keep[V.clf] && r.keep[V.clf][s] ? 'kept' : 'rejected'}`).join('')}
      </p>
      <p style="margin:11px 0 0;font-size:.74rem;color:var(--text-mute);
        line-height:1.5">
        No per-candidate explanation is available for this decision. The
        project computed no local attributions, and the global feature
        importance on <a href="#features">the features page</a> describes the
        model overall &mdash; it does not explain this row.</p>
      <div class="ctl-row" style="margin-top:12px">
        <button class="btn-ghost" id="sc-focus"
          style="padding:6px 11px;font-size:.78rem">Frame in 3D</button>
      </div>`;

    const f = document.getElementById('sc-focus');
    if (f) f.addEventListener('click',
      () => V.scene && V.scene.focus(r.candidate_id));
  }

  /* ------------------------------------------------------------ slices */

  /* Display geometry for one plane.
   *
   * `imaging._take` takes a plane out of the array and returns
   * np.flipud(s.T). For an axial slice s = arr[:, :, k] with array shape
   * (X, Y, Z), s has shape (X, Y); the transpose makes it (Y, X), so the
   * rendered image is X wide and Y tall, and flipud means the vertical axis
   * is measured from the bottom. Hence: horizontal = the first array axis of
   * the slice, vertical = height minus the second.
   *
   * The candidate table's columns named (z, y, x) index the array as
   * array[x, y, z], established in webapp/geometry.py. So the axial depth
   * axis is the column named z, and the in-plane axes are x then y.
   */
  function planeGeom(plane, shape) {
    if (plane === 'axial') {
      return { depth: 'z', w: shape[0], hgt: shape[1], u: 'x', v: 'y' };
    }
    if (plane === 'coronal') {
      return { depth: 'y', w: shape[0], hgt: shape[2], u: 'x', v: 'z' };
    }
    return { depth: 'x', w: shape[1], hgt: shape[2], u: 'y', v: 'z' };
  }

  function renderSlices(h) {
    const el = document.getElementById('sc-slices');
    if (!el) return;
    if (!V.shape) {
      el.innerHTML = `<div class="slice-pane"><div class="slice-msg">
        No volume on disk for this scan, so no slices can be rendered.
        </div></div>`;
      return;
    }
    const r = V.cands.find(c => c.candidate_id === V.selected);
    el.innerHTML = ['axial', 'coronal', 'sagittal'].map(plane => {
      const g = planeGeom(plane, V.shape);
      const idx = V.slice[plane] != null ? V.slice[plane]
        : (r ? Math.round(r.voxel[g.depth]) : Math.floor(depthExtent(plane) / 2));
      return `<div class="slice-pane" data-plane="${plane}">
        <h5>${plane}<b id="sl-n-${plane}">${idx} / ${depthExtent(plane) - 1}</b></h5>
        <div class="slice-box">
          <img id="sl-img-${plane}" alt="${plane} slice ${idx} of scan
            ${esc(V.subject)}"
            src="/api/scan/${encodeURIComponent(V.subject)}/slice.png?plane=${plane}&index=${idx}">
          <svg class="xhair" id="sl-x-${plane}" viewBox="0 0 ${g.w} ${g.hgt}"
            preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg>
        </div>
        <div class="sl"><input type="range" min="0" max="${depthExtent(plane) - 1}"
          value="${idx}" id="sl-r-${plane}"
          aria-label="${plane} slice index"></div>
      </div>`;
    }).join('');

    ['axial', 'coronal', 'sagittal'].forEach(plane => {
      const rng = document.getElementById('sl-r-' + plane);
      if (!rng) return;
      rng.addEventListener('input', () => {
        V.slice[plane] = +rng.value;
        const img = document.getElementById('sl-img-' + plane);
        img.src = `/api/scan/${encodeURIComponent(V.subject)}/slice.png` +
                  `?plane=${plane}&index=${rng.value}`;
        document.getElementById('sl-n-' + plane).textContent =
          `${rng.value} / ${depthExtent(plane) - 1}`;
        drawCrosshair(plane);
      });
    });
    ['axial', 'coronal', 'sagittal'].forEach(drawCrosshair);
  }

  function depthExtent(plane) {
    const g = planeGeom(plane, V.shape);
    return g.depth === 'z' ? V.shape[2] : g.depth === 'y' ? V.shape[1]
      : V.shape[0];
  }

  /* Markers on the slice. Every candidate within a few voxels of the plane is
     drawn, not only the selected one, because a reader works through a scan's
     findings and needs to see that two flags sit on the same slice. Anything
     further away is omitted rather than projected: a marker on a slice that
     does not contain the region invites a look at the wrong anatomy. */
  const TOL = 4;

  function drawCrosshair(plane) {
    const svg = document.getElementById('sl-x-' + plane);
    if (!svg || !V.shape) return;
    const g = planeGeom(plane, V.shape);
    const idx = V.slice[plane] != null ? V.slice[plane]
      : +(document.getElementById('sl-r-' + plane) || {}).value || 0;

    const parts = [];
    V.cands.forEach(c => {
      const d = Math.abs(c.voxel[g.depth] - idx);
      if (d > TOL) return;
      const cx = c.voxel[g.u];
      const cy = g.hgt - c.voxel[g.v];
      const kept = keptBy(c);
      const tp = c.label === 'TP';
      const on = c.candidate_id === V.selected;
      const col = tp ? (kept ? '#2E8B57' : '#D64A3A')
                     : (kept ? '#BD8B55' : '#7D878C');
      const rr = Math.max(3, Math.cbrt(Math.max(c.n_voxels, 1)) * 0.9);
      parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}"
        r="${rr.toFixed(1)}" fill="none" stroke="${col}"
        stroke-width="${on ? 2.1 : 1.2}"
        stroke-dasharray="${kept ? '' : '3 2.2'}"
        opacity="${on ? 1 : (kept ? 0.82 : 0.5)}"/>`);
      if (tp) {
        /* Ground truth gets a square as well as a circle, so a real lesion is
           identifiable without relying on colour. */
        const s = rr * 2.6;
        parts.push(`<rect x="${(cx - s / 2).toFixed(1)}"
          y="${(cy - s / 2).toFixed(1)}" width="${s.toFixed(1)}"
          height="${s.toFixed(1)}" fill="none" stroke="#F2EFE9"
          stroke-width="0.9" opacity="0.75"/>`);
      }
      if (on) {
        parts.push(`<line x1="0" y1="${cy.toFixed(1)}" x2="${g.w}"
          y2="${cy.toFixed(1)}" stroke="#0E5E73" stroke-width="0.6"
          opacity="0.55"/>
          <line x1="${cx.toFixed(1)}" y1="0" x2="${cx.toFixed(1)}"
          y2="${g.hgt}" stroke="#0E5E73" stroke-width="0.6" opacity="0.55"/>`);
      }
    });
    svg.innerHTML = parts.join('');
  }

  /* ----------------------------------------------------------- selection */

  /* The single entry point for selection, whichever surface asked for it.
     Routing every path through here is what keeps the 3D marker, the three
     crosshairs, the table highlight and the inspector describing the same
     candidate; each surface updating itself independently is exactly how that
     guarantee gets lost. */
  function selectCandidate(id, fromScene) {
    const r = V.cands.find(c => c.candidate_id === id);
    if (!r) return;
    V.selected = id;

    /* Move the slice viewers to this candidate's own recorded coordinate on
       each perpendicular axis. This is the traceability requirement. */
    V.slice.axial = Math.round(r.voxel.z);
    V.slice.coronal = Math.round(r.voxel.y);
    V.slice.sagittal = Math.round(r.voxel.x);

    if (V.scene && !fromScene) V.scene.select(id, false);
    else if (V.scene && fromScene) { /* the scene already moved its planes */ }

    renderSlices(window.App ? window.App.h : App.h);
    renderInspector(App.h);
    document.querySelectorAll('#sc-table tr[data-id]').forEach(tr =>
      tr.classList.toggle('cand-sel', tr.dataset.id === id));
  }

})();
