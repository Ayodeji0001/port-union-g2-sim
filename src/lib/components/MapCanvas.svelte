<script lang="ts">
  import maplibregl from 'maplibre-gl'
  import { onDestroy, onMount } from 'svelte'
  import { PORT_UNION_CENTER } from '$lib/data/routes'
  import type { CameraMode, G2Route, MapTheme } from '$lib/domain/schema'
  import { type RouteIndex, lerpAngle } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'
  import { createPortUnion3DLayer, type ThreeSceneController } from '$lib/three/sceneLayer'

  interface Props {
    route: G2Route
    routeIndex: RouteIndex
    frame: SimFrame
    world: WorldSnapshot
    cameraMode: CameraMode
    mapTheme: MapTheme
    cameraLocked: boolean
    onUserPan: () => void
    onSelectCheckpoint: (checkpointId: string) => void
  }

  let {
    route,
    routeIndex,
    frame,
    world,
    cameraMode,
    mapTheme,
    cameraLocked,
    onUserPan,
    onSelectCheckpoint,
  }: Props = $props()

  let mapContainer: HTMLDivElement | undefined = $state()
  let map: maplibregl.Map | null = null
  let mapReady = $state(false)
  let threeController: ThreeSceneController | null = null
  let checkpointMarkers: maplibregl.Marker[] = []
  let smoothedBearing = 0
  let currentThemeApplied: MapTheme | null = null
  let lastCameraUpdate = 0
  let lastCameraDistM = -999

  const PORT_UNION_LABELS_GEOJSON: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Port Union DriveTest · 91 Rylander', kind: 'poi' },
        geometry: { type: 'Point', coordinates: [-79.15205, 43.79722] },
      },
      {
        type: 'Feature',
        properties: { name: 'Rylander Blvd (40)', kind: 'street' },
        geometry: { type: 'Point', coordinates: [-79.1536, 43.79772] },
      },
      {
        type: 'Feature',
        properties: { name: 'Tideswell Blvd (40)', kind: 'street' },
        geometry: { type: 'Point', coordinates: [-79.15555, 43.79895] },
      },
      {
        type: 'Feature',
        properties: { name: 'Durness Ave · Uphill (40)', kind: 'street' },
        geometry: { type: 'Point', coordinates: [-79.1533, 43.79998] },
      },
      {
        type: 'Feature',
        properties: { name: 'Durnford Rd (40)', kind: 'street' },
        geometry: { type: 'Point', coordinates: [-79.15068, 43.80055] },
      },
      {
        type: 'Feature',
        properties: { name: 'Vandorf St (40)', kind: 'street' },
        geometry: { type: 'Point', coordinates: [-79.15645, 43.80256] },
      },
      {
        type: 'Feature',
        properties: { name: 'Sheppard Ave E (60)', kind: 'arterial' },
        geometry: { type: 'Point', coordinates: [-79.1494, 43.80038] },
      },
      {
        type: 'Feature',
        properties: { name: 'Kingston Rd (60)', kind: 'arterial' },
        geometry: { type: 'Point', coordinates: [-79.1476, 43.79805] },
      },
    ],
  }

  function toPositions(coords: readonly (readonly [number, number])[]): [number, number][] {
    return coords.map(([lon, lat]) => [lon, lat])
  }

  function getStyleSpec(theme: MapTheme): string | maplibregl.StyleSpecification {
    if (theme === 'day') {
      return 'https://tiles.openfreemap.org/styles/liberty'
    }
    if (theme === 'satellite') {
      return {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {
          esriBackdrop: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 17,
          },
          torontoOrtho2025: {
            type: 'raster',
            tiles: [
              'https://gis.toronto.ca/arcgis/rest/services/basemap/cot_ortho_2025_color_8cm/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 22,
            attribution: 'City of Toronto 2025 8cm Aerial',
          },
        },
        layers: [
          {
            id: 'esri-instant-backdrop',
            type: 'raster',
            source: 'esriBackdrop',
          },
          {
            id: 'toronto-ortho-base',
            type: 'raster',
            source: 'torontoOrtho2025',
            paint: {
              'raster-saturation': 0.1,
              'raster-contrast': 0.08,
            },
          },
        ],
      }
    }
    return 'https://tiles.openfreemap.org/styles/dark'
  }

  function addChevronImage(m: maplibregl.Map) {
    if (m.hasImage('route-chevron')) return
    const size = 48
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
    ctx.lineWidth = 5.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(16, 12)
    ctx.lineTo(32, 24)
    ctx.lineTo(16, 36)
    ctx.stroke()
    const imgData = ctx.getImageData(0, 0, size, size)
    m.addImage(
      'route-chevron',
      {
        width: size,
        height: size,
        data: new Uint8Array(imgData.data.buffer),
      },
      { pixelRatio: 2 },
    )
  }

  function setupRouteAnd3DLayers(m: maplibregl.Map) {
    addChevronImage(m)

    if (!m.getSource('route-completed')) {
      m.addSource('route-completed', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: toPositions(frame.completedCoords) },
        },
      })
    }
    if (!m.getSource('route-remaining')) {
      m.addSource('route-remaining', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: toPositions(frame.remainingCoords) },
        },
      })
    }

    if (!m.getLayer('route-completed-line')) {
      m.addLayer({
        id: 'route-completed-line',
        type: 'line',
        source: 'route-completed',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#94a3b8',
          'line-width': 6,
          'line-opacity': 0.4,
        },
      })
    }

    // Translucent glowing guidance ribbon so real Toronto road paint & crosswalks stay visible underneath!
    if (!m.getLayer('route-remaining-glow')) {
      m.addLayer({
        id: 'route-remaining-glow',
        type: 'line',
        source: 'route-remaining',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#38bdf8',
          'line-width': 18,
          'line-blur': 10,
          'line-opacity': mapTheme === 'day' ? 0.2 : 0.36,
        },
      })
    }

    if (!m.getLayer('route-remaining-casing')) {
      m.addLayer({
        id: 'route-remaining-casing',
        type: 'line',
        source: 'route-remaining',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': mapTheme === 'satellite' ? 'rgba(255,255,255,0.72)' : '#1d4ed8',
          'line-width': mapTheme === 'satellite' ? 10 : 12,
          'line-opacity': mapTheme === 'satellite' ? 0.65 : 0.9,
        },
      })
    }

    if (!m.getLayer('route-remaining-line')) {
      m.addLayer({
        id: 'route-remaining-line',
        type: 'line',
        source: 'route-remaining',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#2563eb',
          'line-width': mapTheme === 'satellite' ? 6.5 : 8,
          'line-opacity': mapTheme === 'satellite' ? 0.68 : 0.92,
        },
      })
    }

    if (!m.getLayer('route-remaining-chevrons')) {
      m.addLayer({
        id: 'route-remaining-chevrons',
        type: 'symbol',
        source: 'route-remaining',
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 54,
          'icon-image': 'route-chevron',
          'icon-size': 0.52,
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-keep-upright': false,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': 0.9,
        },
      })
    }

    if (mapTheme === 'satellite' && !m.getSource('port-union-labels')) {
      m.addSource('port-union-labels', {
        type: 'geojson',
        data: PORT_UNION_LABELS_GEOJSON,
      })
      m.addLayer({
        id: 'port-union-street-labels',
        type: 'symbol',
        source: 'port-union-labels',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['match', ['get', 'kind'], 'poi', 12, 'arterial', 12.5, 11.5],
          'text-anchor': 'center',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(15, 23, 42, 0.92)',
          'text-halo-width': 2.2,
          'text-halo-blur': 0.6,
        },
      })
    }

    // Mount True WebGL Three.js 3D World Layer (recreate cleanly after style switches so car NEVER disappears!)
    if (!m.getLayer('port-union-3d-world')) {
      threeController?.dispose()
      threeController = createPortUnion3DLayer(PORT_UNION_CENTER)
      m.addLayer(threeController.layer)
    }
  }

  function rebuildCheckpointMarkers(m: maplibregl.Map) {
    for (const mk of checkpointMarkers) mk.remove()
    checkpointMarkers = []

    for (let i = 0; i < route.checkpoints.length; i++) {
      const cp = route.checkpoints[i]
      if (i === 0 || i === route.checkpoints.length - 1) continue

      let targetCoord = route.coordinates[0]
      let bestDiff = Number.POSITIVE_INFINITY
      for (let j = 0; j < routeIndex.cumDist.length; j++) {
        const diff = Math.abs(routeIndex.cumDist[j] - cp.distanceM)
        if (diff < bestDiff) {
          bestDiff = diff
          targetCoord = routeIndex.coords[j]
        }
      }

      const isManeuver =
        cp.kind === 'uphill-park' ||
        cp.kind === 'parallel-park' ||
        cp.kind === 'three-point-turn' ||
        cp.kind === 'lane-change'
      const isStop = cp.kind === 'stop-sign'

      const el = document.createElement('button')
      el.type = 'button'
      el.style.zIndex = '4'
      el.title = `${cp.instruction} · ${cp.street}`
      el.className = `rounded-full border-2 border-white/90 shadow-sm transition-transform hover:scale-150 cursor-pointer ${
        isManeuver
          ? 'w-3 h-3 bg-amber-400'
          : isStop
            ? 'w-2.5 h-2.5 bg-red-500'
            : 'w-2 h-2 bg-white/90 ring-2 ring-blue-600/70'
      }`
      el.addEventListener('click', (ev) => {
        ev.stopPropagation()
        onSelectCheckpoint(cp.id)
      })

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([targetCoord[0], targetCoord[1]])
        .addTo(m)
      checkpointMarkers.push(marker)
    }
  }

  onMount(() => {
    if (!mapContainer) return
    currentThemeApplied = mapTheme

    const m = new maplibregl.Map({
      container: mapContainer,
      style: getStyleSpec(mapTheme),
      center: [frame.position[0], frame.position[1]],
      zoom: mapTheme === 'satellite' ? 18.7 : 18.4,
      pitch: cameraMode === '3d-nav' ? 62 : 0,
      bearing: frame.bearing,
      maxPitch: 72,
      attributionControl: { compact: true },
    })

    map = m

    m.on('load', () => {
      setupRouteAnd3DLayers(m)
      rebuildCheckpointMarkers(m)
      smoothedBearing = frame.bearing
      threeController?.update(frame, world, mapTheme, smoothedBearing)
      mapReady = true
    })

    m.on('style.load', () => {
      if (mapReady) {
        setupRouteAnd3DLayers(m)
        threeController?.update(frame, world, mapTheme, smoothedBearing)
        m.triggerRepaint()
      }
    })

    m.on('dragstart', () => {
      onUserPan()
    })
  })

  $effect(() => {
    const theme = mapTheme
    if (!map || !mapReady || currentThemeApplied === theme) return
    currentThemeApplied = theme
    map.setStyle(getStyleSpec(theme))
    queueMicrotask(() => {
      if (map?.isStyleLoaded()) {
        setupRouteAnd3DLayers(map)
      }
    })
  })

  $effect(() => {
    const _routeId = route.id
    if (!map || !mapReady) return
    void _routeId
    rebuildCheckpointMarkers(map)
  })

  $effect(() => {
    if (!map || !mapReady) return
    if (cameraMode === 'overview') {
      const [[minLon, minLat], [maxLon, maxLat]] = routeIndex.bounds
      map.fitBounds(
        [
          [minLon, minLat],
          [maxLon, maxLat],
        ],
        {
          padding: { top: 130, bottom: 130, left: 48, right: 48 },
          pitch: 0,
          bearing: 0,
          duration: 650,
        },
      )
    }
  })

  $effect(() => {
    const f = frame
    const w = world
    const locked = cameraLocked
    const mode = cameraMode
    const theme = mapTheme
    if (!map || !mapReady) return

    if (map.isStyleLoaded() && !map.getLayer('port-union-3d-world')) {
      setupRouteAnd3DLayers(map)
    }

    const completedSrc = map.getSource('route-completed') as maplibregl.GeoJSONSource | undefined
    if (completedSrc) {
      completedSrc.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: toPositions(f.completedCoords) },
      })
    }

    const remainingSrc = map.getSource('route-remaining') as maplibregl.GeoJSONSource | undefined
    if (remainingSrc) {
      remainingSrc.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: toPositions(f.remainingCoords) },
      })
    }

    smoothedBearing = lerpAngle(smoothedBearing, f.bearing, 0.22)
    threeController?.update(f, w, theme, smoothedBearing)
    map.triggerRepaint()

    const now = performance.now()
    const jumped = Math.abs(f.distanceM - lastCameraDistM) >= 16
    if (locked && mode !== 'overview' && (jumped || now - lastCameraUpdate > 45)) {
      lastCameraUpdate = now
      lastCameraDistM = f.distanceM
      const targetZoom = theme === 'satellite' ? 18.7 : mode === '3d-nav' ? 18.4 : 17.4
      if (jumped) {
        smoothedBearing = f.bearing
        map.jumpTo({
          center: [f.position[0], f.position[1]],
          bearing: mode === '3d-nav' ? f.bearing : 0,
          pitch: mode === '3d-nav' ? 62 : 0,
          zoom: targetZoom,
          padding: { top: 110, bottom: 30, left: 0, right: 0 },
        })
      } else {
        map.easeTo({
          center: [f.position[0], f.position[1]],
          bearing: mode === '3d-nav' ? smoothedBearing : 0,
          pitch: mode === '3d-nav' ? 62 : 0,
          zoom: targetZoom,
          padding: { top: 110, bottom: 30, left: 0, right: 0 },
          duration: 160,
          easing: (t) => t,
        })
      }
    }
  })

  onDestroy(() => {
    for (const mk of checkpointMarkers) mk.remove()
    threeController?.dispose()
    map?.remove()
  })
</script>

<div
  bind:this={mapContainer}
  data-testid="map-canvas"
  class={`w-full h-full relative transition-colors duration-300 ${
    mapTheme === 'day' ? 'bg-slate-200' : 'bg-slate-900'
  }`}
>
  <div
    class="pointer-events-none absolute inset-x-0 top-0 h-28 z-10 bg-gradient-to-b from-slate-950/32 via-slate-950/10 to-transparent"
  ></div>
</div>
