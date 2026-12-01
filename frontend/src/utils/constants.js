/**
 * Application-wide constants
 * --------------------------
 * Centralising strings and config here means a copy-change is a single-file
 * edit, not a grep-and-replace across dozens of components.
 */

import { SITE_IMAGES } from '@/utils/images'

export const APP_NAME = 'HeritageAR'
export const TAGLINE  = 'Experience Nepal Heritage in AR'

/** Backend base URL — empty string in dev (Vite proxy forwards /api). */
export const API_BASE = import.meta.env.VITE_API_BASE ?? ''

/** External AR experience URL (the flat-HTML WebAR app served by the root server). */
export const AR_EXPERIENCE_URL = 'https://localhost:5173'   // root server

/** Weather / environment presets supported by both WebAR and Virtual Tour */
export const WEATHER_MODE_OPTIONS = [
  { value: 'day',        label: 'Clear Day' },
  { value: 'dawn',       label: 'Dusk / Sunset' },
  { value: 'night',      label: 'Clear Night' },
  { value: 'day-rain',   label: 'Day Thunderstorm' },
  { value: 'dawn-rain',  label: 'Dusk Thunderstorm' },
  { value: 'night-rain', label: 'Night Thunderstorm' },
  { value: 'realtime',   label: 'Live Patan Weather' },
  { value: 'none',       label: 'No Virtual Sky' },
]

/** Navigation modes supported by the 3D Virtual Tour */
export const TOUR_MOVE_MODE_OPTIONS = [
  { value: 'waypoint', label: 'Waypoint (Teleport)' },
  { value: 'walk',     label: 'Free Walk' },
]

/** Nav links */
export const NAV_LINKS = [
  { label: 'Virtual Tour', href: '/tour' },
  { label: 'Collection',   href: '/collection' },
  { label: 'License',      href: '/license' },
]

/** How-it-works steps */
export const HOW_IT_WORKS_STEPS = [
  {
    id: 1,
    icon: 'camera',
    title: 'Allow Camera',
    description:
      'Grant secure camera access through your mobile browser. No application downloads or installs are required to start your journey.',
  },
  {
    id: 2,
    icon: 'scan',
    title: 'Point at Artwork',
    description:
      'Aim your camera at any HeritageAR-enabled souvenir or artifact. Our system recognises the unique geometry of Nepalese craftsmanship, instantly.',
  },
  {
    id: 3,
    icon: 'sparkles',
    title: 'Explore History',
    description:
      'Watch as digital narratives, historical contexts, and 3D reconstructions bloom over the physical world in high-definition AR.',
  },
]

/** Featured collection items — swap images in `src/utils/images.js` */
export const COLLECTION_ITEMS = [
  {
    id:        'golden-window',
    size:      'large',
    badge:     'Featured Artifact',
    title:     'The Golden Window of Patan',
    excerpt:   'Detailed 3D reconstruction reveals the hidden spiritual symbols within each intricate window carving…',
    imageUrl:  SITE_IMAGES.collection.goldenWindow,
    href:      '/collection/golden-window',
  },
  {
    id:        'sonic-heritage',
    size:      'small',
    title:     'Sonic Heritage',
    imageUrl:  SITE_IMAGES.collection.sonicHeritage,
    href:      '/collection/sonic-heritage',
  },
  {
    id:        'sacred-thangka',
    size:      'small',
    title:     'Sacred Thangka AR',
    imageUrl:  SITE_IMAGES.collection.sacredThangka,
    href:      '/collection/sacred-thangka',
  },
]
