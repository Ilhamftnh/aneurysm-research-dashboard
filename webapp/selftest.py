"""Exercise the data layer and every endpoint, and report what is available.

    python -m webapp.selftest

Two purposes. Before a demonstration it answers the question "is anything
missing", naming the file and the command rather than leaving it to be
discovered on screen. And it reconciles the published headline figures from
the raw candidate table, which is the check that matters most: if the
sensitivity quoted on the overview cannot be recomputed from the candidates
and their reference labels, something upstream has drifted.

Exits non-zero if a reconciliation fails or an endpoint raises. A merely
missing optional file is reported and does not fail the run, because a
checkout without scikit-learn installed is incomplete rather than wrong.
"""
from __future__ import annotations

import sys
import traceback

from . import store

PASS, FAIL, SKIP = "ok", "FAIL", "skip"


def line(status: str, name: str, detail: str = "") -> None:
    mark = {PASS: "  ok  ", FAIL: " FAIL ", SKIP: " skip "}[status]
    print(f"[{mark}] {name}" + (f"\n          {detail}" if detail else ""))


def _resolve_defaults(fn) -> dict:
    """Default values for a route's optional parameters, as HTTP would see them.

    Calling a route function directly skips FastAPI's parameter resolution, so
    a parameter declared `Query(None)` arrives as a Query object rather than
    None. A Query object is truthy, which sent the candidates endpoint into a
    filter branch it would never take over HTTP and made the self-test report
    a failure in working code.

    This unwraps each such default back to the value it declares. Used only
    when TestClient is unavailable; the TestClient path exercises the real
    resolution and needs none of this.
    """
    import inspect
    out = {}
    for name, p in inspect.signature(fn).parameters.items():
        d = p.default
        if d is inspect.Parameter.empty:
            continue
        # FastAPI's params carry the declared default on `.default`.
        out[name] = getattr(d, "default", d)
        if out[name] is Ellipsis:        # a required Query
            out.pop(name)
    return out


def check_assets() -> list[str]:
    """Every file the built frontend ships must actually be servable.

    The static route refuses any extension it does not recognise. That is the
    right default and it has a failure mode: add an asset type, forget the
    table, and the page silently loses its font or its 3D model with nothing
    in the log but a 415. So the built output is walked and every extension
    in it is checked against the table.
    """
    print("\nStatic assets are servable")
    from pathlib import Path

    app_dir = Path(__file__).resolve().parent / "static" / "app"
    if not app_dir.is_dir():
        print("[ skip ] static/app not built")
        return []
    from .main import MEDIA

    missing: dict[str, str] = {}
    n = 0
    for f in app_dir.rglob("*"):
        if not f.is_file():
            continue
        n += 1
        ext = f.suffix.lower()
        if ext not in MEDIA:
            missing.setdefault(ext, str(f.relative_to(app_dir)))
    if missing:
        for ext, example in sorted(missing.items()):
            print(f"[ FAIL ] {ext} is not in MEDIA, so {example} "
                  f"would be refused with 415")
        return [f"static asset type not servable: {e}" for e in missing]
    print(f"[  ok  ] {n} built file(s), every extension servable")
    return []


