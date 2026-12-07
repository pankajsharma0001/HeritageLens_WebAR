/**
 * PigeonGuidePanel — Modern Spatial Thought-Bubble UI for Pari
 * ============================================================
 * Renders a translucent frosted-glass thought bubble that floats directly
 * above Pari in 3D screen-space (with cascading glass thought-dots pointing
 * down toward Pari's head), animates a brief thinking wave, and slowly types
 * out Pari's words character-by-character with natural punctuation pauses.
 *
 * Paired with a sleek, minimal floating glass command pill at the bottom-right
 * for asking questions, tossing grains, starting quizzes, or flying to the next
 * viewpoint — zero clunky chatbox chrome or native scrollbars.
 */

import { useEffect, useRef, useState } from 'react'
import {
  Bird,
  ChevronRight,
  Compass,
  Mic,
  MicOff,
  Navigation,
  Pin,
  PinOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Wheat,
  X,
} from 'lucide-react'

import { guideApi } from '@/services/api'
import {
  GUIDE_PROFILE,
  GuideBrain,
  WAYPOINT_STORIES,
} from '@/tour/guide-brain'
import { getPreference, setPreference } from '@/utils/preferences'
import { assetUrl } from '@/utils/assetUrl'

const HOTSPOT_PHOTOS = {
  garuda: assetUrl('/assets/photos/krishna-mandir/hotspot-garuda.jpg'),
  shrine: assetUrl('/assets/photos/krishna-mandir/hotspot-shrine.jpg'),
  mahabharata: assetUrl('/assets/photos/krishna-mandir/hotspot-mahabharata.jpg'),
  ramayana: assetUrl('/assets/photos/krishna-mandir/hotspot-ramayana.jpg'),
  pinnacles: assetUrl('/assets/photos/krishna-mandir/hotspot-pinnacles.jpg'),
}

let nextThoughtId = 1
const VALID_LANGS = ['en', 'ne']

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function speakText(text, lang = 'en') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const clean = String(text)
      .replace(/[*•→]/g, ' ')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!clean) return
    const utter = new SpeechSynthesisUtterance(clean)
    utter.lang = lang === 'ne' ? 'ne-NP' : 'en-US'
    utter.rate = 1.0
    utter.pitch = 1.08
    window.speechSynthesis.speak(utter)
  } catch {
    // Optional browser TTS
  }
}

