export type LatLng = { lat: number; lng: number }

export type Place = LatLng & {
  id: string
  name: string
  address: string
  kind?: string
}

export type TravelMode = 'car' | 'motor' | 'bike' | 'foot'

export type RouteStep = {
  instruction: string
  /** Index into Route.coords where this maneuver begins */
  at: number
  /** Street(s) driven during this step */
  streets: string[]
  distance: number
  duration: number
  type: string
  modifier?: string
}

export type Route = {
  distance: number
  duration: number
  coords: Array<[number, number]>
  steps: RouteStep[]
}

const NOMINATIM = 'https://nominatim.openstreetmap.org'

type NominatimItem = {
  place_id: number
  lat: string
  lon: string
  name?: string
  display_name: string
  type?: string
  category?: string
}

function toPlace(r: NominatimItem): Place {
  const parts = r.display_name.split(', ')
  // Skip bare house numbers when the place has no name
  const name = r.name || parts.find((p) => !/^\d+[a-z]?$/i.test(p)) || parts[0]
  return {
    id: String(r.place_id),
    lat: Number(r.lat),
    lng: Number(r.lon),
    name,
    address: parts.filter((p) => p !== name).slice(0, 4).join(', '),
    kind: r.type && r.type !== 'yes' ? r.type.replace(/_/g, ' ') : undefined,
  }
}

/** viewbox = [west, north, east, south] */
export async function searchPlaces(
  q: string,
  opts: { viewbox?: [number, number, number, number]; bounded?: boolean; limit?: number; signal?: AbortSignal } = {},
): Promise<Place[]> {
  const params = new URLSearchParams({ format: 'jsonv2', q, limit: String(opts.limit ?? 6), 'accept-language': 'id,en' })
  if (opts.viewbox) params.set('viewbox', opts.viewbox.map((n) => n.toFixed(4)).join(','))
  if (opts.bounded) params.set('bounded', '1')
  const res = await fetch(`${NOMINATIM}/search?${params}`, { signal: opts.signal })
  if (!res.ok) throw new Error('Pencarian gagal')
  return ((await res.json()) as NominatimItem[]).map(toPlace)
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] }
  properties: {
    osm_id: number
    osm_type: string
    osm_value?: string
    name?: string
    street?: string
    housenumber?: string
    district?: string
    city?: string
    state?: string
    country?: string
  }
}

/**
 * OSM often names Indonesian places in English ("Satria Stadium" for GOR Satria, "… Hospital" for RS …).
 * Each alias turns a local word into the term OSM tends to use, so both spellings get searched.
 */
const ALIASES: Array<[RegExp, string]> = [
  [/\bgor\b|\bgelanggang olahraga\b/i, 'stadium'],
  [/\bstadion\b/i, 'stadium'],
  [/\brsud\b|\brsu\b|\brs\b|\brumah sakit\b/i, 'hospital'],
  [/\bpuskesmas\b/i, 'health centre'],
  [/\bmasjid\b/i, 'mosque'],
  [/\bgereja\b/i, 'church'],
  [/\bklenteng\b|\bvihara\b/i, 'temple'],
  [/\bpasar\b/i, 'market'],
  [/\bstasiun\b/i, 'station'],
  [/\bterminal\b/i, 'bus station'],
  [/\bbandara\b/i, 'airport'],
  [/\bspbu\b|\bpom bensin\b/i, 'fuel'],
  [/\balun-alun\b|\balun alun\b/i, 'square'],
  [/\bkantor pos\b/i, 'post office'],
  [/\buniversitas\b|\bkampus\b/i, 'university'],
  [/\bperpustakaan\b/i, 'library'],
  [/\bmuseum\b/i, 'museum'],
  [/\bkolam renang\b/i, 'swimming pool'],
  [/\blapangan\b/i, 'field'],
]

function aliasQuery(q: string): string | null {
  for (const [re, en] of ALIASES) {
    if (re.test(q)) {
      const rest = q.replace(re, ' ').replace(/\s+/g, ' ').trim()
      return rest ? `${rest} ${en}` : null
    }
  }
  return null
}

async function photon(q: string, near: LatLng | undefined, signal?: AbortSignal): Promise<Place[]> {
  // lang=default → local names (Monumen Nasional), not English
  const params = new URLSearchParams({ q, limit: '7', lang: 'default' })
  if (near) {
    params.set('lat', near.lat.toFixed(4))
    params.set('lon', near.lng.toFixed(4))
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal })
  if (!res.ok) throw new Error('Pencarian gagal')
  const data = (await res.json()) as { features: PhotonFeature[] }
  return data.features.map(({ geometry, properties: p }) => {
    const street = [p.street, p.housenumber].filter(Boolean).join(' ')
    const name = p.name || street || p.city || 'Tanpa nama'
    return {
      id: `${p.osm_type}${p.osm_id}`,
      lng: geometry.coordinates[0],
      lat: geometry.coordinates[1],
      name,
      address: [street !== name && street, p.district, p.city, p.state].filter(Boolean).join(', '),
      kind: p.osm_value && p.osm_value !== 'yes' ? p.osm_value.replace(/_/g, ' ') : undefined,
    }
  })
}

