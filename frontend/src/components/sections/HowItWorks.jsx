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
      className="bg-cream py-20 px-6"
      aria-labelledby="how-it-works-heading"
    >
      <div className="max-w-4xl mx-auto">

        {/* ── Heading ── */}
        <div className="text-center mb-14">
          <h2
            id="how-it-works-heading"
            className="font-serif text-3xl sm:text-4xl text-ink font-semibold mb-2"
          >
            Seamless Cultural Immersion
          </h2>
          <SectionDot />
          <p className="text-muted text-sm sm:text-base mt-3">
            Simple steps to bridge centuries of tradition with modern innovation.
          </p>
        </div>

        {/* ── Steps grid ── */}
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-6 relative">

          {/* Horizontal connector line — desktop only */}
          <div
            aria-hidden="true"
            className="
              hidden md:block absolute top-5 left-[16.66%] right-[16.66%]
              h-px bg-brand/15
            "
          />

          {HOW_IT_WORKS_STEPS.map(({ id, icon, title, description }) => {
            const Icon = ICON_MAP[icon] ?? Camera
            return (
              <li key={id} className="flex flex-col items-start md:items-start gap-4">
                {/* Icon circle */}
                <div
                  className="
                    relative z-10 flex items-center justify-center
                    w-11 h-11 rounded-full
                    bg-cream-dark border border-brand/20
                    text-brand shrink-0
                  "
                  aria-hidden="true"
                >
                  <Icon size={20} strokeWidth={1.5} />
                </div>

                {/* Text */}
                <div>
                  <h3 className="font-semibold text-ink text-base mb-1.5">
                    {id}. {title}
                  </h3>
                  <p className="text-muted text-sm leading-relaxed">
                    {description}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
