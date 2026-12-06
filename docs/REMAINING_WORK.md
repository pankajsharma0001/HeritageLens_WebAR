# HeritageLens — Remaining Work & Step-by-Step Team Guide

**IOE Pulchowk Campus (IPCV Cluster) · Major Project**  
**Team:** Pankaj Sharma (`PUL079BCT053`) · Rajababu Sah Lahera (`PUL079BCT066`) · Rakesh Shrestha (`PUL079BCT067`) · Rohit Kumar (`PUL079BCT070`)

> **Big update — almost 90% of the whole project is DONE and pushed to GitHub!**  
> All coding, smooth 4-side tracking, compressed 7.4 MB Krishna Mandir model + live loading percentages, 181-photo Patan dataset, 3D point cloud (SfM) + smooth animation, real pigeon + temple/night/rain/thunder audio, live weather, bilingual Pari guide (with Follow/Stay mode), live GitHub Pages site, and the 44-page LaTeX Progress Report are finished.
>
> Only **3 required real-world tasks** (+ 1 optional Blender bonus) remain! Everything below is written in **simple English** with exact step-by-step instructions and divided fairly among all 4 members.

---

## 1. What Is Already Done (Nothing Left to Do Here!)

- **All Website, AR & Percentage Loading Code:** Working AR camera mode (`/ar`), 3D Virtual Tour (`/tour/krishna-mandir`), verbose percentage loading bars (`0%–100%`), photo gallery, and License page.
- **Compressed 7.4 MB Krishna Mandir 3D Model:** Reduced from 17.3 MB down to 7.4 MB (`krishna-mandir.glb`) and fixed our loader so phones download and render it fast and cleanly. *(Thanks Pankaj!)*
- **Smooth 4-Side Tracking:** Handles turning corners smoothly, removes shaky hands, and holds the view for 2.4 seconds if your hand blocks the camera.
- **181 Real Patan Photos & 4 Picture Stickers:** Audited all 181 photos, created 4 Grade-A printable temple stickers (`93.2–100/100`), and compiled `targets.mind`.
- **Real 3D Point Cloud (SfM) + Smooth Animation:** Built from 164 real photos of Krishna Mandir (`439 KB`), leveled straight, and added a buttery peel animation when clicking **SfM**.
- **All 4 Ambient Sounds + 15 Real Pigeon Sounds:** Temple bells (`temple-ambience.mp3`), night crickets (`night.mp3`), rain (`rain.mp3`), thunder (`thunder.mp3`), plus 15 flying pigeon sounds that change pitch as birds fly past. *(Thanks Rajababu!)*
- **Bilingual Guide (Pari) + Follow/Stay Toggle:** Speaks and answers in English and Nepali, flies to 5 clickable golden hotspots with real Patan photos, and lets users toggle whether Pari follows in real time or stays put.
- **Live Free HTTPS Website (GitHub Pages):** Already live at `https://r-stha.github.io/HeritageLens_WebAR/` — works directly on Android Chrome and iOS Safari with automatic updates on every `git push`!
- **Mid-Term Progress Report:** 44-page LaTeX report + compiled PDF + Overleaf ZIP ready in `report/`.

---

## 2. Who Does What? (Fair 4-Member Division)

| Member | Main Responsibility | Estimated Time |
| :--- | :--- | :--- |
| **Rakesh** (`067`) | *(GitHub Pages already LIVE!)*<br/>1. Print & stick the 4 matte stickers on the 3D model<br/>2. Measure the sticker box with a ruler/caliper & update 4 numbers in `appConfig.js`<br/>3. Help Rohit test on 3 phones | ~2 hours total |
| **Pankaj** (`053`) | *(Model shrink to 7.4 MB already DONE!)*<br/>1. 3D-print 2 miniature Krishna Mandir bases (1 main + 1 backup)<br/>2. *(Optional bonus)* Export 3–4 simple nearby Patan temples in Blender | ~1 day (printing) |
| **Rajababu** (`066`) | *(Ambient audio already DONE!)*<br/>1. Fill in Supervisor's name in `report/main.tex` & submit Progress Report<br/>2. Run the 30-person "try our app" survey (Google Form) at Pulchowk<br/>3. Record a clean 90-second backup demo video | ~3–4 hours total |
| **Rohit** (`070`) | 1. Print & paste the permanent QR code sticker on the 3D model base<br/>2. Record 60-second test runs on 3 phones (cheap Android, mid Android, iPhone) using `?eval=1`<br/>3. Run the 1-line Python script to generate final charts & put them into the Final Report | ~3–4 hours total |

