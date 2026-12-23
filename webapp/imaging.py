"""Render slices of a preprocessed volume as PNG for the browser.

The viewer needs grey pixels, and the volumes are 3D NIfTI files the browser
cannot open. This module is the bridge: it reads a volume, takes one plane,
windows it, and returns PNG bytes.

Two decisions worth stating.

  The window defaults to a percentile range, not to the full data range. A
  TOF-MRA volume is mostly near-zero background with a thin bright vessel
  tree, so scaling linearly between the global minimum and maximum renders
  almost everything black. Clipping to the 1st and 99.5th percentiles of the
  non-zero voxels puts the vessels in the visible part of the range, which is
  what a radiologist's window/level control does by hand.

  Volumes are cached by path with a small ceiling. One volume is a few tens of
  megabytes, slice requests arrive in bursts as a user scrubs, and re-reading
  from disk for each one makes scrubbing unusable. The ceiling is deliberately
  low so a long session browsing many scans cannot exhaust memory.
"""
from __future__ import annotations

import functools
import gzip
import io
import threading
from pathlib import Path

import numpy as np
import pandas as pd

from . import store

PLANES = ("axial", "coronal", "sagittal")


class VolumeError(RuntimeError):
    """Raised when a volume cannot be read, with a message for the user."""


@functools.lru_cache(maxsize=4)
def _load(path_str: str) -> np.ndarray:
    """Voxel array for a volume, oriented so axis 2 is axial.

    nibabel is imported here rather than at module scope so that the rest of
    the application, and the results pages in particular, still run in an
    environment without an imaging stack installed. A missing dependency then
    disables the viewer alone instead of preventing the server from starting.
    """
    try:
        import nibabel as nib
    except ImportError as exc:                              # pragma: no cover
        raise VolumeError(
            "Reading scan volumes needs nibabel. Install it with "
            "`pip install nibabel`, then reload. The results pages do not "
            "need it and are unaffected.") from exc

    path = Path(path_str)
    if not path.exists():
        raise VolumeError(f"Volume not found: {path.name}")
    try:
        img = nib.load(str(path))
        arr = np.asanyarray(img.dataobj, dtype=np.float32)
    except Exception as exc:                                # noqa: BLE001
        raise VolumeError(f"{path.name} could not be read: "
                          f"{type(exc).__name__}") from exc
    if arr.ndim != 3:
        raise VolumeError(f"{path.name} has {arr.ndim} dimensions, expected 3")
    return arr


def volume_path(subject_id: str) -> Path:
    return store.PREPROCESSED / f"{subject_id}_tof.nii.gz"


def mask_path(subject_id: str) -> Path:
    return store.PREPROCESSED / f"{subject_id}_mask.nii.gz"


def volume_info(subject_id: str) -> dict:
    """Shape and voxel spacing, read from the header."""
    path = volume_path(subject_id)
    arr = _load(str(path))
    spacing = (1.0, 1.0, 1.0)
    try:
        import nibabel as nib
        spacing = tuple(float(z) for z in
                        nib.load(str(path)).header.get_zooms()[:3])
    except Exception:                                       # noqa: BLE001
        # Shape is the part the viewer needs to bound its slider. Spacing is
        # informational, so a header that will not give it up is not fatal.
        pass
    return {
        "subject_id": subject_id,
        "shape": [int(v) for v in arr.shape],
        "spacing": [round(s, 4) for s in spacing],
        "slices": {"sagittal": int(arr.shape[0]),
                   "coronal": int(arr.shape[1]),
                   "axial": int(arr.shape[2])},
        "has_mask": mask_path(subject_id).exists(),
    }


def review_volume(subject_id: str) -> tuple[dict, np.ndarray | None]:
    """Read review metadata without changing the evaluated voxel grid."""
    path = volume_path(subject_id)
    shape = _load(str(path)).shape
    import nibabel as nib

    image = nib.load(str(path))
    sform, s_code = image.get_sform(coded=True)
    qform, q_code = image.get_qform(coded=True)
    affine = sform if s_code else qform
    info = {
        "subject_id": subject_id,
        "shape": list(shape),
        "spacing_mm": None,
        "axes": None,
        "obliquity_deg": None,
    }
    if affine is None or not np.all(np.isfinite(affine)):
        return info, None
    if s_code and q_code and not np.allclose(sform, qform, atol=0.001, rtol=0):
        return info, None
    if np.linalg.matrix_rank(affine[:3, :3]) != 3:
        return info, None

    if image.header.get_xyzt_units()[0] == "mm":
        info["spacing_mm"] = nib.affines.voxel_sizes(affine).tolist()
    axes = nib.aff2axcodes(affine)
    if axes[0] in ("L", "R") and axes[1] in ("A", "P") and axes[2] in ("S", "I"):
        info["axes"] = list(axes)
        info["obliquity_deg"] = round(float(np.degrees(nib.affines.obliquity(affine)).max()), 1)
    return info, affine


