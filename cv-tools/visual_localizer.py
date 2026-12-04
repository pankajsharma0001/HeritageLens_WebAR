#!/usr/bin/env python3
"""
HeritageLens IPCV Lab — 181-Photo Visual Localization & Geometric Verification
==============================================================================
Builds an OpenCV ORB descriptor database across all real Patan Durbar Square
fieldwork photos of Krishna Mandir, then localizes any query image using:
  1. Brute-force Hamming kNN matching + Lowe's Ratio Test (0.76)
  2. Top-K shortlist geometric verification via RANSAC Homography inliers

Includes a `--eval N` leave-one-out benchmark across N evenly spaced viewpoints
to produce real Chapter 5 IPCV visual-localization accuracy & latency metrics.

Usage:
    # Run 30-query leave-one-out IPCV benchmark across the full 181-photo ring:
    python3 cv-tools/visual_localizer.py "/path/to/Krishna Mandir" --eval 30 --out cv-tools/dataset_report

    # Query a single photo against the full dataset:
    python3 cv-tools/visual_localizer.py "/path/to/Krishna Mandir" --query /path/to/photo.jpg
"""

import argparse
import json
import statistics
import time
from pathlib import Path

import cv2
import numpy as np


def load_gray_resized(path: Path, max_dim: int = 640):
    try:
        with open(path, "rb") as fp:
            hdr = fp.read(4)
        if not (hdr[:2] == b"\xff\xd8" or hdr[:4] == b"\x89PNG"):
            return None
    except Exception:
        return None
    img = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if img is None:
        return None
    h, w = img.shape[:2]
    scale = max_dim / float(max(w, h))
    if scale < 1.0:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def build_index(input_dir: Path, nfeatures: int = 500, max_dim: int = 640):
    orb = cv2.ORB_create(nfeatures=nfeatures)
    files = sorted(
        p for p in input_dir.iterdir()
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png")
    )
    entries = []
    t0 = time.perf_counter()
    for p in files:
        img = load_gray_resized(p, max_dim=max_dim)
        if img is None:
            continue
        kps, desc = orb.detectAndCompute(img, None)
        if desc is None or len(kps) < 40:
            continue
        pts = np.array([kp.pt for kp in kps], dtype=np.float32)
        entries.append({
            "index": len(entries),
            "file": p.name,
            "pts": pts,
            "desc": desc,
        })
    elapsed = time.perf_counter() - t0
    print(f"Indexed {len(entries)} valid Krishna Mandir views in {elapsed:.2f}s ({nfeatures} ORB/view)")
    return entries, orb


def localize(query_pts, query_desc, entries, matcher, exclude_idx=None, shortlist_k: int = 8):
    t0 = time.perf_counter()
    scores = []
    for e in entries:
        if e["index"] == exclude_idx:
            continue
        raw = matcher.knnMatch(query_desc, e["desc"], k=2)
        good = []
        for pair in raw:
            if len(pair) == 2 and pair[0].distance < 0.76 * pair[1].distance:
                good.append(pair[0])
        if len(good) >= 8:
            scores.append((len(good), e, good))

    scores.sort(key=lambda x: x[0], reverse=True)
    top = scores[:shortlist_k]

    verified = []
    for raw_count, e, good in top:
        src_pts = np.float32([query_pts[m.queryIdx] for m in good]).reshape(-1, 1, 2)
        dst_pts = np.float32([e["pts"][m.trainIdx] for m in good]).reshape(-1, 1, 2)
        inliers = 0
        if len(good) >= 8:
            _, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
            if mask is not None:
                inliers = int(mask.sum())
        verified.append({
            "index": e["index"],
            "file": e["file"],
            "ratio_matches": raw_count,
            "ransac_inliers": inliers,
            "inlier_ratio": round(inliers / max(1, raw_count), 3),
        })

    verified.sort(key=lambda r: (r["ransac_inliers"], r["ratio_matches"]), reverse=True)
    ms = (time.perf_counter() - t0) * 1000.0
    return verified[:5], ms


