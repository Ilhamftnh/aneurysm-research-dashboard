"""The full results matrix: every configuration at every evaluation level.

Four levels are reported, and they are kept apart because their denominators
are different things. Mixing them is the single most common way a detection
paper's numbers stop meaning anything.

    candidate level   Every proposed region is a true or a false candidate,
                      and the filter either keeps or rejects it. All four
                      cells of a 2x2 are defined: a rejected false candidate
                      is a genuine true negative. This is the classification
                      task Stage 2 actually performs.

    lesion level      Detection, not classification. A lesion is found if any
                      retained candidate matches it. There is no such thing as
                      a "true negative lesion" — a lesion that is not there is
                      not an observation — so this level reports TP and FN
                      only, as a detection outcome table. Inventing a TN here
                      would be inventing data.

    scan level        A scan is flagged if any candidate survives; a scan is
                      positive if it carries an annotated aneurysm. All four
                      cells are defined wherever the cohort contains control
                      scans. The internal test set has 22; the external cohort
                      has none, so its specificity is undefined and is
                      reported as undefined rather than as zero.

    patient level     The same, grouped by person rather than by visit. Two
                      internal test patients were imaged twice, so this is not
                      a relabelling of the scan level.

Sensitivity throughout is lesion-level: distinct lesions found over lesions
annotated. Lesion identity is (subject_id, gt_label) — `gt_label` is a
within-scan index, and treating it as a global lesion id understates
sensitivity roughly twentyfold.

Every configuration is a per-candidate decision rule applied to the recorded
columns. Nothing is modelled and no model is run:

    Baseline            every candidate retained; this is Stage 1's own output
    Volume threshold    n_voxels >= 11, reimplemented from Ma & Nie's
                        1st-place MICCAI 2020 ADAM entry. Verified against the
                        published table: it reproduces 12.41% false-positive
                        rejection at 97.56% sensitivity on the internal test
                        set, to the published decimal place.
    Hybrid-SVM/RF       the recorded {clf}_keep_{setting} flag written during
                        evaluation at each of the three locked thresholds.
"""
from __future__ import annotations

import functools

import pandas as pd

from . import store

# Ma & Nie's volume threshold, in voxels at 1 mm isotropic.
MA_2020_MIN_VOXELS = 11

# The review-time assumption used throughout the project. An assumption, not a
# measurement; exposed as a parameter everywhere it is used.
DEFAULT_SECONDS_PER_CANDIDATE = 6.0

LEVEL_NOTES = {
    "candidate": "Every proposed region classified as kept or rejected. All "
                 "four cells defined: a rejected false candidate is a true "
                 "negative.",
    "lesion": "Detection, not classification. A lesion is found if any "
              "retained candidate matches it. True negatives are undefined "
              "at this level and are not reported.",
    "scan": "A scan is flagged if any candidate survives. Specificity needs "
            "control scans; the external cohort has none.",
    "patient": "As scan level, grouped by person. Two internal test patients "
               "were imaged twice.",
}

