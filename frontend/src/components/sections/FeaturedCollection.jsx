/**
 * FeaturedCollection — masonry-style collection grid
 * ----------------------------------------------------
 * Layout (matches design mockup):
 *   - One large card on the left  (~60 % width)   — featured artifact
 *   - Two smaller cards stacked on the right (~40 % width)
 *
 * Each card is an image with a dark gradient overlay + text at the bottom.
 * The large card has a "Featured Artifact" badge.
 */

import { Link } from 'react-router-dom'
import Badge from '@/components/ui/Badge'
import HeritageImage from '@/components/ui/HeritageImage'
import { COLLECTION_ITEMS } from '@/utils/constants'

/** Individual collection card */
function CollectionCard({ item, className = '' }) {
  const { badge, title, excerpt, imageUrl, href } = item

  return (
    <Link
      to={href}
      className={
        'group relative min-h-0 overflow-hidden rounded-2xl block no-underline ' +
        'focus-visible:outline-2 focus-visible:outline-brand ' +
        className
      }
      aria-label={title}
    >
      {/* Background image (absolute so intrinsic image height never overflows grid tracks) */}
      <HeritageImage
        src={imageUrl}
        alt={title}
        className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
        loading="lazy"
      />

      {/* Dark gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

      {/* Card content */}
      <div className="absolute bottom-0 inset-x-0 p-5 text-white">
        {badge && (
          <Badge className="mb-2">{badge}</Badge>
        )}
        <h3 className="font-semibold text-sm sm:text-base leading-snug mb-1">
          {title}
        </h3>
        {excerpt && (
          <p className="text-white/70 text-xs leading-relaxed line-clamp-2">
            {excerpt}
          </p>
        )}
      </div>
    </Link>
  )
}

export default function FeaturedCollection() {
  const [large, ...smalls] = COLLECTION_ITEMS

  return (
    <section
      className="bg-cream-dark py-6 px-6"
      aria-labelledby="collection-heading"
    >
      <div className="max-w-6xl mx-auto">
        {/* Screen-reader heading (visually hidden — section is self-evident) */}
        <h2 id="collection-heading" className="sr-only">
          Featured Collection
        </h2>

        {/* ── Grid ── */}
        <div className="grid grid-cols-1 md:grid-cols-5 md:grid-rows-1 gap-3 h-auto md:h-[460px]">

          {/* Large card — 3 / 5 columns */}
          <CollectionCard
            item={large}
            className="md:col-span-3 h-72 md:h-full"
          />

          {/* Two small cards stacked — 2 / 5 columns */}
          <div className="md:col-span-2 grid grid-rows-2 gap-3 h-72 md:h-full min-h-0">
            {smalls.map((item) => (
              <CollectionCard
                key={item.id}
                item={item}
                className="h-full"
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
