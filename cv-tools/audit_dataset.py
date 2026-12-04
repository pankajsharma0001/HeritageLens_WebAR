#!/usr/bin/env python3
"""
HeritageLens IPCV Lab — Full Patan Dataset Quality & Photogrammetry Auditor
===========================================================================
Scans a folder of real-world field photos (e.g. 181 OnePlus 15R images of
Krishna Mandir), validates each file, extracts EXIF optics & GPS coordinates,
computes Laplacian sharpness, exposure luminance, RMS contrast, and ORB feature
counts, and writes thesis-ready CSV/JSON summaries + a filtered SfM manifest
for COLMAP / 3D Gaussian Splatting.

Usage:
    python3 cv-tools/audit_dataset.py "/path/to/Krishna Mandir" --out cv-tools/dataset_report
"""

import argparse
import csv
import json
import math
import os
import statistics
from pathlib import Path

import cv2
import numpy as np
from PIL import ExifTags, Image


def _rational_to_float(val):
    try:
        return float(val)
    except Exception:
        try:
            return float(val[0]) / float(val[1])
        except Exception:
            return None


def _dms_to_deg(dms, ref):
    if not dms or len(dms) != 3:
        return None
    d = _rational_to_float(dms[0])
    m = _rational_to_float(dms[1])
    s = _rational_to_float(dms[2])
    if None in (d, m, s) or not all(math.isfinite(x) for x in (d, m, s)):
        return None
    deg = d + m / 60.0 + s / 3600.0
    if not math.isfinite(deg):
        return None
    if ref in ("S", "W", b"S", b"W"):
        deg = -deg
    return round(deg, 7)


def extract_exif(path: Path):
    info = {
        "camera": "",
        "focal_mm": None,
        "iso": None,
        "timestamp": "",
        "lat": None,
        "lon": None,
    }
    try:
        with Image.open(path) as im:
            exif = im.getexif()
            if not exif:
                return info
            tag_map = {ExifTags.TAGS.get(k, k): v for k, v in exif.items()}
            info["camera"] = str(tag_map.get("Model", "")).strip()
            info["timestamp"] = str(tag_map.get("DateTimeOriginal") or tag_map.get("DateTime") or "").strip()
            if "FocalLength" in tag_map:
                info["focal_mm"] = _rational_to_float(tag_map["FocalLength"])
            if "ISOSpeedRatings" in tag_map:
                info["iso"] = int(tag_map["ISOSpeedRatings"])
            # EXIF sub-IFD (34665) & GPS IFD (34853)
            try:
                sub = exif.get_ifd(34665)
                if sub:
                    sub_map = {ExifTags.TAGS.get(k, k): v for k, v in sub.items()}
                    if info["focal_mm"] is None and "FocalLength" in sub_map:
                        info["focal_mm"] = _rational_to_float(sub_map["FocalLength"])
                    if info["iso"] is None and "ISOSpeedRatings" in sub_map:
                        info["iso"] = int(sub_map["ISOSpeedRatings"])
                    if not info["timestamp"] and "DateTimeOriginal" in sub_map:
                        info["timestamp"] = str(sub_map["DateTimeOriginal"]).strip()
            except Exception:
                pass
            try:
                gps = exif.get_ifd(34853)
                if gps:
                    gmap = {ExifTags.GPSTAGS.get(k, k): v for k, v in gps.items()}
                    info["lat"] = _dms_to_deg(gmap.get("GPSLatitude"), gmap.get("GPSLatitudeRef"))
                    info["lon"] = _dms_to_deg(gmap.get("GPSLongitude"), gmap.get("GPSLongitudeRef"))
            except Exception:
                pass
    except Exception:
        pass
    return info


