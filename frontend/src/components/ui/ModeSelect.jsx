/**
 * ModeSelect — reusable dark-glass dropdown matching AR & Virtual Tour UI
 * -----------------------------------------------------------------------
 * Accessible custom listbox dropdown styled to match the HeritageAR dark
 * warm-obsidian + terracotta palette (`#120e0a`, `#c8722e`, `#f5efe6`).
 * Supports both full-width card mode and compact floating HUD mode.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export default function ModeSelect({
  label,
  value,
  options = [],
  onChange,
  icon: Icon,
  compact = false,
  align = 'left',
  disabled = false,
  className = '',
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const labelId = useId()

  const selected = options.find((opt) => opt.value === value) ?? options[0]

  // Close on outside click or Escape key
  useEffect(() => {
    if (!open) return

    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function handleSelect(nextValue) {
    setOpen(false)
    if (nextValue !== value) {
      onChange?.(nextValue)
    }
  }

  return (
    <div ref={rootRef} className={`relative ${compact ? 'inline-block' : 'w-full text-left'} ${className}`}>
      {label && !compact && (
        <span
          id={labelId}
          className="block text-[11px] font-semibold uppercase tracking-wider text-[#f5efe6]/65 mb-1.5"
        >
          {label}
        </span>
      )}

      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={label && !compact ? labelId : undefined}
        aria-label={compact && label ? `${label}: ${selected?.label || ''}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={
          'flex items-center justify-between gap-2 w-full rounded-xl ' +
          'bg-[#120e0a]/85 backdrop-blur-md text-[#f5efe6] ' +
          'border border-brand/35 hover:border-brand/70 focus-visible:outline-2 focus-visible:outline-brand ' +
          'transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ' +
          (compact ? 'px-3 py-2 text-xs font-medium shadow-lg' : 'px-3.5 py-2.5 text-sm font-medium')
        }
      >
        <span className="flex items-center gap-2 truncate">
          {Icon && <Icon size={compact ? 14 : 16} className="text-brand shrink-0" aria-hidden="true" />}
          <span className="truncate">{selected?.label ?? 'Select…'}</span>
        </span>
        <ChevronDown
          size={compact ? 14 : 16}
          className={`text-[#f5efe6]/70 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={label || 'Options'}
          className={
            'absolute z-[80] mt-1.5 min-w-[12.5rem] w-full max-h-60 overflow-y-auto ' +
            'rounded-xl bg-[#16110d]/95 backdrop-blur-lg border border-brand/35 ' +
            'p-1 shadow-[0_14px_34px_rgba(0,0,0,0.65)] list-none m-0 ' +
            (align === 'right' ? 'right-0' : 'left-0')
          }
        >
          {options.map((opt) => {
            const active = opt.value === value
            return (
              <li key={opt.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={
                    'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left ' +
                    'text-xs sm:text-[13px] transition-colors cursor-pointer ' +
                    (active
                      ? 'bg-brand/20 text-[#ffd9b0] font-semibold'
                      : 'text-[#f5efe6]/85 hover:bg-white/10 hover:text-white')
                  }
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <Check size={14} className="text-brand shrink-0" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