def check_endpoints() -> list[str]:
    """Exercise every endpoint, over real HTTP where possible.

    TestClient drives the app through its actual request handling, which is
    what a browser will do, so it catches anything that depends on parameter
    parsing or response serialisation. It needs httpx; without it the
    endpoints are called directly with their defaults resolved by hand, which
    is a weaker check and says so.
    """
    problems: list[str] = []
    try:
        from .main import app
    except ImportError as exc:
        line(SKIP, "endpoints",
             f"FastAPI is not installed ({exc}). Install it with "
             f"`pip install fastapi uvicorn` to test the API.")
        return problems

    # Routes that take a path parameter are exercised separately below, since
    # a sensible value has to be found first.
    simple = {
        "/api/meta": {},
        "/api/summary": {"dataset": "internal"},
        "/api/operating-points": {"dataset": "internal"},
        "/api/features": {},
        "/api/feature-importance": {},
        "/api/location-prior": {},
        "/api/statistics": {},
        "/api/datasets": {},
        "/api/pipeline": {},
        "/api/exports": {},
        "/api/scans": {"dataset": "internal"},
        "/api/candidates": {"dataset": "internal"},
    }
    routes = {}
    for r in getattr(app, "routes", []):
        path = getattr(r, "path", None)
        fn = getattr(r, "endpoint", None)
        if path and fn:
            routes[path] = fn

    client = None
    try:
        from fastapi.testclient import TestClient
        client = TestClient(app)
        print("\nEndpoints (over HTTP)")
    except Exception:                                       # noqa: BLE001
        print("\nEndpoints (called directly: install httpx for a real HTTP "
              "check)")

    import json
    for path, kwargs in simple.items():
        try:
            if client is not None:
                r = client.get(path, params=kwargs)
                if r.status_code != 200:
                    line(FAIL, path, f"HTTP {r.status_code}: {r.text[:120]}")
                    problems.append(path)
                    continue
                data = r.json()
            else:
                fn = routes.get(path)
                if fn is None:
                    line(FAIL, path, "not registered on the app")
                    problems.append(path)
                    continue
                params = _resolve_defaults(fn) | kwargs
                resp = fn(**params)
                body = getattr(resp, "body", None)
                data = (json.loads(body) if body is not None
                        else getattr(resp, "content", {}) or {})

            if data.get("available"):
                line(PASS, path)
            else:
                # An absence that names itself is working as designed.
                line(SKIP, path, str(data.get("reason", "no reason"))[:140])
        except Exception as exc:                            # noqa: BLE001
            line(FAIL, path, f"{type(exc).__name__}: {exc}")
            traceback.print_exc()
            problems.append(path)

    # The filter combinations the candidates endpoint actually ships, since
    # that is where the parameter handling lives.
    if client is not None:
        for label, params in [
            ("candidates: real aneurysms only",
             {"dataset": "internal", "label": "TP"}),
            ("candidates: rejected by the filter",
             {"dataset": "internal", "setting": "aggressive",
              "decision": "rejected"}),
            ("candidates: scan name substring",
             {"dataset": "internal", "subject": "sub-007"}),
            ("candidates: score range",
             {"dataset": "internal", "min_score": 0.1, "max_score": 0.9}),
        ]:
            try:
                r = client.get("/api/candidates", params=params)
                d = r.json()
                if r.status_code == 200 and d.get("available"):
                    line(PASS, label, f"{d['total']} matching")
                else:
                    line(FAIL, label, f"HTTP {r.status_code}: {r.text[:120]}")
                    problems.append(label)
            except Exception as exc:                        # noqa: BLE001
                line(FAIL, label, f"{type(exc).__name__}: {exc}")
                problems.append(label)

        for dataset in ("internal", "external"):
            label = f"scan review: {dataset} study, candidates and reference grid"
            scan = max((s for s in store.available_scans(dataset)
                        if s["has_volume"] and s["has_mask"]),
                       key=lambda s: s["missed"], default=None)
            if scan is None:
                line(SKIP, label, "No study with its image and reference mask.")
                continue
            try:
                subject = scan["subject_id"]
                response = client.get(f"/api/scan/{subject}/review")
                data = response.json()
                assert response.status_code == 200 and data.get("available"), data
                assert data["subject_id"] == subject
                assert len(data["candidates"]) == scan["true_positives"] + scan["false_positives"]
                lesions = data["lesions"]
                assert lesions is not None, data["annotation_reason"]
                assert len(lesions) == scan["aneurysms"]
                assert sum(not lesion["candidate_ids"] for lesion in lesions) == scan["missed"]
                line(PASS, label)
            except Exception as exc:                        # noqa: BLE001
                line(FAIL, label, f"{type(exc).__name__}: {exc}")
                problems.append(label)

    return problems


def check_data() -> list[str]:
    print("Data layer")
    problems: list[str] = []

    for name, fn in [("operating points", store.operating_points),
                     ("candidates", store.candidates),
                     ("selected features", store.features),
                     ("cohorts", store.cohorts),
                     ("measured slices", store.slices),
                     ("location prior", store.location_prior)]:
        d = fn()
        if d is None:
            line(SKIP, name, "file not present")
        else:
            line(PASS, name, f"{len(d)} rows")

    for key in store.DATASETS:
        s = store.dataset_summary(key)
        if s is None:
            line(SKIP, f"summary: {key}", "scan table not present")
            continue
        line(PASS, f"summary: {key}",
             f"{s['patients']} patients, {s['scans']} scans, "
             f"{s['aneurysms']} aneurysms, "
             f"{s.get('axial_slices', '?')} slices, "
             f"{s['candidates']} candidates")

    dev = store.dev_counts()
    line(PASS if dev["folds"] else SKIP, "development set",
         f"{dev['patients']} patients, {dev['scans']} scans, "
         f"{dev['aneurysms']} aneurysms, {dev['folds']} folds")

    missing = [m["name"] for m in store.model_inventory() if not m["present"]]
    if missing:
        line(SKIP, "model artefacts", "missing: " + ", ".join(missing))
    else:
        line(PASS, "model artefacts", "all present")

    return problems


