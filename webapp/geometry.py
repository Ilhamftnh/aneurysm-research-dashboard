"""Real 3D geometry for one scan: a vessel point cloud and candidate positions.

The 3D viewport in the Scan Studio shows the actual arterial tree of the
selected volume, not a stand-in brain. Nothing here is decorative: every point
is a voxel above an intensity threshold in that subject's own TOF-MRA volume,
and every candidate marker sits at the coordinates the pipeline recorded.

Coordinate convention
---------------------
`fact_candidates.csv` names its columns `z, y, x`, but those names do not
correspond to the volume's array axes in that order. The mapping is

    array[x, y, z]    i.e.  axis0 <- x,  axis1 <- y,  axis2 <- z

established empirically rather than assumed: all six permutations were tested
against five subjects and 166 candidates by reading the image intensity at the
resulting index. The mapping above is the only one that places every candidate
inside the volume (166/166) and it does so on bright voxels (mean intensity
0.911 on a 0-1 scale). The next best permutation reaches 158/166 at mean 0.542.
This is the same axis-flip test the project used to find the Brisbane mask
mirroring, applied here to the candidate table.

It agrees with `imaging._take` and `imaging.candidate_overlays`, so the 2D
overlays and the 3D markers describe the same point in the same volume. That
agreement is what makes a click traceable.

Caching
-------
A point cloud costs a volume read and a percentile, which is a fraction of a
second, but a browser scrubbing between scans would pay it repeatedly. Clouds
are therefore written once to `results/dashboard/geometry/` as compact JSON and
served from there. Delete that folder to force a rebuild.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from . import imaging, store

CACHE = store.RESULTS / "dashboard" / "geometry"

# Fraction of non-zero voxels kept as "vessel". TOF-MRA is bright-blood: the
# arterial tree is the top few percent of the intensity distribution. 99.0
# leaves a connected tree; 98 pulls in enough parenchyma to blur it, 99.5
# fragments the distal branches.
VESSEL_PERCENTILE = 99.0

# A much coarser cloud of everything with signal in it, used only as a faint
# shell so the arteries are seen inside a head rather than floating. It is the
# same subject's own volume, not a stand-in brain, so nothing on screen has to
# be labelled illustrative.
HEAD_PERCENTILE = 62.0
MAX_HEAD_POINTS = 5200

# The head shell is a surface too, built the same way but from a volume
# halved on each axis first. At full resolution it would be a hundred
# thousand triangles describing a shape the reader only needs the outline
# of; halved and smoothed harder it is a few thousand, and drawn almost
# transparent it does what it is there for - showing that the arteries sit
# inside a head - without becoming something to look at.
HEAD_STEP = 4
HEAD_SIGMA = 3.5
HEAD_LEVEL = 0.42

# How close a proposed region has to be to an annotated aneurysm for that
# annotation to count as "found". Twelve voxels is roughly a centimetre at
# 1 mm isotropic. Checked rather than assumed: at this radius the matching
# below reproduces n_gt_lesions and n_detected_lesions from fact_scans.csv on
# all 87 annotated scans in both cohorts. selftest.check_lesions re-runs that
# comparison, so a change to either side fails the build.
LESION_MATCH_VOXELS = 12.0

# Upper bound on points shipped to the browser.
#
# Raised from 11,000. At that density, drawn large enough to be seen, the
# cloud reads as speckle: you can tell something branched is there, but not
# that it is an arterial tree. Finer points packed more densely read as
# vessels instead, and that needs roughly twice as many of them. The payload
# is about 1 MB of JSON per scan, cached on disk after the first request.
MAX_POINTS = 26000

# Surface extraction.
#
# A cloud of thresholded voxels tells you something branched is in there; it
# does not read as an arterial tree, and a reader who cannot see the arteries
# cannot judge whether a flag sits on one. So the same thresholded mask is
# turned into an actual surface with marching cubes.
#
# The mask is blurred first. Marching cubes on a hard binary mask produces a
# staircase of voxel faces; one pass of a narrow Gaussian turns that into a
# smooth tube without moving the wall - the level is chosen so the surface
# comes out at the original threshold rather than inside or outside it. The
# geometry is still this subject's own voxels: nothing is fitted, idealised or
# borrowed from an atlas, and no vessel exists on screen that is not above
# threshold in the volume.
SURFACE_SIGMA = 1.0
SURFACE_LEVEL = 0.35


def _decimate(idx: np.ndarray, limit: int, seed: int = 42) -> np.ndarray:
    """Uniform random subset, deterministic.

    Random rather than strided: a stride through a raster-ordered index array
    samples whole slices preferentially and leaves visible banding in the
    cloud. The seed is fixed so the same scan renders identically every time,
    which matters when a figure from the interface ends up in the thesis.
    """
    if idx.shape[0] <= limit:
        return idx
    rng = np.random.default_rng(seed)
    pick = rng.choice(idx.shape[0], size=limit, replace=False)
    pick.sort()
    return idx[pick]


def lesions(subject_id: str) -> list[dict]:
    """Every annotated aneurysm on one scan, and whether it was proposed.

    The positions come from the subject's own expert annotation mask, split
    into connected components. This is the only way to show the reader an
    aneurysm the detector never proposed: there is no candidate record for
    one, because the detector did not put a box anywhere near it. The
    alternative - leaving it off the picture - is what lets a viewer count
    the markers and conclude the scan was handled perfectly.
    """
    try:
        m = imaging._load(str(imaging.mask_path(subject_id)))
    except Exception:
        return []
    try:
        from scipy import ndimage
    except ImportError:
        return []
    lab, n = ndimage.label(m > 0)
    if n == 0:
        return []

    C = store.candidates()
    d = (C[(C.subject_id == subject_id) & (C.label == "TP")]
         if C is not None else None)
    tp = (np.array([[r.x, r.y, r.z] for _, r in d.iterrows()])
          if d is not None and len(d) else np.zeros((0, 3)))

    cents = np.array([np.argwhere(lab == i).mean(0)
                      for i in range(1, n + 1)])

    # Each proposal claims its nearest annotation, not the other way round.
    # The direction matters: one proposal can be the closest thing to two
    # adjacent annotations, and claiming both would report two aneurysms
    # found where the pipeline counted one. Matching proposal -> annotation
    # is what reproduces the scan table exactly.
    hits: dict[int, str] = {}
    for k in range(tp.shape[0]):
        dist = np.linalg.norm(cents - tp[k], axis=1)
        j = int(dist.argmin())
        if dist[j] <= LESION_MATCH_VOXELS and j not in hits:
            hits[j] = str(d.iloc[k].candidate_id)

    out = []
    for i in range(1, n + 1):
        vox = np.argwhere(lab == i)
        c = cents[i - 1]
        hit = hits.get(i - 1)
        out.append({
            "lesion_id": f"{subject_id}_gt{i}",
            "pos": [round(float(v), 2) for v in c],
            "n_voxels": int(vox.shape[0]),
            "proposed_by": hit,          # None: the detector never proposed it
        })
    return out


def recorded_lesions(subject_id: str, dataset: str, mask: np.ndarray,
                     candidates: list[dict], annotated: int, detected: int) -> list[dict]:
    """Resolve annotation locations using the lesion IDs in the frozen evaluation."""
    from scipy import ndimage

    # The evaluation labels connected components in SimpleITK's ZYX array
    # order with face connectivity. Use that traversal for the recorded IDs.
    labels, n = ndimage.label(mask.transpose(2, 1, 0) > 0)
    if n != annotated:
        raise imaging.VolumeError("The reference mask count differs from the frozen evaluation.")
    if n == 0:
        return []

    records = store.dashboard_candidates(dataset)
    if records is None or not {"gt_label", "candidate_id", "subject_id", "label"} <= set(records):
        raise imaging.VolumeError("The frozen candidate-to-annotation records are unavailable.")
    hits = records[(records.subject_id == subject_id) & (records.label == "TP")]
    true_ids = {c["candidate_id"] for c in candidates if c["label"] == "TP"}
    if hits.gt_label.isna().any() or set(hits.candidate_id) != true_ids:
        raise imaging.VolumeError("Annotation matches differ across the frozen result tables.")

    matches: dict[int, list[str]] = {}
    for hit in hits.itertuples(index=False):
        label = int(hit.gt_label)
        if hit.gt_label != label or not 1 <= label <= n:
            raise imaging.VolumeError("A recorded annotation match is outside the reference mask.")
        matches.setdefault(label, []).append(str(hit.candidate_id))
    if len(matches) != detected:
        raise imaging.VolumeError("Matched annotation counts differ from the frozen evaluation.")

    counts = np.bincount(labels.ravel())
    centers = ndimage.center_of_mass(mask.transpose(2, 1, 0) > 0, labels, range(1, n + 1))
    return [{
        "lesion_id": f"{subject_id}_gt{label}",
        "pos": [round(float(v), 2) for v in reversed(center)],
        "n_voxels": int(counts[label]),
        "proposed_by": matches[label][0] if label in matches else None,
        "candidate_ids": matches.get(label, []),
    } for label, center in enumerate(centers, start=1)]


def build(subject_id: str) -> dict:
    """Vessel cloud, candidate positions and bounds for one subject."""
    arr = imaging._load(str(imaging.volume_path(subject_id)))
    shape = tuple(int(v) for v in arr.shape)

    nz = arr[arr > 0]
    if nz.size < 1024:
        raise imaging.VolumeError(
            f"{subject_id} carries almost no signal; no vessel surface can be "
            f"derived from it.")
    thr = float(np.percentile(nz, VESSEL_PERCENTILE))

    mask = arr >= thr
    coords = np.argwhere(mask)
    kept = _decimate(coords, MAX_POINTS)

    # Intensity travels with each point so the renderer can shade the tree by
    # signal rather than flat-colouring it. A flat cloud reads as noise; a
    # shaded one reads as vessels.
    vals = arr[kept[:, 0], kept[:, 1], kept[:, 2]]
    lo, hi = float(vals.min()), float(vals.max())
    norm = (vals - lo) / (hi - lo) if hi > lo else np.zeros_like(vals)

    surface = _surface(mask)

    # The head shell: everything with signal, heavily decimated. Drawn faint
    # and far behind the arteries, so it gives the tree a skull to sit in
    # without competing with it for attention.
    head_thr = float(np.percentile(nz, HEAD_PERCENTILE))
    head_mask = arr >= head_thr
    head_idx = _decimate(np.argwhere(head_mask), MAX_HEAD_POINTS, seed=7)
    head_surface = _surface(head_mask, sigma=HEAD_SIGMA, level=HEAD_LEVEL,
                            step=HEAD_STEP)

    return {
        "version": 3,
        "subject_id": subject_id,
        "shape": list(shape),
        "spacing": imaging.volume_info(subject_id)["spacing"],
        "vessel": {
            "threshold": round(thr, 4),
            "percentile": VESSEL_PERCENTILE,
            "n_voxels_total": int(mask.sum()),
            "n_points_sent": int(kept.shape[0]),
            # Flat arrays: three floats then one intensity per point. Sent flat
            # because this is read straight into a typed array on the client.
            "points": [int(v) for v in kept.reshape(-1)],
            "intensity": [round(float(v), 3) for v in norm],
        },
        "surface": surface,
        "head": {
            "threshold": round(head_thr, 4),
            "percentile": HEAD_PERCENTILE,
            "n_points_sent": int(head_idx.shape[0]),
            "points": [int(v) for v in head_idx.reshape(-1)],
            "surface": head_surface,
        },
        "lesions": lesions(subject_id),
        "convention": "array[x, y, z] from candidate columns (z, y, x)",
    }


def _surface(mask: np.ndarray, sigma: float = SURFACE_SIGMA,
             level: float = SURFACE_LEVEL, step: int = 1) -> dict | None:
    """A binary mask as a triangle mesh, or None if it cannot be built."""
    try:
        from scipy import ndimage
        from skimage import measure
    except ImportError:
        return None
    try:
        sm = ndimage.gaussian_filter(mask.astype(np.float32), sigma)
        if step > 1:
            sm = sm[::step, ::step, ::step]
        verts, faces, _, _ = measure.marching_cubes(sm, level=level)
        if step > 1:
            # Back into the volume's own index space, so this surface and the
            # markers are measured on the same axes.
            verts = verts * step
    except (ValueError, RuntimeError):
        # Too little signal to form a closed surface. The point cloud still
        # ships, so the viewer degrades rather than failing.
        return None
    return {
        "sigma": sigma,
        "level": level,
        "step": step,
        "n_vertices": int(verts.shape[0]),
        "n_faces": int(faces.shape[0]),
        # Flat arrays, read straight into typed arrays on the client.
        "vertices": [round(float(v), 2) for v in verts.reshape(-1)],
        "faces": [int(v) for v in faces.reshape(-1)],
    }


def cached(subject_id: str) -> dict:
    """Geometry for one subject, from cache when present."""
    CACHE.mkdir(parents=True, exist_ok=True)
    # Versioned: a cache written before the head shell and the annotation
    # positions existed is not a cache of this function's output.
    path = CACHE / f"{subject_id}.v3.json"
    if path.exists():
        try:
            return json.loads(path.read_text())
        except json.JSONDecodeError:
            path.unlink(missing_ok=True)
    out = build(subject_id)
    path.write_text(json.dumps(out, separators=(",", ":")))
    return out


def candidate_points(subject_id: str) -> list[dict]:
    """Candidate markers for one scan in volume index space.

    Returns the recorded coordinates mapped onto array axes, together with
    every recorded decision. No position is derived, smoothed or snapped.
    """
    C = store.candidates()
    if C is None:
        return []
    d = C[C.subject_id == subject_id]
    if d.empty:
        return []
    out = []
    for _, r in d.iterrows():
        out.append({
            "candidate_id": str(r.candidate_id),
            # The mapping documented at the top of this module.
            "pos": [float(r.x), float(r.y), float(r.z)],
            "voxel": {"z": float(r.z), "y": float(r.y), "x": float(r.x)},
            "label": str(r.label),
            "n_voxels": int(r.n_voxels),
            "location_prior": (None if r.location_prior is None
                               or r.location_prior != r.location_prior
                               else round(float(r.location_prior), 4)),
            "unet_mean_prob": (None if r.unet_mean_prob != r.unet_mean_prob
                               else round(float(r.unet_mean_prob), 4)),
            "unet_max_prob": (None if r.unet_max_prob != r.unet_max_prob
                              else round(float(r.unet_max_prob), 4)),
            "rf_score": (None if r.rf_score != r.rf_score
                         else round(float(r.rf_score), 5)),
            "svm_score": (None if r.svm_score != r.svm_score
                          else round(float(r.svm_score), 5)),
            "keep": {
                clf: {s: bool(r.get(f"{clf}_keep_{s}", 0))
                      for s in ("conservative", "primary", "aggressive")}
                for clf in ("rf", "svm")
            },
        })
    return out
