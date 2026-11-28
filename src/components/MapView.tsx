import L from 'leaflet'
import { Compass, Layers, LocateFixed, Minus, Plus, Search } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { formatDistance, formatDuration, type LatLng, type Place, type Route } from '../lib/geo'
import { StepIcon } from './StepIcon'
import { IconButton, cx } from './ui'

export type BaseLayer = 'default' | 'satellite' | 'terrain'

export type MapHandle = {
  flyTo: (p: LatLng, zoom?: number) => void
  center: () => LatLng
  viewbox: () => [number, number, number, number] | undefined
}

export const DEFAULT_CENTER: LatLng = { lat: -6.1754, lng: 106.8272 }
const DEFAULT_ZOOM = 13

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'
const BASES: Record<BaseLayer, Array<{ url: string; opts: L.TileLayerOptions }>> = {
  // Raster fallback for "default" if the vector basemap can't load
  default: [
    { url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, opts: { maxZoom: 16, attribution: 'Tiles &copy; Esri' } },
    { url: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, opts: { maxZoom: 16 } },
  ],
  satellite: [
    { url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, opts: { maxZoom: 19, attribution: 'Imagery &copy; Esri' } },
    { url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, opts: { maxZoom: 19 } },
  ],
  terrain: [
    {
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      opts: { maxZoom: 17, subdomains: 'abc', attribution: '&copy; OpenStreetMap, SRTM | &copy; OpenTopoMap' },
    },
  ],
}
const MAX_ZOOM: Record<BaseLayer, number> = { default: 20, satellite: 19, terrain: 17 }

const pinSvg = (fill: string, size: number) =>
  `<svg class="poi-pin" width="${size}" height="${Math.round(size * 1.28)}" viewBox="0 0 14 18"><path d="M7 0C3.1 0 0 3 0 6.8 0 11.6 7 18 7 18s7-6.4 7-11.2C14 3 10.9 0 7 0z" fill="${fill}"/><circle cx="7" cy="6.8" r="2.6" fill="#0f1a2b"/></svg>`
const resultIcon = L.divIcon({ className: '', iconSize: [16, 20], iconAnchor: [8, 20], html: pinSvg('#3d8bff', 16) })
const selectedIcon = L.divIcon({ className: '', iconSize: [30, 38], iconAnchor: [15, 38], html: `<div class="pin-selected">${pinSvg('#ffffff', 30)}</div>` })
const dot = (cls: string, size: number) =>
  L.divIcon({ className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], html: `<div class="${cls}"></div>` })

type Props = {
  ref?: Ref<MapHandle>
  baseLayer: BaseLayer
  onCycleLayer: () => void
  results: Place[]
  selected: Place | null
  route: Route | null
  alternatives: Route[]
  onPickAlternative: (r: Route) => void
  origin: Place | null
  destination: Place | null
  userLoc: (LatLng & { accuracy: number }) | null
  onMapClick: (p: LatLng) => void
  onPick: (p: Place) => void
  onLocate: () => void
  toast: string | null
  /** Show "search this area" pill (category active and the user moved the map) */
  showAreaSearch: boolean
  onUserMove: () => void
  onAreaSearch: () => void
}

