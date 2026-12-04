#!/usr/bin/env python3
"""
HeritageLens Evaluation Suite — Publication-Grade Thesis Chart Generator
========================================================================
Reads CSV files exported from the built-in `?eval=1` telemetry logger (both
Virtual Tour and WebAR runs) and outputs 300-DPI Matplotlib figures ready for
Chapter 5 (Results & Analysis) of the BE Major Project Final Report.

Usage:
  python3 cv-tools/generate_report_charts.py eval_run.csv [--out cv-tools/charts]
"""

import argparse
import csv
import sys
from pathlib import Path

try:
    import matplotlib.pyplot as plt
    import numpy as np
except ImportError:
    print("Missing dependencies. Install with: pip install -r cv-tools/requirements.txt")
    sys.exit(1)


def load_csv(path: Path):
    rows = []
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append(r)
    return rows


def to_floats(rows, key, default=0.0):
    out = []
    for r in rows:
        try:
            out.append(float(r.get(key, default)))
        except (TypeError, ValueError):
            out.append(default)
    return np.array(out, dtype=np.float64)


def plot_performance(rows, out_dir: Path, stem: str):
    t = to_floats(rows, "t_sec")
    fps = to_floats(rows, "fps")
    p95 = to_floats(rows, "p95_ms")
    calls = to_floats(rows, "drawCalls")

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(8.5, 5.4), sharex=True, dpi=300)
    ax1.plot(t, fps, color="#c8722e", linewidth=1.6, label=f"FPS (mean={fps.mean():.1f})")
    ax1.axhline(30, color="#666", linestyle="--", linewidth=0.9, label="30 FPS floor")
    ax1.set_ylabel("Frames / sec")
    ax1.set_title("HeritageLens Runtime Performance Telemetry")
    ax1.legend(loc="lower right", fontsize=8)
    ax1.grid(alpha=0.25)

    ax2.plot(t, p95, color="#2f5d74", linewidth=1.4, label=f"p95 Frame Time (mean={p95.mean():.1f} ms)")
    if np.any(calls > 0):
        ax2b = ax2.twinx()
        ax2b.plot(t, calls, color="#7a5230", alpha=0.65, linestyle=":", label=f"Draw Calls ({int(calls.mean())})")
        ax2b.set_ylabel("Draw Calls", color="#7a5230")
    ax2.set_xlabel("Elapsed Time (s)")
    ax2.set_ylabel("p95 Frame Time (ms)")
    ax2.legend(loc="upper right", fontsize=8)
    ax2.grid(alpha=0.25)

    fig.tight_layout()
    out = out_dir / f"{stem}_performance.png"
    fig.savefig(out, dpi=300)
    plt.close(fig)
    print(f"Saved: {out}")


def plot_ar_tracking(rows, out_dir: Path, stem: str):
    t = to_floats(rows, "t_sec")
    fused = to_floats(rows, "fusedCount")
    jump_deg = to_floats(rows, "handoff_jump_deg")
    imu = np.array([1.0 if str(r.get("imuBridging", "")).lower() == "true" else 0.0 for r in rows])

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(8.5, 5.2), sharex=True, dpi=300)
    ax1.step(t, fused, where="post", color="#2f5d74", linewidth=1.5, label="Simultaneous Visible Faces")
    ax1.fill_between(t, 0, imu * 2.5, color="#c8722e", alpha=0.28, label="IMU Occlusion Bridge Active")
    ax1.set_ylabel("Active Faces")
    ax1.set_title("Multi-Face SE(3) Pose Fusion & IMU Continuity")
    ax1.legend(loc="upper right", fontsize=8)
    ax1.grid(alpha=0.25)

    ax2.plot(t, jump_deg, color="#9d4529", linewidth=1.5, label=f"Hand-off Angular Δ (max={jump_deg.max():.2f}°)")
    ax2.set_xlabel("Elapsed Time (s)")
    ax2.set_ylabel("Hand-off Jump (deg)")
    ax2.legend(loc="upper right", fontsize=8)
    ax2.grid(alpha=0.25)

    fig.tight_layout()
    out = out_dir / f"{stem}_ar_tracking.png"
    fig.savefig(out, dpi=300)
    plt.close(fig)
    print(f"Saved: {out}")


def main():
    parser = argparse.ArgumentParser(description="Generate 300-DPI thesis charts from ?eval=1 CSV logs.")
    parser.add_argument("csv_file", help="Path to exported CSV telemetry file")
    parser.add_argument("--out", default="cv-tools/charts", help="Output folder for PNG charts")
    args = parser.parse_args()

    csv_path = Path(args.csv_file)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = load_csv(csv_path)
    if not rows:
        print("CSV is empty.")
        sys.exit(1)

    plot_performance(rows, out_dir, csv_path.stem)
    if rows[0].get("mode") == "ar":
        plot_ar_tracking(rows, out_dir, csv_path.stem)


if __name__ == "__main__":
    main()
