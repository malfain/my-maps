import { Compass, Layers, LocateFixed, Minus, Plus, Search, TrafficCone } from 'lucide-react'
import * as maplibregl from 'maplibre-gl'
import type { Feature, FeatureCollection } from 'geojson'
import type { GeoJSONSource, LngLatLike, StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { formatDistance, formatDuration, type LatLng, type Place, type Route } from '../lib/geo'
import type { Progress } from '../lib/nav'
import { trafficTileUrl, TOMTOM_KEY, type TripTraffic } from '../lib/traffic'
import type { NavFix } from '../lib/useNavigation'
import { NavHUD } from './NavHUD'
import { DEM_SOURCE, loadNavyStyle, rasterStyle } from '../lib/mapStyle'
import { StepIcon } from './StepIcon'
import { IconButton, cx } from './ui'

// MapLibre resolves its worker next to its own module file, which bundlers don't emit; point it explicitly
maplibregl.setWorkerUrl(workerUrl)

export type BaseLayer = 'default' | 'satellite' | 'terrain'

export type MapHandle = {
  flyTo: (p: LatLng, zoom?: number) => void
  center: () => LatLng
  viewbox: () => [number, number, number, number] | undefined
}

export const DEFAULT_CENTER: LatLng = { lat: -6.1754, lng: 106.8272 }
const DEFAULT_ZOOM = 13

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'
const RASTER: Record<Exclude<BaseLayer, 'default'> | 'fallback', StyleSpecification> = {
  satellite: rasterStyle([
    { tiles: [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`], maxzoom: 19, attribution: 'Imagery &copy; Esri' },
    { tiles: [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`], maxzoom: 19 },
  ]),
  terrain: rasterStyle([
    {
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
      maxzoom: 17,
      attribution: '&copy; OpenStreetMap, SRTM | &copy; OpenTopoMap',
    },
  ]),
  // Used for "default" if the vector basemap can't load
  fallback: rasterStyle([
    { tiles: [`${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`], maxzoom: 16, attribution: 'Tiles &copy; Esri' },
    { tiles: [`${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`], maxzoom: 16 },
  ]),
}
const MAX_ZOOM: Record<BaseLayer, number> = { default: 20, satellite: 19, terrain: 17 }
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const FIT_PADDING = { top: 60, left: 60, right: 70, bottom: 130 }

const pinSvg = (fill: string, size: number) =>
  `<svg class="poi-pin" width="${size}" height="${Math.round(size * 1.28)}" viewBox="0 0 14 18"><path d="M7 0C3.1 0 0 3 0 6.8 0 11.6 7 18 7 18s7-6.4 7-11.2C14 3 10.9 0 7 0z" fill="${fill}"/><circle cx="7" cy="6.8" r="2.6" fill="#0f1a2b"/></svg>`

function htmlMarker(html: string, at: LatLng, anchor: 'bottom' | 'center', onClick?: () => void) {
  const el = document.createElement('div')
  el.innerHTML = html
  if (onClick) {
    el.style.cursor = 'pointer'
    el.addEventListener('click', onClick)
  }
  return new maplibregl.Marker({ element: el, anchor }).setLngLat([at.lng, at.lat])
}

function circlePolygon(c: LatLng, radius: number, steps = 48): Feature {
  const coords: Array<[number, number]> = []
  const dLat = radius / 111320
  const dLng = radius / (111320 * Math.cos((c.lat * Math.PI) / 180))
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    coords.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)])
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } }
}

const line = (r: Route, props: Record<string, unknown> = {}): Feature => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'LineString', coordinates: r.coords.map(([lat, lng]) => [lng, lat]) },
})

function boundsOf(points: Array<[number, number]>) {
  const b = new maplibregl.LngLatBounds()
  points.forEach(([lat, lng]) => b.extend([lng, lat]))
  return b
}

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
  via: Place | null
  traffic: TripTraffic | null
  showTraffic: boolean
  onToggleTraffic: () => void
  userLoc: (LatLng & { accuracy: number }) | null
  onMapClick: (p: LatLng) => void
  onPick: (p: Place) => void
  onLocate: () => void
  toast: string | null
  /** Show "search this area" pill (category active and the user moved the map) */
  showAreaSearch: boolean
  onUserMove: () => void
  onAreaSearch: () => void
  /** Turn-by-turn mode: fullscreen, camera follows the driver */
  nav: { fix: NavFix | null; heading: number | null; progress: Progress | null; muted: boolean; onToggleMute: () => void; onEnd: () => void } | null
}

