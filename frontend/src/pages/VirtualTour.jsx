/**
 * VirtualTour — Full-bleed 3D Virtual Tour (/tour)
 * -------------------------------------------------
 * Connects directly to the Express backend (`/api/tour` + `/api/weather`) via
 * `tourApi.getSessionData()`, configures the runtime tour engine, and launches
 * the 3D walkthrough with a single-tap audio/motion unlock overlay.
 */

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Bird, CloudSun, Compass, Footprints, Loader2, Scan } from 'lucide-react'

import LoadingProgress from '@/components/ui/LoadingProgress'
import ModeSelect from '@/components/ui/ModeSelect'
import WeatherSimulator from '@/components/ui/WeatherSimulator'
import { isSimulatorEnabled } from '@/ar/sim-weather'
import PigeonGuidePanel from '@/components/tour/PigeonGuidePanel'
import { tourApi } from '@/services/api'
import { setTourRuntimeConfig } from '@/tour/runtime-config'
import { TOUR_MOVE_MODE_OPTIONS, WEATHER_MODE_OPTIONS } from '@/utils/constants'
import { getPreference, setPreference } from '@/utils/preferences'

const VALID_WEATHER_MODES = WEATHER_MODE_OPTIONS.map((o) => o.value)
const VALID_MOVE_MODES = TOUR_MOVE_MODE_OPTIONS.map((o) => o.value)

