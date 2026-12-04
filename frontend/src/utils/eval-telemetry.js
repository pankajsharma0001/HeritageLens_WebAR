/**
 * HeritageLens — Scientific Evaluation & Telemetry Logger (?eval=1)
 * =================================================================
 * Activated only when the URL contains `?eval=1` so production users pay zero
 * overhead. Samples real-time AR tracking & WebGL rendering metrics at 10 Hz
 * into a ring buffer and renders a compact floating export pill (CSV / JSON)
 * for IOE Major Project benchmarking & thesis charts (`cv-tools/generate_report_charts.py`).
 */

export class EvalTelemetry {
  constructor(mode = 'tour', { maxSamples = 6000, sampleIntervalMs = 100 } = {}) {
    this.mode = mode
    this.enabled = false
    this.maxSamples = maxSamples
    this.sampleIntervalMs = sampleIntervalMs

    try {
      this.enabled = new URLSearchParams(window.location.search).has('eval')
    } catch {
      this.enabled = false
    }

    this.samples = []
    this._startMs = performance.now()
    this._lastSampleMs = 0
    this._frameTimes = []
    this._totalFrames = 0
    this._trackedFrames = 0
    this._el = null
    this._readout = null

    if (this.enabled) {
      this._buildUI()
    }
  }

  _buildUI() {
    const wrap = document.createElement('div')
    wrap.style.cssText =
      'position:fixed;left:12px;bottom:14px;z-index:2147483640;' +
      'display:flex;align-items:center;gap:8px;padding:7px 11px;border-radius:12px;' +
      'background:rgba(14,10,7,0.88);border:1px solid rgba(255,217,168,0.4);' +
      'color:#f5efe6;font:600 11px/1.35 ui-monospace,Menlo,Consolas,monospace;' +
      'backdrop-filter:blur(10px);box-shadow:0 8px 24px rgba(0,0,0,0.55);'

    const readout = document.createElement('span')
    readout.textContent = 'EVAL ready'

    const makeBtn = (label, onClick) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.style.cssText =
        'appearance:none;border:1px solid rgba(255,217,168,0.4);background:rgba(200,114,46,0.28);' +
        'color:#ffd9a8;font:700 10px ui-monospace,monospace;padding:4px 8px;border-radius:7px;cursor:pointer;'
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        onClick()
      })
      return b
    }

    wrap.append(
      readout,
      makeBtn('CSV', () => this.downloadCSV()),
      makeBtn('JSON', () => this.downloadJSON()),
      makeBtn('Reset', () => this.reset()),
    )
    document.body.appendChild(wrap)
    this._el = wrap
    this._readout = readout
  }

  /** Record one frame's telemetry sample (throttled to ~10 Hz). */
  record(dt, metrics = {}) {
    if (!this.enabled) return
    const now = performance.now()
    const ftMs = Math.max(0.1, dt * 1000)
    this._frameTimes.push(ftMs)
    if (this._frameTimes.length > 60) this._frameTimes.shift()

    this._totalFrames++
    if (metrics.tracked) this._trackedFrames++

    if (now - this._lastSampleMs < this.sampleIntervalMs) return
    this._lastSampleMs = now

    const sorted = this._frameTimes.slice().sort((a, b) => a - b)
    const meanFt = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length)
    const p95Ft = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || meanFt
    const fps = +(1000 / Math.max(meanFt, 0.1)).toFixed(1)
    const heapMB = performance.memory?.usedJSHeapSize
      ? +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1)
      : null

    const row = {
      t_sec: +((now - this._startMs) / 1000).toFixed(2),
      mode: this.mode,
      fps,
      frame_ms: +meanFt.toFixed(2),
      p95_ms: +p95Ft.toFixed(2),
      heap_mb: heapMB,
      ...metrics,
    }
    if (this.mode === 'ar') {
      row.uptime_pct = +((this._trackedFrames / Math.max(1, this._totalFrames)) * 100).toFixed(1)
    }

    if (this.samples.length < this.maxSamples) {
      this.samples.push(row)
    }

    if (this._readout) {
      if (this.mode === 'ar') {
        const faces = metrics.activeFaces ?? '-'
        const bridge = metrics.imuBridging ? ' IMU' : ''
        this._readout.textContent =
          `${fps}fps · faces:${faces}${bridge} · up:${row.uptime_pct}% · n=${this.samples.length}`
      } else {
        this._readout.textContent =
          `${fps}fps (p95 ${row.p95_ms}ms) · calls:${metrics.drawCalls ?? '-'} · tris:${metrics.triangles ?? '-'} · n=${this.samples.length}`
      }
    }
  }

  reset() {
    this.samples = []
    this._startMs = performance.now()
    this._totalFrames = 0
    this._trackedFrames = 0
  }

  downloadJSON() {
    const blob = new Blob([JSON.stringify({ mode: this.mode, samples: this.samples }, null, 2)], {
      type: 'application/json',
    })
    this._triggerDownload(blob, `heritagelens-${this.mode}-eval-${Date.now()}.json`)
  }

  downloadCSV() {
    if (!this.samples.length) return
    const keys = Object.keys(this.samples[0])
    const lines = [keys.join(',')]
    for (const s of this.samples) {
      lines.push(keys.map((k) => JSON.stringify(s[k] ?? '')).join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    this._triggerDownload(blob, `heritagelens-${this.mode}-eval-${Date.now()}.csv`)
  }

  _triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  dispose() {
    if (this._el) {
      this._el.remove()
      this._el = null
    }
  }
}
