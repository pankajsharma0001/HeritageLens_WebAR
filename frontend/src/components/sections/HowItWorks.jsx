/**
 * HowItWorks — "Seamless Cultural Immersion" steps section
 * ----------------------------------------------------------
 * Three horizontal steps with icon, number, title and description.
 * Matches the design: thin divider line between steps (desktop),
 * vertical stack on mobile.
 */

import { Camera, ScanLine, Sparkles } from 'lucide-react'
import { HOW_IT_WORKS_STEPS } from '@/utils/constants'

/* Map icon string → Lucide component */
const ICON_MAP = {
  camera:   Camera,
  scan:     ScanLine,
  sparkles: Sparkles,
}

/** Thin decorative dot between sections */
function SectionDot() {
  return (
    <div className="flex justify-center my-1" aria-hidden="true">
      <span className="block w-1.5 h-1.5 rounded-full bg-brand/40" />
    </div>
  )
}

export default function HowItWorks() {
  return (
    <section
      className="bg-cream py-16 px-6"
      aria-labelledby="how-it-works-heading"
    >
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <h2
            id="how-it-works-heading"
            className="font-serif text-3xl sm:text-4xl text-ink font-semibold mb-2"
          >
            How It Works
          </h2>
          <SectionDot />
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-6 relative">
          <div
            aria-hidden="true"
            className="
              hidden md:block absolute top-6 left-[16.66%] right-[16.66%]
              h-px bg-brand/20
            "
          />

          {HOW_IT_WORKS_STEPS.map(({ id, icon, title }) => {
            const Icon = ICON_MAP[icon] ?? Camera
            return (
              <li key={id} className="flex flex-col items-center text-center gap-3.5">
                <div
                  className="
                    relative z-10 flex items-center justify-center
                    w-12 h-12 rounded-full
                    bg-cream-dark border border-brand/25
                    text-brand shrink-0
                  "
                  aria-hidden="true"
                >
                  <Icon size={21} strokeWidth={1.6} />
                </div>

                <h3 className="font-serif font-semibold text-ink text-lg">
                  {id}. {title}
                </h3>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
