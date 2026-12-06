/**
 * LoadingProgress — Verbose percentage progress bar for WebAR & Virtual Tour
 * ---------------------------------------------------------------------------
 * Displays short live stage status text + tabular percentage + smooth bar fill
 * inside dark-glass pre-start overlays so heavy GLB downloads never feel stuck.
 */
export default function LoadingProgress({ percent = 0, label = 'Loading…', className = '' }) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)))

  return (
    <div className={`w-full text-left ${className}`}>
      <div className="flex items-center justify-between gap-3 mb-1.5 text-xs">
        <span className="text-[#f5efe6]/85 font-medium truncate">{label}</span>
        <span className="text-[#ffd9a8] font-semibold tabular-nums shrink-0">{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={label}
        className="w-full h-2 rounded-full bg-white/10 overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand to-[#ffd9a8] transition-[width] duration-200 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