def review_mask(subject_id: str, shape: list[int], affine: np.ndarray | None) -> np.ndarray:
    """Use a reference mask only when it shares the scan's verified grid."""
    if affine is None:
        raise VolumeError("The study affine could not be verified for reference overlays.")

    path = mask_path(subject_id)
    mask = _load(str(path))
    import nibabel as nib

    image = nib.load(str(path))
    forms = [matrix for matrix, code in (image.get_sform(coded=True), image.get_qform(coded=True))
             if code]
    if list(mask.shape) != shape or not forms or not all(
            np.allclose(form, affine, atol=0.001, rtol=0) for form in forms):
        raise VolumeError("The reference mask does not share the study voxel grid.")
    return mask


def _slab(arr: np.ndarray, axis: int, index: int, half: int) -> np.ndarray:
    """Brightest value through `half` slices either side of `index`.

    A maximum intensity projection over a thin slab is how MRA is normally
    read: an artery that leaves one slice and enters the next stays in view,
    where a single 1 mm slice shows it as a dot. No voxel is altered.
    """
    lo, hi = max(0, index - half), min(arr.shape[axis], index + half + 1)
    return np.take(arr, range(lo, hi), axis=axis).max(axis=axis, keepdims=True)


def _take(arr: np.ndarray, plane: str, index: int) -> np.ndarray:
    """One plane out of the volume, oriented for display.

    Each slice is transposed and flipped so that it appears the way a reader
    expects rather than the way the array is laid out: superior at the top for
    the two reformats, and anterior at the top for axial.
    """
    if plane == "sagittal":
        s = arr[index, :, :]
    elif plane == "coronal":
        s = arr[:, index, :]
    else:
        s = arr[:, :, index]
    return np.flipud(s.T)


def _window(s: np.ndarray, lo_pct: float, hi_pct: float) -> np.ndarray:
    """Scale to 0-255 using percentiles of the non-zero voxels.

    Percentiles are taken over the whole slice's non-zero values. Using the
    whole volume would be more stable between slices but much slower, and
    using the slice minimum and maximum would let one bright voxel flatten
    everything else.
    """
    finite = s[np.isfinite(s)]
    nz = finite[finite > 0]
    if nz.size < 16:
        # A slice that is essentially empty: render it black rather than
        # amplifying noise into something that looks like anatomy.
        return np.zeros(s.shape, dtype=np.uint8)
    lo, hi = np.percentile(nz, [lo_pct, hi_pct])
    if not np.isfinite(lo) or not np.isfinite(hi) or hi <= lo:
        lo, hi = float(nz.min()), float(nz.max())
        if hi <= lo:
            return np.zeros(s.shape, dtype=np.uint8)
    out = (np.clip(s, lo, hi) - lo) / (hi - lo)
    return (out * 255.0).astype(np.uint8)


def slice_png(subject_id: str, plane: str = "axial", index: int | None = None,
              lo_pct: float = 1.0, hi_pct: float = 99.5,
              zoom: int = 1, slab: int = 0,
              gamma: float = 1.0) -> tuple[bytes, dict]:
    """PNG bytes for one slice, plus the metadata the viewer needs.

    Returns (png, meta). The metadata carries the clamped index and the slice
    count so the frontend can correct its own slider rather than guessing the
    bounds and requesting out-of-range indices.
    """
    if plane not in PLANES:
        raise VolumeError(f"Unknown plane '{plane}'. "
                          f"Expected one of {', '.join(PLANES)}.")
    arr = _load(str(volume_path(subject_id)))
    axis = {"sagittal": 0, "coronal": 1, "axial": 2}[plane]
    n = int(arr.shape[axis])
    idx = n // 2 if index is None else int(index)
    idx = max(0, min(n - 1, idx))

    if slab > 0:
        img8 = _window(_take(_slab(arr, axis, idx, slab), plane, 0), lo_pct, hi_pct)
    else:
        img8 = _window(_take(arr, plane, idx), lo_pct, hi_pct)
    if gamma != 1.0:
        # A darker mid-tone: brain tissue drops back and arteries stand out.
        # The order of brightness is unchanged.
        img8 = ((img8 / 255.0) ** gamma * 255.0).astype(np.uint8)

    try:
        from PIL import Image
    except ImportError as exc:                              # pragma: no cover
        raise VolumeError(
            "Rendering slices needs Pillow. Install it with "
            "`pip install pillow`, then reload.") from exc

    im = Image.fromarray(img8, mode="L")
    if zoom and zoom > 1:
        # Nearest neighbour on purpose. Smooth interpolation invents edges
        # that are not in the data, and the whole task is judging a boundary.
        z = max(1, min(6, int(zoom)))
        im = im.resize((im.width * z, im.height * z), Image.NEAREST)

    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue(), {
        "subject_id": subject_id, "plane": plane, "index": idx,
        "n_slices": n, "width": im.width, "height": im.height,
        "display_shape": list(img8.shape),
    }


