/**
 * ArExperience — Full-bleed WebAR camera & 3D experience (/ar)
 * ------------------------------------------------------------
 * Fetches AR config (`/api/config`) + live weather (`/api/weather`) from the
 * Express backend, then boots `ARController` (MindAR + Three.js + SpatialAudio).
 *
 * Includes a single-tap "Tap to Begin AR" overlay so mobile Safari & Chrome
 * allow both camera (`getUserMedia`) and Web Audio (`AudioContext.resume`)
 * inside a direct user gesture.
 */

import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, Camera, CloudSun, Loader2, AlertTriangle } from 'lucide-react'

import { ARController } from '@/ar/ar-controller'
import LoadingProgress from '@/components/ui/LoadingProgress'
import ModeSelect from '@/components/ui/ModeSelect'
import WeatherSimulator from '@/components/ui/WeatherSimulator'
import { isSimulatorEnabled } from '@/ar/sim-weather'
import { arApi } from '@/services/api'
import { WEATHER_MODE_OPTIONS } from '@/utils/constants'
import { getPreference, setPreference } from '@/utils/preferences'

const VALID_WEATHER_MODES = WEATHER_MODE_OPTIONS.map((o) => o.value)

function friendlyError(err) {
  const name = err?.name
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access and try again.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device.'
  }
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
    return 'Camera access on mobile requires HTTPS. Open the app over an https:// URL.'
  }
  return err?.message || 'Could not start WebAR. Check the browser console for details.'
}