METRIC_DEFS = [
    {"name": "Sensitivity", "level": "lesion",
     "plain": "Of the aneurysms actually present, how many did the system "
              "find?",
     "formula": "TP / (TP + FN)",
     "numerator": "distinct annotated lesions with at least one retained "
                  "matching candidate",
     "denominator": "all annotated lesions in the cohort",
     "note": "The measure that matters clinically. A missed lesion is the "
             "failure this project can least afford."},
    {"name": "Precision", "level": "candidate",
     "plain": "Of the regions the system flagged, how many were really "
              "aneurysms?",
     "formula": "TP / (TP + FP)",
     "numerator": "distinct lesions detected (the project's published "
                  "definition) \u2014 the strict candidate-level figure is "
                  "shown beside it wherever the two differ",
     "denominator": "lesions detected plus false candidates retained",
     "note": "Very low in detection work. It is computed at this cohort's "
             "62.7% scan-level prevalence, far above the roughly 3.2% "
             "population figure, so it is a relative measure for comparing "
             "systems and not a predicted positive-predictive value."},
    {"name": "FP per scan", "level": "scan",
     "plain": "How many wrong suspicious regions does the system produce on "
              "an average scan?",
     "formula": "false candidates retained / scans",
     "numerator": "retained candidates that are false",
     "denominator": "all scans in the cohort, controls included",
     "note": "The number a radiologist actually feels, which is why it is "
             "reported instead of specificity."},
    {"name": "FP rejected", "level": "candidate",
     "plain": "How many of the detector's wrong detections did the filter "
              "remove?",
     "formula": "1 - (false retained / false proposed)",
     "numerator": "false candidates the filter discarded",
     "denominator": "false candidates the detector proposed",
     "note": "Measured against the detector's own output, not against some "
             "other system's."},
    {"name": "F1", "level": "candidate",
     "plain": "One number balancing precision against sensitivity.",
     "formula": "2PR / (P + R)",
     "numerator": "—", "denominator": "—",
     "note": "Reported because it is conventional. At 47:1 imbalance it is "
             "dominated by precision and should not be read as a summary of "
             "clinical usefulness."},
    {"name": "Specificity", "level": "scan",
     "plain": "Of the scans with no aneurysm, how many were correctly left "
              "unflagged?",
     "formula": "TN / (TN + FP)",
     "numerator": "control scans with no retained candidate",
     "denominator": "all control scans",
     "note": "0% throughout on the internal cohort: the system never returns "
             "a clean scan. Undefined externally, which has no control scans."},
    {"name": "Accuracy", "level": "candidate",
     "plain": "The share of all decisions that were correct.",
     "formula": "(TP + TN) / total",
     "numerator": "correct keep and reject decisions",
     "denominator": "all candidates",
     "note": "Shown only at candidate level and only for completeness. At "
             "47:1 imbalance, rejecting every candidate scores 97.9% and "
             "detects nothing, so it is never used to compare systems here."},
]


def _lesion_key(d: pd.DataFrame) -> pd.Series:
    """Global lesion identity from the within-scan index."""
    return d.subject_id.astype(str) + "#" + d.gt_label.astype(str)


def _patient(series: pd.Series) -> pd.Series:
    return series.astype(str).str.split("_ses-").str[0]


def configurations(d: pd.DataFrame) -> list[dict]:
    """Every configuration as a per-candidate keep mask."""
    out = [
        {"model": "Baseline (3D U-Net ensemble)", "setting": "Reference",
         "family": "baseline",
         "keep": pd.Series(True, index=d.index),
         "rule": "every candidate retained",
         "source": "results/dashboard/candidates_*.csv (Stage 1 output)"},
        {"model": "Volume threshold (Ma 2020)", "setting": "Reference",
         "family": "prior-art",
         "keep": d.n_voxels >= MA_2020_MIN_VOXELS,
         "rule": f"n_voxels >= {MA_2020_MIN_VOXELS}",
         "source": "reimplemented; reproduces the published table exactly"},
    ]
    for clf, label in (("svm", "Hybrid-SVM"), ("rf", "Hybrid-RF")):
        for setting, retained in (("conservative", "100%"),
                                  ("primary", "95%"),
                                  ("aggressive", "90%")):
            col = f"{clf}_keep_{setting}"
            if col not in d.columns:
                continue
            out.append({
                "model": label,
                "setting": setting.capitalize(),
                "family": clf,
                "keep": d[col] == 1,
                "rule": f"recorded {col} flag; threshold frozen on "
                        f"development data at {retained} true-positive "
                        f"retention",
                "source": "models/classifiers/meta.json (threshold) + "
                          "results/dashboard/candidates_*.csv (decision)",
            })
    return out


def _safe(n, dd):
    return None if not dd else 100.0 * n / dd


