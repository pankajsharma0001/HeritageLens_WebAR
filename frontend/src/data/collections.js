/**
 * Heritage Collection Data
 * ========================
 * Add, edit, or reorder collection items here — both the Collection grid
 * (`/collection`) and the Detail view (`/collection/:id`) update automatically
 * with zero component changes.
 *
 * HOW TO ADD A NEW COLLECTION ITEM:
 * 1. (Optional) Add its image URL or local PNG in `src/utils/images.js`
 *    under `SITE_IMAGES.collection`, or paste a URL / `/images/file.png` directly.
 * 2. Copy the template object below and append it to `HERITAGE_COLLECTIONS`.
 */

import { SITE_IMAGES } from '@/utils/images'

export const COLLECTION_PAGE_COPY = {
  title: 'The Heritage Collection',
  subtitle:
    "Discover and interact with the digital preservation of Nepal's architectural and artistic marvels. Our collection bridges centuries of craftsmanship with immersive augmented reality experiences.",
}

export const HERITAGE_COLLECTIONS = [
  {
    id: 'krishna-mandir',
    title: 'Krishna Mandir Temple',
    detailTitle: 'Krishna Mandir',
    subtitle: 'Patan Durbar Square',
    location: 'Patan',
    era: '17th Century',
    builtBy: 'King Siddhi Narsingh Malla',
    category: 'site',
    badge: {
      label: 'UNESCO',
      variant: 'unesco',
      position: 'top-right',
    },
    detailBadge: 'UNESCO WORLD HERITAGE SITE',
    image: SITE_IMAGES.collection.krishnaMandir,
    actionLabel: 'View in 3D',
    actionHref: '/collection/krishna-mandir',
    historicalSummary: [
      "Standing as the crown jewel of Patan's architectural landscape, the Krishna Mandir is the most significant stone temple in Nepal. Built in 1637, it is unique for being constructed entirely of stone rather than the traditional brick and timber.",
      'The temple is octagonal in shape and features three storeys. The first floor holds the shrine of Krishna, the second is dedicated to Shiva, and the third to Lokeshwor. The intricate carvings along the beams depict scenes from the Ramayana and Mahabharata epics in exquisite detail.',
    ],
    culturalSignificance: {
      quote:
        'A synthesis of North Indian Shikhara architecture with traditional Nepalese aesthetic sensibilities.',
      description:
        'Every year during Krishnastami, thousands of devotees gather here to celebrate the birth of Lord Krishna. The temple represents the high point of Malla era craftsmanship and spiritual devotion.',
    },
  },
]

/** Find a collection item by its `id` slug. */
export function getCollectionById(id) {
  return HERITAGE_COLLECTIONS.find((item) => item.id === id) ?? null
}

/** Shared helper to map heritage items for a specific experience (AR / Tour). */
function buildExperienceItems({ actionLabel, targetPath }) {
  return HERITAGE_COLLECTIONS.map((item) => ({
    ...item,
    actionLabel,
    actionHref: targetPath(item),
    cardHref: targetPath(item),
    routeState: {
      itemId: item.id,
      title: item.detailTitle || item.title,
    },
  }))
}

/**
 * AR Collection Page Data (`/ar-collection`)
 * ------------------------------------------
 * Reuses the heritage items above and points each card directly to `/ar`
 * so clicking any box launches its WebAR experience.
 */
export const AR_COLLECTION_PAGE_COPY = {
  title: 'AR Collection',
  subtitle:
    'Point your mobile or desktop camera at a supported heritage souvenir to awaken Nepal’s sacred architecture in real-time augmented reality—complete with 3D reconstructions, spatial audio, and live Patan weather.',
}

export const AR_COLLECTION_ITEMS = buildExperienceItems({
  actionLabel: 'Start AR',
  targetPath: () => '/ar',
})

/**
 * Virtual Tour Collection Page Data (`/tour`)
 * -------------------------------------------
 * Reuses the heritage items above and points each card to `/tour/:id`
 * so clicking any box launches its 3D Virtual Tour walkthrough.
 */
export const TOUR_COLLECTION_PAGE_COPY = {
  title: 'Virtual Tour',
  subtitle:
    'Step inside Nepal’s historic monuments from anywhere in the world. Explore interactive 3D reconstructions with free-walk navigation, spatial audio, and live Patan atmospheric conditions—no physical souvenir required.',
}

export const TOUR_COLLECTION_ITEMS = buildExperienceItems({
  actionLabel: 'Enter Virtual Tour',
  targetPath: (item) => `/tour/${item.id}`,
})
