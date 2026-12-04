/**
 * HeritageLens IPCV Core — Real-Time Camera Environmental Light Estimator
 * =======================================================================
 * Periodically samples MindAR's live camera <video> into a tiny 32x32
 * offscreen canvas (~4 Hz) to estimate ambient room luminance (Rec.709 Y)
 * and correlated color-temperature RGB tint — allowing AR lighting to blend
 * naturally with the user's real-world environment when desired.
 */

export class CameraLightEstimator {
  constructor({ sampleIntervalSec = 0.25 } = {}) {
    this.sampleIntervalSec = sampleIntervalSec
    this._lastSample = -1
    this._canvas = null
    this._ctx = null

    this.luminance = 0.55 // 0..1 perceived room brightness
    this.tint = { r: 1, g: 1, b: 1 }
    this.kelvinApprox = 5500
  }

  _ensureCanvas() {
    if (this._ctx) return true
    if (typeof document === 'undefined') return false
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 32
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return false
    this._canvas = c
    this._ctx = ctx
    return true
  }

  /**
   * Sample the camera video frame if `sampleIntervalSec` has elapsed.
   * Returns true when a fresh estimate was computed.
   */
  update(videoEl, nowSec) {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return false
    if (this._lastSample >= 0 && nowSec - this._lastSample < this.sampleIntervalSec) {
      return false
    }
    if (!this._ensureCanvas()) return false
    this._lastSample = nowSec

    try {
      this._ctx.drawImage(videoEl, 0, 0, 32, 32)
      const data = this._ctx.getImageData(0, 0, 32, 32).data
      let rSum = 0, gSum = 0, bSum = 0
      const pixels = data.length / 4
      for (let i = 0; i < data.length; i += 4) {
        rSum += data[i]
        gSum += data[i + 1]
        bSum += data[i + 2]
      }
      const rMean = rSum / (pixels * 255)
      const gMean = gSum / (pixels * 255)
      const bMean = bSum / (pixels * 255)

      // Rec.709 perceived luminance
      const lum = 0.2126 * rMean + 0.7152 * gMean + 0.0722 * bMean
      this.luminance += (lum - this.luminance) * 0.25

      // Normalized subtle white-balance tint (clamped so it never over-saturates)
      const maxC = Math.max(rMean, gMean, bMean, 0.05)
      const tr = 0.65 + 0.35 * (rMean / maxC)
      const tg = 0.65 + 0.35 * (gMean / maxC)
      const tb = 0.65 + 0.35 * (bMean / maxC)
      this.tint.r += (tr - this.tint.r) * 0.2
      this.tint.g += (tg - this.tint.g) * 0.2
      this.tint.b += (tb - this.tint.b) * 0.2

      // Approximate correlated color temperature (warm ~3000K ↔ cool ~7500K)
      const ratio = (bMean + 0.01) / (rMean + 0.01)
      this.kelvinApprox = Math.round(Math.max(2700, Math.min(8500, 3000 + ratio * 2600)))
      return true
    } catch {
      return false
    }
  }

  dispose() {
    this._canvas = null
    this._ctx = null
  }
}
