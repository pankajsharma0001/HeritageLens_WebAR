/**
 * Hero — landing page hero section
 * ----------------------------------
 * Design (matches uploaded mockup):
 *   - Cream background with centred copy card
 *   - Large serif headline: "Experience Nepal" + italic terracotta "Heritage in AR"
 *   - Subtitle + two CTA buttons
 *   - Full-width temple photograph below the card
 */

import { Scan } from 'lucide-react'
import Button from '@/components/ui/Button'

/* Hero temple image — Patan Durbar Square architecture */
const HERO_IMAGE =
  'https://images.unsplash.com/photo-1573408301185-9519f94a2fc8?w=1400&q=85&auto=format&fit=crop'

export default function Hero() {
  return (
    <section className="pt-14 bg-cream" aria-label="Hero">

      {/* ── Copy card ── */}
      <div className="max-w-6xl mx-auto px-6 pt-16 pb-10">
        <div
          className="
            max-w-2xl mx-auto text-center
            bg-white/60 backdrop-blur-sm
            border border-brand/15
            rounded-2xl px-8 py-10 sm:px-12 sm:py-14
            shadow-[0_4px_40px_rgba(200,114,46,0.08)]
          "
        >
          {/* Headline */}
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.2rem] leading-[1.15] text-ink mb-2">
            Experience Nepal
          </h1>
          <h1 className="font-serif italic text-4xl sm:text-5xl lg:text-[3.2rem] leading-[1.15] text-brand mb-6">
            Heritage in AR
          </h1>

          {/* Sub-copy */}
          <p className="text-muted text-base sm:text-[1.05rem] leading-relaxed max-w-md mx-auto mb-8">
            Bring cultural souvenirs to life through augmented reality. Immerse
            yourself in the living history of Kathmandu valley from anywhere in
            the world.
          </p>

          {/* CTAs */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              size="lg"
              to="/ar-collection"
              className="rounded-xl"
            >
              <Scan size={18} />
              Start AR Experience
            </Button>

            <Button
              variant="outline"
              size="lg"
              to="/collection"
              className="rounded-xl"
            >
              View Collection
            </Button>
          </div>
        </div>
      </div>

      
    </section>
  )
}
