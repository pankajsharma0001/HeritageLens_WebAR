/**
 * App — root component
 * ---------------------
 * Sets up React Router with a shared layout (Header + Footer) and declares
 * all application routes in one place.
 *
 * Route structure:
 *   /             → LandingPage
 *   /collection   → Collection
 *   /tour         → (placeholder, extend later)
 *   /license      → (placeholder, extend later)
 *   *             → NotFound
 */

import { Routes, Route, useLocation } from 'react-router-dom'

import { ToastProvider } from '@/components/ui/Toast'
import Header           from '@/components/layout/Header'
import Footer           from '@/components/layout/Footer'
import LandingPage      from '@/pages/LandingPage'
import Collection       from '@/pages/Collection'
import ArCollection     from '@/pages/ArCollection'
import TourCollection   from '@/pages/TourCollection'
import CollectionDetail from '@/pages/CollectionDetail'
import ArExperience     from '@/pages/ArExperience'
import VirtualTour      from '@/pages/VirtualTour'
import License          from '@/pages/License'
import NotFound         from '@/pages/NotFound'

export default function App() {
  const { pathname } = useLocation()
  const isImmersive =
    pathname === '/ar' ||
    pathname === '/virtual-tour' ||
    pathname.startsWith('/tour/')

  return (
    <ToastProvider>
      <div className="flex flex-col min-h-screen bg-cream">
        {!isImmersive && <Header />}

        {/* Routes fill the available vertical space */}
        <div className="flex-1">
          <Routes>
            <Route path="/"               element={<LandingPage />} />
            <Route path="/collection"     element={<Collection />} />
            <Route path="/collection/:id" element={<CollectionDetail />} />
            <Route path="/ar-collection"  element={<ArCollection />} />
            <Route path="/ar"             element={<ArExperience />} />
            <Route path="/tour"           element={<TourCollection />} />
            <Route path="/tour/:id"       element={<VirtualTour />} />
            <Route path="/virtual-tour"   element={<VirtualTour />} />
            <Route path="/license"        element={<License />} />
            <Route path="*"               element={<NotFound />} />
          </Routes>
        </div>

        {!isImmersive && <Footer />}
      </div>
    </ToastProvider>
  )
}
