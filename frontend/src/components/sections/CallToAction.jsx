/**
 * CallToAction — "Ready to Step Into History?" section
 * ------------------------------------------------------
 * Full-width cream panel with centred copy and one dark pill CTA button.
 * Matches the penultimate section in the design mockup.
 */

import { ArrowRight } from 'lucide-react'
import Button from '@/components/ui/Button'

export default function CallToAction() {
  return (
    <section
      className="relative z-10 bg-cream py-24 px-6"
      aria-labelledby="cta-heading"
    >
      <div className="max-w-2xl mx-auto text-center">

        <h2
          id="cta-heading"
          className="font-serif text-3xl sm:text-4xl lg:text-[2.6rem] leading-tight text-ink mb-8"
        >
          Ready to Step Into History?
        </h2>

        <Button
          variant="dark"
          size="lg"
          to="/ar-collection"
          className="rounded-full px-8"
        >
          Launch AR Gallery
          <ArrowRight size={18} />
        </Button>
      </div>
    </section>
  )
}
