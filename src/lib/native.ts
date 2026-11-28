/** Bridge to the Android wrapper (Documents/my_maps_flutter). Everything no-ops in a normal browser. */
type Bridge = { callHandler: (name: string, ...args: unknown[]) => Promise<unknown> }

const bridge = () => (window as unknown as { flutter_inappwebview?: Bridge }).flutter_inappwebview

export const isApp = () => !!bridge() || navigator.userAgent.includes('MyMapsApp')

export function callNative(name: string, ...args: unknown[]): Promise<unknown> | undefined {
  return bridge()?.callHandler(name, ...args)
}