export function MapView(props: Props) {
  const { ref, baseLayer, onCycleLayer, results, selected, route, alternatives, origin, destination, userLoc, onLocate, toast, showAreaSearch, onAreaSearch } = props
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layers = useRef<Record<'base' | 'results' | 'selected' | 'route' | 'user', L.LayerGroup> | null>(null)
  const [vectorFailed, setVectorFailed] = useState(false)
  const handlers = useRef({ onMapClick: props.onMapClick, onPick: props.onPick, onUserMove: props.onUserMove, onPickAlternative: props.onPickAlternative })
  useEffect(() => {
    handlers.current = { onMapClick: props.onMapClick, onPick: props.onPick, onUserMove: props.onUserMove, onPickAlternative: props.onPickAlternative }
  })
  const fittedFor = useRef<Route[] | null>(null)

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom) => {
      const m = map.current
      if (m) m.flyTo([p.lat, p.lng], zoom ?? Math.max(m.getZoom(), 15), { duration: 0.8 })
    },
    center: () => {
      const c = map.current?.getCenter()
      return c ? { lat: c.lat, lng: c.lng } : DEFAULT_CENTER
    },
    viewbox: () => {
      const b = map.current?.getBounds()
      return b ? [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()] : undefined
    },
  }))

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { center: [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], zoom: DEFAULT_ZOOM, zoomControl: false })
    m.attributionControl.setPrefix(false)
    layers.current = {
      base: L.layerGroup().addTo(m),
      route: L.layerGroup().addTo(m),
      results: L.layerGroup().addTo(m),
      user: L.layerGroup().addTo(m),
      selected: L.layerGroup().addTo(m),
    }
    // Delay single clicks so a double-click/double-tap zoom doesn't also drop pins
    let clickTimer: ReturnType<typeof setTimeout> | undefined
    m.on('click', (e: L.LeafletMouseEvent) => {
      clearTimeout(clickTimer)
      clickTimer = setTimeout(() => handlers.current.onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng }), 260)
    })
    m.on('dblclick', () => clearTimeout(clickTimer))
    // Only user gestures (drag / wheel / pinch) count as "moved the map"
    m.on('dragend', () => handlers.current.onUserMove())
    el.current.addEventListener('wheel', () => handlers.current.onUserMove(), { passive: true })

    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    map.current = m
    return () => {
      clearTimeout(clickTimer)
      ro.disconnect()
      m.remove()
      map.current = null
      layers.current = null
    }
  }, [])

  // Base map type
  useEffect(() => {
    const m = map.current
    const g = layers.current?.base
    if (!m || !g) return
    g.clearLayers()
    m.setMaxZoom(MAX_ZOOM[baseLayer])
    const raster = (b: BaseLayer) => BASES[b].forEach((t) => L.tileLayer(t.url, t.opts).addTo(g))
    if (baseLayer !== 'default') {
      raster(baseLayer)
      return
    }
    // Detailed vector map (every OSM road, POI icons); loaded lazily to keep first paint light
    let cancelled = false
    Promise.all([import('./vectorBase'), import('../lib/mapStyle').then((s) => s.loadNavyStyle())])
      .then(([{ createVectorLayer }, style]) => {
        if (!cancelled) createVectorLayer(style).addTo(g)
      })
      .catch(() => {
        if (cancelled) return
        setVectorFailed(true)
        m.setMaxZoom(16)
        raster('default')
      })
    return () => {
      cancelled = true
    }
  }, [baseLayer])

  // Search / category results
  useEffect(() => {
    const g = layers.current?.results
    const m = map.current
    if (!g || !m) return
    g.clearLayers()
    results.forEach((p) =>
      L.marker([p.lat, p.lng], { icon: resultIcon, title: p.name })
        .on('click', () => handlers.current.onPick(p))
        .addTo(g),
    )
    if (results.length > 1)
      m.flyToBounds(L.latLngBounds(results.map((p) => [p.lat, p.lng])), { padding: [60, 60], duration: 0.8, maxZoom: 16 })
  }, [results])

  // Selected place
  useEffect(() => {
    const g = layers.current?.selected
    if (!g) return
    g.clearLayers()
    if (selected) L.marker([selected.lat, selected.lng], { icon: selectedIcon, zIndexOffset: 1000, keyboard: false }).addTo(g)
  }, [selected])

  // Route
  useEffect(() => {
    const g = layers.current?.route
    const m = map.current
    if (!g || !m) return
    g.clearLayers()
    if (origin) L.marker([origin.lat, origin.lng], { icon: dot('route-start', 14), keyboard: false }).addTo(g)
    if (destination) L.marker([destination.lat, destination.lng], { icon: dot('route-target', 22), keyboard: false }).addTo(g)
    if (!route) return
    // Alternatives: muted lines underneath, tap to switch (like Google Maps)
    alternatives.forEach((alt) => {
      L.polyline(alt.coords, { color: '#7d8ba3', weight: 5, opacity: 0.55, lineJoin: 'round' })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          handlers.current.onPickAlternative(alt)
        })
        .addTo(g)
    })
    L.polyline(route.coords, { color: '#4c98ff', weight: 11, opacity: 0.18, lineJoin: 'round', interactive: false }).addTo(g)
    L.polyline(route.coords, { color: '#5aa2ff', weight: 4.5, opacity: 1, lineJoin: 'round', interactive: false }).addTo(g)
    // Fit once per new route set, not when merely switching between alternatives
    const all = [route, ...alternatives]
    const key = all.map((r) => r.distance).sort().join()
    if (fittedFor.current?.map((r) => r.distance).sort().join() !== key) {
      fittedFor.current = all
      m.flyToBounds(L.latLngBounds(all.flatMap((r) => r.coords)), { paddingTopLeft: [60, 60], paddingBottomRight: [70, 130], duration: 0.9 })
    }
  }, [route, alternatives, origin, destination])

  // User location
  useEffect(() => {
    const g = layers.current?.user
    if (!g) return
    g.clearLayers()
    if (!userLoc) return
    L.circle([userLoc.lat, userLoc.lng], { radius: userLoc.accuracy, color: '#3d8bff', weight: 1, opacity: 0.4, fillOpacity: 0.12 }).addTo(g)
    L.marker([userLoc.lat, userLoc.lng], { icon: dot('user-dot', 18), keyboard: false, zIndexOffset: 900 }).addTo(g)
  }, [userLoc])

  const nextTurn = route?.steps.find((_, i) => i > 0)
  const stats = route
    ? [
        { label: 'Belokan berikut', value: formatDistance(route.steps[0]?.distance ?? 0), turn: nextTurn },
        { label: 'Jarak tersisa', value: formatDistance(route.distance) },
        { label: 'Perkiraan waktu', value: formatDuration(route.duration) },
      ]
    : null

  return (
    <section className="anim-rise relative isolate h-full min-h-[360px] overflow-hidden rounded-[22px] bg-[#10161f]" style={{ animationDelay: '0.1s' }}>
      {/* Leaflet owns the map element's classes, so the tint lives on a wrapper React may re-render */}
      <div className={cx('absolute inset-0', baseLayer === 'default' && vectorFailed && 'map-tint')}>
        <div ref={el} className="absolute inset-0" aria-label="Peta" />
      </div>

      <div className="pointer-events-none absolute inset-0 z-[400] rounded-[22px] shadow-[inset_0_0_60px_rgba(5,10,18,0.55)]" />

      {showAreaSearch && !toast && (
        <button
          type="button"
          onClick={onAreaSearch}
          className="anim-pop absolute left-1/2 top-4 z-[600] flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-panel px-4 py-2 text-[11px] font-medium shadow-[0_10px_24px_rgba(0,0,0,0.4)] ring-1 ring-white/10 transition hover:bg-panel-2 active:scale-95"
        >
          <Search size={13} className="text-brand-soft" /> Cari di area ini
        </button>
      )}

      {toast && (
        <div key={toast} className="map-glass anim-pop absolute left-1/2 top-4 z-[600] max-w-[80%] -translate-x-1/2 rounded-full px-4 py-2 text-center text-[11px]">
          {toast}
        </div>
      )}

      <IconButton
        variant="brand"
        size={34}
        aria-label="Kembali ke pusat peta"
        className="absolute right-4 top-4 z-[500]"
        onClick={() => map.current?.flyTo([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], DEFAULT_ZOOM, { duration: 0.8 })}
      >
        <Compass size={16} strokeWidth={2} />
      </IconButton>

      {/* Map control stack: layers, my location, zoom */}
      <div
        className={cx(
          'absolute right-4 z-[500] flex flex-col items-center gap-2 transition-[bottom] duration-300',
          stats ? 'bottom-[92px] sm:bottom-[104px]' : 'bottom-4',
        )}
      >
        <MapCtl label="Ganti jenis peta" onClick={onCycleLayer}>
          <Layers size={15} />
        </MapCtl>
        <MapCtl label="Lokasi saya" onClick={onLocate} active={!!userLoc}>
          <LocateFixed size={15} />
        </MapCtl>
        <div className="map-glass flex flex-col overflow-hidden rounded-full">
          <button type="button" aria-label="Perbesar" onClick={() => map.current?.zoomIn()} className="grid h-9 w-9 cursor-pointer place-items-center text-ink/90 hover:bg-white/10">
            <Plus size={15} />
          </button>
          <span className="mx-2 h-px bg-white/10" />
          <button type="button" aria-label="Perkecil" onClick={() => map.current?.zoomOut()} className="grid h-9 w-9 cursor-pointer place-items-center text-ink/90 hover:bg-white/10">
            <Minus size={15} />
          </button>
        </div>
      </div>

      {stats && (
        <div className="absolute inset-x-3 bottom-3 z-[500] grid grid-cols-3 gap-2 pr-0 sm:inset-x-4 sm:bottom-4 sm:gap-3">
          {stats.map((s, i) => (
            <div
              key={s.label}
              className="map-glass anim-rise flex items-center justify-center gap-2.5 rounded-[18px] px-2 py-3 sm:px-3 sm:py-3.5"
              style={{ animationDelay: `${i * 0.06}s` }}
            >
              {s.turn && <StepIcon step={s.turn} size={26} className="hidden shrink-0 sm:block" />}
              <div className="min-w-0 text-center">
                <p className="truncate text-[8.5px] text-mute sm:text-[9.5px]">{s.label}</p>
                <p className="mt-0.5 whitespace-nowrap text-[14px] font-medium sm:text-[20px]">{s.value}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function MapCtl({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        'map-glass grid h-9 w-9 cursor-pointer place-items-center rounded-full transition hover:brightness-125 active:scale-95',
        active ? 'text-brand-soft' : 'text-ink/90',
      )}
    >
      {children}
    </button>
  )
}
