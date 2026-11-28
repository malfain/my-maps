import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

export function Avatar({ src, name, size = 32, className }: { src: string; name: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false)
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
  return (
    <span
      className={cx('inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#4a4d53] text-[10px] font-semibold', className)}
      style={{ width: size, height: size }}
    >
      {failed || !src ? initials : <img src={src} alt={name} referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(true)} />}
    </span>
  )
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  variant?: 'ghost' | 'dark' | 'brand' | 'go'
  size?: number
}

export function IconButton({ children, variant = 'ghost', size = 40, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        'grid shrink-0 cursor-pointer place-items-center rounded-full transition duration-200 active:scale-95',
        variant === 'ghost' && 'text-mute hover:bg-white/5 hover:text-ink',
        variant === 'dark' && 'bg-panel text-ink hover:bg-panel-2',
        variant === 'brand' && 'glow-brand text-white hover:brightness-110',
        variant === 'go' && 'bg-go text-white shadow-[0_6px_16px_rgba(92,192,122,0.35)] hover:brightness-110',
        className,
      )}
      style={{ width: size, height: size }}
      {...rest}
    >
      {children}
    </button>
  )
}

/** My Maps brand mark: glossy blue pin over a folded map tile. */
export function MapsLogo({ size = 34 }: { size?: number }) {
  // Unique gradient ids: a hidden instance elsewhere must not own the referenced <defs>
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const tile = `mm-tile-${uid}`
  const pin = `mm-pin-${uid}`
  const shine = `mm-shine-${uid}`
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id={tile} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2b3a52" />
          <stop offset="100%" stopColor="#141b27" />
        </linearGradient>
        <radialGradient id={pin} cx="35%" cy="25%" r="85%">
          <stop offset="0%" stopColor="#a9d4ff" />
          <stop offset="45%" stopColor="#3d8bff" />
          <stop offset="100%" stopColor="#1546a8" />
        </radialGradient>
        <radialGradient id={shine} cx="30%" cy="18%" r="40%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="14" fill={`url(#${tile})`} />
      {/* folded map panels */}
      <path d="M8 34l10-4 12 4 10-4" fill="none" stroke="#5f84b8" strokeOpacity="0.55" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M18 30v10M30 34v8" stroke="#5f84b8" strokeOpacity="0.35" strokeWidth="1.4" />
      <path d="M10 40c8-3 14 2 28-4" fill="none" stroke="#3d8bff" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
      {/* pin */}
      <path d="M24 6c-6.6 0-12 5.1-12 11.6C12 25.8 24 36 24 36s12-10.2 12-18.4C36 11.1 30.6 6 24 6z" fill={`url(#${pin})`} />
      <path d="M24 6c-6.6 0-12 5.1-12 11.6C12 25.8 24 36 24 36s12-10.2 12-18.4C36 11.1 30.6 6 24 6z" fill={`url(#${shine})`} />
      <circle cx="24" cy="17.5" r="4.6" fill="#fff" />
      <circle cx="24" cy="17.5" r="2" fill="#2f76e8" />
    </svg>
  )
}
