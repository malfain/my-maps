import { Bookmark, BookmarkCheck, ChevronRight, MapPin, Navigation, Share2, X } from 'lucide-react'
import { formatCoords, formatDistance, haversine, type LatLng, type Place } from '../lib/geo'
import { IconButton, cx } from './ui'

/** Bite-shaped cut-out in the top-right corner where the round button sits. */
const notchMask = 'radial-gradient(circle 25px at calc(100% - 17px) 17px, transparent 24.5px, #000 25px)'

type Props = {
  place: Place
  userLoc: LatLng | null
  saved: boolean
  hasNext: boolean
  onNext: () => void
  onClose: () => void
  onToggleSave: () => void
  onShare: () => void
  onDirections: () => void
}

export function PlaceCard({ place, userLoc, saved, hasNext, onNext, onClose, onToggleSave, onShare, onDirections }: Props) {
  const dist = userLoc ? formatDistance(haversine(userLoc, place)) : '—'
  return (
    <div className="anim-rise relative" style={{ animationDelay: '0.05s' }}>
      <section className="panel p-4 pb-3.5" style={{ WebkitMaskImage: notchMask, maskImage: notchMask }}>
        <div key={place.id} className="anim-pop">
          <header className="flex items-center gap-3 pr-11">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] ring-1 ring-[#4a4d52]">
              <MapPin size={15} strokeWidth={1.7} />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[11px] font-medium">{place.name}</p>
              <p className="mt-0.5 truncate text-[9px] capitalize text-mute">{place.kind ?? 'Lokasi'} • {formatCoords(place)}</p>
            </div>
          </header>

          <div className="mt-4 grid grid-cols-[0.8fr_1.5fr] items-start gap-2">
            <div>
              <p className="text-[9.5px] text-mute">Jarak</p>
              <p className="mt-1.5 text-[20px] font-medium leading-none">{dist}</p>
              {!userLoc && <p className="mt-1 text-[8px] text-dim">Aktifkan lokasi</p>}
            </div>
            <div className="grid grid-cols-[14px_1fr] gap-x-2.5">
              <div className="flex flex-col items-center pt-[3px]">
                <span className="h-[10px] w-[10px] rounded-full bg-brand shadow-[0_0_8px_rgba(61,139,255,0.7)]" />
                <span className="h-[22px] w-px bg-[#6a6d73]" />
                <span className="h-[10px] w-[10px] rounded-full border-[1.5px] border-ink" />
              </div>
              <div className="flex min-w-0 flex-col justify-between text-[9.5px]">
                <div>
                  <p className="font-medium">Lokasi Anda</p>
                  <p className="truncate text-[8.5px] text-mute">{userLoc ? formatCoords(userLoc) : 'Belum diketahui'}</p>
                </div>
                <div className="mt-2">
                  <p className="truncate font-medium">{place.name}</p>
                  <p className="line-clamp-2 text-[8.5px] text-mute">{place.address || formatCoords(place)}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-[14px] bg-panel-2 py-2 pl-2 pr-2">
            <IconButton size={30} aria-label={saved ? 'Hapus dari tersimpan' : 'Simpan tempat'} onClick={onToggleSave} className={cx('ring-1 ring-[#45474c]', saved && 'text-brand-soft')}>
              {saved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
            </IconButton>
            <IconButton size={30} aria-label="Bagikan" onClick={onShare} className="ring-1 ring-[#45474c]">
              <Share2 size={13} />
            </IconButton>
            {hasNext && (
              <IconButton size={30} aria-label="Hasil berikutnya" title="Hasil berikutnya" onClick={onNext} className="ring-1 ring-[#45474c]">
                <ChevronRight size={14} />
              </IconButton>
            )}
            <button type="button" onClick={onDirections} className="min-w-0 flex-1 cursor-pointer pl-1 text-left leading-tight">
              <p className="truncate text-[10.5px] font-medium">Petunjuk arah</p>
              <p className="mt-0.5 text-[8.5px] text-mute">{userLoc ? 'Dari lokasi Anda' : 'Pilih titik awal'}</p>
            </button>
            <IconButton variant="go" size={30} aria-label="Mulai rute" onClick={onDirections}>
              <Navigation size={13} strokeWidth={2} />
            </IconButton>
          </div>
        </div>
      </section>

      <IconButton variant="dark" size={34} aria-label="Tutup" className="absolute right-0 top-0" onClick={onClose}>
        <X size={15} />
      </IconButton>
    </div>
  )
}
