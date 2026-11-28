import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useEffect, useRef, useState } from 'react'
import { db } from './firebase'
import { autocomplete, type LatLng, type Place } from './geo'

/** Debounced typeahead. `skip` = a value set by picking a suggestion (no request for it). */
export function usePlaceSearch(query: string, getCenter?: () => LatLng | undefined, skip?: string) {
  const [state, setState] = useState<{ q: string; results: Place[] }>({ q: '', results: [] })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const q = query.trim()
    if (q.length < 3 || q === skip) {
      setState({ q: '', results: [] })
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    const t = setTimeout(() => {
      autocomplete(q, getCenter?.(), ctrl.signal)
        .then((results) => setState({ q, results }))
        .catch((e) => e.name !== 'AbortError' && setState({ q, results: [] }))
        .finally(() => !ctrl.signal.aborted && setLoading(false))
    }, 350)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
    // getCenter is read lazily at fire time; it should not retrigger the search
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, skip])

  // Only expose results that belong to the text currently in the field
  const fresh = state.q === query.trim()
  return { results: fresh ? state.results : [], loading }
}

export function useStoredList<T>(key: string) {
  const [items, setItems] = useState<T[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(v) ? (v as T[]) : []
    } catch {
      return []
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(items))
    } catch {
      /* storage unavailable: keep in memory only */
    }
  }, [key, items])
  return [items, setItems] as const
}

type Lists = { saved: Place[]; recent: Place[] }
type Updater = (xs: Place[]) => Place[]
const MAX: Record<keyof Lists, number> = { saved: 500, recent: 20 }

const unionById = (a: Place[], b: Place[], max: number) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))].slice(0, max)
// Firestore rejects `undefined` fields (e.g. a place without `kind`)
const clean = (xs: Place[]) => JSON.parse(JSON.stringify(xs)) as Place[]

/**
 * Saved & recent places. Signed out → this browser's localStorage.
 * Signed in → Firestore `users/{uid}`, live-synced across devices; device-only items are folded in on first sync.
 */
export function usePlaceLists(uid: string | null) {
  const [localSaved, setLocalSaved] = useStoredList<Place>('mymaps:saved')
  const [localRecent, setLocalRecent] = useStoredList<Place>('mymaps:recent')
  const [cloud, setCloud] = useState<Lists | null>(null)
  const cloudRef = useRef<Lists | null>(null)
  const localRef = useRef<Lists>({ saved: localSaved, recent: localRecent })
  localRef.current = { saved: localSaved, recent: localRecent }

  useEffect(() => {
    cloudRef.current = null
    setCloud(null)
    if (!uid) return
    const ref = doc(db, 'users', uid)
    let first = true
    return onSnapshot(
      ref,
      (snap) => {
        const d = snap.data() as Partial<Lists> | undefined
        let next: Lists = { saved: Array.isArray(d?.saved) ? d.saved : [], recent: Array.isArray(d?.recent) ? d.recent : [] }
        if (first) {
          first = false
          const merged = {
            saved: unionById(next.saved, localRef.current.saved, MAX.saved),
            recent: unionById(next.recent, localRef.current.recent, MAX.recent),
          }
          if (merged.saved.length !== next.saved.length || merged.recent.length !== next.recent.length) {
            setDoc(ref, { saved: clean(merged.saved), recent: clean(merged.recent), updatedAt: serverTimestamp() }, { merge: true })
          }
          next = merged
        }
        cloudRef.current = next
        setCloud(next)
      },
      () => {
        // Rules/network failure: fall back to local lists
        cloudRef.current = null
        setCloud(null)
      },
    )
  }, [uid])

  const setter = (key: keyof Lists) => (fn: Updater) => {
    const current = cloudRef.current
    if (!uid || !current) {
      ;(key === 'saved' ? setLocalSaved : setLocalRecent)(fn)
      return
    }
    const nextList = fn(current[key]).slice(0, MAX[key])
    const next = { ...current, [key]: nextList }
    cloudRef.current = next
    setCloud(next)
    setDoc(doc(db, 'users', uid), { [key]: clean(nextList), updatedAt: serverTimestamp() }, { merge: true })
  }

  return {
    saved: cloud?.saved ?? localSaved,
    recent: cloud?.recent ?? localRecent,
    setSaved: setter('saved'),
    setRecent: setter('recent'),
    synced: !!cloud,
  }
}

/** Small persisted preference (this browser only). */
export function usePref<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage unavailable */
    }
  }, [key, value])
  return [value, setValue] as const
}

/** Re-render every `ms` (for time-of-day rules). */
export function useNow(ms = 60000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}
