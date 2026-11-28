import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DirectionsPanel } from './components/DirectionsPanel'
import { CATEGORIES, ExplorePanel } from './components/ExplorePanel'
import { Header } from './components/Header'
import { ListPanel } from './components/ListPanel'
import { MapErrorBoundary } from './components/MapErrorBoundary'
import { MapView, type BaseLayer, type MapHandle } from './components/MapView'
import { PlaceCard } from './components/PlaceCard'
import { LAYERS, MobileNav, Sidebar, type NavKey } from './components/Sidebar'
import { getRoutes, haversine, reverseGeocode, searchPlaces, type LatLng, type Place, type Route, type TravelMode } from './lib/geo'
import { useAuth } from './lib/auth'
import { MAX_BLOCKS, avoidancePolygons, ganjilGenapActive, ganjilGenapRoads, ganjilGenapSegments, plateAllowedToday } from './lib/ganjilGenap'
import { useNow, usePlaceLists, usePref } from './lib/hooks'
import { TOMTOM_KEY, jamsOnRoute, tripTraffic, type TripTraffic } from './lib/traffic'
import { callNative, isApp } from './lib/native'
import { useNavigation, type NavFix } from './lib/useNavigation'

type UserLoc = LatLng & { accuracy: number }

export default function App() {
  const mapRef = useRef<MapHandle>(null)
  const [nav, setNav] = useState<NavKey>('explore')
  const [baseLayer, setBaseLayer] = useState<BaseLayer>('default')
  const [toast, setToast] = useState<string | null>(null)

  const [selected, setSelected] = useState<Place | null>(null)
  const [results, setResults] = useState<Place[]>([])
  const [category, setCategory] = useState<string | null>(null)
  const [catLoading, setCatLoading] = useState(false)
  const [areaNonce, setAreaNonce] = useState(0)
  const [areaDirty, setAreaDirty] = useState(false)

  const [userLoc, setUserLoc] = useState<UserLoc | null>(null)
  const [origin, setOrigin] = useState<Place | null>(null)
  const [destination, setDestination] = useState<Place | null>(null)
  const [via, setVia] = useState<Place | null>(null)
  const [navigating, setNavigating] = useState(false)
  const [showTraffic, setShowTraffic] = usePref('mymaps:traffic', false)
  const [traffic, setTraffic] = useState<TripTraffic | null>(null)
  const [mode, setMode] = useState<TravelMode>('motor')
  const [avoidTolls, setAvoidTolls] = useState(false)

  // Jakarta odd-even (ganjil genap): plate digit & EV status remembered on this device
  const [plateDigit, setPlateDigit] = usePref<number | null>('mymaps:plate', null)
  const [isEV, setIsEV] = usePref('mymaps:ev', false)
  const [avoidGG, setAvoidGG] = usePref('mymaps:avoidGG', true)
  const [ggAvoidFailed, setGgAvoidFailed] = useState(false)
  const now = useNow()
  const ggNow = ganjilGenapActive(now)
  // Dev aid: localStorage "mymaps:ggForce"="1" pretends the rule is in force (to test on weekends/nights)
  const ggForced = import.meta.env.DEV && (() => {
    try {
      return localStorage.getItem('mymaps:ggForce') === '1'
    } catch {
      return false
    }
  })()
  const ggActive = ggNow.active || ggForced
  const ggRestricted = mode === 'car' && !isEV && plateDigit !== null && ggActive && !plateAllowedToday(plateDigit, now)
  const [routes, setRoutes] = useState<Route[]>([])
  const [routeIndex, setRouteIndex] = useState(0)
  const route: Route | null = routes[routeIndex] ?? null
  const alternatives = useMemo(() => routes.filter((_, i) => i !== routeIndex), [routes, routeIndex])
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState<string | null>(null)

  const auth = useAuth()
  const { saved, recent, setSaved, setRecent, synced } = usePlaceLists(auth.user?.uid ?? null)

  // Mobile: bring the place card into view when something gets selected
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = cardRef.current
    if (!selected || !el || window.innerWidth >= 1024) return
    const r = el.getBoundingClientRect()
    if (r.top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selected?.id])

  const getViewbox = useCallback(() => mapRef.current?.viewbox(), [])
  const getCenter = useCallback(() => mapRef.current?.center(), [])
  const pinCtrl = useRef<AbortController | null>(null)

  const notify = useCallback((msg: string) => setToast(msg), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.length > 40 ? 6000 : 2600)
    return () => clearTimeout(t)
  }, [toast])

  const select = useCallback(
    (p: Place, fly = true) => {
      pinCtrl.current?.abort()
      setSelected(p)
      setRecent((r) => [p, ...r.filter((x) => x.id !== p.id)].slice(0, 20))
      if (fly) mapRef.current?.flyTo(p, 16)
    },
    [setRecent],
  )

  // --- Location -----------------------------------------------------------
  const locate = useCallback(
    (onFound?: (loc: UserLoc) => void) => {
      if (!('geolocation' in navigator)) return notify('Browser tidak mendukung lokasi')
      notify('Mencari lokasi Anda…')
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }
          setUserLoc(loc)
          setToast(null)
          if (onFound) onFound(loc)
          else mapRef.current?.flyTo(loc, 16)
        },
        (err) =>
          notify(
            err.code === err.PERMISSION_DENIED
              ? 'Izin lokasi diblokir — klik ikon gembok di address bar lalu izinkan Lokasi'
              : err.code === err.TIMEOUT
                ? 'Lokasi tidak ditemukan (waktu habis). Coba lagi di tempat terbuka'
                : 'Lokasi tidak tersedia. Aktifkan Location Services di perangkat',
          ),
        { enableHighAccuracy: true, timeout: 10000 },
      )
    },
    [notify],
  )

  const asMyLocation = (loc: LatLng): Place => ({ id: 'me', name: 'Lokasi Anda', address: '', lat: loc.lat, lng: loc.lng })

  // --- Map interactions --------------------------------------------------
  const pinAt = useCallback(
    async (p: LatLng) => {
      pinCtrl.current?.abort()
      const ctrl = new AbortController()
      pinCtrl.current = ctrl
      setSelected({ id: `loading-${p.lat},${p.lng}`, name: 'Memuat alamat…', address: '', lat: p.lat, lng: p.lng })
      try {
        const place = await reverseGeocode(p, ctrl.signal)
        if (!ctrl.signal.aborted) select(place, false)
      } catch {
        /* superseded by a newer click or selection */
      }
    },
    [select],
  )

  // --- Categories (nearby search inside current view) ---------------------
  useEffect(() => {
    if (!category) {
      setResults([])
      setCatLoading(false)
      return
    }
    const cat = CATEGORIES.find((c) => c.key === category)!
    const ctrl = new AbortController()
    setCatLoading(true)
    setAreaDirty(false)
    searchPlaces(cat.query, { viewbox: getViewbox(), bounded: true, limit: 20, signal: ctrl.signal })
      .then((r) => setResults(r.map((p) => ({ ...p, kind: p.kind ?? cat.label }))))
      .catch((e) => e.name !== 'AbortError' && notify('Gagal memuat tempat'))
      .finally(() => !ctrl.signal.aborted && setCatLoading(false))
    return () => ctrl.abort()
  }, [category, areaNonce, getViewbox, notify])

  // --- Routing -----------------------------------------------------------
  useEffect(() => {
    setRoutes([])
    setRouteIndex(0)
    if (!origin || !destination) {
      setRouteError(null)
      setRouteLoading(false)
      return
    }
    const ctrl = new AbortController()
    setRouteLoading(true)
    setRouteError(null)
    setGgAvoidFailed(false)
    ;(async () => {
      const first = await getRoutes(origin, destination, mode, { avoidTolls }, ctrl.signal, via)
      if (!(ggRestricted && avoidGG) || !ganjilGenapSegments(first[0]).length) return first
      // Block the restricted stretches and ask again; a second pass catches roads the detour itself uses
      // Fewest restricted roads wins; ties go to the faster route
      const score = (rs: Route[]) => ganjilGenapRoads(rs[0]).length * 1e6 + rs[0].duration
      let best = first
      let current = first
      const polys: Array<Array<[number, number]>> = []
      try {
        for (let pass = 0; pass < 3 && ganjilGenapSegments(current[0]).length; pass++) {
          const more = avoidancePolygons(current[0], MAX_BLOCKS - polys.length)
          if (!more.length) break
          polys.push(...more)
          current = await getRoutes(origin, destination, mode, { avoidTolls, excludePolygons: polys }, ctrl.signal, via)
          if (score(current) < score(best)) best = current
        }
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e
      }
      if (ganjilGenapSegments(best[0]).length) setGgAvoidFailed(true)
      return best
    })()
      .then(setRoutes)
      .catch((e: Error) => {
        if (e.name === 'AbortError') return
        setRoutes([])
        setRouteError('Rute tidak ditemukan untuk mode ini.')
      })
      .finally(() => !ctrl.signal.aborted && setRouteLoading(false))
    return () => ctrl.abort()
  }, [origin, destination, via, mode, avoidTolls, ggRestricted, avoidGG])

  const pickEndpoint = (set: (p: Place | null) => void) => (p: Place) => {
    if (p.id === 'me') {
      if (userLoc) set(asMyLocation(userLoc))
      else locate((loc) => set(asMyLocation(loc)))
    } else set(p)
  }

  const startDirections = (to: Place) => {
    setDestination(to)
    setNav('directions')
    if (userLoc) setOrigin(asMyLocation(userLoc))
    else if (!origin) locate((loc) => setOrigin(asMyLocation(loc)))
  }

  // --- Live traffic for the current trip (TomTom), refreshed every 3 min while navigating ---
  useEffect(() => {
    setTraffic(null)
    if (!TOMTOM_KEY || !origin || !destination || !routes.length || (mode !== 'car' && mode !== 'motor')) return
    const ctrl = new AbortController()
    const load = () =>
      tripTraffic([origin, ...(via ? [via] : []), destination], mode, ctrl.signal)
        .then(setTraffic)
        .catch((e: Error) => e.name !== 'AbortError' && setTraffic(null))
    load()
    const id = navigating ? setInterval(load, 180000) : undefined
    return () => {
      ctrl.abort()
      clearInterval(id)
    }
  }, [routes, origin, destination, via, mode, navigating])

  const routeTraffic = useMemo(() => (traffic && route ? { ...traffic, jams: jamsOnRoute(traffic.jams, route) } : null), [traffic, route])

  // --- Turn-by-turn navigation ---------------------------------------------
  const navigation = useNavigation({
    active: navigating,
    route,
    destination,
    via,
    onReroute: (fix: NavFix) => setOrigin(asMyLocation(fix)),
    onReachVia: (fix: NavFix) => {
      notify('Tiba di titik jemput')
      setVia(null)
      setOrigin(asMyLocation(fix))
    },
    onArrive: () => {
      notify('Anda telah tiba di tujuan')
      setNavigating(false)
    },
    onError: notify,
  })
  useEffect(() => {
    if (navigation.fix) setUserLoc(navigation.fix)
  }, [navigation.fix])

  const startNavigation = () => {
    if (!destination) return
    // Navigation always starts from where the driver is now
    const begin = (loc: LatLng) => {
      if (origin?.id !== 'me' || haversine(origin, loc) > 50) setOrigin(asMyLocation(loc))
      setNavigating(true)
    }
    if (userLoc) begin(userLoc)
    else locate((loc) => begin(loc))
  }

  // Android Back (app wrapper): close the innermost thing first; false lets the app exit
  const backRef = useRef<() => boolean>(() => false)
  backRef.current = () => {
    if (navigating) {
      setNavigating(false)
      return true
    }
    if (selected) {
      setSelected(null)
      return true
    }
    if (category) {
      setCategory(null)
      return true
    }
    if (nav !== 'explore') {
      setNav('explore')
      return true
    }
    return false
  }
  useEffect(() => {
    ;(window as unknown as { __mmBack?: () => boolean }).__mmBack = () => backRef.current()
  }, [])

  const isSaved = !!selected && saved.some((s) => s.id === selected.id)
  const toggleSave = () => {
    if (!selected || selected.id.startsWith('loading-')) return
    setSaved((s) => (isSaved ? s.filter((x) => x.id !== selected.id) : [selected, ...s]))
    notify(isSaved ? 'Dihapus dari Tersimpan' : 'Disimpan ke Tersimpan')
  }

  const share = async () => {
    if (!selected) return
    const url = `https://www.openstreetmap.org/?mlat=${selected.lat.toFixed(6)}&mlon=${selected.lng.toFixed(6)}#map=17/${selected.lat.toFixed(6)}/${selected.lng.toFixed(6)}`
    try {
      if (isApp()) await callNative('share', `${selected.name}\n${url}`)
      else if (navigator.share) await navigator.share({ title: selected.name, text: selected.name, url })
      else {
        await navigator.clipboard.writeText(`${selected.name}\n${url}`)
        notify('Tautan lokasi disalin')
      }
    } catch {
      /* user cancelled */
    }
  }

  const resultIndex = selected ? results.findIndex((r) => r.id === selected.id) : -1
  const nextResult = () => results.length && select(results[(resultIndex + 1) % results.length])

  const cycleLayer = () => {
    const i = LAYERS.findIndex((l) => l.key === baseLayer)
    const next = LAYERS[(i + 1) % LAYERS.length]
    setBaseLayer(next.key)
    notify(`Peta: ${next.label}`)
  }

  const panel = (() => {
    switch (nav) {
      case 'directions':
        return (
          <DirectionsPanel
            origin={origin}
            destination={destination}
            mode={mode}
            routes={routes}
            routeIndex={routeIndex}
            onRouteIndex={setRouteIndex}
            avoidTolls={avoidTolls}
            onAvoidTolls={setAvoidTolls}
            loading={routeLoading}
            error={routeError}
            userLoc={userLoc}
            getCenter={getCenter}
            onOrigin={pickEndpoint(setOrigin)}
            onDestination={pickEndpoint(setDestination)}
            onMode={setMode}
            gg={{
              active: ggActive,
              date: ggNow.date,
              oddDate: ggNow.oddDate,
              plateDigit,
              isEV,
              avoid: avoidGG,
              restricted: ggRestricted,
              avoidFailed: ggAvoidFailed,
              roadsByRoute: routes.map(ganjilGenapRoads),
              onPlate: setPlateDigit,
              onEV: setIsEV,
              onAvoid: setAvoidGG,
            }}
            traffic={routeTraffic}
            trafficEnabled={!!TOMTOM_KEY}
            via={via}
            onVia={pickEndpoint(setVia)}
            onRemoveVia={() => setVia(null)}
            onStart={startNavigation}
            onSwap={() => {
              setOrigin(destination)
              setDestination(origin)
            }}
            onClear={() => {
              setOrigin(null)
              setDestination(null)
              setVia(null)
            }}
          />
        )
      case 'saved':
      case 'recent': {
        const items = nav === 'saved' ? saved : recent
        const setItems = nav === 'saved' ? setSaved : setRecent
        return (
          <ListPanel
            kind={nav}
            items={items}
            selectedId={selected?.id}
            userLoc={userLoc}
            onPick={(p) => select(p)}
            onRemove={(id) => setItems((xs) => xs.filter((x) => x.id !== id))}
            onClearAll={() => setItems(() => [])}
          />
        )
      }
      default:
        return (
          <ExplorePanel
            results={results}
            category={category}
            loading={catLoading}
            selectedId={selected?.id}
            userLoc={userLoc}
            saved={saved}
            recent={recent}
            getCenter={getCenter}
            onPick={(p) => select(p)}
            onCategory={setCategory}
            onOpen={setNav}
          />
        )
    }
  })()

  return (
    <div className="backdrop min-h-full lg:grid lg:h-full lg:place-items-center lg:p-6">
      <div className="glass-window flex min-h-full w-full gap-3.5 p-3 pb-28 lg:h-[min(880px,100%)] lg:min-h-0 lg:max-w-[1320px] lg:rounded-[36px] lg:p-3.5 lg:pb-3.5">
        <div className="hidden lg:flex">
          <Sidebar active={nav} onChange={setNav} baseLayer={baseLayer} onBaseLayer={setBaseLayer} onDropPin={() => pinAt(mapRef.current!.center())} />
        </div>

        <main className="flex min-w-0 flex-1 flex-col gap-3.5">
          <div className="px-1 pt-1 lg:pl-1 lg:pr-0 lg:pt-1.5">
            <Header auth={auth} synced={synced} />
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(300px,340px)_1fr]">
            {/* On mobile the wrapper dissolves so panel / map / card can be reordered */}
            <div className="no-scrollbar contents min-h-0 flex-col gap-3 lg:flex lg:overflow-y-auto">
              <div className="relative z-[450] order-1 lg:order-none">{panel}</div>
              {selected && (
                <div ref={cardRef} className="order-3 scroll-mb-28 lg:order-none">
                  <PlaceCard
                    place={selected}
                    userLoc={userLoc}
                    saved={isSaved}
                    hasNext={results.length > 1 && resultIndex >= 0}
                    onNext={nextResult}
                    onClose={() => {
                      pinCtrl.current?.abort()
                      setSelected(null)
                    }}
                    onToggleSave={toggleSave}
                    onShare={share}
                    onDirections={() => startDirections(selected)}
                  />
                </div>
              )}
            </div>
            <div className="order-2 h-[58vh] min-h-[360px] lg:order-none lg:h-auto">
              <MapErrorBoundary>
                <MapView
                  ref={mapRef}
                  baseLayer={baseLayer}
                  onCycleLayer={cycleLayer}
                  results={results}
                  selected={selected}
                  route={route}
                  alternatives={alternatives}
                  onPickAlternative={(r) => setRouteIndex(routes.indexOf(r))}
                  origin={origin}
                  destination={destination}
                  via={via}
                  traffic={routeTraffic}
                  showTraffic={showTraffic && !!TOMTOM_KEY}
                  onToggleTraffic={() => {
                    if (!TOMTOM_KEY) return notify('Info lalu lintas butuh kunci TomTom (VITE_TOMTOM_KEY)')
                    setShowTraffic((v) => !v)
                    notify(showTraffic ? 'Lalu lintas disembunyikan' : 'Menampilkan lalu lintas live')
                  }}
                  userLoc={userLoc}
                  onMapClick={pinAt}
                  onPick={(p) => select(p, false)}
                  onLocate={() => locate()}
                  toast={toast}
                  showAreaSearch={!!category && areaDirty && !catLoading}
                  onUserMove={() => category && setAreaDirty(true)}
                  onAreaSearch={() => setAreaNonce((n) => n + 1)}
                nav={
                  navigating
                    ? {
                        fix: navigation.fix,
                        heading: navigation.heading,
                        progress: navigation.progress,
                        muted: navigation.muted,
                        onToggleMute: () => navigation.setMuted((m) => !m),
                        onEnd: () => setNavigating(false),
                      }
                    : null
                }
                />
              </MapErrorBoundary>
            </div>
          </div>
        </main>
      </div>

      <MobileNav active={nav} onChange={setNav} onDropPin={() => pinAt(mapRef.current!.center())} />
    </div>
  )
}
