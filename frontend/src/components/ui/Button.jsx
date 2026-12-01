/**
 * Button — reusable UI primitive
 * --------------------------------
 * Variants: 'primary' | 'outline' | 'ghost' | 'dark'
 * Size:     'sm' | 'md' | 'lg'
 *
 * Passes all native <button> / <a> props through so it works as both.
 */

import { forwardRef } from 'react'
import { Link } from 'react-router-dom'

const BASE =
  'inline-flex items-center justify-center gap-2 font-semibold rounded-xl ' +
  'transition-all duration-200 cursor-pointer select-none focus-visible:outline-2 ' +
  'focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50 ' +
  'disabled:cursor-not-allowed'

const VARIANTS = {
  primary:
    'bg-brand text-white hover:bg-brand-deep active:scale-[0.98] ' +
    'shadow-[0_8px_20px_rgba(200,114,46,0.35)]',
  outline:
    'bg-transparent text-ink border border-ink/30 hover:border-brand ' +
    'hover:text-brand active:scale-[0.98]',
  ghost:
    'bg-transparent text-brand hover:bg-brand/10 active:scale-[0.98]',
  dark:
    'bg-ink text-cream hover:bg-ink/80 active:scale-[0.98] ' +
    'shadow-[0_8px_24px_rgba(0,0,0,0.3)]',
}

const SIZES = {
  sm: 'text-sm px-4 py-2',
  md: 'text-base px-5 py-2.5',
  lg: 'text-base px-7 py-3.5',
}

/**
 * @param {object}  props
 * @param {'primary'|'outline'|'ghost'|'dark'} [props.variant='primary']
 * @param {'sm'|'md'|'lg'} [props.size='md']
 * @param {string}  [props.className]
 * @param {string}  [props.href]  — renders as <a> when provided
 * @param {string}  [props.to]    — renders as React Router <Link> when provided
 */
const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', className = '', href, to, children, ...rest },
  ref,
) {
  const cls = [BASE, VARIANTS[variant], SIZES[size], className].join(' ')

  if (to) {
    return (
      <Link ref={ref} to={to} className={cls} {...rest}>
        {children}
      </Link>
    )
  }

  if (href) {
    return (
      <a ref={ref} href={href} className={cls} {...rest}>
        {children}
      </a>
    )
  }

  return (
    <button ref={ref} className={cls} {...rest}>
      {children}
    </button>
  )
})

export default Button
