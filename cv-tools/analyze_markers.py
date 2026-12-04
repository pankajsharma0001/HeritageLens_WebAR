#!/usr/bin/env python3
"""
HeritageLens IPCV Lab — Multi-Face Marker Feature-Quality & Cross-Confusion Analyzer
====================================================================================
Evaluates candidate AR marker images (North/East/South/West faces of the 3D-printed
Krishna Mandir souvenir rig) BEFORE printing and compiling into MindAR `.mind` files.

Metrics computed per face:
  1. ORB Keypoint Count (target >= 400 well-defined corners)
  2. 4x4 Spatial Distribution Entropy (0..1; penalizes clustered features)
  3. RMS Contrast & Laplacian Sharpness Variance
  4. Cross-Face Feature Confusion Ratio (Lowe's ratio test between every pair of faces
     to verify MindAR won't confuse Face A with Face B at oblique angles)
  5. Composite Trackability Score (0..100) & Visual Keypoint Overlay PNGs for Thesis

Usage:
  python3 cv-tools/analyze_markers.py path/to/face_north.png path/to/face_east.png ...
"""

import argparse
import csv
import json
import math
import os
import sys
from pathlib import Path

try:
    import cv2
    import numpy as np
except ImportError:
    print("Missing dependencies. Install with: pip install -r cv-tools/requirements.txt")
    sys.exit(1)


def spatial_entropy(keypoints, width, height, grid=4):
    """Normalized Shannon entropy (0..1) of keypoint counts across a grid x grid partition."""
    if not keypoints:
        return 0.0
    counts = np.zeros((grid, grid), dtype=np.float64)
    for kp in keypoints:
        gx = min(grid - 1, max(0, int((kp.pt[0] / max(width, 1)) * grid)))
        gy = min(grid - 1, max(0, int((kp.pt[1] / max(height, 1)) * grid)))
        counts[gy, gx] += 1.0
    probs = counts.flatten() / len(keypoints)
    probs = probs[probs > 0]
    h = -np.sum(probs * np.log2(probs))
    max_h = math.log2(grid * grid)
    return float(h / max_h) if max_h > 0 else 0.0


def analyze_image(img_path: Path, orb, out_dir: Path):
    bgr = cv2.imread(str(img_path))
    if bgr is None:
        raise RuntimeError(f"Could not read image: {img_path}")
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape

    kps, desc = orb.detectAndCompute(gray, None)
    kp_count = len(kps)
    ent = spatial_entropy(kps, w, h, grid=4)
    rms_contrast = float(np.std(gray) / 128.0)  # ~0.4..0.9 is strong contrast
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    # Composite 0..100 score weighted for planar homography robustness
    kp_score = min(1.0, kp_count / 600.0) * 40.0
    ent_score = min(1.0, ent / 0.85) * 30.0
    contrast_score = min(1.0, rms_contrast / 0.55) * 15.0
    sharp_score = min(1.0, math.log10(max(sharpness, 1.0)) / 3.2) * 15.0
    total = round(kp_score + ent_score + contrast_score + sharp_score, 1)

    grade = "A" if total >= 85 else "B" if total >= 70 else "C" if total >= 55 else "D"

    # Save visual keypoint overlay image for report figures
    vis = cv2.drawKeypoints(
        bgr, kps, None, color=(0, 215, 255), flags=cv2.DRAW_MATCHES_FLAGS_DRAW_RICH_KEYPOINTS
    )
    overlay_path = out_dir / f"{img_path.stem}_keypoints.png"
    cv2.imwrite(str(overlay_path), vis)

    return {
        "file": img_path.name,
        "width": w,
        "height": h,
        "orb_keypoints": kp_count,
        "spatial_entropy": round(ent, 3),
        "rms_contrast": round(rms_contrast, 3),
        "laplacian_sharpness": round(sharpness, 1),
        "trackability_score": total,
        "grade": grade,
        "overlay_png": str(overlay_path),
    }, desc


def compute_cross_confusion(names, descriptors):
    """Pairwise Lowe's ratio match count between distinct faces (lower = safer multi-face rig)."""
    bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=False)
    matrix = {}
    for i, name_i in enumerate(names):
        matrix[name_i] = {}
        for j, name_j in enumerate(names):
            if i == j:
                matrix[name_i][name_j] = None
                continue
            d1, d2 = descriptors[i], descriptors[j]
            if d1 is None or d2 is None or len(d1) < 2 or len(d2) < 2:
                matrix[name_i][name_j] = 0
                continue
            knn = bf.knnMatch(d1, d2, k=2)
            good = sum(1 for pair in knn if len(pair) == 2 and pair[0].distance < 0.72 * pair[1].distance)
            matrix[name_i][name_j] = good
    return matrix


def main():
    parser = argparse.ArgumentParser(description="Analyze HeritageLens multi-face AR markers.")
    parser.add_argument("images", nargs="+", help="Paths to candidate marker image files")
    parser.add_argument("--out", default="cv-tools/output", help="Output directory for overlays & reports")
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    orb = cv2.ORB_create(nfeatures=1000)

    results = []
    descs = []
    for p_str in args.images:
        p = Path(p_str)
        res, desc = analyze_image(p, orb, out_dir)
        results.append(res)
        descs.append(desc)

    names = [r["file"] for r in results]
    confusion = compute_cross_confusion(names, descs)

    # Save JSON + CSV reports
    json_path = out_dir / "marker_analysis.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump({"markers": results, "cross_face_matches": confusion}, f, indent=2)

    csv_path = out_dir / "marker_analysis.csv"
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(results[0].keys()))
        writer.writeheader()
        writer.writerows(results)

    print("\n=== HeritageLens Marker Quality Report ===")
    for r in results:
        print(
            f"  {r['file']:<28} Grade {r['grade']} ({r['trackability_score']:5.1f}/100) | "
            f"KPs={r['orb_keypoints']:4d} | Entropy={r['spatial_entropy']:.3f} | "
            f"Contrast={r['rms_contrast']:.2f}"
        )
    if len(results) > 1:
        print("\nCross-face false matches (target < 15):")
        for ni, row in confusion.items():
            pairs = ", ".join(f"{nj}:{v}" for nj, v in row.items() if v is not None)
            print(f"  {ni}: {pairs}")
    print(f"\nSaved JSON: {json_path}\nSaved CSV:  {csv_path}")


if __name__ == "__main__":
    main()