/** Typeahead suggestions via Photon (built for autocomplete, unlike public Nominatim). */
export async function autocomplete(q: string, near: LatLng | undefined, signal?: AbortSignal): Promise<Place[]> {
  const alt = aliasQuery(q)
  const [main, extra] = await Promise.all([photon(q, near, signal), alt ? photon(alt, near, signal).catch(() => []) : Promise.resolve([])])
  const seen = new Set<string>()
  const merged = [...main, ...extra].filter((p) => !seen.has(p.id) && seen.add(p.id))
  // Closest to the map view first, like Google; keep the API's order when there's no reference point
  if (near) merged.sort((a, b) => haversine(near, a) - haversine(near, b))
  return merged.slice(0, 8)
}

export async function reverseGeocode({ lat, lng }: LatLng, signal?: AbortSignal): Promise<Place> {
  const params = new URLSearchParams({ format: 'jsonv2', lat: String(lat), lon: String(lng), zoom: '18', 'accept-language': 'id,en' })
  const fallback: Place = { id: `pin-${lat},${lng}`, lat, lng, name: 'Pin yang ditandai', address: formatCoords({ lat, lng }) }
  try {
    const res = await fetch(`${NOMINATIM}/reverse?${params}`, { signal })
    if (!res.ok) return fallback
    const data = (await res.json()) as NominatimItem & { error?: string }
    if (data.error) return fallback
    return { ...toPlace(data), lat, lng, id: `pin-${data.place_id}` }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    return fallback
  }
}

// Valhalla (FOSSGIS public instance): motorcycle profile, toll avoidance and alternatives
const VALHALLA = 'https://valhalla1.openstreetmap.de/route'
const COSTING: Record<TravelMode, string> = { car: 'auto', motor: 'motorcycle', bike: 'bicycle', foot: 'pedestrian' }

type OsrmStep = {
  distance: number
  duration: number
  name: string
  maneuver: { type: string; modifier?: string; exit?: number; bearing_after?: number }
}

type ValhallaManeuver = {
  type: number
  begin_shape_index: number
  length: number
  time: number
  street_names?: string[]
  roundabout_exit_count?: number
  bearing_after?: number
}

// Valhalla maneuver type → OSRM-style type/modifier (shared by instruction text and icons)
const VTYPE: Record<number, [string, string?]> = {
  1: ['depart'], 2: ['depart'], 3: ['depart'],
  4: ['arrive'], 5: ['arrive'], 6: ['arrive'],
  7: ['new name', 'straight'], 8: ['continue', 'straight'], 22: ['continue', 'straight'],
  9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'],
  12: ['turn', 'uturn'], 13: ['turn', 'uturn'],
  14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'],
  17: ['on ramp', 'straight'], 18: ['on ramp', 'right'], 19: ['on ramp', 'left'],
  20: ['off ramp', 'right'], 21: ['off ramp', 'left'],
  23: ['fork', 'right'], 24: ['fork', 'left'],
  25: ['merge', 'straight'], 37: ['merge', 'right'], 38: ['merge', 'left'],
  26: ['roundabout'], 27: ['continue', 'straight'],
}

function toStep(m: ValhallaManeuver): OsrmStep {
  const [type, modifier] = VTYPE[m.type] ?? ['continue', 'straight']
  return {
    distance: m.length * 1000,
    duration: m.time,
    name: m.street_names?.[0] ?? '',
    maneuver: { type, modifier, exit: m.roundabout_exit_count, bearing_after: m.bearing_after },
  }
}

/** Google's encoded polyline with 6-digit precision (Valhalla's shape format). */
function decodePolyline6(str: string): Array<[number, number]> {
  const out: Array<[number, number]> = []
  let i = 0
  let lat = 0
  let lng = 0
  while (i < str.length) {
    for (const axis of [0, 1]) {
      let shift = 0
      let result = 0
      let b: number
      do {
        b = str.charCodeAt(i++) - 63
        result |= (b & 0x1f) << shift
        shift += 5
      } while (b >= 0x20)
      const delta = result & 1 ? ~(result >> 1) : result >> 1
      if (axis === 0) lat += delta
      else lng += delta
    }
    out.push([lat / 1e6, lng / 1e6])
  }
  return out
}

const MODIFIER_ID: Record<string, string> = {
  left: 'kiri',
  right: 'kanan',
  'slight left': 'sedikit ke kiri',
  'slight right': 'sedikit ke kanan',
  'sharp left': 'tajam ke kiri',
  'sharp right': 'tajam ke kanan',
  straight: 'lurus',
  uturn: 'putar balik',
}