def candidate_overlays(subject_id: str, plane: str, index: int,
                       tolerance: float = 4.0) -> list[dict]:
    """Candidates close enough to this slice to be worth drawing.

    A candidate is a point in voxel space, and a slice is one plane, so a
    marker is only meaningful within a few voxels of the plane it is drawn on.
    Everything further away is omitted rather than projected, because a marker
    drawn on a slice that does not contain the lesion is worse than no marker:
    it invites the reader to look at the wrong anatomy.

    Coordinates are returned in display space, matching the transpose and flip
    that `_take` applies, so the frontend can place a marker without repeating
    the geometry.
    """
    C = store.candidates()
    if C is None:
        return []
    d = C[C.subject_id == subject_id]
    if d.empty:
        return []

    arr_shape = _load(str(volume_path(subject_id))).shape
    out = []
    for _, r in d.iterrows():
        z, y, x = float(r.z), float(r.y), float(r.x)
        if plane == "axial":
            depth, u, v = z, x, y
            extent = (arr_shape[0], arr_shape[1])
        elif plane == "coronal":
            depth, u, v = y, x, z
            extent = (arr_shape[0], arr_shape[2])
        else:
            depth, u, v = x, y, z
            extent = (arr_shape[1], arr_shape[2])
        if abs(depth - index) > tolerance:
            continue
        # _take transposes then flips vertically, so the horizontal display
        # coordinate is the first array axis and the vertical one is measured
        # from the bottom.
        out.append({
            "candidate_id": str(r.candidate_id),
            "x": round(u, 2),
            "y": round(extent[1] - v, 2),
            "distance": round(abs(depth - index), 2),
            "label": str(r.label),
            "rf_score": None if pd.isna(r.rf_score) else float(r.rf_score),
            "svm_score": None if pd.isna(r.svm_score) else float(r.svm_score),
            "kept": {
                s: bool(r.get(f"rf_keep_{s}", False))
                for s in ("conservative", "primary", "aggressive")
            },
        })
    return sorted(out, key=lambda c: c["distance"])


# ------------------------------------------------ arteries for the 3D view

_ARTERY_LOCK = threading.Lock()
ARTERIES = store.PREPROCESSED.parent.parent / "results" / "dashboard" / "arteries"


def artery_volume(subject_id: str) -> bytes:
    """The scan with its tube-shaped bright structures made brighter.

    One gzip-compressed byte per voxel, first axis varying fastest, which is
    the order a WebGL 3D texture expects. Each voxel is the scan's own local
    brightness multiplied by how tube-like its neighbourhood is (the two
    strongest curvatures of the image, both negative along an artery). Nothing
    is drawn in: a voxel that is dark in the scan stays dark here. For display
    only. No result in the dashboard is computed from it.
    """
    path = ARTERIES / f"{subject_id}.v1.bin.gz"
    if path.exists():
        return path.read_bytes()
    with _ARTERY_LOCK:                          # one at a time: small server
        return path.read_bytes() if path.exists() else _make_arteries(subject_id, path)


def _make_arteries(subject_id: str, path) -> bytes:
    from scipy import ndimage as nd

    a = _load(str(volume_path(subject_id)))
    top = float(np.percentile(a[a > 0], 99.9)) if (a > 0).any() else 1.0
    a = np.clip(a / top, 0, 1.5)
    head = nd.gaussian_filter((a > .05).astype(np.float32), 2) > .5
    head = nd.binary_erosion(nd.binary_fill_holes(head), iterations=3)
    bright = np.clip(nd.gaussian_filter(a, .6) - nd.gaussian_filter(a, 5), 0, None)

    tube = np.zeros(a.shape, np.float32)
    # Worked in blocks of planes, each with enough margin that the smoothing
    # sees the same neighbours: the result is identical and the memory small.
    for s in (.9, 1.7):
        pad = int(4 * s + .5) + 1
        for lo in range(0, a.shape[0], 16):
            hi = min(lo + 16, a.shape[0])
            start = max(0, lo - pad)
            block = a[start:hi + pad]

            def d(*order):
                g = nd.gaussian_filter(block, s, order=order)
                return g[lo - start:hi - start] * s * s
            xx, yy, zz = d(2, 0, 0), d(0, 2, 0), d(0, 0, 2)
            xy, xz, yz = d(1, 1, 0), d(1, 0, 1), d(0, 1, 1)
            m = np.stack([xx, xy, xz, xy, yy, yz, xz, yz, zz], -1)
            w = np.linalg.eigvalsh(m.reshape(*m.shape[:-1], 3, 3))
            t = np.where(w[..., 1] < 0, np.sqrt(np.abs(w[..., 0] * w[..., 1])), 0)
            np.maximum(tube[lo:hi], t, out=tube[lo:hi])

    def scale(v):
        v = v * head
        on = v[v > 0]
        return np.clip(v / (np.percentile(on, 99.6) if on.size else 1), 0, 1)
    v = np.sqrt(scale(tube) * scale(bright))
    out = gzip.compress((v * 255).astype(np.uint8).tobytes(order="F"), 6)
    ARTERIES.mkdir(parents=True, exist_ok=True)
    path.write_bytes(out)
    return out
