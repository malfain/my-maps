import { Crosshair, Volume2, VolumeX, X } from 'lucide-react'
import { formatDistance, formatDuration, type Route } from '../lib/geo'
import type { Progress } from '../lib/nav'
import { StepIcon } from './StepIcon'
import { cx } from './ui'

type Props = {
  route: Route | null
  progress: Progress | null
  hasFix: boolean
  muted: boolean
  following: boolean
  onToggleMute: () => void
  onRecenter: () => void
  onEnd: () => void
}

export function NavHUD({ route, progress, hasFix, muted, following, onToggleMute, onRecenter, onEnd }: Props) {
  const next = route && progress ? route.steps[progress.stepIdx + 1] : undefined
  const after = route && progress ? route.steps[progress.stepIdx + 2] : undefined
  const eta = progress ? new Date(Date.now() + progress.etaSeconds * 1000) : null

  return (
    <>
      {/* Maneuver banner */}
      <div className="anim-pop absolute inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[700] sm:inset-x-4">
        <div className="flex items-center gap-4 rounded-[22px] bg-[#1d6bf0] px-4 py-3.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]">
          {next ? (
            <>
              <StepIcon step={next} size={38} className="shrink-0" />
              <div className="min-w-0">
                <p className="text-[24px] font-semibold leading-none">{formatDistance(progress!.distToNext)}</p>
                <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-white/90">{next.instruction}</p>
              </div>
            </>
          ) : (
            <p className="py-1 text-[14px] font-medium">{hasFix ? (route ? 'Ikuti rute' : 'Menghitung rute…') : 'Mencari sinyal GPS…'}</p>
          )}
        </div>
        {after && progress && progress.distToNext < 400 && (
          <div className="ml-4 mt-[-6px] inline-flex items-center gap-2 rounded-b-[14px] bg-[#1557c7] px-3 pb-1.5 pt-2.5 text-[11px]">
            Lalu <StepIcon step={after} size={13} />
          </div>
        )}
      </div>

      {!following && (
        <button
          type="button"
          onClick={onRecenter}
          className="anim-pop absolute bottom-[120px] left-1/2 z-[700] flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-panel px-4 py-2.5 text-[12px] font-medium shadow-[0_10px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/10"
        >
          <Crosshair size={14} className="text-brand-soft" /> Pusatkan
        </button>
      )}

      {/* Trip summary */}
      <div className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-[700] sm:inset-x-4">
        <div className="map-glass flex items-center gap-3 rounded-[22px] py-3 pl-5 pr-3">
          <div className="min-w-0 flex-1">
            <p className="text-[22px] font-semibold leading-none text-go">{progress ? formatDuration(progress.etaSeconds) : '—'}</p>
            <p className="mt-1.5 text-[11px] text-mute">
              {progress ? formatDistance(progress.remaining) : '—'}
              {eta && ` · tiba ${eta.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`}
            </p>
          </div>
          <button
            type="button"
            aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
            onClick={onToggleMute}
            className={cx('grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-field transition active:scale-95', muted && 'text-mute')}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button
            type="button"
            onClick={onEnd}
            className="flex h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#e5484d] px-4 text-[12px] font-semibold transition active:scale-95"
          >
            <X size={15} strokeWidth={2.5} /> Akhiri
          </button>
        </div>
      </div>
    </>
  )
}
