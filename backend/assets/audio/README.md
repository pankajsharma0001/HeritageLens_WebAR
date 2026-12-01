# Audio

All audio files here are **optional** — if a file is missing the app just stays
silent for that sound and **never breaks**. Drop the files in when you have them.

| File | What it is | Plays in which mode(s) |
|------|------------|------------------------|
| `temple-ambience.mp3` | Daytime ambience (bells, pigeons, crowd) | `day`, `day-rain` |
| `night.mp3` | Night ambience (crickets, quiet night) | `night`, `night-rain` |
| `rain.mp3` | Looping rain bed | **`day-rain`, `night-rain` only** |
| `thunder.mp3` | Thunder one-shot (fires on lightning) | **`day-rain`, `night-rain` only** |

The mode is set in `js/config.js` → `environment.mode`
(`'day' | 'night' | 'day-rain' | 'night-rain' | 'realtime'`).

## Rules the code enforces

- **Rain & thunder ONLY in `-rain` modes** (`day-rain`, `night-rain`), or in
  `realtime` when the weather API reports actual precipitation in Patan. They are
  **never** heard in plain `day` / `night`.
- **Day vs night ambience** swap automatically: `day`/`day-rain` play
  `temple-ambience.mp3`; `night`/`night-rain` play `night.mp3`.
- **Nothing plays until the marker is in view.** All sounds start when the
  scanned image is tracked and **stop immediately when it leaves the camera**
  (including cutting a thunder clip mid-playback).
- **Distance-based volume**: every sound gets louder as the phone approaches the
  marker and fades as it moves away.
  - Rain/thunder falloff → `config.js` → `audio.fullVolDistance` /
    `audio.silenceDistance` (in MindAR's raw distance units; use the on-screen
    `debugDistance` readout to calibrate to your device).
  - Temple ambience falloff → `audio.refDistance` / `audio.maxDistance`
    (keep these in the same scale as the two values above).

## ⚠️ If you hear rain in `day` / `night` mode

That means your **`temple-ambience.mp3` file itself contains rain/thunder** in
its loop — the app does not add rain in non-rain modes. Replace it with a
rain-free ambience recording.

## File format tips

- **MP3** or **M4A/AAC** — safest across iOS Safari + Android Chrome.
- Use a **seamless loop** for `temple-ambience`, `night`, and `rain`
  (they're set to `loop = true`).
- `thunder.mp3` is a **one-shot** (don't loop it) — a few seconds is ideal.
- Sound is unlocked by the first "Tap to begin" (browser autoplay policy).
