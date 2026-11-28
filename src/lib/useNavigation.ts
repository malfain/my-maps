import { useEffect, useMemo, useRef, useState } from 'react'
import { haversine, type LatLng, type Route } from './geo'
import { bearing, cumulative, progressOn, spokenDistance, type Progress } from './nav'
import { callNative, isApp } from './native'

export type NavFix = LatLng & { accuracy: number }

type Options = {
  active: boolean
  route: Route | null
  destination: LatLng | null
  via: LatLng | null
  onReroute: (from: NavFix) => void
  onReachVia: (at: NavFix) => void
  onArrive: () => void
  onError: (msg: string) => void
}

const OFF_ROUTE_M = 45
const REROUTE_COOLDOWN_MS = 10000
const ARRIVE_M = 30

function speak(text: string) {
  // Android WebView has no speechSynthesis: the app speaks through the phone's TTS
  if (isApp()) {
    callNative('speak', text)
    return
  }
  if (!('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'id-ID'
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('id'))
  if (voice) u.voice = voice
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}

/** Live turn-by-turn guidance: GPS tracking, progress along the route, voice prompts, rerouting, screen wake lock. */
export function useNavigation({ active, route, destination, via, onReroute, onReachVia, onArrive, onError }: Options) {
  const [fix, setFix] = useState<NavFix | null>(null)
  const [heading, setHeading] = useState<number | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [muted, setMuted] = useState(false)

  const cb = useRef({ onReroute, onReachVia, onArrive, onError })
  useEffect(() => {
    cb.current = { onReroute, onReachVia, onArrive, onError }
  })
  const mutedRef = useRef(muted)
  mutedRef.current = muted

  const cum = useMemo(() => (route ? cumulative(route.coords) : []), [route])
  // joined: the driver has reached the route line once (starting inside a park/parking lot isn't "off route")
  const state = useRef({
    lastIdx: 0,
    offCount: 0,
    lastReroute: 0,
    joined: false,
    startGap: null as number | null,
    spoken: new Set<string>(),
    prev: null as LatLng | null,
  })
  const say = (key: string, text: string) => {
    if (state.current.spoken.has(key)) return
    state.current.spoken.add(key)
    if (!mutedRef.current) speak(text)
  }

  // New route (start or reroute): restart matching from its beginning
  useEffect(() => {
    state.current.lastIdx = 0
    state.current.offCount = 0
    state.current.joined = false
    state.current.startGap = null
    if (active && route?.steps[0]) say(`start-${route.distance}`, route.steps[0].instruction)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, active])

  // GPS watch
  useEffect(() => {
    if (!active) {
      setProgress(null)
      state.current.spoken.clear()
      return
    }
    if (!('geolocation' in navigator)) {
      cb.current.onError('Perangkat tidak mendukung GPS')
      return
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }
        const prev = state.current.prev
        // Device heading when moving, otherwise derive it from the last two fixes
        if (pos.coords.heading != null && !Number.isNaN(pos.coords.heading) && (pos.coords.speed ?? 0) > 1) setHeading(pos.coords.heading)
        else if (prev && haversine(prev, p) > 6) setHeading(bearing(prev, p))
        if (!prev || haversine(prev, p) > 6) state.current.prev = p
        setFix(p)
      },
      (err) => cb.current.onError(err.code === err.PERMISSION_DENIED ? 'Izin lokasi diblokir — navigasi butuh GPS' : 'Sinyal GPS hilang, mencoba lagi…'),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [active])

  // Keep the screen on while navigating
  useEffect(() => {
    if (!active) return
    if (isApp()) {
      callNative('keepAwake', true)
      return () => {
        callNative('keepAwake', false)
        callNative('stopSpeak')
      }
    }
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    const request = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => (lock = l))
        .catch(() => {})
    request()
    const onVisible = () => document.visibilityState === 'visible' && request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [active])

  // Progress, prompts, rerouting, arrival
  useEffect(() => {
    if (!active || !fix || !route || cum.length < 2) return
    const s = state.current
    const pr = progressOn(route, cum, fix, s.lastIdx)
    s.lastIdx = pr.idx
    setProgress(pr)

    if (via && haversine(fix, via) < ARRIVE_M + 10) {
      say(`via-${via.lat},${via.lng}`, 'Anda telah tiba di titik jemput')
      cb.current.onReachVia(fix)
      return
    }
    if (destination && (haversine(fix, destination) < ARRIVE_M || pr.remaining < ARRIVE_M)) {
      say('arrive', 'Anda telah tiba di tujuan')
      cb.current.onArrive()
      return
    }

    // Off route: two bad fixes in a row (ignoring very inaccurate ones), then recalculate.
    // Before joining the route only a big detour (>250 m) counts.
    if (pr.offRoute < 30) s.joined = true
    // Before joining (starting inside a park, parking lot…) only moving clearly away from the route counts
    s.startGap ??= pr.offRoute
    const limit = s.joined ? Math.max(OFF_ROUTE_M, fix.accuracy) : s.startGap + 150
    if (pr.offRoute > limit && fix.accuracy < 80) s.offCount++
    else s.offCount = 0
    if (s.offCount >= 2 && Date.now() - s.lastReroute > REROUTE_COOLDOWN_MS) {
      s.lastReroute = Date.now()
      s.offCount = 0
      say(`reroute-${s.lastReroute}`, 'Menghitung ulang rute')
      cb.current.onReroute(fix)
      return
    }

    const next = route.steps[pr.stepIdx + 1]
    if (next) {
      const key = `${route.distance}-${pr.stepIdx + 1}`
      if (pr.distToNext <= 60) say(`${key}-now`, next.instruction)
      else if (pr.distToNext <= 350 && pr.distToNext > 120) say(`${key}-soon`, `Dalam ${spokenDistance(pr.distToNext)}, ${next.instruction.charAt(0).toLowerCase()}${next.instruction.slice(1)}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, route, cum, active])

  return { fix, heading, progress, muted, setMuted }
}
