import { ArrowDownUp, Bike, Car, Footprints, Loader2, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatDistance, formatDuration, type LatLng, type Place, type Route, type TravelMode } from '../lib/geo'
import { PlaceSearch } from './places'
import { StepIcon } from './StepIcon'
import { cx } from './ui'

const MODES: Array<{ key: TravelMode; label: string; icon: LucideIcon }> = [
  { key: 'car', label: 'Mobil', icon: Car },
  { key: 'bike', label: 'Sepeda', icon: Bike },
  { key: 'foot', label: 'Jalan', icon: Footprints },
]

type Props = {
  origin: Place | null
  destination: Place | null
  mode: TravelMode
  route: Route | null
  loading: boolean
  error: string | null
  userLoc: (LatLng & { accuracy: number }) | null
  getCenter: () => LatLng | undefined
  onOrigin: (p: Place) => void
  onDestination: (p: Place) => void
  onMode: (m: TravelMode) => void
  onSwap: () => void
  onClear: () => void
}

export function DirectionsPanel(p: Props) {
  const [from, setFrom] = useState(p.origin?.name ?? '')
  const [to, setTo] = useState(p.destination?.name ?? '')
  useEffect(() => setFrom(p.origin?.name ?? ''), [p.origin])
  useEffect(() => setTo(p.destination?.name ?? ''), [p.destination])

  return (
    <section className="panel anim-rise flex min-h-0 flex-col p-4 pb-3.5" style={{ animationDelay: '0.1s' }}>
      <header className="flex items-center justify-between">
        <h2 className="text-[14px] font-medium">Rute</h2>
        <button
          type="button"
          onClick={() => {
            setFrom('')
            setTo('')
            p.onClear()
          }}
          aria-label="Bersihkan rute" className="cursor-pointer text-mute transition-colors hover:text-ink">
          <X size={16} />
        </button>
      </header>

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-field p-1">
        {MODES.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => p.onMode(key)}
            className={cx(
              'flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-[6px] text-[9.5px] transition-colors duration-200',
              p.mode === key ? 'glow-brand text-white' : 'text-mute hover:text-ink',
            )}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3.5 grid grid-cols-[14px_1fr_30px] items-center gap-x-2.5">
        <div className="row-span-2 flex flex-col items-center self-stretch py-3">
          <span className="h-[10px] w-[10px] shrink-0 rounded-full bg-brand shadow-[0_0_8px_rgba(61,139,255,0.7)]" />
          <span className="my-1 w-px flex-1 border-l border-dashed border-[#6a6d73]" />
          <span className="h-[10px] w-[10px] shrink-0 rounded-full border-[1.5px] border-ink" />
        </div>
        <div className="flex flex-col gap-2">
          <PlaceSearch dense placeholder="Pilih titik awal" value={from} onValueChange={setFrom} onPick={p.onOrigin} getCenter={p.getCenter} userLoc={p.userLoc} pickedLabel={p.origin?.name} />
          <PlaceSearch dense placeholder="Pilih tujuan" value={to} onValueChange={setTo} onPick={p.onDestination} getCenter={p.getCenter} userLoc={p.userLoc} pickedLabel={p.destination?.name} />
        </div>
        <button
          type="button"
          aria-label="Tukar awal dan tujuan"
          onClick={p.onSwap}
          className="row-span-2 grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-full text-mute ring-1 ring-[#45474c] transition hover:text-ink active:scale-95"
        >
          <ArrowDownUp size={13} />
        </button>
      </div>

      <div className="mt-3.5 border-t border-line pt-3">
        {p.loading && (
          <p className="flex items-center justify-center gap-2 py-4 text-[10px] text-mute">
            <Loader2 size={13} className="animate-spin" /> Menghitung rute…
          </p>
        )}
        {!p.loading && p.error && <p className="py-4 text-center text-[10px] text-[#ff8a8a]">{p.error}</p>}
        {!p.loading && !p.error && !p.route && (
          <p className="py-4 text-center text-[10px] text-mute">Pilih titik awal & tujuan, atau klik peta lalu tekan “Rute”.</p>
        )}
        {!p.loading && p.route && (
          <div key={p.route.distance} className="anim-pop">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[9.5px] text-mute">Waktu tempuh</p>
                <p className="mt-1 text-[20px] font-medium leading-none text-go">{formatDuration(p.route.duration)}</p>
              </div>
              <div className="text-right">
                <p className="text-[9.5px] text-mute">Jarak</p>
                <p className="mt-1 text-[15px] font-medium leading-none">{formatDistance(p.route.distance)}</p>
              </div>
            </div>
            <ol className="no-scrollbar mt-3 flex max-h-[260px] flex-col overflow-y-auto">
              {p.route.steps.map((s, i) => (
                <li key={i} className="flex items-start gap-3 rounded-[10px] px-1.5 py-2 hover:bg-white/[0.03]">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-field text-ink/90">
                    <StepIcon step={s} size={12} />
                  </span>
                  <span className="min-w-0 flex-1 text-[10px] leading-snug">{s.instruction}</span>
                  {s.distance > 0 && <span className="shrink-0 pt-0.5 text-[9px] text-mute">{formatDistance(s.distance)}</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  )
}
