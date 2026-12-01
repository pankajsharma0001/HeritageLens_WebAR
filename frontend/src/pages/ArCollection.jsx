/**
 * ArCollection Page — "AR Collection" (`/ar-collection`)
 * ------------------------------------------------------
 * Shown when the user clicks "Start AR Experience". Reuses <CollectionGallery />
 * and launches `/ar` directly when any AR card is clicked.
 */

import CollectionGallery from '@/components/sections/CollectionGallery'
import { AR_COLLECTION_ITEMS, AR_COLLECTION_PAGE_COPY } from '@/data/collections'

export default function ArCollection() {
  return (
    <CollectionGallery
      title={AR_COLLECTION_PAGE_COPY.title}
      subtitle={AR_COLLECTION_PAGE_COPY.subtitle}
      items={AR_COLLECTION_ITEMS}
      ariaLabel="Augmented reality heritage items"
    />
  )
}