export function MapView(props: Props) {
  const { ref, baseLayer, onCycleLayer, results, selected, route, alternatives, origin, destination, via, traffic, showTraffic, onToggleTraffic, userLoc, onLocate, toast, showAreaSearch, onAreaSearch, nav } =
    props
  const navigating = !!nav
  const [following, setFollowing] = useState(true)
  const navRef = useRef(navigating)
  navRef.current = navigating
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const [styleReady, setStyleReady] = useState(0) // bumps on every (re)loaded style
  // False between setStyle() and 'style.load': touching sources/layers then throws "Style is not done loading"
  const styleOk = useRef(false)
  const [vectorFailed, setVectorFailed] = useState(false)
  const [is3D, setIs3D] = useState(false)
  const [bearing, setBearing] = useState(0)
  const handlers = useRef({ onMapClick: props.onMapClick, onPick: props.onPick, onUserMove: props.onUserMove, onPickAlternative: props.onPickAlternative })
  const altsRef = useRef<Route[]>([])
  useEffect(() => {
    handlers.current = { onMapClick: props.onMapClick, onPick: props.onPick, onUserMove: props.onUserMove, onPickAlternative: props.onPickAlternative }
    altsRef.current = alternatives
  })
  const fittedFor = useRef<string | null>(null)

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom) => {
      const m = map.current
      if (m) m.flyTo({ center: [p.lng, p.lat], zoom: zoom ?? Math.max(m.getZoom(), 15), duration: 800 })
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

  // --- Map lifecycle -------------------------------------------------------
  useEffect(() => {
    if (!el.current) return
    const m = new maplibregl.Map({
      container: el.current,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#121b2b' } }] },
      center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat],
      zoom: DEFAULT_ZOOM,
      maxPitch: 75,
      attributionControl: false,
    })
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
    m.on('style.load', () => {
      styleOk.current = true
      setStyleReady((n) => n + 1)
    })
    // Start with the credits collapsed to the (i) button so they don't cover the map
    // MapLibre re-expands it whenever the credits change (style switch, new source), so collapse after each settle
    const collapseAttrib = () => {
      const attrib = el.current?.querySelector('.maplibregl-ctrl-attrib')
      attrib?.classList.remove('maplibregl-compact-show')
      attrib?.removeAttribute('open')
    }
    m.on('style.load', () => m.once('idle', collapseAttrib))
    m.on('rotate', () => setBearing(m.getBearing()))
    m.on('pitchend', () => setIs3D(m.getPitch() > 10))

    // Delay single clicks so a double-click/double-tap zoom doesn't also drop pins
    let clickTimer: ReturnType<typeof setTimeout> | undefined
    m.on('click', (e) => {
      const target = e.originalEvent?.target as HTMLElement | null
      if (target?.closest?.('.maplibregl-marker')) return
      if (m.getLayer('alt-line') && m.queryRenderedFeatures(e.point, { layers: ['alt-line'] }).length) return
      clearTimeout(clickTimer)
      clickTimer = setTimeout(() => handlers.current.onMapClick({ lat: e.lngLat.lat, lng: e.lngLat.lng }), 260)
    })
    m.on('dblclick', () => clearTimeout(clickTimer))
    // Only user gestures (drag / wheel / pinch) count as "moved the map"
    m.on('dragend', () => handlers.current.onUserMove())
    // Panning during navigation pauses the follow camera (a "Pusatkan" button brings it back)
    m.on('dragstart', () => navRef.current && setFollowing(false))
    el.current.addEventListener('wheel', () => handlers.current.onUserMove(), { passive: true })

    map.current = m
    if (import.meta.env.DEV) (window as unknown as { __map: unknown }).__map = m // handy for debugging in the console
    return () => {
      clearTimeout(clickTimer)
      m.remove()
      map.current = null
    }
  }, [])

  // --- Base map type -------------------------------------------------------
  useEffect(() => {
    const m = map.current
    if (!m) return
    let cancelled = false
    const apply = (style: StyleSpecification) => {
      styleOk.current = false
      m.setStyle(style, { diff: false })
    }
    m.setMaxZoom(MAX_ZOOM[baseLayer])
    if (baseLayer !== 'default') {
      apply(RASTER[baseLayer])
    } else {
      loadNavyStyle()
        .then((style) => !cancelled && apply(style))
        .catch(() => {
          if (cancelled) return
          setVectorFailed(true)
          m.setMaxZoom(16)
          apply(RASTER.fallback)
        })
    }
    return () => {
      cancelled = true
    }
  }, [baseLayer])

  // --- Overlay layers (re-created after every style switch) ---------------
  useEffect(() => {
    const m = map.current
    if (!m || !styleReady || !styleOk.current) return
    if (!m.getSource('acc')) {
      m.addSource('acc', { type: 'geojson', data: EMPTY })
      m.addLayer({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': '#3d8bff', 'fill-opacity': 0.12 } })
      m.addLayer({ id: 'acc-line', type: 'line', source: 'acc', paint: { 'line-color': '#3d8bff', 'line-opacity': 0.4, 'line-width': 1 } })
      m.addSource('alts', { type: 'geojson', data: EMPTY })
      m.addLayer({
        id: 'alt-line',
        type: 'line',
        source: 'alts',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#7d8ba3', 'line-opacity': 0.6, 'line-width': 5 },
      })
      m.addSource('route', { type: 'geojson', data: EMPTY })
      m.addLayer({
        id: 'route-glow',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#4c98ff', 'line-opacity': 0.2, 'line-width': 12, 'line-blur': 2 },
      })
      m.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#5aa2ff', 'line-width': 4.5 },
      })
      // Congested stretches of the trip, drawn over the route like Google's red/orange segments
      m.addSource('jams', { type: 'geojson', data: EMPTY })
      m.addLayer({
        id: 'jam-line',
        type: 'line',
        source: 'jams',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'm'], 4, '#c81e1e', 3, '#ff4d4f', 2, '#ff9f43', '#f5c542'],
          'line-width': 5,
        },
      })
    }
    ;(m.getSource('route') as GeoJSONSource).setData(route ? line(route) : EMPTY)
    ;(m.getSource('alts') as GeoJSONSource).setData(
      route ? { type: 'FeatureCollection', features: alternatives.map((a, i) => line(a, { i })) } : EMPTY,
    )
    ;(m.getSource('acc') as GeoJSONSource).setData(userLoc ? { type: 'FeatureCollection', features: [circlePolygon(userLoc, userLoc.accuracy)] } : EMPTY)
    ;(m.getSource('jams') as GeoJSONSource).setData(
      route && traffic
        ? {
            type: 'FeatureCollection',
            features: traffic.jams.map((j) => ({
              type: 'Feature',
              properties: { m: j.magnitude },
              geometry: { type: 'LineString', coordinates: j.coords.map(([lat, lng]) => [lng, lat]) },
            })),
          }
        : EMPTY,
    )
  }, [styleReady, route, alternatives, userLoc, traffic])

  // Live traffic flow tiles, under the route overlays
  useEffect(() => {
    const m = map.current
    if (!m || !styleReady || !styleOk.current) return
    const has = !!m.getLayer('traffic')
    if (showTraffic && !has && TOMTOM_KEY) {
      m.addSource('traffic', { type: 'raster', tiles: [trafficTileUrl(TOMTOM_KEY)], tileSize: 256, attribution: 'Lalu lintas &copy; TomTom' })
      m.addLayer({ id: 'traffic', type: 'raster', source: 'traffic', paint: { 'raster-opacity': 0.85 } }, m.getLayer('acc-fill') ? 'acc-fill' : undefined)
    } else if (!showTraffic && has) {
      m.removeLayer('traffic')
      m.removeSource('traffic')
    }
  }, [showTraffic, styleReady])

  // Tap an alternative to switch to it (like Google Maps). Layer listeners survive style switches.
  useEffect(() => {
    const m = map.current
    if (!m) return
    const onAlt = (e: maplibregl.MapLayerMouseEvent) => {
      const i = e.features?.[0]?.properties?.i
      const alt = typeof i === 'number' ? altsRef.current[i] : undefined
      if (alt) handlers.current.onPickAlternative(alt)
    }
    const enter = () => (m.getCanvas().style.cursor = 'pointer')
    const leave = () => (m.getCanvas().style.cursor = '')
    m.on('click', 'alt-line', onAlt)
    m.on('mouseenter', 'alt-line', enter)
    m.on('mouseleave', 'alt-line', leave)
    return () => {
      m.off('click', 'alt-line', onAlt)
      m.off('mouseenter', 'alt-line', enter)
      m.off('mouseleave', 'alt-line', leave)
    }
  }, [])

  // Fit once per new route set, not when merely switching between alternatives
  useEffect(() => {
    const m = map.current
    if (!m || !route || navigating) return
    const all = [route, ...alternatives]
    const key = all
      .map((r) => r.distance)
      .sort()
      .join()
    if (fittedFor.current === key) return
    fittedFor.current = key
    m.fitBounds(boundsOf(all.flatMap((r) => r.coords)), { padding: FIT_PADDING, duration: 900, maxZoom: 17 })
  }, [route, alternatives, navigating])

  // --- Navigation camera ----------------------------------------------------
  useEffect(() => {
    const m = map.current
    if (!m) return
    setFollowing(true)
    // The section switches to fullscreen; let the canvas pick up its new size
    requestAnimationFrame(() => m.resize())
    if (!navigating) m.easeTo({ pitch: 0, bearing: 0, duration: 600 })
  }, [navigating])

  useEffect(() => {
    const m = map.current
    const fix = nav?.fix
    if (!m || !fix || !following) return
    m.easeTo({
      center: [fix.lng, fix.lat],
      bearing: nav?.heading ?? m.getBearing(),
      pitch: 55,
      zoom: 17.3,
      // Keep the driver in the lower third so more of the road ahead is visible
      offset: [0, m.getContainer().clientHeight * 0.22],
      duration: 900,
    })
  }, [nav?.fix, nav?.heading, following])

  useEffect(() => {
    const m = map.current
    const fix = nav?.fix
    if (!m || !fix) return
    const el = document.createElement('div')
    el.className = 'nav-puck'
    const mk = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([fix.lng, fix.lat]).setRotation(nav?.heading ?? 0).addTo(m)
    return () => {
      mk.remove()
    }
  }, [nav?.fix, nav?.heading])

  // --- 3D: tilt, extruded buildings, terrain -------------------------------
  useEffect(() => {
    const m = map.current
    if (!m || !styleReady || !styleOk.current) return
    if (m.getLayer('building-3d')) m.setLayoutProperty('building-3d', 'visibility', is3D ? 'visible' : 'none')
    if (is3D) {
      if (!m.getSource('dem')) m.addSource('dem', DEM_SOURCE)
      m.setTerrain({ source: 'dem', exaggeration: 1.3 })
    } else if (m.getTerrain()) {
      m.setTerrain(null)
    }
  }, [is3D, styleReady])

  const toggle3D = () => {
    const m = map.current
    if (!m) return
    const on = !is3D
    setIs3D(on)
    m.easeTo(on ? { pitch: 60, bearing: m.getBearing() || -20, zoom: Math.max(m.getZoom(), 16), duration: 900 } : { pitch: 0, bearing: 0, duration: 700 })
  }

  // --- HTML markers --------------------------------------------------------
  useEffect(() => {
    const m = map.current
    if (!m) return
    const markers = results.map((p) => htmlMarker(pinSvg('#3d8bff', 16), p, 'bottom', () => handlers.current.onPick(p)).addTo(m))
    if (results.length > 1) m.fitBounds(boundsOf(results.map((p) => [p.lat, p.lng])), { padding: 60, duration: 800, maxZoom: 16 })
    return () => markers.forEach((mk) => mk.remove())
  }, [results])

  useEffect(() => {
    const m = map.current
    if (!m || !selected) return
    const mk = htmlMarker(`<div class="pin-selected">${pinSvg('#ffffff', 30)}</div>`, selected, 'bottom').addTo(m)
    mk.getElement().style.zIndex = '3'
    return () => {
      mk.remove()
    }
  }, [selected])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const mks = [
      origin && !navigating && htmlMarker('<div class="route-start"></div>', origin, 'center'),
      via && htmlMarker('<div class="route-via"></div>', via, 'center'),
      destination && htmlMarker('<div class="route-target"></div>', destination, 'center'),
      userLoc && !navigating && htmlMarker('<div class="user-dot"></div>', userLoc, 'center'),
    ].filter((x): x is maplibregl.Marker => !!x)
    mks.forEach((mk) => mk.addTo(m))
    return () => mks.forEach((mk) => mk.remove())
  }, [origin, destination, via, userLoc, navigating])

  const nextTurn = route?.steps.find((_, i) => i > 0)
  const stats = route
    ? [
        { label: 'Belokan berikut', value: formatDistance(route.steps[0]?.distance ?? 0), turn: nextTurn },
        { label: 'Jarak tersisa', value: formatDistance(route.distance) },
        { label: traffic ? 'Waktu + lalu lintas' : 'Perkiraan waktu', value: formatDuration(traffic?.travelSeconds ?? route.duration) },
      ]
    : null

  const recenter = (to: LngLatLike = [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat]) => map.current?.flyTo({ center: to, zoom: DEFAULT_ZOOM, duration: 800 })
  const rotated = Math.abs(bearing) > 0.5 || is3D

  return (
    <section
      className={cx(
        'isolate overflow-hidden bg-[#10161f]',
        navigating ? 'fixed inset-0 z-[1100]' : 'anim-rise relative h-full min-h-[360px] rounded-[22px]',
      )}
      style={navigating ? undefined : { animationDelay: '0.1s' }}
    >
      <div className={cx('absolute inset-0', baseLayer === 'default' && vectorFailed && 'map-tint')}>
        {/* maplibre-gl.css forces position:relative on the map element, so size it with h/w instead */}
        <div ref={el} className="h-full w-full" aria-label="Peta" />
      </div>

      <div className="pointer-events-none absolute inset-0 z-[400] rounded-[22px] shadow-[inset_0_0_60px_rgba(5,10,18,0.55)]" />

      {nav && (
        <NavHUD
          route={route}
          progress={nav.progress}
          hasFix={!!nav.fix}
          muted={nav.muted}
          following={following}
          onToggleMute={nav.onToggleMute}
          onRecenter={() => setFollowing(true)}
          onEnd={nav.onEnd}
        />
      )}

      {showAreaSearch && !toast && !navigating && (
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

      {/* Compass: resets rotation/tilt first, otherwise recentres */}
      {!navigating && (
      <IconButton
        variant="brand"
        size={34}
        aria-label={rotated ? 'Hadap utara' : 'Kembali ke pusat peta'}
        title={rotated ? 'Hadap utara' : 'Kembali ke pusat peta'}
        className="absolute right-4 top-4 z-[500]"
        onClick={() => {
          const m = map.current
          if (!m) return
          if (rotated) {
            setIs3D(false)
            m.easeTo({ bearing: 0, pitch: 0, duration: 600 })
          } else recenter()
        }}
      >
        <Compass size={16} strokeWidth={2} style={{ transform: `rotate(${-bearing}deg)` }} />
      </IconButton>
      )}

      {/* Map control stack: 3D, layers, my location, zoom */}
      {!navigating && (
      <div
        className={cx(
          'absolute right-4 z-[500] flex flex-col items-center gap-2 transition-[bottom] duration-300',
          stats ? 'bottom-[92px] sm:bottom-[104px]' : 'bottom-4',
        )}
      >
        <MapCtl label={is3D ? 'Tampilan 2D' : 'Tampilan 3D'} onClick={toggle3D} active={is3D}>
          <span className="text-[11px] font-semibold tracking-tight">{is3D ? '2D' : '3D'}</span>
        </MapCtl>
        <MapCtl label={showTraffic ? 'Sembunyikan lalu lintas' : 'Tampilkan lalu lintas'} onClick={onToggleTraffic} active={showTraffic}>
          <TrafficCone size={15} />
        </MapCtl>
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
      )}

      {stats && !navigating && (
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
