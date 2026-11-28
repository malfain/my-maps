import { haversine, type LatLng, type Route } from './geo'

/**
 * Jakarta odd-even plate restriction (Pergub DKI No. 88/2019, list as published April–August 2026).
 * Cars only; Mon–Fri 06.00–10.00 and 16.00–21.00 WIB; not on weekends or national holidays.
 * Partial segments ("dari … hingga …") are matched by road name, so warnings can be slightly conservative.
 */
// Official name → distinctive words, because OSM spells names out ("Jalan Mohammad Husni Thamrin", "Jalan Jenderal Ahmad Yani")
const ROADS: Array<{ label: string; match: RegExp }> = [
  { label: 'Gajah Mada', match: /\bgajah ?mada\b/ },
  { label: 'Hayam Wuruk', match: /\bhayam wuruk\b/ },
  { label: 'Majapahit', match: /\bmajapahit\b/ },
  { label: 'Medan Merdeka Barat', match: /\bmedan merdeka barat\b/ },
  { label: 'MH Thamrin', match: /\bthamrin\b/ },
  { label: 'Suryopranoto', match: /\bsuryopranoto\b/ },
  { label: 'Balikpapan', match: /\bbalikpapan\b/ },
  { label: 'Kyai Caringin', match: /\bcaringin\b/ },
  { label: 'Salemba Raya', match: /\bsalemba raya\b/ },
  { label: 'Kramat Raya', match: /\bkramat raya\b/ },
  { label: 'Stasiun Senen', match: /\bstasiun senen\b/ },
  { label: 'Gunung Sahari', match: /\bgunung sahari\b/ },
  { label: 'Jenderal Sudirman', match: /\bsudirman\b/ },
  { label: 'Sisingamangaraja', match: /\bsisinga ?mangaraja\b/ },
  { label: 'Panglima Polim', match: /\bpanglima polim\b/ },
  { label: 'Fatmawati', match: /\bfatmawati\b/ },
  { label: 'Gatot Subroto', match: /\bgatot subroto\b/ },
  { label: 'HR Rasuna Said', match: /\brasuna said\b/ },
  { label: 'Pintu Besar Selatan', match: /\bpintu besar selatan\b/ },
  { label: 'Tomang Raya', match: /\btomang raya\b/ },
  { label: 'S. Parman', match: /\bparman\b/ },
  { label: 'MT Haryono', match: /\bharyono\b/ },
  { label: 'DI Panjaitan', match: /\bpanjaitan\b/ },
  { label: 'Ahmad Yani', match: /\byani\b/ },
  { label: 'Pramuka', match: /\bpramuka\b/ },
]

// Side streets that share a name: "Gang …", "… Dalam", "Gunung Sahari II", "Pramuka Sari", "Jalan Kramat Raya 2"
const SIDE_STREET = /\b(gang|gg|dalam|pasar|lingkar|sari|samping|belakang)\b|\s(i{1,3}|iv|v|vi{1,3}|ix|x{1,3}|\d+[a-z]?)$/

// Rough DKI Jakarta bounds: the rule only applies there
const JAKARTA = { minLat: -6.38, maxLat: -6.08, minLng: 106.68, maxLng: 106.98 }
const inJakarta = (lat: number, lng: number) => lat >= JAKARTA.minLat && lat <= JAKARTA.maxLat && lng >= JAKARTA.minLng && lng <= JAKARTA.maxLng

export function ganjilGenapRoad(street: string): string | null {
  const n = street.toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim()
  if (SIDE_STREET.test(n)) return null
  return ROADS.find((r) => r.match.test(n))?.label ?? null
}

/** Is the rule in force at this moment (Jakarta time)? Holidays aren't known offline, so callers should mention them. */
export function ganjilGenapActive(now = new Date()) {
  const wib = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }))
  const day = wib.getDay()
  const mins = wib.getHours() * 60 + wib.getMinutes()
  const weekday = day >= 1 && day <= 5
  const inWindow = (mins >= 6 * 60 && mins < 10 * 60) || (mins >= 16 * 60 && mins < 21 * 60)
  return { active: weekday && inWindow, oddDate: wib.getDate() % 2 === 1, weekday, date: wib.getDate() }
}

