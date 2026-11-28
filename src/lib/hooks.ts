import { useEffect, useState } from 'react'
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
