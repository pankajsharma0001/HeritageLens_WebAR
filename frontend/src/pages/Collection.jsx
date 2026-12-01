/**
 * Collection Page — "The Heritage Collection"
 * -------------------------------------------
 * Displays all items configured in `src/data/collections.js`.
 */

import CollectionGallery from '@/components/sections/CollectionGallery'
import { COLLECTION_PAGE_COPY, HERITAGE_COLLECTIONS } from '@/data/collections'

export default function Collection() {
  return (
    <CollectionGallery
      title={COLLECTION_PAGE_COPY.title}
      subtitle={COLLECTION_PAGE_COPY.subtitle}
      items={HERITAGE_COLLECTIONS}
      ariaLabel="Heritage items"
    />
  )
}
