export type LatLng = { lat: number; lng: number }

export type Place = LatLng & {
  id: string
  name: string
  address: string
  kind?: string
}

export type TravelMode = 'car' | 'bike' | 'foot'

export type RouteStep = {
  instruction: string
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

/** Typeahead suggestions via Photon (built for autocomplete, unlike public Nominatim). */
export async function autocomplete(q: string, near: LatLng | undefined, signal?: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q, limit: '6' })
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

const ROUTERS: Record<TravelMode, string> = {
  car: 'https://routing.openstreetmap.de/routed-car/route/v1/driving',
  bike: 'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
  foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving',
}

type OsrmStep = {
  distance: number
  duration: number
  name: string
  maneuver: { type: string; modifier?: string; exit?: number; bearing_after?: number }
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
      return `Mulai ke arah ${COMPASS[Math.round((bearing_after ?? 0) / 45) % 8]}${s.name ? ` di ${s.name}` : ''}`
    case 'arrive':
      return 'Tiba di tujuan'
    case 'roundabout':
    case 'rotary':
      return `Di bundaran, ambil exit ke-${exit ?? 1}${road}`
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

export async function getRoute(from: LatLng, to: LatLng, mode: TravelMode, signal?: AbortSignal): Promise<Route> {
  const url = `${ROUTERS[mode]}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`
  const res = await fetch(url, { signal })
  const data = await res.json()
  if (!res.ok || data.code !== 'Ok' || !data.routes?.length) throw new Error('Rute tidak ditemukan')
  const r = data.routes[0]
  const steps: OsrmStep[] = r.legs.flatMap((l: { steps: OsrmStep[] }) => l.steps)
  return {
    distance: r.distance,
    duration: r.duration,
    coords: r.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]),
    steps: steps.map((s) => ({
      instruction: instructionFor(s),
      distance: s.distance,
      duration: s.duration,
      type: s.maneuver.type,
      modifier: s.maneuver.modifier,
    })),
  }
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
