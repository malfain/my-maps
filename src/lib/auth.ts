import { useCallback, useEffect, useState } from 'react'

/** Google Identity Services ("Sign in with Google") — client-side only. */
export type GoogleUser = { sub: string; name: string; email: string; picture: string }

type CredentialResponse = { credential: string }
type GoogleId = {
  initialize: (cfg: { client_id: string; callback: (r: CredentialResponse) => void; auto_select?: boolean; ux_mode?: 'popup' }) => void
  renderButton: (el: HTMLElement, opts: Record<string, string | number>) => void
  disableAutoSelect: () => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || ''
const STORAGE_KEY = 'mymaps:user'

let scriptPromise: Promise<void> | null = null
function loadGsi() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      scriptPromise = null
      reject(new Error('Gagal memuat Google Sign-In'))
    }
    document.head.appendChild(s)
  })
  return scriptPromise
}

function decodeJwt(token: string): GoogleUser {
  const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  const json = decodeURIComponent(
    atob(b64)
      .split('')
      .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
      .join(''),
  )
  const p = JSON.parse(json)
  return { sub: p.sub, name: p.name, email: p.email, picture: p.picture }
}

function readStored(): GoogleUser | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
  } catch {
    return null
  }
}

export function useGoogleAuth() {
  const [user, setUser] = useState<GoogleUser | null>(readStored)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return
    let alive = true
    loadGsi()
      .then(() => {
        if (!alive || !window.google) return
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          ux_mode: 'popup',
          callback: (r) => {
            const u = decodeJwt(r.credential)
            setUser(u)
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(u))
            } catch {
              /* ignore */
            }
          },
        })
        setReady(true)
      })
      .catch((e: Error) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [])

  const renderButton = useCallback(
    (el: HTMLElement | null) => {
      if (!el || !ready || !window.google) return
      el.innerHTML = ''
      window.google.accounts.id.renderButton(el, { theme: 'filled_black', shape: 'pill', size: 'large', text: 'signin_with', locale: 'id', width: 240 })
    },
    [ready],
  )

  const signOut = useCallback(() => {
    window.google?.accounts.id.disableAutoSelect()
    setUser(null)
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }, [])

  return { user, ready, error, configured: !!GOOGLE_CLIENT_ID, renderButton, signOut }
}