---

## 3. Step-by-Step Guide for Each Remaining Task

### Task 1: 3D-Print the Physical Temple, Paste the 4 Matte Stickers & Base QR Code
**Owner:** **Pankaj** (3D printing) + **Rakesh** (4 matte stickers) + **Rohit** (QR sticker)

Why we need this: This is the physical souvenir you hand to the examiner during viva. Scanning the QR on its base opens your live website (`https://r-stha.github.io/HeritageLens_WebAR/ar`) in 2 seconds with no app download, and pointing the phone at any of its 4 sides brings Patan Durbar Square to life around it.

**How to do it (step by step):**
1. **Pankaj (3D model to print):**
   - Make a printable `.stl` of Krishna Mandir about **12–15 cm tall** sitting on a **square base (`9 cm × 9 cm`)**.
   - On the 4 flat sides of the square base (Front, Right, Back, Left), leave a flat square pocket **`58 mm × 58 mm`** (about 1 mm deep) so the 4 stickers sit flat and neat.
   - **3D-print 2 copies** in **matte stone-grey PLA** (1 for demo, 1 emergency backup in case one drops!).
2. **Rakesh (4 stickers):**
   - Open `cv-tools/marker_report/printable_4face_markers_A4.png`.
   - Take it to a print shop and ask for: **"Print at 100% actual size (do NOT fit-to-page) on MATTE sticker paper or matte cardstock."**
   - **Important:** Never use glossy/shiny paper — shiny glare breaks phone camera tracking!
   - Measure the little `10.0 cm` ruler bar at the bottom of the printed page with a real ruler to confirm it printed at exact size.
   - Cut out the 4 squares cleanly and glue them flat onto the 4 sides in exact order:
     - **Front (`#0`):** Front Spire
     - **Right (`#1`):** Mahabharata Beam
     - **Back (`#2`):** Plinth Sculpture
     - **Left (`#3`):** Colonnade Arches
3. **Rohit (Base QR sticker):**
   - Open `https://r-stha.github.io/HeritageLens_WebAR/` on a phone to double-check both `/ar` and `/tour/krishna-mandir` play sound cleanly.
   - Generate a QR code for `https://r-stha.github.io/HeritageLens_WebAR/ar` (using any free QR generator), print it small (`2.5 cm × 2.5 cm`) on matte paper, and stick it neatly on the front rim of both 3D-printed bases.

---

### Task 2: Measure the 3D Model & Turn On 4-Side Smooth Tracking
**Owner:** **Rakesh**

Why we need this: Right now the code has rough placeholder distances (`0.55`) for where each sticker sits from the center of the temple. Entering the real measured number stops the 3D temple from shifting when you walk around corners.

**How to do it (step by step):**
1. Use a ruler or digital caliper on your printed 3D model to measure:
   - **`W`** = width of one sticker (should be `58 mm`)
   - **`D`** = distance from the exact center of the temple base to the face of a sticker (for example, if the base is `70 mm` wide, center-to-face is `35 mm`).
2. Divide `D` by `W` (example: `35 / 58 = 0.60`). That single number is your offset!
3. Open `backend/config/appConfig.js` and:
   - Replace `0.55` (and `-0.55`) in `markers[0..3]` with your measured number (e.g., `0.60`).
   - Change `useMarkerOffsets: false` → **`useMarkerOffsets: true`**.
   - Change `maxTrack` so all tiers allow tracking `2` faces at once (`{ low: 2, mid: 2, high: 2 }`).
4. Save, test on your phone by slowly walking around a corner (`45°` angle where the camera sees 2 stickers at once), and check that the virtual temple stays rock-solid with zero jump!

---

### Task 3: Add Nearby Patan Landmarks *(Optional Blender Bonus — Model Shrink Already Done!)*
**Owner:** **Pankaj**

- ✅ **Already Done:** `backend/assets/models/krishna-mandir.glb` has already been shrunk from **17.3 MB → 7.4 MB** (`KHR_mesh_quantization`) and loads cleanly in both AR and Virtual Tour!
- *(Optional visual upgrade if time allows before viva)*: Export **3–4 lightweight nearby Patan buildings** (Char Narayan Temple, Vishwanath Temple, Taleju Bell, Patan Museum facade), keeping each under **`1 MB`** and `15,000` triangles, centered at ground `(0, 0, 0)`, so the square around Krishna Mandir looks even more authentic than the generic repeating buildings.