export default function VirtualTour() {
  const navigate = useNavigate()
  const rootRef = useRef(null)
  const controllerRef = useRef(null)

  const [session, setSession] = useState(null)
  const [phase, setPhase] = useState('loading-config') // 'loading-config' | 'ready' | 'starting' | 'running' | 'error'
  const [weatherMode, setWeatherMode] = useState(() =>
    getPreference('tour.weatherMode', 'night-rain', VALID_WEATHER_MODES),
  )
  const [moveMode, setMoveMode] = useState(() =>
    getPreference('tour.moveMode', 'waypoint', VALID_MOVE_MODES),
  )
  const [guideFollow, setGuideFollow] = useState(() =>
    Boolean(getPreference('guide.follow', true)),
  )
  const [waypointIndex, setWaypointIndex] = useState(0)
  const [guideTapSignal, setGuideTapSignal] = useState(0)
  const [hotspotSignal, setHotspotSignal] = useState(null)
  const [sfmOn, setSfmOn] = useState(false)
  const [sfmLoading, setSfmLoading] = useState(false)
  const [loadProgress, setLoadProgress] = useState({ percent: 20, label: 'Fetching Patan weather…' })
  const [errorMsg, setErrorMsg] = useState('')

  function applySessionDefaults(data) {
    setSession(data)
    const serverWeather = data?.tourConfig?.scene?.mode || data?.appConfig?.environment?.mode || 'night-rain'
    const serverMove = data?.tourConfig?.move?.mode || 'waypoint'
    setWeatherMode(getPreference('tour.weatherMode', serverWeather, VALID_WEATHER_MODES))
    setMoveMode(getPreference('tour.moveMode', serverMove, VALID_MOVE_MODES))
  }

  function loadTourSession() {
    setPhase('loading-config')
    setLoadProgress({ percent: 20, label: 'Fetching Patan weather…' })
    setErrorMsg('')
    return tourApi
      .getSessionData()
      .then((data) => {
        applySessionDefaults(data)
        setPhase('ready')
      })
      .catch((err) => {
        setErrorMsg(err?.message || 'Could not load Virtual Tour configuration from backend.')
        setPhase('error')
      })
  }

  // 1. Fetch tour + app config from backend `/api/tour`
  useEffect(() => {
    let active = true
    tourApi
      .getSessionData()
      .then((data) => {
        if (!active) return
        applySessionDefaults(data)
        setPhase('ready')
      })
      .catch((err) => {
        if (!active) return
        setErrorMsg(err?.message || 'Could not load Virtual Tour configuration from backend.')
        setPhase('error')
      })

    return () => {
      active = false
    }
  }, [])

  // 2. Cleanly dispose Three.js scene, audio, and UI elements on unmount
  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        controllerRef.current.dispose()
        controllerRef.current = null
      }
    }
  }, [])

  function handleWeatherChange(nextMode) {
    setWeatherMode(nextMode)
    setPreference('tour.weatherMode', nextMode)
    controllerRef.current?.setWeatherMode(nextMode)
  }

  function handleMoveModeChange(nextMode) {
    setMoveMode(nextMode)
    setPreference('tour.moveMode', nextMode)
    controllerRef.current?.setMoveMode(nextMode)
  }

  function handleGuideFollowChange(nextFollow) {
    const enabled = Boolean(nextFollow)
    setGuideFollow(enabled)
    setPreference('guide.follow', enabled)
    controllerRef.current?.guideSetFollow(enabled)
  }

  async function handleToggleSfm() {
    if (!controllerRef.current || sfmLoading) return
    const next = !sfmOn
    setSfmLoading(true)
    try {
      const active = await controllerRef.current.setSfmMode(next)
      setSfmOn(Boolean(active))
    } finally {
      setSfmLoading(false)
    }
  }

  async function handleStartTour() {
    if (!session || !rootRef.current || phase === 'starting') return
    setPhase('starting')
    setLoadProgress({ percent: 6, label: 'Loading 3D engine…' })
    setErrorMsg('')

    try {
      const configuredSession = {
        ...session,
        tourConfig: {
          ...session.tourConfig,
          scene: { ...session.tourConfig?.scene, mode: weatherMode },
          move: { ...session.tourConfig?.move, mode: moveMode },
        },
      }
      setTourRuntimeConfig(configuredSession)
      const { TourController } = await import('@/tour/tour-controller')

      const ctrl = new TourController(rootRef.current, {
        onProgress: (p) => setLoadProgress(p),
        onMoveModeChange: (nextMode) => {
          setMoveMode(nextMode)
          setPreference('tour.moveMode', nextMode)
        },
        onWaypointChange: (idx) => setWaypointIndex(idx),
        onGuideTap: () => setGuideTapSignal((n) => n + 1),
        onHotspotSelect: (item) =>
          setHotspotSignal((prev) => ({
            id: item.id,
            query: item.query,
            seq: (prev?.seq || 0) + 1,
          })),
        onExit: () => {
          ctrl.dispose()
          controllerRef.current = null
          navigate(-1)
        },
      })
      controllerRef.current = ctrl

      await ctrl.init()
      ctrl.guideSetFollow(guideFollow)
      if (session.weather && ctrl.env) {
        ctrl.env.setWeather(session.weather)
      }
      setLoadProgress({ percent: 97, label: 'Unlocking spatial audio…' })
      await ctrl.unlockAudio()
      setLoadProgress({ percent: 100, label: 'Entering Patan…' })
      ctrl.start()

      setPhase('running')
    } catch (err) {
      console.error('[VirtualTour] failed to start:', err)
      setErrorMsg(err?.message || 'Could not start the virtual tour.')
      setPhase('error')
    }
  }

  function handleBack() {
    if (controllerRef.current) {
      controllerRef.current.dispose()
      controllerRef.current = null
    }
    navigate(-1)
  }

  return (
    <div className="fixed inset-0 z-10 bg-black overflow-hidden select-none">
      {/* Three.js tour renderer mounts into this container */}
      <div ref={rootRef} id="tour-root" className="fixed inset-0 overflow-hidden bg-black" />

      {/* Live Weather + Navigation Mode dropdowns + Pari Guide while Tour is running */}
      {phase === 'running' && (
        <>
          <div className="fixed top-12 left-3 sm:top-4 sm:left-4 z-30 flex flex-wrap items-center gap-2 max-w-[calc(100vw-1.5rem)]">
            <ModeSelect
              compact
              label="Weather Mode"
              value={weatherMode}
              options={WEATHER_MODE_OPTIONS}
              onChange={handleWeatherChange}
              icon={CloudSun}
            />
            <ModeSelect
              compact
              label="Navigation Mode"
              value={moveMode}
              options={TOUR_MOVE_MODE_OPTIONS}
              onChange={handleMoveModeChange}
              icon={Footprints}
            />
            <button
              type="button"
              onClick={handleToggleSfm}
              disabled={sfmLoading}
              aria-pressed={sfmOn}
              className={`
                inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold
                backdrop-blur-md border transition-all active:scale-95 cursor-pointer
                ${sfmOn
                  ? 'bg-brand/90 text-white border-[#ffd9a8]/70 shadow-[0_0_16px_rgba(200,114,46,0.45)]'
                  : 'bg-[#120e0b]/75 text-[#f5efe6] border-[#ffd9a8]/30 hover:bg-[#1e160f]/90'}
              `}
            >
              {sfmLoading ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <Scan size={13} className={sfmOn ? 'text-white' : 'text-[#ffd9a8]'} aria-hidden="true" />
              )}
              <span>SfM</span>
            </button>
          </div>

          <PigeonGuidePanel
            controllerRef={controllerRef}
            weatherMode={weatherMode}
            waypointIndex={waypointIndex}
            tapSignal={guideTapSignal}
            hotspotSignal={hotspotSignal}
            guideFollow={guideFollow}
            onGuideFollowChange={handleGuideFollowChange}
            onWeatherChange={handleWeatherChange}
            onMoveModeChange={handleMoveModeChange}
          />
        </>
      )}

      {/* Weather simulator (dev builds or ?sim) — only meaningful in Live Patan Weather mode */}
      {isSimulatorEnabled() && (
        <WeatherSimulator
          controllerRef={controllerRef}
          placement="top-right"
          canLockClouds
          active={phase === 'running' && weatherMode === 'realtime'}
        />
      )}

      {/* Pre-start / loading / error overlay */}
      {phase !== 'running' && (
        <div className="fixed inset-0 z-[55] grid place-items-center p-5 bg-[radial-gradient(120%_120%_at_50%_0%,#1c130c_0%,#0a0705_70%)]">
          <button
            type="button"
            onClick={handleBack}
            className="
              fixed top-4 left-4 z-[60] inline-flex items-center gap-1.5
              px-3.5 py-2 rounded-full text-xs font-semibold
              bg-black/55 text-white backdrop-blur-md border border-white/15
              hover:bg-black/75 transition-colors cursor-pointer
            "
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back
          </button>

          <div className="w-full max-w-sm text-center rounded-2xl bg-[#120e0a]/90 border border-brand/35 p-7 backdrop-blur-md shadow-2xl">
            <h1 className="font-serif text-3xl text-brand mb-6">Krishna Mandir</h1>

            {phase === 'loading-config' && (
              <LoadingProgress percent={loadProgress.percent} label={loadProgress.label} className="py-2" />
            )}

            {(phase === 'ready' || phase === 'starting') && (
              <>
                <div className="space-y-3 mb-5">
                  <ModeSelect
                    label="Weather Mode"
                    value={weatherMode}
                    options={WEATHER_MODE_OPTIONS}
                    onChange={handleWeatherChange}
                    icon={CloudSun}
                    disabled={phase === 'starting'}
                  />
                  <ModeSelect
                    label="Navigation Mode"
                    value={moveMode}
                    options={TOUR_MOVE_MODE_OPTIONS}
                    onChange={handleMoveModeChange}
                    icon={Footprints}
                    disabled={phase === 'starting'}
                  />
                  <button
                    type="button"
                    role="switch"
                    aria-checked={guideFollow}
                    disabled={phase === 'starting'}
                    onClick={() => handleGuideFollowChange(!guideFollow)}
                    className="
                      w-full flex items-center justify-between gap-3 px-3.5 py-2.5
                      rounded-xl bg-white/[0.04] hover:bg-white/[0.07]
                      border border-brand/25 transition-colors cursor-pointer
                      disabled:opacity-50
                    "
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-[#f5efe6]/90">
                      <Bird size={14} className="text-[#ffd9a8]" aria-hidden="true" />
                      <span>Pari Follows You</span>
                    </span>
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        guideFollow ? 'bg-brand' : 'bg-white/20'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          guideFollow ? 'translate-x-[18px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleStartTour}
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
                      <Loader2 size={18} className="animate-spin" aria-label="Loading" />
                      <span>Entering… {loadProgress.percent}%</span>
                    </>
                  ) : (
                    <>
                      <Compass size={17} />
                      <span>Enter Virtual Tour</span>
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
                  onClick={() => (session ? handleStartTour() : loadTourSession())}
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
