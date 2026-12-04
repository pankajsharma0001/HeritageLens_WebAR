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

export default function Hero() {
  return (
    <section className="pt-14 bg-cream" aria-label="Hero">
      <div className="max-w-6xl mx-auto px-6 pt-16 pb-10">
        <div
          className="
            max-w-2xl mx-auto text-center
            bg-white/60 backdrop-blur-sm
            border border-brand/15
            rounded-2xl px-8 py-12 sm:px-12 sm:py-14
            shadow-[0_4px_40px_rgba(200,114,46,0.08)]
          "
        >
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.2rem] leading-[1.15] text-ink mb-2">
            Experience Nepal
          </h1>
          <h1 className="font-serif italic text-4xl sm:text-5xl lg:text-[3.2rem] leading-[1.15] text-brand mb-9">
            Heritage in AR
          </h1>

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