const COMPASS = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut']

function instructionFor(s: OsrmStep): string {
  const { type, modifier, exit, bearing_after } = s.maneuver
  const road = s.name ? ` ke ${s.name}` : ''
  const dir = modifier ? MODIFIER_ID[modifier] ?? modifier : ''
  const side = modifier && modifier !== 'straight' ? ` ${dir}` : ''
  switch (type) {
    case 'depart':
      return bearing_after === undefined
        ? `Mulai${s.name ? ` di ${s.name}` : ''}`
        : `Mulai ke arah ${COMPASS[Math.round(bearing_after / 45) % 8]}${s.name ? ` di ${s.name}` : ''}`
    case 'arrive':
      return 'Tiba di tujuan'
    case 'roundabout':
    case 'rotary':
      return exit ? `Masuk bundaran, ambil exit ke-${exit}${road}` : `Masuk bundaran${road}`
    case 'merge':
      return `Bergabung${side}${road}`
    case 'on ramp':
      return `Masuk ramp${side}${road}`
    case 'off ramp':
      return `Keluar ramp${side}${road}`
    case 'fork':
      return `Di percabangan, ambil jalur${side || ' lurus'}${road}`
    case 'end of road':
      return `Di ujung jalan, belok ${dir}${road}`
    case 'continue':
    case 'new name':
      return modifier && modifier !== 'straight' ? `Tetap ${dir}${road}` : `Lurus terus${road}`
    default:
      if (modifier === 'uturn') return `Putar balik${road}`
      if (modifier === 'straight') return `Lurus terus${road}`
      return `Belok ${dir}${road}`
  }
}

export type RouteOptions = {
  avoidTolls: boolean
  /** Areas to route around, as rings of [lng, lat] (e.g. odd-even restricted roads) */
  excludePolygons?: Array<Array<[number, number]>>
}

/** Best route first, then up to two alternatives (alternatives only exist without a via stop). */
export async function getRoutes(
  from: LatLng,
  to: LatLng,
  mode: TravelMode,
  opts: RouteOptions,
  signal?: AbortSignal,
  via?: LatLng | null,
): Promise<Route[]> {
  const costing = COSTING[mode]
  const costingOptions: Record<string, Record<string, number>> = {}
  // Motorbikes may not use Indonesian toll roads, so the motor profile always avoids them
  if (mode === 'car' && opts.avoidTolls) costingOptions.auto = { use_tolls: 0 }
  if (mode === 'motor') costingOptions.motorcycle = { use_tolls: 0, use_highways: 0.2 }
  const body = {
    locations: [from, ...(via ? [via] : []), to].map((p) => ({ lat: p.lat, lon: p.lng })),
    costing,
    costing_options: costingOptions,
    alternates: via ? 0 : 2,
    ...(opts.excludePolygons?.length ? { exclude_polygons: opts.excludePolygons } : {}),
    units: 'kilometers',
  }
  const res = await fetch(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(body))}`, { signal })
  const data = await res.json()
  if (!res.ok || !data.trip) throw new Error('Rute tidak ditemukan')
  const trips = [data.trip, ...((data.alternates ?? []) as Array<{ trip: unknown }>).map((a) => a.trip)] as Array<{
    summary: { length: number; time: number }
    legs: Array<{ shape: string; maneuvers: ValhallaManeuver[] }>
  }>
  return trips.map((t) => {
    const coords: Array<[number, number]> = []
    const steps: RouteStep[] = []
    t.legs.forEach((leg, li) => {
      const offset = coords.length
      coords.push(...decodePolyline6(leg.shape))
      leg.maneuvers.forEach((m) => {
        const st = toStep(m)
        // An intermediate "arrive" is the pickup stop, not the end of the trip
        const isStop = st.maneuver.type === 'arrive' && li < t.legs.length - 1
        steps.push({
          instruction: isStop ? 'Tiba di titik jemput' : instructionFor(st),
          at: offset + m.begin_shape_index,
          streets: m.street_names ?? [],
          distance: st.distance,
          duration: st.duration,
          type: isStop ? 'stop' : st.maneuver.type,
          modifier: st.maneuver.modifier,
        })
      })
    })
    return { distance: t.summary.length * 1000, duration: t.summary.time, coords, steps }
  })
}

export function formatDistance(m: number) {
  const r = Math.round(m / 10) * 10
  if (r < 1000) return `${r}m`
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')}km`
}

export function formatDuration(sec: number) {
  const min = Math.max(1, Math.round(sec / 60))
  if (min < 60) return `${min} mnt`
  const h = Math.floor(min / 60)
  const rest = min % 60
  return rest ? `${h}j ${rest}mnt` : `${h} jam`
}

export function formatCoords({ lat, lng }: LatLng) {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
}

export function haversine(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
