/**
 * TourCollection Page — "Virtual Tour" (`/tour`)
 * ----------------------------------------------
 * Shown when the user clicks "Virtual Tour" in navigation. Reuses
 * <CollectionGallery /> and launches the 3D Virtual Tour (`/tour/:id`)
 * when any card is clicked.
 */

import CollectionGallery from '@/components/sections/CollectionGallery'
import { TOUR_COLLECTION_ITEMS, TOUR_COLLECTION_PAGE_COPY } from '@/data/collections'

export default function TourCollection() {
  return (
    <CollectionGallery
      title={TOUR_COLLECTION_PAGE_COPY.title}
      subtitle={TOUR_COLLECTION_PAGE_COPY.subtitle}
      items={TOUR_COLLECTION_ITEMS}
      ariaLabel="Virtual tour heritage items"
    />
  )
}
