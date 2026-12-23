"""Cited medical facts, the examiner question bank, glossary and readiness.

Everything in this module is either (a) a figure from an external source,
carried with its citation, population, year and a caveat, or (b) a figure this
project measured, carried with the file it came from. Nothing is here because
it sounded persuasive.

Two external statistics are used. Both were read at source rather than recalled:

  Vlak et al., Lancet Neurology 2011;10:626-36 — prevalence. 68 studies,
  83 study populations, 94,912 patients, 1,450 unruptured aneurysms, 21
  countries. 3.2% (95% CI 1.9-5.2) for a reference population without
  comorbidity, mean age 50, 50% men.

  Nieuwkamp et al., Lancet Neurology 2009 — case fatality of aneurysmal
  subarachnoid haemorrhage. 33 studies, 39 study periods, 8,739 patients,
  covering 1973-2002. Case fatality varied from 8.3% to 66.7% between studies;
  it fell by about 17% over the three decades.

A single dramatic number is deliberately not used for case fatality. The
source reports a range across heterogeneous cohorts, and quoting its upper end
as "the" mortality rate would misrepresent it.
"""
from __future__ import annotations

MEDICAL_FACTS = [
    {
        "value": "3.2%",
        "ci": "95% CI 1.9 – 5.2",
        "headline": "of adults carry an unruptured intracranial aneurysm",
        "population": "Reference population without comorbidity, mean age 50, "
                      "50% men; pooled across 21 countries",
        "denominator": "68 studies, 83 study populations, 94,912 patients, "
                       "1,450 unruptured aneurysms",
        "source": "Vlak MHM, Algra A, Brandenburg R, Rinkel GJE. "
                  "Lancet Neurology 2011;10:626–36",
        "year": 2011,
        "url": "https://pubmed.ncbi.nlm.nih.gov/21641282/",
        "explanation": "Most of these aneurysms are found incidentally and "
                       "most never cause symptoms. Prevalence is what makes "
                       "incidental detection a routine event on brain "
                       "angiography rather than a rarity.",
        "caveat": "A pooled estimate across heterogeneous imaging eras and "
                  "populations. Prevalence rises with age and is higher in "
                  "people with autosomal dominant polycystic kidney disease "
                  "or a positive family history, so this figure does not "
                  "transfer to an individual patient.",
    },
    {
        "value": "8.3% – 66.7%",
        "ci": None,
        "headline": "case fatality of aneurysmal subarachnoid haemorrhage, "
                    "across studies",
        "population": "Patients with aneurysmal SAH, 1973–2002, Europe, USA, "
                      "Australia, New Zealand and Japan",
        "denominator": "33 studies, 39 study periods, 8,739 patients",
        "source": "Nieuwkamp DJ et al. Lancet Neurology 2009",
        "year": 2009,
        "url": "https://pubmed.ncbi.nlm.nih.gov/19501022/",
        "explanation": "Rupture is a medical emergency with a wide reported "
                       "range of outcomes. Case fatality fell by roughly 17% "
                       "over the three decades covered, and was reported "
                       "11.8 points lower in Japan than in the other regions.",
        "caveat": "The spread is driven by differences in case ascertainment, "
                  "referral patterns and era, not only by clinical severity. "
                  "A single headline mortality figure cannot be read off this "
                  "range, which is why it is shown as a range.",
    },
    {
        "value": "1 of 41",
        "ci": None,
        "headline": "aneurysms in this project's test set was never proposed "
                    "by the 3D U-Net at any threshold",
        "population": "Held-out test cohort, Lausanne TOF-MRA aneurysm cohort "
                      "(OpenNeuro ds003949): 59 scans, 41 annotated aneurysms",
        "denominator": "41 expert-annotated aneurysms",
        "source": "This project — results/tables/FINAL_test_results.md and "
                  "results/dashboard/scans_test.csv (sub-480_ses-20140208)",
        "year": 2026,
        "url": None,
        "explanation": "Aneurysms are small: targets here span roughly 3–6 "
                       "voxels at 1 mm isotropic resolution. One lesion is "
                       "absent from the candidate set entirely, so no "
                       "second-stage filter can recover it. Raising system "
                       "sensitivity past 97.56% needs a better 3D U-Net, not "
                       "a better filter.",
        "caveat": "A measurement on one cohort of 41 lesions, not a general "
                  "claim about detectability. This scan is inspectable in the "
                  "Scan Studio.",
    },
    {
        "value": "31.56",
        "ci": "95% CI 29.85 – 33.24",
        "headline": "false positives per scan produced by the 3D U-Net without a filter",
        "population": "Held-out test cohort: 59 scans, 1,902 candidate regions, "
                      "40 true-positive candidates",
        "denominator": "1,862 false-positive candidates over 59 scans",
        "source": "This project — results/tables/statistics_test.json "
                  "(bootstrap, Baseline)",
        "year": 2026,
        "url": None,
        "explanation": "The 3D U-Net marks normal vessel "
                       "bifurcations, arterial loops and imaging artefacts "
                       "alongside real lesions. At thirty-odd flags per scan "
                       "the reader is doing the filtering, which is the "
                       "problem this project addresses.",
        "caveat": "Candidate-level count on one cohort at one Stage-1 "
                  "operating point (probability 0.15). It is not a measure of "
                  "how many regions a radiologist would actually stop to "
                  "review.",
    },
]


