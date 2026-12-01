/**
 * CollectionItemCard — reusable card for The Heritage Collection grid
 * --------------------------------------------------------------------
 * Matches the Heritage Collection UI:
 *   - Top 4:3 image with optional floating badge (`UNESCO` or `NEW ARRIVAL`)
 *   - Serif title + location/artifact category icon
 *   - Muted `location • era` metadata line
 *   - Bottom action bar: `View in 3D` link + interactive favorite heart toggle
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Landmark, MapPin, Scan, Sparkles } from 'lucide-react'
import HeritageImage from '@/components/ui/HeritageImage'

const BADGE_STYLES = {
  unesco: 'bg-white/95 text-[#4a3525] shadow-sm',
  dark:   'bg-[#5c4028]/90 text-white shadow-sm',
}

const BADGE_POSITIONS = {
  'top-right': 'top-3 right-3',
  'top-left':  'top-3 left-3',
}

export default function CollectionItemCard({ item }) {
  const {
    id,
    title,
    location,
    era,
    category = 'site',
    badge,
    image,
    actionLabel = 'View in 3D',
    actionHref,
    cardHref,
    routeState,
  } = item

  const [favorited, setFavorited] = useState(false)

  const CategoryIcon = category === 'artifact' ? Landmark : MapPin
  const detailPath = actionHref || `/collection/${id}`
  const cardPath = cardHref || detailPath
  const isExternal = cardPath.startsWith('http')

  return (
    <article
      className="
        group flex flex-col overflow-hidden rounded-2xl
        bg-[#faf7f2] border border-brand/10
        shadow-[0_2px_16px_rgba(92,64,40,0.06)]
        transition-all duration-300
        hover:shadow-[0_10px_30px_rgba(92,64,40,0.12)] hover:-translate-y-0.5
      "
    >
      {/* ── Card Image (clickable) ── */}
      {isExternal ? (
        <a
          href={cardPath}
          className="relative aspect-[4/3] w-full overflow-hidden bg-cream-dark block"
          aria-label={`Open ${title}`}
        >
          <HeritageImage
            src={image}
            alt={`${title} — ${location}`}
            className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
            loading="lazy"
          />

          {badge?.label && (
            <span
              className={
                'absolute inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ' +
                'text-[10px] font-semibold uppercase tracking-wider backdrop-blur-sm ' +
                (BADGE_STYLES[badge.variant] ?? BADGE_STYLES.unesco) + ' ' +
                (BADGE_POSITIONS[badge.position] ?? BADGE_POSITIONS['top-right'])
              }
            >
              {badge.variant !== 'dark' && (
                <Sparkles size={11} className="text-brand" aria-hidden="true" />
              )}
              {badge.label}
            </span>
          )}
        </a>
      ) : (
        <Link
          to={cardPath}
          state={routeState}
          className="relative aspect-[4/3] w-full overflow-hidden bg-cream-dark block"
          aria-label={`Open ${title}`}
        >
          <HeritageImage
            src={image}
            alt={`${title} — ${location}`}
            className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
            loading="lazy"
          />

          {badge?.label && (
            <span
              className={
                'absolute inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ' +
                'text-[10px] font-semibold uppercase tracking-wider backdrop-blur-sm ' +
                (BADGE_STYLES[badge.variant] ?? BADGE_STYLES.unesco) + ' ' +
                (BADGE_POSITIONS[badge.position] ?? BADGE_POSITIONS['top-right'])
              }
            >
              {badge.variant !== 'dark' && (
                <Sparkles size={11} className="text-brand" aria-hidden="true" />
              )}
              {badge.label}
            </span>
          )}
        </Link>
      )}

      {/* ── Card Body ── */}
      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex items-start justify-between gap-3">
            {isExternal ? (
              <a href={cardPath} className="no-underline">
                <h2 className="font-serif text-[1.35rem] leading-snug text-[#5c4028] font-medium hover:text-brand transition-colors">
                  {title}
                </h2>
              </a>
            ) : (
              <Link to={cardPath} state={routeState} className="no-underline">
                <h2 className="font-serif text-[1.35rem] leading-snug text-[#5c4028] font-medium hover:text-brand transition-colors">
                  {title}
                </h2>
              </Link>
            )}
            <CategoryIcon
              size={18}
              strokeWidth={1.6}
              className="text-muted/80 shrink-0 mt-1"
              aria-hidden="true"
            />
          </div>

          <p className="text-xs text-muted mt-1">
            {[location, era].filter(Boolean).join(' • ')}
          </p>
        </div>

        {/* ── Bottom Actions ── */}
        <div className="flex items-center justify-between pt-5 mt-5 border-t border-brand/10">
          {detailPath.startsWith('http') ? (
            <a
              href={detailPath}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#5c4028] hover:text-brand transition-colors no-underline"
            >
              <span>{actionLabel}</span>
              <Scan size={14} strokeWidth={1.8} aria-hidden="true" />
            </a>
          ) : (
            <Link
              to={detailPath}
              state={routeState}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#5c4028] hover:text-brand transition-colors no-underline"
            >
              <span>{actionLabel}</span>
              <Scan size={14} strokeWidth={1.8} aria-hidden="true" />
            </Link>
          )}

          <button
            type="button"
            onClick={() => setFavorited((prev) => !prev)}
            aria-label={favorited ? `Remove ${title} from favorites` : `Save ${title} to favorites`}
            aria-pressed={favorited}
            className={
              'w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ' +
              'border border-brand/10 ' +
              (favorited
                ? 'bg-brand/15 text-brand'
                : 'bg-cream-dark/70 text-muted hover:text-brand hover:bg-brand/10')
            }
          >
            <Heart
              size={15}
              strokeWidth={1.75}
              fill={favorited ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </article>
  )
}
