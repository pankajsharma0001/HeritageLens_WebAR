/**
 * WeatherSimulator — on-screen test panel for "Live Patan Weather"
 * -----------------------------------------------------------------
 * Lets you dial in any sky: pick a one-tap scenario or move the sliders for
 * clouds (low / mid / high), precipitation type + strength, wind, visibility
 * and humidity, then scrub the time of day and the date (moon phase), or play
 * a full day cycle. The values are turned into the same raw weather JSON the
 * backend returns (see `@/ar/sim-weather`) and handed to the running
 * controller via `controller.setSimulation(...)`, so the real sky model,
 * rain, lightning and audio all react exactly as they would to real weather.
 *
 * Switch "Simulate" off to go back to the real Patan weather and clock.
 *
 * "Keep clouds on" (tour only, on by default while simulating) pauses the FPS
 * governor, which otherwise switches the cloud layer off on slow devices and
 * would hide every cloud effect while you test.
 *
 * Shown only in dev builds, or when the page URL has `?sim` (e.g. /ar?sim=1).
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react'

import { moonPosition, sunPosition, PATAN } from '@/ar/sky-model'
import {
  PRECIP_TYPES,
  SIM_DEFAULTS,
  SIM_PRESETS,
  SIM_TIMES,
  buildSim,
  compassLabel,
  formatHour,
  moonPhaseName,
  patanHourNow,
  simDate,
} from '@/ar/sim-weather'

function Slider({ label, value, min, max, step = 1, onChange, format, disabled = false }) {
  const id = useId()
  return (
    <div className={`py-1 ${disabled ? 'opacity-40' : ''}`}>
      <div className="flex items-baseline justify-between text-[11px] leading-tight">
        <label htmlFor={id} className="text-[#f5efe6]/80">{label}</label>
        <span className="tabular-nums text-[#ffd9b0]">{format ? format(value) : value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-5 accent-[#c8722e] cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  )
}

function Section({ title, children }) {
  return (
    <section className="pt-2.5 mt-2.5 border-t border-white/10 first:border-0 first:pt-0 first:mt-0">
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-brand-light mb-1">{title}</h3>
      {children}
    </section>
  )
}

// Screen corner for the button/panel. The tour keeps the bottom corners for the joystick
// and the pigeon guide, so it uses 'top-right' (just under the exit button).
const POSITIONS = {
  'bottom-left': 'bottom-3 left-3 sm:bottom-4 sm:left-4',
  'bottom-right': 'bottom-3 right-3 sm:bottom-4 sm:right-4',
  'top-right': 'top-16 right-3 sm:top-[4.5rem] sm:right-4',
}

const chip =
  'px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer'
const chipOff = 'bg-white/5 border-white/15 text-[#f5efe6]/85 hover:bg-white/10'
const chipOn = 'bg-brand/90 border-brand text-white'

export default function WeatherSimulator({ controllerRef, active = true, placement = 'bottom-left', canLockClouds = false }) {
  const [open, setOpen] = useState(false)
  const [on, setOn] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [lockClouds, setLockClouds] = useState(true)
  const [state, setState] = useState(() => ({ ...SIM_DEFAULTS, hour: Math.round(patanHourNow() * 4) / 4 }))
  const wasOn = useRef(false)
  const selectId = useId()

  const update = (patch) => {
    setState((s) => ({ ...s, ...patch }))
    setOn(true) // touching any control starts the simulation
  }

  // Push the simulation to the running controller (one update per frame at most).
  useEffect(() => {
    const ctrl = controllerRef?.current
    if (!active || !ctrl?.setSimulation) return undefined
    if (!on && !wasOn.current) return undefined // nothing to turn off
    const id = requestAnimationFrame(() => {
      ctrl.setSimulation(on ? buildSim(state) : null)
      wasOn.current = on
    })
    return () => cancelAnimationFrame(id)
  }, [on, state, active, controllerRef])

  // Keep the cloud layer at full detail while simulating (tour only; AR has no cloud governor).
  useEffect(() => {
    const ctrl = controllerRef?.current
    if (!active || !ctrl?.setPerfLock) return undefined
    ctrl.setPerfLock(on && lockClouds)
    return undefined
  }, [on, lockClouds, active, controllerRef])

  // Leaving live mode / closing the page: hand control back to the real weather
  // and the normal FPS governor.
  useEffect(() => {
    const ref = controllerRef
    return () => {
      ref?.current?.setPerfLock?.(false)
      if (wasOn.current) ref?.current?.setSimulation?.(null)
      wasOn.current = false
    }
  }, [controllerRef])

  // Day-cycle playback: one simulated hour per second.
  useEffect(() => {
    if (!playing) return undefined
    const id = setInterval(() => {
      setState((s) => ({ ...s, hour: (s.hour + 0.1) % 24 }))
    }, 100)
    return () => clearInterval(id)
  }, [playing])

  const readout = useMemo(() => {
    const d = simDate(state)
    const sun = sunPosition(d, PATAN.lat, PATAN.lon)
    const moon = moonPosition(d, PATAN.lat, PATAN.lon)
    return {
      sun: sun.elevationDeg,
      moon: moon.elevationDeg,
      moonName: moonPhaseName(moon.phase),
      moonPct: Math.round(moon.fraction * 100),
    }
  }, [state])

  if (!active) return null

  const pos = POSITIONS[placement] || POSITIONS['bottom-left']
  const panelMaxH = placement === 'top-right' ? 'max-h-[calc(100vh-7rem)]' : 'max-h-[72vh]'
  const sign = (n) => `${n >= 0 ? '+' : ''}${Math.round(n)}°`
  const precipOff = state.precip === 'none'

  return (
    <div
      className={`fixed ${pos} z-[60] text-[#f5efe6]`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold backdrop-blur-md border transition-colors cursor-pointer ${
            on ? 'bg-brand/90 border-brand text-white' : 'bg-black/55 border-white/15 text-white hover:bg-black/75'
          }`}
          aria-label="Open weather simulator"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          {on ? 'Simulating' : 'Simulator'}
        </button>
      ) : (
        <div
          role="dialog"
          aria-label="Weather simulator"
          className={`w-[min(92vw,20.5rem)] ${panelMaxH} overflow-y-auto rounded-2xl bg-[#120e0a]/92 border border-brand/35 backdrop-blur-md shadow-2xl p-3.5`}
        >
          {/* header */}
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg text-brand leading-none">Weather simulator</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
              aria-label="Close simulator"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex items-center justify-between mt-2.5">
            <span className="text-[11px] text-[#f5efe6]/75">
              {on ? 'Showing simulated sky' : 'Showing real Patan weather'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label="Simulate"
              onClick={() => {
                setOn((v) => !v)
                if (on) setPlaying(false)
              }}
              className={`relative w-10 h-[22px] rounded-full transition-colors cursor-pointer ${on ? 'bg-brand' : 'bg-white/20'}`}
            >
              <span
                className={`absolute top-[2px] left-[2px] w-[18px] h-[18px] rounded-full bg-white transition-transform ${on ? 'translate-x-[18px]' : ''}`}
              />
            </button>
          </div>

          <p className="mt-1.5 text-[11px] text-[#ffd9b0]/90 tabular-nums">
            Sun {sign(readout.sun)} · Moon {sign(readout.moon)} · {readout.moonName} {readout.moonPct}%
          </p>

          {canLockClouds && (
            <label className="mt-2 flex items-start gap-2 text-[11px] text-[#f5efe6]/85 cursor-pointer">
              <input
                type="checkbox"
                checked={lockClouds}
                onChange={(e) => setLockClouds(e.target.checked)}
                className="mt-0.5 accent-[#c8722e]"
              />
              <span>
                Keep clouds on while simulating
                <span className="block text-[#f5efe6]/55">
                  Pauses the FPS governor, which otherwise switches clouds off on slow devices. Open with ?hud to see real FPS.
                </span>
              </span>
            </label>
          )}

          <Section title="Scenario">
            <div className="flex flex-wrap gap-1.5">
              {SIM_PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => update({ ...p.state })} className={`${chip} ${chipOff}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Time of day">
            <Slider
              label="Patan local time"
              value={state.hour}
              min={0}
              max={24}
              step={0.05}
              format={formatHour}
              onChange={(v) => update({ hour: v >= 24 ? 23.99 : v })}
            />
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              {SIM_TIMES.map((t) => (
                <button key={t.label} type="button" onClick={() => update({ hour: t.hour })} className={`${chip} ${chipOff}`}>
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPlaying((v) => !v)
                  setOn(true)
                }}
                className={`${chip} inline-flex items-center gap-1 ${playing ? chipOn : chipOff}`}
                aria-pressed={playing}
              >
                {playing ? <Pause size={11} /> : <Play size={11} />}
                Day cycle
              </button>
            </div>
            <Slider
              label="Date (changes the moon)"
              value={state.dayOffset}
              min={-15}
              max={15}
              step={1}
              format={(v) => (v === 0 ? 'Today' : `${v > 0 ? '+' : ''}${v} d`)}
              onChange={(v) => update({ dayOffset: v })}
            />
          </Section>

          <Section title="Clouds">
            <Slider label="Low (puffy / stratus)" value={state.cloudLow} min={0} max={100} format={(v) => `${v}%`} onChange={(v) => update({ cloudLow: v })} />
            <Slider label="Mid" value={state.cloudMid} min={0} max={100} format={(v) => `${v}%`} onChange={(v) => update({ cloudMid: v })} />
            <Slider label="High (cirrus streaks)" value={state.cloudHigh} min={0} max={100} format={(v) => `${v}%`} onChange={(v) => update({ cloudHigh: v })} />
          </Section>

          <Section title="Precipitation">
            <label htmlFor={selectId} className="sr-only">Precipitation type</label>
            <select
              id={selectId}
              value={state.precip}
              onChange={(e) => update({ precip: e.target.value })}
              className="w-full mb-1 px-2.5 py-1.5 rounded-lg text-xs bg-white/8 border border-white/15 text-[#f5efe6] cursor-pointer"
            >
              {PRECIP_TYPES.map((t) => (
                <option key={t.value} value={t.value} className="bg-[#120e0a]">{t.label}</option>
              ))}
            </select>
            <Slider
              label="Strength"
              value={state.intensity}
              min={0}
              max={1}
              step={0.01}
              disabled={precipOff}
              format={(v) => (v < 0.34 ? 'Light' : v < 0.67 ? 'Moderate' : 'Heavy')}
              onChange={(v) => update({ intensity: v })}
            />
          </Section>

          <Section title="Wind (blowing from)">
            <Slider label="Speed" value={state.windKmh} min={0} max={60} format={(v) => `${v} km/h`} onChange={(v) => update({ windKmh: v })} />
            <Slider label="Gusts" value={state.gustKmh} min={0} max={90} format={(v) => `${v} km/h`} onChange={(v) => update({ gustKmh: v })} />
            <Slider label="Direction" value={state.windDir} min={0} max={359} format={compassLabel} onChange={(v) => update({ windDir: v })} />
          </Section>

          <Section title="Air">
            <Slider label="Visibility" value={state.visibilityKm} min={0.3} max={24} step={0.1} format={(v) => `${v.toFixed(1)} km`} onChange={(v) => update({ visibilityKm: v })} />
            <Slider label="Humidity" value={state.humidity} min={0} max={100} format={(v) => `${v}%`} onChange={(v) => update({ humidity: v })} />
          </Section>

          <button
            type="button"
            onClick={() => {
              setPlaying(false)
              setState({ ...SIM_DEFAULTS, hour: Math.round(patanHourNow() * 4) / 4 })
            }}
            className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[#f5efe6]/80 hover:text-white cursor-pointer"
          >
            <RotateCcw size={12} /> Reset sliders
          </button>
        </div>
      )}
    </div>
  )
}
