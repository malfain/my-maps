import { Bookmark, Compass, History, MapPinPlus, Route as RouteIcon, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { BaseLayer } from './MapView'
import { IconButton, MapsLogo, cx } from './ui'

export type NavKey = 'explore' | 'directions' | 'saved' | 'recent'

export const NAV: Array<{ key: NavKey; icon: LucideIcon; label: string }> = [
  { key: 'explore', icon: Compass, label: 'Jelajah' },
  { key: 'directions', icon: RouteIcon, label: 'Rute' },
  { key: 'saved', icon: Bookmark, label: 'Tersimpan' },
  { key: 'recent', icon: History, label: 'Terbaru' },
]

export const LAYERS: Array<{ key: BaseLayer; label: string }> = [
  { key: 'default', label: 'Default' },
  { key: 'satellite', label: 'Satelit' },
  { key: 'terrain', label: 'Medan' },
]

type Props = {
  active: NavKey
  onChange: (key: NavKey) => void
  baseLayer: BaseLayer
  onBaseLayer: (l: BaseLayer) => void
  onDropPin: () => void
}

export function Sidebar({ active, onChange, baseLayer, onBaseLayer, onDropPin }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [first, ...rest] = NAV

  return (
    <aside className="panel anim-rise relative z-20 flex w-[60px] shrink-0 flex-col items-center py-4" style={{ animationDelay: '0.45s' }}>
      <div className="flex gap-[5px] self-center">
        <span className="h-[7px] w-[7px] rounded-full bg-[#34c759]" />
        <span className="h-[7px] w-[7px] rounded-full bg-[#4a4c50]" />
        <span className="h-[7px] w-[7px] rounded-full bg-[#4a4c50]" />
      </div>

      <div className="mt-5">
        <MapsLogo size={34} />
      </div>

      <span className="mt-6 text-[8px] font-medium tracking-[0.18em] text-mute">MAIN</span>

      <div className="relative mt-3 flex flex-col items-center">
        <IconButton
          variant={active === first.key ? 'brand' : 'ghost'}
          size={40}
          aria-label={first.label}
          title={first.label}
          aria-expanded={menuOpen}
          onClick={() => {
            onChange(first.key)
            setMenuOpen((o) => (active === first.key ? !o : true))
          }}
        >
          <first.icon size={18} strokeWidth={2} />
        </IconButton>

        {/* Tree connector + map-type flyout */}
        {menuOpen && (
          <>
            <div className="mt-1.5 h-[62px] w-px bg-[#5a5d63]" />
            <div className="absolute left-1/2 top-[56px] flex flex-col gap-[19px]">
              {LAYERS.map((l) => (
                <span key={l.key} className="block h-px w-[10px] bg-[#5a5d63]" />
              ))}
            </div>
            <ul className="anim-pop absolute left-[34px] top-[44px] w-[104px] rounded-[10px] bg-[#1c1e21] p-1.5 shadow-[0_12px_28px_rgba(0,0,0,0.45)] ring-1 ring-white/5">
              {LAYERS.map((l) => (
                <li key={l.key}>
                  <button
                    type="button"
                    onClick={() => {
                      onBaseLayer(l.key)
                      setMenuOpen(false)
                    }}
                    className={cx(
                      'w-full cursor-pointer rounded-md px-2.5 py-[5px] text-left text-[9.5px] transition-colors',
                      baseLayer === l.key ? 'bg-white/[0.04] font-semibold text-ink' : 'text-mute hover:text-ink',
                    )}
                  >
                    {l.label}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <nav className="mt-5 flex flex-col items-center gap-3">
        {rest.map(({ key, icon: Icon, label }) => (
          <IconButton
            key={key}
            aria-label={label}
            title={label}
            variant={active === key ? 'brand' : 'ghost'}
            size={34}
            className={active === key ? '' : 'ring-1 ring-[#45474c]'}
            onClick={() => onChange(key)}
          >
            <Icon size={14} strokeWidth={1.8} />
          </IconButton>
        ))}
      </nav>

      <div className="mt-auto pt-4">
        <IconButton variant="brand" size={36} aria-label="Tandai pin di tengah peta" title="Tandai pin" onClick={onDropPin}>
          <MapPinPlus size={16} strokeWidth={2.1} />
        </IconButton>
      </div>
    </aside>
  )
}

/** Mobile bottom bar with Google-Maps-style tabs. */
export function MobileNav({ active, onChange, onDropPin }: Pick<Props, 'active' | 'onChange' | 'onDropPin'>) {
  return (
    <nav className="panel fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-[1000] mx-auto flex max-w-[480px] items-center justify-between rounded-[26px] px-2 py-1.5 lg:hidden">
      {NAV.map(({ key, icon: Icon, label }) => {
        const on = active === key
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            className="flex min-w-[56px] cursor-pointer flex-col items-center gap-1 py-1 transition active:scale-95"
          >
            <span className={cx('grid h-8 w-12 place-items-center rounded-full transition-all duration-300', on ? 'glow-brand text-white' : 'text-mute')}>
              <Icon size={17} strokeWidth={1.9} />
            </span>
            <span className={cx('text-[9.5px] transition-colors', on ? 'font-medium text-ink' : 'text-mute')}>{label}</span>
          </button>
        )
      })}
      <span className="h-8 w-px bg-line" />
      <button type="button" onClick={onDropPin} className="flex min-w-[52px] cursor-pointer flex-col items-center gap-1 py-1 active:scale-95">
        <span className="glow-brand grid h-8 w-8 place-items-center rounded-full text-white">
          <MapPinPlus size={16} strokeWidth={2.1} />
        </span>
        <span className="text-[9.5px] text-mute">Pin</span>
      </button>
    </nav>
  )
}
