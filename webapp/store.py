"""Data access for the web application.

One module owns every read from disk. The API layer above it does no file
handling and the frontend never learns a path, so moving a results file means
editing this file and nothing else.

Two rules hold throughout.

  Nothing is computed that a results file already records. The operating
  points, the feature set, the candidate scores and the scan tallies are all
  read from the frozen outputs that `powerbi/build_powerbi_tables.py` writes
  from `results/tables/`. Recomputing any of them here would create a second
  source that could disagree with the thesis.

  A missing file is reported, not substituted. Every loader returns None when
  its source is absent and the endpoint above turns that into an explicit
  "unavailable" in the response. There is no sample data and no placeholder
  frame anywhere in this module, because a plausible-looking number with no
  provenance is the one failure mode that would discredit the whole
  application.

`results/v1/` holds an earlier, superseded run. Nothing here reads it.
"""
from __future__ import annotations

import functools
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
PB = ROOT / "powerbi" / "data"
FEATURES = ROOT / "features"
RESULTS = ROOT / "results"
PREPROCESSED = ROOT / "data" / "preprocessed"
MODELS = ROOT / "models"

# Internal keys to the labels used in the results tables and in the interface.
# The tables were written with "Internal test" and "External"; the interface
# names the actual hospitals, because "external" tells a reader nothing about
# what changed between the two.
DATASETS = {
    "internal": {"table": "Internal test", "label": "Lausanne (internal)",
                 "scans_csv": "scans_test.csv",
                 "radiomics": "radiomics_test_ensemble.csv",
                 "accession": "ds003949"},
    "external": {"table": "External", "label": "Royal Brisbane (external)",
                 "scans_csv": "scans_brisbane.csv",
                 "radiomics": "radiomics_brisbane_ensemble.csv",
                 "accession": "ds005096"},
}

MODALITY = "TOF-MRA"


def _csv(path: Path) -> pd.DataFrame | None:
    try:
        return pd.read_csv(path) if path.exists() else None
    except (OSError, pd.errors.ParserError, pd.errors.EmptyDataError):
        return None


# ----------------------------------------------------------------- loaders
# Cached because the frozen tables do not change while the server runs, and
# fact_candidates.csv is nearly three thousand rows that several endpoints
# read. maxsize=None is safe here: the key space is the handful of filenames
# below, not user input.

@functools.lru_cache(maxsize=None)
def operating_points() -> pd.DataFrame | None:
    """Every configuration at every fixed threshold, both datasets.

    The single source for all performance figures. The baseline's
    FP_rejected_pct is left as recorded; callers that display it blank the
    baseline themselves, since a filter that was never applied has no
    rejection rate rather than one of zero.
    """
    return _csv(PB / "fact_operating_points.csv")


@functools.lru_cache(maxsize=None)
def candidates() -> pd.DataFrame | None:
    """One row per candidate region, with scores and retention decisions."""
    return _csv(PB / "fact_candidates.csv")


@functools.lru_cache(maxsize=None)
def scans_fact() -> pd.DataFrame | None:
    return _csv(PB / "fact_scans.csv")


@functools.lru_cache(maxsize=None)
def features() -> pd.DataFrame | None:
    """The final selected feature set with coefficients and stability."""
    return _csv(PB / "dim_feature.csv")


@functools.lru_cache(maxsize=None)
def cohorts() -> pd.DataFrame | None:
    return _csv(PB / "dim_cohort.csv")


@functools.lru_cache(maxsize=None)
def slices() -> pd.DataFrame | None:
    """Axial slice counts measured from the NIfTI headers.

    Written by `powerbi/build_slice_counts.py`. Carries rows for volumes that
    are deliberately excluded from every reported figure, so a caller that
    wants only the reported cohorts has to filter rather than sum blindly.
    """
    return _csv(PB / "dim_slices.csv")


@functools.lru_cache(maxsize=None)
def location_prior() -> pd.DataFrame | None:
    return _csv(PB / "fact_location_prior.csv")


@functools.lru_cache(maxsize=None)
def statistics() -> pd.DataFrame | None:
    return _csv(PB / "fact_statistics.csv")