---

### Task 4: 3-Phone Testing, 30-Person Survey, Charts & Final Report
**Owner:** **Rohit** (3-phone tests + charts) & **Rajababu** (30-person survey + Progress Report submission + backup video)

Why we need this: Pulchowk examiners LOVE real numbers and graphs collected from actual phones and real students — it turns a good project into a distinction-grade thesis.

**How to do it (step by step):**

#### A. Progress Report Quick Finish *(Rajababu — 5 minutes today!)*
1. Open `report/main.tex` line 8 and replace `[Project Supervisor Name]` with your actual supervisor's name (and double-check the month/year on line 11).
2. Upload `report/HeritageLens_Progress_Report_Overleaf.zip` to Overleaf (or ask Rohit to recompile locally in 3 seconds) and export the final PDF to submit!

#### B. 3-Phone Benchmark Test *(Rohit + Rakesh — 45 minutes)*
1. Borrow **3 different phones**:
   - Phone 1: A budget/older Android phone (2–3 GB RAM)
   - Phone 2: A normal mid-range Android phone
   - Phone 3: An iPhone (Safari) or flagship Android
2. On each phone, open your live HTTPS link with **`?eval=1`** at the end:
   - `https://r-stha.github.io/HeritageLens_WebAR/ar?eval=1`
   - `https://r-stha.github.io/HeritageLens_WebAR/tour/krishna-mandir?eval=1`
3. You'll see a small floating **`REC / CSV`** pill on screen.
4. Walk around the 3D-printed temple for **60 seconds** (including turning corners and briefly covering the camera with your hand for 1 second), then tap **`CSV`** to download the log file. Do the same for 60 seconds in the Virtual Tour.
5. Put all 6 downloaded `.csv` files into a folder called `exported_csvs/` and run this 1 command on your laptop:
   ```bash
   python3 cv-tools/generate_report_charts.py exported_csvs/ --out cv-tools/charts
   ```
   That automatically draws clean, publication-ready FPS, jitter, and hand-off graphs for your Final Report!

#### C. 30-Person User Feedback Survey (SUS) *(Rajababu + All — 1 afternoon at Pulchowk)*
1. Create a 1-minute **Google Form** with the standard 10 **System Usability Scale (SUS)** questions (1 = Strongly Disagree to 5 = Strongly Agree) + 1 comment box.
2. Let **25–30 friends / classmates at Pulchowk** try HeritageLens for 3 minutes each (scan the 3D model, walk around it, open the Virtual Tour, click **SfM**, and ask **Pari** a question).
3. Have them fill out the 1-minute Google Form right after. Average the SUS score (aim for **> 80 / 100**) and put the result in Chapter 5 of your Final Report!

#### D. 90-Second Backup Demo Video *(Rajababu — 15 minutes)*
- Record one clean, crisp **90-second screen + phone video** showing: QR scan → 360° AR tracking on the 3D model → Virtual Tour → clicking **SfM** → asking **Pari** in Nepali → flying pigeons.
- Keep this video on your defense laptop so even if campus Wi-Fi drops during viva, your demo NEVER fails!

---

## 4. Defense Day 5-Minute Demo Script (Who Shows What)

| Time | Who | What to Show the Examiners |
| :---: | :--- | :--- |
| **0:00 – 1:00** | **Pankaj & Rakesh** | Hand the 3D-printed Krishna Mandir to the examiner → scan the QR on its base → WebAR opens in Chrome/Safari with zero app install. |
| **1:00 – 2:30** | **Rakesh** | Orbit 360° past a corner & block the camera for 1 second with `?eval=1` open, showing smooth 4-face tracking + gyroscope recovery + real temple ambience. |
| **2:30 – 3:45** | **Rohit** | Open Virtual Tour → tap **`SfM`** to trigger the smooth peel animation revealing your real 164-camera COLMAP 3D scan of Krishna Mandir, then switch back to the textured temple & Patan flagstones. |
| **3:45 – 5:00** | **Rajababu** | Tap a golden 3D hotspot (shows real Patan photos), ask **Pari** a question in English or **ने** Nepali by voice, startle the courtyard pigeons (hear the Doppler wingbeats!), and show the `?eval=1` + SUS results. |
