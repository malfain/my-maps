import { haversine, type LatLng, type Route } from './geo'

/** Cumulative distance (m) from the route start to every vertex. */
export function cumulative(coords: Array<[number, number]>): number[] {
  const out = [0]
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = [coords[i - 1], coords[i]]
    out.push(out[i - 1] + haversine({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] }))
  }
  return out
}

/** Project p onto segment ab (flat-earth approximation, fine at street scale). Returns t in [0,1]. */
function projectT(p: LatLng, a: [number, number], b: [number, number]) {
  const k = Math.cos((p.lat * Math.PI) / 180)
  const ax = a[1] * k
  const ay = a[0]
  const dx = b[1] * k - ax
  const dy = b[0] - ay
  const len2 = dx * dx + dy * dy
  if (!len2) return 0
  return Math.max(0, Math.min(1, ((p.lng * k - ax) * dx + (p.lat - ay) * dy) / len2))
}

export type Progress = {
  /** Distance from the route line (m) — used for off-route detection */
  offRoute: number
  /** Distance travelled along the route (m) */
  along: number
  remaining: number
  /** Index of the step currently being driven (next maneuver is stepIdx + 1) */
  stepIdx: number
  distToNext: number
  /** Remaining time, scaled from the route's own estimate */
  etaSeconds: number
}

/** Where is p on the route? Searches a window ahead of the last known vertex to stay fast and avoid jumping back. */
export function progressOn(route: Route, cum: number[], p: LatLng, fromIdx = 0): Progress & { idx: number } {
  const { coords, steps } = route
  let best = { d: Infinity, idx: 0, along: 0 }
  const start = Math.max(0, fromIdx - 5)
  const end = Math.min(coords.length - 1, fromIdx + 400)
  for (let i = start; i < end; i++) {
    const t = projectT(p, coords[i], coords[i + 1])
    const lat = coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t
    const lng = coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t
    const d = haversine(p, { lat, lng })
    if (d < best.d) best = { d, idx: i, along: cum[i] + (cum[i + 1] - cum[i]) * t }
  }
  const total = cum[cum.length - 1] || 1
  let stepIdx = 0
  for (let s = 0; s < steps.length; s++) if (steps[s].at <= best.idx) stepIdx = s
  const next = steps[stepIdx + 1]
  const distToNext = next ? Math.max(0, cum[Math.min(next.at, cum.length - 1)] - best.along) : total - best.along
  const remaining = Math.max(0, total - best.along)
  return {
    idx: best.idx,
    offRoute: best.d,
    along: best.along,
    remaining,
    stepIdx,
    distToNext,
    etaSeconds: route.duration * (remaining / total),
  }
}

/** Compass bearing (deg) from a to b. */
export function bearing(a: LatLng, b: LatLng) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat))
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

/** Spoken distance in Indonesian ("300 meter", "1,2 kilometer"). */
export function spokenDistance(m: number) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 50) * 50)} meter`
  return `${(m / 1000).toFixed(1).replace('.', ',')} kilometer`
}

/** Parse coordinates or a map link pasted from a chat ("-7.42, 109.24", Google Maps/OSM URLs). */
export function parseLocationText(text: string): LatLng | null {
  const t = text.trim()
  const patterns = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, // google.com/maps/@lat,lng,17z
    /[?&](?:q|query|ll|destination|daddr)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, // ?q=lat,lng
    /mlat=(-?\d{1,2}\.\d+)&mlon=(-?\d{1,3}\.\d+)/, // openstreetmap.org
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, // google place data blob
    /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/, // plain "lat, lng"
  ]
  for (const re of patterns) {
    const m = t.match(re)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }
    }
  }
  return null
}
