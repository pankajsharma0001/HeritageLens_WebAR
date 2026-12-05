/**
 * License & Calibration Spec Page (/license)
 * ------------------------------------------
 * Displays open-source & asset attributions plus the live 4-face WebAR marker
 * rig calibration table fetched from `/api/config`.
 */

import { useEffect, useState } from 'react'

import { configApi } from '@/services/api'

const ATTRIBUTIONS = [
  { name: 'HeritageLens WebAR', license: 'MIT', origin: 'IOE Pulchowk Campus' },
  { name: 'Three.js', license: 'MIT', origin: 'threejs.org' },
  { name: 'MindAR.js', license: 'MIT', origin: 'hiukim/mind-ar-js' },
  { name: 'Open-Meteo API', license: 'CC-BY-4.0', origin: 'open-meteo.com' },
  { name: 'Pigeon 3D Model (Pari)', license: 'CC-BY-4.0', origin: 'Sketchfab / glTF 2.0' },
  { name: 'Ambient & Weather Audio', license: 'BBC RemArc', origin: 'BBC Sound Effects (Non-Commercial / Educational)' },
  { name: 'Patan Durbar Square Corpus', license: 'Public Domain', origin: 'UNESCO / DOA Nepal' },
]

const DEFAULT_MARKERS = [
  { index: 0, name: 'front', offset: { position: { x: 0, y: 0, z: 0.55 }, rotation: { x: 0, y: 0, z: 0 } } },
  { index: 1, name: 'right', offset: { position: { x: 0.55, y: 0, z: 0 }, rotation: { x: 0, y: 90, z: 0 } } },
  { index: 2, name: 'back', offset: { position: { x: 0, y: 0, z: -0.55 }, rotation: { x: 0, y: 180, z: 0 } } },
  { index: 3, name: 'left', offset: { position: { x: -0.55, y: 0, z: 0 }, rotation: { x: 0, y: -90, z: 0 } } },
]

export default function License() {
  const [markers, setMarkers] = useState(DEFAULT_MARKERS)
  const [useOffsets, setUseOffsets] = useState(false)

  useEffect(() => {
    let active = true
    configApi
      .get()
      .then((cfg) => {
        if (!active || !cfg) return
        if (Array.isArray(cfg.markers) && cfg.markers.length) {
          setMarkers(cfg.markers)
        }
        setUseOffsets(Boolean(cfg.rig?.useMarkerOffsets))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="relative min-h-screen bg-cream pt-24 pb-20 px-6 overflow-hidden">
      <div
        aria-hidden="true"
        className="
          pointer-events-none absolute -top-24 -right-24
          w-96 h-96 rounded-full border-[24px] border-brand/[0.04]
        "
      />

      <div className="relative max-w-5xl mx-auto space-y-14">
        <header className="max-w-xl">
          <h1 className="font-serif text-4xl sm:text-5xl text-[#5c4028] font-medium tracking-tight leading-[1.15]">
            License &amp; Spec
          </h1>
          <div className="flex items-center gap-2 mt-4" aria-hidden="true">
            <span className="block w-8 h-px bg-brand/40" />
            <span className="block w-1.5 h-1.5 rotate-45 bg-brand/60" />
            <span className="block w-8 h-px bg-brand/40" />
          </div>
        </header>

        <section aria-label="Attributions">
          <h2 className="font-serif text-2xl text-[#5c4028] font-medium mb-5">
            Attributions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ATTRIBUTIONS.map((item) => (
              <div
                key={item.name}
                className="rounded-xl bg-white/75 border border-brand/15 p-5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <h3 className="font-medium text-[#3b2919] text-sm">{item.name}</h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-brand/10 text-brand">
                    {item.license}
                  </span>
                </div>
                <p className="text-xs text-[#6f5741]">{item.origin}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Marker Rig Calibration">
          <div className="flex items-center justify-between gap-3 mb-5">
            <h2 className="font-serif text-2xl text-[#5c4028] font-medium">
              Marker Rig
            </h2>
            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-brand/10 text-brand">
              {useOffsets ? '4-Face Calibrated' : 'Single-Face Default'}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl bg-white/75 border border-brand/15 shadow-xs">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-brand/15 text-[#5c4028] font-medium">
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Face</th>
                  <th className="py-3 px-4">Position (x, y, z)</th>
                  <th className="py-3 px-4">Rotation (deg)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand/10 text-[#3b2919] font-mono text-xs">
                {markers.map((m) => {
                  const p = m.offset?.position || { x: 0, y: 0, z: 0 }
                  const r = m.offset?.rotation || { x: 0, y: 0, z: 0 }
                  return (
                    <tr key={m.index}>
                      <td className="py-3 px-4">#{m.index}</td>
                      <td className="py-3 px-4 font-sans capitalize font-medium">{m.name}</td>
                      <td className="py-3 px-4">
                        ({Number(p.x).toFixed(2)}, {Number(p.y).toFixed(2)}, {Number(p.z).toFixed(2)})
                      </td>
                      <td className="py-3 px-4">
                        ({r.x}°, {r.y}°, {r.z}°)
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  )
}
