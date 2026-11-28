import { BedDouble, Bookmark, Coffee, Fuel, History, Minus, Trees, Utensils, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { LatLng, Place } from '../lib/geo'
import { PlaceRow, PlaceSearch } from './places'
import { cx } from './ui'

export const CATEGORIES: Array<{ key: string; label: string; query: string; icon: LucideIcon }> = [
  { key: 'food', label: 'Restoran', query: 'restaurant', icon: Utensils },
  { key: 'cafe', label: 'Kafe', query: 'cafe', icon: Coffee },
  { key: 'fuel', label: 'SPBU', query: 'fuel', icon: Fuel },
  { key: 'hotel', label: 'Hotel', query: 'hotel', icon: BedDouble },
  { key: 'park', label: 'Taman', query: 'park', icon: Trees },
]

type Props = {
  results: Place[]
  category: string | null
  loading: boolean
  selectedId?: string
  userLoc: (LatLng & { accuracy: number }) | null
  saved: Place[]
  recent: Place[]
  getCenter: () => LatLng | undefined
  onPick: (p: Place) => void
  onCategory: (key: string | null) => void
  onOpen: (view: 'saved' | 'recent') => void
}

export function ExplorePanel(p: Props) {
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const activeCat = CATEGORIES.find((c) => c.key === p.category)

  return (
    <section className="panel anim-rise flex flex-col p-4 pb-3.5" style={{ animationDelay: '0.3s' }}>
      <header className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[14px] font-medium">
          Jelajah
          <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[9px] font-semibold">{p.results.length}</span>
        </h2>
        <button
          type="button"
          aria-label={collapsed ? 'Buka panel' : 'Ciutkan panel'}
          onClick={() => setCollapsed((c) => !c)}
          className="cursor-pointer text-mute transition-colors hover:text-ink"
        >
          <Minus size={16} />
        </button>
      </header>

      <div className="mt-3.5">
        <PlaceSearch
          placeholder="Cari tempat atau alamat"
          value={query}
          onValueChange={setQuery}
          onPick={(pl) => {
            setQuery(pl.name)
            p.onPick(pl)
          }}
          getCenter={p.getCenter}
          userLoc={p.userLoc}
        />
      </div>

      <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
        {CATEGORIES.map(({ key, label, icon: Icon }) => {
          const on = p.category === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => p.onCategory(on ? null : key)}
              className={cx(
                'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-[6px] text-[9.5px] transition-colors duration-200',
                on ? 'glow-brand text-white' : 'bg-field text-ink/85 hover:bg-[#35373c]',
              )}
            >
              <Icon size={12} />
              {label}
            </button>
          )
        })}
      </div>

      <div
        className={cx(
          'grid transition-[grid-template-rows,opacity] duration-300 ease-out',
          collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
        )}
      >
        <div className="overflow-hidden">
          {(activeCat || p.loading) && (
            <div className="mt-3 border-t border-line pt-2.5">
              <div className="flex items-center justify-between px-2 text-[9.5px] text-mute">
                <span>{activeCat ? `${activeCat.label} di area ini` : 'Mencari…'}</span>
                {activeCat && (
                  <button type="button" onClick={() => p.onCategory(null)} className="flex cursor-pointer items-center gap-1 hover:text-ink">
                    <X size={11} /> Tutup
                  </button>
                )}
              </div>
              <ul className="no-scrollbar mt-1.5 flex max-h-[230px] flex-col gap-0.5 overflow-y-auto">
                {p.loading && <li className="px-2 py-4 text-center text-[10px] text-mute">Memuat tempat…</li>}
                {!p.loading && p.results.length === 0 && (
                  <li className="px-2 py-4 text-center text-[10px] text-mute">Tidak ada hasil di area ini. Geser atau perkecil peta.</li>
                )}
                {!p.loading &&
                  p.results.map((pl) => (
                    <PlaceRow key={pl.id} place={pl} active={pl.id === p.selectedId} onClick={() => p.onPick(pl)} from={p.userLoc} />
                  ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <h3 className="text-[12px] font-medium">Tempat Anda</h3>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <YourTile icon={Bookmark} count={p.saved.length} label="Tersimpan" onClick={() => p.onOpen('saved')} />
        <YourTile icon={History} count={p.recent.length} label="Terakhir dilihat" onClick={() => p.onOpen('recent')} />
      </div>
    </section>
  )
}

function YourTile({ icon: Icon, count, label, onClick }: { icon: LucideIcon; count: number; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="cursor-pointer rounded-[12px] bg-panel-2 px-3 py-2.5 text-left transition-colors hover:bg-[#323439]">
      <div className="flex items-center justify-between">
        <p className="text-[17px] font-medium leading-5">{count}</p>
        <span className="grid h-5 w-5 place-items-center rounded-full bg-brand">
          <Icon size={10} strokeWidth={2.4} />
        </span>
      </div>
      <p className="mt-1.5 text-[9.5px] text-ink/85">{label}</p>
    </button>
  )
}