export function plateAllowedToday(lastDigit: number, now = new Date()) {
  const { oddDate } = ganjilGenapActive(now)
  return (lastDigit % 2 === 1) === oddDate
}

export type GgSegment = { road: string; from: number; to: number }

/** Restricted stretches of a route, as coordinate index ranges (used for warnings and for avoidance polygons). */
export function ganjilGenapSegments(route: Route): GgSegment[] {
  const out: GgSegment[] = []
  route.steps.forEach((step, i) => {
    const at = route.coords[Math.min(step.at, route.coords.length - 1)]
    if (!at || !inJakarta(at[0], at[1])) return
    const road = step.streets.map(ganjilGenapRoad).find(Boolean)
    if (!road) return
    out.push({ road, from: step.at, to: route.steps[i + 1]?.at ?? route.coords.length - 1 })
  })
  return out
}

/** Distinct restricted road names on a route. */
export const ganjilGenapRoads = (route: Route) => [...new Set(ganjilGenapSegments(route).map((s) => s.road))]

/**
 * Short "road blocks" across the restricted stretches for Valhalla's exclude_polygons.
 * The public server caps exclude_polygons at 100 vertices and 10 km of ring circumference, so instead of fencing
 * whole roads we drop 1–3 blocks (~50 m long) spread along each restricted stretch: enough that the router stops
 * using that road; a second pass covers whatever the detour still touches.
 * Each block is ±halfWidth wide to catch both carriageways. Rings are closed, [lng, lat], 5 vertices each.
 */
export const MAX_BLOCKS = 19

export function avoidancePolygons(route: Route, maxBlocks = MAX_BLOCKS, halfWidth = 30): Array<Array<[number, number]>> {
  const polys: Array<Array<[number, number]>> = []
  // Leave the trip's own start/end usable: starting or ending on a restricted road must still route
  const ends = [route.coords[0], route.coords[route.coords.length - 1]].map(([lat, lng]) => ({ lat, lng }))
  const nearEnds = (c: LatLng) => ends.some((e) => haversine(e, c) < 250)

  for (const seg of ganjilGenapSegments(route)) {
    const pts = route.coords.slice(seg.from, seg.to + 1).map(([lat, lng]) => ({ lat, lng }))
    const cum = [0]
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]))
    const length = cum[cum.length - 1]
    if (length < 20) continue
    const n = Math.max(1, Math.min(3, Math.round(length / 700)))
    for (let k = 0; k < n; k++) {
      if (polys.length >= maxBlocks) return polys
      const target = ((k + 0.5) / n) * length
      const i = Math.max(0, cum.findIndex((d) => d >= target) - 1)
      const a = pts[i]
      const b = pts[Math.min(i + 1, pts.length - 1)]
      const t = cum[i + 1] > cum[i] ? (target - cum[i]) / (cum[i + 1] - cum[i]) : 0
      const c = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }
      if (!nearEnds(c)) polys.push(block(c, a, b, 25, halfWidth))
    }
  }
  return polys
}

/** Rectangle centred on c, aligned with the a→b direction. */
function block(c: LatLng, a: LatLng, b: LatLng, halfLen: number, halfWidth: number): Array<[number, number]> {
  const mPerLat = 111320
  const mPerLng = 111320 * Math.cos((c.lat * Math.PI) / 180)
  const dx = (b.lng - a.lng) * mPerLng
  const dy = (b.lat - a.lat) * mPerLat
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const corner = (along: number, across: number): [number, number] => [
    c.lng + (ux * along - uy * across) / mPerLng,
    c.lat + (uy * along + ux * across) / mPerLat,
  ]
  const first = corner(-halfLen, halfWidth)
  return [first, corner(halfLen, halfWidth), corner(halfLen, -halfWidth), corner(-halfLen, -halfWidth), first]
}
