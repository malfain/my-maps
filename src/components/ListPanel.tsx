import { Bookmark, History, Trash2, X } from 'lucide-react'
import type { LatLng, Place } from '../lib/geo'
import { PlaceRow } from './places'

type Props = {
  kind: 'saved' | 'recent'
  items: Place[]
  selectedId?: string
  userLoc: LatLng | null
  onPick: (p: Place) => void
  onRemove: (id: string) => void
  onClearAll: () => void
}

export function ListPanel({ kind, items, selectedId, userLoc, onPick, onRemove, onClearAll }: Props) {
  const saved = kind === 'saved'
  const Icon = saved ? Bookmark : History
  return (
    <section className="panel anim-rise flex min-h-0 flex-col p-4 pb-3.5" style={{ animationDelay: '0.1s' }}>
      <header className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[14px] font-medium">
          {saved ? 'Tersimpan' : 'Terakhir dilihat'}
          <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[9px] font-semibold">{items.length}</span>
        </h2>
        {items.length > 0 && (
          <button type="button" onClick={onClearAll} className="flex cursor-pointer items-center gap-1 text-[9.5px] text-mute transition-colors hover:text-ink">
            <Trash2 size={12} /> Hapus semua
          </button>
        )}
      </header>

      <div className="mt-3 border-t border-line pt-2">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-field text-mute">
              <Icon size={16} />
            </span>
            <p className="max-w-[220px] text-[10px] text-mute">
              {saved ? 'Belum ada tempat tersimpan. Pilih tempat lalu tekan ikon simpan.' : 'Tempat yang Anda buka akan muncul di sini.'}
            </p>
          </div>
        ) : (
          <ul className="no-scrollbar flex max-h-[420px] flex-col gap-0.5 overflow-y-auto">
            {items.map((p) => (
              <PlaceRow
                key={p.id}
                place={p}
                active={p.id === selectedId}
                from={userLoc}
                icon={<Icon size={13} className={saved ? 'text-brand-soft' : ''} />}
                onClick={() => onPick(p)}
                trailing={
                  <button type="button" aria-label="Hapus" onClick={() => onRemove(p.id)} className="cursor-pointer text-dim hover:text-ink">
                    <X size={13} />
                  </button>
                }
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
