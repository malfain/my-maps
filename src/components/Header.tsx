import { Cloud, Loader2, LogOut, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Auth } from '../lib/auth'
import { isApp } from '../lib/native'
import { Avatar, MapsLogo } from './ui'

function GoogleG({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export function Header({ auth, synced }: { auth: Auth; synced: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <header className="anim-rise relative z-[700] flex items-center justify-between gap-3" style={{ animationDelay: '0.2s' }}>
      <div className="flex items-center gap-3">
        <span className="lg:hidden">
          <MapsLogo size={32} />
        </span>
        <h1 className="whitespace-nowrap text-[20px] font-medium tracking-[-0.01em] sm:text-[26px]">My Maps</h1>
      </div>

      <div ref={box} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex cursor-pointer items-center gap-3 rounded-full transition-colors active:scale-95 sm:bg-panel sm:py-[5px] sm:pl-4 sm:pr-[5px] sm:hover:bg-panel-2"
        >
          <div className="hidden text-right leading-tight sm:block">
            <p className="max-w-[160px] truncate text-[10.5px] font-medium">{auth.user ? auth.user.name : 'Masuk'}</p>
            <p className="max-w-[160px] truncate text-[8.5px] text-mute">{auth.user ? auth.user.email : 'dengan akun Google'}</p>
          </div>
          {auth.user ? (
            <Avatar src={auth.user.picture} name={auth.user.name} size={30} className="shadow-[0_2px_8px_rgba(0,0,0,0.25)]" />
          ) : (
            <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.25)]">
              <GoogleG size={15} />
            </span>
          )}
        </button>

        {open && (
          <div className="anim-pop absolute right-0 top-[calc(100%+8px)] w-[270px] rounded-[16px] bg-[#1c1e21] p-4 shadow-[0_16px_36px_rgba(0,0,0,0.5)] ring-1 ring-white/5">
            {auth.user ? (
              <>
                <div className="flex items-center gap-3">
                  <Avatar src={auth.user.picture} name={auth.user.name} size={40} />
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-[12px] font-medium">{auth.user.name}</p>
                    <p className="truncate text-[10px] text-mute">{auth.user.email}</p>
                  </div>
                </div>
                <p className="mt-3 flex items-center gap-1.5 rounded-[10px] bg-field px-3 py-2 text-[9.5px] text-mute">
                  <Cloud size={12} className={synced ? 'text-go' : ''} />
                  {synced ? 'Tempat tersimpan tersinkron ke akun' : 'Menyinkronkan…'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    auth.signOut()
                    setOpen(false)
                  }}
                  className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-field py-2 text-[11px] transition-colors hover:bg-[#36383d]"
                >
                  <LogOut size={13} /> Keluar
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-field text-mute">
                    <UserRound size={15} />
                  </span>
                  <div className="leading-tight">
                    <p className="text-[12px] font-medium">Masuk ke My Maps</p>
                    <p className="text-[9.5px] text-mute">Simpan tempat di akun Anda</p>
                  </div>
                </div>
                {isApp() ? (
                  <p className="mt-4 rounded-[10px] bg-field px-3 py-2.5 text-[9.5px] leading-relaxed text-mute">
                    Login Google belum tersedia di aplikasi Android (Google memblokir login di dalam WebView). Tempat tersimpan tetap aman
                    di HP ini; untuk sinkron antar perangkat, masuk lewat browser di my-maps-a86b8.web.app.
                  </p>
                ) : (
                <button
                  type="button"
                  disabled={auth.busy}
                  onClick={auth.signIn}
                  className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-full bg-white py-2.5 text-[11.5px] font-medium text-[#1f1f1f] transition hover:bg-[#f1f3f4] active:scale-[0.98] disabled:opacity-70"
                >
                  {auth.busy ? <Loader2 size={15} className="animate-spin" /> : <GoogleG size={16} />}
                  Lanjutkan dengan Google
                </button>
                )}
                {auth.error && <p className="mt-2.5 text-center text-[9.5px] leading-relaxed text-[#ff8a8a]">{auth.error}</p>}
                <p className="mt-3 text-center text-[9px] leading-relaxed text-dim">Masuk untuk menyinkronkan tempat tersimpan di semua perangkat.</p>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  )
}