GLOSSARY = [
    {"term": "Aneurysm", "plain":
     "A balloon-like bulge in an artery wall. In the brain, most are small, "
     "cause no symptoms, and are found by chance on a scan done for another "
     "reason."},
    {"term": "TOF-MRA", "plain":
     "Time-of-Flight Magnetic Resonance Angiography. An MRI technique that "
     "makes flowing blood bright without injecting contrast, so arteries "
     "stand out against still tissue. The imaging modality used throughout "
     "this project."},
    {"term": "CTA", "plain":
     "CT Angiography — the same idea using X-rays and injected contrast. "
     "Faster and more available than MRA, but it uses ionising radiation. "
     "Not used in this project."},
    {"term": "Candidate region", "plain":
     "A spot the 3D U-Net thinks might be an aneurysm. Most are "
     "not. The whole point of the second stage is to sort them."},
    {"term": "False positive", "plain":
     "A flagged region that is not an aneurysm. Each one costs a radiologist "
     "time and attention; enough of them and the flags stop being read."},
    {"term": "False negative", "plain":
     "A real aneurysm the system did not flag. The failure that matters "
     "clinically. A false negative often has no candidate record at all, "
     "because nothing was ever proposed there."},
    {"term": "Sensitivity", "plain":
     "Of the real aneurysms present, the share the system found. Here it is "
     "counted per lesion: 38 of 41 is 92.68%."},
    {"term": "Precision", "plain":
     "Of the regions the system flagged, the share that were real. Very low "
     "in detection work — 2.10% before filtering, 10.44% after — because one "
     "lesion sits among dozens of flags."},
    {"term": "Recall", "plain":
     "Another word for sensitivity."},
    {"term": "FP per scan", "plain":
     "False positives divided by number of scans. The number a radiologist "
     "actually feels, which is why it is reported instead of specificity."},
    {"term": "Radiomics", "plain":
     "Turning an image region into numbers — how round it is, how flat, how "
     "its brightness is textured — so a classifier can judge shapes a human "
     "describes in words. 110 such numbers are extracted per candidate here."},
    {"term": "LASSO", "plain":
     "A method that shrinks most feature weights to exactly zero, leaving a "
     "short list. It reduced 110 features to the 11 the classifier uses."},
    {"term": "Random Forest", "plain":
     "Many decision trees voting. Robust on small tabular datasets, which is "
     "what 5,982 candidates with 11 features each is."},
    {"term": "3D U-Net", "plain":
     "A convolutional network that reads a whole volume rather than one slice "
     "and outputs a per-voxel probability map. Used here as the candidate "
     "generator, deliberately tuned to over-flag rather than miss."},
    {"term": "Cross-validation", "plain":
     "Splitting the development data five ways and training five times, so "
     "every subject is scored by models that never saw it. Grouped by patient "
     "here, so two scans of one person cannot land on opposite sides."},
    {"term": "Class imbalance", "plain":
     "One class vastly outnumbering the other. Here 1,862 false candidates "
     "against 40 true ones on test — about 47:1 — which is why accuracy is a "
     "useless metric for this task."},
    {"term": "Operating point", "plain":
     "A decision threshold on the classifier score, fixed in advance. Three "
     "are locked here, chosen on development data to retain 100%, 95% and 90% "
     "of true positives, and applied to test data unchanged."},
    {"term": "Domain shift", "plain":
     "When the data a model meets in use differs systematically from what it "
     "was trained on — different scanner, hospital, protocol. The cause of "
     "the external sensitivity loss documented here."},
]


