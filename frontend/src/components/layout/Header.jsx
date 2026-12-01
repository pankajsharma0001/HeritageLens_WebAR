/**
 * Header — site-wide navigation bar
 * -----------------------------------
 * - Transparent on page load; gains a frosted-glass backdrop on scroll.
 * - Logo on the left, nav links in the centre, cart icon on the right.
 * - Fully responsive: collapses to a hamburger on mobile.
 */

import { useState, useEffect } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { ShoppingBag, Menu, X } from 'lucide-react'
import { APP_NAME, NAV_LINKS } from '@/utils/constants'

export default function Header() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  /* Detect scroll to toggle the frosted backdrop */
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  /* Lock body scroll when mobile menu is open */
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [mobileOpen])

  const headerCls =
    'fixed top-0 inset-x-0 z-50 transition-all duration-300 ' +
    (scrolled
      ? 'bg-cream/90 backdrop-blur-md shadow-sm'
      : 'bg-transparent')

  return (
    <header className={headerCls}>
      <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">

        {/* ── Logo ── */}
        <Link
          to="/"
          className="flex items-center gap-2 text-ink no-underline"
          aria-label={`${APP_NAME} home`}
        >
          {/* Lotus / heritage icon (inline SVG so no external dep needed) */}
          <svg
            width="20" height="20" viewBox="0 0 24 24" fill="none"
            aria-hidden="true"
            className="text-brand"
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
          <span
            className="font-serif font-semibold text-[1.05rem] tracking-tight text-ink"
          >
            {APP_NAME}
          </span>
        </Link>

        {/* ── Desktop nav ── */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {NAV_LINKS.map(({ label, href }) => (
            <NavLink
              key={href}
              to={href}
              className={({ isActive }) =>
                'text-sm font-medium transition-colors duration-200 no-underline ' +
                (isActive ? 'text-brand' : 'text-muted hover:text-ink')
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        {/* ── Right actions ── */}
        <div className="flex items-center gap-3">
          <button
            aria-label="Open collection cart"
            className="p-1.5 text-muted hover:text-ink transition-colors duration-200"
          >
            <ShoppingBag size={18} />
          </button>

          {/* Mobile hamburger */}
          <button
            className="md:hidden p-1.5 text-muted hover:text-ink transition-colors"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* ── Mobile nav drawer ── */}
      {mobileOpen && (
        <div className="md:hidden bg-cream border-t border-brand/10 px-6 py-4 flex flex-col gap-4">
          {NAV_LINKS.map(({ label, href }) => (
            <NavLink
              key={href}
              to={href}
              className={({ isActive }) =>
                'text-base font-medium no-underline ' +
                (isActive ? 'text-brand' : 'text-ink')
              }
              onClick={() => setMobileOpen(false)}
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
    </header>
  )
}
