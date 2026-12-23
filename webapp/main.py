"""FastAPI application: API endpoints and the static frontend.

Run it with

    pip install fastapi uvicorn
    uvicorn webapp.main:app --reload --port 8000

then open http://127.0.0.1:8000.

The split is deliberate. Every endpoint below returns JSON read from the
frozen result tables, and the frontend in `static/` does all the rendering.
Nothing is server-rendered, so the API can be inspected directly with curl
during a demonstration, which is a useful thing to be able to do when someone
asks where a number came from.

Endpoints report absence honestly. A loader that finds no file produces
`{"available": false, "reason": ...}` rather than an empty list, because an
empty chart and a missing file look identical in a browser and mean very
different things.

Inference is not wired. The trained weights are present and
`src/inference.py` works, but a five-fold 3D U-Net over a full volume takes
minutes on CPU, which is not something to put in the middle of a live
demonstration. The scan viewer therefore renders real volumes and overlays
real candidate detections from the frozen evaluation, and says so. There is no
code path anywhere in this application that fabricates a detection.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse, Response

from . import geometry, imaging, knowledge, matrix, store

HERE = Path(__file__).resolve().parent
STATIC = HERE / "static"

app = FastAPI(
    title="Aneurysm FP-Reduction Research Console",
    description=("Research prototype. TOF-MRA intracranial aneurysm detection "
                 "with a radiomics false-positive reduction stage. Not a "
                 "clinical diagnostic device."),
    version="1.0.0",
    docs_url="/api/docs",
)
# No compression middleware. GZipMiddleware rewrites every response body,
# including the file responses that serve the stylesheet and scripts, and it
# has to recompute Content-Length to match. When that goes wrong the browser
# does not report a status code: the request simply fails at the transport
# level, which looks identical to the server being down. The payloads here are
# tens of kilobytes over loopback, so compression buys nothing worth that
# failure mode.

DISCLAIMER = (
    "This software is a research prototype for experimental analysis of "
    "intracranial aneurysm detection and false-positive reduction in TOF-MRA. "
    "It is not a clinically validated diagnostic device and must not be used "
    "as a substitute for assessment by qualified medical professionals.")


def unavailable(reason: str) -> JSONResponse:
    """A 200 carrying an explicit absence.

    Deliberately not a 404. The resource exists as a concept and the frontend
    has a panel for it; what is missing is the file behind it, and the panel
    needs to say which file and how to produce it. An error status would send
    the frontend down its generic failure path and lose that message.
    """
    return JSONResponse({"available": False, "reason": reason})


def ok(payload: dict) -> JSONResponse:
    return JSONResponse({"available": True, **payload})


def require_dataset(dataset: str) -> dict:
    meta = store.DATASETS.get(dataset)
    if meta is None:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown dataset '{dataset}'. "
                   f"Expected one of: {', '.join(store.DATASETS)}.")
    return meta


# --------------------------------------------------------------- meta

@app.get("/api/meta")
def meta():
    """Everything the frontend needs to draw its shell before any page loads."""
    models = store.model_inventory()
    return ok({
        "title": "False-Positive Reduction in TOF-MRA Intracranial Aneurysm "
                 "Detection Using 3D U-Net and Radiomics",
        "modality": store.MODALITY,
        "status": "Research prototype",
        "disclaimer": DISCLAIMER,
        "datasets": [{"key": k, "label": v["label"],
                      "accession": v["accession"]}
                     for k, v in store.DATASETS.items()],
        "models": models,
        "inference": {
            "enabled": False,
            "reason": "Live inference is not wired into this interface. The "
                      "trained weights are present and src/inference.py runs "
                      "them, but a five-fold 3D U-Net over a whole volume "
                      "takes minutes on CPU. The viewer shows real scans with "
                      "the candidate detections recorded in the frozen "
                      "evaluation.",
        },
    })


# --------------------------------------------------------------- results

@app.get("/api/operating-points")
def operating_points(dataset: str = Query("internal")):
    require_dataset(dataset)
    d = store.ops_for(dataset)
    if d is None:
        return unavailable(
            "powerbi/data/fact_operating_points.csv not found. Run "
            "`python powerbi/build_powerbi_tables.py` to create it.")
    return ok({"dataset": dataset, "rows": store.frame_to_records(d)})


@app.get("/api/summary")
def summary(dataset: str = Query("internal")):
    """Dataset counts plus the baseline and best-filter operating points."""
    require_dataset(dataset)
    s = store.dataset_summary(dataset)
    if s is None:
        return unavailable(
            f"results/dashboard/{store.DATASETS[dataset]['scans_csv']} not "
            f"found. Run `python src/export_dashboard_data.py`.")
    d = store.ops_for(dataset)
    head = {}
    if d is not None:
        base = d[d.System == "Baseline"]
        best = d[(d.System == "Hybrid-RF") & (d.Setting == "Aggressive")]
        if not base.empty and not best.empty:
            b, k = base.iloc[0], best.iloc[0]
            head = {
                "baseline": {"sensitivity": float(b.Sensitivity_pct),
                             "fp_per_scan": float(b.FP_per_scan),
                             "precision": float(b.Precision_pct)},
                "best": {"setting": "Hybrid-RF aggressive",
                         "sensitivity": float(k.Sensitivity_pct),
                         "fp_per_scan": float(k.FP_per_scan),
                         "precision": float(k.Precision_pct),
                         "fp_rejected": float(k.FP_rejected_pct)},
                "sensitivity_cost_pp": round(
                    float(b.Sensitivity_pct) - float(k.Sensitivity_pct), 2),
            }
    return ok({"dataset": dataset, "counts": s, "headline": head,
               "development": store.dev_counts()})


@app.get("/api/statistics")
def statistics():
    d = store.statistics()
    if d is None:
        return unavailable("powerbi/data/fact_statistics.csv not found.")
    return ok({"rows": store.frame_to_records(d)})


@app.get("/api/location-prior")
def location_prior():
    d = store.location_prior()
    if d is None:
        return unavailable("powerbi/data/fact_location_prior.csv not found.")
    return ok({"rows": store.frame_to_records(d)})


# --------------------------------------------------------------- features

@app.get("/api/features")
def features():
    d = store.features()
    if d is None:
        return unavailable(
            "powerbi/data/dim_feature.csv not found. Run "
            "`python powerbi/build_powerbi_tables.py`.")
    return ok({"rows": store.frame_to_records(d),
               "selection": store.selection_record()})


@app.get("/api/feature-importance")
def feature_importance():
    """Impurity importance from the trained forest, or why it is absent.

    Loaded from the fitted model rather than recomputed. An importance chart
    that did not come from the model that produced the published results would
    be decoration, so when the model or its dependencies are missing this
    returns the reason and the frontend shows that instead of a chart.
    """
    F = store.features()
    names = list(F.Feature) if F is not None else []
    path = store.MODELS / "classifiers" / "rf.joblib"
    if not path.exists():
        return unavailable(f"{path.relative_to(store.ROOT)} not found. Train "
                           f"the classifiers with `python src/evaluate.py`.")
    try:
        import joblib
    except ImportError:
        return unavailable(
            "Reading the trained forest needs joblib and scikit-learn. "
            "Install them with `pip install joblib scikit-learn`.")
    try:
        model = joblib.load(path)
    except Exception as exc:                                # noqa: BLE001
        return unavailable(f"rf.joblib could not be loaded: "
                           f"{type(exc).__name__}. This usually means the "
                           f"scikit-learn version differs from the one that "
                           f"wrote it.")
    imp = getattr(model, "feature_importances_", None)
    if imp is None:
        return unavailable(f"The object in rf.joblib is a "
                           f"{type(model).__name__}, which exposes no "
                           f"feature_importances_.")
    stored = getattr(model, "feature_names_in_", None)
    if stored is not None:
        cols = [str(s) for s in stored]
    elif len(imp) == len(names):
        cols = names
    else:
        return unavailable(
            f"The forest reports {len(imp)} features but the selected set has "
            f"{len(names)}, and the model stored no feature names. The "
            f"mapping cannot be established, so no importances are shown.")
    rows = sorted(({"feature": c, "importance": float(v)}
                   for c, v in zip(cols, imp)),
                  key=lambda r: -r["importance"])
    return ok({"rows": rows, "method": "Mean decrease in impurity",
               "model": type(model).__name__})


# --------------------------------------------------------------- candidates

@app.get("/api/candidates")
def candidates(dataset: str = Query("internal"),
               label: str | None = Query(None),
               setting: str = Query("aggressive"),
               decision: str | None = Query(None),
               subject: str | None = Query(None),
               min_score: float | None = Query(None),
               max_score: float | None = Query(None),
               limit: int = Query(500, ge=1, le=5000),
               offset: int = Query(0, ge=0)):
    """Filtered candidate rows, paged.

    Paged because the candidate table is nearly three thousand rows and
    shipping all of them to redraw a filtered view wastes the one thing a
    demonstration cannot spare, which is time on screen.
    """
    meta = require_dataset(dataset)
    C = store.candidates()
    if C is None:
        return unavailable("powerbi/data/fact_candidates.csv not found.")
    d = C[C.Cohort == meta["table"]].copy()

    if label in ("TP", "FP"):
        d = d[d.label == label]
    if subject:
        d = d[d.subject_id.astype(str).str.contains(subject, case=False,
                                                    regex=False)]
    keep_col = f"rf_keep_{setting}"
    if decision in ("retained", "rejected") and keep_col in d.columns:
        d = d[d[keep_col] == (1 if decision == "retained" else 0)]
    if min_score is not None:
        d = d[d.rf_score >= min_score]
    if max_score is not None:
        d = d[d.rf_score <= max_score]

    total = int(len(d))
    d = d.sort_values("rf_score", ascending=False).iloc[offset:offset + limit]
    return ok({"dataset": dataset, "total": total, "offset": offset,
               "limit": limit, "setting": setting,
               "rows": store.frame_to_records(d)})


@app.get("/api/candidate/{candidate_id}/features")
def candidate_features(candidate_id: str,
                       dataset: str = Query("internal")):
    require_dataset(dataset)
    out = store.feature_values(dataset, candidate_id)
    if out is None:
        return unavailable(
            f"No feature row for {candidate_id}. The full radiomics file for "
            f"this dataset may be missing from features/.")
    return ok(out)


# --------------------------------------------------------------- scans

@app.get("/api/scans")
def scans(dataset: str = Query("internal")):
    require_dataset(dataset)
    rows = store.available_scans(dataset)
    if not rows:
        return unavailable(
            f"No scan table for {dataset}. Run "
            f"`python src/export_dashboard_data.py`.")
    return ok({"dataset": dataset, "rows": rows,
               "with_volume": sum(1 for r in rows if r["has_volume"])})


@app.get("/api/scan/{subject_id}/info")
def scan_info(subject_id: str):
    try:
        return ok(imaging.volume_info(subject_id))
    except imaging.VolumeError as exc:
        return unavailable(str(exc))


@app.get("/api/scan/{subject_id}/slice.png")
def scan_slice(subject_id: str, plane: str = Query("axial"),
               index: int | None = Query(None),
               lo: float = Query(1.0, ge=0.0, le=49.0),
               hi: float = Query(99.5, ge=51.0, le=100.0),
               zoom: int = Query(1, ge=1, le=6),
               slab: int = Query(0, ge=0, le=20),
               gamma: float = Query(1.0, ge=0.5, le=4.0)):
    """One rendered slice, or a thin slab of `slab` slices either side.

    Returns an image, so a failure cannot be reported in the body the way the
    JSON endpoints do. The reason goes in a response header instead, and the
    frontend reads it to show a message rather than a broken image icon.
    """
    try:
        png, info = imaging.slice_png(subject_id, plane, index, lo, hi, zoom, slab, gamma)
    except imaging.VolumeError as exc:
        return Response(status_code=404, content=str(exc),
                        media_type="text/plain",
                        headers={"X-Unavailable-Reason": str(exc)})
    return Response(png, media_type="image/png", headers={
        "X-Slice-Index": str(info["index"]),
        "X-Slice-Count": str(info["n_slices"]),
        "X-Image-Width": str(info["width"]),
        "X-Image-Height": str(info["height"]),
        "Cache-Control": "public, max-age=3600",
    })


@app.get("/api/scan/{subject_id}/candidates")
def scan_candidates(subject_id: str):
    """Every candidate on one scan, with its coordinates and decisions.

    The viewer needs the whole list rather than the slice-local one: a reader
    works through a scan's findings in order, which means a panel listing all
    of them and jumping the viewports to each. That is how a reading
    workstation presents measurements, and it is the only way to see a
    candidate that sits forty slices away from the one on screen.
    """
    C = store.candidates()
    if C is None:
        return unavailable("powerbi/data/fact_candidates.csv not found.")
    d = C[C.subject_id == subject_id]
    if d.empty:
        return ok({"subject_id": subject_id, "rows": [], "counts": {}})
    d = d.sort_values("rf_score", ascending=False)
    rows = store.frame_to_records(d)
    counts = {
        "total": int(len(d)),
        "true_positive": int((d.label == "TP").sum()),
        "false_positive": int((d.label == "FP").sum()),
    }
    # Lesion accounting, which the candidate table on its own cannot give.
    # A scan can hold two annotated aneurysms and one true-positive
    # candidate: the filter then keeps "one of one proposed", which is not
    # the same claim as "both aneurysms found". These three numbers are what
    # keeps those apart, and they come from the scan table rather than from
    # counting rows here.
    F = store.scans_fact()
    if F is not None:
        f = F[F.subject_id == subject_id]
        if not f.empty:
            r0 = f.iloc[0]
            counts["gt_lesions"] = int(r0.n_gt_lesions)
            counts["detected_lesions"] = int(r0.n_detected_lesions)
            counts["missed_lesions"] = int(r0.n_missed_lesions)
    for s in ("conservative", "primary", "aggressive"):
        col = f"rf_keep_{s}"
        if col in d.columns:
            counts[f"retained_{s}"] = int((d[col] == 1).sum())
    return ok({"subject_id": subject_id, "rows": rows, "counts": counts})


@app.get("/api/scan/{subject_id}/overlays")
def scan_overlays(subject_id: str, plane: str = Query("axial"),
                  index: int = Query(0, ge=0),
                  tolerance: float = Query(4.0, ge=0.0, le=32.0)):
    try:
        rows = imaging.candidate_overlays(subject_id, plane, index, tolerance)
    except imaging.VolumeError as exc:
        return unavailable(str(exc))
    return ok({"subject_id": subject_id, "plane": plane, "index": index,
               "rows": rows})


# --------------------------------------------------------------- methodology

@app.get("/api/pipeline")
def pipeline():
    """Each pipeline stage with its status established by looking for files.

    A methodology diagram is the easiest artefact in a research project to get
    quietly out of date: the description stays, the code changes. Each stage
    here names the file that implements it and the output that proves it ran,
    and the status is whatever the filesystem says. A stage whose code exists
    but whose outputs do not is reported as implemented but not run, which is
    a different claim from either working or missing.
    """
    from src import config
    stages = [
        ("Acquire data",
         "Obtain the two public TOF-MRA cohorts and their lesion annotations.",
         "src/download_lausanne.py,src/download_brisbane.py", "data/raw/*"),
        ("Preprocess",
         f"Resample to {config.TARGET_SPACING[0]:g} mm isotropic spacing and "
         f"normalise intensity, so a millimetre and a grey level mean the "
         f"same thing across scanners.",
         "src/preprocess.py", "data/preprocessed/*_tof.nii.gz"),
        ("Split by patient",
         "Divide into cross-validation folds and a held-out test set, keeping "
         "every scan of one person on the same side.",
         "src/make_splits.py", "data/splits/folds.json"),
        ("Train the 3D U-Net",
         f"Fit {config.N_FOLDS} 3D U-Nets on {config.PATCH_SIZE[0]}-cubed "
         f"patches with a recall-weighted loss.",
         "src/train_unet.py,src/unet3d.py,src/patch_dataset.py",
         "models/unet/fold*_best.pt"),
        ("Run detection",
         "Apply the ensemble, average the folds, threshold, and group voxels "
         "into discrete candidate regions.",
         "src/inference.py", "results/predictions/*.csv"),
        ("Extract candidate features",
         "Compute PyRadiomics shape and texture per candidate, then add the "
         "3D U-Net's own confidence and an anatomical location prior.",
         "src/extract_radiomics.py,src/spatial_prior.py",
         "features/radiomics_*.csv"),
        ("Select features",
         "Narrow with LASSO, then drop features not selected consistently "
         "across folds.",
         "src/select_features.py", "features/selected_*.json"),
        ("Train the classifiers",
         "Fit an SVM and a Random Forest on the selected features, fixing "
         "three operating points on each.",
         "src/evaluate.py", "models/classifiers/*.joblib"),
        ("Evaluate",
         "Score every configuration on the internal and external test sets, "
         "once, with everything frozen.",
         "src/evaluate.py,src/statistics.py", "results/tables/*.csv"),
        ("Compare against simpler filters",
         "Run a volume-threshold rule as a reference point, implemented in "
         "this work rather than reproduced from a paper.",
         "src/fp_baselines.py", "results/tables/*.csv"),
    ]
    out = []
    for i, (name, purpose, code, artefact) in enumerate(stages, start=1):
        files = [c.strip() for c in code.split(",")]
        code_ok = all((store.ROOT / f).exists() for f in files)
        try:
            hits = list(store.ROOT.glob(artefact))
        except (OSError, ValueError):
            hits = []
        status = ("code-missing" if not code_ok
                  else "ran" if hits else "no-output")
        out.append({"step": i, "name": name, "purpose": purpose,
                    "code": files, "artefact": artefact,
                    "status": status, "artefact_count": len(hits)})
    return ok({"stages": out,
               "config": {
                   "epochs": config.EPOCHS,
                   "steps_per_epoch": config.STEPS_PER_EPOCH,
                   "batch_size": config.BATCH_SIZE,
                   "learning_rate": config.LEARNING_RATE,
                   "weight_decay": config.WEIGHT_DECAY,
                   "patch_size": list(config.PATCH_SIZE),
                   "target_spacing": list(config.TARGET_SPACING),
                   "n_folds": config.N_FOLDS,
                   "prob_threshold": config.PROB_THRESHOLD,
                   "pos_patch_fraction": config.POS_PATCH_FRACTION,
                   "hard_negative_fraction": config.HARD_NEGATIVE_FRACTION,
                   "tversky_alpha": config.TVERSKY_ALPHA,
                   "tversky_beta": config.TVERSKY_BETA,
                   "merge_distance_mm": config.MERGE_DISTANCE_MM,
                   "hit_distance_mm": config.HIT_DISTANCE_MM,
               }})


@app.get("/api/datasets")
def datasets():
    out = {"cohorts": store.frame_to_records(store.cohorts()),
           "slices": store.frame_to_records(store.slices()),
           "summaries": [s for s in
                         (store.dataset_summary(k) for k in store.DATASETS)
                         if s is not None],
           "development": store.dev_counts()}
    return ok(out)


# --------------------------------------------------------------- exports

EXPORTABLE = {
    "fact_operating_points.csv":
        "Every configuration at every fixed threshold, both datasets. The "
        "source of every performance figure in this application.",
    "dim_feature.csv":
        "The final feature set with LASSO coefficients and selection "
        "stability.",
    "fact_candidates.csv":
        "One row per candidate: coordinates, 3D U-Net confidence, classifier "
        "scores, retention decision at each operating point, and the "
        "reference label where one exists.",
    "fact_scans.csv":
        "One row per scan: candidate count, true and false positives, and "
        "missed lesions.",
    "dim_cohort.csv": "Cohort sizes and composition.",
    "dim_slices.csv":
        "Axial slice counts measured from the NIfTI headers, with excluded "
        "volumes listed separately.",
    "fact_location_prior.csv":
        "The anatomical prior's distribution on each dataset, which is the "
        "evidence for why external performance falls.",
    "fact_statistics.csv":
        "Confidence intervals and test results where they were computed.",
}


@app.get("/api/exports")
def exports():
    rows = []
    for name, desc in EXPORTABLE.items():
        p = store.PB / name
        rows.append({"file": name, "description": desc,
                     "present": p.exists(),
                     "bytes": p.stat().st_size if p.exists() else 0})
    return ok({"rows": rows})


@app.get("/api/export/{filename}")
def export_file(filename: str):
    """Serve one results CSV.

    The filename is checked against the fixed inventory above rather than
    sanitised, which closes path traversal by construction: a name that is not
    a key is refused outright, so no `../` can ever reach the filesystem.
    """
    if filename not in EXPORTABLE:
        raise HTTPException(status_code=404,
                            detail=f"'{filename}' is not an exportable "
                                   f"table.")
    p = store.PB / filename
    if not p.exists():
        raise HTTPException(
            status_code=404,
            detail=f"{filename} has not been generated. Run "
                   f"`python powerbi/build_powerbi_tables.py`.")
    return FileResponse(p, media_type="text/csv", filename=filename)


# --------------------------------------------------- 3D geometry and studio

@app.get("/api/scan/{subject_id}/review")
def scan_review(subject_id: str):
    """Bind image metadata, model candidates and any verified references to a study."""
    dataset = "external" if subject_id.startswith("brisbane_") else "internal"
    table = store.scan_table(dataset)
    if table is None:
        return unavailable("The frozen scan table is unavailable for this cohort.")
    rows = table[table.subject_id == subject_id]
    if len(rows) != 1:
        return unavailable("This study does not have a unique record in the frozen scan table.")
    row = rows.iloc[0]

    try:
        volume, affine = imaging.review_volume(subject_id)
    except imaging.VolumeError as exc:
        return unavailable(str(exc))

    if store.candidates() is None:
        return unavailable("The frozen candidate table is unavailable.")
    candidates = geometry.candidate_points(subject_id)
    if len(candidates) != int(row.n_tp) + int(row.n_fp):
        return unavailable("The candidate count differs from the frozen scan record.")
    if any(not all(0 <= value < limit for value, limit in zip(c["pos"], volume["shape"]))
           for c in candidates):
        return unavailable("A recorded candidate position is outside the study voxel grid.")

    lesions, annotation_reason = None, None
    try:
        mask = imaging.review_mask(subject_id, volume["shape"], affine)
        lesions = geometry.recorded_lesions(subject_id, dataset, mask, candidates,
                                            int(row.n_gt_lesions), int(row.n_detected_lesions))
    except (ImportError, imaging.VolumeError) as exc:
        annotation_reason = str(exc)
    return ok({**volume, "candidates": candidates, "lesions": lesions,
               "annotation_reason": annotation_reason})


@app.get("/api/scan/{subject_id}/geometry")
def scan_geometry(subject_id: str):
    """The arterial tree of one real volume, as points, plus its bounds.

    This is the data behind the 3D viewport. Each point is a voxel at or above
    the 99th percentile of the non-zero intensity distribution in this
    subject's own TOF-MRA volume. Nothing is modelled, idealised or borrowed
    from an atlas: an empty response means the volume is not on disk, not that
    a stand-in should be drawn.
    """
    try:
        g = geometry.cached(subject_id)
    except imaging.VolumeError as exc:
        return unavailable(str(exc))
    g["candidates"] = geometry.candidate_points(subject_id)
    return ok(g)


@app.get("/api/scan/{subject_id}/arteries")
def scan_arteries(subject_id: str):
    """The scan as one byte per voxel with arteries made brighter (display only)."""
    try:
        body = imaging.artery_volume(subject_id)
    except imaging.VolumeError as exc:
        return Response(status_code=404, content=str(exc), media_type="text/plain")
    return Response(body, media_type="application/octet-stream", headers={
        "Content-Encoding": "gzip", "Cache-Control": "public, max-age=86400"})


@app.get("/api/scan/{subject_id}/trace")
def scan_trace(subject_id: str):
    """Candidate positions and recorded decisions without the point cloud.

    The cloud is 150 kB and the decisions are 20; switching operating point
    should not refetch geometry that has not changed.
    """
    rows = geometry.candidate_points(subject_id)
    if not rows:
        return unavailable(f"No candidate records for {subject_id}.")
    return ok({"subject_id": subject_id, "candidates": rows})


@app.get("/api/matrix")
def results_matrix(dataset: str = Query("internal"),
                   seconds_per_candidate: float = Query(6.0, ge=0.0,
                                                        le=120.0)):
    """Every configuration at every evaluation level, with full counts.

    Computed from the raw candidate records rather than read from a results
    table, and verified to reproduce every row of
    `results/tables/FINAL_test_results.md` and
    `EXTERNAL_brisbane_results.md` to the published decimal place \u2014
    sensitivity, false-positive rejection, precision, F1 and FP/scan, on both
    cohorts.

    Four levels are returned separately because their denominators count
    different things. True negatives are reported only where they are
    defined: at candidate, scan and patient level. At lesion level they are
    not, and the response says so rather than supplying a zero.
    """
    require_dataset(dataset)
    m = matrix.build(dataset, seconds_per_candidate)
    if m is None:
        return unavailable(
            "results/dashboard/candidates_*.csv not found. Run "
            "`python -m src.export_dashboard_data --splits test brisbane`.")
    return ok(m)


# --------------------------------------------------- education and evidence

@app.get("/api/medical-facts")
def medical_facts():
    """Cited medical statistics and this project's own measured figures.

    Each entry carries its population, denominator, year, source and a caveat.
    An entry without a source is not served, because an uncited medical
    statistic in a clinical-looking interface is worse than no statistic.
    """
    return ok({"rows": knowledge.MEDICAL_FACTS})


@app.get("/api/glossary")
def glossary():
    return ok({"rows": knowledge.GLOSSARY})


@app.get("/api/examiner")
def examiner(q: str | None = Query(None), section: str | None = Query(None)):
    """The examiner question bank, filtered.

    Every answer carries a support classification — directly supported,
    partially supported, or not evaluated — and the files that back it. The
    classification is part of the answer, not a footnote: an answer the
    project cannot support is more useful labelled than dressed up.
    """
    rows = knowledge.EXAMINER
    if section:
        rows = [r for r in rows if r["section"] == section]
    if q:
        needle = q.lower()
        rows = [r for r in rows
                if needle in r["q"].lower() or needle in r["a"].lower()]
    sections = []
    for r in knowledge.EXAMINER:
        if r["section"] not in sections:
            sections.append(r["section"])
    counts = {k: sum(1 for r in knowledge.EXAMINER if r["support"] == k)
              for k in ("directly", "partially", "not_evaluated")}
    return ok({"rows": rows, "sections": sections, "counts": counts,
               "total": len(knowledge.EXAMINER)})


@app.get("/api/readiness")
def readiness():
    return ok({"rows": knowledge.READINESS})


@app.get("/api/gain-loss")
def gain_loss(dataset: str = Query("internal"),
              clf: str = Query("rf"),
              setting: str = Query("aggressive"),
              seconds_per_candidate: float = Query(6.0, ge=0.0, le=120.0)):
    """What the filter removed and what it cost, from the candidate records.

    Recomputed here from `fact_candidates.csv` rather than read from a
    results table, so the two can be compared. Lesion identity is
    (subject_id, gt_label): gt_label is a within-scan index, and treating it
    as a global lesion id understates sensitivity by roughly twentyfold.

    `seconds_per_candidate` is the review-time assumption. It is a parameter
    rather than a constant because it is an assumption, and an assumption the
    reader can move is one they can see the leverage of.
    """
    meta = require_dataset(dataset)
    if clf not in ("rf", "svm"):
        raise HTTPException(status_code=400, detail="clf must be rf or svm.")
    if setting not in ("conservative", "primary", "aggressive"):
        raise HTTPException(status_code=400, detail="unknown setting.")

    import pandas as pd
    full = store.dashboard_candidates(dataset)
    if full is None:
        return unavailable(
            "results/dashboard/candidates_*.csv not found. Run "
            "`python -m src.export_dashboard_data --splits test brisbane`.")
    scans = store.scan_table(dataset)
    if scans is None:
        return unavailable("Per-scan table not found.")

    n_scans = int(len(scans))
    n_lesions = int(scans.n_gt_lesions.sum())
    lesion = full.subject_id.astype(str) + "#" + full.gt_label.astype(str)
    keep = full[f"{clf}_keep_{setting}"] == 1
    is_tp = full.y_true == 1

    fp_before = int((~is_tp).sum())
    fp_after = int(((~is_tp) & keep).sum())
    les_before = int(lesion[is_tp].nunique())
    les_after = int(lesion[is_tp & keep].nunique())

    removed = fp_before - fp_after
    return ok({
        "dataset": dataset, "label": meta["label"],
        "classifier": clf.upper(), "setting": setting,
        "scans": n_scans, "lesions_annotated": n_lesions,
        "gain": {
            "fp_before": fp_before, "fp_after": fp_after,
            "fp_removed": removed,
            "fp_rejected_pct": round(100.0 * removed / fp_before, 2)
                               if fp_before else None,
            "fp_per_scan_before": round(fp_before / n_scans, 2),
            "fp_per_scan_after": round(fp_after / n_scans, 2),
            "precision_before_pct": round(100.0 * int(is_tp.sum())
                                          / max(len(full), 1), 2),
            "precision_after_pct": round(100.0 * int((is_tp & keep).sum())
                                         / max(int(keep.sum()), 1), 2),
        },
        "loss": {
            # Carried inside `loss` as well as at the top level. Every
            # sensitivity statement needs its denominator beside it, and a
            # caller that has the numerator but has to reach outside the
            # block for the denominator will eventually forget to.
            "lesions_annotated": n_lesions,
            "lesions_detected_before": les_before,
            "lesions_detected_after": les_after,
            "lesions_lost_to_filter": les_before - les_after,
            "lesions_never_proposed": n_lesions - les_before,
            "sensitivity_before_pct": round(100.0 * les_before / n_lesions, 2)
                                      if n_lesions else None,
            "sensitivity_after_pct": round(100.0 * les_after / n_lesions, 2)
                                     if n_lesions else None,
        },
        "modelled_time": {
            "seconds_per_candidate": seconds_per_candidate,
            "seconds_saved_per_scan": round(
                removed * seconds_per_candidate / n_scans, 1),
            "status": "modelled",
            "basis": "candidates removed x assumed review seconds. No reader "
                     "study was performed; this is not a measured saving.",
        },
        "missed_lesion_scans": store.frame_to_records(
            scans[scans.n_missed_lesions > 0][
                ["subject_id", "n_gt_lesions", "n_detected_lesions",
                 "n_missed_lesions", "n_candidates"]]),
        "source": "Recomputed from results/dashboard/candidates_"
                  + ("test" if dataset == "internal" else "brisbane")
                  + ".csv",
    })


# --------------------------------------------------------------- frontend

# The allow-list is deliberate: an extension that is not here is refused
# rather than guessed at. That also means every new kind of asset has to be
# added, and a missing one fails as a 415 rather than as a broken page with
# no explanation - which is how the self-hosted font and the anatomical
# model were both being dropped on the floor.
MEDIA = {".html": "text/html; charset=utf-8",
         ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8",
         ".svg": "image/svg+xml",
         ".png": "image/png",
         ".ico": "image/x-icon",
         ".json": "application/json",
         # Self-hosted type.
         ".woff2": "font/woff2",
         ".woff": "font/woff",
         # The anatomical reference model and its Draco decoder.
         ".glb": "model/gltf-binary",
         ".wasm": "application/wasm",
         # The rotating anatomy stage's looping video track.
         ".webm": "video/webm",
         # The model's attribution notice, which must stay beside it.
         ".md": "text/markdown; charset=utf-8"}


@app.get("/static/{path:path}")
def static_file(path: str):
    """Serve the frontend assets.

    An explicit route rather than a StaticFiles mount. The mount is the
    conventional choice and it is one more moving part between the browser and
    four files that never change: it brings its own header handling, range
    support and content negotiation, and when any of that interacts badly with
    other middleware the browser reports a transport failure with no status
    code, which is indistinguishable from the server being down. This route
    uses the same FileResponse that already serves index.html successfully, so
    there is exactly one mechanism to reason about.

    Path traversal is closed by resolving the candidate and requiring it to sit
    inside the static directory, so `..` cannot escape regardless of encoding.
    """
    target = (STATIC / path).resolve()
    try:
        target.relative_to(STATIC.resolve())
    except ValueError:
        raise HTTPException(status_code=403, detail="Path outside /static.")
    if not target.is_file():
        raise HTTPException(status_code=404, detail=f"No such asset: {path}")
    if target.suffix.lower() not in MEDIA:
        raise HTTPException(status_code=403,
                            detail=f"Refusing to serve {target.suffix} files.")
    return FileResponse(
        target, media_type=MEDIA[target.suffix.lower()],
        # The frontend is edited during development and a stale cached script
        # is indistinguishable from a broken one, so these are never cached.
        # Rendered slices are cached separately; they are immutable.
        headers={"Cache-Control": "no-store"})


@app.get("/api/health")
def health():
    """What the server can see, for diagnosing a blank page.

    Open /api/health in the browser when the interface does not start. If the
    assets are listed here as present but the page is still blank, the files
    exist and the problem is in the browser rather than on disk.
    """
    assets = {}
    for rel in ("index.html", "css/app.css", "js/charts.js", "js/core.js",
                "js/pages.js"):
        p = STATIC / rel
        assets[rel] = {"present": p.is_file(),
                       "bytes": p.stat().st_size if p.is_file() else 0,
                       "url": f"/static/{rel}"}
    return ok({
        "static_dir": str(STATIC),
        "static_dir_exists": STATIC.is_dir(),
        "assets": assets,
        "all_assets_present": all(a["present"] for a in assets.values()),
        "data_dir": str(store.PB),
        "operating_points_present": (store.PB / "fact_operating_points.csv").is_file(),
    })


def asset_version() -> str:
    """A token that changes whenever any frontend file changes.

    Stamped into the asset URLs so the browser cannot reuse a cached copy of a
    script that has since changed. `Cache-Control: no-store` governs responses
    the browser is about to receive; it does nothing about an entry already
    sitting in the cache, and a truncated script cached during an earlier
    failed run is indistinguishable from a script with a syntax error. A
    changing query string sidesteps the cache entirely.
    """
    parts = []
    for rel in ("index.html", "css/app.css", "css/premium.css",
                "js/charts.js", "js/core.js", "js/pages.js",
                "js/pages_edu.js", "js/pages_studio.js",
                "js/pages_evidence.js",
                "js/3d/bootstrap.js", "js/3d/anatomy.js", "js/3d/studio.js",
                "js/3d/vessel.js"):
        p = STATIC / rel
        if p.is_file():
            st = p.stat()
            parts.append(f"{int(st.st_mtime)}-{st.st_size}")
    return hashlib.sha1("|".join(parts).encode()).hexdigest()[:12]


def _legacy_page() -> Response:
    """The original hand-written console."""
    page = STATIC / "index.html"
    if not page.exists():
        raise HTTPException(status_code=500,
                            detail="webapp/static/index.html is missing.")
    html = page.read_text(encoding="utf-8")
    html = html.replace("__ASSET_V__", asset_version())
    return Response(html, media_type="text/html; charset=utf-8",
                    headers={"Cache-Control": "no-store"})


@app.get("/")
def index():
    """The React console, falling back to the original if it is not built.

    `webapp/static/app/` is the Vite build output. It is committed, so the
    console runs with no Node toolchain present — `npm` is needed only to
    change the interface, not to use it. If that directory is missing or has
    been emptied, the original hand-written console is served instead and
    says so, which is a better failure than a blank page.
    """
    built = STATIC / "app" / "index.html"
    if built.exists():
        return Response(built.read_text(encoding="utf-8"),
                        media_type="text/html; charset=utf-8",
                        headers={"Cache-Control": "no-store"})
    return _legacy_page()


@app.get("/legacy")
def legacy():
    """The previous console, kept reachable.

    It renders the same API from the same frozen tables. Keeping it is
    cheap insurance: if something in the new interface misbehaves during a
    demonstration, every figure is still reachable from a build that has
    been exercised for months.
    """
    return _legacy_page()
