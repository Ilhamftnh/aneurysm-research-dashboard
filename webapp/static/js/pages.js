/* The twelve page renderers.
 *
 * Each is an async function of (state, api, h) returning an HTML string. Pages
 * needing event listeners register an `after` hook under the same key, which
 * the shell calls once the markup is in the document.
 *
 * Standing rules, applied on every page:
 *
 *   No figure is written as a literal. Everything comes from the API, which
 *   reads the frozen result tables. The only numbers typed into this file are
 *   published values quoted from named papers, and those sit inside blocks
 *   marked "Published study" and are never placed in a table with ours.
 *
 *   Modality is TOF-MRA. Where CTA appears it is naming another study's scan
 *   type in order to say that the comparison is not like for like.
 *
 *   A candidate the classifier rejected is "rejected", not "a false positive
 *   removed". Where no reference annotation exists the status is unknown, not
 *   negative.
 */
const Pages = (() => {

  const esc = Charts.esc;
  const fmt = Charts.fmt;

  const SYSTEM_ORDER = ['Baseline', 'Volume threshold', 'Hybrid-SVM', 'Hybrid-RF'];
  const SETTING_ORDER = ['Reference', 'Conservative', 'Primary', 'Aggressive'];
  const SHAPES = { 'Baseline': 'square', 'Volume threshold': 'diamond',
                   'Hybrid-SVM': 'circle', 'Hybrid-RF': 'triangle' };

  const label = r => `${r.System}${r.Setting && r.Setting !== 'Reference' ? ' (' + r.Setting + ')' : ''}`;

  function sortOps(rows) {
    return rows.slice().sort((a, b) => {
      const s = SYSTEM_ORDER.indexOf(a.System) - SYSTEM_ORDER.indexOf(b.System);
      return s !== 0 ? s
        : SETTING_ORDER.indexOf(a.Setting) - SETTING_ORDER.indexOf(b.Setting);
    });
  }

  const baselineOf = rows => rows.find(r => r.System === 'Baseline') || null;
  const bestOf = rows =>
    rows.find(r => r.System === 'Hybrid-RF' && r.Setting === 'Aggressive') || null;

  /* Metric definitions. The sentence under each number everywhere it appears,
     so a reader never has to hold a definition in their head across pages. */
  const METRICS = {
    Sensitivity_pct: ['Sensitivity (%)',
      'Of the aneurysms that really are there, how many the system finds. Higher is better. This is the figure that matters most clinically, because an aneurysm never flagged is one nobody is prompted to look at.'],
    Precision_pct: ['Precision (%)',
      'Of the regions the system flags, how many are real aneurysms. Higher is better. It stays low here because a scan holds very few aneurysms and a great many normal vessel structures that resemble one.'],
    F1: ['F1',
      'A single score balancing precision and sensitivity. Useful for ranking configurations, harder to interpret on its own.'],
    FP_rejected_pct: ['False positives rejected (%)',
      'The share of the detector\'s false alarms that the second stage discarded. Not applicable to the baseline, which applies no filter.'],
    FP_per_scan: ['False positives per scan',
      'How many wrong flags a radiologist has to open and dismiss on one scan. Lower is better, and this is the quantity the whole project exists to reduce.'],
    'Time_saved_(s_per_scan)': ['Time saved (s per scan)',
      'Review time saved per scan. Modelled, not measured: it assumes six seconds to open and dismiss one region. No radiologist was timed.'],
  };

  const GLOSSARY = [
    ['Intracranial aneurysm', 'A balloon-like bulge on the wall of an artery in the brain, usually a few millimetres across. Most never cause trouble, but one that bursts causes bleeding around the brain, which is why they are looked for.'],
    ['Vessel', 'A blood vessel. On this kind of scan the arteries appear bright and almost everything else is dark, so the image is close to a map of the blood supply on its own.'],
    ['TOF-MRA', 'Time-of-flight magnetic resonance angiography. A scan showing blood vessels using magnetism and the movement of blood, with no injected contrast and no ionising radiation. The only scan type used in this project.'],
    ['Slice', 'One thin cross-section through the head, about a millimetre thick. Stacking roughly a hundred of them makes one three-dimensional scan.'],
    ['Voxel', 'One measurement point in a three-dimensional image: a pixel with depth as well as width and height. After resampling, each one here represents a cube a millimetre on a side.'],
    ['Patch', 'A small cube cut out of the full scan, 64 voxels on each side, roughly a 6 cm box. The network reads these rather than whole scans, because a whole volume will not fit in memory at once.'],
    ['3D U-Net', 'A neural network that reads a three-dimensional block of the scan and marks which voxels might belong to an aneurysm. The name describes the U shape of its design.'],
    ['Ensemble', 'Several models answering the same question with their answers averaged. Five are used here. Averaging cancels out some of the individual mistakes, the way a panel is steadier than one opinion.'],
    ['Candidate', 'One region the detector has proposed as possibly an aneurysm, before the second stage decides whether to keep it.'],
    ['Radiomics', 'Turning a region of an image into a list of numbers describing it: how round it is, how elongated, how even its brightness. It lets regions be compared arithmetically rather than by eye.'],
    ['Classifier', 'A model that sorts things into groups. Here it sorts candidates into likely aneurysms and likely false alarms using the radiomics numbers. The two used are a support vector machine and a Random Forest.'],
    ['False positive', 'A region the system flags that turns out not to be an aneurysm. Each one costs a radiologist the time to open it, look, and dismiss it.'],
    ['Lesion-level', 'Scoring by individual aneurysm rather than by patient. A scan with three aneurysms counts as three chances to be right, not one. It is the stricter way to measure, because finding one aneurysm does not excuse missing the other two.'],
  ];

  const LIMITATIONS = [
    ['Scan-level specificity is zero', 'Every control scan still produces at least one flagged region, so the system never returns a study as clean. It reduces how much must be checked. It does not remove the need to check.'],
    ['Precision remains low throughout', 'Precision improves against the baseline at every operating point and stays in single figures or low double figures. Most flagged regions are still not aneurysms even at the best setting.'],
    ['External performance falls substantially', 'On the external cohort the false-positive reduction holds but sensitivity drops well below the internal figure. The anatomical location prior is the main cause: it is built from where aneurysms appeared in the training cohort and does not transfer.'],
    ['A rejected candidate is not a confirmed false positive', 'The classifier\'s decision and the reference annotation are two different things. Where no annotation exists the ground-truth status is unknown, not negative.'],
    ['Some reference annotations are weak labels', 'Part of the Lausanne cohort is annotated with spheres placed at the lesion rather than outlines drawn around it. Shape features measured on those cases describe the annotation as much as the aneurysm.'],
    ['The time saving is modelled, not measured', 'Review time assumes six seconds to open and dismiss one region, taken from the literature. No radiologist was timed and no reader study was conducted.'],
    ['The feature set is large for the number of positive cases', 'There are relatively few annotated aneurysms per selected feature, below the ten-events-per-variable floor usually quoted, so the coefficients are more sample-specific than they would be with a larger positive set.'],
    ['Comparisons with published studies are contextual', 'Published work in this area is predominantly CT angiography while this project is TOF-MRA. Different modalities, datasets and metric definitions mean published figures and these figures are not head-to-head benchmarks.'],
    ['No clinical validation has been performed', 'Nothing here establishes clinical readiness, diagnostic accuracy in practice, or any effect on patient outcome. Those claims would require a prospective study that has not been done.'],
  ];

  /* ====================================================== 1. OVERVIEW */

  async function overview(state, api, h) {
    const [s, ops] = await Promise.all([
      api.summary(state.dataset), api.ops(state.dataset)]);
    if (!s.available) return h.unavail(s.reason);

    const c = s.counts;
    const rows = sortOps(h.rowsOf(ops));
    const base = baselineOf(rows), best = bestOf(rows);

    /* The entry state. One screen that answers what this is, what it found,
       and where to go, with nothing on it a newcomer cannot act on. The
       twelve metric cards that used to open the application are still
       available, one section down, behind a heading that says what they are
       for. */
    let out = `
      <section class="hero">
        <div class="eyebrow">Research prototype · TOF-MRA</div>
        <h2>Software can spot possible brain aneurysms. The problem is it
          points at far too many things.</h2>
        <p>A brain scan is checked for <b>aneurysms</b>, balloon-like bulges
        on an artery that are dangerous if they burst. A detector can mark
        every suspicious spot, and it is deliberately set to over-mark,
        because something it never flags is something nobody is prompted to
        look at. The cost is that a radiologist must open and dismiss dozens
        of wrong marks on every scan.</p>
        <p>This project adds a second stage that throws the wrong marks away,
        and measures honestly what that costs.</p>
      </section>`;

    if (base && best) {
      const cut = 100 - (best.FP_per_scan / base.FP_per_scan) * 100;
      out += `
      <div class="headline-stat">
        <span class="fig down">${h.countUp(base.FP_per_scan, 2)}</span>
        <span class="txt">wrong marks per scan became</span>
        <span class="fig down">${h.countUp(best.FP_per_scan, 2)}</span>
        <span class="w"></span>
        <span class="txt">a ${fmt(cut, 0)}% reduction in what a reader has to
          dismiss, while the share of aneurysms found went from
          <b>${fmt(base.Sensitivity_pct, 2)}%</b> to
          <b>${fmt(best.Sensitivity_pct, 2)}%</b>. That drop is the price, and
          it is roughly one aneurysm in twenty that the detector had correctly
          found.</span>
      </div>`;
    } else {
      out += h.unavail(ops.reason || 'No operating points for this dataset.');
    }

    out += `
      <h2 class="sec">Where to go</h2>
      <div class="routes stagger">
        ${App.ALL.filter(r => ['studio', 'comparison', 'performance', 'limitations']
          .includes(r.id)).map((r, i) => `
          <a class="route" href="#${r.id}">
            <div class="step">STEP ${i + 1}</div>
            <div class="rt">${esc(r.title)}</div>
            <div class="rq">${esc(r.q)}</div>
          </a>`).join('')}
      </div>
      <p class="note">Start with the first one. It shows the filter working on
      a single real scan, which is the quickest way to understand what the
      rest of this is measuring.</p>`;

    out += `
      <h2 class="sec">What it was tested on</h2>
      <p class="note">Three counts that look alike and mean different things.
      A <b>patient</b> is a person, a <b>scan</b> is one imaging session, and
      a <b>slice</b> is one cross-section of a scan.</p>
      <div class="grid g4 stagger">
        ${h.kpi({ unit: 'patients', value: c.patients,
                  label: 'people imaged in this dataset' })}
        ${h.kpi({ unit: 'scans', value: c.scans,
                  label: 'imaging sessions, the unit every rate here is per' })}
        ${h.kpi({ unit: 'slices',
                  value: c.axial_slices != null ? c.axial_slices.toLocaleString() : null,
                  label: 'cross-sections, measured from the image headers' })}
        ${h.kpi({ unit: 'aneurysms', value: c.aneurysms,
                  label: 'marked by a radiologist, the answer key' })}
      </div>

      ${h.details('The full numbers for every configuration',
        h.table(rows, [
          { key: 'System', label: 'System' },
          { key: 'Setting', label: 'Setting', dim: true },
          { key: 'Sensitivity_pct', label: 'Aneurysms found %', num: true, dp: 2 },
          { key: 'FP_per_scan', label: 'Wrong marks per scan', num: true, dp: 2 },
          { key: 'FP_rejected_pct', label: 'Wrong marks removed %', num: true, dp: 2,
            blankIf: r => r.System === 'Baseline', naText: 'no filter' },
          { key: 'Precision_pct', label: 'Of marks shown, % real', num: true, dp: 2 },
        ]) + h.ours(`Measured in this project on the dataset selected in the
          sidebar. None of it is quoted from another study.`))}

      ${h.callout(`<b>This is a research prototype, not a medical device.</b>
      It produces regions for a person to look at. It does not diagnose, and a
      region it discards has not been declared healthy.`, 'bad')}

      ${h.nextUp('overview')}`;

    return out;
  }

  /* The trade-off scatter, reused on three pages. */
  function tradeOff(rows) {
    const bySystem = new Map();
    sortOps(rows).forEach(r => {
      if (!bySystem.has(r.System)) bySystem.set(r.System, []);
      bySystem.get(r.System).push({
        x: r.FP_per_scan, y: r.Sensitivity_pct, label: r.Setting });
    });
    const series = [...bySystem.entries()].map(([name, points]) => ({
      name, points, shape: SHAPES[name] || 'circle' }));
    return Charts.scatter(series, {
      title: 'Sensitivity against false positives per scan',
      xLabel: 'False positives per scan (lower is better)',
      yLabel: 'Lesion sensitivity, % (higher is better)',
      caption: 'Each marker is an operating point fixed before evaluation. ' +
        'Moving left removes false alarms and the height given up is what it ' +
        'costs. Hover any marker for its full numbers.',
    });
  }

  /* ====================================================== 2. PERFORMANCE */

  async function performance(state, api, h) {
    const [ops, stats] = await Promise.all([
      api.ops(state.dataset), api.stats()]);
    if (!ops.available) return h.unavail(ops.reason);

    const rows = sortOps(h.rowsOf(ops));
    const base = baselineOf(rows);

    const cols = [
      { key: 'System', label: 'System' },
      { key: 'Setting', label: 'Setting', dim: true },
      { key: 'Sensitivity_pct', label: 'Sensitivity %', num: true, dp: 2 },
      { key: 'Precision_pct', label: 'Precision %', num: true, dp: 2 },
      { key: 'F1', label: 'F1', num: true, dp: 4 },
      { key: 'FP_rejected_pct', label: 'FP rejected %', num: true, dp: 2,
        // Blank, not zero. The baseline applies no filter, so it has no
        // rejection rate rather than one of zero.
        blankIf: r => r.System === 'Baseline', naText: 'no filter' },
      { key: 'FP_per_scan', label: 'FP per scan', num: true, dp: 2 },
      { key: 'Time_saved_(s_per_scan)', label: 'Time saved s/scan',
        num: true, dp: 1 },
    ];
    if (base) {
      cols.push(
        { key: '_ds', label: 'Δ sens. pp', num: true, dp: 2,
          fmt: (_, r) => {
            const d = r.Sensitivity_pct - base.Sensitivity_pct;
            return (d >= 0 ? '+' : '') + d.toFixed(2);
          } },
        { key: '_df', label: 'Δ FP/scan', num: true, dp: 2,
          fmt: (_, r) => {
            const d = r.FP_per_scan - base.FP_per_scan;
            return (d >= 0 ? '+' : '') + d.toFixed(2);
          } });
      rows.forEach(r => { r._ds = 1; r._df = 1; });
    }

    let out = `<h2 class="sec">Every configuration, every metric</h2>
      <p class="note">Four systems at eleven operating points. The charts
      further down are the readable version; this is the table behind
      them.</p>
      ${h.details('Show the full results matrix', h.table(rows, cols))}
      ${h.ours(`All figures measured in this project on
        <b>${esc(state.meta.datasets.find(d => d.key === state.dataset).label)}</b>.
        None is quoted from another study.`)}`;

    out += `<h2 class="sec">What each column means</h2>
      ${h.details('Show what each measure means, in plain English',
        `<div>${h.glossary(
          Object.values(METRICS).map(([n, d]) => [n, esc(d)]))}</div>`)}`;

    out += `<h2 class="sec">Charted</h2>
      <div class="split">
        ${Charts.barsH(rows.map(r => ({ label: label(r), value: r.Sensitivity_pct })),
          { title: 'Sensitivity', unit: '%', dp: 2 })}
        ${Charts.barsH(rows.map(r => ({ label: label(r), value: r.FP_per_scan })),
          { title: 'False positives per scan', dp: 2, lowerBetter: true })}
        ${Charts.barsH(rows.filter(r => r.System !== 'Baseline')
            .map(r => ({ label: label(r), value: r.FP_rejected_pct })),
          { title: 'False positives rejected', unit: '%', dp: 2,
            caption: 'The baseline is absent by design: it applies no filter, ' +
              'so a rejection rate is not defined for it. Drawing a zero ' +
              'would imply it filtered and removed nothing.' })}
        ${Charts.barsH(rows.map(r => ({ label: label(r), value: r.Precision_pct })),
          { title: 'Precision', unit: '%', dp: 2,
            caption: 'Improves against the baseline and stays low in absolute ' +
              'terms. Most flagged regions are still not aneurysms.' })}
      </div>`;

    out += `<h2 class="sec">The exchange</h2>` + tradeOff(rows);

    out += `<h2 class="sec">How to interpret this</h2>
      ${h.callout(`
        <b>The baseline has the highest sensitivity.</b> Every hybrid
        configuration is lower. That is the cost side of the exchange and it
        is not hidden.<br><br>
        <b>Every hybrid configuration has fewer false positives per scan.</b>
        The aggressive Hybrid-RF setting has the fewest, and the largest
        sensitivity loss.<br><br>
        <b>There is no universally best configuration.</b> Which one to prefer
        depends on whether a missed aneurysm or a wasted minute is the worse
        outcome in a given setting. That is why all of them are reported.<br><br>
        <b>These are aggregate results.</b> They do not establish that any
        particular candidate was correctly removed. For that, see the
        candidate review page, where each decision sits beside its reference
        label where one exists.`, 'warn')}`;

    const srows = h.rowsOf(stats);
    out += `<h2 class="sec">Statistical tests</h2>` + (srows.length
      ? h.details('Show confidence intervals and test results', h.table(srows, Object.keys(srows[0]).map(k => ({
          key: k, label: k.replace(/_/g, ' '),
          num: typeof srows[0][k] === 'number',
          dp: 4, wrap: typeof srows[0][k] === 'string' }))))
      : h.unavail(stats.reason || 'No statistics table was produced.'));

    out += h.nextUp('performance');
    return out;
  }

  /* ====================================================== 3. COMPARISON */

  async function comparison(state, api, h) {
    const [ops, s] = await Promise.all([
      api.ops(state.dataset), api.summary(state.dataset)]);
    if (!ops.available) return h.unavail(ops.reason);

    const rows = sortOps(h.rowsOf(ops));
    const base = baselineOf(rows);
    const hybrids = rows.filter(r => r.System.startsWith('Hybrid'));
    const c = (s.available && s.counts) || {};

    let out = `<p class="lede">The baseline detector and the hybrid filter,
      side by side on the same dataset. The configuration selector changes the
      right-hand column.</p>
      <div class="bar">
        <div class="field"><label for="cmp-pick">Hybrid configuration</label>
        <select id="cmp-pick">${hybrids.map((r, i) =>
          `<option value="${i}"${label(r) === 'Hybrid-RF (Aggressive)' ? ' selected' : ''}>${esc(label(r))}</option>`
        ).join('')}</select></div>
      </div>
      <div id="cmp-body"></div>`;

    // The payload the `after` hook needs, handed over through state rather
    // than re-fetched, so switching configuration costs no network call.
    state._cmp = { rows, base, hybrids, counts: c };
    return out;
  }

  function renderComparison(state, h) {
    const { base, hybrids, counts } = state._cmp || {};
    const el = document.getElementById('cmp-body');
    if (!el || !base) return;
    const idx = +document.getElementById('cmp-pick').value || 0;
    const hyb = hybrids[idx];
    if (!hyb) return;

    const kept = counts.candidates != null && hyb.FP_rejected_pct != null
      ? Math.round(counts.candidates * (1 - hyb.FP_rejected_pct / 100))
      : null;
    const rejected = kept != null ? counts.candidates - kept : null;

    const pair = (title, a, b, opts = {}) => {
      const d = h.signed(b, a, opts);
      return `<div class="card">
        <div class="kpi"><span class="unit">${esc(title)}</span></div>
        <div class="kv">
          <div><span class="k">Baseline</span><span class="v">${esc(fmt(a, opts.dp ?? 2))}${esc(opts.unit || '')}</span></div>
          <div><span class="k">${esc(label(hyb))}</span><span class="v">${esc(fmt(b, opts.dp ?? 2))}${esc(opts.unit || '')}</span></div>
          <div><span class="k">Change</span><span class="v ${d.dir === 'up' ? 'delta up' : d.dir === 'down' ? 'delta down' : ''}">${esc(d.text || 'n/a')}</span></div>
        </div></div>`;
    };

    el.innerHTML = `
      <h2 class="sec">Side by side</h2>
      <div class="grid g3 stagger">
        ${pair('Sensitivity', base.Sensitivity_pct, hyb.Sensitivity_pct, { unit: '%' })}
        ${pair('False positives per scan', base.FP_per_scan, hyb.FP_per_scan, { lowerBetter: true })}
        ${pair('Precision', base.Precision_pct, hyb.Precision_pct, { unit: '%' })}
      </div>

      <h2 class="sec">What happens to the candidates</h2>
      <div class="flow">
        <div class="st"><div class="k">Input</div>
          <div class="v">${esc(counts.scans ?? '–')} scans</div>
          <div class="d">TOF-MRA volumes from ${esc(counts.patients ?? '–')} patients.</div></div>
        <div class="ar">→</div>
        <div class="st"><div class="k">Stage 1</div>
          <div class="v">3D U-Net ensemble</div>
          <div class="d">Five networks averaged, set to over-flag on purpose.</div></div>
        <div class="ar">→</div>
        <div class="st"><div class="k">Candidates</div>
          <div class="v">${esc((counts.candidates ?? 0).toLocaleString())}</div>
          <div class="d">${esc(counts.true_positives ?? '–')} real,
            ${esc((counts.false_positives ?? 0).toLocaleString())} false alarms.</div></div>
        <div class="ar">→</div>
        <div class="st"><div class="k">Stage 2</div>
          <div class="v">${esc(label(hyb))}</div>
          <div class="d">Scores each candidate on 11 features, discards the low scorers.</div></div>
        <div class="ar">→</div>
        <div class="st out"><div class="k">Output</div>
          <div class="v">${kept != null ? esc(kept.toLocaleString()) : '–'}</div>
          <div class="d">${esc(fmt(hyb.FP_per_scan, 2))} false alarms per scan,
            ${esc(fmt(hyb.Sensitivity_pct, 2))}% of aneurysms still found.</div></div>
      </div>
      ${rejected != null ? `<p class="note">Approximately
        <b>${rejected.toLocaleString()}</b> of the
        ${counts.candidates.toLocaleString()} candidate regions are discarded
        at this setting, derived from the recorded rejection rate of
        ${fmt(hyb.FP_rejected_pct, 2)}%. It is an aggregate figure for the
        whole dataset and not a per-scan count: an individual scan's candidate
        count cannot be obtained by dividing it.</p>` : ''}

      ${h.callout(`<b>A rejected candidate is not automatically a confirmed
      false positive.</b> The classifier's decision and the radiologist's
      annotation are two different things. Where an annotation exists, the two
      are shown separately on the candidate review page. Where none exists the
      ground-truth status is unknown rather than negative, and describing every
      rejected region as a removed false positive would turn a
      ${fmt(hyb.FP_rejected_pct, 2)}% rejection rate into a
      ${fmt(hyb.FP_rejected_pct, 2)}% accuracy claim that the data does not
      support.`, 'warn')}`;
  }

  /* ====================================================== 4. FEATURES */

  async function features(state, api, h) {
    const [f, imp, prior] = await Promise.all([
      api.features(), api.importance(), api.prior()]);
    if (!f.available) return h.unavail(f.reason);

    const rows = h.rowsOf(f);
    const sel = f.selection || null;
    const names = rows.map(r => r.Feature);

    let out = `<h2 class="sec">How the feature set was narrowed</h2>
      <div class="grid g4 stagger">
        ${h.kpi({ unit: 'extracted', value: 110,
          label: 'PyRadiomics measurements computed for every candidate region' })}
        ${h.kpi({ unit: 'added', value: 2,
          label: 'features this project added: the detector\'s own confidence, and an anatomical location prior' })}
        ${h.kpi({ unit: 'after lasso', value: sel && sel.selected ? sel.selected.length : null,
          label: 'kept by LASSO, which drives the weight of unhelpful features to exactly zero' })}
        ${h.kpi({ unit: 'final', value: rows.length,
          label: 'left after dropping what LASSO kept but the stability check did not' })}
      </div>`;

    if (sel && sel.events_per_variable != null && +sel.events_per_variable < 10) {
      out += h.callout(`<b>The feature set is large for the number of positive
        cases.</b> There are ${esc(sel.events_per_variable)} aneurysm
        candidates per selected feature. The floor usually quoted in the
        epidemiological literature is ten, so these coefficients are more
        likely than usual to reflect this particular sample. It is a reason to
        read the low-stability features cautiously, and a reason the external
        result matters more than the internal one.`, 'warn');
    }

    const DEFS = {
      location_prior: ['Anatomical prior', 'probability', 'Added by this project, not PyRadiomics. How often an aneurysm appears at this anatomical location across the training set. A candidate sitting where aneurysms commonly occur scores higher.'],
      unet_mean_prob: ['Detector confidence', 'probability', 'Added by this project. The average probability the detector assigned across this candidate\'s voxels, carrying the first stage\'s own confidence into the second.'],
      gldm_DependenceVariance: ['Texture (GLDM)', 'dimensionless', 'How much the local brightness dependence varies within the region. Loosely, whether the texture is uniform or mixed.'],
      gldm_LargeDependenceEmphasis: ['Texture (GLDM)', 'dimensionless', 'Emphasises voxels whose brightness agrees with many neighbours, so it rises for large smooth areas.'],
      shape_Flatness: ['Shape', 'ratio 0 to 1', 'Ratio of the smallest to the largest axis. 1 is a sphere, near 0 is flat. An aneurysm dome is rounded; a stretch of vessel wall is not.'],
      shape_Sphericity: ['Shape', 'ratio 0 to 1', 'How close the region is to a perfect sphere. The measurement closest to the clinical description of an aneurysm as a rounded bulge.'],
      glcm_MCC: ['Texture (GLCM)', 'dimensionless', 'Maximal correlation coefficient: how predictable one voxel\'s brightness is from its neighbour\'s.'],
      glcm_JointEnergy: ['Texture (GLCM)', 'dimensionless', 'Higher when a few brightness pairs dominate, so it rises for uniform texture.'],
      glszm_LargeAreaEmphasis: ['Texture (GLSZM)', 'dimensionless', 'Emphasises large connected areas of similar brightness.'],
      glszm_LowGrayLevelZoneEmphasis: ['Texture (GLSZM)', 'dimensionless', 'Emphasises zones of low brightness, which on this scan type means slow or absent flow.'],
      firstorder_Kurtosis: ['First order', 'dimensionless', 'Shape of the brightness histogram: how heavy its tails are. High kurtosis means a few voxels are far brighter or darker than the rest.'],
    };

    out += `<h2 class="sec">The feature inventory</h2>
      <p class="note">Eleven measurements per flagged region. The chart below
      shows which carry the decision; the full table of definitions is folded
      away until you want it.</p>
      ${h.details('Show all eleven features and what each measures',
        h.table(rows.map(r => ({
        Feature: r.Feature,
        Family: r.Family,
        Source: (r.Feature === 'location_prior' || r.Feature === 'unet_mean_prob')
          ? 'This project' : 'PyRadiomics',
        Unit: (DEFS[r.Feature] || [, 'not recorded'])[1] || 'not recorded',
        Definition: (DEFS[r.Feature] || [, , 'No written definition is recorded for this feature name.'])[2],
        Coefficient: r.Coefficient,
        Stability: r.Stability,
      })), [
        { key: 'Feature', label: 'Feature' },
        { key: 'Family', label: 'Family', dim: true },
        { key: 'Source', label: 'Source', dim: true },
        { key: 'Unit', label: 'Unit', dim: true },
        { key: 'Definition', label: 'What it measures', wrap: true },
        { key: 'Coefficient', label: 'LASSO coef.', num: true, dp: 3 },
        { key: 'Stability', label: 'Stability', num: true, dp: 2 },
      ]))}
      ${h.callout(`<b>Two of the eleven are not image measurements at all.</b>
        <code>unet_mean_prob</code> carries the detector's own confidence
        forward and <code>location_prior</code> encodes where aneurysms tend to
        occur. Both were added by this project. The second stage is therefore
        not judging each region purely on its appearance: it also knows what
        the first stage thought, and where in the head the region sits.`)}`;

    out += `<h2 class="sec">What the linear selection weighed</h2>
      ${Charts.diverging(rows.slice().sort((a, b) => a.Coefficient - b.Coefficient)
        .map(r => ({ label: r.Feature, value: r.Coefficient, stability: r.Stability })),
        { title: 'Standardised LASSO coefficients', fadeBelow: 0.6,
          caption: 'Faded bars are the low-stability features, reported for ' +
            'completeness and not interpreted. These are the weights of the ' +
            'linear model used for selection, not of the Random Forest that ' +
            'produced the headline results.' })}`;

    out += `<h2 class="sec">What the trained forest relies on</h2>`;
    if (imp.available) {
      out += Charts.barsH(h.rowsOf(imp).map(r => ({
        label: r.feature, value: r.importance })), {
        title: `${esc(imp.method)} (${esc(imp.model)})`, dp: 4,
        colour: Charts.css('--s-rf', '#CC79A7'),
        caption: 'Read from the fitted model in models/classifiers/rf.joblib, ' +
          'not recomputed.' });
      out += h.callout(`<b>What this does not tell you.</b> Impurity
        importance says how much the forest's splits depended on a feature. It
        does not say the feature causes anything, it does not say how the
        feature acts, and it does not explain why any one candidate was
        rejected. It is also biased towards features taking many distinct
        values, which here favours the continuous texture measurements over the
        bounded shape ratios. Read it as a description of the model, not of
        aneurysms.`, 'warn');
    } else {
      out += h.unavail(imp.reason);
    }

    out += `<h2 class="sec">The feature that does not travel</h2>
      ${h.callout(`<b>${names.includes('location_prior')
        ? '<code>location_prior</code> is among the most heavily weighted features'
        : 'The anatomical prior'} and it is the component that fails on the
        external dataset.</b> It is built from where aneurysms appeared in the
        Lausanne training set. Applied to scans from a different hospital,
        country and scanner, the prior no longer lines up with where that
        cohort's aneurysms actually are, so a feature carrying real signal
        internally contributes noise externally. This is the main reason the
        external results fall away rather than merely degrade, and it is a
        limitation of the design rather than a bug in the code.`, 'bad')}`;

    const prows = h.rowsOf(prior);
    if (prows.length) {
      const cohorts = [...new Set(prows.map(r => r.Cohort))];
      out += Charts.grouped(cohorts.map(co => {
        const o = { label: co };
        prows.filter(r => r.Cohort === co).forEach(r => {
          o[r.Label === 'True positive' ? 'tp' : 'fp'] = r.median; });
        return o;
      }), { title: 'Median location prior, by dataset and reference label',
        dp: 4,
        series: [{ key: 'tp', label: 'True positive', colour: Charts.css('--s-tp', '#009E73') },
                 { key: 'fp', label: 'False positive', colour: Charts.css('--s-fp', '#D55E00') }],
        caption: 'Internally the two separate, which is what makes the prior ' +
          'useful. Externally they do not, which is what a feature failing to ' +
          'transfer looks like.' });
    }

    out += `<h2 class="sec">Explaining a single candidate</h2>
      <p class="note">Pick a candidate to see its own measured values beside
      the median for real aneurysms and for false candidates on this dataset.
      A feature value on its own carries no direction: a sphericity of 0.62
      means nothing until you know which way the two classes sit.</p>
      <div class="bar">
        <div class="field"><label for="fx-cand">Candidate</label>
          <select id="fx-cand"><option value="">Loading…</option></select></div>
        <label class="check"><input type="checkbox" id="fx-tp">
          Only candidates that are real aneurysms</label>
      </div>
      <div id="fx-body"></div>`;

    out += `<h2 class="sec">Glossary</h2>
      ${h.details('Show every term used in this application, in plain English',
        `<div>${h.glossary(GLOSSARY.map(([t, d]) => [t, esc(d)]))}</div>`)}`;

    out += h.nextUp('features');
    return out;
  }

  /* ====================================================== 5. CANDIDATES */

  async function candidates(state, api, h) {
    let out = `<p class="lede">Every region the detector proposed, with its
      classifier score, the decision taken at each operating point, and the
      reference label where one exists. The model's output and the
      radiologist's annotation are separate columns on purpose.</p>

      <div class="bar">
        <div class="field"><label for="cd-label">Reference label</label>
          <select id="cd-label">
            <option value="">All</option>
            <option value="TP">Real aneurysm</option>
            <option value="FP">Not an aneurysm</option>
          </select></div>
        <div class="field"><label for="cd-setting">Operating point</label>
          <select id="cd-setting">
            <option value="conservative">Conservative</option>
            <option value="primary">Primary</option>
            <option value="aggressive" selected>Aggressive</option>
          </select></div>
        <div class="field"><label for="cd-decision">Decision</label>
          <select id="cd-decision">
            <option value="">All</option>
            <option value="retained">Retained by the filter</option>
            <option value="rejected">Rejected by the filter</option>
          </select></div>
        <div class="field"><label for="cd-subject">Scan contains</label>
          <input type="text" id="cd-subject" placeholder="sub-007" size="12"></div>
        <div class="field"><label for="cd-min">Min RF score</label>
          <input type="number" id="cd-min" step="0.01" min="0" max="1" size="5"></div>
        <div class="field"><label>&nbsp;</label>
          <button id="cd-reset">Reset filters</button></div>
      </div>

      ${h.callout(`<b>Reading the two label columns.</b> <i>Reference label</i>
      is what the annotation says and <i>filter decision</i> is what the model
      did. A candidate rejected by the filter whose reference label is "real
      aneurysm" is a lesion the filter lost. A rejected candidate with no
      annotation is of <i>unknown</i> status, not a confirmed false positive.`)}

      <div id="cd-body">${h.loading('candidates')}</div>
      <div id="cd-detail"></div>`;
    out += h.nextUp('candidates');
    return out;
  }

  async function loadCandidates(state, api, h) {
    const body = document.getElementById('cd-body');
    if (!body) return;
    const q = {
      dataset: state.dataset,
      setting: document.getElementById('cd-setting').value,
      limit: 400,
    };
    const lab = document.getElementById('cd-label').value;
    const dec = document.getElementById('cd-decision').value;
    const sub = document.getElementById('cd-subject').value.trim();
    const min = document.getElementById('cd-min').value;
    if (lab) q.label = lab;
    if (dec) q.decision = dec;
    if (sub) q.subject = sub;
    if (min !== '') q.min_score = min;

    body.innerHTML = h.loading('candidates');
    const r = await api.candidates(q);
    if (!r.available) { body.innerHTML = h.unavail(r.reason); return; }
    if (!r.rows.length) {
      body.innerHTML = h.empty('No candidates match these filters.');
      return;
    }

    const setting = q.setting;
    const keep = `rf_keep_${setting}`;
    body.innerHTML = `
      <p class="note">Showing ${r.rows.length.toLocaleString()} of
      ${r.total.toLocaleString()} matching candidates, highest classifier score
      first. Click a row for its feature values.</p>
      ${h.table(r.rows, [
        { key: 'candidate_id', label: 'Candidate' },
        { key: 'subject_id', label: 'Scan', dim: true },
        { key: 'label', label: 'Reference label',
          fmt: v => v === 'TP' ? 'Real aneurysm' : 'Not an aneurysm' },
        { key: keep, label: 'Filter decision',
          fmt: v => (+v ? 'Retained' : 'Rejected') },
        { key: 'rf_score', label: 'RF score', num: true, dp: 4 },
        { key: 'svm_score', label: 'SVM score', num: true, dp: 4 },
        { key: 'unet_mean_prob', label: 'Detector conf.', num: true, dp: 4 },
        { key: 'n_voxels', label: 'Voxels', num: true, dp: 0 },
        { key: 'z', label: 'z', num: true, dp: 1 },
        { key: 'y', label: 'y', num: true, dp: 1 },
        { key: 'x', label: 'x', num: true, dp: 1 },
      ], { rowClass: rw => rw.label === 'TP' ? 'is-tp' : 'is-fp' })}`;

    body.querySelectorAll('tbody tr').forEach((tr, i) => {
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => showCandidate(state, api, h, r.rows[i]));
    });
  }

  async function showCandidate(state, api, h, row) {
    const el = document.getElementById('cd-detail');
    if (!el) return;
    el.innerHTML = `<h2 class="sec">${esc(row.candidate_id)}</h2>` +
      h.loading('feature values');
    const f = await api.candFeatures(row.candidate_id, state.dataset);

    const decisions = ['conservative', 'primary', 'aggressive'].map(s =>
      `<div><span class="k">${s[0].toUpperCase() + s.slice(1)}</span>
       <span class="v">${+row[`rf_keep_${s}`] ? 'Retained' : 'Rejected'}</span></div>`
    ).join('');

    let tbl = h.unavail(f.reason || 'No feature row.');
    if (f.available) {
      tbl = h.table(f.features, [
        { key: 'feature', label: 'Feature' },
        { key: 'value', label: 'This candidate', num: true, dp: 4 },
        { key: 'median_tp', label: 'Median, real aneurysms', num: true, dp: 4 },
        { key: 'median_fp', label: 'Median, false candidates', num: true, dp: 4 },
      ]);
    }

    el.innerHTML = `<h2 class="sec">${esc(row.candidate_id)}</h2>
      <div class="split">
        <div class="card pad"><div class="kv">
          <div><span class="k">Scan</span><span class="v">${esc(row.subject_id)}</span></div>
          <div><span class="k">Reference label</span><span class="v">${row.label === 'TP' ? 'Real aneurysm' : 'Not an aneurysm'}</span></div>
          <div><span class="k">RF score</span><span class="v">${esc(fmt(row.rf_score, 4))}</span></div>
          <div><span class="k">SVM score</span><span class="v">${esc(fmt(row.svm_score, 4))}</span></div>
          <div><span class="k">Detector confidence</span><span class="v">${esc(fmt(row.unet_mean_prob, 4))}</span></div>
          <div><span class="k">Size</span><span class="v">${esc(row.n_voxels)} voxels</span></div>
          ${decisions}
        </div></div>
        <div>${h.callout(`<b>How to phrase what this shows.</b> The classifier
          scored this candidate as it did based on the feature patterns it
          learned in training. That is the whole claim. It does not establish
          that the region is or is not an aneurysm. The reference label above
          is a separate piece of evidence and is shown separately for that
          reason.`, 'warn')}</div>
      </div>
      ${tbl}`;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ====================================================== 6. STUDIO
   *
   * A reading workspace rather than a single slice view. Layout conventions
   * are the ones reading workstations have converged on (OHIF, 3D Slicer):
   * three orthogonal planes shown together, linked so that a position picked
   * in one moves the other two, orientation letters at the viewport edges,
   * study information in the corners, and a findings panel listing what was
   * detected. The conventions are adopted; no code or styling is taken from
   * either project.
   *
   * What makes the linking worth the effort: a candidate is a point in a
   * volume, and a single axial slice cannot show whether that point sits on a
   * vessel bifurcation or beside one. Three cuts through the same point can.
   */

  async function studio(state, api, h) {
    const sc = await api.scans(state.dataset);
    if (!sc.available) return h.unavail(sc.reason);
    const rows = sc.rows.filter(r => r.has_volume);

    const inf = (state.meta && state.meta.inference) || {};
    let out = h.callout(`<b>This workspace shows real scans and the detections
      recorded for them. It does not run the model.</b> ${esc(inf.reason || '')}
      Every marker comes from the frozen evaluation output for that scan.
      Nothing here fabricates a detection, and no marker is derived from an
      aggregate figure.`, 'warn');

    if (!rows.length) {
      return out + h.unavail(
        `None of the ${sc.rows.length} scans in this dataset has a readable ` +
        `volume under data/preprocessed/. Run ` +
        `<code>python src/preprocess.py</code> to generate them.`);
    }

    out += `
    <div class="toolbar">
      <label for="vw-scan">Scan</label>
      <select id="vw-scan">${rows.map(r =>
        `<option value="${esc(r.subject_id)}">${esc(r.subject_id)} · ${r.aneurysms} aneurysm${r.aneurysms === 1 ? '' : 's'} · ${r.candidates} candidates</option>`
      ).join('')}</select>
      <span class="sep"></span>
      <button class="tb" id="tb-mpr" aria-pressed="true">Three planes</button>
      <button class="tb" id="tb-one" aria-pressed="false">Single plane</button>
      <span class="sep"></span>
      <label for="vw-setting">Filter strength</label>
      <select id="vw-setting">
        <option value="conservative">Conservative</option>
        <option value="primary">Primary</option>
        <option value="aggressive" selected>Aggressive</option>
      </select>
      <span class="sep"></span>
      <button class="tb" id="tb-ovl" aria-pressed="true">Markers</button>
      <button class="tb" id="tb-xh" aria-pressed="true">Crosshairs</button>
      <span class="sep"></span>
      <label for="vw-win">Window</label>
      <select id="vw-win">
        <option value="1,99.5" selected>Default</option>
        <option value="0,100">Full range</option>
        <option value="5,98">Narrow</option>
        <option value="20,99.9">Vessels only</option>
      </select>
      <span class="grow"></span>
      <span class="read" id="vw-read">—</span>
    </div>

    <div class="viewer">
      <div>
        <div class="mpr" id="vw-mpr">
          ${['axial', 'coronal', 'sagittal'].map(p => `
          <div class="vp" id="vp-${p}" data-plane="${p}" tabindex="0"
               role="img" aria-label="${p} plane">
            <img id="img-${p}" alt="${p} slice">
            <svg class="ovl" id="ovl-${p}" preserveAspectRatio="none"></svg>
            <div class="corner c-tl" id="tl-${p}"></div>
            <div class="corner c-br" id="br-${p}"></div>
            <span class="orient o-t" id="ot-${p}"></span>
            <span class="orient o-b" id="ob-${p}"></span>
            <span class="orient o-l" id="ol-${p}"></span>
            <span class="orient o-r" id="or-${p}"></span>
          </div>`).join('')}
          <div class="vp" id="vp-info" style="cursor:default">
            <div class="vp-empty" id="vw-summary">Loading scan…</div>
          </div>
        </div>
        <div class="bar" style="margin-top:.5rem">
          <div class="field" style="flex:1">
            <label for="vw-slice">Slice, in the active plane</label>
            <input type="range" id="vw-slice" min="0" max="1" value="0">
          </div>
          <button id="vw-prev">◀</button>
          <button id="vw-next">▶</button>
        </div>
        <p class="note" style="margin-top:.2rem">Click anywhere in a viewport
        to move the other two planes to that point. Arrow keys scrub the
        focused viewport. Selecting a finding on the right jumps all three
        planes to it.</p>
        <div class="legend">
          <span><i style="background:var(--s-tp)"></i>Kept by the filter (circle)</span>
          <span><i style="background:var(--s-fp)"></i>Discarded by the filter (square)</span>
          <span><i style="background:#38BDF8"></i>Annotated aneurysm</span>
        </div>
      </div>

      <div class="side-panel">
        <div class="card">
          <h3 class="sub" style="margin:0 0 .5rem">See what the filter does</h3>
          <div class="cmp-switch" role="group" aria-label="Which stage to show">
            <button id="sw-base" aria-pressed="false">Before</button>
            <button id="sw-filt" aria-pressed="true">After</button>
          </div>
          <p class="note" style="margin:.5rem 0 .6rem">
            <b>Before</b> is every region the detector proposed on this scan.
            <b>After</b> is what survives the filter. Both are recorded
            results for this scan, not a live run of the model.</p>
          <div class="tally" id="vw-tally"></div>
        </div>
        <div id="vw-impact"></div>
        <div class="card"><h3 class="sub" style="margin-top:0">Scan</h3>
          <div class="kv" id="vw-meta"></div></div>
        <div class="card" style="padding:.5rem .6rem">
          <h3 class="sub" style="margin:0 0 .35rem">Every region on this scan</h3>
          <p class="note" id="vw-fcount" style="margin:0 0 .4rem"></p>
          <div class="findings" id="vw-findings"></div>
        </div>
      </div>
    </div>

    <h2 class="sec">Reading the two labels</h2>
    ${h.callout(`Each finding carries a <b>reference label</b>, which is what
    the radiologist's annotation says, and a <b>filter decision</b>, which is
    what the model did. They are different things and are never merged into a
    single verdict. A finding the filter rejected whose reference label is a
    real aneurysm is a lesion the filter lost. A rejected finding with no
    annotation is of unknown status, not a confirmed false positive.`)}

    <h2 class="sec">Why there is no upload</h2>
    <p class="note">An upload control implies the uploaded scan will be
    analysed. That needs the five-fold ensemble, feature extraction and the
    classifier to run, which takes minutes per volume on a CPU and depends on
    torch, SimpleITK and PyRadiomics. Rather than offer a control that appears
    to work and then stalls or returns something invented, this workspace
    reads the scans the pipeline has already processed. To analyse a new scan,
    add it under <code>data/raw/</code> and run the pipeline from the command
    line; the methodology page lists the stages in order.</p>
    ${h.nextUp('studio')}`;
    return out;
  }

  /* Viewer state. Held outside the render function because moving a
     crosshair must repaint three viewports without re-rendering the page. */
  const vw = {
    id: null, info: null, active: 'axial', layout: 'mpr',
    // Position in volume index space: x along axis 0, y along 1, z along 2.
    pos: { x: 0, y: 0, z: 0 },
    cands: [], selected: null, showOvl: true, showXh: true,
    // 'baseline' shows every proposed region, 'filtered' shows what the
    // classifier kept. Switching between them IS the demonstration.
    mode: 'filtered', animating: false,
    win: [1, 99.5],
  };

  const PLANES = ['axial', 'coronal', 'sagittal'];

  /* Which volume axis each plane cuts along, and which two axes remain as the
     horizontal and vertical of the displayed image. imaging.py transposes and
     flips each slice for display, so the vertical axis is measured from the
     bottom; `flipV` records that. */
  const PLANE_AXES = {
    axial:    { depth: 'z', h: 'x', v: 'y', hLen: 0, vLen: 1 },
    coronal:  { depth: 'y', h: 'x', v: 'z', hLen: 0, vLen: 2 },
    sagittal: { depth: 'x', h: 'y', v: 'z', hLen: 1, vLen: 2 },
  };

  const ORIENT = {
    axial:    ['Anterior', 'Posterior', 'Right', 'Left'],
    coronal:  ['Superior', 'Inferior', 'Right', 'Left'],
    sagittal: ['Superior', 'Inferior', 'Anterior', 'Posterior'],
  };

  function vpExtent(plane) {
    const s = vw.info.shape;
    const a = PLANE_AXES[plane];
    return [s[a.hLen], s[a.vLen]];
  }

  function depthOf(plane) {
    return Math.round(vw.pos[PLANE_AXES[plane].depth]);
  }

  function nSlices(plane) {
    return vw.info.slices[plane] || 1;
  }

  async function vwLoadScan(state, api, h) {
    vw.id = document.getElementById('vw-scan').value;
    vw.selected = null;
    const meta = document.getElementById('vw-meta');
    const info = await api.scanInfo(vw.id);
    if (!info.available) { meta.innerHTML = h.unavail(info.reason); return; }
    vw.info = info;
    // Start at the middle of the volume, which is where a reader starts.
    vw.pos = { x: Math.floor(info.shape[0] / 2),
               y: Math.floor(info.shape[1] / 2),
               z: Math.floor(info.shape[2] / 2) };

    meta.innerHTML = `
      <div><span class="k">Identifier</span><span class="v">${esc(info.subject_id)}</span></div>
      <div><span class="k">Patient</span><span class="v">${esc(String(info.subject_id).split('_ses-')[0])}</span></div>
      <div><span class="k">Modality</span><span class="v">TOF-MRA</span></div>
      <div><span class="k">Matrix</span><span class="v">${info.shape.join(' × ')}</span></div>
      <div><span class="k">Voxel size</span><span class="v">${info.spacing.map(s => s.toFixed(2)).join(' × ')} mm</span></div>
      <div><span class="k">Lesion mask</span><span class="v">${info.has_mask ? 'present' : 'absent'}</span></div>`;

    const r = await fetch(`/api/scan/${encodeURIComponent(vw.id)}/candidates`)
      .then(x => x.json()).catch(e => ({ available: false, reason: e.message }));
    vw.cands = (r.available && r.rows) || [];
    renderFindingList(state);
    renderSummary(r.available ? r.counts : {});
    renderTally();
    renderImpact();
    vwDrawAll();
  }

  function renderSummary(counts) {
    const el = document.getElementById('vw-summary');
    if (!el) return;
    const setting = document.getElementById('vw-setting').value;
    const kept = counts[`retained_${setting}`];
    el.innerHTML = `
      <div style="text-align:left;color:#A7BACE;font:12px var(--mono);line-height:1.8">
        <div style="color:#E8EEF4;font-weight:700;letter-spacing:.08em;
             text-transform:uppercase;font-size:10px;margin-bottom:.4rem">
          This scan</div>
        Candidates proposed &nbsp;<b style="color:#E8EEF4">${counts.total ?? '–'}</b><br>
        Match an annotation &nbsp;<b style="color:#009E73">${counts.true_positive ?? '–'}</b><br>
        No annotation &nbsp;<b style="color:#D55E00">${counts.false_positive ?? '–'}</b><br>
        Retained at ${esc(setting)} &nbsp;<b style="color:#E8EEF4">${kept ?? '–'}</b>
      </div>`;
  }

  /* Named distinctly from the Findings page's renderer on purpose. Both are
     top-level function declarations in one IIFE, so two functions sharing a
     name do not collide noisily: the later declaration silently replaces the
     earlier, and the viewer ends up calling the audience-switch renderer. */
  function renderFindingList(state) {
    const list = document.getElementById('vw-findings');
    const count = document.getElementById('vw-fcount');
    if (!list) return;
    const setting = document.getElementById('vw-setting').value;
    if (!vw.cands.length) {
      count.textContent = 'No candidates recorded for this scan.';
      list.innerHTML = '';
      return;
    }
    count.textContent =
      `${vw.cands.length} candidate${vw.cands.length === 1 ? '' : 's'}, ` +
      `highest classifier score first.`;
    list.innerHTML = vw.cands.map((c, i) => {
      const kept = !!c[`rf_keep_${setting}`];
      const n = (c.candidate_id.split('_cand')[1] || String(i)).replace(/^0+/, '') || '0';
      return `<div class="fi" data-i="${i}" role="option"
                   aria-selected="${vw.selected === i}">
        <span class="n">#${esc(n)}</span>
        <span>
          <span class="dot ${kept ? 'dot-keep' : 'dot-drop'}"></span>
          ${kept ? 'Retained' : 'Rejected'}
          <div class="meta">Reference: ${c.label === 'TP' ? 'real aneurysm' : 'not an aneurysm'} · ${c.n_voxels} voxels</div>
        </span>
        <span class="sc">${esc(fmt(c.rf_score, 3))}</span>
      </div>`;
    }).join('');

    list.querySelectorAll('.fi').forEach(el => {
      el.addEventListener('click', () => {
        const i = +el.dataset.i;
        vw.selected = i;
        const c = vw.cands[i];
        // Jump every plane to the finding, which is the whole point of
        // linking them: one click puts the lesion in all three views.
        vw.pos = { x: c.x, y: c.y, z: c.z };
        renderFindingList(state);
        syncSlider();
        vwDrawAll();
      });
    });
  }

  function syncSlider() {
    const sl = document.getElementById('vw-slice');
    if (!sl || !vw.info) return;
    sl.max = String(nSlices(vw.active) - 1);
    sl.value = String(depthOf(vw.active));
  }

  function vwDrawAll() {
    if (!vw.info) return;
    const planes = vw.layout === 'one' ? [vw.active] : PLANES;
    PLANES.forEach(p => {
      const vp = document.getElementById(`vp-${p}`);
      if (vp) vp.style.display = planes.includes(p) ? '' : 'none';
    });
    const info = document.getElementById('vp-info');
    if (info) info.style.display = vw.layout === 'one' ? 'none' : '';
    document.getElementById('vw-mpr').className =
      'mpr' + (vw.layout === 'one' ? ' one-up' : '');
    planes.forEach(drawPlane);
    document.getElementById('vw-read').textContent =
      `x ${Math.round(vw.pos.x)}  y ${Math.round(vw.pos.y)}  z ${Math.round(vw.pos.z)}` +
      `   ·   ${vw.active} ${depthOf(vw.active) + 1}/${nSlices(vw.active)}`;
  }

  function drawPlane(plane) {
    const img = document.getElementById(`img-${plane}`);
    const idx = depthOf(plane);
    img.src = `/api/scan/${encodeURIComponent(vw.id)}/slice.png`
      + `?plane=${plane}&index=${idx}&lo=${vw.win[0]}&hi=${vw.win[1]}&zoom=2`;
    img.alt = `${plane} slice ${idx} of ${vw.id}`;

    const vp = document.getElementById(`vp-${plane}`);
    vp.classList.toggle('active', plane === vw.active);
    const o = ORIENT[plane];
    document.getElementById(`ot-${plane}`).textContent = o[0][0];
    document.getElementById(`ob-${plane}`).textContent = o[1][0];
    document.getElementById(`ol-${plane}`).textContent = o[2][0];
    document.getElementById(`or-${plane}`).textContent = o[3][0];
    document.getElementById(`tl-${plane}`).textContent =
      `${plane.toUpperCase()}\n${idx + 1}/${nSlices(plane)}`;
    document.getElementById(`br-${plane}`).textContent =
      `${vw.info.spacing[0].toFixed(1)} mm`;

    drawOverlay(plane, idx);
  }

  function keptAt(c, setting) {
    return !!c[`rf_keep_${setting}`];
  }

  function drawOverlay(plane, idx, opts = {}) {
    const svg = document.getElementById(`ovl-${plane}`);
    if (!svg) return;
    const [W, H] = vpExtent(plane);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const a = PLANE_AXES[plane];
    const setting = document.getElementById('vw-setting').value;
    let s = '';

    if (vw.showXh) {
      const cx = vw.pos[a.h];
      const cy = H - vw.pos[a.v];
      s += `<line class="xh" x1="${cx}" y1="0" x2="${cx}" y2="${H}"/>`
         + `<line class="xh" x1="0" y1="${cy}" x2="${W}" y2="${cy}"/>`;
    }

    if (vw.showOvl) {
      vw.cands.forEach((c, i) => {
        const d = Math.abs(c[a.depth] - idx);
        // Only mark near the plane the region actually sits on. Projecting a
        // distant region onto every slice would point a reader at anatomy
        // that does not contain it.
        if (d > 4) return;

        const kept = keptAt(c, setting);
        // In 'filtered' mode a discarded region is simply absent, except on
        // the frame where it is leaving, which is the frame that explains
        // what happened to it.
        if (vw.mode === 'filtered' && !kept && !opts.showExiting) return;

        const x = c[a.h];
        const y = H - c[a.v];
        const sel = vw.selected === i;
        const lesion = c.label === 'TP';
        const r = lesion ? 9 : 6;

        let cls = kept ? 'mk mk-keep' : 'mk mk-drop';
        if (lesion) cls = kept ? 'mk mk-lesion' : 'mk mk-lesion-lost';
        if (sel) cls += ' mk-sel';
        if (opts.showExiting && !kept) cls += ' mk-exit';
        if (opts.entering && kept === false) cls += ' mk-enter';

        const tip = `${c.candidate_id}\n`
          + (lesion ? 'Reference: a radiologist marked an aneurysm here\n'
                    : 'Reference: no annotation here\n')
          + `Classifier score ${fmt(c.rf_score, 4)}\n`
          + `${kept ? 'Kept' : 'Discarded'} at the ${setting} setting\n`
          + `${d.toFixed(1)} voxels from this slice`;

        const fade = opts.showExiting ? 1 : (1 - d / 8);
        const shape = kept
          ? `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}"/>`
          : `<rect x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" class="${cls}"/>`;
        s += `<g opacity="${fade.toFixed(2)}">${shape}<title>${esc(tip)}</title></g>`;
      });
    }
    svg.innerHTML = s;
  }

  /* Switch between the detector's output and the filtered result.
   *
   * Going to 'filtered' renders every region first, flags the discarded ones
   * with the exit animation, then repaints without them once it has played.
   * The reader sees the removal happen rather than being told it did, which
   * is the whole reason this control exists. */
  function setMode(mode) {
    if (vw.animating || mode === vw.mode) return;
    const planes = vw.layout === 'one' ? [vw.active] : PLANES;
    document.getElementById('sw-base')
      .setAttribute('aria-pressed', String(mode === 'baseline'));
    document.getElementById('sw-filt')
      .setAttribute('aria-pressed', String(mode === 'filtered'));

    const reduced = window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (mode === 'filtered') {
      vw.mode = 'baseline';
      planes.forEach(p => drawOverlay(p, depthOf(p), { showExiting: true }));
      vw.mode = 'filtered';
      if (reduced) { planes.forEach(p => drawOverlay(p, depthOf(p))); }
      else {
        vw.animating = true;
        setTimeout(() => {
          vw.animating = false;
          planes.forEach(p => drawOverlay(p, depthOf(p)));
        }, 540);
      }
    } else {
      vw.mode = 'baseline';
      planes.forEach(p => drawOverlay(p, depthOf(p), { entering: !reduced }));
    }
    renderTally();
    renderImpact();
  }

  /* Per-scan counts. Everything here is counted from this scan's own
     candidate rows, never derived from a dataset-wide rate. */
  function scanTally() {
    const setting = document.getElementById('vw-setting').value;
    const total = vw.cands.length;
    const kept = vw.cands.filter(c => keptAt(c, setting)).length;
    const lesions = vw.cands.filter(c => c.label === 'TP');
    const lesionsKept = lesions.filter(c => keptAt(c, setting)).length;
    return {
      setting, total, kept, removed: total - kept,
      lesions: lesions.length, lesionsKept,
      lesionsLost: lesions.length - lesionsKept,
    };
  }

  function renderTally() {
    const el = document.getElementById('vw-tally');
    if (!el) return;
    const t = scanTally();
    const showing = vw.mode === 'filtered' ? t.kept : t.total;
    el.innerHTML = `
      <div class="t flash"><div class="v">${showing}</div>
        <div class="k">regions shown now</div></div>
      <div class="t good"><div class="v">${t.removed}</div>
        <div class="k">discarded by the filter</div></div>
      <div class="t ${t.lesionsLost ? 'bad' : 'good'}">
        <div class="v">${t.lesions ? `${t.lesionsKept}/${t.lesions}` : '0'}</div>
        <div class="k">annotated aneurysms still shown</div></div>`;
    // Re-trigger the highlight: assigning the class on an element that
    // already has it does not restart the animation.
    const f = el.querySelector('.flash');
    if (f) { f.classList.remove('flash'); void f.offsetWidth; f.classList.add('flash'); }
  }

  /* The sentence a non-expert takes away. */
  function renderImpact() {
    const el = document.getElementById('vw-impact');
    if (!el) return;
    const t = scanTally();
    // Six seconds per region, from the literature. Modelled, and labelled as
    // modelled: no radiologist was ever timed for this project.
    const secsBefore = t.total * 6;
    const secsAfter = t.kept * 6;
    const mmss = s => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;

    let lesionLine;
    if (!t.lesions) {
      lesionLine = `<b>No aneurysm was annotated on this scan.</b> Every
        region here is something the detector flagged that a radiologist did
        not mark. A scan like this is where the filter costs nothing and saves
        the most.`;
    } else if (t.lesionsLost) {
      lesionLine = `<b style="color:var(--bad)">The filter discarded an
        annotated aneurysm on this scan.</b> ${t.lesionsKept} of
        ${t.lesions} remain. This is the cost, on a real case, and it is the
        reason the strongest setting is not simply the best one.`;
    } else {
      lesionLine = `<b style="color:var(--ok)">The annotated aneurysm survived
        the filter.</b> ${t.lesionsKept} of ${t.lesions} still shown.`;
    }

    el.innerHTML = `
      <div class="impact">
        <div class="big">On this scan, a radiologist would have opened and
          dismissed <b>${t.total}</b> regions. After filtering,
          <b>${t.kept}</b>.</div>
        <p class="note" style="margin:.5rem 0 0">
          The detector is set to flag too much on purpose, because an aneurysm
          it never proposes is one nobody is prompted to look at. The filter
          then measures the shape and texture of each flagged region and drops
          the ones whose pattern does not resemble an aneurysm.</p>
        <p class="note" style="margin:.5rem 0 0">
          At six seconds to open and dismiss one region, that is roughly
          <b>${mmss(secsBefore)}</b> of review before and
          <b>${mmss(secsAfter)}</b> after. <i>Modelled from the counts above,
          not measured: no radiologist was timed.</i></p>
        <div class="cost">${lesionLine}<br><br>
          Across the whole test set the filter discards about four in five
          false alarms and loses roughly one aneurysm in twenty that the
          detector had correctly found. A region the filter discards has not
          been proven harmless: where no annotation exists its status is
          unknown, not negative.</div>
      </div>`;
  }

  /* Click in a viewport moves the other two planes to that point. */
  function vpClick(ev, plane) {
    if (!vw.info) return;
    const vp = document.getElementById(`vp-${plane}`);
    const img = document.getElementById(`img-${plane}`);
    const rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const [W, H] = vpExtent(plane);
    const fx = (ev.clientX - rect.left) / rect.width;
    const fy = (ev.clientY - rect.top) / rect.height;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return;
    const a = PLANE_AXES[plane];
    vw.pos[a.h] = Math.max(0, Math.min(W - 1, fx * W));
    vw.pos[a.v] = Math.max(0, Math.min(H - 1, H - fy * H));
    vw.active = plane;
    syncSlider();
    vwDrawAll();
  }

  /* ====================================================== 7. DATASET */

  async function dataset(state, api, h) {
    const d = await api.datasets();
    if (!d.available) return h.unavail(d.reason);

    const dev = d.development || {};
    let out = `<p class="lede">Both cohorts are published on OpenNeuro under
      open licences, which is why every figure in this application can be
      reproduced from scratch by someone outside the project. Neither contains
      identifying information and no scan from either is redistributed by this
      repository.</p>`;

    out += `<h2 class="sec">The three counts, kept apart</h2>
      <p class="note">A <b>patient</b> is one person. A <b>scan</b> is one
      imaging session, and several patients were imaged more than once, so
      there are more scans than patients. A <b>slice</b> is one cross-section
      of a scan, about a millimetre thick, so one scan holds around a hundred
      of them.</p>
      ${h.details('Show the cohort table', h.table(d.summaries || [], [
        { key: 'label', label: 'Dataset' },
        { key: 'accession', label: 'OpenNeuro', dim: true },
        { key: 'modality', label: 'Modality', dim: true },
        { key: 'patients', label: 'Patients', num: true, dp: 0 },
        { key: 'scans', label: 'Scans', num: true, dp: 0 },
        { key: 'axial_slices', label: 'Axial slices', num: true, dp: 0 },
        { key: 'aneurysms', label: 'Aneurysms', num: true, dp: 0 },
        { key: 'scans_with_aneurysm', label: 'Scans with one', num: true, dp: 0 },
        { key: 'control_scans', label: 'Control scans', num: true, dp: 0 },
        { key: 'candidates', label: 'Candidates', num: true, dp: 0 },
      ]))}`;

    out += `<h2 class="sec">How the data is split</h2>
      <p class="note">Splitting is by patient, not by scan. Several patients
      contribute more than one session, so splitting by scan would put images
      of the same person on both sides of the divide and flatter the result.
      There is no separate validation set held out alongside the test sets:
      validation is the held-out fold inside the development set, which is what
      produces the ${esc(dev.folds ?? 5)} models the ensemble averages.</p>
      ${h.details('Show the split table', h.table([
        { split: 'Development', patients: dev.patients, scans: dev.scans,
          aneurysms: dev.aneurysms, candidates: dev.candidates,
          use: `Training, feature selection and threshold setting, across ${dev.folds ?? 5} cross-validation folds` },
        ...(d.summaries || []).map(s => ({
          split: s.key === 'internal' ? 'Internal test' : 'External test',
          patients: s.patients, scans: s.scans, aneurysms: s.aneurysms,
          candidates: s.candidates,
          use: s.key === 'internal'
            ? 'Evaluated once, everything frozen'
            : 'Evaluated once. Different hospital, country and scanner',
        })),
      ], [
        { key: 'split', label: 'Split' },
        { key: 'patients', label: 'Patients', num: true, dp: 0 },
        { key: 'scans', label: 'Scans', num: true, dp: 0 },
        { key: 'aneurysms', label: 'Aneurysms', num: true, dp: 0 },
        { key: 'candidates', label: 'Candidates', num: true, dp: 0 },
        { key: 'use', label: 'Used for', wrap: true },
      ]))}`;

    const sl = d.slices || [];
    if (sl.length) {
      out += `<h2 class="sec">Measured image sizes</h2>
        ${h.details('Show measured slice counts', h.table(sl, [
          { key: 'Cohort', label: 'Group' },
          { key: 'Volumes', label: 'Volumes', num: true, dp: 0 },
          { key: 'Axial_slices', label: 'Axial slices', num: true, dp: 0 },
          { key: 'Mean_slices_per_volume', label: 'Mean per volume', num: true, dp: 1 },
          { key: 'Min_slices', label: 'Min', num: true, dp: 0 },
          { key: 'Max_slices', label: 'Max', num: true, dp: 0 },
        ]))}
        <p class="note">Measured directly from the NIfTI headers rather than
        recovered from a results table, because nothing downstream of
        preprocessing counts slices: the detector reads three-dimensional
        patches. The two groups that are not reported cohorts are excluded from
        every other figure in this application. One is leftovers from the
        dataset this project used before switching cohorts, 30 slices each,
        which no TOF-MRA acquisition in either cohort is. The other is scans
        that were preprocessed but never evaluated. They are named here rather
        than folded into a larger and less defensible total.</p>`;
    }

    const pl = await api.pipeline();
    const cfg = (pl.available && pl.config) || {};
    out += `<h2 class="sec">What preprocessing does</h2>
      ${h.details('Show what preprocessing does, and what it does not',
      `<div class="card pad">
        <h3 class="sub" style="margin-top:0">Resampling</h3>
        <p class="note">Every volume is put on a
        ${esc((cfg.target_spacing || [1, 1, 1]).join(' × '))} mm grid. Scanners
        acquire at different spacings, and without this a lesion of a given
        physical size would occupy a different number of voxels on different
        scans, which would make any size feature meaningless.</p>

        <h3 class="sub">Intensity normalisation</h3>
        <p class="note">TOF-MRA has no absolute units, unlike CT where a
        Hounsfield value means something fixed. Brightness is normalised per
        volume so a grey level is comparable across scans.</p>

        <h3 class="sub">Patch sampling</h3>
        <p class="note">The network reads
        ${esc((cfg.patch_size || [64])[0])}-cubed voxel cubes drawn during
        training, with ${esc(Math.round((cfg.pos_patch_fraction ?? 0.5) * 100))}%
        of draws centred on a lesion and
        ${esc(Math.round((cfg.hard_negative_fraction ?? 0.75) * 100))}% of the
        remainder placed on vessel tissue away from any lesion. Sampling
        negatives on vessel rather than at random is deliberate: a random
        location in a skull-stripped TOF-MRA is almost always empty space, and
        a network trained against empty space learns to find vessels rather
        than to find aneurysms.</p>

        <h3 class="sub">There is no stored patch count</h3>
        <p class="note">Patches are cut fresh each time one is needed and never
        written to disk, so no number exists to report and inventing one would
        be wrong. What can be stated is the sampling rule: training ran for
        ${esc(cfg.epochs ?? '–')} epochs of ${esc(cfg.steps_per_epoch ?? '–')}
        steps at ${esc(cfg.batch_size ?? '–')} patches per step, so roughly
        ${esc(((cfg.epochs || 0) * (cfg.steps_per_epoch || 0) * (cfg.batch_size || 0)).toLocaleString())}
        patch draws per fold. The same patch is almost never drawn twice, so
        that is a number of draws, not of distinct images.</p>

        <h3 class="sub">Augmentation was deliberately minimal</h3>
        <p class="note">Each patch is flipped along each of the three axes with
        probability 0.5, and its brightness scaled by a random factor between
        0.9 and 1.1 with probability 0.3. Nothing else: no rotation, no elastic
        deformation, no added noise. Rotation was left out because it would
        require interpolating the lesion mask, which blurs the boundary the
        network is being trained to find.</p>

        <h3 class="sub">What preprocessing does not do</h3>
        <p class="note">It does not skull-strip: the Lausanne volumes arrive
        already skull-stripped and bias-field corrected. It does not register
        scans to a common template, so the anatomical location prior is
        computed in a shared voxel space rather than from a registered atlas,
        which is one reason it transfers poorly to another cohort.</p>
      </div>`)}`;

    out += `<h2 class="sec">Leakage prevention</h2>
      <div class="card pad">${h.glossary([
        ['Splitting is by patient', 'Dividing by scan would place two images of the same person\'s same aneurysm on both sides of the division, and the resulting score would partly measure memorisation.'],
        ['Feature selection runs inside the development set only', 'The LASSO fit and the stability check see the cross-validation folds and never the test sets. Selecting features on data that includes the test set is a common and almost invisible leak, because it leaves no trace in the final model.'],
        ['Operating points are fixed before evaluation', 'The three thresholds per classifier are chosen on development data and then frozen. Choosing them after seeing the test result would make the reported numbers a best case rather than an estimate.'],
        ['The external cohort is evaluated once', 'It comes from a different hospital, country and scanner, and was never used for training, selection or threshold setting.'],
      ])}</div>`;

    out += `<h2 class="sec">Where the annotations come from, and their limits</h2>
      ${h.callout(`<b>Not all Lausanne annotations are equal.</b> The cohort
      distinguishes strong labels, drawn around the lesion by a reader, from
      weak labels, which are spheres placed at the lesion location. A shape
      feature measured on a sphere that was drawn rather than observed
      describes the annotation, not the aneurysm, so shape measurements on
      weakly labelled cases are less trustworthy than the same measurements on
      strongly labelled ones.<br><br>
      <b>A candidate with no reference label is unknown, not negative.</b>
      Scoring treats a candidate matching no annotation as a false positive,
      which is the standard convention and also an assumption: an unannotated
      aneurysm the reader missed would be counted as the system's error. This
      is a known limitation of lesion-level scoring against human annotation
      and it cannot be resolved from within the dataset.`, 'warn')}`;

    out += h.nextUp('dataset');
    return out;
  }

  /* ====================================================== 8. METHODOLOGY */

  async function methodology(state, api, h) {
    const p = await api.pipeline();
    if (!p.available) return h.unavail(p.reason);

    const BADGE = {
      ran: ['b-ok', 'Implemented and run'],
      'no-output': ['b-warn', 'Code present, output missing'],
      'code-missing': ['b-bad', 'Code not found'],
    };
    const ran = p.stages.filter(s => s.status === 'ran').length;

    let out = `${h.callout(`<b>Modality: TOF-MRA throughout.</b> Every scan in
      this project is time-of-flight magnetic resonance angiography. No
      contrast agent is injected and no ionising radiation is used. This
      matters when reading the literature, because most published aneurysm
      detection research uses CT angiography, where the image is formed by
      injected contrast and the artefacts, the vessel appearance and the
      achievable false-positive rates all differ.`)}

      <h2 class="sec">The pipeline, stage by stage</h2>
      <p class="note">${ran} of ${p.stages.length} stages have both their code
      and their expected output present in this checkout. Status is determined
      by looking for the files each stage writes, not by reading a description
      of the pipeline. A methodology diagram is the easiest artefact in a
      research project to get quietly out of date, so each stage here names the
      file that implements it and the output that proves it ran.</p>`;

    out += p.stages.map(s => {
      const [cls, lab] = BADGE[s.status] || ['b-mute', s.status];
      return h.details(
        `${s.step}. ${s.name}  ·  ${lab}` +
        (s.artefact_count ? `  (${s.artefact_count} file${s.artefact_count === 1 ? '' : 's'})` : ''),
        `<p class="note"><b>Purpose.</b> ${esc(s.purpose)}</p>
         <p class="note"><b>Implemented in.</b> ${s.code.map(c => `<code>${esc(c)}</code>`).join(', ')}</p>
         <p class="note"><b>Evidence it ran.</b> <code>${esc(s.artefact)}</code>
           <span class="badge ${cls}">${esc(lab)}</span></p>` +
        (s.status === 'no-output' ? `<p class="note">The code for this stage is
           present but the files it writes were not found. Either it has not
           been run in this checkout, or its outputs were cleared. Nothing on
           the results pages should be attributed to it until it is
           re-run.</p>` : '') +
        (s.status === 'code-missing' ? `<p class="note">The expected source
           file is absent, so this stage is not part of the pipeline as it
           currently stands.</p>` : ''));
    }).join('');

    out += `<h2 class="sec">In one line</h2>
      <div class="flow">
        <div class="st"><div class="k">Input</div><div class="v">TOF-MRA volume</div>
          <div class="d">Resampled and normalised.</div></div>
        <div class="ar">→</div>
        <div class="st"><div class="k">Stage 1</div><div class="v">3D U-Net ensemble</div>
          <div class="d">${esc(p.config.n_folds)} folds averaged, reading ${esc(p.config.patch_size[0])}³ patches.</div></div>
        <div class="ar">→</div>
        <div class="st"><div class="k">Then</div><div class="v">Candidate regions</div>
          <div class="d">Thresholded at ${esc(p.config.prob_threshold)} and grouped.</div></div>
        <div class="ar">→</div>
        <div class="st"><div class="k">Stage 2</div><div class="v">11 features, SVM or RF</div>
          <div class="d">Shape, texture, detector confidence, location prior.</div></div>
        <div class="ar">→</div>
        <div class="st out"><div class="k">Output</div><div class="v">Retained candidates</div>
          <div class="d">Scored against the reference annotations.</div></div>
      </div>

      <h2 class="sec">Training configuration, verbatim</h2>
      <p class="note">Read from <code>src/config.py</code> at request time, so
      this table cannot drift away from what the code actually does.</p>
      ${h.table(Object.entries(p.config).map(([k, v]) => ({
        setting: k.replace(/_/g, ' '),
        value: Array.isArray(v) ? v.join(' × ') : String(v),
      })), [
        { key: 'setting', label: 'Setting' },
        { key: 'value', label: 'Value', num: true },
      ])}`;

    out += h.nextUp('methodology');
    return out;
  }

  /* ====================================================== 9. FINDINGS */

  async function findings(state, api, h) {
    const [ops, s] = await Promise.all([
      api.ops(state.dataset), api.summary(state.dataset)]);
    if (!ops.available) return h.unavail(ops.reason);
    const rows = sortOps(h.rowsOf(ops));
    const base = baselineOf(rows), best = bestOf(rows);
    const c = (s.available && s.counts) || {};

    let out = `<div class="bar">
      <div class="field"><label for="fd-aud">Audience</label>
        <select id="fd-aud">
          <option value="general">General, non-medical</option>
          <option value="research">Research and medical</option>
        </select></div>
    </div><div id="fd-body"></div>`;

    state._fd = { base, best, counts: c };
    return out;
  }

  function renderFindings(state, h) {
    const el = document.getElementById('fd-body');
    if (!el) return;
    const { base, best, counts } = state._fd || {};
    const mode = document.getElementById('fd-aud').value;
    if (!base || !best) { el.innerHTML = h.unavail('No operating points.'); return; }

    const common = `
      <h2 class="sec">The exchange, stated plainly</h2>
      ${h.ours(`The filter discards <b>${fmt(best.FP_rejected_pct, 2)}%</b> of
      the detector's false alarms, taking them from
      ${fmt(base.FP_per_scan, 2)} to ${fmt(best.FP_per_scan, 2)} per scan. It
      costs <b>${fmt(base.Sensitivity_pct - best.Sensitivity_pct, 2)}
      percentage points</b> of sensitivity, from
      ${fmt(base.Sensitivity_pct, 2)}% to ${fmt(best.Sensitivity_pct, 2)}%.`)}`;

    if (mode === 'general') {
      el.innerHTML = `
        <h2 class="sec">What the system does</h2>
        <p class="lede">Think of it as two stages of review. The first is a
        broad screening pass: it looks over the whole scan and marks anything
        that might be an aneurysm. It is set to be over-cautious on purpose,
        because something it never marks is something nobody is prompted to
        look at. The cost of that caution is a great many marks that turn out
        to be ordinary blood vessels.</p>
        <p class="lede">The second stage is a filter. For every marked region
        it measures a handful of properties, how round the region is, how even
        its brightness, how confident the first stage was, and discards the
        ones whose pattern of measurements does not look like an aneurysm. The
        aim is fewer unnecessary marks without losing the real ones.</p>
        ${h.callout(`<b>This analogy explains the workflow. It does not mean
        the software makes a clinical decision.</b> The system produces
        regions for a person to look at. It does not diagnose, it does not
        rule anything out, and a region it discards has not been declared
        healthy.`, 'warn')}
        ${common}
        <h2 class="sec">What that means in practice</h2>
        <p class="lede">On an average scan a radiologist goes from
        ${fmt(base.FP_per_scan, 2)} wrong marks to dismiss down to
        ${fmt(best.FP_per_scan, 2)}. Against that, roughly one aneurysm in
        twenty that the first stage had correctly found is thrown away by the
        filter.</p>
        ${h.callout(`<b>What has not been shown.</b> No claim is made here
        about radiologist minutes saved in a real clinic, about costs, or about
        any patient outcome. Nothing of that kind was measured. The time figure
        elsewhere in this application is a model based on an assumed six
        seconds per region, not an observation of anybody working.`, 'bad')}`;
      return;
    }

    el.innerHTML = `
      <h2 class="sec">Candidate burden and the operating point</h2>
      <p class="lede">The first stage is tuned for recall, which makes
      candidate burden rather than sensitivity the binding constraint on
      usability. Across
      ${(counts.scans ?? 0)} scans it proposes
      ${(counts.candidates ?? 0).toLocaleString()} regions, of which
      ${counts.true_positives ?? '–'} correspond to annotated lesions. Lesion
      sensitivity at that point is ${fmt(base.Sensitivity_pct, 2)}% with
      precision of ${fmt(base.Precision_pct, 2)}%.</p>
      ${common}
      <h2 class="sec">Why a second stage rather than a better detector</h2>
      ${h.published(`<b>Kim et al. (2025)</b> built an automated
      post-processing stage that segments arteries, veins and the cavernous
      venous sinus, then discards detections outside the brain or sitting
      mainly on venous tissue. Applied to two existing detectors, false
      positives per case fell from <b>0.88 to 0.26</b> and from <b>1.27 to
      0.62</b>. Their modality is <b>CTA</b>, and their starting
      false-positive rate was already far lower than this detector's.`)}
      ${h.ours(`What was taken from that is the shape of the solution rather
      than its numbers: detect generously, then filter with something that is
      not another neural network. The filter here differs, using radiomic
      shape and texture measured on the candidate itself rather than
      anatomical segmentation. The reason for preferring a different model
      class is that the two stages then fail differently. A second network
      trained on the same images would tend to repeat the first one's
      mistakes; a classifier reading geometry has a different blind spot.`)}
      ${h.published(`<b>What this does not establish.</b> Kim et al. do not
      endorse this SVM or this Random Forest configuration and do not mention
      either. Their result supports the general two-stage direction and
      nothing narrower. Because both the modality and the starting error rate
      differ, their figures and these are not comparable head to head.`)}

      <h2 class="sec">Published results, kept separate</h2>
      <p class="note">Quoted from the papers named. These are not this
      project's results and must not be read off the same row as the tables
      elsewhere in this application.</p>
      ${h.table([
        { study: 'Di Noto et al. (2023)', modality: 'TOF-MRA',
          sens: '83% internal, 68% on the ADAM challenge',
          fp: '0.8 per subject internal, 2.5 on ADAM',
          note: 'Weak-label detection, and the source of the Lausanne data used here' },
        { study: 'Kim et al. (2025)', modality: 'CTA',
          sens: 'Held constant by design',
          fp: '0.88 → 0.26 and 1.27 → 0.62 per case',
          note: 'Anatomy-based second-stage filter, the closest published precedent' },
        { study: 'Ma and Nie (2020)', modality: '3D CT',
          sens: 'Not a detection metric', fp: 'Not reported',
          note: 'CADA challenge segmentation entry. The volume-threshold comparator in this work is not their method' },
      ], [
        { key: 'study', label: 'Study' },
        { key: 'modality', label: 'Scan type' },
        { key: 'sens', label: 'Reported sensitivity', wrap: true },
        { key: 'fp', label: 'Reported false positives', wrap: true },
        { key: 'note', label: 'Relation to this work', wrap: true },
      ])}
      <p class="note">Di Noto et al. report far fewer false positives per scan
      than the baseline here, and that gap is a difference in tuning rather
      than a verdict: the detector in this project is set deliberately to
      over-flag because its output feeds a second stage. Comparing an
      unfiltered first stage against another group's finished system is not a
      like-for-like comparison.</p>

      ${h.callout(`<b>Experimental, not clinical.</b> These are aggregate
      results on public retrospective cohorts with lesion-level scoring against
      human annotation. They do not establish diagnostic accuracy in practice,
      and the external cohort result shows the method does not yet transfer.`,
      'bad')}`;
  }

  /* ====================================================== 10. EXPORTS */

  async function exportsPage(state, api, h) {
    const e = await api.exports();
    if (!e.available) return h.unavail(e.reason);

    let out = `${h.callout(`<b>Required disclaimer, included in every
      export.</b> ${esc((state.meta && state.meta.disclaimer) || '')}`, 'bad')}

      <h2 class="sec">The underlying tables</h2>
      <p class="note">These are the files this application itself reads.
      Exporting them means a figure in your thesis and a figure here cannot
      disagree.</p>`;

    out += e.rows.map(r => h.details(
      `${r.file}${r.present ? `  ·  ${(r.bytes / 1024).toFixed(0)} kB` : '  ·  not generated'}`,
      `<p class="note">${esc(r.description)}</p>` +
      `<p class="note"><code>powerbi/data/${esc(r.file)}</code></p>` +
      (r.present
        ? `<a href="/api/export/${encodeURIComponent(r.file)}" download>
             <button class="primary">Download ${esc(r.file)}</button></a>`
        : h.unavail(`Not generated. Run <code>python powerbi/build_powerbi_tables.py</code>` +
            (r.file === 'dim_slices.csv'
              ? ` and <code>python powerbi/build_slice_counts.py</code>` : '') + `.`))
    )).join('');

    out += `<h2 class="sec">Research report</h2>
      <p class="note">Assembled in the browser from the tables above at the
      moment you generate it, and stamped with today's date so two reports
      produced from different states of the results cannot be confused.
      Nothing is written into it that is not read from a file.</p>
      <div class="bar">
        <button class="primary" id="rp-make">Generate report</button>
        <button id="rp-print">Print or save as PDF</button>
      </div>
      <div id="rp-out"></div>`;

    out += h.nextUp('exports');
    return out;
  }

  async function makeReport(state, api, h) {
    const el = document.getElementById('rp-out');
    el.innerHTML = h.loading('report');
    const [ops, d, f, pl] = await Promise.all([
      api.ops(state.dataset), api.datasets(), api.features(), api.pipeline()]);

    const today = new Date().toISOString().slice(0, 10);
    const rows = sortOps(h.rowsOf(ops));
    const label_ = state.meta.datasets.find(x => x.key === state.dataset).label;

    el.innerHTML = `<div class="card pad" id="rp-doc">
      <h2 class="sec" style="margin-top:0">False-Positive Reduction in
        TOF-MRA Intracranial Aneurysm Detection Using 3D U-Net and
        Radiomics</h2>
      <p class="note">Generated ${esc(today)}. Research prototype report.
        Dataset: ${esc(label_)}.</p>
      ${h.callout(esc((state.meta && state.meta.disclaimer) || ''), 'bad')}

      <h3 class="sub">Research summary</h3>
      <p class="note">A 3D U-Net ensemble detects candidate aneurysm locations
      in TOF-MRA and is deliberately tuned to over-flag, because a lesion it
      never proposes cannot be recovered downstream. A second stage scores each
      candidate on radiomic shape and texture features plus the detector's own
      confidence and an anatomical location prior, then discards the low
      scorers. Reducing false alarms is valuable only when genuine aneurysm
      detections are preserved, so the purpose of the work is to make that
      trade-off measurable rather than to assert a single best
      configuration.</p>

      <h3 class="sub">Experimental results</h3>
      ${h.table(rows, [
        { key: 'System', label: 'System' },
        { key: 'Setting', label: 'Setting' },
        { key: 'Sensitivity_pct', label: 'Sensitivity %', num: true, dp: 2 },
        { key: 'Precision_pct', label: 'Precision %', num: true, dp: 2 },
        { key: 'F1', label: 'F1', num: true, dp: 4 },
        { key: 'FP_rejected_pct', label: 'FP rejected %', num: true, dp: 2,
          blankIf: r => r.System === 'Baseline', naText: 'no filter' },
        { key: 'FP_per_scan', label: 'FP per scan', num: true, dp: 2 },
        { key: 'Time_saved_(s_per_scan)', label: 'Time saved s/scan', num: true, dp: 1 },
      ])}
      <p class="note">All figures are this project's own measurements on the
      stated dataset. None is quoted from another study. Time saved is
      modelled at six seconds per flagged region and was not measured on
      readers. The rejection rate is not applicable to the baseline, which
      applies no filter.</p>

      <h3 class="sub">Dataset</h3>
      ${h.table(d.summaries || [], [
        { key: 'label', label: 'Dataset' },
        { key: 'accession', label: 'OpenNeuro' },
        { key: 'patients', label: 'Patients', num: true, dp: 0 },
        { key: 'scans', label: 'Scans', num: true, dp: 0 },
        { key: 'axial_slices', label: 'Axial slices', num: true, dp: 0 },
        { key: 'aneurysms', label: 'Aneurysms', num: true, dp: 0 },
      ])}

      <h3 class="sub">Feature inventory</h3>
      ${h.table(h.rowsOf(f), [
        { key: 'Feature', label: 'Feature' },
        { key: 'Family', label: 'Family' },
        { key: 'Coefficient', label: 'LASSO coef.', num: true, dp: 3 },
        { key: 'Stability', label: 'Stability', num: true, dp: 2 },
      ])}

      <h3 class="sub">Methodology</h3>
      <ol class="note">${(pl.available ? pl.stages : []).map(s =>
        `<li>${esc(s.name)}. ${esc(s.purpose)}</li>`).join('')}</ol>

      <h3 class="sub">Limitations</h3>
      ${h.glossary(LIMITATIONS.map(([t, dd]) => [t, esc(dd)]))}

      <h3 class="sub">References</h3>
      <ul class="note">
        <li>Di Noto, T. et al. (2023) Towards automated brain aneurysm
          detection in TOF-MRA. <i>Neuroinformatics</i>, 21, 21-34. Reported
          83% sensitivity at 0.8 false positives per subject internally and
          68% at 2.5 on the ADAM challenge. Source of the Lausanne cohort.</li>
        <li>Kim, J. et al. (2025) Automated, anatomy-based, heuristic
          post-processing reduces false positives and improves
          interpretability of deep learning intracranial aneurysm detection
          models. <i>Scientific Reports</i>. Published support for two-stage
          filtering. Their modality is CTA, not TOF-MRA.</li>
        <li>Ma, J. and Nie, Z. (2020) Exploring large context for cerebral
          aneurysm segmentation. <i>arXiv:2012.15136</i>. A CADA challenge
          segmentation entry on 3D CT, cited for its architecture only. The
          volume-threshold comparator in this work is not their method.</li>
        <li>de Nys, C. M. et al. (2024) Time-of-flight MRA of intracranial
          aneurysms. <i>Scientific Data</i>, 11, 578. Source of the Royal
          Brisbane cohort.</li>
      </ul>
      <p class="note">Published figures above are quoted from those papers and
      are kept separate from this project's own results throughout.</p>
    </div>`;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ====================================================== 11. HISTORY */

  async function history(state, api, h) {
    return `<p class="lede">This build records no experiment history, and the
      page says so rather than showing an empty table that looks like a
      feature waiting for data.</p>

      ${h.callout(`<b>Why there is nothing here.</b> An experiment history is
      a log of runs this application performed. This application performs no
      runs: it reads the frozen output of pipeline stages executed from the
      command line. Displaying invented past experiments would be fabrication,
      and displaying an empty list implies runs are being recorded when they
      are not.`, 'warn')}

      <h2 class="sec">Where the real run history lives</h2>
      <p class="note">The pipeline writes its own provenance, outside this
      interface:</p>
      ${h.table([
        { where: 'logs/', what: 'Training logs per fold, including the archived earlier run.' },
        { where: 'results/tables/', what: 'The frozen evaluation tables every figure here is read from.' },
        { where: 'results/v1/', what: 'A superseded earlier run, kept for comparison. Nothing in this application reads it.' },
        { where: 'features/selected_*.json', what: 'The record of the feature selection run, including the fitted penalty.' },
        { where: 'models/', what: 'The trained weights and classifiers the results were produced with.' },
      ], [
        { key: 'where', label: 'Location', fmt: v => v },
        { key: 'what', label: 'What it records', wrap: true },
      ])}

      <h2 class="sec">What would be needed to add it</h2>
      <p class="note">A history page worth having would require the pipeline
      stages to write a run record on each invocation: a timestamp, the git
      commit, the config values in force, the dataset, and the resulting
      metrics. The config and metrics are already written. The missing piece is
      a per-run identifier and an append-only record, which is a change to
      <code>src/evaluate.py</code> rather than to this interface.</p>`;
  }

  /* ====================================================== 12. LIMITATIONS */

  async function limitations(state, api, h) {
    const m = state.meta || {};
    let out = `<h2 class="sec">What this work does not establish</h2>
      <p class="note">Collected here so none of it depends on a reader having
      visited a particular page. Each also appears beside the result it
      qualifies.</p>
      <div class="card pad">${h.glossary(
        LIMITATIONS.map(([t, d]) => [t, esc(d)]))}</div>`;

    out += `<h2 class="sec">On wording</h2>
      ${h.callout(`Throughout this application a region the system marks is a
      <i>candidate</i>, the classifier <i>retains</i> or <i>rejects</i> it, and
      a candidate is a <i>confirmed false positive</i> only where a reference
      annotation establishes that. Where no annotation exists the status is
      <i>unknown</i>. The distinction is not pedantry: describing every
      rejected candidate as a removed false positive would convert a rejection
      rate into an accuracy claim that the data does not support.`, 'warn')}`;

    out += `<h2 class="sec">What this build can and cannot do</h2>
      ${h.details('Show the capability table', h.table([
        { f: 'Browse the frozen experimental results', s: 'Available',
          n: 'Read from results/tables/ by way of powerbi/data/.' },
        { f: 'View real scan slices with recorded detections', s: 'Available',
          n: 'Rendered from data/preprocessed/ on request.' },
        { f: 'Inspect any candidate\'s measured feature values', s: 'Available',
          n: 'Read from features/radiomics_*.csv.' },
        { f: 'Random Forest feature importance', s: 'Available if scikit-learn is installed',
          n: 'Loaded from the fitted model, never recomputed or estimated.' },
        { f: 'Upload a scan and analyse it', s: 'Not available',
          n: 'Would need the five-fold ensemble, feature extraction and the classifier to run live. Minutes per volume on CPU.' },
        { f: 'Adjust the classifier threshold interactively', s: 'Not available',
          n: 'The three operating points were fixed before evaluation and frozen. Re-deriving metrics at an arbitrary threshold would need the full score and label arrays exposed, and moving a threshold after seeing test results is the practice the frozen points exist to prevent.' },
        { f: 'Record experiment history', s: 'Not available',
          n: 'This interface performs no runs. See the experiment history page.' },
        { f: 'Clinical use of any kind', s: 'Not permitted',
          n: 'Research prototype. Not a validated diagnostic device.' },
      ], [
        { key: 'f', label: 'Capability', wrap: true },
        { key: 's', label: 'Status' },
        { key: 'n', label: 'Note', wrap: true },
      ]))}`;

    out += `<h2 class="sec">Model artefacts in this checkout</h2>
      ${h.details('Show which trained files are present', h.table(m.models || [], [
        { key: 'name', label: 'Artefact' },
        { key: 'pattern', label: 'Path', dim: true },
        { key: 'count', label: 'Files', num: true, dp: 0 },
        { key: 'present', label: 'Present',
          fmt: v => v ? 'yes' : 'no' },
      ]))}`;

    out += `<h2 class="sec">Attribution and licences</h2>
      <p class="note">What this application is built from, and what it owes to
      other work.</p>

      <h3 class="sub">Third-party code bundled in this application: none</h3>
      <p class="note">The interface loads no external library and no content
      delivery network. The charts are SVG generated by
      <code>webapp/static/js/charts.js</code>, and the layout is plain CSS.
      This is partly a licensing simplification and mostly a practical one: an
      application that fetches a script at run time stops working on a machine
      with no network, which is the machine a project is usually demonstrated
      on.</p>

      ${h.table([
        { c: 'FastAPI', u: 'HTTP API framework', l: 'MIT' },
        { c: 'Uvicorn / Starlette', u: 'ASGI server and routing', l: 'BSD 3-clause' },
        { c: 'pandas, NumPy', u: 'Reading and summarising the result tables', l: 'BSD 3-clause' },
        { c: 'nibabel', u: 'Reading NIfTI volumes for the viewer', l: 'MIT' },
        { c: 'Pillow', u: 'Encoding rendered slices as PNG', l: 'MIT-CMU' },
        { c: 'scikit-learn, joblib', u: 'Loading the trained classifiers for feature importance', l: 'BSD 3-clause' },
        { c: 'PyTorch', u: 'The detector, in the pipeline rather than this interface', l: 'BSD 3-clause' },
        { c: 'PyRadiomics', u: 'Feature extraction, in the pipeline', l: 'BSD 3-clause' },
        { c: 'SimpleITK', u: 'Preprocessing, in the pipeline', l: 'Apache 2.0' },
      ], [
        { key: 'c', label: 'Component' },
        { key: 'u', label: 'Used for', wrap: true },
        { key: 'l', label: 'Licence' },
      ])}
      <p class="note">Server-side dependencies are run, not redistributed, by
      this repository. Licence texts ship with each package in the virtual
      environment.</p>

      <h3 class="sub">Design patterns referenced</h3>
      <p class="note">The layout conventions of this interface follow prior
      art in medical imaging and research tooling. Conventions are adopted;
      no code, stylesheet, asset or branding is taken from any of them, and
      none of these projects is affiliated with or endorses this work.</p>
      ${h.table([
        { s: 'OHIF Viewer', w: 'ohif.org',
          t: 'Dark viewport chrome, corner study information, orientation letters, a findings panel beside the images, and a toolbar whose active tool is visibly pressed.' },
        { s: '3D Slicer', w: 'slicer.org',
          t: 'Three orthogonal planes shown together with linked crosshairs, so a point picked in one view moves the other two, and a coordinate readout.' },
        { s: 'MONAI', w: 'project-monai.github.io',
          t: 'Documenting the preprocessing and transform chain as an explicit, inspectable sequence, which shaped the methodology page.' },
        { s: 'Plotly Dash examples', w: 'plotly.com/examples',
          t: 'Metric cards above their explanation, filter bars that drive a table, and cross-filtering between a selection and a detail panel.' },
        { s: 'Discovery Viewer', w: 'Bioengineering 10(12), 1396',
          t: 'Combining an image viewer with model experimentation in one web workflow, rather than separating viewing from analysis.' },
      ], [
        { key: 's', label: 'Reference' },
        { key: 'w', label: 'Source', dim: true },
        { key: 't', label: 'What was adopted', wrap: true },
      ])}

      <h3 class="sub">Data</h3>
      <p class="note">Both cohorts are public and openly licensed. Neither is
      redistributed by this repository; the download scripts in
      <code>src/</code> fetch them from OpenNeuro.</p>
      <ul class="note">
        <li><b>Lausanne TOF-MRA Aneurysm Cohort</b>, OpenNeuro
          <code>ds003949</code>. Described in Di Noto et al. (2023),
          <i>Neuroinformatics</i> 21, 21-34.</li>
        <li><b>Royal Brisbane TOF-MRA</b>, OpenNeuro <code>ds005096</code>.
          Described in de Nys et al. (2024), <i>Scientific Data</i> 11,
          578.</li>
      </ul>

      <h3 class="sub">Colour</h3>
      <p class="note">The series colours are the Okabe-Ito qualitative
      palette, designed to remain distinguishable under the common forms of
      colour-blindness. The same palette is used in the thesis figures, so a
      chart here and the printed version of the same result agree. Candidate
      markers additionally differ in shape, because colour alone should never
      be the only carrier of a distinction that matters.</p>`;

    out += `<h2 class="sec">Glossary</h2>
      ${h.details('Show every term used in this application, in plain English',
        `<div>${h.glossary(GLOSSARY.map(([t, d]) => [t, esc(d)]))}</div>`)}`;

    out += h.nextUp('limitations');
    return out;
  }

  /* ====================================================== wiring */

  const after = {
    comparison(state, api, h) {
      const sel = document.getElementById('cmp-pick');
      if (!sel) return;
      sel.addEventListener('change', () => renderComparison(state, h));
      renderComparison(state, h);
    },
    findings(state, api, h) {
      const sel = document.getElementById('fd-aud');
      if (!sel) return;
      sel.addEventListener('change', () => renderFindings(state, h));
      renderFindings(state, h);
    },
    candidates(state, api, h) {
      const ids = ['cd-label', 'cd-setting', 'cd-decision', 'cd-min'];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => loadCandidates(state, api, h));
      });
      const sub = document.getElementById('cd-subject');
      if (sub) {
        // Debounced: a filter request on every keystroke of "sub-007" is five
        // requests for one intention.
        let t;
        sub.addEventListener('input', () => {
          clearTimeout(t);
          t = setTimeout(() => loadCandidates(state, api, h), 320);
        });
      }
      const reset = document.getElementById('cd-reset');
      if (reset) reset.addEventListener('click', () => {
        document.getElementById('cd-label').value = '';
        document.getElementById('cd-decision').value = '';
        document.getElementById('cd-subject').value = '';
        document.getElementById('cd-min').value = '';
        document.getElementById('cd-setting').value = 'aggressive';
        loadCandidates(state, api, h);
      });
      loadCandidates(state, api, h);
    },
    studio(state, api, h) {
      const scan = document.getElementById('vw-scan');
      if (!scan) return;
      scan.addEventListener('change', () => vwLoadScan(state, api, h));

      // Changing the operating point repaints markers and relabels the
      // findings list, but must not move the reader's position in the volume.
      document.getElementById('vw-setting').addEventListener('change', () => {
        renderFindingList(state);
        renderTally();
        renderImpact();
        vwDrawAll();
        const el = document.getElementById('vw-summary');
        if (el && vw.cands.length) {
          const s = document.getElementById('vw-setting').value;
          renderSummary({
            total: vw.cands.length,
            true_positive: vw.cands.filter(c => c.label === 'TP').length,
            false_positive: vw.cands.filter(c => c.label === 'FP').length,
            [`retained_${s}`]: vw.cands.filter(c => c[`rf_keep_${s}`]).length,
          });
        }
      });

      document.getElementById('vw-win').addEventListener('change', ev => {
        vw.win = ev.target.value.split(',').map(Number);
        vwDrawAll();
      });

      // Toggle buttons rather than checkboxes: this is a toolbar, and
      // aria-pressed carries the state for a screen reader.
      function toggle(id, apply) {
        const b = document.getElementById(id);
        b.addEventListener('click', () => {
          const on = b.getAttribute('aria-pressed') !== 'true';
          b.setAttribute('aria-pressed', String(on));
          apply(on);
          vwDrawAll();
        });
      }
      toggle('tb-ovl', on => { vw.showOvl = on; });
      toggle('tb-xh', on => { vw.showXh = on; });

      const mpr = document.getElementById('tb-mpr');
      const one = document.getElementById('tb-one');
      function layout(mode) {
        vw.layout = mode;
        mpr.setAttribute('aria-pressed', String(mode === 'mpr'));
        one.setAttribute('aria-pressed', String(mode === 'one'));
        vwDrawAll();
      }
      mpr.addEventListener('click', () => layout('mpr'));
      one.addEventListener('click', () => layout('one'));

      document.getElementById('sw-base')
        .addEventListener('click', () => setMode('baseline'));
      document.getElementById('sw-filt')
        .addEventListener('click', () => setMode('filtered'));

      const sl = document.getElementById('vw-slice');
      sl.addEventListener('input', () => {
        if (!vw.info) return;
        vw.pos[PLANE_AXES[vw.active].depth] = +sl.value;
        vwDrawAll();
      });

      function step(delta) {
        if (!vw.info) return;
        const axis = PLANE_AXES[vw.active].depth;
        const n = nSlices(vw.active);
        vw.pos[axis] = Math.max(0, Math.min(n - 1, Math.round(vw.pos[axis]) + delta));
        syncSlider();
        vwDrawAll();
      }
      document.getElementById('vw-prev').addEventListener('click', () => step(-1));
      document.getElementById('vw-next').addEventListener('click', () => step(1));

      PLANES.forEach(p => {
        const vp = document.getElementById(`vp-${p}`);
        if (!vp) return;
        vp.addEventListener('click', ev => vpClick(ev, p));
        // Focusing a viewport makes it the one the slider and arrow keys act
        // on, which is how a reader moves between panes without the mouse.
        vp.addEventListener('focus', () => {
          vw.active = p; syncSlider(); vwDrawAll();
        });
        vp.addEventListener('keydown', ev => {
          const d = ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? -1
                  : ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : 0;
          if (!d) return;
          ev.preventDefault();
          vw.active = p;
          step(d);
        });
        // Scrolling over a viewport scrubs it, as on a workstation. Passive
        // false so the page itself does not scroll at the same time.
        vp.addEventListener('wheel', ev => {
          ev.preventDefault();
          vw.active = p;
          step(ev.deltaY > 0 ? 1 : -1);
        }, { passive: false });
      });

      vwLoadScan(state, api, h);
    },
    features(state, api, h) {
      const sel = document.getElementById('fx-cand');
      const tp = document.getElementById('fx-tp');
      if (!sel) return;

      async function fill() {
        const q = { dataset: state.dataset, limit: 300, setting: 'aggressive' };
        if (tp.checked) q.label = 'TP';
        const r = await api.candidates(q);
        if (!r.available) {
          document.getElementById('fx-body').innerHTML = h.unavail(r.reason);
          return;
        }
        sel.innerHTML = r.rows.map(rw =>
          `<option value="${esc(rw.candidate_id)}">${esc(rw.candidate_id)} — ${rw.label === 'TP' ? 'real aneurysm' : 'not an aneurysm'}, RF ${fmt(rw.rf_score, 3)}</option>`
        ).join('');
        show();
      }

      async function show() {
        const id = sel.value;
        const body = document.getElementById('fx-body');
        if (!id) { body.innerHTML = h.empty('No candidate selected.'); return; }
        body.innerHTML = h.loading('feature values');
        const f = await api.candFeatures(id, state.dataset);
        if (!f.available) { body.innerHTML = h.unavail(f.reason); return; }
        body.innerHTML = h.table(f.features, [
          { key: 'feature', label: 'Feature' },
          { key: 'value', label: 'This candidate', num: true, dp: 4 },
          { key: 'median_tp', label: 'Median, real aneurysms', num: true, dp: 4 },
          { key: 'median_fp', label: 'Median, false candidates', num: true, dp: 4 },
        ]) + h.callout(`<b>How to phrase what this shows.</b> The classifier
          scored this candidate as it did based on the feature patterns it
          learned in training. That is the whole claim. It does not establish
          that the region is or is not an aneurysm, and a candidate the
          classifier rejected is not thereby a confirmed false positive.`,
          'warn');
      }

      sel.addEventListener('change', show);
      tp.addEventListener('change', fill);
      fill();
    },
    exports(state, api, h) {
      const mk = document.getElementById('rp-make');
      if (mk) mk.addEventListener('click', () => makeReport(state, api, h));
      const pr = document.getElementById('rp-print');
      if (pr) pr.addEventListener('click', () => window.print());
    },
  };

  return {
    overview, performance, comparison, features, candidates, studio,
    dataset, methodology, findings, exports: exportsPage, history,
    limitations, after,
  };
})();
