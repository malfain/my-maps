import { onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as fbSignOut, type User } from 'firebase/auth'
import { FirebaseError } from 'firebase/app'
import { useCallback, useEffect, useState } from 'react'
import { auth, googleProvider } from './firebase'

export type AppUser = { uid: string; name: string; email: string; picture: string }

const toAppUser = (u: User): AppUser => ({
  uid: u.uid,
  name: u.displayName ?? u.email ?? 'Pengguna',
  email: u.email ?? '',
  picture: u.photoURL ?? '',
})

const AUTH_ERRORS: Record<string, string> = {
  'auth/unauthorized-domain': 'Domain ini belum diizinkan di Firebase Authentication → Settings → Authorized domains.',
  'auth/operation-not-allowed': 'Login Google belum diaktifkan di Firebase Authentication → Sign-in method.',
  'auth/configuration-not-found': 'Firebase Authentication belum diaktifkan (Console → Authentication → Get started).',
  'auth/network-request-failed': 'Koneksi bermasalah. Coba lagi.',
}

/** Firebase Authentication with Google. */
export function useAuth() {
  const [user, setUser] = useState<AppUser | null>(() => (auth.currentUser ? toAppUser(auth.currentUser) : null))
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u ? toAppUser(u) : null)
        setReady(true)
      }),
    [],
  )

  const signIn = useCallback(async () => {
    setError(null)
    setBusy(true)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (e) {
      const code = e instanceof FirebaseError ? e.code : ''
      if (code === 'auth/popup-blocked') await signInWithRedirect(auth, googleProvider)
      else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request')
        setError(AUTH_ERRORS[code] ?? 'Gagal masuk. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }, [])

  const signOut = useCallback(() => fbSignOut(auth), [])

  return { user, ready, busy, error, signIn, signOut }
}

export type Auth = ReturnType<typeof useAuth>
