import { ArrowDownUp, Bike, Car, Footprints, Loader2, Motorbike, Navigation, Plus, ShieldAlert, ShieldCheck, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatDistance, formatDuration, type LatLng, type Place, type Route, type TravelMode } from '../lib/geo'
import { congestion, type TripTraffic } from '../lib/traffic'
import { PlaceSearch } from './places'
import { StepIcon } from './StepIcon'
import { cx } from './ui'

const MODES: Array<{ key: TravelMode; label: string; icon: LucideIcon }> = [
  { key: 'motor', label: 'Motor', icon: Motorbike },
  { key: 'car', label: 'Mobil', icon: Car },
  { key: 'bike', label: 'Sepeda', icon: Bike },
  { key: 'foot', label: 'Jalan', icon: Footprints },
]

export type GgInfo = {
  active: boolean
  date: number
  oddDate: boolean
  plateDigit: number | null
  isEV: boolean
  avoid: boolean
  /** Plate not allowed right now (car, rule in force, wrong parity) */
  restricted: boolean
  avoidFailed: boolean
  roadsByRoute: string[][]
  onPlate: (d: number | null) => void
  onEV: (v: boolean) => void
  onAvoid: (v: boolean) => void
}

type Props = {
  origin: Place | null
  destination: Place | null
  mode: TravelMode
  routes: Route[]
  routeIndex: number
  onRouteIndex: (i: number) => void
  avoidTolls: boolean
  onAvoidTolls: (v: boolean) => void
  loading: boolean
  error: string | null
  userLoc: (LatLng & { accuracy: number }) | null
  getCenter: () => LatLng | undefined
  onOrigin: (p: Place) => void
  onDestination: (p: Place) => void
  onMode: (m: TravelMode) => void
  gg: GgInfo
  traffic: TripTraffic | null
  trafficEnabled: boolean
  via: Place | null
  onVia: (p: Place) => void
  onRemoveVia: () => void
  onStart: () => void
  onSwap: () => void
  onClear: () => void
}

