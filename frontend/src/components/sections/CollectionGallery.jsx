/**
 * CollectionGallery — reusable gallery layout
 * -------------------------------------------
 * Shared by both `/collection` ("The Heritage Collection") and
 * `/ar-collection` ("AR Collection") so header styling, decorative divider,
 * background motif, and responsive card grid stay 100% consistent.
 */

import CollectionItemCard from '@/components/ui/CollectionItemCard'

export default function CollectionGallery({
  title,
  subtitle,
  items = [],
  ariaLabel = 'Collection items',
}) {
  return (
    <main className="relative min-h-screen bg-cream pt-24 pb-20 px-6 overflow-hidden">
      {/* Subtle decorative mandala ring in the top-right background */}
      <div
        aria-hidden="true"
        className="
          pointer-events-none absolute -top-24 -right-24
          w-96 h-96 rounded-full border-[24px] border-brand/[0.04]
        "
      />

      <div className="relative max-w-6xl mx-auto">
        {/* ── Page Header ── */}
        <header className="max-w-xl mb-12">
          <h1 className="font-serif text-4xl sm:text-5xl text-[#5c4028] font-medium tracking-tight leading-[1.15]">
            {title}
          </h1>

          {/* Short terracotta rule + diamond accent */}
          <div className="flex items-center gap-2 my-4" aria-hidden="true">
            <span className="block w-8 h-px bg-brand/40" />
            <span className="block w-1.5 h-1.5 rotate-45 bg-brand/60" />
            <span className="block w-8 h-px bg-brand/40" />
          </div>

          <p className="text-muted text-sm sm:text-base leading-relaxed">
            {subtitle}
          </p>
        </header>

        {/* ── Collection Grid ── */}
        <section aria-label={ariaLabel}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item) => (
              <CollectionItemCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