export default function PigeonGuidePanel({
  controllerRef,
  weatherMode,
  waypointIndex,
  tapSignal,
  hotspotSignal,
  guideFollow = true,
  onGuideFollowChange,
  onWeatherChange,
  onMoveModeChange,
}) {
  const [brain] = useState(() => new GuideBrain())

  const [bubbleVisible, setBubbleVisible] = useState(true)
  const [dockExpanded, setDockExpanded] = useState(true)
  const [voiceOn, setVoiceOn] = useState(() => Boolean(getPreference('guide.voiceOn', false)))
  const [lang, setLang] = useState(() => getPreference('guide.lang', 'en', VALID_LANGS))
  const [listening, setListening] = useState(false)
  const [speechSupported] = useState(() => Boolean(getSpeechRecognitionCtor()))
  const [input, setInput] = useState('')

  // Current thought bubble payload
  const [thought, setThought] = useState(() => ({
    id: nextThoughtId++,
    fullText: getPreference('guide.lang', 'en', VALID_LANGS) === 'ne'
      ? GUIDE_PROFILE.greetingNe
      : GUIDE_PROFILE.greeting,
    followUps: ['Tell me about this spot', 'Show me a full day in Patan', 'Quiz me!'],
    quizOptions: null,
    quizAnswered: false,
    photo: null,
    skipThinking: true,
  }))

  // Thinking wave → smooth typewriter state
  const [isThinking, setIsThinking] = useState(false)
  const [typedLen, setTypedLen] = useState(0)

  // Direct DOM refs for 60 FPS 3D-tracked bubble positioning (zero React re-renders)
  const bubbleWrapRef = useRef(null)
  const bubbleCardRef = useRef(null)
  const tailWrapRef = useRef(null)
  const cardSizeRef = useRef({ w: 300, h: 140 })
  const smoothPosRef = useRef({ x: 0, y: 0, init: false })
  const skipTypeRef = useRef(false)
  const lastTapSignalRef = useRef(tapSignal)
  const lastHotspotSeqRef = useRef(hotspotSignal?.seq || 0)
  const recognitionRef = useRef(null)
  const askSeqRef = useRef(0)

  const isTyping = !isThinking && typedLen < thought.fullText.length
  const visibleText = isThinking ? '' : thought.fullText.slice(0, typedLen)

  // 0. Measure bubble dimensions via ResizeObserver (zero 60 FPS offsetWidth/offsetHeight reads!)
  useEffect(() => {
    const el = bubbleCardRef.current
    if (!bubbleVisible || !el) return
    const sync = () => {
      cardSizeRef.current.w = el.offsetWidth || 300
      cardSizeRef.current.h = el.offsetHeight || 140
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [bubbleVisible])

  // 1. Register 60 FPS 3D-to-2D head anchor listener on Pari
  useEffect(() => {
    const ctrl = controllerRef.current
    if (!ctrl?.setGuideAnchorListener) return

    ctrl.setGuideAnchorListener((anchor) => {
      const wrap = bubbleWrapRef.current
      if (!wrap) return

      if (!anchor.visible) {
        wrap.style.opacity = '0'
        wrap.style.pointerEvents = 'none'
        return
      }
      wrap.style.opacity = '1'

      const cardW = cardSizeRef.current.w
      const cardH = cardSizeRef.current.h
      const margin = 14
      const topSafe = 68
      const bottomSafe = 152 // stay cleanly above bottom controls & dock

      let targetX
      let targetY
      let tailOffsetX = 0
      let showTail

      if (anchor.onScreen) {
        // Position bubble centered directly above Pari's head with room for thought dots
        const rawX = anchor.x - cardW * 0.5
        const rawY = anchor.y - cardH - 36

        targetX = Math.max(margin, Math.min(anchor.width - cardW - margin, rawX))
        targetY = Math.max(topSafe, Math.min(anchor.height - cardH - bottomSafe, rawY))

        // Aim the cascading thought dots directly toward Pari's head X coordinate
        const bubbleCenterX = targetX + cardW * 0.5
        tailOffsetX = Math.max(-cardW * 0.34, Math.min(cardW * 0.34, anchor.x - bubbleCenterX))
        showTail = targetY + cardH + 20 < anchor.y + 40
      } else {
        // Pari is temporarily behind/off camera → gracefully dock near lower-right above command pill
        targetX = Math.max(margin, anchor.width - cardW - margin)
        targetY = Math.max(topSafe, anchor.height - cardH - bottomSafe)
        showTail = false
      }

      const sp = smoothPosRef.current
      if (!sp.init) {
        sp.x = targetX
        sp.y = targetY
        sp.init = true
      } else {
        // Smooth exponential screen-space glide so bubble never jitters as Pari bobs
        sp.x += (targetX - sp.x) * 0.18
        sp.y += (targetY - sp.y) * 0.18
      }

      wrap.style.transform = `translate3d(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px, 0)`

      const tail = tailWrapRef.current
      if (tail) {
        tail.style.opacity = showTail ? '1' : '0'
        tail.style.transform = `translate3d(${tailOffsetX.toFixed(1)}px, 0, 0)`
      }
    })

    return () => {
      ctrl.setGuideAnchorListener(null)
    }
  }, [controllerRef])

  // 2. Thinking dots → slow expressive typewriter animation whenever `thought.id` changes
  useEffect(() => {
    if (!bubbleVisible) return
    let cancelled = false
    let timerId = null
    skipTypeRef.current = false
    smoothPosRef.current.init = false

    const full = thought.fullText || ''
    let idx = 0

    const stepType = () => {
      if (cancelled || skipTypeRef.current) return
      idx++
      setTypedLen((cur) => Math.max(cur, idx))
      if (idx >= full.length) return

      const ch = full[idx - 1]
      // Natural storytelling cadence: slight breath pause at punctuation
      let delay = 22
      if (ch === '.' || ch === '!' || ch === '?') delay = 140
      else if (ch === ',' || ch === '—' || ch === ':' || ch === ';') delay = 70
      else if (ch === '\n') delay = 160
      timerId = window.setTimeout(stepType, delay)
    }

    if (thought.skipThinking) {
      queueMicrotask(() => {
        if (cancelled) return
        setIsThinking(false)
        setTypedLen(0)
        timerId = window.setTimeout(stepType, 160)
      })
    } else {
      queueMicrotask(() => {
        if (cancelled) return
        setIsThinking(true)
        setTypedLen(0)
        timerId = window.setTimeout(() => {
          if (cancelled) return
          setIsThinking(false)
          timerId = window.setTimeout(stepType, 60)
        }, 440)
      })
    }

    return () => {
      cancelled = true
      if (timerId) window.clearTimeout(timerId)
    }
  }, [thought.id, thought.fullText, thought.skipThinking, bubbleVisible])

  // 3. Cancel browser TTS & STT on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop() } catch { /* ignore */ }
        recognitionRef.current = null
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel() } catch { /* ignore */ }
      }
    }
  }, [])

  // 4. React whenever the user clicks/taps Pari directly in 3D
  useEffect(() => {
    if (tapSignal === lastTapSignalRef.current) return
    lastTapSignalRef.current = tapSignal
    const reply = brain.getPetResponse({ waypointIndex, weatherMode, lang })
    queueMicrotask(() => {
      setBubbleVisible(true)
      setThought({
        id: nextThoughtId++,
        fullText: reply.text,
        followUps: reply.followUps || [],
        quizOptions: reply.quizOptions || null,
        quizAnswered: false,
        skipThinking: false,
      })
      if (voiceOn) speakText(reply.text, lang)
    })
  }, [tapSignal, waypointIndex, weatherMode, voiceOn, lang, brain])

  // 5. React whenever the user clicks a 3D golden hotspot directly on Krishna Mandir
  useEffect(() => {
    if (!hotspotSignal?.seq || hotspotSignal.seq === lastHotspotSeqRef.current) return
    lastHotspotSeqRef.current = hotspotSignal.seq
    const reply = brain.reply(hotspotSignal.query, { waypointIndex, weatherMode, lang })
    queueMicrotask(() => {
      setBubbleVisible(true)
      setThought({
        id: nextThoughtId++,
        fullText: reply.text,
        followUps: reply.followUps || [],
        quizOptions: null,
        quizAnswered: false,
        photo: HOTSPOT_PHOTOS[hotspotSignal.id] || null,
        skipThinking: false,
      })
      if (voiceOn) speakText(reply.text, lang)
    })
  }, [hotspotSignal, waypointIndex, weatherMode, voiceOn, lang, brain])

  function applyGuideAction(reply) {
    const ctrl = controllerRef.current
    if (ctrl && reply.mood) {
      ctrl.guideReact(reply.mood)
    }
    const act = reply.action
    if (!act) return
    if (act.type === 'feed') ctrl?.guideFeed()
    else if (act.type === 'come') ctrl?.guideCome()
    else if (act.type === 'follow') {
      if (onGuideFollowChange) onGuideFollowChange(Boolean(act.enabled))
      else ctrl?.guideSetFollow(Boolean(act.enabled))
    }
    else if (act.type === 'goto') ctrl?.goToWaypoint(act.index)
    else if (act.type === 'hotspot' && act.id) ctrl?.focusHotspot(act.id)
    else if (act.type === 'timelapse') ctrl?.startDayTimelapse(act.durationSec || 15)
    else if (act.type === 'weather' && act.mode) onWeatherChange?.(act.mode)
    else if (act.type === 'moveMode' && act.mode) onMoveModeChange?.(act.mode)
  }

  function showPariReply(reply, activeLang = lang) {
    const hotspotId = reply.action?.type === 'hotspot' ? reply.action.id : null
    setBubbleVisible(true)
    setThought({
      id: nextThoughtId++,
      fullText: reply.text,
      followUps: reply.followUps || [],
      quizOptions: reply.quizOptions || null,
      quizAnswered: false,
      photo: hotspotId ? (HOTSPOT_PHOTOS[hotspotId] || null) : null,
      skipThinking: false,
    })
    applyGuideAction(reply)
    if (voiceOn) speakText(reply.text, activeLang)
  }

  async function handleSend(rawText, activeLang = lang) {
    const text = String(rawText ?? input).trim()
    if (!text) return
    setInput('')

    const localReply = brain.reply(text, { waypointIndex, weatherMode, lang: activeLang })
    const isDirectCommand = Boolean(
      localReply.quizOptions
      || (localReply.action && localReply.action.type !== 'hotspot'),
    )
    if (isDirectCommand) {
      showPariReply(localReply, activeLang)
      return
    }

    // Try grounded backend RAG (/api/guide/ask) with instant offline fallback to GuideBrain
    const seq = ++askSeqRef.current
    setBubbleVisible(true)
    setIsThinking(true)
    try {
      const rag = await guideApi.ask({
        query: text,
        lang: activeLang,
        waypointIndex,
        weatherMode,
      })
      if (seq !== askSeqRef.current) return
      if (rag?.matched && rag.text) {
        const hotspotId = rag.hotspot || (localReply.action?.type === 'hotspot' ? localReply.action.id : null)
        showPariReply({
          text: rag.text,
          mood: localReply.mood || 'talk',
          action: hotspotId ? { type: 'hotspot', id: hotspotId } : localReply.action,
          followUps: localReply.followUps || ['Tell me about this spot', 'Guide me to next stop →', 'Quiz me!'],
        }, activeLang)
        return
      }
    } catch {
      // Offline / backend timeout → fall back cleanly to local GuideBrain
    }
    if (seq !== askSeqRef.current) return
    showPariReply(localReply, activeLang)
  }

  function handleFormSubmit(e) {
    e.preventDefault()
    handleSend(input)
  }

  function handleNextStop() {
    const nextIdx = (waypointIndex + 1) % WAYPOINT_STORIES.length
    const stopName = WAYPOINT_STORIES[nextIdx]?.name || 'next stop'
    const story = brain.getWaypointStory(nextIdx)
    showPariReply({
      ...story,
      text: `Follow my wings to ${stopName}! 🪽\n\n${story.text}`,
      action: { type: 'goto', index: nextIdx },
    })
  }

  function handleFeed() {
    showPariReply(brain.getFeedResponse())
  }

  function handleQuiz() {
    showPariReply(brain.startQuiz())
  }

  function handleCallPari() {
    controllerRef.current?.guideCome()
    showPariReply({
      text: 'On my wings! *swoosh* Swooping right over to perch beside you!',
      mood: 'happy',
      followUps: ['Tell me about this spot', 'Show me a full day in Patan', 'Quiz me!'],
    })
  }

  function handleQuizAnswer(optionIdx) {
    setThought((prev) => ({ ...prev, quizAnswered: true }))
    const reply = brain.answerQuiz(optionIdx)
    showPariReply(reply)
  }

  function handleToggleFollow() {
    const next = !guideFollow
    onGuideFollowChange?.(next)
    if (!onGuideFollowChange) {
      controllerRef.current?.guideSetFollow(next)
    }
    showPariReply({
      text: next
        ? (lang === 'ne'
            ? 'म अब तपाईंको साथ-साथै उडेर हिँड्नेछु!'
            : 'I will follow alongside you as you explore Patan!')
        : (lang === 'ne'
            ? 'ठीक छ, म यहीँ बसेर पर्खनेछु। चाहिएमा "Call" थिच्नुहोस्!'
            : 'Okay, I will stay put here while you explore freely. Tap "Call" anytime to summon me!'),
      mood: 'happy',
      followUps: next
        ? ['Tell me about this spot', 'Guide me to next stop →']
        : ['Come to me', 'Tell me about this spot'],
    })
  }

  function handleToggleVoice() {
    const next = !voiceOn
    setVoiceOn(next)
    setPreference('guide.voiceOn', next)
    if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel() } catch { /* ignore */ }
    } else if (next && thought.fullText) {
      speakText(thought.fullText, lang)
    }
  }

  function handleToggleLang() {
    const next = lang === 'en' ? 'ne' : 'en'
    setLang(next)
    setPreference('guide.lang', next)
    showPariReply({
      text: next === 'ne' ? GUIDE_PROFILE.greetingNe : GUIDE_PROFILE.greeting,
      mood: 'happy',
      followUps: ['Tell me the history', 'What is inside the 3 floors?', 'Tell me about the stone carvings'],
    }, next)
  }

  function handleToggleMic() {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) return
    if (listening && recognitionRef.current) {
      try { recognitionRef.current.stop() } catch { /* ignore */ }
      setListening(false)
      return
    }
    try {
      const rec = new Ctor()
      rec.lang = lang === 'ne' ? 'ne-NP' : 'en-US'
      rec.interimResults = false
      rec.maxAlternatives = 1
      rec.onresult = (evt) => {
        const transcript = evt.results?.[0]?.[0]?.transcript?.trim()
        if (transcript) {
          handleSend(transcript, lang)
        }
      }
      rec.onerror = () => setListening(false)
      rec.onend = () => {
        setListening(false)
        recognitionRef.current = null
      }
      recognitionRef.current = rec
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
    }
  }

  function handleFastForwardTyping() {
    if (isTyping) {
      skipTypeRef.current = true
      setTypedLen(thought.fullText.length)
    }
  }

  const finishedTyping = !isThinking && typedLen >= thought.fullText.length

  return (
    <>
      {/* ── 1. Spatial 3D-Tracked Thought Cloud Floating Above Pari ── */}
      {bubbleVisible && (
        <div
          ref={bubbleWrapRef}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            zIndex: 32,
            willChange: 'transform, opacity',
            transform: 'translate3d(24px, 96px, 0)',
            transition: 'opacity 220ms ease',
          }}
          className="pointer-events-none select-text"
        >
          <div
            ref={bubbleCardRef}
            className="
              pointer-events-auto relative w-[min(21.5rem,calc(100vw-1.75rem))]
              rounded-[26px] px-4 py-3.5
              bg-[#120e0b]/78 backdrop-blur-xl
              border border-[#ffd9a8]/30
              text-[#f7f1e8]
              shadow-[inset_0_1px_0_rgba(255,235,200,0.22),0_20px_50px_rgba(0,0,0,0.55),0_0_28px_rgba(255,196,108,0.12)]
            "
          >
            {/* Clean top bar: Pari identity + voice/close */}
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-br from-[#f3b659] to-[#a85b18] text-[#140e09] shadow-sm shrink-0">
                  <Bird size={13} strokeWidth={2.4} />
                </span>
                <span className="font-serif text-xs font-semibold tracking-wide text-[#ffd9a8]">
                  {GUIDE_PROFILE.name}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleLang}
                  aria-label="Language"
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-white/8 hover:bg-[#ffd9a8]/20 text-[#ffd9a8] transition-colors cursor-pointer"
                >
                  {lang === 'ne' ? 'ने' : 'EN'}
                </button>
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  aria-label={voiceOn ? 'Mute narration' : 'Speak aloud'}
                  className={`p-1 rounded-full transition-colors cursor-pointer ${
                    voiceOn
                      ? 'bg-[#ffd9a8]/20 text-[#ffd9a8]'
                      : 'text-[#f5efe6]/50 hover:text-[#ffd9a8] hover:bg-white/10'
                  }`}
                >
                  {voiceOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() => setBubbleVisible(false)}
                  aria-label="Close"
                  className="p-1 rounded-full text-[#f5efe6]/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* Real on-site Patan architectural photo when inspecting a hotspot */}
            {!isThinking && thought.photo && (
              <div className="mb-2.5 overflow-hidden rounded-2xl border border-[#ffd9a8]/25 bg-black/40">
                <img
                  src={thought.photo}
                  alt="Krishna Mandir"
                  loading="lazy"
                  className="w-full h-28 object-cover object-center block"
                />
              </div>
            )}

            {/* Animated Thinking Wave OR Slow Typewriter Speech */}
            <div
              onClick={handleFastForwardTyping}
              className={`min-h-[2.4rem] text-[12.5px] leading-[1.55] text-[#f7f1e8]/95 whitespace-pre-line ${
                isTyping ? 'cursor-pointer' : ''
              }`}
            >
              {isThinking ? (
                <div className="flex items-center gap-1.5 py-2.5" aria-label="Thinking">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#ffd9a8] animate-bounce [animation-delay:-0.28s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#ffd9a8] animate-bounce [animation-delay:-0.14s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#ffd9a8] animate-bounce" />
                </div>
              ) : (
                <>
                  {visibleText}
                  {isTyping && (
                    <span className="inline-block w-[2px] h-[13px] ml-0.5 align-middle rounded-full bg-[#ffd9a8] animate-pulse" />
                  )}
                </>
              )}
            </div>

            {/* Interactive Quiz Choices (fade in once question finishes typing) */}
            {finishedTyping && thought.quizOptions && !thought.quizAnswered && (
              <div className="mt-2.5 flex flex-col gap-1.5">
                {thought.quizOptions.map((opt, idx) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleQuizAnswer(idx)}
                    className="
                      text-left px-3 py-1.5 rounded-full text-[11.5px] font-medium
                      bg-[#ffd9a8]/12 hover:bg-[#ffd9a8]/25 text-[#ffd9a8]
                      border border-[#ffd9a8]/35 transition-all active:scale-[0.99] cursor-pointer
                    "
                  >
                    <span className="opacity-70 mr-1.5">{String.fromCharCode(65 + idx)}.</span>
                    {opt}
                  </button>
                ))}
              </div>
            )}

            {/* Follow-up Suggestion Pills (fade in smoothly after typing completes) */}
            {finishedTyping && !thought.quizOptions && thought.followUps?.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                {thought.followUps.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleSend(chip)}
                    className="
                      px-2.5 py-1 rounded-full text-[11px] font-medium
                      bg-white/[0.07] hover:bg-[#ffd9a8]/22 text-[#ffd9a8]/95
                      border border-[#ffd9a8]/25 transition-all active:scale-[0.98] cursor-pointer
                    "
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Cascading Frosted-Glass Thought-Bubble Dots pointing toward Pari's head */}
          <div
            ref={tailWrapRef}
            className="flex flex-col items-center mt-1.5 gap-1 transition-opacity duration-200"
            style={{ willChange: 'transform, opacity' }}
          >
            <span className="w-3.5 h-3.5 rounded-full bg-[#120e0b]/78 backdrop-blur-md border border-[#ffd9a8]/35 shadow-md" />
            <span className="w-2.5 h-2.5 -ml-2 rounded-full bg-[#120e0b]/72 backdrop-blur-md border border-[#ffd9a8]/30 shadow-sm" />
            <span className="w-1.5 h-1.5 -ml-3.5 rounded-full bg-[#ffd9a8]/75 shadow-[0_0_8px_rgba(255,217,168,0.65)]" />
          </div>
        </div>
      )}

      {/* ── 2. Sleek Minimal Floating Glass Command Pill (Bottom-Right) ── */}
      <div
        className="fixed right-3 bottom-20 sm:right-4 sm:bottom-5 z-30 flex flex-col items-end gap-2 pointer-events-none"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {dockExpanded ? (
          <div className="pointer-events-auto flex flex-col items-end gap-1.5 max-w-[calc(100vw-1.5rem)]">
            {/* Compact floating glass quick-action pills */}
            <div className="flex flex-wrap justify-end gap-1.5">
              <button
                type="button"
                onClick={handleFeed}
                className="
                  inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium
                  bg-[#120e0b]/75 hover:bg-[#1f1710]/90 text-[#ffd9a8]
                  border border-[#ffd9a8]/30 backdrop-blur-xl shadow-lg
                  transition-all active:scale-95 cursor-pointer
                "
              >
                <Wheat size={12} />
                <span>Feed</span>
              </button>
              <button
                type="button"
                onClick={handleNextStop}
                className="
                  inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold
                  bg-gradient-to-b from-brand to-brand-deep text-white
                  shadow-[0_6px_18px_rgba(200,114,46,0.4)] hover:brightness-110
                  transition-all active:scale-95 cursor-pointer
                "
              >
                <Compass size={12} />
                <span>Next Stop</span>
                <ChevronRight size={12} />
              </button>
              <button
                type="button"
                onClick={handleQuiz}
                className="
                  inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium
                  bg-[#120e0b]/75 hover:bg-[#1f1710]/90 text-[#f5efe6]/90
                  border border-white/15 backdrop-blur-xl shadow-lg
                  transition-all active:scale-95 cursor-pointer
                "
              >
                <Sparkles size={12} className="text-[#ffd9a8]" />
                <span>Quiz</span>
              </button>
              <button
                type="button"
                onClick={handleToggleFollow}
                aria-pressed={guideFollow}
                title={guideFollow ? 'Pari follows you in real time (click to stay put)' : 'Pari is staying put (click to follow you)'}
                className={`
                  inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium
                  backdrop-blur-xl shadow-lg transition-all active:scale-95 cursor-pointer border
                  ${guideFollow
                    ? 'bg-[#120e0b]/75 hover:bg-[#1f1710]/90 text-[#ffd9a8] border-[#ffd9a8]/40'
                    : 'bg-[#120e0b]/75 hover:bg-[#1f1710]/90 text-[#f5efe6]/70 border-white/15'
                  }
                `}
              >
                {guideFollow ? <PinOff size={12} /> : <Pin size={12} />}
                <span>{guideFollow ? 'Follow' : 'Stay'}</span>
              </button>
              <button
                type="button"
                onClick={handleCallPari}
                title="Call Pari over to you"
                className="
                  inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium
                  bg-[#120e0b]/75 hover:bg-[#1f1710]/90 text-[#f5efe6]/85
                  border border-white/15 backdrop-blur-xl shadow-lg
                  transition-all active:scale-95 cursor-pointer
                "
              >
                <Navigation size={12} className="text-[#ffd9a8]" />
                <span>Call</span>
              </button>
            </div>

            {/* Spotlight-style rounded frosted-glass ask pill */}
            <form
              onSubmit={handleFormSubmit}
              className="
                flex items-center gap-1.5 pl-2 pr-1.5 py-1.5 w-[min(21rem,calc(100vw-1.5rem))]
                rounded-full bg-[#120e0b]/80 backdrop-blur-xl
                border border-[#ffd9a8]/35
                shadow-[0_12px_32px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,235,200,0.16)]
              "
            >
              <button
                type="button"
                onClick={() => {
                  if (!bubbleVisible) setBubbleVisible(true)
                  else setDockExpanded(false)
                }}
                title={bubbleVisible ? 'Minimize Pari bar' : 'Show Pari thought bubble'}
                className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-[#f3b659] to-[#a85b18] text-[#140e09] shrink-0 hover:brightness-110 transition-all cursor-pointer"
              >
                <Bird size={16} strokeWidth={2.3} />
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder={lang === 'ne' ? 'परीलाई सोध्नुहोस्…' : 'Ask Pari…'}
                className="
                  flex-1 min-w-0 bg-transparent px-1.5 py-1 text-xs
                  text-[#f7f1e8] placeholder:text-[#f5efe6]/45
                  focus:outline-none
                "
              />

              {speechSupported && (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-label={listening ? 'Stop voice input' : 'Voice input'}
                  className={`flex items-center justify-center w-8 h-8 rounded-full transition-all shrink-0 cursor-pointer ${
                    listening
                      ? 'bg-red-500/85 text-white animate-pulse'
                      : 'text-[#ffd9a8]/80 hover:text-[#ffd9a8] hover:bg-white/10'
                  }`}
                >
                  {listening ? <MicOff size={14} /> : <Mic size={14} />}
                </button>
              )}

              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Ask Pari"
                className="
                  flex items-center justify-center w-8 h-8 rounded-full
                  bg-brand text-white hover:brightness-110
                  disabled:opacity-35 disabled:cursor-not-allowed
                  transition-all active:scale-95 shrink-0 cursor-pointer
                "
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDockExpanded(true)
              setBubbleVisible(true)
            }}
            className="
              pointer-events-auto inline-flex items-center gap-2 pl-2 pr-3.5 py-2 rounded-full
              bg-[#120e0b]/80 hover:bg-[#1e160f]/92 text-[#ffd9a8]
              border border-[#ffd9a8]/40 backdrop-blur-xl
              shadow-[0_10px_28px_rgba(0,0,0,0.55)] transition-all active:scale-95 cursor-pointer
            "
          >
            <span className="flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-[#f3b659] to-[#a85b18] text-[#140e09]">
              <Bird size={15} strokeWidth={2.3} />
            </span>
            <span className="text-xs font-semibold">Ask Pari</span>
          </button>
        )}
      </div>
    </>
  )
}
