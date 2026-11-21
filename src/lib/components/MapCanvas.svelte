<script lang="ts">
  import maplibregl from 'maplibre-gl'
  import { onDestroy, onMount } from 'svelte'
  import { PORT_UNION_CENTER } from '$lib/data/routes'
  import type { CameraMode, G2Route, MapTheme } from '$lib/domain/schema'
  import { type RouteIndex, lerpAngle } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    route: G2Route
    routeIndex: RouteIndex
    frame: SimFrame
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
    cameraMode,
    mapTheme,
    cameraLocked,
    onUserPan,
    onSelectCheckpoint,
  }: Props = $props()

  let mapContainer: HTMLDivElement | undefined = $state()
  let map: maplibregl.Map | null = null
  let mapReady = $state(false)
  let carMarker: maplibregl.Marker | null = null
  let carRootEl: HTMLDivElement | null = null
  let carRotEl: HTMLDivElement | null = null
  let leftSigEl: SVGGElement | null = null
  let rightSigEl: SVGGElement | null = null
  let brakeEl: SVGGElement | null = null
  let checkpointMarkers: maplibregl.Marker[] = []
  let smoothedBearing = 0
  let currentThemeApplied: MapTheme | null = null
  let lastCameraUpdate = 0

  function getStyleSpec(theme: MapTheme): string | maplibregl.StyleSpecification {
    if (theme === 'day') {
      return 'https://tiles.openfreemap.org/styles/liberty'
    }
    if (theme === 'satellite') {
      return {
        version: 8,
        sources: {
          esriSatellite: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 19,
            attribution: 'Imagery © Esri · Port Union Real Road Markings',
          },
          roadLabels: {
            type: 'raster',
            tiles: [
              'https://a.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png',
              'https://b.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}@2x.png',
            ],
            tileSize: 256,
            maxzoom: 19,
          },
        },
        layers: [
          {
            id: 'satellite-base',
            type: 'raster',
            source: 'esriSatellite',
            paint: {
              'raster-saturation': 0.08,
              'raster-contrast': 0.08,
            },
          },
          {
            id: 'street-labels',
            type: 'raster',
            source: 'roadLabels',
            paint: {
              'raster-opacity': 0.92,
            },
          },
        ],
      }
    }
    return {
      version: 8,
      sources: {
        cartoDark: {
          type: 'raster',
          tiles: [
            'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
            'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: '© OpenStreetMap · © CARTO',
        },
      },
      layers: [
        {
          id: 'carto-dark-base',
          type: 'raster',
          source: 'cartoDark',
        },
      ],
    }
  }

  function createCarElement(): HTMLDivElement {
    const root = document.createElement('div')
    root.className = 'relative flex items-center justify-center pointer-events-none'
    root.style.width = '56px'
    root.style.height = '56px'
    root.style.zIndex = '30'

    root.innerHTML = `
      <div class="absolute inset-1 rounded-full bg-blue-500/30 animate-nav-halo"></div>
      <div class="absolute inset-2.5 rounded-full bg-blue-500/20 border border-blue-400/50"></div>
      <div data-car-rot class="relative w-9 h-9 flex items-center justify-center" style="will-change: transform;">
        <svg viewBox="0 0 44 64" class="w-8 h-11 drop-shadow-[0_4px_6px_rgba(15,23,42,0.55)]">
          <!-- Shadow -->
          <rect x="6" y="7" width="32" height="52" rx="11" fill="rgba(15,23,42,0.28)" />
          <!-- Tires -->
          <rect x="4" y="12" width="4" height="11" rx="2" fill="#0f172a" />
          <rect x="36" y="12" width="4" height="11" rx="2" fill="#0f172a" />
          <rect x="4" y="42" width="4" height="11" rx="2" fill="#0f172a" />
          <rect x="36" y="42" width="4" height="11" rx="2" fill="#0f172a" />
          <!-- Body -->
          <rect x="7" y="4" width="30" height="54" rx="11" fill="#ffffff" stroke="#1d4ed8" stroke-width="2.2" />
          <!-- Hood highlight -->
          <path d="M12 10 Q22 6 32 10 L30 22 L14 22 Z" fill="#eff6ff" />
          <!-- Windshield -->
          <path d="M11 21 Q22 17 33 21 L31 31 Q22 29 13 31 Z" fill="#1e293b" />
          <!-- Roof -->
          <rect x="12" y="30" width="20" height="13" rx="4" fill="#dbeafe" />
          <!-- Rear window -->
          <path d="M13 44 L31 44 L29 51 Q22 52 15 51 Z" fill="#334155" />
          <!-- Headlights -->
          <rect x="10" y="5" width="7" height="3" rx="1.5" fill="#fef08a" />
          <rect x="27" y="5" width="7" height="3" rx="1.5" fill="#fef08a" />
          <!-- Brake lights -->
          <g data-brakes opacity="0.25">
            <rect x="10" y="55" width="8" height="3.2" rx="1.5" fill="#ef4444" />
            <rect x="26" y="55" width="8" height="3.2" rx="1.5" fill="#ef4444" />
          </g>
          <!-- Left turn signal -->
          <g data-sig-left opacity="0">
            <circle cx="9" cy="8" r="4" fill="#f59e0b" />
            <circle cx="9" cy="54" r="3.6" fill="#f59e0b" />
          </g>
          <!-- Right turn signal -->
          <g data-sig-right opacity="0">
            <circle cx="35" cy="8" r="4" fill="#f59e0b" />
            <circle cx="35" cy="54" r="3.6" fill="#f59e0b" />
          </g>
        </svg>
      </div>
    `
    carRotEl = root.querySelector('[data-car-rot]')
    leftSigEl = root.querySelector('[data-sig-left]')
    rightSigEl = root.querySelector('[data-sig-right]')
    brakeEl = root.querySelector('[data-brakes]')
    return root
  }

  function toPositions(coords: readonly (readonly [number, number])[]): [number, number][] {
    return coords.map(([lon, lat]) => [lon, lat])
  }

  function setupRouteLayers(m: maplibregl.Map) {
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
          'line-color': '#64748b',
          'line-width': 7,
          'line-opacity': 0.55,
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
          'line-color': mapTheme === 'satellite' ? '#ffffff' : '#1e40af',
          'line-width': 11,
          'line-opacity': 0.92,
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
          'line-color': '#1a73e8',
          'line-width': 7,
          'line-opacity': 0.98,
        },
      })
    }
  }

  function rebuildCheckpointMarkers(m: maplibregl.Map) {
    for (const mk of checkpointMarkers) mk.remove()
    checkpointMarkers = []

    for (let i = 0; i < route.checkpoints.length; i++) {
      const cp = route.checkpoints[i]
      // Sample exact coordinate along polyline for checkpoint
      let targetCoord = route.coordinates[0]
      let bestDiff = Number.POSITIVE_INFINITY
      for (let j = 0; j < routeIndex.cumDist.length; j++) {
        const diff = Math.abs(routeIndex.cumDist[j] - cp.distanceM)
        if (diff < bestDiff) {
          bestDiff = diff
          targetCoord = routeIndex.coords[j]
        }
      }

      const isStart = i === 0
      const isManeuver =
        cp.kind === 'uphill-park' ||
        cp.kind === 'parallel-park' ||
        cp.kind === 'three-point-turn' ||
        cp.kind === 'lane-change'
      const isStop = cp.kind === 'stop-sign'

      const el = document.createElement('button')
      el.type = 'button'
      el.style.zIndex = '5'
      el.title = `${cp.instruction} (${cp.street})`
      el.className = `flex items-center justify-center rounded-full border-2 border-white shadow-md transition-transform hover:scale-125 cursor-pointer font-bold text-[10px] ${
        isStart
          ? 'w-7 h-7 bg-emerald-600 text-white'
          : isManeuver
            ? 'w-6 h-6 bg-amber-500 text-slate-950'
            : isStop
              ? 'w-5 h-5 bg-red-600 text-white'
              : 'w-4 h-4 bg-blue-600 text-white'
      }`
      el.textContent = isStart ? 'DT' : isManeuver ? '★' : isStop ? 'S' : ''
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
      center: [PORT_UNION_CENTER[0], PORT_UNION_CENTER[1]],
      zoom: 17.2,
      pitch: cameraMode === '3d-nav' ? 52 : 0,
      bearing: frame.bearing,
      attributionControl: { compact: true },
    })

    map = m

    m.on('load', () => {
      setupRouteLayers(m)
      rebuildCheckpointMarkers(m)

      carRootEl = createCarElement()
      carMarker = new maplibregl.Marker({
        element: carRootEl,
        rotationAlignment: 'map',
        pitchAlignment: 'map',
      })
        .setLngLat([frame.position[0], frame.position[1]])
        .addTo(m)

      smoothedBearing = frame.bearing
      mapReady = true
    })

    m.on('dragstart', () => {
      onUserPan()
    })
  })

  // Switch map theme cleanly (Day / Satellite Real Markings / Night)
  $effect(() => {
    const theme = mapTheme
    if (!map || !mapReady || currentThemeApplied === theme) return
    currentThemeApplied = theme
    map.setStyle(getStyleSpec(theme))
    map.once('style.load', () => {
      if (map) {
        setupRouteLayers(map)
      }
    })
  })

  // Rebuild checkpoint pins when switching Route A / Route B
  $effect(() => {
    const _routeId = route.id
    if (!map || !mapReady) return
    void _routeId
    rebuildCheckpointMarkers(map)
  })

  // Fit bounds immediately when entering Overview mode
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
          padding: { top: 110, bottom: 130, left: 48, right: 48 },
          pitch: 0,
          bearing: 0,
          duration: 650,
        },
      )
    }
  })

  // Update route lines, car marker position/signals/brake lights, and follow camera every frame
  $effect(() => {
    const f = frame
    const locked = cameraLocked
    const mode = cameraMode
    const theme = mapTheme
    if (!map || !mapReady) return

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

    if (carMarker) {
      carMarker.setLngLat([f.position[0], f.position[1]])
    }
    if (carRotEl) {
      carRotEl.style.transform = `rotate(${smoothedBearing}deg)`
    }
    if (leftSigEl) {
      const on = f.signal === 'left' || f.signal === 'hazard'
      leftSigEl.setAttribute('opacity', on ? '1' : '0')
      leftSigEl.classList.toggle('animate-signal', on)
    }
    if (rightSigEl) {
      const on = f.signal === 'right' || f.signal === 'hazard'
      rightSigEl.setAttribute('opacity', on ? '1' : '0')
      rightSigEl.classList.toggle('animate-signal', on)
    }
    if (brakeEl) {
      brakeEl.setAttribute('opacity', f.isBraking ? '1' : '0.22')
    }

    const now = performance.now()
    if (locked && mode !== 'overview' && now - lastCameraUpdate > 55) {
      lastCameraUpdate = now
      const targetZoom = theme === 'satellite' ? 18.2 : mode === '3d-nav' ? 17.7 : 16.9
      map.easeTo({
        center: [f.position[0], f.position[1]],
        bearing: mode === '3d-nav' ? smoothedBearing : 0,
        pitch: mode === '3d-nav' ? 52 : 0,
        zoom: targetZoom,
        duration: 180,
        easing: (t) => t,
      })
    }
  })

  onDestroy(() => {
    for (const mk of checkpointMarkers) mk.remove()
    carMarker?.remove()
    map?.remove()
  })
</script>

<div
  bind:this={mapContainer}
  data-testid="map-canvas"
  class="w-full h-full relative bg-slate-200"
></div>