def analyze_photo(path: Path, orb):
    # Quick header validation to catch corrupt/non-JPEG files cleanly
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
    # Resize to 800 px max dimension for fast, consistent cross-image CV metrics
    scale = 800.0 / max(w, h)
    small = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA) if scale < 1.0 else img

    lap_var = float(cv2.Laplacian(small, cv2.CV_64F).var())
    mean_luma = float(np.mean(small))
    rms_contrast = float(np.std(small) / 128.0)
    kps = orb.detect(small, None)
    kp_count = len(kps)

    exif = extract_exif(path)
    # Classify lighting condition from mean luminance & contrast
    if mean_luma < 85:
        lighting = "backlit_or_shade"
    elif mean_luma > 155:
        lighting = "bright_sky"
    else:
        lighting = "balanced_daylight"

    # SfM suitability filter: sharp, well-featured, non-clipped
    sfm_ok = lap_var >= 120.0 and kp_count >= 450 and 55.0 <= mean_luma <= 205.0

    return {
        "file": path.name,
        "width": w,
        "height": h,
        "laplacian_sharpness": round(lap_var, 1),
        "mean_luma": round(mean_luma, 1),
        "rms_contrast": round(rms_contrast, 3),
        "orb_keypoints": kp_count,
        "lighting": lighting,
        "sfm_recommended": sfm_ok,
        **exif,
    }


def main():
    ap = argparse.ArgumentParser(description="Audit Patan fieldwork photos for IPCV & SfM.")
    ap.add_argument("input_dir", help="Folder containing Krishna Mandir fieldwork photos")
    ap.add_argument("--out", default="cv-tools/dataset_report", help="Output report directory")
    args = ap.parse_args()

    in_dir = Path(args.input_dir)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    candidates = sorted(
        p for p in in_dir.iterdir()
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png")
    )
    orb = cv2.ORB_create(nfeatures=1000)

    rows = []
    corrupt = []
    for p in candidates:
        res = analyze_photo(p, orb)
        if res is None:
            corrupt.append(p.name)
        else:
            rows.append(res)

    if not rows:
        raise SystemExit("No valid images found.")

    sfm_good = [r for r in rows if r["sfm_recommended"]]
    sharp_vals = [r["laplacian_sharpness"] for r in rows]
    luma_vals = [r["mean_luma"] for r in rows]
    kp_vals = [r["orb_keypoints"] for r in rows]
    lighting_counts = {}
    for r in rows:
        lighting_counts[r["lighting"]] = lighting_counts.get(r["lighting"], 0) + 1
    gps_valid = [r for r in rows if r["lat"] is not None and r["lon"] is not None]

    summary = {
        "source_dir": str(in_dir),
        "total_files_scanned": len(candidates),
        "valid_images": len(rows),
        "corrupt_files": corrupt,
        "sfm_recommended_count": len(sfm_good),
        "gps_tagged_count": len(gps_valid),
        "camera_models": sorted({r["camera"] for r in rows if r["camera"]}),
        "sharpness_median": round(statistics.median(sharp_vals), 1),
        "sharpness_min_max": [round(min(sharp_vals), 1), round(max(sharp_vals), 1)],
        "luma_mean": round(statistics.mean(luma_vals), 1),
        "orb_keypoints_mean": round(statistics.mean(kp_vals), 1),
        "lighting_breakdown": lighting_counts,
        "gps_centroid": (
            [
                round(statistics.mean(r["lat"] for r in gps_valid), 6),
                round(statistics.mean(r["lon"] for r in gps_valid), 6),
            ]
            if gps_valid
            else None
        ),
    }

    csv_path = out_dir / "dataset_audit.csv"
    with open(csv_path, "w", newline="", encoding="utf-8") as fp:
        writer = csv.DictWriter(fp, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    json_path = out_dir / "dataset_audit.json"
    with open(json_path, "w", encoding="utf-8") as fp:
        json.dump({"summary": summary, "images": rows}, fp, indent=2)

    manifest_path = out_dir / "sfm_manifest.txt"
    with open(manifest_path, "w", encoding="utf-8") as fp:
        for r in sfm_good:
            fp.write(f"{r['file']}\n")

    print("\n=== Patan Fieldwork Dataset Audit ===")
    print(json.dumps(summary, indent=2))
    print(f"\nSaved: {csv_path}, {json_path}, {manifest_path}")


if __name__ == "__main__":
    main()