export default function ArExperience() {
  const location = useLocation()
  const navigate = useNavigate()

  const arRootRef = useRef(null)
  const controllerRef = useRef(null)

  const initialSession = location.state?.arSession ?? null
  const siteTitle = location.state?.title ?? 'Krishna Mandir'

  const [session, setSession] = useState(initialSession)
  const [phase, setPhase] = useState(initialSession ? 'ready' : 'loading-config') // 'loading-config' | 'ready' | 'starting' | 'running' | 'error'
  const [weatherMode, setWeatherMode] = useState(() =>
    getPreference(
      'ar.weatherMode',
      initialSession?.config?.environment?.mode || 'day-rain',
      VALID_WEATHER_MODES,
    ),
  )
  const [errorMsg, setErrorMsg] = useState('')
  const [loadProgress, setLoadProgress] = useState({ percent: 20, label: 'Loading AR config…' })

  // Fetch backend AR config if the user navigated directly to `/ar`
  useEffect(() => {
    if (session) return
    let active = true
    arApi
      .getSessionData()
      .then((data) => {
        if (!active) return
        setSession(data)
        if (data?.config?.environment?.mode) {
          setWeatherMode(
            getPreference('ar.weatherMode', data.config.environment.mode, VALID_WEATHER_MODES),
          )
        }
        setPhase('ready')
      })
      .catch((err) => {
        if (!active) return
        setErrorMsg(err?.message || 'Could not load AR configuration from backend.')
        setPhase('error')
      })
    return () => {
      active = false
    }
  }, [session])

  // Clean up camera + WebGL + audio on unmount or tab background
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && controllerRef.current) {
        controllerRef.current.stop().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (controllerRef.current) {
        controllerRef.current.stop().catch(() => {})
        controllerRef.current = null
      }
    }
  }, [])

  function handleWeatherChange(nextMode) {
    setWeatherMode(nextMode)
    setPreference('ar.weatherMode', nextMode)
    if (session?.config?.environment) {
      session.config.environment.mode = nextMode
    }
    controllerRef.current?.setEnvironmentMode(nextMode)
  }

  /** Must run inside a direct user click/tap so camera + Web Audio unlock */
  async function handleBeginAR() {
    if (!session?.config || !arRootRef.current || phase === 'starting') return
    setPhase('starting')
    setLoadProgress({ percent: 8, label: 'Starting WebAR…' })
    setErrorMsg('')

    try {
      const configWithMode = {
        ...session.config,
        environment: {
          ...session.config.environment,
          mode: weatherMode,
        },
      }
      const ctrl = new ARController(arRootRef.current, configWithMode, session.weather, (p) => {
        setLoadProgress(p)
      })
      controllerRef.current = ctrl
      await ctrl.init()
      setLoadProgress({ percent: 90, label: 'Unlocking audio…' })
      await ctrl.unlockAudio()
      setLoadProgress({ percent: 94, label: 'Opening camera…' })
      await ctrl.start()
      setLoadProgress({ percent: 100, label: 'AR Ready!' })
      setPhase('running')
    } catch (err) {
      console.error('[AR start failed]', err)
      setErrorMsg(friendlyError(err))
      setPhase('error')
    }
  }

  async function handleExit() {
    if (controllerRef.current) {
      await controllerRef.current.stop().catch(() => {})
      controllerRef.current = null
    }
    navigate(-1)
  }

  return (
    <div className="fixed inset-0 z-10 bg-black overflow-hidden select-none">
      {/* MindAR injects <video> + WebGL <canvas> into this container */}
      <div ref={arRootRef} id="ar-root" className="fixed inset-0 overflow-hidden bg-black" />

      {/* Floating Exit button (always accessible above the AR canvas) */}
      <button
        type="button"
        onClick={handleExit}
        className="
          fixed top-4 left-4 z-[60] inline-flex items-center gap-1.5
          px-3.5 py-2 rounded-full text-xs font-semibold
          bg-black/55 text-white backdrop-blur-md border border-white/15
          hover:bg-black/75 transition-colors cursor-pointer
        "
      >
        <ArrowLeft size={14} aria-hidden="true" />
        Exit AR
      </button>

      {/* Live Weather Mode dropdown while AR is running */}
      {phase === 'running' && (
        <div className="fixed top-4 right-4 z-[60]">
          <ModeSelect
            compact
            align="right"
            label="Weather Mode"
            value={weatherMode}
            options={WEATHER_MODE_OPTIONS}
            onChange={handleWeatherChange}
            icon={CloudSun}
          />
        </div>
      )}

      {/* Weather simulator (dev builds or ?sim) — only meaningful in Live Patan Weather mode */}
      {isSimulatorEnabled() && (
        <WeatherSimulator
          controllerRef={controllerRef}
          active={phase === 'running' && weatherMode === 'realtime'}
        />
      )}

      {/* Pre-start / loading / error overlay (hides once AR camera is running) */}
      {phase !== 'running' && (
        <div className="fixed inset-0 z-[55] grid place-items-center p-5 bg-[radial-gradient(120%_120%_at_50%_0%,#1c130c_0%,#0a0705_70%)]">
          <div className="w-full max-w-sm text-center rounded-2xl bg-[#120e0a]/90 border border-brand/35 p-7 backdrop-blur-md shadow-2xl">
            <h1 className="font-serif text-3xl text-brand mb-6">{siteTitle}</h1>

            {phase === 'loading-config' && (
              <LoadingProgress percent={loadProgress.percent} label={loadProgress.label} className="py-2" />
            )}

            {(phase === 'ready' || phase === 'starting') && (
              <>
                <ModeSelect
                  label="Weather Mode"
                  value={weatherMode}
                  options={WEATHER_MODE_OPTIONS}
                  onChange={handleWeatherChange}
                  icon={CloudSun}
                  disabled={phase === 'starting'}
                  className="mb-5"
                />

                <button
                  type="button"
                  onClick={handleBeginAR}
                  disabled={phase === 'starting'}
                  className="
                    w-full inline-flex items-center justify-center gap-2
                    py-3.5 px-5 rounded-xl font-semibold text-sm text-white
                    bg-gradient-to-b from-brand to-brand-deep
                    shadow-[0_8px_20px_rgba(200,114,46,0.35)]
                    hover:brightness-110 active:scale-[0.99]
                    transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait
                  "
                >
                  {phase === 'starting' ? (
                    <>
                      <Loader2 size={18} className="animate-spin" aria-label="Starting AR" />
                      <span>Starting… {loadProgress.percent}%</span>
                    </>
                  ) : (
                    <>
                      <Camera size={17} />
                      <span>Start AR</span>
                    </>
                  )}
                </button>

                {phase === 'starting' && (
                  <LoadingProgress percent={loadProgress.percent} label={loadProgress.label} className="mt-4" />
                )}
              </>
            )}

            {phase === 'error' && (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 text-left p-3.5 rounded-xl bg-red-950/60 border border-red-400/30 text-red-200 text-xs leading-relaxed">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-400" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={handleBeginAR}
                  className="w-full py-3 px-4 rounded-xl font-semibold text-sm text-white bg-brand hover:bg-brand-deep transition-colors cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
