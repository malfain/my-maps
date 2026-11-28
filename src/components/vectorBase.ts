import '@maplibre/maplibre-gl-leaflet'
import L from 'leaflet'
import { setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// MapLibre resolves its worker next to its own module file, which bundlers don't emit; point it explicitly
setWorkerUrl(workerUrl)

export function createVectorLayer(style: StyleSpecification) {
  // Credits go to Leaflet's attribution control (Layer#getAttribution reads options.attribution)
  const layer = L.maplibreGL({ style, attributionControl: false })
  layer.options.attribution =
    '&copy; <a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  return layer
}
