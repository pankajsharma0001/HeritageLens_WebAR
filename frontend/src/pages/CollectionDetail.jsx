/**
 * CollectionDetail — split-screen heritage artifact/temple detail page
 * ----------------------------------------------------------------------
 * Renders any item from `src/data/collections.js` by `:id` route param.
 * Left:  Full-bleed visual showcase with floating camera/compass controls.
 * Right: Scrollable historical & cultural panel + sticky "Start AR" & Share bar.
 */

import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Crown,
  Loader2,
  Scan,
  Share2,
} from 'lucide-react'

import HeritageImage from '@/components/ui/HeritageImage'
import { useToast } from '@/components/ui/Toast'
import { getCollectionById } from '@/data/collections'
import { arApi } from '@/services/api'

/** Self-explanatory icon + value metadata pill (no secondary micro-label) */
function MetaPill({ icon: Icon, value }) {
  if (!value) return null
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-white/80 border border-brand/10 px-4 py-3 shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
      <Icon size={15} className="text-brand shrink-0" aria-hidden="true" />
      <p className="font-serif text-sm sm:text-[0.95rem] font-medium text-ink leading-snug">
        {value}
      </p>
    </div>
  )
}

/** Copy text to clipboard with fallback for non-secure contexts */
async function copyUrlToClipboard(url) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url)
    return
  }
  const textarea = document.createElement('textarea')
  textarea.value = url
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  document.body.removeChild(textarea)
}