export function DirectionsPanel(p: Props) {
  const route = p.routes[p.routeIndex] ?? null
  const [from, setFrom] = useState(p.origin?.name ?? '')
  const [to, setTo] = useState(p.destination?.name ?? '')
  const [viaText, setViaText] = useState(p.via?.name ?? '')
  const [showVia, setShowVia] = useState(!!p.via)
  useEffect(() => setViaText(p.via?.name ?? ''), [p.via])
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
            setViaText('')
            setShowVia(false)
            p.onClear()
          }}
          aria-label="Bersihkan rute" className="cursor-pointer text-mute transition-colors hover:text-ink">
          <X size={16} />
        </button>
      </header>

      <div className="mt-3 grid grid-cols-4 gap-1 rounded-full bg-field p-1">
        {MODES.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => p.onMode(key)}
            className={cx(
              'flex cursor-pointer items-center justify-center gap-1 rounded-full py-[6px] text-[9px] transition-colors duration-200',
              p.mode === key ? 'glow-brand text-white' : 'text-mute hover:text-ink',
            )}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3.5 grid grid-cols-[14px_1fr_30px] items-center gap-x-2.5">
        <div className="flex flex-col items-center self-stretch py-3" style={{ gridRow: `span ${showVia ? 3 : 2}` }}>
          <span className="h-[10px] w-[10px] shrink-0 rounded-full bg-brand shadow-[0_0_8px_rgba(61,139,255,0.7)]" />
          <span className="my-1 w-px flex-1 border-l border-dashed border-[#6a6d73]" />
          {showVia && (
            <>
              <span className="h-[10px] w-[10px] shrink-0 rounded-full border-[2px] border-[#f5b942]" />
              <span className="my-1 w-px flex-1 border-l border-dashed border-[#6a6d73]" />
            </>
          )}
          <span className="h-[10px] w-[10px] shrink-0 rounded-full border-[1.5px] border-ink" />
        </div>
        <div className="flex flex-col gap-2" style={{ gridRow: `span ${showVia ? 3 : 2}` }}>
          <PlaceSearch dense placeholder="Lokasi awal" value={from} onValueChange={setFrom} onPick={p.onOrigin} getCenter={p.getCenter} userLoc={p.userLoc} pickedLabel={p.origin?.name} />
          {showVia && (
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <PlaceSearch dense pasteable placeholder="Titik jemput" value={viaText} onValueChange={setViaText} onPick={p.onVia} getCenter={p.getCenter} userLoc={p.userLoc} pickedLabel={p.via?.name} />
              </div>
              <button
                type="button"
                aria-label="Hapus titik jemput"
                onClick={() => {
                  setShowVia(false)
                  setViaText('')
                  p.onRemoveVia()
                }}
                className="cursor-pointer text-mute hover:text-ink"
              >
                <X size={14} />
              </button>
            </div>
          )}
          <PlaceSearch dense pasteable placeholder={showVia ? 'Tujuan antar' : 'Pilih tujuan'} value={to} onValueChange={setTo} onPick={p.onDestination} getCenter={p.getCenter} userLoc={p.userLoc} pickedLabel={p.destination?.name} />
        </div>
        <button
          type="button"
          aria-label="Tukar awal dan tujuan"
          onClick={p.onSwap}
          className="grid h-[30px] w-[30px] cursor-pointer place-items-center self-center rounded-full text-mute ring-1 ring-[#45474c] transition hover:text-ink active:scale-95"
          style={{ gridRow: `span ${showVia ? 3 : 2}` }}
        >
          <ArrowDownUp size={13} />
        </button>
      </div>
      {!showVia && (
        <button type="button" onClick={() => setShowVia(true)} className="mt-2 flex cursor-pointer items-center gap-1.5 self-start pl-6 text-[10px] text-brand-soft hover:underline">
          <Plus size={12} /> Tambah titik jemput
        </button>
      )}

      {p.mode === 'car' && (
        <label className="mt-3 flex cursor-pointer items-center justify-between rounded-[10px] bg-field px-3 py-2 text-[10px]">
          <span>Hindari jalan tol</span>
          <input type="checkbox" checked={p.avoidTolls} onChange={(e) => p.onAvoidTolls(e.target.checked)} className="peer sr-only" />
          <span className="relative h-[18px] w-8 rounded-full bg-[#45474c] transition-colors peer-checked:bg-brand after:absolute after:left-[2px] after:top-[2px] after:h-[14px] after:w-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
        </label>
      )}
      {p.mode === 'car' && <GanjilGenap gg={p.gg} roads={p.gg.roadsByRoute[p.routeIndex] ?? []} />}
      {p.mode === 'motor' && <p className="mt-2.5 px-1 text-[9px] text-mute">Mode motor otomatis menghindari jalan tol dan memakai jalan kecil.</p>}

      <div className="mt-3.5 border-t border-line pt-3">
        {p.loading && (
          <p className="flex items-center justify-center gap-2 py-4 text-[10px] text-mute">
            <Loader2 size={13} className="animate-spin" /> Menghitung rute…
          </p>
        )}
        {!p.loading && p.error && <p className="py-4 text-center text-[10px] text-[#ff8a8a]">{p.error}</p>}
        {!p.loading && !p.error && !route && (
          <p className="py-4 text-center text-[10px] text-mute">Pilih titik awal & tujuan, atau klik peta lalu tekan “Rute”.</p>
        )}
        {!p.loading && route && (
          <div key={route.distance} className="anim-pop">
            {p.routes.length > 1 && (
              <div className="no-scrollbar -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1">
                {p.routes.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => p.onRouteIndex(i)}
                    className={cx(
                      'shrink-0 cursor-pointer rounded-[10px] px-2.5 py-1.5 text-left transition-colors',
                      i === p.routeIndex ? 'bg-brand/20 ring-1 ring-brand' : 'bg-field hover:bg-[#35373c]',
                    )}
                  >
                    <p className={cx('text-[10.5px] font-medium', i === p.routeIndex && 'text-brand-soft')}>{formatDuration(r.duration)}</p>
                    <p className="text-[8.5px] text-mute">
                      {formatDistance(r.distance)}
                      {i === 0 ? ' · Tercepat' : ''}
                    </p>
                    {p.mode === 'car' && p.gg.restricted && (
                      <p className={cx('mt-0.5 text-[8px] font-semibold', p.gg.roadsByRoute[i]?.length ? 'text-[#ff8a8a]' : 'text-go')}>
                        {p.gg.roadsByRoute[i]?.length ? 'Lewat ganjil genap' : 'Bebas ganjil genap'}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[9.5px] text-mute">{p.traffic ? 'Waktu tempuh (lalu lintas saat ini)' : 'Waktu tempuh'}</p>
                <p className="mt-1 text-[20px] font-medium leading-none text-go">{formatDuration(p.traffic?.travelSeconds ?? route.duration)}</p>
              </div>
              <div className="text-right">
                <p className="text-[9.5px] text-mute">Jarak</p>
                <p className="mt-1 text-[15px] font-medium leading-none">{formatDistance(route.distance)}</p>
              </div>
            </div>
            {p.traffic && <TrafficBadge traffic={p.traffic} />}
            {!p.trafficEnabled && (p.mode === 'car' || p.mode === 'motor') && (
              <p className="mt-2 text-[9px] leading-relaxed text-dim">Info kemacetan live belum aktif (butuh kunci TomTom gratis).</p>
            )}
            <button
              type="button"
              onClick={p.onStart}
              className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-go py-2.5 text-[12px] font-semibold shadow-[0_8px_20px_rgba(92,192,122,0.35)] transition hover:brightness-110 active:scale-[0.98]"
            >
              <Navigation size={14} strokeWidth={2.4} /> Mulai navigasi
            </button>
            <ol className="no-scrollbar mt-3 flex max-h-[260px] flex-col overflow-y-auto">
              {route.steps.map((s, i) => (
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

function GanjilGenap({ gg, roads }: { gg: GgInfo; roads: string[] }) {
  const parity = (odd: boolean) => (odd ? 'ganjil' : 'genap')
  return (
    <div className="mt-3 rounded-[12px] bg-field px-3 py-2.5 text-[10px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">Ganjil genap Jakarta</span>
        <span className={cx('rounded-full px-2 py-0.5 text-[8.5px] font-semibold', gg.active ? 'bg-[#f5b942]/20 text-[#f5b942]' : 'bg-white/5 text-mute')}>
          {gg.active ? 'Sedang berlaku' : 'Tidak berlaku sekarang'}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-mute">Angka terakhir pelat</span>
        <div className="flex gap-1">
          {Array.from({ length: 10 }, (_, d) => (
            <button
              key={d}
              type="button"
              onClick={() => gg.onPlate(gg.plateDigit === d ? null : d)}
              className={cx(
                'grid h-[22px] w-[18px] cursor-pointer place-items-center rounded-[6px] text-[10px] transition-colors',
                gg.plateDigit === d ? 'bg-brand font-semibold text-white' : 'bg-[#26282c] text-ink/80 hover:bg-[#303237]',
              )}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      <label className="mt-2 flex cursor-pointer items-center gap-2 text-mute">
        <input type="checkbox" checked={gg.isEV} onChange={(e) => gg.onEV(e.target.checked)} className="accent-[#3d8bff]" />
        Mobil listrik (bebas ganjil genap)
      </label>
      <p className="mt-2 leading-relaxed text-mute">
        Hari ini tanggal {gg.date} ({parity(gg.oddDate)}).
        {gg.plateDigit !== null && ` Pelat ${gg.plateDigit} (${parity(gg.plateDigit % 2 === 1)}) ${gg.plateDigit % 2 === 1 === gg.oddDate ? 'boleh lewat' : 'tidak boleh lewat'} hari ini.`}{' '}
        Berlaku Senin–Jumat 06.00–10.00 & 16.00–21.00, tidak berlaku saat libur nasional.
      </p>

      {gg.restricted && (
        <div className={cx('mt-2.5 flex items-start gap-2 rounded-[10px] px-2.5 py-2', roads.length ? 'bg-[#e5484d]/15' : 'bg-go/10')}>
          {roads.length ? <ShieldAlert size={14} className="mt-px shrink-0 text-[#ff8a8a]" /> : <ShieldCheck size={14} className="mt-px shrink-0 text-go" />}
          <div className="min-w-0 flex-1">
            <p className={cx('font-medium', roads.length ? 'text-[#ff8a8a]' : 'text-go')}>
              {roads.length ? `Rute ini lewat ruas ganjil genap: ${roads.join(', ')}` : 'Rute ini bebas ruas ganjil genap'}
            </p>
            {gg.avoidFailed && <p className="mt-0.5 text-mute">Tidak semua ruas bisa dihindari. Coba rute lain atau berangkat di luar jam berlaku.</p>}
          </div>
        </div>
      )}
      {gg.restricted && (
        <label className="mt-2 flex cursor-pointer items-center justify-between">
          <span>Hindari ruas ganjil genap</span>
          <input type="checkbox" checked={gg.avoid} onChange={(e) => gg.onAvoid(e.target.checked)} className="peer sr-only" />
          <span className="relative h-[18px] w-8 rounded-full bg-[#45474c] transition-colors peer-checked:bg-brand after:absolute after:left-[2px] after:top-[2px] after:h-[14px] after:w-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
        </label>
      )}
    </div>
  )
}

function TrafficBadge({ traffic }: { traffic: TripTraffic }) {
  const c = congestion(traffic.delaySeconds, traffic.travelSeconds)
  const tone = { go: 'bg-go/12 text-go', warn: 'bg-[#f5b942]/15 text-[#f5b942]', bad: 'bg-[#e5484d]/15 text-[#ff8a8a]' }[c.tone]
  const worst = [...traffic.jams].sort((a, b) => b.delaySeconds - a.delaySeconds)[0]
  return (
    <div className={cx('mt-2.5 rounded-[10px] px-2.5 py-2 text-[10px]', tone)}>
      <p className="font-semibold">
        {c.label}
        {traffic.delaySeconds >= 60 && ` · +${formatDuration(traffic.delaySeconds)} karena macet`}
      </p>
      {traffic.jams.length > 0 && (
        <p className="mt-0.5 text-mute">
          {traffic.jams.length} titik padat/macet di rute
          {worst && worst.delaySeconds >= 60 ? `, terparah +${formatDuration(worst.delaySeconds)}` : ''}
        </p>
      )}
    </div>
  )
}