@functools.lru_cache(maxsize=None)
def radiomics(dataset: str) -> pd.DataFrame | None:
    """Full per-candidate feature rows, all 115 columns.

    Separate from `candidates()`, which carries only the handful of columns
    the dashboard extract needs. The explainability view wants every selected
    feature's measured value, which only lives here.
    """
    meta = DATASETS.get(dataset)
    return _csv(FEATURES / meta["radiomics"]) if meta else None


@functools.lru_cache(maxsize=None)
def scan_table(dataset: str) -> pd.DataFrame | None:
    meta = DATASETS.get(dataset)
    return _csv(RESULTS / "dashboard" / meta["scans_csv"]) if meta else None


@functools.lru_cache(maxsize=None)
def dashboard_candidates(dataset: str) -> pd.DataFrame | None:
    """The full exported candidate table for one dataset.

    Distinct from `candidates()`, which is the twenty-column Power BI extract.
    This is the file `src/export_dashboard_data.py` writes: 110 radiomic
    columns plus `gt_label`, the within-scan lesion index. Lesion-level
    sensitivity cannot be recomputed without that column, so the gain/loss
    endpoint reads here rather than from the extract.
    """
    name = "candidates_test.csv" if dataset == "internal" \
        else "candidates_brisbane.csv"
    try:
        return pd.read_csv(RESULTS / "dashboard" / name, low_memory=False) \
            if (RESULTS / "dashboard" / name).exists() else None
    except (OSError, pd.errors.ParserError, pd.errors.EmptyDataError):
        return None


@functools.lru_cache(maxsize=None)
def selection_record() -> dict | None:
    """The LASSO selection as written by src/select_features.py."""
    for i in range(5):
        p = FEATURES / f"selected_val_fold{i}.json"
        if p.exists():
            try:
                return json.loads(p.read_text())
            except json.JSONDecodeError:
                return None
    return None


@functools.lru_cache(maxsize=None)
def dev_counts() -> dict:
    """Development-set totals, summed over the validation folds.

    The folds partition the development set, so each scan appears in exactly
    one validation fold and summing the folds is a sum over scans rather than
    over fold-passes.
    """
    out = {"scans": 0, "aneurysms": 0, "candidates": 0, "folds": 0,
           "patients": 0}
    ids: list[str] = []
    for i in range(5):
        d = _csv(RESULTS / "predictions" / f"scans_val_fold{i}.csv")
        if d is None:
            continue
        out["scans"] += len(d)
        out["aneurysms"] += int(d.n_gt_lesions.sum())
        out["candidates"] += int(d.n_candidates.sum())
        out["folds"] += 1
        ids += list(d.subject_id.astype(str))
    out["patients"] = n_patients(ids)
    return out


# ----------------------------------------------------------------- helpers

def n_patients(ids) -> int:
    """Distinct people behind a set of scan identifiers.

    An identifier is `sub-007_ses-20101225`: person, then visit. Several
    people were imaged more than once, so counting rows counts visits. The
    train and test division is made on the person, which is the only split
    that does not leak.
    """
    return len({str(s).split("_ses-")[0] for s in ids})


def dataset_summary(dataset: str) -> dict | None:
    """Patient, scan, lesion, candidate and slice counts for one dataset."""
    meta = DATASETS.get(dataset)
    d = scan_table(dataset)
    if meta is None or d is None:
        return None
    out = {
        "key": dataset,
        "label": meta["label"],
        "accession": meta["accession"],
        "modality": MODALITY,
        "patients": n_patients(d.subject_id),
        "scans": int(len(d)),
        "aneurysms": int(d.n_gt_lesions.sum()),
        "scans_with_aneurysm": int((d.n_gt_lesions > 0).sum()),
        "control_scans": int((d.n_gt_lesions == 0).sum()),
        "candidates": int(d.n_candidates.sum()),
        "true_positives": int(d.n_tp.sum()),
        "false_positives": int(d.n_fp.sum()),
        "missed_lesions": int(d.n_missed_lesions.sum()),
    }
    sl = slices()
    if sl is not None:
        name = "Lausanne" if dataset == "internal" else "Royal Brisbane"
        row = sl[sl.Cohort == name]
        if not row.empty:
            r = row.iloc[0]
            out |= {"axial_slices": int(r.Axial_slices),
                    "mean_slices": float(r.Mean_slices_per_volume),
                    "min_slices": int(r.Min_slices),
                    "max_slices": int(r.Max_slices)}
    return out


