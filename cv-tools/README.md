# HeritageLens IPCV Lab (`cv-tools/`)

Offline Python/OpenCV analysis and thesis chart generation scripts supporting the IPCV evaluation chapter.

## Setup
```bash
pip install -r cv-tools/requirements.txt
```

## 1. Evaluate Candidate Multi-Face Markers Before Printing
Scores ORB keypoint count, 4×4 spatial distribution entropy, RMS contrast, sharpness, and cross-face false-match confusion, and saves keypoint overlay PNGs:
```bash
python3 cv-tools/analyze_markers.py face_north.png face_east.png face_south.png face_west.png
```

## 2. Generate 300-DPI Thesis Charts from `?eval=1` Logs
1. Open `/tour/krishna-mandir?eval=1` or `/ar?eval=1` on a test device.
2. Perform your orbit/walk benchmark and click **CSV** on the bottom-left eval pill.
3. Generate charts:
```bash
python3 cv-tools/generate_report_charts.py ~/Downloads/heritagelens-ar-eval-*.csv
```
