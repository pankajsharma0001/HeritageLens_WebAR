/**
 * Badge — small label chip used on collection cards.
 */
export default function Badge({ children, className = '' }) {
  return (
    <span
      className={
        'inline-block text-xs font-semibold uppercase tracking-widest ' +
        'px-3 py-1 rounded-full bg-brand/90 text-white backdrop-blur-sm ' +
        className
      }
    >
      {children}
    </span>
  )
}