export default function CollectionDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [startingAr, setStartingAr] = useState(false)
  const [activePhotoIdx, setActivePhotoIdx] = useState(0)
  const item = getCollectionById(id)

  if (!item) {
    return (
      <main className="min-h-screen bg-cream pt-28 pb-20 px-6 text-center">
        <div className="max-w-md mx-auto">
          <h1 className="font-serif text-3xl text-ink mb-6">Artifact Not Found</h1>
          <Link
            to="/collection"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#6e472b] text-white text-sm font-medium no-underline hover:bg-[#583821] transition-colors"
          >
            <ArrowLeft size={16} />
            Back to Collection
          </Link>
        </div>
      </main>
    )
  }

  const displayTitle = item.detailTitle || item.title
  const gallery = item.gallery?.length ? item.gallery : [item.image]
  const activeImage = gallery[activePhotoIdx] || item.image

  /** Connect to backend AR API (/api/config + /api/weather) and launch AR */
  async function handleStartAR() {
    if (startingAr) return
    setStartingAr(true)
    try {
      const arSession = await arApi.getSessionData()
      navigate('/ar', {
        state: {
          itemId: item.id,
          title: displayTitle,
          arSession,
        },
      })
    } catch (err) {
      console.error('[Start AR]', err)
      showToast(
        'Could not connect to the AR backend. Make sure the backend server is running.',
        'error',
      )
    } finally {
      setStartingAr(false)
    }
  }

  /** Copy current page URL and display confirmation toast */
  async function handleShare() {
    try {
      await copyUrlToClipboard(window.location.href)
      showToast('Link copied! Share this heritage site URL with others.', 'success')
    } catch {
      showToast('Unable to copy link. Please copy the URL from your browser.', 'error')
    }
  }

  return (
    <main className="pt-14 bg-cream min-h-screen lg:min-h-0">
      <div className="grid grid-cols-1 lg:grid-cols-12 lg:h-[calc(100vh-3.5rem)] lg:overflow-hidden">

        {/* ── Left Visual Showcase (static on desktop, never scrolls) ── */}
        <section
          aria-label={`${displayTitle} visual preview`}
          className="relative lg:col-span-7 min-h-[340px] sm:min-h-[440px] lg:min-h-0 lg:h-full overflow-hidden bg-[#1a0f0a]"
        >
          <HeritageImage
            src={activeImage}
            alt={displayTitle}
            className="absolute inset-0 w-full h-full object-cover object-center transition-all duration-300"
          />

          {/* Subtle top-left Back button */}
          <Link
            to="/collection"
            className="
              absolute top-4 left-4 z-10 inline-flex items-center gap-1.5
              px-3.5 py-1.5 rounded-full text-xs font-medium
              bg-black/45 text-white backdrop-blur-md border border-white/15
              hover:bg-black/65 transition-colors no-underline
            "
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Collection
          </Link>

          {/* Real on-site Patan photo switcher strip */}
          {gallery.length > 1 && (
            <div className="absolute bottom-4 left-4 right-4 z-10 flex items-center justify-center gap-2 overflow-x-auto pb-1">
              {gallery.map((src, idx) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setActivePhotoIdx(idx)}
                  aria-label={`${displayTitle} ${idx + 1}`}
                  className={`relative w-12 h-9 sm:w-14 sm:h-10 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                    idx === activePhotoIdx
                      ? 'border-[#ffd9a8] scale-105 shadow-lg'
                      : 'border-white/30 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={src} alt="" className="w-full h-full object-cover block" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* ── Right Information Panel (only this panel scrolls) ── */}
        <section
          aria-label={`${displayTitle} historical details`}
          className="lg:col-span-5 lg:h-full lg:min-h-0 flex flex-col justify-between bg-[#f5efe6] border-l border-brand/10"
        >
          {/* Scrollable content */}
          <div className="flex-1 overflow-y-auto px-6 py-7 sm:px-8 sm:py-8">

            {/* Title */}
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight leading-tight mb-5">
              {displayTitle}
            </h1>

            {/* Era / Patron pills */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MetaPill icon={Calendar} value={item.era} />
              <MetaPill icon={Crown} value={item.builtBy} />
            </div>

            {/* Ornament divider */}
            <div className="flex items-center gap-3 my-6" aria-hidden="true">
              <span className="flex-1 h-px bg-brand/15" />
              <span className="w-4 h-4 rounded-full border border-brand/30 flex items-center justify-center">
                <span className="w-1 h-1 rounded-full bg-brand/60" />
              </span>
              <span className="flex-1 h-px bg-brand/15" />
            </div>

            {/* Historical Summary */}
            {item.historicalSummary?.length > 0 && (
              <div className="mb-6">
                <h2 className="font-serif text-lg font-semibold text-ink mb-3">
                  Historical Summary
                </h2>
                <div className="space-y-3.5 text-sm text-[#4f4238] leading-relaxed">
                  {item.historicalSummary.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </div>
            )}

            {/* Cultural Significance callout */}
            {item.culturalSignificance && (
              <div className="rounded-xl bg-[#ede4d8]/75 border border-brand/15 p-5">
                <div className="flex items-center gap-2 text-[#5c4028] mb-3">
                  <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
                  <h3 className="font-serif text-sm font-semibold">
                    Cultural Significance
                  </h3>
                </div>

                {item.culturalSignificance.quote && (
                  <blockquote className="m-0 mb-3 pl-3 border-l-2 border-brand/45 font-serif italic text-[0.9rem] text-[#4a382b] leading-relaxed">
                    &ldquo;{item.culturalSignificance.quote}&rdquo;
                  </blockquote>
                )}

                {item.culturalSignificance.description && (
                  <p className="text-xs sm:text-[0.82rem] text-[#5e4f44] leading-relaxed">
                    {item.culturalSignificance.description}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ── Sticky Bottom Bar: Start AR + Share ── */}
          <div className="sticky bottom-0 z-10 bg-white/85 backdrop-blur-md border-t border-brand/10 px-6 py-4 sm:px-8 flex items-center gap-3">
            <button
              type="button"
              onClick={handleStartAR}
              disabled={startingAr}
              className="
                flex-1 inline-flex items-center justify-center gap-2.5
                py-3.5 px-6 rounded-full font-semibold text-sm text-white
                bg-[#6e472b] hover:bg-[#583821] active:scale-[0.99]
                shadow-[0_6px_18px_rgba(110,71,43,0.28)]
                transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait
              "
            >
              {startingAr ? (
                <>
                  <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                  <span>Connecting AR…</span>
                </>
              ) : (
                <>
                  <Scan size={17} aria-hidden="true" />
                  <span>Start AR</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Share page link"
              title="Copy link to share"
              className="
                w-12 h-12 rounded-full shrink-0 flex items-center justify-center
                bg-white border border-brand/20 text-[#5c4028]
                hover:border-brand hover:text-brand active:scale-95
                transition-all cursor-pointer shadow-sm
              "
            >
              <Share2 size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}