@functools.lru_cache(maxsize=4)
def build(dataset: str,
          seconds_per_candidate: float = DEFAULT_SECONDS_PER_CANDIDATE
          ) -> dict | None:
    """The complete matrix for one cohort."""
    d = store.dashboard_candidates(dataset)
    scans = store.scan_table(dataset)
    if d is None or scans is None:
        return None

    meta = store.DATASETS[dataset]
    n_scans = int(len(scans))
    n_lesions = int(scans.n_gt_lesions.sum())
    positive_scans = set(scans.loc[scans.n_gt_lesions > 0, "subject_id"])
    control_scans = set(scans.loc[scans.n_gt_lesions == 0, "subject_id"])
    all_scans = set(scans.subject_id)

    pat_of = {s: str(s).split("_ses-")[0] for s in all_scans}
    positive_patients = {pat_of[s] for s in positive_scans}
    all_patients = set(pat_of.values())
    # A patient is a control only if none of their visits carries a lesion.
    control_patients = all_patients - positive_patients

    lesion = _lesion_key(d)
    is_tp = d.y_true == 1
    fp_proposed = int((~is_tp).sum())

    rows = []
    for cfg in configurations(d):
        keep = cfg["keep"]

        # ---- candidate level: a full 2x2
        c_tp = int((is_tp & keep).sum())
        c_fp = int((~is_tp & keep).sum())
        c_fn = int((is_tp & ~keep).sum())
        c_tn = int((~is_tp & ~keep).sum())

        # ---- lesion level: detection only, no true negative
        l_tp = int(lesion[is_tp & keep].nunique())
        l_fn = n_lesions - l_tp
        # Of the missed lesions, how many never had a candidate at all. Those
        # are unrecoverable by any filter and are counted separately, because
        # blaming the filter for them would be wrong.
        l_proposed = int(lesion[is_tp].nunique())
        l_never_proposed = n_lesions - l_proposed
        l_lost_to_filter = l_proposed - l_tp

        # ---- scan level: a full 2x2 wherever controls exist
        flagged = set(d.loc[keep, "subject_id"].astype(str).unique())
        s_tp = len(positive_scans & flagged)
        s_fp = len(control_scans & flagged)
        s_fn = len(positive_scans - flagged)
        s_tn = len(control_scans - flagged)

        # ---- patient level
        flagged_pat = {pat_of.get(s, s) for s in flagged}
        p_tp = len(positive_patients & flagged_pat)
        p_fp = len(control_patients & flagged_pat)
        p_fn = len(positive_patients - flagged_pat)
        p_tn = len(control_patients - flagged_pat)

        sens = _safe(l_tp, n_lesions)

        # Two precisions, because the project's published figure is not the
        # textbook one and the difference is worth seeing rather than
        # quietly resolving.
        #
        #   precision_pct            the published definition: distinct
        #                            LESIONS detected over lesions detected
        #                            plus FALSE CANDIDATES retained. The
        #                            numerator and denominator count
        #                            different things.
        #   precision_candidate_pct  the strict candidate-level figure:
        #                            retained true candidates over all
        #                            retained candidates.
        #
        # On the internal cohort they are identical, because every detected
        # lesion there has exactly one matching candidate (40 and 40), which
        # is why the difference never surfaced. On the external cohort 55
        # true candidates cover only 53 distinct lesions, and the two
        # definitions diverge: 4.93% published against 5.10% strict for the
        # baseline. The published value is reproduced so nothing here
        # contradicts the thesis, and the strict value is carried alongside
        # it so the mixed denominator is visible rather than buried.
        prec = _safe(l_tp, l_tp + c_fp)
        prec_cand = _safe(c_tp, c_tp + c_fp)
        f1 = (None if not prec or not sens or (prec + sens) == 0
              else 2 * prec * sens / (prec + sens))
        removed = fp_proposed - c_fp

        rows.append({
            "model": cfg["model"],
            "setting": cfg["setting"],
            "family": cfg["family"],
            "label": f'{cfg["model"]} — {cfg["setting"]}',
            "dataset": dataset,
            "cohort": meta["label"],
            "rule": cfg["rule"],
            "source": cfg["source"],

            "candidate": {"tp": c_tp, "fp": c_fp, "fn": c_fn, "tn": c_tn,
                          "total": c_tp + c_fp + c_fn + c_tn,
                          "accuracy_pct": _safe(c_tp + c_tn,
                                                c_tp + c_fp + c_fn + c_tn),
                          "precision_pct": prec_cand,
                          "tn_defined": True},
            "lesion": {"tp": l_tp, "fn": l_fn, "tn": None,
                       "annotated": n_lesions,
                       "never_proposed": l_never_proposed,
                       "lost_to_filter": l_lost_to_filter,
                       "sensitivity_pct": sens,
                       "tn_defined": False},
            "scan": {"tp": s_tp, "fp": s_fp, "fn": s_fn, "tn": s_tn,
                     "scans": n_scans,
                     "positive": len(positive_scans),
                     "control": len(control_scans),
                     "specificity_pct": _safe(s_tn, s_tn + s_fp),
                     "tn_defined": bool(control_scans)},
            "patient": {"tp": p_tp, "fp": p_fp, "fn": p_fn, "tn": p_tn,
                        "patients": len(all_patients),
                        "positive": len(positive_patients),
                        "control": len(control_patients),
                        "specificity_pct": _safe(p_tn, p_tn + p_fp),
                        "tn_defined": bool(control_patients)},

            "sensitivity_pct": sens,
            "precision_pct": prec,
            "precision_candidate_pct": prec_cand,
            "precision_definitions_agree": (
                prec is not None and prec_cand is not None
                and abs(prec - prec_cand) < 0.005),
            "recall_pct": sens,          # recall is sensitivity; same number
            "f1": None if f1 is None else f1 / 100.0,
            "fp_per_scan": c_fp / n_scans if n_scans else None,
            "fp_rejected_pct": (None if cfg["family"] == "baseline"
                                else _safe(removed, fp_proposed)),
            # Rejected false alarms and all rejected candidates are different
            # populations: the second also includes true candidates the filter
            # discarded (c_fn). The overview once printed candidates_rejected
            # as "false alarms removed"; fp_removed is the field for that.
            "fp_removed": None if cfg["family"] == "baseline" else removed,
            "candidates_retained": c_tp + c_fp,
            "candidates_rejected": c_fn + c_tn,
            "processing_time_s": None,   # never instrumented
            "modelled_review_time_s_per_scan": (
                removed * seconds_per_candidate / n_scans if n_scans else None),
        })

    return {
        "dataset": dataset,
        "cohort": meta["label"],
        "accession": meta["accession"],
        "modality": store.MODALITY,
        "scans": n_scans,
        "patients": len(all_patients),
        "lesions": n_lesions,
        "candidates": int(len(d)),
        "positive_scans": len(positive_scans),
        "control_scans": len(control_scans),
        "fp_proposed": fp_proposed,
        "seconds_per_candidate": seconds_per_candidate,
        "levels": LEVEL_NOTES,
        "metrics": METRIC_DEFS,
        "rows": rows,
        "notes": [
            "Processing time was never instrumented and is reported as not "
            "evaluated rather than estimated.",
            "Modelled review time is candidates removed x an assumed review "
            "duration. No reader study was performed.",
            "True negatives are undefined at lesion level and are not "
            "reported there.",
            "Lesion identity is (subject_id, gt_label); gt_label is a "
            "within-scan index.",
            "The published precision counts distinct lesions in its "
            "numerator and false candidates in its denominator. It is "
            "reproduced here as `precision_pct`; the strict candidate-level "
            "figure is carried beside it as `precision_candidate_pct`. They "
            "agree on the internal cohort and differ externally, where 55 "
            "true candidates cover 53 distinct lesions.",
        ],
    }