# Support classification. "directly" means a frozen results file carries the
# number. "partially" means the evidence bears on the question but does not
# settle it. "not_evaluated" means the project cannot answer it and says so.
EXAMINER = [
 # --- problem and motivation
 {"section": "Problem and motivation", "support": "directly",
  "q": "What clinical problem does this project address?",
  "a": "High-sensitivity aneurysm detectors on TOF-MRA flag far more regions "
       "than they should. This project's own 3D U-Net without a filter produces "
       "31.56 false positives per scan on held-out test data (95% CI "
       "29.85–33.24) against 97.56% lesion sensitivity. The reader, not the "
       "model, is doing the filtering. The work adds a second stage that "
       "removes 82.49% of those false positives while keeping 92.68% of lesions.",
  "evidence": ["results/tables/FINAL_test_results.md",
               "results/tables/statistics_test.json"],
  "goto": "overview"},
 {"section": "Problem and motivation", "support": "directly",
  "q": "Why do false positives matter if a radiologist can simply dismiss them?",
  "a": "Dismissal is not free. At 31.56 flags per scan the flags carry almost "
       "no information: precision is 2.10%, so 49 of every 50 are wrong. A "
       "prompt that is wrong 98% of the time is one a reader learns to "
       "ignore, which removes whatever benefit the 3D U-Net offered. After "
       "filtering, precision is 10.44% and the flag count falls to 5.53 per "
       "scan — a 5.7-fold reduction in regions to review.",
  "evidence": ["results/tables/FINAL_test_results.md"],
  "goto": "gainloss"},
 {"section": "Problem and motivation", "support": "directly",
  "q": "Why is sensitivity the harder constraint?",
  "a": "Because Stage 2 can only remove candidates, never add them. Whatever "
       "Stage 1 misses is unrecoverable: one test aneurysm is absent from the "
       "candidate set at every threshold and no classifier can retrieve it. "
       "That is why the Stage-1 threshold was set at 0.15, where sensitivity "
       "is flat across 0.10–0.20 while FP/scan falls monotonically, rather "
       "than at a point that looked tidier.",
  "evidence": ["RESULTS.md §1.2", "results/dashboard/scans_test.csv"],
  "goto": "methodology"},
 {"section": "Problem and motivation", "support": "directly",
  "q": "What is the research gap?",
  "a": "Published detectors are tuned for sensitivity and report their false "
       "positive burden as a cost of doing business. The strongest comparable "
       "published filter — the volume threshold from Ma & Nie's 1st-place "
       "MICCAI 2020 ADAM entry, reimplemented here — removes 12.41% of this "
       "detector's false positives. The radiomic filter removes 82.49%, a "
       "6.6-fold improvement, at the same Stage-1 operating point. "
       "Outperforming a bare U-Net would be unremarkable; outperforming the "
       "competition-winning heuristic is the contribution.",
  "evidence": ["results/tables/FINAL_test_results.md"],
  "goto": "comparison"},

 # --- dataset
 {"section": "Dataset", "support": "partially",
  "q": "Why this dataset, and why not ADAM as the proposal specified?",
  "a": "The approved proposal specified the ADAM challenge (113 scans). The "
       "implemented system uses the Lausanne TOF-MRA aneurysm cohort "
       "(OpenNeuro ds003949) for development and held-out test, and the Royal "
       "Brisbane cohort (ds005096) for external validation. Lausanne is "
       "roughly three times larger (237 development scans, 158 aneurysms) and "
       "is openly redistributable with voxel-level masks, and using a second "
       "independent public cohort made genuine external validation possible — "
       "which ADAM alone would not have. The deviation from the proposal is "
       "real and is disclosed rather than glossed; it has not been "
       "independently re-approved.",
  "evidence": ["RESEARCH_AUDIT.md §2.1", "webapp/store.py DATASETS"],
  "goto": "dataset"},
 {"section": "Dataset", "support": "directly",
  "q": "Is the test set balanced?",
  "a": "Not at any level, and it should not be. At scan level the test cohort "
       "is 37 positive and 22 control scans — 62.7% positive, far above true "
       "prevalence of roughly 3.2%. At candidate level it is 40 true against "
       "1,862 false, about 47:1 the other way. At lesion level there are 41 "
       "aneurysms across 37 positive scans (33 scans with one, 4 with two). "
       "Those three imbalances point in opposite directions, which is exactly "
       "why a single balance percentage would be misleading, and why accuracy "
       "is not reported anywhere.",
  "evidence": ["results/dashboard/scans_test.csv",
               "results/dashboard/candidates_test.csv"],
  "goto": "dataset"},
 {"section": "Dataset", "support": "directly",
  "q": "Were patients separated between training and testing?",
  "a": "Yes, and the split is on the person rather than the scan. Identifiers "
       "have the form sub-007_ses-20101225 — person, then visit — and several "
       "subjects were imaged more than once. Splitting on scans would put two "
       "visits of one person on opposite sides. Cross-validation folds are "
       "patient-grouped for the same reason.",
  "evidence": ["webapp/store.py n_patients()", "src/ split logic"],
  "goto": "dataset"},
 {"section": "Dataset", "support": "partially",
  "q": "Is there a risk of data leakage?",
  "a": "Patient-level separation and patient-grouped folds are verified. "
       "Feature selection, classifier fitting and all three decision "
       "thresholds were derived on development data only, and the thresholds "
       "were applied to test unchanged — the generalisation gap is reported "
       "rather than corrected. Two checks are not independently verified "
       "here: near-duplicate volumes across splits, and whether any "
       "augmented sample crossed a split boundary. Those are labelled not "
       "verified rather than passed.",
  "evidence": ["RESEARCH_AUDIT.md §3", "models/classifiers/meta.json"],
  "goto": "dataset"},
 {"section": "Dataset", "support": "directly",
  "q": "Was the held-out test set ever used more than once?",
  "a": "It was evaluated twice, and the project discloses this. The first run "
       "derived Stage-2 thresholds from in-sample development predictions; "
       "because a Random Forest assigns near-unity probability to its own "
       "training positives, those thresholds exceeded anything the model "
       "produces on unseen data and the forest rejected every test candidate. "
       "The error was identified from the development-side behaviour alone, "
       "without reference to test outcomes, the procedure was corrected to use "
       "out-of-fold predictions, and the evaluation was repeated. Reported "
       "figures are from the corrected run.",
  "evidence": ["RESULTS.md §4.4"],
  "goto": "limitations"},

 # --- methodology
 {"section": "Methodology", "support": "directly",
  "q": "Why a cascade rather than simply lowering the 3D U-Net's threshold?",
  "a": "Because the threshold sweep shows the trade is bad. Moving Stage 1 "
       "from 0.15 to 0.50 cuts FP/scan from 34.65 to 19.33 — a 44% reduction "
       "— but sensitivity falls from 70.00% to 53.33%. The radiomic filter "
       "reaches an 82.49% reduction for 4.88 points of sensitivity. The "
       "threshold moves one knob on the 3D U-Net's own probability; the "
       "filter brings in shape and texture evidence the 3D U-Net never used.",
  "evidence": ["RESULTS.md §1.2", "results/tables/FINAL_test_results.md"],
  "goto": "comparison"},
 {"section": "Methodology", "support": "directly",
  "q": "Why radiomics rather than a second neural network?",
  "a": "Event count. The development set yields 108 true-positive candidates. "
       "At the conventional floor of ten events per variable that supports "
       "about ten free parameters, which is what LASSO was asked to select — "
       "and it chose 11 from 110. A second CNN on 108 positives would be "
       "fitting far more parameters than the data supports. Radiomics also "
       "produces named, inspectable quantities: sphericity and flatness are "
       "arguable in a viva, a learned embedding is not.",
  "evidence": ["RESULTS.md §2.1", "models/classifiers/meta.json"],
  "goto": "features"},
 {"section": "Methodology", "support": "directly",
  "q": "Why Random Forest, and does it actually beat the SVM?",
  "a": "At the aggressive operating point RF removes 82.49% of false "
       "positives at 92.68% sensitivity, against SVM's 80.02% at 87.80% — so "
       "RF is better on both axes there. But the ordering is not stable: at "
       "the primary point SVM removes more (76.15% vs 73.36%) while RF keeps "
       "more lesions (92.68% vs 90.24%), and externally SVM degrades less. "
       "The two are close across the operating range and the margin should "
       "not be over-interpreted. Both are reported; neither is hidden.",
  "evidence": ["results/tables/FINAL_test_results.md",
               "results/tables/EXTERNAL_brisbane_results.md"],
  "goto": "comparison"},
 {"section": "Methodology", "support": "directly",
  "q": "How was the operating point chosen, and was test data involved?",
  "a": "Three thresholds were computed on out-of-fold development scores at "
       "fixed true-positive retention targets of 100%, 95% and 90%, stored in "
       "models/classifiers/meta.json, and applied to test and external data "
       "unchanged. On test they achieved 100%, 95% and 95% retention for RF. "
       "No test outcome influenced any threshold. The shortfall between "
       "target and achieved retention is the generalisation gap, reported as "
       "measured.",
  "evidence": ["models/classifiers/meta.json",
               "results/tables/FINAL_test_results.md"],
  "goto": "performance"},

 # --- evaluation
 {"section": "Evaluation", "support": "directly",
  "q": "Why not report accuracy or ROC-AUC?",
  "a": "Accuracy is meaningless at 47:1 candidate imbalance — rejecting every "
       "candidate scores 97.9% and detects nothing. ROC-AUC, PR-AUC and FROC "
       "are not reported because only three locked operating points exist per "
       "classifier; drawing a continuous curve through three points would be "
       "fabrication. They are shown as 'Not evaluated'. A genuine Stage-1 "
       "threshold sweep does exist for fold 0 and is shown as such.",
  "evidence": ["RESEARCH_AUDIT.md §3",
               "results/tables/stage1_froc_val_fold0.csv"],
  "goto": "performance"},
 {"section": "Evaluation", "support": "directly",
  "q": "Is the false-positive reduction statistically robust?",
  "a": "Yes, on the internal cohort. Wilcoxon signed-rank on per-scan false "
       "positive counts, 3D U-Net only and Random Forest filter: p = 2.34 × 10⁻¹¹, "
       "rank-biserial r = 1.00, median 22 fewer false positives per scan. "
       "Every one of 59 scans improved, which is what r = 1.00 means.",
  "evidence": ["results/tables/statistics_test.json"],
  "goto": "performance"},
 {"section": "Evaluation", "support": "directly",
  "q": "What happens when a genuine aneurysm is filtered out?",
  "a": "On internal test, two of the forty detected lesions are discarded by "
       "the Random Forest filter at Aggressive — 40/41 becomes 38/41. McNemar on "
       "discordant lesions gives p = 0.50 with 2 discordant, so the loss is "
       "not statistically significant; with 41 lesions the test has little "
       "power to detect a small loss, so 'not significant' is not 'no loss'. "
       "Two patients' lesions were given up for 82.49% fewer false positives. "
       "Whether that is acceptable is a clinical judgement, not a statistical "
       "one, and the project does not claim to settle it.",
  "evidence": ["results/tables/statistics_test.json",
               "results/tables/FINAL_test_results.md"],
  "goto": "gainloss"},
 {"section": "Evaluation", "support": "directly",
  "q": "Was external validation performed, and did it hold up?",
  "a": "Yes, and it is where the finding gets uncomfortable. On the Royal "
       "Brisbane cohort (50 scans, 83 aneurysms, different country, scanner "
       "and a 14-year acquisition span) the whole system was frozen. False "
       "positive reduction transferred: 80.65% rejected, FP/scan 20.46 → "
       "3.96. Sensitivity did not: 63.86% → 45.78% for RF aggressive, and "
       "unlike internally this loss IS significant (McNemar p = 0.016 for RF, "
       "p = 0.001 for SVM). Under domain shift the filter removes true "
       "aneurysms along with false positives.",
  "evidence": ["results/tables/EXTERNAL_brisbane_results.md",
               "results/tables/statistics_brisbane.json"],
  "goto": "external"},
 {"section": "Evaluation", "support": "directly",
  "q": "Why did external sensitivity fall, specifically?",
  "a": "The project identifies a concrete, testable mechanism rather than "
       "appealing to unspecified domain shift. The location_prior feature "
       "carries the largest LASSO coefficient and is normalised by each "
       "volume's own bounding box. Its standalone AUC falls from 0.898 to "
       "0.794, and the median prior on true positives collapses from 0.578 to "
       "0.166 (permutation test, 20,000 permutations, p = 5 × 10⁻⁵) while the "
       "false-positive distribution barely moves (p = 0.43). The Brisbane "
       "volumes were brain-extracted by a different, approximate procedure, so "
       "the prior is evaluated in a shifted coordinate frame. Atlas-based "
       "registration would be expected to remove the dependence. This is a "
       "limitation of the prior as implemented, not of radiomic filtering.",
  "evidence": ["results/tables/location_prior_shift.json"],
  "goto": "external"},
 {"section": "Evaluation", "support": "directly",
  "q": "What is the scan-level specificity?",
  "a": "0% on internal test. All 22 control scans still produce at least one "
       "flagged region at 5.53 false positives per scan. The system never "
       "returns a clean scan. Externally it is undefined, because every "
       "Brisbane subject has at least one aneurysm and the cohort contains no "
       "negative scans. Candidate-level rejection is reported instead, but "
       "the plain consequence stands.",
  "evidence": ["results/tables/FINAL_test_results.md",
               "results/dashboard/scans_test.csv"],
  "goto": "limitations"},

 # --- deployment
 {"section": "Clinical and industry", "support": "directly",
  "q": "Is this safe for clinical use?",
  "a": "No, and nothing here should be read as suggesting otherwise. Three "
       "findings block it independently: scan-level specificity is 0%, so no "
       "scan is ever cleared; external sensitivity falls to 45.78% with a "
       "statistically significant loss of true lesions; and no reader study "
       "has been performed, so the claimed workflow benefit is modelled, not "
       "measured. This is a research prototype evaluated on public "
       "retrospective data.",
  "evidence": ["RESEARCH_AUDIT.md §4"],
  "goto": "readiness"},
 {"section": "Clinical and industry", "support": "directly",
  "q": "Are the reported time savings measured?",
  "a": "No. Every 'time saved' figure is candidates removed × 6.0 seconds of "
       "assumed review per candidate. The assumption is stated in the results "
       "tables and is adjustable in this interface so its leverage is "
       "visible. No radiologist was timed. Clinical time saving is "
       "unvalidated.",
  "evidence": ["results/tables/FINAL_test_results.md"],
  "goto": "workflow"},
 {"section": "Clinical and industry", "support": "directly",
  "q": "What hardware does it need?",
  "a": "It was developed entirely on one Apple M4 with 16 GB unified memory, "
       "PyTorch on the Metal Performance Shaders backend. Five-fold U-Net "
       "training took 4–4.5 hours per fold, about 22 hours in total. No "
       "datacentre GPU was used at any point, which is the relevant fact for "
       "a department considering reproduction.",
  "evidence": ["RESULTS.md §1.1"],
  "goto": "training"},
 {"section": "Clinical and industry", "support": "partially",
  "q": "Can it handle scans from a different hospital?",
  "a": "It runs, and its advantage over the published heuristic is preserved "
       "— 80.65% versus 11.44% false-positive rejection on Brisbane. But it "
       "needs preprocessing harmonisation that the project itself calls "
       "approximate: Brisbane supplies raw scanner output, so N4 bias "
       "correction and morphological brain extraction were applied to "
       "approximate the Lausanne derivative pipeline, bringing the fraction "
       "of voxels above intensity 0.1 from 78% to 0.28–0.35 against a "
       "training distribution of 0.40. Residual differences remain, and "
       "sensitivity pays for them.",
  "evidence": ["RESULTS.md §5.3", "src/harmonise.py"],
  "goto": "external"},
 {"section": "Clinical and industry", "support": "not_evaluated",
  "q": "How does it handle uncertain outputs, and how are errors surfaced?",
  "a": "Not evaluated. The system emits a score and a keep/reject decision at "
       "a fixed threshold; it has no calibrated uncertainty, no abstention "
       "mechanism and no per-candidate explanation. Global feature importance "
       "is available and is deliberately not presented as an explanation of "
       "any individual decision. SHAP or comparable local attributions were "
       "not computed.",
  "evidence": ["RESEARCH_AUDIT.md §3"],
  "goto": "features"},
 {"section": "Clinical and industry", "support": "not_evaluated",
  "q": "What would it take to move this toward clinical readiness?",
  "a": "On the project's own evidence, in order: replace the bounding-box "
       "spatial prior with atlas-based registration, which the location-prior "
       "analysis predicts would recover most of the external sensitivity "
       "loss; retrain or fine-tune Stage 1, since one lesion is unrecoverable "
       "and no filter can fix a missing candidate; run a prospective reader "
       "study, because the workflow claim is currently an assumption; and "
       "obtain a cohort with negative scans large enough to make scan-level "
       "specificity meaningful. None of this has been done and the project "
       "does not claim otherwise.",
  "evidence": ["RESEARCH_AUDIT.md §4",
               "results/tables/location_prior_shift.json"],
  "goto": "readiness"},
]