def ops_for(dataset: str) -> pd.DataFrame | None:
    """Operating points for one dataset, baseline rejection rate blanked."""
    d = operating_points()
    meta = DATASETS.get(dataset)
    if d is None or meta is None:
        return None
    key = "Dataset" if "Dataset" in d.columns else "Cohort"
    out = d[d[key] == meta["table"]].copy()
    if out.empty:
        return None
    if "FP_rejected_pct" in out.columns:
        out.loc[out.System == "Baseline", "FP_rejected_pct"] = None
    return out


def available_scans(dataset: str) -> list[dict]:
    """Scans that have both a results row and a readable volume on disk.

    A scan listed for the viewer but with no image behind it produces a broken
    panel and no explanation, so presence of the volume is checked here rather
    than discovered at render time.
    """
    d = scan_table(dataset)
    if d is None:
        return []
    out = []
    for _, r in d.iterrows():
        sid = str(r.subject_id)
        vol = PREPROCESSED / f"{sid}_tof.nii.gz"
        out.append({
            "subject_id": sid,
            "patient": sid.split("_ses-")[0],
            "aneurysms": int(r.n_gt_lesions),
            "candidates": int(r.n_candidates),
            "true_positives": int(r.n_tp),
            "false_positives": int(r.n_fp),
            "missed": int(r.n_missed_lesions),
            "has_volume": vol.exists(),
            "has_mask": (PREPROCESSED / f"{sid}_mask.nii.gz").exists(),
        })
    return out


def model_inventory() -> list[dict]:
    """Which trained artefacts exist, for honest status reporting.

    The interface disables a configuration whose model file is absent instead
    of letting it look available and fail when selected.
    """
    items = [("3D U-Net ensemble", MODELS / "unet", "fold*_best.pt"),
             ("Random Forest", MODELS / "classifiers", "rf.joblib"),
             ("Support vector machine", MODELS / "classifiers", "svm.joblib")]
    out = []
    for name, folder, pattern in items:
        hits = sorted(folder.glob(pattern)) if folder.exists() else []
        out.append({"name": name,
                    "pattern": f"{folder.name}/{pattern}",
                    "count": len(hits),
                    "present": bool(hits)})
    return out


def feature_values(dataset: str, candidate_id: str) -> dict | None:
    """One candidate's measured values for each selected feature.

    Returned beside the median for real aneurysms and for false candidates on
    the same dataset, because a feature value on its own carries no direction:
    knowing a sphericity of 0.62 is useless without knowing which way the two
    classes sit.
    """
    F = features()
    R = radiomics(dataset)
    C = candidates()
    meta = DATASETS.get(dataset)
    if F is None or R is None or C is None or meta is None:
        return None
    row = R[R.candidate_id == candidate_id]
    if row.empty:
        return None
    cc = C[C.Cohort == meta["table"]]
    tp_ids = set(cc[cc.label == "TP"].candidate_id)
    fp_ids = set(cc[cc.label == "FP"].candidate_id)
    tp = R[R.candidate_id.isin(tp_ids)]
    fp = R[R.candidate_id.isin(fp_ids)]
    vals = row.iloc[0]
    out = []
    for name in F.Feature:
        if name not in R.columns:
            continue
        out.append({
            "feature": name,
            "value": float(vals[name]),
            "median_tp": float(tp[name].median()) if len(tp) else None,
            "median_fp": float(fp[name].median()) if len(fp) else None,
        })
    return {"candidate_id": candidate_id, "features": out}


def frame_to_records(d: pd.DataFrame | None) -> list[dict]:
    """JSON-safe records, with NaN as null rather than the float nan.

    json.dumps writes bare NaN, which is not valid JSON and which JSON.parse
    rejects, so a single missing cell would otherwise break a whole response.
    """
    if d is None:
        return []
    return json.loads(d.to_json(orient="records"))
