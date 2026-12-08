/* Application shell: routing, data fetching, and the shared view helpers.
 *
 * A hash router rather than the History API. The application is served from a
 * single FastAPI route, so a real path would 404 on reload, and a URL that
 * cannot be refreshed or sent to a supervisor is not much of a URL.
 *
 * Every response from the API is either {available:true, ...} or
 * {available:false, reason}. The second form is rendered as a panel naming the
 * missing file and the command that produces it. That asymmetry is the whole
 * point: an empty chart and a missing results file look identical in a
 * browser and mean entirely different things, and this application is about
 * not overstating what it knows.
 */
const App = (() => {

  const esc = Charts.esc;
  const fmt = Charts.fmt;

  const state = {
    dataset: 'internal',
    meta: null,
    route: 'landing',
    cache: new Map(),
  };

  /* Sections appear in the order an examiner would read them: what the work
     is, what the data was, what came out, how it was done, what it means,
     then the machinery. */
  /* Sections in reading order, not alphabetical and not by category weight.
     A visitor who follows them top to bottom gets the argument in sequence:
     what the problem is, what the system does to a real scan, what that adds
     up to across the dataset, how it was built, and what it does not show.
     Each item carries the question it answers, which is what turns a menu
     into a path. `next` is the explicit hand-off at the foot of each page. */
  const ROUTES = [
    { group: 'Start here', items: [
      { id: 'landing', title: 'The result, in brief',
        sub: 'What the system does, what it gained and what it cost',
        q: 'What is this, in five seconds?', next: 'anatomy' },
      { id: 'anatomy', title: 'Understanding aneurysms',
        sub: 'The anatomy, in three dimensions, before any model',
        q: 'What is a brain aneurysm?', next: 'scan' },
      { id: 'overview', title: 'What this is',
        sub: 'The problem, the result, and where to go next',
        q: 'What problem does this work address?', next: 'scan' },
    ]},
    { group: 'See it work', items: [
      { id: 'scan', title: '3D Scan Studio',
        sub: 'A real volume, its real candidates, in three dimensions',
        q: 'Where are the flagged regions, and which survive?',
        next: 'gainloss' },
      { id: 'gainloss', title: 'What we gained, what we lost',
        sub: 'False alarms removed against aneurysms given up',
        q: 'What did the filter cost?', next: 'studio' },
      { id: 'studio', title: 'One scan, before and after',
        sub: 'Watch the filter remove false alarms on a real scan',
        q: 'What does the filter actually do to a scan?', next: 'comparison' },
      { id: 'comparison', title: 'Side by side',
        sub: 'The detector alone against each filter setting',
        q: 'How much does each setting change?', next: 'candidates' },
      { id: 'candidates', title: 'Every flagged region',
        sub: 'Filter and inspect each candidate and its decision',
        q: 'Can I check an individual decision?', next: 'performance' },
    ]},
    { group: 'The evidence', items: [
      { id: 'performance', title: 'Full results',
        sub: 'Every configuration at every operating point',
        q: 'What are the numbers, in full?', next: 'findings' },
      { id: 'findings', title: 'What it means',
        sub: 'The same result for a general and a research audience',
        q: 'How should these results be read?', next: 'features' },
      { id: 'features', title: 'What the filter measures',
        sub: 'The eleven features, and which ones carry the decision',
        q: 'How does the filter decide?', next: 'external' },
      { id: 'external', title: 'Does it generalise?',
        sub: 'The frozen system on a second hospital\u2019s scans',
        q: 'Does it work outside the training cohort?', next: 'workflow' },
      { id: 'workflow', title: 'Clinical workflow',
        sub: 'What is measured, what is modelled, and what is neither',
        q: 'Does this actually save anyone time?', next: 'dataset' },
    ]},
    { group: 'How it was built', items: [
      { id: 'dataset', title: 'The data',
        sub: 'Cohorts, splits and preprocessing',
        q: 'What was it trained and tested on?', next: 'methodology' },
      { id: 'methodology', title: 'The pipeline',
        sub: 'Ten stages, each checked against the filesystem',
        q: 'What was actually run?', next: 'limitations' },
    ]},
    { group: 'Review and defend', items: [
      { id: 'examiner', title: 'Examiner view',
        sub: 'Hard questions, answered from the evidence or marked unanswered',
        q: 'Can the project defend itself?', next: 'readiness' },
      { id: 'readiness', title: 'Clinical and industry readiness',
        sub: 'Nine dimensions, assessed against the project\u2019s own evidence',
        q: 'Is this close to clinical use?', next: 'limitations' },
      { id: 'limitations', title: 'What this does not show',
        sub: 'The limits, in one place',
        q: 'What cannot be concluded from this?', next: 'glossary' },
      { id: 'glossary', title: 'Glossary and question map',
        sub: 'Plain language, and each objective traced to its result',
        q: 'What do these terms mean?', next: 'exports' },
      { id: 'exports', title: 'Reports and exports',
        sub: 'Download the underlying tables',
        q: 'How do I get the data out?', next: null },
      { id: 'history', title: 'Experiment history',
        sub: 'What this build records, and what it does not',
        q: 'Is there a run log?', next: null },
    ]},
  ];

  const ALL = ROUTES.flatMap(g => g.items);

  /* ------------------------------------------------------------ fetching */

  /* Responses are cached by URL. The frozen tables do not change while the
     server runs, so a second visit to a page should be instant; switching
     dataset changes the URL and therefore misses the cache, which is correct. */
  async function get(path) {
    if (state.cache.has(path)) return state.cache.get(path);
    const p = (async () => {
      try {
        const r = await fetch(path);
        if (!r.ok) {
          return { available: false, reason:
            `The server returned ${r.status} for ${path}. If this persists, ` +
            `check the terminal running uvicorn for a traceback.` };
        }
        return await r.json();
      } catch (e) {
        return { available: false, reason:
          `Could not reach ${path}. Is the server still running? ` +
          `(${e.message})` };
      }
    })();
    state.cache.set(path, p);
    return p;
  }

  const api = {
    meta:        ()  => get('/api/meta'),
    summary:     ds  => get(`/api/summary?dataset=${ds}`),
    ops:         ds  => get(`/api/operating-points?dataset=${ds}`),
    features:    ()  => get('/api/features'),
    importance:  ()  => get('/api/feature-importance'),
    prior:       ()  => get('/api/location-prior'),
    stats:       ()  => get('/api/statistics'),
    datasets:    ()  => get('/api/datasets'),
    pipeline:    ()  => get('/api/pipeline'),
    exports:     ()  => get('/api/exports'),
    scans:       ds  => get(`/api/scans?dataset=${ds}`),
    scanInfo:    id  => get(`/api/scan/${encodeURIComponent(id)}/info`),
    candidates:  q   => get('/api/candidates?' + new URLSearchParams(q)),
    candFeatures: (id, ds) =>
      get(`/api/candidate/${encodeURIComponent(id)}/features?dataset=${ds}`),
    // Not cached: the overlay changes with every slice the user scrubs to,
    // and caching that would fill memory with single-use responses.
    medicalFacts: () => get('/api/medical-facts'),
    glossary:     () => get('/api/glossary'),
    examiner:     () => get('/api/examiner'),
    readiness:    () => get('/api/readiness'),
    gainLoss:     q  => get('/api/gain-loss?' + new URLSearchParams(q)),
    /* Geometry is cached like everything else: a point cloud for one scan is
       ~150 kB and does not change, so revisiting a scan should not refetch
       it. Switching operating point does not touch this at all — the
       decisions are already in the payload. */
    scanGeometry: id => get(`/api/scan/${encodeURIComponent(id)}/geometry`),
    scanTrace:    id => get(`/api/scan/${encodeURIComponent(id)}/trace`),
    scanCands:    id => get(`/api/scan/${encodeURIComponent(id)}/candidates`),
    overlays: (id, plane, index) => fetch(
      `/api/scan/${encodeURIComponent(id)}/overlays?plane=${plane}&index=${index}`
    ).then(r => r.json()).catch(e => ({ available: false, reason: e.message })),
  };

  /* ------------------------------------------------------------ helpers */

  const h = {
    /* An absence, rendered as itself. Takes the API's own reason text so the
       panel names the file and the command rather than saying "no data". */
    unavail(reason) {
      return `<div class="unavail"><b>Not available.</b> ${esc(reason || 'No reason given.')}</div>`;
    },
    loading(what) {
      return `<div class="loading">Loading ${esc(what || 'data')}</div>`;
    },
    empty(msg) {
      return `<div class="empty">${esc(msg)}</div>`;
    },
    /* A metric card. The unit tag is above the figure because patient, scan
       and slice counts are the three things most often conflated, and the
       label is what a reader skims past. */
    kpi({ unit, value, label, delta, deltaDir }) {
      const d = delta
        ? `<span class="delta ${deltaDir || 'flat'}">${esc(delta)}</span>` : '';
      return `<div class="card kpi">
        ${unit ? `<span class="unit">${esc(unit)}</span>` : ''}
        <span class="val">${value == null ? '<span class="na">n/a</span>' : esc(value)}</span>
        <span class="lab">${esc(label)}</span>${d}</div>`;
    },
    /* A table from records. `cols` entries are
       {key, label, num, dp, wrap, dim, fmt, blankIf}. A null cell renders as
       an italic "not applicable" rather than as 0 or an empty gap, because
       those read as a measured zero. */
    table(rows, cols, opts = {}) {
      if (!rows || !rows.length) return h.empty(opts.emptyMsg || 'No rows.');
      const head = cols.map(c =>
        `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('');
      const body = rows.map(r => {
        const cls = opts.rowClass ? opts.rowClass(r) : '';
        const tds = cols.map(c => {
          let v = r[c.key];
          if (c.blankIf && c.blankIf(r)) v = null;
          let txt;
          if (v == null || v === '') {
            txt = `<span class="na">${esc(c.naText || 'not applicable')}</span>`;
          } else if (c.fmt) {
            txt = esc(c.fmt(v, r));
          } else if (c.num) {
            txt = esc(fmt(+v, c.dp));
          } else {
            txt = esc(v);
          }
          const k = [c.num ? 'num' : '', c.wrap ? 'wrap' : '',
                     c.dim ? 'dim' : ''].filter(Boolean).join(' ');
          return `<td class="${k}">${txt}</td>`;
        }).join('');
        return `<tr class="${esc(cls)}">${tds}</tr>`;
      }).join('');
      return `<div class="tbl-wrap"><table><thead><tr>${head}</tr></thead>
        <tbody>${body}</tbody></table></div>`;
    },
    /* Progressive disclosure. The heavy pages put their headline and their
       charts in front of the reader and fold the full tables away behind
       this, so first paint is something a newcomer can act on rather than
       everything the page knows. */
    details(summary, bodyHtml, open) {
      return `<details class="disclose"${open ? ' open' : ''}>
        <summary>${esc(summary)}</summary>
        <div class="body">${bodyHtml}</div></details>`;
    },
    /* Provenance blocks. Published figures and ours never share a register. */
    published(html) {
      return `<div class="src pub"><span class="tag">Published study</span>
        <div>${html}</div></div>`;
    },
    ours(html) {
      return `<div class="src own"><span class="tag">This work</span>
        <div>${html}</div></div>`;
    },
    callout(html, kind) {
      return `<div class="callout${kind ? ' ' + kind : ''}">${html}</div>`;
    },
    glossary(pairs) {
      return pairs.map(([t, d]) =>
        `<div class="gl"><div class="t">${esc(t)}</div>
         <div class="d">${d}</div></div>`).join('');
    },
    /* Signed change against a reference, with the sense of "better" made
       explicit. For false positives per scan, down is good. */
    signed(value, ref, { lowerBetter = false, unit = '', dp = 2 } = {}) {
      if (value == null || ref == null || !isFinite(value) || !isFinite(ref)) {
        return { text: null, dir: 'flat' };
      }
      const d = value - ref;
      const good = lowerBetter ? d < 0 : d > 0;
      return {
        text: `${d >= 0 ? '+' : ''}${d.toFixed(dp)}${unit} vs baseline`,
        dir: Math.abs(d) < 1e-9 ? 'flat' : good ? 'up' : 'down',
      };
    },
    rowsOf(resp) { return (resp && resp.available && resp.rows) || []; },

    /* The exit. Every page previously ended as a cul-de-sac, which is the
       main reason the application could not be explored unaided. */
    nextUp(id) {
      const here = ALL.find(r => r.id === id);
      if (!here || !here.next) return '';
      const to = ALL.find(r => r.id === here.next);
      if (!to) return '';
      return `<div class="nextup"><span class="lab">Next</span>
        <a href="#${to.id}">${esc(to.title)}</a>
        <span class="note" style="margin:0">${esc(to.q)}</span></div>`;
    },

    /* Marks an element to be counted up on reveal. The number is written
       into the markup as well, so a reader with scripting restrictions or
       reduced motion still sees the value rather than a zero. */
    countUp(value, dp = 0, suffix = '') {
      const v = Number(value);
      if (!isFinite(v)) return '<span class="na">n/a</span>';
      return `<span class="count" data-to="${v}" data-dp="${dp}" ` +
             `data-suffix="${esc(suffix)}">${v.toFixed(dp)}${esc(suffix)}</span>`;
    },
  };

  /* ------------------------------------------------------------ routing */

  function renderNav() {
    let n = 0;
    document.getElementById('nav').innerHTML = ROUTES.map(g =>
      `<div class="nav-group">${esc(g.group)}</div>` +
      g.items.map(it => {
        n += 1;
        return `<a href="#${it.id}"${state.route === it.id ? ' aria-current="page"' : ''}>` +
               `<span class="step-n">${n}</span>${esc(it.title)}</a>`;
      }).join('')
    ).join('');
  }

  function routeFromHash() {
    const id = (location.hash || '').replace(/^#/, '');
    return ALL.some(r => r.id === id) ? id : 'landing';
  }

  async function render() {
    const id = state.route;
    const route = ALL.find(r => r.id === id);
    document.getElementById('page-title').textContent = route.title;
    document.getElementById('page-sub').textContent = route.sub;
    renderNav();

    const view = document.getElementById('view');
    /* Tear down any WebGL scene the outgoing page left running before its
       canvas is detached. See the note in 3d/bootstrap.js: a scene whose host
       has been removed keeps animating, leaks its context, and eventually
       throws from inside three.js when it measures a zero-width element. */
    if (window.Scenes && window.Scenes.disposeAll) window.Scenes.disposeAll();
    view.innerHTML = h.loading(route.title.toLowerCase());

    const fn = Pages[id];
    if (!fn) {
      view.innerHTML = h.unavail(`No renderer is registered for '${id}'.`);
      return;
    }
    try {
      view.innerHTML = await fn(state, api, h);
      // Pages that need event wiring expose an `after` hook of the same name.
      if (Pages.after && Pages.after[id]) Pages.after[id](state, api, h);
    } catch (e) {
      // A thrown error in one page should not blank the shell and leave no
      // trace. Show it, and keep the console copy for the stack.
      console.error(e);
      view.innerHTML = h.unavail(
        `This page failed to render: ${e.message}. The full stack is in the ` +
        `browser console.`);
    }
    // Re-trigger the entrance animation. Removing and re-adding the class in
    // the same frame does nothing, so force a reflow between the two.
    view.classList.remove('enter');
    void view.offsetWidth;
    view.classList.add('enter');
    animateCounts(view);
    view.scrollIntoView({ block: 'start' });
  }

  /* Count a figure up to its value on first reveal.
   *
   * The point is not decoration: it marks which numbers are new after a
   * navigation, on a page where several figures sit together and a reader
   * cannot otherwise tell what changed. Honours reduced-motion by writing
   * the final value immediately. */
  function animateCounts(root) {
    const reduced = window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelectorAll('.count').forEach(el => {
      const to = parseFloat(el.dataset.to);
      const dp = parseInt(el.dataset.dp || '0', 10);
      const suffix = el.dataset.suffix || '';
      if (!isFinite(to)) return;
      if (reduced) { el.textContent = to.toFixed(dp) + suffix; return; }
      const dur = 620;
      const t0 = performance.now();
      function step(now) {
        const p = Math.min(1, (now - t0) / dur);
        // Ease-out cubic: fast first, settling on the value rather than
        // arriving at a constant rate, which reads as mechanical.
        const e = 1 - Math.pow(1 - p, 3);
        el.textContent = (to * e).toFixed(dp) + suffix;
        if (p < 1) requestAnimationFrame(step);
        else el.textContent = to.toFixed(dp) + suffix;
      }
      requestAnimationFrame(step);
    });
  }

  function onHashChange() {
    state.route = routeFromHash();
    render();
  }

  /* ------------------------------------------------------------ start */

  async function start() {
    const meta = await api.meta();
    state.meta = meta;

    if (meta.available) {
      document.getElementById('pill-modality').textContent = meta.modality;
      document.getElementById('pill-status').textContent = meta.status;
      document.getElementById('disclaimer').textContent = meta.disclaimer;

      const sel = document.getElementById('dataset');
      sel.innerHTML = (meta.datasets || []).map(d =>
        `<option value="${esc(d.key)}">${esc(d.label)}</option>`).join('');
      sel.value = state.dataset;
      sel.addEventListener('change', () => {
        state.dataset = sel.value;
        render();
      });

      const missing = (meta.models || []).filter(m => !m.present);
      document.getElementById('model-status').innerHTML = missing.length
        ? `<span class="badge b-warn">${missing.length} model artefact${missing.length > 1 ? 's' : ''} missing</span>`
        : `<span class="badge b-ok">All model artefacts present</span>`;
    } else {
      document.getElementById('model-status').textContent =
        'Could not reach the API.';
    }

    window.addEventListener('hashchange', onHashChange);
    state.route = routeFromHash();
    await render();
  }

  return { start, state, h, ROUTES, ALL };
})();
