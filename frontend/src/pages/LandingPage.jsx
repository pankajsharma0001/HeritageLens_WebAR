/**
 * LandingPage — assembles all landing sections in order
 * -------------------------------------------------------
 * This is intentionally thin: each visual section owns its own data and
 * markup. Adding or reordering sections is a one-line change here.
 */

import Hero               from '@/components/sections/Hero'
import HowItWorks         from '@/components/sections/HowItWorks'
import FeaturedCollection from '@/components/sections/FeaturedCollection'
import CallToAction       from '@/components/sections/CallToAction'

export default function LandingPage() {
  return (
    <main>
      <Hero />
      <HowItWorks />
      <FeaturedCollection />
      <CallToAction />
    </main>
  )
}