READINESS = [
 {"dimension": "Clinical relevance", "verdict": "Established",
  "level": "strong",
  "note": "Addresses a documented burden with a measured baseline: 31.56 "
          "false positives per scan at 2.10% precision on held-out data."},
 {"dimension": "Internal validity", "verdict": "Strong",
  "level": "strong",
  "note": "Patient-level split, patient-grouped folds, thresholds frozen on "
          "development data, test evaluated once after a disclosed "
          "correction. FP reduction significant at p = 2.34 × 10⁻¹¹, r = 1.00."},
 {"dimension": "External generalisation", "verdict": "Fails on sensitivity",
  "level": "weak",
  "note": "FP reduction transfers (80.65%); sensitivity does not (63.86% → "
          "45.78%, McNemar p = 0.016). Mechanism identified and testable: "
          "location_prior AUC 0.898 → 0.794."},
 {"dimension": "Reliability and error behaviour", "verdict": "Known gap",
  "level": "weak",
  "note": "Scan-level specificity 0%: no scan is ever returned clean. One "
          "test lesion is never proposed by Stage 1 at any threshold."},
 {"dimension": "Interpretability", "verdict": "Partial",
  "level": "moderate",
  "note": "Eleven named radiomic features with LASSO coefficients and "
          "per-fold stability. No local attributions; three features are "
          "unstable at ≤ 0.6 selection frequency."},
 {"dimension": "Computational requirements", "verdict": "Modest",
  "level": "strong",
  "note": "Developed on a single Apple M4, 16 GB, MPS backend. ~22 hours for "
          "all five folds. Reproducible on consumer hardware."},
 {"dimension": "Workflow integration", "verdict": "Unvalidated",
  "level": "weak",
  "note": "All time savings are modelled at an assumed 6.0 s per candidate. "
          "No reader study, no PACS integration, no prospective evaluation."},
 {"dimension": "Data provenance and privacy", "verdict": "Clean",
  "level": "strong",
  "note": "Two public, de-identified, openly licensed cohorts (OpenNeuro "
          "ds003949 and ds005096). No identifiable patient data handled."},
 {"dimension": "Regulatory position", "verdict": "Pre-clinical",
  "level": "weak",
  "note": "Retrospective research prototype. No regulatory submission, no "
          "prospective data, no clinical claim made or supportable."},
]
