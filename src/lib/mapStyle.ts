import type { LayerSpecification, RasterDEMSourceSpecification, StyleSpecification } from 'maplibre-gl'

/**
 * Detailed vector basemap: OpenFreeMap "dark" (all OSM roads incl. gang/service/path),
 * recoloured to the app's navy palette, plus the POI icon layers from OpenFreeMap "liberty".
 */
const OFM = 'https://tiles.openfreemap.org/styles'

const C = {
  bg: '#121b2b',
  water: '#0a111c',
  residential: '#16213a',
  park: '#14263a',
  building: '#1a2639',
  buildingLine: '#22314a',
  path: '#2b3d5c',
  minor: '#2c3f60',
  major: '#3a5180',
  majorCasing: '#1b2740',
  motorway: '#4a679c',
  rail: '#2b3d5c',
  label: '#8fa3c2',
  labelStrong: '#c9d6ea',
  halo: '#0c1320',
  poiText: '#9fb4d4',
}

const PAINT: Record<string, Record<string, unknown>> = {
  background: { 'background-color': C.bg },
  water: { 'fill-color': C.water },
  waterway: { 'line-color': C.water },
  landuse_residential: { 'fill-color': C.residential, 'fill-opacity': 0.6 },
  landcover_wood: { 'fill-color': C.park, 'fill-opacity': 0.6 },
  landuse_park: { 'fill-color': C.park, 'fill-opacity': 0.7 },
  building: { 'fill-color': C.building, 'fill-outline-color': C.buildingLine },
  highway_path: { 'line-color': C.path },
  highway_minor: { 'line-color': C.minor, 'line-opacity': 1 },
  highway_major_casing: { 'line-color': C.majorCasing },
  highway_major_inner: { 'line-color': C.major },
  highway_major_subtle: { 'line-color': C.major },
  highway_motorway_casing: { 'line-color': C.majorCasing },
  highway_motorway_inner: { 'line-color': C.motorway },
  highway_motorway_subtle: { 'line-color': C.motorway },
  railway: { 'line-color': C.rail },
  railway_dashline: { 'line-color': C.bg },
  railway_transit: { 'line-color': C.rail },
  railway_transit_dashline: { 'line-color': C.bg },
  railway_minor: { 'line-color': C.rail },
  railway_minor_dashline: { 'line-color': C.bg },
}

const isLabel = (l: LayerSpecification) => l.type === 'symbol'

// Prefer the local (Indonesian) name over the English one: Monumen Nasional, not National Monument
const LOCAL_NAME = ['coalesce', ['get', 'name'], ['get', 'name:latin'], ['get', 'name_en']]
function localizeLabel(l: LayerSpecification): LayerSpecification {
  const layout = (l as { layout?: Record<string, unknown> }).layout
  if (!layout?.['text-field'] || !JSON.stringify(layout['text-field']).includes('name_en')) return l
  return { ...l, layout: { ...layout, 'text-field': LOCAL_NAME } } as LayerSpecification
}

let cached: Promise<StyleSpecification> | null = null

export function loadNavyStyle(): Promise<StyleSpecification> {
  cached ??= (async () => {
    const [dark, liberty] = (await Promise.all([fetch(`${OFM}/dark`), fetch(`${OFM}/liberty`)].map((p) => p.then((r) => r.json())))) as [
      StyleSpecification,
      StyleSpecification,
    ]

    const layers = dark.layers.map(localizeLabel).map((l) => {
      const override = PAINT[l.id]
      if (override) return { ...l, paint: { ...(l.paint as object), ...override } } as LayerSpecification
      if (isLabel(l)) {
        const strong = l.id.startsWith('place_city') || l.id === 'place_town'
        return {
          ...l,
          paint: { ...(l.paint as object), 'text-color': strong ? C.labelStrong : C.label, 'text-halo-color': C.halo, 'text-halo-width': 1.2 },
        } as LayerSpecification
      }
      return l
    })

    // POI icons + names (shops, mosques, hospitals, fuel, transit…) from liberty; same sprite & glyphs
    const pois = liberty.layers
      .filter((l) => l.id.startsWith('poi_'))
      .map(localizeLabel)
      .map((l) => ({ ...l, paint: { ...(l.paint as object), 'text-color': C.poiText, 'text-halo-color': C.halo, 'text-halo-width': 1.2 } }) as LayerSpecification)
    const firstPlace = layers.findIndex((l) => l.id.startsWith('place_'))
    layers.splice(firstPlace < 0 ? layers.length : firstPlace, 0, ...pois)

    // 3D buildings (OSM heights), hidden until 3D mode is switched on
    const building3d = liberty.layers.find((l) => l.id === 'building-3d')
    if (building3d) {
      const at = layers.findIndex((l) => l.id === 'building')
      layers.splice(at < 0 ? layers.length : at + 1, 0, {
        ...building3d,
        layout: { visibility: 'none' },
        paint: {
          ...(building3d.paint as object),
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'render_height'], 0, '#1d2a42', 40, '#26385a', 150, '#30476f'],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true,
        },
      } as LayerSpecification)
    }

    return { ...dark, sprite: liberty.sprite, layers }
  })().catch((e) => {
    cached = null
    throw e
  })
  return cached
}

/** Simple raster style (satellite, terrain, or the fallback basemap). */
export function rasterStyle(layers: Array<{ tiles: string[]; maxzoom: number; attribution?: string }>): StyleSpecification {
  return {
    version: 8,
    sources: Object.fromEntries(
      layers.map((l, i) => [`raster${i}`, { type: 'raster', tiles: l.tiles, tileSize: 256, maxzoom: l.maxzoom, attribution: l.attribution }]),
    ),
    layers: layers.map((_, i) => ({ id: `raster${i}`, type: 'raster', source: `raster${i}` })),
  }
}

/** Free global elevation tiles (AWS Open Data, Terrarium encoding) for 3D terrain. */
export const DEM_SOURCE: RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 15,
  attribution: 'Elevasi &copy; Mapzen, AWS',
}
