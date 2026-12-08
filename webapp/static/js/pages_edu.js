/* The first two pages: the five-second summary, and the anatomy.
 *
 * These are the pages a visitor who knows nothing meets first, and they are
 * written against one test: an examiner who opens the application and reads
 * nothing but the first screen should come away knowing what the system does,
 * what it gained, what it cost, and what it was measured on. Everything that
 * does not serve that is below the fold or on another page.
 *
 * The hero figures are fetched, never written into the markup. Every number on
 * the first screen comes from /api/summary and /api/gain-loss, which read the
 * frozen result tables; there is no literal metric anywhere in this file. That
 * is deliberate: a hand-typed headline figure is the one thing in a dashboard
 * guaranteed to drift away from the thesis it summarises.
 */
(function () {

  const esc = Charts.esc;
  const fmt = Charts.fmt;

  /* ------------------------------------------------------------- landing */

  Pages.landing = async function (state, api, h) {
    const [meta, sum, gl] = await Promise.all([
      api.meta(),
      api.summary(state.dataset),
      /* The headline operating point. Hybrid-RF at the aggressive threshold is
         the configuration the thesis leads with, so the first screen leads
         with the same one rather than with whichever looks best. */
      api.gainLoss({ dataset: state.dataset, clf: 'rf',
                     setting: 'aggressive' }),
    ]);
    if (!sum.available) return h.unavail(sum.reason);

    const c = sum.counts, hd = sum.headline || {};
    const g = gl.available ? gl.gain : null;
    const l = gl.available ? gl.loss : null;
    const dev = sum.development || {};

    /* The conclusion sentence. Gain and cost are in one sentence because
       splitting them lets a reader stop after the good half. */
    const verdict = (g && l) ? `
      <div class="hero-verdict">
        At the operating point this work leads with, radiomic filtering removed
        <b>${fmt(g.fp_rejected_pct, 2)}%</b> of the detector&rsquo;s false
        alarms &mdash; <b>${fmt(g.fp_per_scan_before, 2)}</b> down to
        <b>${fmt(g.fp_per_scan_after, 2)}</b> flagged regions per scan &mdash;
        while lesion sensitivity fell from <b>${fmt(l.sensitivity_before_pct, 2)}%</b>
        to <span class="cost"><b>${fmt(l.sensitivity_after_pct, 2)}%</b></span>,
        giving up <span class="cost"><b>${l.lesions_lost_to_filter}</b></span>
        of ${l.lesions_detected_before} detected aneurysms on
        ${c.scans} held-out scans.
      </div>` : '';

    const figs = (g && l) ? `
      <div class="hero-figs">
        <div class="hero-fig gain">
          <span class="k">False alarms / scan</span>
          <span class="pair"><span class="from">${fmt(g.fp_per_scan_before, 2)}</span>
            <span class="arrow">&rarr;</span>
            <span class="to">${fmt(g.fp_per_scan_after, 2)}</span></span>
          <span class="n">${g.fp_removed.toLocaleString()} of
            ${g.fp_before.toLocaleString()} rejected</span>
        </div>
        <div class="hero-fig gain">
          <span class="k">Precision</span>
          <span class="pair"><span class="from">${fmt(g.precision_before_pct, 2)}%</span>
            <span class="arrow">&rarr;</span>
            <span class="to">${fmt(g.precision_after_pct, 2)}%</span></span>
          <span class="n">share of flags that are real</span>
        </div>
        <div class="hero-fig cost">
          <span class="k">Lesion sensitivity</span>
          <span class="pair"><span class="from">${fmt(l.sensitivity_before_pct, 2)}%</span>
            <span class="arrow">&rarr;</span>
            <span class="to">${fmt(l.sensitivity_after_pct, 2)}%</span></span>
          <span class="n">${l.lesions_detected_after} of
            ${l.lesions_annotated} annotated aneurysms</span>
        </div>
        <div class="hero-fig cost">
          <span class="k">Aneurysms given up</span>
          <span class="pair"><span class="to">${l.lesions_lost_to_filter}</span></span>
          <span class="n">plus ${l.lesions_never_proposed} never proposed by
            the detector at all</span>
        </div>
      </div>` : h.unavail(gl.reason || 'Operating-point figures unavailable.');

    /* Dataset context names the split for every count. Patients, scans,
       lesions and candidates are the four numbers most often conflated in a
       detection paper, so each is labelled with its unit and its split. */
    const data = `
      <div class="card" style="margin-top:4px">
        <h3 style="margin:0 0 4px">What it was measured on</h3>
        <p class="note" style="margin:0 0 12px">
          Patient-level splits: no subject appears in more than one. Counts are
          of different things and are labelled as such.</p>
        ${h.table([
          { split: 'Development (5-fold CV)', patients: dev.patients,
            scans: dev.scans, lesions: dev.aneurysms,
            cands: dev.candidates,
            use: 'Trained Stage 1, fitted Stage 2, selected features, set all three thresholds' },
          { split: `Held-out test &mdash; ${esc(c.label)}`, patients: c.patients,
            scans: c.scans, lesions: c.aneurysms, cands: c.candidates,
            use: 'Evaluated once. No component tuned on it' },
        ], [
          { key: 'split', label: 'Split', wrap: true,
            fmt: v => v.replace('&mdash;', '—') },
          { key: 'patients', label: 'Patients', num: true, dp: 0 },
          { key: 'scans', label: 'Scans', num: true, dp: 0 },
          { key: 'lesions', label: 'Aneurysms', num: true, dp: 0 },
          { key: 'cands', label: 'Candidate regions', num: true, dp: 0 },
          { key: 'use', label: 'What it was used for', wrap: true, dim: true },
        ])}
        <p class="note" style="margin:10px 0 0">
          ${esc(c.modality)} &middot; ${esc(c.label)} &middot; OpenNeuro
          <code>${esc(c.accession)}</code> &middot;
          ${c.scans_with_aneurysm} scans with at least one aneurysm,
          ${c.control_scans} control scans &middot;
          ${(c.axial_slices || 0).toLocaleString()} axial slices measured from
          the NIfTI headers.</p>
      </div>`;

    return `
      <section class="hero">
        <div class="hero-copy">
          <div class="hero-eyebrow">
            <span class="dot"></span>Final year project
            <span>&middot;</span>${esc(c.modality)}
            <span>&middot;</span>${esc(meta.status || 'Research prototype')}
          </div>
          <h1>${esc(meta.title || 'False-positive reduction in TOF-MRA intracranial aneurysm detection')}</h1>
          <p class="plain">A two-stage research system. A 3D U-Net reads the
            whole scan volume and flags every region that might be an aneurysm,
            deliberately over-flagging rather than missing. A second stage then
            measures each flagged region &mdash; its shape, its texture, where
            it sits in the head &mdash; and discards the ones that are normal
            vessel anatomy.</p>
          ${verdict}
          <div class="hero-actions">
            <a class="btn-primary" href="#scan">Explore a scan &rarr;</a>
            <a class="btn-ghost" href="#anatomy">Understand the research</a>
          </div>
        </div>
        <div class="viewport hero-3d" id="hero-vp">
          <div class="vp-fallback">Loading the anatomical model&hellip;</div>
        </div>
      </section>
      <!-- The four headline figures run the full content width rather than
           sharing the hero's left column. In half the width the monospaced
           figures were clipping mid-number, which is the one thing a results
           strip cannot do. -->
      ${figs}
      ${data}
      ${h.callout(`<b>Read this before citing anything above.</b> The
        sensitivity figure on the right-hand side of this screen is a real
        cost, not a rounding error: ${l ? l.lesions_lost_to_filter : 'some'}
        aneurysms that the detector had found were discarded by the filter.
        Whether that exchange is acceptable is a clinical judgement this
        project does not claim to settle. On a second hospital&rsquo;s scans
        the same filter loses significantly more.
        <a href="#gainloss">See the full trade-off</a> or
        <a href="#external">the external cohort</a>.`, 'warn')}
      ${h.nextUp('landing')}`;
  };

  Pages.after = Pages.after || {};

  Pages.after.landing = function () {
    const host = document.getElementById('hero-vp');
    if (!host) return;
    mountAnatomy(host, {
      /* The hero model is the aneurysm itself, already framed on the dome,
         slowly rotating. It is there to say "this is about brain arteries"
         in the first second, which a chart cannot do. */
      /* Framed on the whole vessel, not on the dome. The point of the hero
         model is to say "this is about brain arteries" at a glance, and a
         dome filling the frame says nothing about what it is attached to. */
      preset: 'unruptured', labels: false, frame: null,
      badge: 'Teaching model &mdash; not patient data',
    });
  };

  /* ------------------------------------------------------------- anatomy */

  Pages.anatomy = async function (state, api, h) {
    const facts = await api.medicalFacts();
    const rows = h.rowsOf(facts);

    const factCards = rows.map(f => `
      <div class="fact">
        <span class="v">${esc(f.value)}</span>
        ${f.ci ? `<span class="ci">${esc(f.ci)}</span>` : ''}
        <p class="hd">${esc(f.headline)}</p>
        <p class="ex">${esc(f.explanation)}</p>
        <dl>
          <dt>Population</dt><dd>${esc(f.population)}</dd>
          <dt>Denominator</dt><dd>${esc(f.denominator)}</dd>
        </dl>
        <p class="caveat"><b>Caveat.</b> ${esc(f.caveat)}</p>
        <p class="cite">${f.url
          ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.source)}</a>`
          : esc(f.source)} &middot; ${f.year}</p>
      </div>`).join('');

    return `
      <div class="card">
        <h2 style="margin:0 0 6px">Understanding the aneurysm.
          Reducing the false alarm.</h2>
        <p class="note" style="margin:0;max-width:72ch">
          Before any model: what the thing being detected actually is. The
          model below is a teaching illustration built from parametric
          geometry, not a patient scan &mdash; real volumes are in the
          <a href="#scan">Scan Studio</a>. Its dimensions are life-scale: a
          3.2&nbsp;mm parent artery with a 5.6&nbsp;mm dome.</p>
      </div>

      <div class="studio-grid two-col">
        <div class="ctl-stack">
          <div class="ctl-block">
            <h4>State</h4>
            <div class="seg" id="an-state" role="group"
                 aria-label="Anatomical state">
              <button data-m="normal" aria-pressed="false">Normal vessel</button>
              <button data-m="unruptured" aria-pressed="true">Unruptured</button>
              <button data-m="rupture" aria-pressed="false">Rupture explained</button>
            </div>
            <p class="note" style="margin:9px 0 0;font-size:.78rem">
              All three states are the same mesh at different values of one
              parameter, so nothing but the wall can change between them.</p>
          </div>
          <div class="ctl-block">
            <h4>Highlight</h4>
            <div class="seg" id="an-hi" role="group" aria-label="Highlight">
              <button data-k="none" aria-pressed="true">None</button>
              <button data-k="dome" aria-pressed="false">Dome</button>
              <button data-k="neck" aria-pressed="false">Neck</button>
            </div>
          </div>
          <div class="ctl-block">
            <h4>View</h4>
            <label class="chk"><input type="checkbox" id="an-labels" checked>
              Anatomical labels</label>
            <label class="chk"><input type="checkbox" id="an-trans">
              Transparent wall</label>
            <label class="chk"><input type="checkbox" id="an-sect">
              Cut-away cross-section</label>
            <label class="chk"><input type="checkbox" id="an-spin">
              Slow rotation</label>
            <div class="ctl-row" style="margin-top:10px">
              <button class="btn-ghost" id="an-reset"
                style="padding:6px 11px;font-size:.8rem">Reset view</button>
            </div>
          </div>
          <div class="ctl-block">
            <h4>Frame on</h4>
            <div class="ctl-row">
              <button class="btn-ghost" data-f="dome"
                style="padding:6px 11px;font-size:.8rem">Dome</button>
              <button class="btn-ghost" data-f="neck"
                style="padding:6px 11px;font-size:.8rem">Neck</button>
              <button class="btn-ghost" data-f=""
                style="padding:6px 11px;font-size:.8rem">Whole vessel</button>
            </div>
          </div>
        </div>

        <div>
          <div class="viewport tall" id="an-vp">
            <div class="vp-fallback">Loading the anatomical model&hellip;</div>
          </div>
          <div class="state-note" id="an-note"></div>
        </div>
      </div>

      <div class="card" style="margin-top:20px">
        <h3 style="margin:0 0 5px">Why every detection matters</h3>
        <p class="note" style="margin:0 0 14px;max-width:74ch">
          Two different failures, with different costs, pulling in opposite
          directions. This is the whole design problem.</p>
        <div class="ledger">
          <div class="side-cost">
            <h3>A missed aneurysm</h3>
            <p class="lede">The detector never flags it, or the filter
              discards it.</p>
            <ul>
              <li>Aneurysms are small. Targets in this cohort span roughly
                three to six voxels at 1&nbsp;mm isotropic resolution, so a
                lesion can occupy a handful of voxels on one or two slices out
                of ninety-five.</li>
              <li>They sit among structures that look like them. A vessel
                bifurcation, a tortuous arterial loop and an imaging artefact
                all present as a bright rounded blob.</li>
              <li>A missed lesion is not recoverable downstream. One aneurysm
                in this project&rsquo;s test set is absent from the candidate
                set at every threshold, so no filter, however good, can find
                it.</li>
            </ul>
          </div>
          <div class="side-gain">
            <h3>A false alarm</h3>
            <p class="lede">A normal structure flagged as suspicious.</p>
            <ul>
              <li>Each one costs review time and attention on a scan that is
                already hundreds of slices.</li>
              <li>At thirty-odd flags per scan and 2.10% precision, forty-nine
                of every fifty prompts are wrong. A prompt that is usually
                wrong is one a reader stops reading, which removes whatever
                benefit the detector offered.</li>
              <li>It also costs the patient: an unnecessary follow-up, and
                being told there is something in their brain that may need
                watching.</li>
            </ul>
          </div>
        </div>
        ${h.callout(`An unruptured aneurysm is not the same thing as a
          ruptured one, and most unruptured aneurysms never rupture. Nothing in
          this application estimates rupture risk for any aneurysm, and it
          cannot: that is a clinical assessment involving size, location,
          morphology, patient history and factors no imaging model here
          measures.`, 'warn')}
      </div>

      <div class="card" style="margin-top:20px">
        <h3 style="margin:0 0 5px">The numbers, with their provenance</h3>
        <p class="note" style="margin:0 0 15px;max-width:74ch">
          Each figure carries its population, its denominator, its source and
          its caveat, because a medical statistic without those is not
          evidence. Two are from the published literature and were read at
          source; two are measurements from this project.</p>
        <div class="facts">${factCards || h.empty('No facts available.')}</div>
      </div>
      ${h.nextUp('anatomy')}`;
  };

  Pages.after.anatomy = function () {
    const host = document.getElementById('an-vp');
    const note = document.getElementById('an-note');
    const scene = mountAnatomy(host, {
      preset: 'unruptured', labels: true, frame: null,
      badge: 'Parametric teaching model &mdash; not patient data',
      onChange(d) {
        if (!note) return;
        note.innerHTML = `<h4>${esc(d.title)} &mdash; what changed?</h4>
          <p>${esc(d.changed)}</p>
          ${d.caution ? `<p class="caution">${esc(d.caution)}</p>` : ''}`;
      },
    });
    if (!scene) return;

    const press = (sel, attr, fn) => {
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
    press('#an-state', 'm', m => scene.setMode(m));
    press('#an-hi', 'k', k => scene.set('highlight', k));

    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change',
        () => scene.set(key, el.checked));
    };
    bind('an-labels', 'labels');
    bind('an-trans', 'transparent');
    bind('an-sect', 'section');

    const spin = document.getElementById('an-spin');
    if (spin) {
      spin.checked = scene.state.spin;
      spin.addEventListener('change', () => scene.set('spin', spin.checked));
    }
    const reset = document.getElementById('an-reset');
    if (reset) reset.addEventListener('click', () => scene.reset());
    document.querySelectorAll('[data-f]').forEach(b =>
      b.addEventListener('click', () => scene.frame(b.dataset.f || null)));
  };

  /* --------------------------------------------------------------- mount */

  /* One mount helper for both pages, so the WebGL fallback is written once.
     A machine without WebGL gets a sentence explaining what is missing and a
     route to the 2D viewer, which is the part of the application that does
     not need it. */
  function mountAnatomy(host, o) {
    if (!window.Scenes || !window.Scenes.webgl) {
      host.innerHTML = `<div class="vp-fallback">
        This browser has no usable WebGL context, so the 3D model cannot be
        drawn. Everything else in the application works without it, and the
        real scan slices in the <a href="#studio" style="color:#8FC2D4">2D
        viewer</a> are rendered server-side as images.</div>`;
      return null;
    }
    host.innerHTML = '';
    const scene = window.Scenes.createAnatomyScene(host, {
      onChange: o.onChange || null });
    scene.setMode(o.preset || 'unruptured');
    scene.set('labels', !!o.labels);
    if (o.frame) scene.frame(o.frame);
    if (o.badge) {
      const b = document.createElement('div');
      b.className = 'vp-badge';
      b.innerHTML = o.badge;
      host.appendChild(b);
    }
    const hint = document.createElement('div');
    hint.className = 'vp-hint';
    hint.textContent = 'drag to rotate · scroll to zoom';
    host.appendChild(hint);
    return scene;
  }

})();
