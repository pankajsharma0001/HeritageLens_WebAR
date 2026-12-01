/**
 * Footer — site-wide footer
 * --------------------------
 * - Left: logo + no-install note
 * - Right: social share icons
 * - Bottom strip: copyright + policy links
 */

import { Link } from 'react-router-dom'
import { Share2, QrCode, Download } from 'lucide-react'
import { APP_NAME } from '@/utils/constants'

const POLICY_LINKS = [
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms of Use',   href: '/terms' },
]

export default function Footer() {
  return (
    <footer className="bg-cream border-t border-brand/10">
      {/* ── Main footer row ── */}
      <div className="max-w-6xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">

        {/* Logo + tagline */}
        <div className="flex items-center gap-2">
          <svg
            width="16" height="16" viewBox="0 0 24 24" fill="none"
            aria-hidden="true"
            className="text-brand shrink-0"
          >
            <path
              d="M12 2C9 5 7 8 7 11c0 2.76 2.24 5 5 5s5-2.24 5-5c0-3-2-6-5-9Z"
              fill="currentColor" opacity=".8"
            />
            <path
              d="M12 16c-4 0-7 1.5-8 4h16c-1-2.5-4-4-8-4Z"
              fill="currentColor" opacity=".5"
            />
          </svg>
          <div>
            <span className="font-serif font-semibold text-sm text-ink">{APP_NAME}</span>
            <p className="text-xs text-muted mt-0.5">
              No Application Required. Compatible with modern browsers (Safari, Chrome, Edge)
            </p>
          </div>
        </div>

        {/* Social / share icons */}
        <div className="flex items-center gap-3 text-muted">
          <button aria-label="Share" className="p-1.5 hover:text-brand transition-colors">
            <Share2 size={16} />
          </button>
          <button aria-label="Scan QR" className="p-1.5 hover:text-brand transition-colors">
            <QrCode size={16} />
          </button>
          <button aria-label="Download" className="p-1.5 hover:text-brand transition-colors">
            <Download size={16} />
          </button>
        </div>
      </div>

      {/* ── Bottom strip ── */}
      <div className="border-t border-brand/10">
        <div className="max-w-6xl mx-auto px-6 py-3 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-[0.7rem] text-muted text-center sm:text-left">
            © {new Date().getFullYear()} Heritage AR. All rights reserved.
            Built with respect for Nepalese cultural heritage.
          </p>
          <div className="flex items-center gap-4">
            {POLICY_LINKS.map(({ label, href }) => (
              <Link
                key={href}
                to={href}
                className="text-[0.7rem] text-muted hover:text-brand no-underline transition-colors"
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  )
}
