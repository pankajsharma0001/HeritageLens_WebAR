/**
 * Central Image Registry — HeritageAR
 * ====================================
 * Replace any image below using EITHER:
 *
 *   1. An external URL:
 *        goldenWindow: 'https://example.com/my-photo.jpg'
 *
 *   2. A local PNG/JPG placed in `frontend/public/images/`:
 *        goldenWindow: '/images/golden-window.png'
 *
 *   3. A local PNG/JPG imported from `frontend/src/assets/images/`:
 *        import goldenWindowImg from '@/assets/images/golden-window.png'
 *        goldenWindow: goldenWindowImg
 *
 * All three formats work identically with <HeritageImage />.
 */

// Example for Option 3 (uncomment after placing your .png in src/assets/images/):
// import heroImg          from '@/assets/images/hero.png'
// import goldenWindowImg  from '@/assets/images/golden-window.png'
// import sonicHeritageImg from '@/assets/images/sonic-heritage.png'
// import sacredThangkaImg from '@/assets/images/sacred-thangka.png'

import { assetUrl } from '@/utils/assetUrl'

export const SITE_IMAGES = {
  hero:
    'https://images.unsplash.com/photo-1573408301185-9519f94a2fc8?w=1400&q=85&auto=format&fit=crop',

  collection: {
    krishnaMandir: assetUrl('/assets/photos/krishna-mandir/hero-front.jpg'),
    krishnaGallery: [
      assetUrl('/assets/photos/krishna-mandir/hero-front.jpg'),
      assetUrl('/assets/photos/krishna-mandir/hotspot-shrine.jpg'),
      assetUrl('/assets/photos/krishna-mandir/hotspot-mahabharata.jpg'),
      assetUrl('/assets/photos/krishna-mandir/hotspot-ramayana.jpg'),
      assetUrl('/assets/photos/krishna-mandir/hotspot-pinnacles.jpg'),
      assetUrl('/assets/photos/krishna-mandir/hotspot-garuda.jpg'),
      assetUrl('/assets/photos/krishna-mandir/gallery-plinth.jpg'),
    ],
    goldenWindow:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuBlforiBhHgRxvY9RW0hlVLyHB93z5OYyt-vqUM7qi8y1mWxSqozSwEsNDav6HKeuZBIIhbyLdSN-hjfsIeZUmsXpMxzPu1yffKuOn2Yy7h2IUTUUENkQYZts5eTObXH8Cdmo-QbeaqU8lxLnuX9V5po9c6Kc8pIvqlmoniz_54hlp50QTX5EkScw-LWGVu_IyKh2rn3mTmKDIY9w00ONJyghAN4XIMmIQQLHQ5AgK0X4IgMTrIVrTRgh72R253iTP8RwAa5l5-dzo',
    sonicHeritage:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuDLDmDyUlucqHkxE5Li73LDD8USTMW1KAx-uXx6jQunP2PqQm72ouwosbfDggR4U-0ySOMD3kpERqANd1GU0ed1hOFjLhnWMDmbVnxSgpkicMLGxIQ8du1fqJD0g6EOHZoacuYuMGHiVGcGWfpyJ93Q9OcaFdWUfAfEWWN6446Am4kQyTOEHtusaYsWHD_OE4TMjtmb9pm-N7Ed_Iq4f-wlOVpC5Ujtp2DXspVwlkEKkT7B25hC0sh4Rpj6nWRnSvkOezgRmecT5XQ',
    sacredThangka:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuAK9167Cmp4eU3ox0MfhLyGAJqYzTexj6OaDHN1KoPKNw7R55cAHeeYimrXESqtF3B8pq6kVqVJ1YZUaO9RdAlaVxz6hNaeG-N3YUWej7gzvucQ-YgM_SMAXz5Zspok9dAEQEEhOSXMJRtNITOGeuZR1sZx6iAIGVfQAagDP1fY8QEnTfh3lJzCQNEGKk2UzIUMaB49XEAlv3VN1UZddk96eslnsAvUqsZ_ei9iOPyTEWzHOZvTQKzV56zfpVFXdMy5DkWPK0oEmVM',
  },
}

/**
 * Normalise an image source (URL string, `/images/...` path, Vite-imported asset,
 * `data:` URI, or `File`/`Blob`) into a string usable by `<img src>`.
 */
export function resolveImageSrc(source) {
  if (!source) return ''
  if (typeof source === 'string') return source.trim()
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    return URL.createObjectURL(source)
  }
  return ''
}