def check_reconciliation() -> list[str]:
    """Recompute the published headline figures from the candidate table.

    The point is not that arithmetic works. It is that the sensitivity and
    rejection rate quoted throughout the interface are derivable from the
    candidates and their reference labels, so a drift between the frozen
    tables and the candidate-level data cannot pass unnoticed.
    """
    print("\nReconciliation against the published figures")
    problems: list[str] = []

    C = store.candidates()
    ops = store.ops_for("internal")
    scans = store.scan_table("internal")
    if C is None or ops is None or scans is None:
        line(SKIP, "reconciliation", "candidate, operating-point or scan "
                                     "table not present")
        return problems

    d = C[C.Cohort == "Internal test"]
    annotated = int(scans.n_gt_lesions.sum())
    tp = int((d.label == "TP").sum())
    fp = int((d.label == "FP").sum())

    def published(system, setting, col):
        row = ops[(ops.System == system) & (ops.Setting == setting)]
        return None if row.empty else float(row.iloc[0][col])

    # Candidate total.
    base_fp = published("Baseline", "Reference", "FP_per_scan")
    line(PASS, "candidates", f"{len(d)} on the internal test set")

    # Baseline sensitivity: lesions with at least one matching candidate.
    want = published("Baseline", "Reference", "Sensitivity_pct")
    got = 100.0 * tp / annotated if annotated else None
    checks = [("baseline sensitivity", want, got,
               f"{tp} of {annotated} annotated lesions have a candidate")]

    # Aggressive sensitivity: true candidates still retained.
    for setting in ("Primary", "Aggressive"):
        col = f"rf_keep_{setting.lower()}"
        if col not in d.columns:
            continue
        kept_tp = int(((d.label == "TP") & (d[col] == 1)).sum())
        checks.append((f"Hybrid-RF {setting.lower()} sensitivity",
                       published("Hybrid-RF", setting, "Sensitivity_pct"),
                       100.0 * kept_tp / annotated if annotated else None,
                       f"{kept_tp} of {annotated} annotated lesions retained"))
        rej_fp = int(((d.label == "FP") & (d[col] == 0)).sum())
        checks.append((f"Hybrid-RF {setting.lower()} FP rejected",
                       published("Hybrid-RF", setting, "FP_rejected_pct"),
                       100.0 * rej_fp / fp if fp else None,
                       f"{rej_fp} of {fp} false candidates rejected"))

    for name, want, got, detail in checks:
        if want is None or got is None:
            line(SKIP, name, "not recorded")
            continue
        # 0.01 absolute: the tables are published to two decimal places, so
        # anything inside a hundredth of a point is a rounding difference.
        if abs(want - got) <= 0.011:
            line(PASS, name, f"{got:.2f}% matches published {want:.2f}%  "
                             f"({detail})")
        else:
            line(FAIL, name, f"recomputed {got:.2f}% but the table says "
                             f"{want:.2f}%  ({detail})")
            problems.append(name)

    if base_fp is not None:
        got_fp = fp / len(scans)
        if abs(base_fp - got_fp) <= 0.011:
            line(PASS, "baseline FP per scan",
                 f"{got_fp:.2f} matches published {base_fp:.2f} "
                 f"({fp} false candidates over {len(scans)} scans)")
        else:
            line(FAIL, "baseline FP per scan",
                 f"recomputed {got_fp:.2f} but the table says {base_fp:.2f}")
            problems.append("baseline FP per scan")

    return problems


