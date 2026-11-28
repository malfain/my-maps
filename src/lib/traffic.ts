import { haversine, type LatLng, type Route, type TravelMode } from './geo'

/**
 * Live traffic from TomTom (Freemium, no credit card): flow tiles for the map and
 * traffic-aware travel time + jam sections for the current trip.
 * Key comes from VITE_TOMTOM_KEY in .env.local; restrict it to your domains in the TomTom dashboard.
 */
export const TOMTOM_KEY = (import.meta.env.VITE_TOMTOM_KEY as string | undefined)?.trim() || ''

/** Raster flow tiles styled for dark maps: green = lancar, orange = padat, red = macet. */
export const trafficTileUrl = (key: string) => `https://api.tomtom.com/traffic/map/4/tile/flow/relative0-dark/{z}/{x}/{y}.png?key=${key}&tileSize=256`

export type Jam = {
  coords: Array<[number, number]>
  /** 0 unknown … 4 standstill */
  magnitude: number
  delaySeconds: number
  kind: 'JAM' | 'ROAD_WORK' | 'ROAD_CLOSURE' | 'OTHER'
}

export type TripTraffic = {
  travelSeconds: number
  delaySeconds: number
  jams: Jam[]
}

type TomTomRoute = {
  summary: { travelTimeInSeconds: number; trafficDelayInSeconds: number }
  legs: Array<{ points: Array<{ latitude: number; longitude: number }> }>
  sections?: Array<{
    sectionType: string
    startPointIndex: number
    endPointIndex: number
    simpleCategory?: Jam['kind']
    magnitudeOfDelay?: number
    delayInSeconds?: number
  }>
}

/** Traffic for a trip (same stops as our route). Only meaningful for motor vehicles. */
export async function tripTraffic(stops: LatLng[], mode: TravelMode, signal?: AbortSignal): Promise<TripTraffic | null> {
  if (!TOMTOM_KEY || (mode !== 'car' && mode !== 'motor')) return null
  const path = stops.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join(':')
  const params = new URLSearchParams({
    key: TOMTOM_KEY,
    traffic: 'true',
    travelMode: mode === 'motor' ? 'motorcycle' : 'car',
    routeType: 'fastest',
    sectionType: 'traffic',
  })
  const res = await fetch(`https://api.tomtom.com/routing/1/calculateRoute/${path}/json?${params}`, { signal })
  if (!res.ok) throw new Error(res.status === 403 ? 'Kunci TomTom ditolak' : 'Data lalu lintas tidak tersedia')
  const data = (await res.json()) as { routes?: TomTomRoute[] }
  const r = data.routes?.[0]
  if (!r) return null
  const points = r.legs.flatMap((l) => l.points.map((p) => [p.latitude, p.longitude] as [number, number]))
  const jams = (r.sections ?? [])
    .filter((s) => s.sectionType === 'TRAFFIC')
    .map((s) => ({
      coords: points.slice(s.startPointIndex, s.endPointIndex + 1),
      magnitude: s.magnitudeOfDelay ?? 0,
      delaySeconds: s.delayInSeconds ?? 0,
      kind: s.simpleCategory ?? 'OTHER',
    }))
    .filter((j) => j.coords.length > 1)
  return { travelSeconds: r.summary.travelTimeInSeconds, delaySeconds: r.summary.trafficDelayInSeconds, jams }
}

/** Plain-language congestion level for a delay. */
export function congestion(delaySeconds: number, travelSeconds: number) {
  const ratio = travelSeconds ? delaySeconds / travelSeconds : 0
  if (delaySeconds < 120 || ratio < 0.08) return { label: 'Lancar', tone: 'go' as const }
  if (delaySeconds < 600 && ratio < 0.25) return { label: 'Padat', tone: 'warn' as const }
  return { label: 'Macet', tone: 'bad' as const }
}

/** TomTom picks its own path; keep only jams that lie on our route (midpoint within ~40 m of it). */
export function jamsOnRoute(jams: Jam[], route: Route): Jam[] {
  const pts = route.coords.filter((_, i) => i % 2 === 0).map(([lat, lng]) => ({ lat, lng }))
  return jams.filter((j) => {
    const [lat, lng] = j.coords[Math.floor(j.coords.length / 2)]
    return pts.some((p) => haversine(p, { lat, lng }) < 40)
  })
}
