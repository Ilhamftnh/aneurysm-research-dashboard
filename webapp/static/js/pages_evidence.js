/* Gain and loss, generalisation, workflow, examiner view, readiness, glossary.
 *
 * The organising idea of these pages is that the uncomfortable half of this
 * project's result is as prominent as the flattering half. The false-positive
 * reduction is large and significant; the sensitivity cost is real and,
 * externally, significant too. A dashboard that put the first on the front
 * page and the second in a limitations appendix would be a misleading
 * artefact, however accurate each individual number was.
 *
 * So the gain/loss page is a two-column ledger with both columns the same
 * width, the same padding and the same type scale, enforced in CSS rather
 * than left to editorial discipline; the external page leads with the
 * sensitivity collapse rather than with the preserved rejection rate; and the
 * examiner view labels every answer by how well the project actually supports
 * it, including the ones it cannot support at all.
 */
(function () {

  const esc = Charts.esc;
  const fmt = Charts.fmt;
  Pages.after = Pages.after || {};

  const OPS = [
    ['rf', 'aggressive', 'Random Forest, aggressive'],
    ['rf', 'primary', 'Random Forest, primary'],
    ['rf', 'conservative', 'Random Forest, conservative'],
    ['svm', 'aggressive', 'SVM, aggressive'],
    ['svm', 'primary', 'SVM, primary'],
    ['svm', 'conservative', 'SVM, conservative'],
  ];

  /* --------------------------------------------------------- gain / loss */

  let GL = { clf: 'rf', setting: 'aggressive' };

  Pages.gainloss = async function (state, api, h) {
    return `
      <div class="card">
        <h2 style="margin:0 0 6px">What did we gain &mdash; and what did we
          lose?</h2>
        <p class="note" style="margin:0;max-width:74ch">
          Both sides of the exchange, at the same size. Choose any locked
          operating point; both columns update together, from the candidate
          records rather than from a results table, so the two can be
          compared.</p>
        <div class="ex-tools" style="margin:14px 0 0">
          <div class="seg" id="gl-op" role="group" aria-label="Operating point">
            ${OPS.map(([c, s, lab], i) => `<button data-c="${c}" data-s="${s}"
              aria-pressed="${i === 0}">${esc(lab)}</button>`).join('')}
          </div>
        </div>
      </div>
      <div id="gl-body" style="margin-top:18px">${h.loading('the ledger')}</div>
      ${h.nextUp('gainloss')}`;
  };

  Pages.after.gainloss = function (state, api, h) {
    const box = document.querySelector('#gl-op');
    if (box) box.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      [...box.querySelectorAll('button')].forEach(x =>
        x.setAttribute('aria-pressed', String(x === b)));
      GL = { clf: b.dataset.c, setting: b.dataset.s };
      drawLedger(state, api, h);
    });
    drawLedger(state, api, h);
  };

  async function drawLedger(state, api, h) {
    const el = document.getElementById('gl-body');
    if (!el) return;
    const gl = await api.gainLoss({ dataset: state.dataset, clf: GL.clf,
                                    setting: GL.setting });
    if (!gl.available) { el.innerHTML = h.unavail(gl.reason); return; }
    const g = gl.gain, l = gl.loss;

    const missed = (gl.missed_lesion_scans || []);

    el.innerHTML = `
      <div class="ledger">
        <div class="side-gain">
          <h3>False alarms eliminated</h3>
          <p class="lede">What the reader no longer has to look at.</p>
          <div class="big">${g.fp_removed.toLocaleString()}</div>
          <span class="unit">of ${g.fp_before.toLocaleString()} false-positive
            regions removed &mdash; ${fmt(g.fp_rejected_pct, 2)}% &mdash;
            across ${gl.scans} scans.</span>
          <ul>
            <li>Flags per scan: <code>${fmt(g.fp_per_scan_before, 2)}</code>
              &rarr; <code>${fmt(g.fp_per_scan_after, 2)}</code>.</li>
            <li>Precision: <code>${fmt(g.precision_before_pct, 2)}%</code>
              &rarr; <code>${fmt(g.precision_after_pct, 2)}%</code> of flags
              are real.</li>
            <li>Statistically unambiguous internally: every scan in the cohort
              improved (Wilcoxon rank-biserial <code>r = 1.00</code>).</li>
          </ul>
        </div>
        <div class="side-cost">
          <h3>Real aneurysms lost</h3>
          <p class="lede">What the reader is no longer shown.</p>
          <div class="big">${l.lesions_lost_to_filter}</div>
          <span class="unit">aneurysms the detector had found and the filter
            then discarded. ${l.lesions_never_proposed} further lesion(s)
            were never proposed by the detector at all, so no filter could
            have kept them.</span>
          <ul>
            <li>Sensitivity: <code>${fmt(l.sensitivity_before_pct, 2)}%</code>
              &rarr; <code>${fmt(l.sensitivity_after_pct, 2)}%</code>
              (${l.lesions_detected_after} of ${l.lesions_annotated}
              annotated).</li>
            <li>Detected before filtering:
              <code>${l.lesions_detected_before}</code> of
              <code>${l.lesions_annotated}</code>.</li>
            <li>Each lost lesion is a patient whose aneurysm this system would
              not have surfaced.</li>
          </ul>
        </div>
      </div>

      ${h.callout(`<b>How to read the exchange.</b> A lower false-positive
        count is not by itself a better system. At this operating point the
        filter removes ${fmt(g.fp_rejected_pct, 2)}% of false alarms and gives
        up ${l.lesions_lost_to_filter} of ${l.lesions_detected_before}
        detections.
        ${/* The McNemar tests in statistics_test.json were computed for the
             primary configurations only. Quoting their p-values under the
             conservative or aggressive thresholds would attach a significance
             test to a comparison that was never run. */
          GL.setting === 'primary'
          ? `Internally that loss is not statistically significant &mdash;
             McNemar <i>p</i> = ${GL.clf === 'rf' ? '0.50 on 2' : '0.25 on 3'}
             discordant lesions &mdash; but with ${l.lesions_annotated}
             lesions the test has little power, so &ldquo;not
             significant&rdquo; is not &ldquo;no loss&rdquo;.`
          : `Significance was tested at the <b>primary</b> operating point
             only (McNemar, Baseline against each hybrid); no test was run for
             this threshold, so none is quoted here. At the primary point the
             internal loss is not significant.`}
        On the external cohort the equivalent loss <b>is</b> significant.
        <a href="#external">See the external result</a>.`, 'warn')}

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">The lesions nothing could have saved</h3>
        <p class="note" style="margin:0 0 12px;max-width:74ch">
          Stage 2 can only remove candidates, never add them. A lesion with no
          candidate at its location is unrecoverable by any filter, and has no
          candidate record to inspect &mdash; so it is listed by scan rather
          than given an invented marker.</p>
        ${missed.length ? h.table(missed, [
          { key: 'subject_id', label: 'Scan' },
          { key: 'n_gt_lesions', label: 'Annotated', num: true, dp: 0 },
          { key: 'n_detected_lesions', label: 'Proposed by Stage 1',
            num: true, dp: 0 },
          { key: 'n_missed_lesions', label: 'Never proposed', num: true, dp: 0 },
          { key: 'n_candidates', label: 'Candidates on this scan',
            num: true, dp: 0 },
        ]) : h.empty('No lesion in this cohort was missed by Stage 1.')}
        ${missed.length ? `<p class="note" style="margin:10px 0 0">
          Inspectable in the <a href="#scan">Scan Studio</a>: select
          <code>${esc(missed[0].subject_id)}</code>. The scan opens with its
          candidates shown, and the missed lesion is visible by its absence
          &mdash; there is no marker where one should be.</p>` : ''}
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">Modelled review time</h3>
        <p class="note" style="margin:0 0 12px;max-width:74ch">
          ${esc(gl.modelled_time.basis)} Move the assumption to see how much of
          this figure is the assumption rather than the result.</p>
        <div class="slider" style="max-width:380px">
          <label for="gl-sec">Assumed review seconds per candidate
            <b id="gl-secv">${gl.modelled_time.seconds_per_candidate}</b></label>
          <input type="range" id="gl-sec" min="1" max="30" step="0.5"
            value="${gl.modelled_time.seconds_per_candidate}">
        </div>
        <p style="margin:12px 0 0;font-size:1.02rem">
          <b class="count" style="font-family:var(--mono)" id="gl-saved">${
            fmt(gl.modelled_time.seconds_saved_per_scan, 1)}</b>
          seconds per scan &mdash;
          <span class="sup not_evaluated">modelled, not measured</span></p>
        <p class="note" style="margin:9px 0 0;max-width:70ch">
          No radiologist was timed at any point in this project. There is no
          reader study. This number is arithmetic on an assumption, and is
          reported as such rather than as a clinical benefit.</p>
      </div>

      <p class="note" style="margin:14px 0 0">Source:
        <code>${esc(gl.source)}</code> &middot; cohort
        ${esc(gl.label)} &middot; ${gl.scans} scans,
        ${gl.lesions_annotated} annotated aneurysms.</p>`;

    const sec = document.getElementById('gl-sec');
    if (sec) sec.addEventListener('input', async () => {
      document.getElementById('gl-secv').textContent = sec.value;
      const r = await api.gainLoss({ dataset: state.dataset, clf: GL.clf,
        setting: GL.setting, seconds_per_candidate: sec.value });
      if (r.available) {
        document.getElementById('gl-saved').textContent =
          fmt(r.modelled_time.seconds_saved_per_scan, 1);
      }
    });
  }

  /* ----------------------------------------------------------- external */

  Pages.external = async function (state, api, h) {
    const [int_, ext, ops] = await Promise.all([
      api.gainLoss({ dataset: 'internal', clf: 'rf', setting: 'aggressive' }),
      api.gainLoss({ dataset: 'external', clf: 'rf', setting: 'aggressive' }),
      api.ops('external'),
    ]);
    if (!ext.available) return h.unavail(ext.reason);

    const rows = h.rowsOf(ops);

    const cmp = (int_.available && ext.available) ? h.table([
      { k: 'Lesion sensitivity, detector alone',
        i: int_.loss.sensitivity_before_pct,
        e: ext.loss.sensitivity_before_pct, unit: '%' },
      { k: 'Lesion sensitivity, after filtering',
        i: int_.loss.sensitivity_after_pct,
        e: ext.loss.sensitivity_after_pct, unit: '%' },
      { k: 'False positives rejected', i: int_.gain.fp_rejected_pct,
        e: ext.gain.fp_rejected_pct, unit: '%' },
      { k: 'Flags per scan, detector alone',
        i: int_.gain.fp_per_scan_before, e: ext.gain.fp_per_scan_before,
        unit: '' },
      { k: 'Flags per scan, after filtering',
        i: int_.gain.fp_per_scan_after, e: ext.gain.fp_per_scan_after,
        unit: '' },
      { k: 'Aneurysms discarded by the filter',
        i: int_.loss.lesions_lost_to_filter,
        e: ext.loss.lesions_lost_to_filter, unit: '' },
    ], [
      { key: 'k', label: 'Measure', wrap: true },
      { key: 'i', label: 'Internal test (59 scans)', num: true, dp: 2 },
      { key: 'e', label: 'External — Brisbane (50 scans)', num: true,
        dp: 2 },
    ]) : '';

    return `
      <div class="card">
        <h2 style="margin:0 0 6px">Does it generalise? Partly &mdash; and the
          part that fails is the part that matters.</h2>
        <p class="note" style="margin:0;max-width:76ch">
          The entire system was frozen &mdash; the five-model ensemble, the
          eleven features, both classifiers and all three thresholds, all fixed
          on Lausanne development data &mdash; and run once on the Royal
          Brisbane cohort (OpenNeuro <code>ds005096</code>): a different
          institution, country and scanner platform, acquired across a
          fourteen-year span. No Brisbane data entered any fitting step.</p>
      </div>

      ${h.callout(`<b>The finding that has to be reported.</b> Internally,
        false-positive reduction is highly significant
        (<i>p</i> &lt; 10<sup>&minus;10</sup>, <i>r</i> = 1.00) while the
        change in lesion detection is <b>not</b> (McNemar
        <i>p</i> = 0.25&ndash;0.50). That is the pattern a false-positive
        filter should produce. <b>Externally the pattern breaks.</b> The
        reduction stays significant, but the loss of sensitivity becomes
        significant too &mdash; McNemar <i>p</i> = 0.001 for the SVM and
        <i>p</i> = 0.016 for the Random Forest, on 11 and 7 discordant lesions.
        Under domain shift the filter removes true aneurysms along with false
        alarms.`, 'bad')}

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 10px">Internal against external, same
          configuration</h3>
        ${cmp}
        <p class="note" style="margin:11px 0 0">
          Scan-level specificity is undefined on this cohort: every Brisbane
          subject has at least one aneurysm, so there are no negative scans to
          compute it from. It is shown as not applicable rather than as zero.</p>
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">Why &mdash; a specific, testable mechanism</h3>
        <p style="margin:0 0 12px;max-width:76ch;font-size:.92rem;
          line-height:1.62;color:var(--text-dim)">
          Not an appeal to unspecified domain shift. The
          <code>location_prior</code> feature carries the largest LASSO
          coefficient in the deployed classifier, and it is normalised by each
          volume&rsquo;s own bounding box &mdash; adequate within a cohort that
          shares a field of view and a brain-extraction procedure, and not
          across cohorts. The Brisbane volumes were brain-extracted by a
          different, approximate procedure, so the prior is evaluated in a
          shifted coordinate frame and misclassifies genuine lesions in
          under-represented positions. Atlas-based registration would be
          expected to remove the dependence. This is a limitation of the
          spatial prior as implemented, not of radiomic filtering in general.</p>
        ${h.table([
          { m: 'Standalone AUC of location_prior', i: 0.898, e: 0.794 },
          { m: 'Median prior, true positives', i: 0.5775, e: 0.166 },
          { m: 'Median prior, false positives', i: 0.0087, e: 0.0085 },
          { m: 'True positives with prior below 0.10', i: 0.100, e: 0.3455 },
        ], [
          { key: 'm', label: 'Measure', wrap: true },
          { key: 'i', label: 'Internal test', num: true, dp: 4 },
          { key: 'e', label: 'External', num: true, dp: 4 },
        ])}
        <p class="note" style="margin:11px 0 0">
          The true-positive shift is significant (permutation test, 20,000
          permutations, seed 42, <i>p</i> = 5&times;10<sup>&minus;5</sup>)
          while the false-positive distribution barely moves
          (<i>p</i> = 0.43). The prior stopped identifying lesions; it did not
          stop rejecting non-lesions. Source
          <code>results/tables/location_prior_shift.json</code>.</p>
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">What did survive the transfer</h3>
        <p class="note" style="margin:0 0 12px;max-width:76ch">
          The advantage over published prior art is preserved. The volume
          threshold reimplemented from Ma &amp; Nie&rsquo;s 1st-place MICCAI
          2020 ADAM entry rejects 11.44% of false positives on Brisbane; the
          radiomic filter rejects 80.65%. Internally the same comparison is
          12.41% against 82.49%. The ratio is if anything slightly better
          externally &mdash; what transfers is the contribution of radiomic
          filtering, not the detector&rsquo;s raw performance.</p>
        ${rows.length ? h.table(rows, [
          { key: 'System', label: 'System' },
          { key: 'Setting', label: 'Operating point' },
          { key: 'Sensitivity_pct', label: 'Sensitivity %', num: true, dp: 2 },
          { key: 'FP_rejected_pct', label: 'FP rejected %', num: true, dp: 2,
            blankIf: r => r.System === 'Baseline' },
          { key: 'Precision_pct', label: 'Precision %', num: true, dp: 2 },
          { key: 'FP_per_scan', label: 'FP / scan', num: true, dp: 2 },
          { key: 'Scan_specificity_pct', label: 'Scan specificity %',
            num: true, dp: 1, naText: 'undefined — no negative scans' },
        ]) : h.empty('No external operating points recorded.')}
      </div>

      ${h.callout(`Strong internal performance does not establish clinical
        readiness, and this cohort is the evidence for that statement rather
        than a caution about it. Threshold transfer was also imperfect: targets
        of 100 / 95 / 90% true-positive retention achieved 100 / 87.3 / 72.7%
        on Brisbane for the Random Forest, against 100 / 95 / 95% internally.
        Preprocessing had to be harmonised with an approximate pipeline
        (<code>src/harmonise.py</code>), and 10 of 61 annotated Brisbane
        sessions were excluded because their segmentations could not be brought
        into correspondence.`, 'warn')}
      ${h.nextUp('external')}`;
  };

  /* ----------------------------------------------------------- workflow */

  Pages.workflow = async function (state, api, h) {
    const gl = await api.gainLoss({ dataset: state.dataset, clf: 'rf',
                                    setting: 'aggressive' });
    if (!gl.available) return h.unavail(gl.reason);

    return `
      <div class="card">
        <h2 style="margin:0 0 6px">Clinical workflow: what is measured, what is
          modelled, and what is neither</h2>
        <p class="note" style="margin:0;max-width:76ch">
          Three different kinds of claim get conflated in medical AI reporting.
          They are separated here, and two of the three are empty.</p>
      </div>

      <div class="ledger" style="grid-template-columns:repeat(3,1fr);
        margin-top:18px">
        <div>
          <h3>Measured processing time</h3>
          <p class="lede">Recorded model execution.</p>
          <div class="big" style="color:var(--text-mute);font-size:1.3rem">
            Not evaluated</div>
          <span class="unit">Per-scan inference time was not instrumented.
            What is recorded is training cost: 4&ndash;4.5 hours per fold,
            about 22 hours for all five, on one Apple M4 with 16&nbsp;GB
            unified memory using the PyTorch Metal backend.</span>
        </div>
        <div>
          <h3>Measured reading time</h3>
          <p class="lede">Radiologists, timed.</p>
          <div class="big" style="color:var(--text-mute);font-size:1.3rem">
            Not evaluated</div>
          <span class="unit">No reader study was performed. No clinician read
            a scan with or without this system at any point. Clinical time
            saving is therefore <b>unvalidated</b>, not small or uncertain
            &mdash; unmeasured.</span>
        </div>
        <div class="side-gain">
          <h3>Modelled review time</h3>
          <p class="lede">Arithmetic on a stated assumption.</p>
          <div class="big" id="wf-saved">${
            fmt(gl.modelled_time.seconds_saved_per_scan, 1)}</div>
          <span class="unit">seconds per scan, at
            <b id="wf-secv">${gl.modelled_time.seconds_per_candidate}</b>
            assumed seconds of review per candidate &times;
            ${gl.gain.fp_removed.toLocaleString()} candidates removed &divide;
            ${gl.scans} scans.</span>
          <div class="slider" style="margin-top:13px">
            <label for="wf-sec">Assumption
              <b id="wf-secv2">${gl.modelled_time.seconds_per_candidate}s</b></label>
            <input type="range" id="wf-sec" min="1" max="30" step="0.5"
              value="${gl.modelled_time.seconds_per_candidate}">
          </div>
        </div>
      </div>

      ${h.callout(`<b>The assumption is doing most of the work.</b> The
        modelled saving is linear in a number nobody measured. Six seconds per
        candidate is the project&rsquo;s stated figure; at two seconds the
        saving is a third of it, at twenty it is more than three times. Nothing
        about the model changes. Any workflow claim built on this is a claim
        about the assumption, which is why it is adjustable here rather than
        printed as a result.`, 'warn')}

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">What integration would actually require</h3>
        <p class="note" style="margin:0 0 12px;max-width:76ch">
          Assessed against the project&rsquo;s own evidence, not against a
          generic checklist.</p>
        <ul style="margin:0;padding-left:19px;font-size:.9rem;line-height:1.72;
          color:var(--text-dim);max-width:78ch">
          <li><b>The system never clears a scan.</b> Scan-level specificity is
            0%: all 22 control scans in the test cohort still produce at least
            one flagged region. A triage tool that cannot say
            &ldquo;nothing here&rdquo; cannot reduce a worklist, only reorder
            it.</li>
          <li><b>Preprocessing is not a detail.</b> The model expects N4
            bias-corrected, brain-extracted volumes. Raw scanner output had to
            be harmonised approximately before it would run at all, and
            sensitivity paid for the approximation.</li>
          <li><b>No calibrated uncertainty and no abstention.</b> The output is
            a score and a keep/reject flag at a fixed threshold. There is no
            mechanism for the system to decline to answer.</li>
          <li><b>No per-case explanation.</b> Global feature importance exists;
            local attribution does not. A reader asking why this region was
            dropped has no answer from the system.</li>
          <li><b>Hardware is not the obstacle.</b> The whole project ran on one
            consumer laptop, which is the one integration question this
            evidence answers favourably.</li>
        </ul>
      </div>
      ${h.nextUp('workflow')}`;
  };

  Pages.after.workflow = function (state, api, h) {
    const sec = document.getElementById('wf-sec');
    if (!sec) return;
    sec.addEventListener('input', async () => {
      document.getElementById('wf-secv').textContent = sec.value;
      document.getElementById('wf-secv2').textContent = sec.value + 's';
      const r = await api.gainLoss({ dataset: state.dataset, clf: 'rf',
        setting: 'aggressive', seconds_per_candidate: sec.value });
      if (r.available) {
        document.getElementById('wf-saved').textContent =
          fmt(r.modelled_time.seconds_saved_per_scan, 1);
      }
    });
  };

  /* ----------------------------------------------------------- examiner */

  Pages.examiner = async function (state, api, h) {
    const ex = await api.examiner();
    if (!ex.available) return h.unavail(ex.reason);

    const LABEL = { directly: 'Directly supported',
                    partially: 'Partially supported',
                    not_evaluated: 'Not evaluated' };

    const bySection = {};
    (ex.rows || []).forEach(r => {
      (bySection[r.section] = bySection[r.section] || []).push(r);
    });

    const body = (ex.sections || []).map(sec => `
      <h3 style="margin:22px 0 10px;font-size:1.0rem">${esc(sec)}</h3>
      ${(bySection[sec] || []).map(r => `
        <details class="qa" data-q="${esc((r.q + ' ' + r.a).toLowerCase())}">
          <summary><span class="sup ${r.support}">${esc(LABEL[r.support])}</span>
            <span>${esc(r.q)}</span></summary>
          <div class="ans">
            <p>${esc(r.a)}</p>
            <div class="prov"><span class="lab">Evidence</span>
              ${(r.evidence || []).map(e => `<code>${esc(e)}</code>`).join('')}
              ${r.goto ? `<a href="#${esc(r.goto)}"
                style="font-size:.78rem;margin-left:4px">open the page
                &rarr;</a>` : ''}</div>
          </div>
        </details>`).join('')}`).join('');

    return `
      <div class="card">
        <h2 style="margin:0 0 6px">Examiner view</h2>
        <p class="note" style="margin:0 0 4px;max-width:76ch">
          ${ex.total} questions a sceptical examiner, a clinical AI engineer or
          a neuroradiology reviewer would actually ask, answered from the
          frozen results with the source files named. Every answer carries how
          well the project supports it &mdash; including the ones it cannot
          support, which are labelled rather than dressed up.</p>
        <div class="legend" style="margin-top:12px">
          <span class="it"><span class="sup directly">Directly supported</span>
            &nbsp;${ex.counts.directly} &mdash; a frozen results file carries
            the figure</span>
          <span class="it"><span class="sup partially">Partially supported</span>
            &nbsp;${ex.counts.partially} &mdash; evidence bears on it but does
            not settle it</span>
          <span class="it"><span class="sup not_evaluated">Not evaluated</span>
            &nbsp;${ex.counts.not_evaluated} &mdash; the project cannot answer
            it</span>
        </div>
      </div>

      <div class="ex-tools" style="margin-top:18px">
        <input type="search" id="ex-q" placeholder="Search the question bank…"
          aria-label="Search examiner questions">
        <button class="btn-ghost" id="ex-open"
          style="padding:7px 13px;font-size:.82rem">Expand all</button>
        <button class="btn-ghost" id="ex-close"
          style="padding:7px 13px;font-size:.82rem">Collapse all</button>
      </div>
      <div id="ex-list">${body}</div>
      <p class="note" id="ex-none" style="display:none">No question matches
        that search.</p>
      ${h.nextUp('examiner')}`;
  };

  Pages.after.examiner = function () {
    const q = document.getElementById('ex-q');
    const all = () => [...document.querySelectorAll('.qa')];
    if (q) q.addEventListener('input', () => {
      const n = q.value.trim().toLowerCase();
      let shown = 0;
      all().forEach(d => {
        const hit = !n || d.dataset.q.includes(n);
        d.style.display = hit ? '' : 'none';
        if (hit) { shown++; if (n) d.open = true; }
      });
      /* Hide a section heading whose questions have all been filtered out,
         so a search does not leave a column of empty headings. */
      document.querySelectorAll('#ex-list h3').forEach(hh => {
        let sib = hh.nextElementSibling, any = false;
        while (sib && sib.tagName !== 'H3') {
          if (sib.classList.contains('qa') && sib.style.display !== 'none') {
            any = true; break;
          }
          sib = sib.nextElementSibling;
        }
        hh.style.display = any ? '' : 'none';
      });
      const none = document.getElementById('ex-none');
      if (none) none.style.display = shown ? 'none' : '';
    });
    const o = document.getElementById('ex-open');
    const c = document.getElementById('ex-close');
    if (o) o.addEventListener('click', () => all().forEach(d => d.open = true));
    if (c) c.addEventListener('click', () => all().forEach(d => d.open = false));
  };

  /* ---------------------------------------------------------- readiness */

  Pages.readiness = async function (state, api, h) {
    const r = await api.readiness();
    if (!r.available) return h.unavail(r.reason);
    const rows = h.rowsOf(r);

    return `
      <div class="card">
        <h2 style="margin:0 0 6px">Clinical and industry readiness</h2>
        <p class="note" style="margin:0;max-width:76ch">
          Nine dimensions a neuroradiologist, a healthcare AI engineer, a
          hospital IT team and a product reviewer would each press on, assessed
          against this project&rsquo;s own measurements. Three come out strong,
          one partial, five weak.</p>
      </div>

      ${h.callout(`<b>This system is not ready for clinical use and this page
        is not a path to claiming otherwise.</b> Three findings block it
        independently: scan-level specificity is 0%, so no scan is ever
        cleared; external sensitivity falls to 45.78% with a statistically
        significant loss of true lesions; and no reader study exists, so the
        workflow benefit is modelled rather than measured. It is a
        retrospective research prototype on public data.`, 'bad')}

      <div class="card" style="margin-top:18px">
        ${rows.map(x => `<div class="readiness-row">
          <div class="dim">${esc(x.dimension)}</div>
          <div><span class="verdict ${esc(x.level)}">${esc(x.verdict)}</span></div>
          <div class="note">${esc(x.note)}</div>
        </div>`).join('')}
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">What would move this forward</h3>
        <p class="note" style="margin:0 0 12px;max-width:76ch">
          In the order the project&rsquo;s own evidence suggests, not in order
          of effort.</p>
        <ol style="margin:0;padding-left:20px;font-size:.9rem;line-height:1.72;
          color:var(--text-dim);max-width:78ch">
          <li><b>Replace the bounding-box spatial prior with atlas-based
            registration.</b> The location-prior analysis is specific enough to
            predict that this recovers most of the external sensitivity loss,
            and specific enough to be wrong, which makes it worth doing
            first.</li>
          <li><b>Strengthen Stage 1, not Stage 2.</b> One test lesion is never
            proposed at any threshold. No filter can recover a candidate that
            was never generated, so the ceiling at 97.56% is a detector
            problem.</li>
          <li><b>Run a prospective reader study.</b> Until a radiologist is
            timed, every workflow figure in this application remains
            arithmetic on an assumption.</li>
          <li><b>Obtain a cohort with enough negative scans</b> to make
            scan-level specificity a meaningful quantity rather than a
            degenerate one.</li>
          <li><b>Add calibrated uncertainty and local explanation</b> before
            any claim about clinical interpretability is defensible.</li>
        </ol>
      </div>
      ${h.nextUp('readiness')}`;
  };

  /* ----------------------------------------------------------- glossary */

  Pages.glossary = async function (state, api, h) {
    const [gl, sum] = await Promise.all([api.glossary(),
                                         api.summary(state.dataset)]);
    const terms = h.rowsOf(gl);

    /* Research objectives traced through to their result. The chain is the
       one an examiner walks: question, objective, method, experiment, result,
       file. Any link that does not exist is named as missing. */
    const MAP = [
      { ro: 'RO1', q: 'Where does a standard 3D U-Net fall short on small '
          + 'intracranial aneurysms?',
        method: '3D U-Net trained with 5-fold patient-grouped CV; threshold '
          + 'sweep over saved probability maps',
        result: 'Stage 1 alone: 97.56% lesion sensitivity at 31.56 FP/scan '
          + 'and 2.10% precision on held-out test. One lesion of 41 is never '
          + 'proposed at any threshold.',
        file: 'results/tables/FINAL_test_results.md', support: 'directly' },
      { ro: 'RO2', q: 'Can radiomic classification reduce false positives '
          + 'without losing lesions?',
        method: '110 PyRadiomics features per candidate; LASSO to 11; SVM and '
          + 'Random Forest at three thresholds frozen on development data',
        result: '82.49% of false positives rejected at 92.68% sensitivity '
          + '(RF, aggressive). 6.6× the rejection rate of the '
          + 'reimplemented Ma 2020 heuristic. Two aneurysms given up.',
        file: 'models/classifiers/meta.json', support: 'directly' },
      { ro: 'RO3', q: 'What is the effect on sensitivity, specificity, '
          + 'FP/scan and clinical workflow?',
        method: 'Bootstrap CIs, Wilcoxon on per-scan FP counts, McNemar on '
          + 'discordant lesions; external validation on a second cohort',
        result: 'FP reduction significant (p = 2.3×10⁻¹¹, '
          + 'r = 1.00); internal lesion loss not significant (p = 0.25–0.50); '
          + 'external lesion loss significant (p = 0.001–0.016). '
          + 'Scan specificity 0%. Workflow effect modelled only.',
        file: 'results/tables/statistics_test.json', support: 'partially' },
    ];

    return `
      <div class="card">
        <h2 style="margin:0 0 6px">Research question map</h2>
        <p class="note" style="margin:0 0 14px;max-width:76ch">
          Each objective traced to the method that addressed it, the result it
          produced and the file that holds it. RO3 is marked partially
          supported because its workflow component was modelled rather than
          measured.</p>
        ${MAP.map(m => `
          <div style="border:1px solid var(--border);border-radius:var(--r);
            padding:14px 15px;margin-bottom:11px;background:var(--panel)">
            <div style="display:flex;gap:10px;align-items:baseline;
              flex-wrap:wrap;margin-bottom:7px">
              <b style="font-family:var(--mono)">${esc(m.ro)}</b>
              <span class="sup ${m.support}">${m.support === 'directly'
                ? 'Directly supported' : 'Partially supported'}</span>
            </div>
            <p style="margin:0 0 9px;font-size:.93rem;font-weight:520">
              ${esc(m.q)}</p>
            <dl style="margin:0;font-size:.845rem;line-height:1.56">
              <dt style="color:var(--text-mute);font-family:var(--mono);
                font-size:.68rem;text-transform:uppercase;letter-spacing:.05em;
                margin-top:8px">Method</dt>
              <dd style="margin:2px 0 0;color:var(--text-dim)">${esc(m.method)}</dd>
              <dt style="color:var(--text-mute);font-family:var(--mono);
                font-size:.68rem;text-transform:uppercase;letter-spacing:.05em;
                margin-top:8px">Result</dt>
              <dd style="margin:2px 0 0;color:var(--text-dim)">${esc(m.result)}</dd>
              <dt style="color:var(--text-mute);font-family:var(--mono);
                font-size:.68rem;text-transform:uppercase;letter-spacing:.05em;
                margin-top:8px">Evidence</dt>
              <dd style="margin:2px 0 0"><code>${esc(m.file)}</code></dd>
            </dl>
          </div>`).join('')}
      </div>

      <div class="card" style="margin-top:18px">
        <h3 style="margin:0 0 5px">Glossary</h3>
        <p class="note" style="margin:0 0 14px">
          Written for a reader with no medical or machine-learning background.
          Figures quoted are this project&rsquo;s measurements.</p>
        ${terms.length ? h.glossary(terms.map(t => [t.term, esc(t.plain)]))
          : h.empty('Glossary unavailable.')}
      </div>
      ${h.nextUp('glossary')}`;
  };

})();