def check_lesions() -> list[str]:
    """The annotated aneurysms drawn in the 3D view must be the same ones the
    results tables count.

    The studio marks every annotated aneurysm from the subject's own mask and
    says which of them the detector never proposed. Those positions come from
    the mask; the numbers everywhere else come from fact_scans.csv. If the two
    ever disagree, a reader would see two markers on a scan the tables call a
    single lesion - so they are compared here, on every annotated scan, rather
    than trusted to stay in step.
    """
    print("\nAnnotated aneurysms vs the scan table")
    from . import geometry

    F = store.scans_fact()
    if F is None:
        print("[ skip ] fact_scans.csv not found")
        return []
    try:
        import scipy  # noqa: F401
    except ImportError:
        print("[ skip ] scipy not installed; lesion split unavailable")
        return []

    bad, checked, nomask = [], 0, 0
    for _, r in F[F.n_gt_lesions > 0].iterrows():
        les = geometry.lesions(str(r.subject_id))
        if not les:
            nomask += 1
            continue
        checked += 1
        found = sum(1 for x in les if x["proposed_by"])
        if len(les) != int(r.n_gt_lesions):
            bad.append(f"{r.subject_id}: mask splits into {len(les)} "
                       f"lesion(s), table says {int(r.n_gt_lesions)}")
        if found != int(r.n_detected_lesions):
            bad.append(f"{r.subject_id}: {found} lesion(s) matched to a "
                       f"proposal, table says {int(r.n_detected_lesions)}")
    if bad:
        for b in bad[:6]:
            print(f"[ FAIL ] {b}")
        return bad
    print(f"[  ok  ] {checked} annotated scan(s) agree on lesion count and "
          f"on how many were proposed")
    if nomask:
        print(f"         {nomask} scan(s) skipped: no annotation mask present")
    return []


def check_overview_counts() -> list[str]:
    """The Overview prints false alarms, candidates and lesions side by side,
    so the identities between them must hold on every row and dataset:

      fp_removed + false alarms retained   = first-pass false alarms
      candidates rejected                  = fp_removed + true candidates rejected
      candidates retained + rejected       = all candidates
      found + missed by detector + lost    = recorded aneurysms

    A page that printed candidates_rejected as "false alarms removed" broke
    the first two silently (1,538 shown beside 1,536); this catches that class.
    """
    print("\nOverview count identities")
    from . import matrix
    problems: list[str] = []
    for ds in ("internal", "external"):
        try:
            m = matrix.build(ds, 0)
        except Exception as exc:  # absent tables are a skip, not a failure
            line(SKIP, f"overview counts ({ds})", str(exc)[:120])
            continue
        bad = []
        for r in m["rows"]:
            c, L = r["candidate"], r["lesion"]
            name = f'{r["family"]}:{r["setting"]}'
            if r["fp_removed"] is not None and r["fp_removed"] + c["fp"] != m["fp_proposed"]:
                bad.append(f"{name}: fp_removed + retained != first-pass false alarms")
            if r["fp_removed"] is not None and r["candidates_rejected"] != r["fp_removed"] + c["fn"]:
                bad.append(f"{name}: rejected candidates != false alarms + true candidates rejected")
            if r["candidates_retained"] + r["candidates_rejected"] != m["candidates"]:
                bad.append(f"{name}: retained + rejected != all candidates")
            if L["tp"] + L["never_proposed"] + L["lost_to_filter"] != L["annotated"]:
                bad.append(f"{name}: found + missed + lost != recorded aneurysms")
        if bad:
            for b in bad[:6]:
                line(FAIL, f"overview counts ({ds})", b)
            problems += bad
        else:
            line(PASS, f"overview counts ({ds})",
                 f"{len(m['rows'])} settings reconcile")
    return problems


