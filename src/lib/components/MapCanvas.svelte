<script lang="ts">
  import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/svelte/popover'
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from '@ui-sdk/svelte/segmented-control'
  import { Compass, Layers, LocateFixed, Moon, Satellite, Sun } from 'lucide-svelte'
  import maplibregl from 'maplibre-gl'
  import { onDestroy, onMount } from 'svelte'
  import type { CameraMode, G2Route, MapTheme } from '$lib/domain/schema'
  import { lerpAngle, type RouteIndex } from '$lib/engine/geo'
  import type { SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'

  interface Props {
    routes: readonly G2Route[]
    activeRouteId: string
    route: G2Route
    routeIndex: RouteIndex
    frame: SimFrame
    world: WorldSnapshot
    cameraMode: CameraMode
    mapTheme: MapTheme
    cameraLocked: boolean
    onSelectRoute: (routeId: string) => void
    onChangeTheme: (theme: MapTheme) => void
    onCycleCamera: () => void
    onRecenter: () => void
    onUserPan: () => void
    onSelectCheckpoint: (checkpointId: string) => void
  }

  let {
    routes,
    activeRouteId,
    route,
    routeIndex,
    frame,
    world,
    cameraMode,
    mapTheme,
    cameraLocked,
    onSelectRoute,
    onChangeTheme,
    onCycleCamera,
    onRecenter,
    onUserPan,
    onSelectCheckpoint,
  }: Props = $props()

  let mapContainer: HTMLDivElement | undefined = $state()
  let map: maplibregl.Map | null = null
  let mapReady = $state(false)
  let layerMenuOpen = $state(false)
  let checkpointMarkers: maplibregl.Marker[] = []
  let playerMarker: maplibregl.Marker | null = null
  let playerChevronEl: HTMLDivElement | null = null
  let smoothedBearing = 0
  let currentThemeApplied: MapTheme | null = null
  let lastCameraUpdate = 0
  let lastCameraDistM = -999
  let lastGeoSyncMs = 0

  const isDarkMap = $derived(mapTheme !== 'day')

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

  function buildTrafficGeoJson(w: WorldSnapshot): GeoJSON.FeatureCollection<GeoJSON.Point> {
    return {
      type: 'FeatureCollection',
      features: w.traffic.map((t) => ({
        type: 'Feature',
        properties: {
          kind: t.kind,
          isParked: t.isParked,
        },
        geometry: {
          type: 'Point',
          coordinates: [t.position[0], t.position[1]],
        },
      })),
    }
  }

  function getStyleSpec(theme: MapTheme): string | maplibregl.StyleSpecification {
    if (theme === 'day') {
      // Pure minimalist Tesla-style light silver-gray vector map!
      return 'https://tiles.openfreemap.org/styles/positron'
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
          { id: 'esri-instant-backdrop', type: 'raster', source: 'esriBackdrop' },
          {
            id: 'toronto-ortho-base',
            type: 'raster',
            source: 'torontoOrtho2025',
            paint: { 'raster-saturation': 0.08, 'raster-contrast': 0.06 },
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
      { width: size, height: size, data: new Uint8Array(imgData.data.buffer) },
      { pixelRatio: 2 },
    )
  }

  function setupRouteAndTrafficLayers(m: maplibregl.Map) {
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
    if (!m.getSource('live-traffic')) {
      m.addSource('live-traffic', {
        type: 'geojson',
        data: buildTrafficGeoJson(world),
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
          'line-opacity': 0.45,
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
          'line-color': mapTheme === 'day' ? '#ffffff' : '#1e3a8a',
          'line-width': 11,
          'line-opacity': 0.85,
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
          'line-width': 7,
          'line-opacity': 0.94,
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
          'symbol-spacing': 56,
          'icon-image': 'route-chevron',
          'icon-size': 0.48,
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-keep-upright': false,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: { 'icon-opacity': 0.9 },
      })
    }

    // Live Moving Traffic & TTC 86 Bus indicators directly on Tesla Navigation Map
    if (!m.getLayer('live-traffic-dots')) {
      m.addLayer({
        id: 'live-traffic-dots',
        type: 'circle',
        source: 'live-traffic',
        paint: {
          'circle-radius': ['match', ['get', 'kind'], 'ttc-bus', 7.5, 'cyclist', 4, 5],
          'circle-color': [
            'match',
            ['get', 'kind'],
            'ttc-bus',
            '#dc2626',
            'cyclist',
            '#0ea5e9',
            '#64748b',
          ],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.8,
          'circle-opacity': ['case', ['get', 'isParked'], 0.55, 0.92],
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
      el.className = `rounded-full border-2 border-white shadow-sm transition-transform hover:scale-150 cursor-pointer ${
        isManeuver
          ? 'w-3 h-3 bg-amber-400'
          : isStop
            ? 'w-2.5 h-2.5 bg-red-500'
            : 'w-2 h-2 bg-white ring-2 ring-blue-600/70'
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

  function mountPlayerMarker(m: maplibregl.Map) {
    playerMarker?.remove()
    const outer = document.createElement('div')
    outer.className = 'relative w-9 h-9 flex items-center justify-center pointer-events-none'
    outer.innerHTML = `
      <span class="absolute inset-0 rounded-full bg-blue-500/25 animate-nav-halo"></span>
      <div class="tesla-nav-arrow w-7 h-7 flex items-center justify-center drop-shadow-[0_3px_6px_rgba(37,99,235,0.45)]">
        <svg viewBox="0 0 28 28" class="w-7 h-7">
          <path d="M14 2 L24 24 L14 19.5 L4 24 Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round" />
        </svg>
      </div>
    `
    playerChevronEl = outer.querySelector('.tesla-nav-arrow') as HTMLDivElement | null
    playerMarker = new maplibregl.Marker({
      element: outer,
      rotationAlignment: 'map',
      pitchAlignment: 'map',
    })
      .setLngLat([frame.position[0], frame.position[1]])
      .addTo(m)
  }

  onMount(() => {
    if (!mapContainer) return
    currentThemeApplied = mapTheme

    const m = new maplibregl.Map({
      container: mapContainer,
      style: getStyleSpec(mapTheme),
      center: [frame.position[0], frame.position[1]],
      zoom: mapTheme === 'satellite' ? 18.2 : 16.6,
      pitch: cameraMode === '3d-nav' ? 45 : 0,
      bearing: cameraMode === '3d-nav' ? frame.bearing : 0,
      maxPitch: 68,
      attributionControl: { compact: true },
    })

    map = m

    const ro = new ResizeObserver(() => {
      m.resize()
    })
    ro.observe(mapContainer)

    m.on('load', () => {
      setupRouteAndTrafficLayers(m)
      rebuildCheckpointMarkers(m)
      mountPlayerMarker(m)
      smoothedBearing = frame.bearing
      mapReady = true
    })

    m.on('style.load', () => {
      if (mapReady) {
        setupRouteAndTrafficLayers(m)
      }
    })

    // Prevent missing third-party sprite warnings (e.g., OpenFreeMap Dark "wood-pattern")
    m.on('styleimagemissing', (ev) => {
      if (!m.hasImage(ev.id)) {
        m.addImage(ev.id, { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 0]) })
      }
    })

    m.on('dragstart', () => {
      onUserPan()
    })

    return () => {
      ro.disconnect()
    }
  })

  $effect(() => {
    const theme = mapTheme
    if (!map || !mapReady || currentThemeApplied === theme) return
    currentThemeApplied = theme
    map.setStyle(getStyleSpec(theme))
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
          padding: { top: 120, bottom: 48, left: 48, right: 56 },
          pitch: 0,
          bearing: 0,
          duration: 550,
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

    if (map.isStyleLoaded() && !map.getSource('route-remaining')) {
      setupRouteAndTrafficLayers(map)
    }

    smoothedBearing = lerpAngle(smoothedBearing, f.bearing, 0.22)
    playerMarker?.setLngLat([f.position[0], f.position[1]])
    if (playerChevronEl) {
      playerChevronEl.style.transform = `rotate(${smoothedBearing}deg)`
    }

    const now = performance.now()
    const jumped = Math.abs(f.distanceM - lastCameraDistM) >= 16

    // Throttle GeoJSON source updates gently during cruise, flush immediately on jump
    if (jumped || now - lastGeoSyncMs > 140) {
      lastGeoSyncMs = now
      const completedSrc = map.getSource('route-completed') as maplibregl.GeoJSONSource | undefined
      completedSrc?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: toPositions(f.completedCoords) },
      })
      const remainingSrc = map.getSource('route-remaining') as maplibregl.GeoJSONSource | undefined
      remainingSrc?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: toPositions(f.remainingCoords) },
      })
      const trafficSrc = map.getSource('live-traffic') as maplibregl.GeoJSONSource | undefined
      trafficSrc?.setData(buildTrafficGeoJson(w))
    }

    if (locked && mode !== 'overview' && (jumped || now - lastCameraUpdate > 85)) {
      lastCameraUpdate = now
      lastCameraDistM = f.distanceM
      const targetZoom = theme === 'satellite' ? 18.2 : mode === '3d-nav' ? 16.8 : 16.2
      if (jumped) {
        smoothedBearing = f.bearing
        map.jumpTo({
          center: [f.position[0], f.position[1]],
          bearing: mode === '3d-nav' ? f.bearing : 0,
          pitch: mode === '3d-nav' ? 45 : 0,
          zoom: targetZoom,
          padding: { top: 80, bottom: 20, left: 0, right: 0 },
        })
      } else {
        map.easeTo({
          center: [f.position[0], f.position[1]],
          bearing: mode === '3d-nav' ? smoothedBearing : 0,
          pitch: mode === '3d-nav' ? 45 : 0,
          zoom: targetZoom,
          padding: { top: 80, bottom: 20, left: 0, right: 0 },
          duration: 180,
          easing: (t) => t,
        })
      }
    }
  })

  onDestroy(() => {
    for (const mk of checkpointMarkers) mk.remove()
    playerMarker?.remove()
    map?.remove()
  })
</script>

<div
  class={`w-full h-full relative transition-colors duration-300 ${
    mapTheme === 'day' ? 'bg-[#eceff4]' : 'bg-[#141820]'
  }`}
>
  <div bind:this={mapContainer} data-testid="map-canvas" class="w-full h-full"></div>

  <!-- Clean Floating Tesla Right Map Controls Rail (Route A/B · Map Style · 2D/3D/Overview · Re-center) -->
  <div class="pointer-events-none absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
    <SegmentedControl
      value={activeRouteId}
      onValueChange={(next) => {
        if (next) onSelectRoute(next)
      }}
      orientation="vertical"
      loop={true}
      aria-label="Port Union route switcher"
      class={`pointer-events-auto relative flex flex-col p-1 rounded-xl border shadow-md backdrop-blur-xl ${
        isDarkMap
          ? 'bg-[#1a1f27]/92 border-white/10'
          : 'bg-white/94 border-slate-900/10'
      }`}
    >
      <SegmentedControlIndicator class="rounded-lg bg-blue-600 shadow-xs" />
      {#each routes as r, idx}
        <SegmentedControlItem
          value={r.id}
          data-testid={`route-tab-${r.id}`}
          title={r.name}
          class={`relative z-10 w-8 h-7 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            r.id === activeRouteId
              ? 'text-white'
              : isDarkMap
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          {idx === 0 ? 'A' : 'B'}
        </SegmentedControlItem>
      {/each}
    </SegmentedControl>

    <!-- Accessible Collision-Aware Map Style Popover (Tesla Vector Day / Real 8cm Aerial / Tesla Dark) -->
    <div class="pointer-events-auto relative">
      <Popover bind:open={layerMenuOpen}>
        <PopoverTrigger
          data-testid="map-layers-btn"
          aria-label="Switch map style"
          title="Map Style (Tesla Vector / Real 8cm Aerial / Dark)"
          class={`w-10 h-10 rounded-xl flex flex-col items-center justify-center border shadow-md backdrop-blur-xl transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            isDarkMap
              ? 'bg-[#1a1f27]/92 text-white border-white/10 hover:bg-[#222833]'
              : 'bg-white/94 text-slate-800 border-slate-900/10 hover:bg-white'
          }`}
        >
          {#if mapTheme === 'satellite'}
            <Satellite class="w-4 h-4 text-amber-400" />
            <span class="text-[7.5px] font-extrabold leading-none mt-0.5 text-amber-300">8cm</span>
          {:else if mapTheme === 'night'}
            <Moon class="w-4 h-4 text-blue-300" />
            <span class="text-[7.5px] font-extrabold leading-none mt-0.5 text-blue-200">DARK</span>
          {:else}
            <Layers class="w-4 h-4 text-slate-700" />
            <span class="text-[7.5px] font-extrabold leading-none mt-0.5 text-slate-600">MAP</span>
          {/if}
        </PopoverTrigger>

        <PopoverContent
          data-testid="map-layers-menu"
          side="left"
          align="start"
          sideOffset={8}
          class={`z-50 p-1.5 rounded-xl flex flex-col gap-1 min-w-[162px] border shadow-xl backdrop-blur-xl ${
            isDarkMap
              ? 'bg-[#1a1f27]/98 text-white border-white/12'
              : 'bg-white/98 text-slate-900 border-slate-900/10'
          }`}
        >
          <button
            type="button"
            data-testid="theme-day"
            onclick={() => {
              onChangeTheme('day')
              layerMenuOpen = false
            }}
            class={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              mapTheme === 'day' ? 'bg-blue-600 text-white' : 'hover:bg-slate-500/12'
            }`}
          >
            <Sun class="w-3.5 h-3.5" />
            <span>Tesla Vector Day</span>
          </button>
          <button
            type="button"
            data-testid="theme-satellite"
            onclick={() => {
              onChangeTheme('satellite')
              layerMenuOpen = false
            }}
            class={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              mapTheme === 'satellite' ? 'bg-amber-400 text-slate-950' : 'hover:bg-slate-500/12'
            }`}
          >
            <Satellite class="w-3.5 h-3.5" />
            <span>Real Aerial (8cm)</span>
          </button>
          <button
            type="button"
            data-testid="theme-night"
            onclick={() => {
              onChangeTheme('night')
              layerMenuOpen = false
            }}
            class={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              mapTheme === 'night' ? 'bg-slate-700 text-white' : 'hover:bg-slate-500/12'
            }`}
          >
            <Moon class="w-3.5 h-3.5" />
            <span>Tesla Dark Mode</span>
          </button>
        </PopoverContent>
      </Popover>
    </div>

    <button
      type="button"
      data-testid="camera-mode-btn"
      onclick={onCycleCamera}
      title={`Map Camera: ${cameraMode === '3d-nav' ? '3D Follow' : cameraMode === '2d-follow' ? 'North Up' : 'Full Route Overview'}`}
      class={`pointer-events-auto w-10 h-10 rounded-xl flex flex-col items-center justify-center border shadow-md backdrop-blur-xl transition cursor-pointer ${
        isDarkMap
          ? 'bg-[#1a1f27]/92 text-white border-white/10 hover:bg-[#222833]'
          : 'bg-white/94 text-slate-800 border-slate-900/10 hover:bg-white'
      }`}
    >
      <Compass class="w-4 h-4 text-blue-500" />
      <span class="text-[7.5px] font-extrabold leading-none mt-0.5 uppercase">
        {cameraMode === '3d-nav' ? '3D' : cameraMode === '2d-follow' ? '2D' : 'ALL'}
      </span>
    </button>

    {#if !cameraLocked}
      <button
        type="button"
        data-testid="recenter-btn"
        onclick={onRecenter}
        class="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg text-[11px] font-bold cursor-pointer"
      >
        <LocateFixed class="w-3.5 h-3.5" />
        <span>Re-center</span>
      </button>
    {/if}
  </div>
</div>