def main():
    ap = argparse.ArgumentParser(description="181-photo Krishna Mandir visual localizer.")
    ap.add_argument("input_dir", help="Folder of Krishna Mandir fieldwork photos")
    ap.add_argument("--eval", type=int, default=0, help="Run leave-one-out eval across N evenly spaced queries")
    ap.add_argument("--query", default="", help="Single query image path to localize")
    ap.add_argument("--out", default="cv-tools/dataset_report", help="Directory for evaluation JSON output")
    args = ap.parse_args()

    in_dir = Path(args.input_dir)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    entries, orb = build_index(in_dir)
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=False)

    if args.query:
        qimg = load_gray_resized(Path(args.query))
        if qimg is None:
            raise SystemExit(f"Could not read query image: {args.query}")
        kps, desc = orb.detectAndCompute(qimg, None)
        pts = np.array([kp.pt for kp in kps], dtype=np.float32)
        matches, ms = localize(pts, desc, entries, matcher)
        print(f"\nQuery {args.query} localized in {ms:.1f} ms:")
        for rank, m in enumerate(matches, 1):
            print(f"  #{rank} {m['file']:26s} | RANSAC inliers={m['ransac_inliers']:3d} | ratio={m['ratio_matches']:3d}")

    if args.eval > 0:
        n = min(args.eval, len(entries))
        q_indices = [int(i * (len(entries) - 1) / max(1, n - 1)) for i in range(n)]
        results = []
        top1_neighbor_hits = 0
        top3_neighbor_hits = 0
        verified_hits = 0
        inlier_counts = []
        latencies = []

        for qi in q_indices:
            qe = entries[qi]
            matches, ms = localize(qe["pts"], qe["desc"], entries, matcher, exclude_idx=qi)
            latencies.append(ms)
            best = matches[0] if matches else None
            # Neighbor hit: matched a geometrically overlapping ring view (within ±6 capture index OR >= 18 RANSAC inliers)
            t1_ok = bool(best and (abs(best["index"] - qi) <= 6 or best["ransac_inliers"] >= 18))
            t3_ok = any((abs(m["index"] - qi) <= 6 or m["ransac_inliers"] >= 18) for m in matches[:3])
            v_ok = bool(best and best["ransac_inliers"] >= 15)
            if t1_ok:
                top1_neighbor_hits += 1
            if t3_ok:
                top3_neighbor_hits += 1
            if v_ok:
                verified_hits += 1
            if best:
                inlier_counts.append(best["ransac_inliers"])
            results.append({
                "query_index": qi,
                "query_file": qe["file"],
                "latency_ms": round(ms, 1),
                "top1": best,
                "top1_localized": t1_ok,
                "top3_localized": t3_ok,
            })

        summary = {
            "database_views": len(entries),
            "queries_tested": n,
            "top1_localization_accuracy_pct": round(100.0 * top1_neighbor_hits / n, 1),
            "top3_localization_accuracy_pct": round(100.0 * top3_neighbor_hits / n, 1),
            "ransac_verified_pct": round(100.0 * verified_hits / n, 1),
            "mean_ransac_inliers": round(statistics.mean(inlier_counts), 1) if inlier_counts else 0,
            "median_ransac_inliers": round(statistics.median(inlier_counts), 1) if inlier_counts else 0,
            "mean_query_latency_ms": round(statistics.mean(latencies), 1),
        }

        out_json = out_dir / "visual_localization_eval.json"
        with open(out_json, "w", encoding="utf-8") as fp:
            json.dump({"summary": summary, "queries": results}, fp, indent=2)

        print("\n=== 181-Photo IPCV Visual Localization Benchmark ===")
        print(json.dumps(summary, indent=2))
        print(f"Saved: {out_json}")


if __name__ == "__main__":
    main()
