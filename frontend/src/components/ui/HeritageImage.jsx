/**
 * HeritageImage — reusable image component
 * -----------------------------------------
 * Accepts any image source supported by `resolveImageSrc`:
 *   - External URL (`https://...`)
 *   - Public folder PNG/JPG (`/images/my-image.png`)
 *   - Bundled Vite import (`import img from '@/assets/images/my-image.png'`)
 *   - `File` / `Blob` / `data:` URL
 *
 * Renders a clean warm fallback placeholder if the source is missing or fails
 * to load, so broken-image icons never appear in production.
 */

import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { resolveImageSrc } from '@/utils/images'

export default function HeritageImage({
  src,
  fallbackSrc = '',
  alt = '',
  className = '',
  ...rest
}) {
  const [resolved, setResolved] = useState(() => resolveImageSrc(src))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const next = resolveImageSrc(src)
    setResolved(next)
    setFailed(false)

    // Revoke object URLs created from File/Blob inputs on cleanup.
    if (typeof Blob !== 'undefined' && src instanceof Blob && next.startsWith('blob:')) {
      return () => URL.revokeObjectURL(next)
    }
  }, [src])

  const activeSrc = failed ? resolveImageSrc(fallbackSrc) : resolved

  if (!activeSrc || (failed && !fallbackSrc)) {
    return (
      <div
        role="img"
        aria-label={alt || 'Image unavailable'}
        className={
          'flex flex-col items-center justify-center bg-cream-dark text-muted/70 ' +
          className
        }
      >
        <ImageOff size={24} strokeWidth={1.5} aria-hidden="true" />
      </div>
    )
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      className={className}
      onError={() => {
        if (!failed) setFailed(true)
      }}
      {...rest}
    />
  )
}