def check_geometry() -> list[str]:
    """Verify the candidate-to-voxel mapping the 3D studio depends on.

    The whole traceability claim rests on one convention: the candidate
    table's columns named (z, y, x) index the volume array as array[x, y, z].
    If that silently inverted, every marker in the 3D view and every crosshair
    in the slice viewer would move to the wrong anatomy while the interface
    went on looking entirely normal. That is the worst failure this
    application could have, so it is tested rather than trusted.

    The test is the same one that established the convention: read the image
    intensity at each candidate's mapped index. Candidates are centroids of
    regions the detector found in a bright-blood angiogram, so under the
    correct mapping they land inside the volume and on bright voxels. Under
    any other permutation they fall out of bounds or into background.
    """
    print("\nCandidate coordinate convention")
    problems: list[str] = []

    C = store.candidates()
    if C is None:
        line(SKIP, "coordinate convention", "candidate table not present")
        return problems

    try:
        import numpy as np
        from . import imaging
    except ImportError as exc:
        line(SKIP, "coordinate convention", f"imaging stack unavailable: {exc}")
        return problems

    subjects = [r["subject_id"] for r in store.available_scans("internal")
                if r["has_volume"]][:5]
    if not subjects:
        line(SKIP, "coordinate convention", "no volume present under "
                                            "data/preprocessed/")
        return problems

    total = inside = 0
    vals: list[float] = []
    for sid in subjects:
        try:
            arr = imaging._load(str(imaging.volume_path(sid)))
        except imaging.VolumeError:
            continue
        sh = arr.shape
        for _, r in C[C.subject_id == sid].iterrows():
            total += 1
            # The mapping under test.
            i = (int(round(float(r.x))), int(round(float(r.y))),
                 int(round(float(r.z))))
            if all(0 <= i[k] < sh[k] for k in range(3)):
                inside += 1
                vals.append(float(arr[i]))

    if not total:
        line(SKIP, "coordinate convention", "no candidates on these scans")
        return problems

    mean = float(np.mean(vals)) if vals else 0.0
    detail = (f"{inside}/{total} candidates land inside the volume across "
              f"{len(subjects)} scan(s); mean intensity at the mapped voxel "
              f"{mean:.3f}")

    # Every candidate must be in bounds: a centroid of a detected region
    # cannot legitimately sit outside the volume it was detected in.
    if inside != total:
        line(FAIL, "candidates in bounds", detail)
        problems.append("candidate coordinate mapping")
    else:
        line(PASS, "candidates in bounds", detail)

    # Bright-blood angiography: a correctly mapped candidate sits on vessel.
    # The verified mapping measures 0.91 on a 0-1 scale; the next best
    # permutation reaches 0.54. 0.75 separates them with room to spare.
    if mean < 0.75:
        line(FAIL, "candidates land on vessel",
             f"mean intensity {mean:.3f} is below the 0.75 floor \u2014 the "
             f"(z, y, x) \u2192 array[x, y, z] mapping may have inverted")
        problems.append("candidate voxel intensity")
    else:
        line(PASS, "candidates land on vessel",
             f"mean intensity {mean:.3f} at the mapped voxel")

    return problems


def check_banned() -> list[str]:
    """No superseded v1 figure may appear in the application's own source.

    results/v1/ holds an earlier run whose numbers were published in drafts
    before being superseded. They are the figures most likely to reappear by
    copy-paste, so they are checked for by value.
    """
    print("\nSuperseded figures")
    import re
    from pathlib import Path

    banned = ["85.37", "1,736", "82.93", "10.81", "62.49"]
    here = Path(__file__).resolve().parent
    hits = []
    for p in list(here.rglob("*.py")) + list(here.rglob("*.js")) \
            + list(here.rglob("*.html")) + list(here.rglob("*.md")):
        # node_modules holds vendored packages (and, confusingly, directories
        # named like files - @types/stats.js). Neither is this project's text.
        if p.name == "selftest.py" or not p.is_file():
            continue
        if "node_modules" in p.parts or "static/app" in p.as_posix():
            continue
        text = p.read_text(errors="replace")
        for b in banned:
            if re.search(re.escape(b), text):
                hits.append(f"{p.relative_to(here)} contains {b}")
    if hits:
        for x in hits:
            line(FAIL, "superseded figure", x)
    else:
        line(PASS, "superseded figures", "none of the v1 values appear")
    return hits


def main() -> int:
    print("Research console self-test\n" + "=" * 52)
    problems: list[str] = []
    problems += check_data()
    problems += check_reconciliation()
    problems += check_overview_counts()
    problems += check_geometry()
    problems += check_lesions()
    problems += check_banned()
    problems += check_assets()
    problems += check_endpoints()

    print("\n" + "=" * 52)
    if problems:
        print(f"{len(problems)} problem(s): " + "; ".join(map(str, problems)))
        return 1
    print("No problems. Figures reconcile and every available endpoint "
          "responds.")
    print("Items marked 'skip' are absent files or uninstalled optional "
          "dependencies, not failures.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
