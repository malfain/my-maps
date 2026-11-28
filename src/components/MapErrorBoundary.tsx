import { Component, type ReactNode } from 'react'

/** Keeps the rest of the app usable if the map renderer throws. */
export class MapErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('[MapView]', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <section className="grid h-full min-h-[360px] place-items-center rounded-[22px] bg-[#10161f] p-6 text-center">
        <div>
          <p className="text-[12px] font-medium">Peta gagal dimuat</p>
          <button
            type="button"
            onClick={() => this.setState({ failed: false })}
            className="mt-3 cursor-pointer rounded-full bg-field px-4 py-2 text-[11px] transition-colors hover:bg-[#36383d]"
          >
            Coba lagi
          </button>
        </div>
      </section>
    )
  }
}
