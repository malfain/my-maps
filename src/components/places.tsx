import { ClipboardPaste, Crosshair, Loader2, LocateFixed, MapPin, Search, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { autocomplete, formatCoords, formatDistance, haversine, type LatLng, type Place } from '../lib/geo'
import { parseLocationText } from '../lib/nav'
import { usePlaceSearch } from '../lib/hooks'
import { cx } from './ui'

export function PlaceRow({
  place,
  onClick,
  from,
  active,
  icon,
  trailing,
}: {
  place: Place
  onClick: () => void
  from?: LatLng | null
  active?: boolean
  icon?: ReactNode
  trailing?: ReactNode
}) {
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onClick}
        className={cx(
          'flex w-full cursor-pointer items-center gap-3 rounded-[10px] px-2 py-2 text-left transition-colors duration-200',
          active ? 'bg-[#2f3135]' : 'hover:bg-white/[0.03]',
        )}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-field text-mute">{icon ?? <MapPin size={13} />}</span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[10.5px] font-medium">{place.name}</span>
          <span className="mt-0.5 block truncate text-[8.5px] text-mute">{[place.kind, place.address].filter(Boolean).join(' · ')}</span>
        </span>
        {from && <span className="shrink-0 text-[9.5px] font-medium text-ink/80">{formatDistance(haversine(from, place))}</span>}
        {trailing && <span className="w-5 shrink-0" />}
      </button>
      {trailing && <span className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</span>}
    </li>
  )
}

/** Search field with live place suggestions underneath. */
export function PlaceSearch({
  placeholder,
  value,
  onValueChange,
  onPick,
  getCenter,
  userLoc,
  pickedLabel,
  dense,
  pasteable,
}: {
  placeholder: string
  value: string
  onValueChange: (v: string) => void
  onPick: (p: Place) => void
  getCenter: () => LatLng | undefined
  userLoc?: (LatLng & { accuracy: number }) | null
  /** Label of the place currently chosen for this field (never searched again) */
  pickedLabel?: string
  dense?: boolean
  /** Show a button that fills the field from the clipboard (address, coordinates or a map link) */
  pasteable?: boolean
}) {
  const [focused, setFocused] = useState(false)
  const [lastPicked, setLastPicked] = useState<string>()
  const { results, loading } = usePlaceSearch(value, getCenter, pickedLabel ?? lastPicked)
  const coords = parseLocationText(value)
  const showList = focused && (results.length > 0 || !!coords || (dense && userLoc !== undefined))
  const [pasting, setPasting] = useState(false)

  const pasteFromClipboard = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) return
      onValueChange(text.slice(0, 120))
      const at = parseLocationText(text)
      if (at) return pick({ id: `pin-${at.lat},${at.lng}`, name: 'Titik dari tautan', address: formatCoords(at), ...at })
      setPasting(true)
      const [first] = await autocomplete(text.split('\n')[0].slice(0, 120), getCenter())
      if (first) pick(first)
    } catch {
      /* clipboard permission denied: the user can still paste into the field manually */
    } finally {
      setPasting(false)
    }
  }

  const pick = (p: Place) => {
    setLastPicked(p.name)
    setFocused(false)
    onPick(p)
  }

  return (
    <div className="relative">
      <label
        className={cx(
          'flex items-center gap-2.5 rounded-full bg-field px-3.5 text-mute focus-within:ring-1 focus-within:ring-brand/60',
          dense ? 'h-8' : 'h-9',
        )}
      >
        {!dense && (loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />)}
        <input
          value={value}
          onChange={(e) => {
            onValueChange(e.target.value)
            setFocused(true)
          }}
          onFocus={() => setFocused(true)}
          // Tapping an already-focused field (e.g. right after a pick) should reopen the list
          onClick={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !loading && results[0]) pick(results[0])
            if (e.key === 'Escape') setFocused(false)
          }}
          placeholder={placeholder}
          className="w-full min-w-0 bg-transparent text-[11px] text-ink placeholder:text-mute focus:outline-none"
        />
        {dense && (loading || pasting) && <Loader2 size={12} className="shrink-0 animate-spin" />}
        {pasteable && !value && (
          <button
            type="button"
            aria-label="Tempel alamat"
            title="Tempel alamat / link peta"
            onMouseDown={(e) => e.preventDefault()}
            onClick={pasteFromClipboard}
            className="shrink-0 cursor-pointer hover:text-ink"
          >
            <ClipboardPaste size={13} />
          </button>
        )}
        {value && (
          <button
            type="button"
            aria-label="Hapus"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onValueChange('')}
            className="shrink-0 cursor-pointer hover:text-ink"
          >
            <X size={13} />
          </button>
        )}
      </label>

      {showList && (
        <ul
          // Keep input focus while pressing an item so the click always lands
          onMouseDown={(e) => e.preventDefault()}
          className="anim-pop absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-[260px] overflow-y-auto rounded-[14px] bg-[#1c1e21] p-1.5 shadow-[0_14px_32px_rgba(0,0,0,0.5)] ring-1 ring-white/5"
        >
          {coords && (
            <PlaceRow
              place={{ id: 'coords', name: 'Titik koordinat', address: formatCoords(coords), lat: coords.lat, lng: coords.lng }}
              icon={<Crosshair size={13} className="text-brand-soft" />}
              onClick={() => pick({ id: `pin-${coords.lat},${coords.lng}`, name: 'Titik dari tautan', address: formatCoords(coords), ...coords })}
            />
          )}
          {dense && userLoc !== undefined && (
            <PlaceRow
              place={{ id: 'me', name: 'Lokasi Anda', address: userLoc ? 'Lokasi saat ini' : 'Izinkan akses lokasi', lat: 0, lng: 0 }}
              icon={<LocateFixed size={13} className="text-brand-soft" />}
              onClick={() => pick({ id: 'me', name: 'Lokasi Anda', address: '', lat: userLoc?.lat ?? NaN, lng: userLoc?.lng ?? NaN })}
            />
          )}
          {results.map((p) => (
            <PlaceRow key={p.id} place={p} onClick={() => pick(p)} from={userLoc} />
          ))}
        </ul>
      )}
    </div>
  )
}
