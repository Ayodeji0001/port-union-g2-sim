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
  let carScaleEl: HTMLDivElement | null = null
  let leftSigEl: SVGGElement | null = null
  let rightSigEl: SVGGElement | null = null
  let brakeEl: SVGGElement | null = null
  let reverseEl: SVGGElement | null = null
  let headlightBeamEl: SVGGElement | null = null
  let checkpointMarkers: maplibregl.Marker[] = []
  let smoothedBearing = 0
  let currentThemeApplied: MapTheme | null = null
  let lastCameraUpdate = 0

  // Real Port Union street & landmark labels overlaid cleanly on the 2025 8cm Aerial map
  const PORT_UNION_LABELS_GEOJSON: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Port Union DriveTest · 91 Rylander', kind: 'poi' },
        geometry: { type: 'Point', coordinates: [-79.15242, 43.79678] },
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
            id: 'toronto-ortho-base',
            type: 'raster',
            source: 'torontoOrtho2025',
            paint: {
              'raster-saturation': 0.08,
              'raster-contrast': 0.08,
            },
          },
        ],
      }
    }
    return 'https://tiles.openfreemap.org/styles/dark'
  }

  function createRealisticCarElement(): HTMLDivElement {
    const root = document.createElement('div')
    root.className = 'relative flex items-center justify-center pointer-events-none'
    root.style.width = '92px'
    root.style.height = '148px'
    root.style.zIndex = '40'

    // True-proportion top-down modern touring sedan (Honda Civic / Toyota Corolla silhouette)
    // Scaled accurately to match real parked cars in Toronto 8cm aerial imagery!
    root.innerHTML = `
      <div class="absolute w-14 h-14 rounded-full bg-blue-500/20 animate-nav-halo"></div>
      <div data-car-scale class="relative w-full h-full flex items-center justify-center" style="transition: transform 220ms ease;">
        <div data-car-rot class="relative w-full h-full flex items-center justify-center" style="will-change: transform;">
          <svg viewBox="0 0 96 156" class="w-[74px] h-[120px] overflow-visible">
            <defs>
              <filter id="carDropShadow" x="-45%" y="-25%" width="190%" height="160%">
                <feDropShadow dx="0" dy="5" stdDeviation="4.5" flood-color="#020617" flood-opacity="0.52" />
              </filter>
              <!-- Sculpted pearl silver-white metallic paint -->
              <linearGradient id="carBodyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#94a3b8" />
                <stop offset="14%" stop-color="#e2e8f0" />
                <stop offset="32%" stop-color="#ffffff" />
                <stop offset="50%" stop-color="#f8fafc" />
                <stop offset="68%" stop-color="#ffffff" />
                <stop offset="86%" stop-color="#e2e8f0" />
                <stop offset="100%" stop-color="#64748b" />
              </linearGradient>
              <!-- Roof metallic reflection -->
              <linearGradient id="carRoofGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#ffffff" />
                <stop offset="50%" stop-color="#f1f5f9" />
                <stop offset="100%" stop-color="#cbd5e1" />
              </linearGradient>
              <!-- Deep tinted automotive glass -->
              <linearGradient id="glassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#334155" />
                <stop offset="30%" stop-color="#0f172a" />
                <stop offset="75%" stop-color="#1e293b" />
                <stop offset="100%" stop-color="#020617" />
              </linearGradient>
              <!-- Forward LED headlight beams -->
              <linearGradient id="headlightCone" x1="0%" y1="100%" x2="0%" y2="0%">
                <stop offset="0%" stop-color="#fef9c3" stop-opacity="0.58" />
                <stop offset="58%" stop-color="#fef08a" stop-opacity="0.16" />
                <stop offset="100%" stop-color="#fef08a" stop-opacity="0" />
              </linearGradient>
              <!-- Rear LED brake wash -->
              <radialGradient id="brakeGlow" cx="50%" cy="18%" r="72%">
                <stop offset="0%" stop-color="#ef4444" stop-opacity="0.92" />
                <stop offset="55%" stop-color="#dc2626" stop-opacity="0.32" />
                <stop offset="100%" stop-color="#dc2626" stop-opacity="0" />
              </radialGradient>
              <!-- Amber turn signal flare -->
              <radialGradient id="amberFlare" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fde047" stop-opacity="1" />
                <stop offset="48%" stop-color="#f59e0b" stop-opacity="0.62" />
                <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
              </radialGradient>
            </defs>

            <!-- Forward LED Headlight Cones -->
            <g data-headlights opacity="0.38">
              <path d="M34 32 L20 0 L43 0 L42 32 Z" fill="url(#headlightCone)" />
              <path d="M54 32 L53 0 L76 0 L62 32 Z" fill="url(#headlightCone)" />
            </g>

            <!-- Ground Contact Shadow -->
            <ellipse cx="48" cy="84" rx="20" ry="49" fill="rgba(2, 6, 23, 0.28)" />

            <g filter="url(#carDropShadow)">
              <!-- Tires neatly tucked in arches -->
              <rect x="27" y="42" width="4" height="16" rx="2" fill="#0f172a" />
              <rect x="65" y="42" width="4" height="16" rx="2" fill="#0f172a" />
              <rect x="27" y="102" width="4" height="16" rx="2" fill="#0f172a" />
              <rect x="65" y="102" width="4" height="16" rx="2" fill="#0f172a" />

              <!-- Aerodynamic Side Mirrors -->
              <path d="M29.5 60 L21.5 63.5 C20.5 64 20.5 66.5 22 67 L30 66 Z" fill="#e2e8f0" stroke="#64748b" stroke-width="0.7" />
              <path d="M66.5 60 L74.5 63.5 C75.5 64 75.5 66.5 74 67 L66 66 Z" fill="#e2e8f0" stroke="#64748b" stroke-width="0.7" />

              <!-- Sleek Modern Touring Sedan Body -->
              <path
                d="M34 29
                   C39.5 24.5, 56.5 24.5, 62 29
                   C66.5 32.5, 68 39, 68 48
                   L68 112
                   C68 122, 65.5 127.5, 61.5 129.5
                   C56 132, 40 132, 34.5 129.5
                   C30.5 127.5, 28 122, 28 112
                   L28 48
                   C28 39, 29.5 32.5, 34 29 Z"
                fill="url(#carBodyGrad)"
                stroke="#475569"
                stroke-width="0.9"
              />

              <!-- Hood Character Creases & Subtle Front Grille -->
              <path d="M36.5 34 Q38 47 35.5 56" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
              <path d="M59.5 34 Q58 47 60.5 56" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
              <path d="M40 26.8 Q48 25.5 56 26.8" fill="none" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round" />

              <!-- Panoramic Front Windshield -->
              <path
                d="M32.5 56
                   Q48 50.5 63.5 56
                   L61 73
                   Q48 70 35 73 Z"
                fill="url(#glassGrad)"
                stroke="#475569"
                stroke-width="0.7"
              />
              <!-- Diagonal Sky Reflection on Windshield -->
              <path d="M36 57.5 L45 54.5 L40 70.5 L35.5 71.5 Z" fill="#ffffff" opacity="0.18" />

              <!-- Sculpted Roof + Dark Panoramic Moonroof -->
              <path
                d="M35 73
                   Q48 70.5 61 73
                   L60 102
                   Q48 104 36 102 Z"
                fill="url(#carRoofGrad)"
                stroke="#cbd5e1"
                stroke-width="0.65"
              />
              <rect x="38" y="75.5" width="20" height="14" rx="3" fill="#0f172a" opacity="0.86" />
              <path d="M39.5 77 L48 77 L42 87 L39.5 87 Z" fill="#ffffff" opacity="0.15" />

              <!-- Side Window Glass -->
              <path d="M30 60 L34 73 L34 102 L30.5 110 Z" fill="#1e293b" opacity="0.88" />
              <path d="M66 60 L62 73 L62 102 L65.5 110 Z" fill="#1e293b" opacity="0.88" />

              <!-- Fastback Rear Windshield -->
              <path
                d="M36 102
                   Q48 104 60 102
                   L62 117
                   Q48 120.5 34 117 Z"
                fill="url(#glassGrad)"
                stroke="#475569"
                stroke-width="0.7"
              />
              <!-- Trunk Deck & Subtle Lip -->
              <path d="M35 125.5 Q48 127.5 61 125.5" fill="none" stroke="#94a3b8" stroke-width="1" />

              <!-- Swept LED DRL Headlights -->
              <path d="M32 32.5 Q35.5 29 40 30 L38.5 33.5 Q34.5 34 32 35.5 Z" fill="#fef9c3" stroke="#eab308" stroke-width="0.5" />
              <path d="M64 32.5 Q60.5 29 56 30 L57.5 33.5 Q61.5 34 64 35.5 Z" fill="#fef9c3" stroke="#eab308" stroke-width="0.5" />

              <!-- Sleek LED Taillight Signature -->
              <path d="M31.5 124.5 Q35.5 129 42 129.5 L42 127 Q36 126.5 32.5 123 Z" fill="#991b1b" />
              <path d="M64.5 124.5 Q60.5 129 54 129.5 L54 127 Q60 126.5 63.5 123 Z" fill="#991b1b" />
            </g>

            <!-- Active Red LED Brake Bar + Rear Road Wash -->
            <g data-brakes opacity="0">
              <ellipse cx="48" cy="136" rx="20" ry="11" fill="url(#brakeGlow)" />
              <path d="M31.5 124.5 Q35.5 129 42.5 129.5 L42.5 126.8 Q36 126.2 32.5 122.8 Z" fill="#ff2e2e" />
              <path d="M64.5 124.5 Q60.5 129 53.5 129.5 L53.5 126.8 Q60 126.2 63.5 122.8 Z" fill="#ff2e2e" />
              <rect x="42.5" y="116.5" width="11" height="2.2" rx="1" fill="#ff3b30" />
            </g>

            <!-- White Reverse Backup Lights -->
            <g data-reverse opacity="0">
              <rect x="42" y="127.5" width="4.2" height="2.6" rx="1" fill="#ffffff" />
              <rect x="49.8" y="127.5" width="4.2" height="2.6" rx="1" fill="#ffffff" />
            </g>

            <!-- Left Turn Signal Flares (Front + Mirror Repeater + Rear) -->
            <g data-sig-left opacity="0">
              <circle cx="31.5" cy="33.5" r="9.5" fill="url(#amberFlare)" />
              <circle cx="31.5" cy="33.5" r="2.7" fill="#fef08a" />
              <circle cx="22.5" cy="64.5" r="5" fill="url(#amberFlare)" />
              <circle cx="31.5" cy="125" r="9" fill="url(#amberFlare)" />
              <circle cx="31.5" cy="125" r="2.4" fill="#fef08a" />
            </g>

            <!-- Right Turn Signal Flares (Front + Mirror Repeater + Rear) -->
            <g data-sig-right opacity="0">
              <circle cx="64.5" cy="33.5" r="9.5" fill="url(#amberFlare)" />
              <circle cx="64.5" cy="33.5" r="2.7" fill="#fef08a" />
              <circle cx="73.5" cy="64.5" r="5" fill="url(#amberFlare)" />
              <circle cx="64.5" cy="125" r="9" fill="url(#amberFlare)" />
              <circle cx="64.5" cy="125" r="2.4" fill="#fef08a" />
            </g>
          </svg>
        </div>
      </div>
    `
    carRotEl = root.querySelector('[data-car-rot]')
    carScaleEl = root.querySelector('[data-car-scale]')
    leftSigEl = root.querySelector('[data-sig-left]')
    rightSigEl = root.querySelector('[data-sig-right]')
    brakeEl = root.querySelector('[data-brakes]')
    reverseEl = root.querySelector('[data-reverse]')
    headlightBeamEl = root.querySelector('[data-headlights]')
    return root
  }

  function addChevronImage(m: maplibregl.Map) {
    if (m.hasImage('route-chevron')) return
    // Crisp 2x Retina white directional chevron pointing right (along line direction)
    const size = 48
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)'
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

  function setupRouteLayers(m: maplibregl.Map) {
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
          'line-color': mapTheme === 'night' ? '#475569' : '#94a3b8',
          'line-width': 7,
          'line-opacity': 0.55,
        },
      })
    }

    if (!m.getLayer('route-remaining-glow')) {
      m.addLayer({
        id: 'route-remaining-glow',
        type: 'line',
        source: 'route-remaining',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#3b82f6',
          'line-width': 20,
          'line-blur': 10,
          'line-opacity': mapTheme === 'day' ? 0.22 : 0.48,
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
          'line-color': mapTheme === 'satellite' ? '#ffffff' : '#1d4ed8',
          'line-width': mapTheme === 'satellite' ? 12 : 13,
          'line-opacity': mapTheme === 'satellite' ? 0.88 : 0.94,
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
          'line-width': mapTheme === 'satellite' ? 7.5 : 8.5,
          'line-opacity': mapTheme === 'satellite' ? 0.86 : 0.98,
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
          'icon-size': 0.56,
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-keep-upright': false,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': 0.94,
        },
      })
    }

    // Crisp native street-name labels overlaid onto City of Toronto 2025 8cm Aerial imagery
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

  function updateCarScaleForZoom(m: maplibregl.Map) {
    if (!carScaleEl) return
    const z = m.getZoom()
    // Match real car size cleanly from zoom 18.6 down to Overview (~zoom 14.8)
    const scale = Math.max(0.45, Math.min(1.08, 0.45 + ((z - 14.8) / 3.8) * 0.63))
    carScaleEl.style.transform = `scale(${scale.toFixed(3)})`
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
          ? 'w-3.5 h-3.5 bg-amber-400'
          : isStop
            ? 'w-3 h-3 bg-red-500'
            : 'w-2.5 h-2.5 bg-white/95 ring-2 ring-blue-600/80'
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
      center: [PORT_UNION_CENTER[0], PORT_UNION_CENTER[1]],
      zoom: 18.0,
      pitch: cameraMode === '3d-nav' ? 58 : 0,
      bearing: frame.bearing,
      attributionControl: { compact: true },
    })

    map = m

    m.on('load', () => {
      setupRouteLayers(m)
      rebuildCheckpointMarkers(m)

      carRootEl = createRealisticCarElement()
      carMarker = new maplibregl.Marker({
        element: carRootEl,
        rotationAlignment: 'map',
        pitchAlignment: 'map',
      })
        .setLngLat([frame.position[0], frame.position[1]])
        .addTo(m)

      smoothedBearing = frame.bearing
      updateCarScaleForZoom(m)
      mapReady = true
    })

    // Robustly restore custom route layers after ANY style switch (both remote JSON and inline raster JSON!)
    m.on('style.load', () => {
      if (mapReady) {
        setupRouteLayers(m)
      }
    })

    m.on('zoom', () => {
      updateCarScaleForZoom(m)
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
    // For synchronous inline styles (Satellite 8cm), ensure route layers mount immediately too
    queueMicrotask(() => {
      if (map?.isStyleLoaded()) {
        setupRouteLayers(map)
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
    const locked = cameraLocked
    const mode = cameraMode
    const theme = mapTheme
    if (!map || !mapReady) return

    // Guard: ensure route layers exist if style just finished switching
    if (map.isStyleLoaded() && !map.getSource('route-remaining')) {
      setupRouteLayers(map)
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
      brakeEl.setAttribute('opacity', f.isBraking ? '1' : '0')
    }
    if (reverseEl) {
      reverseEl.setAttribute('opacity', f.gear === 'R' ? '1' : '0')
    }
    if (headlightBeamEl) {
      headlightBeamEl.setAttribute(
        'opacity',
        theme === 'night' ? '0.96' : theme === 'satellite' ? '0.62' : '0.32',
      )
    }

    const now = performance.now()
    if (locked && mode !== 'overview' && now - lastCameraUpdate > 50) {
      lastCameraUpdate = now
      const targetZoom = theme === 'satellite' ? 18.6 : mode === '3d-nav' ? 18.1 : 17.1
      map.easeTo({
        center: [f.position[0], f.position[1]],
        bearing: mode === '3d-nav' ? smoothedBearing : 0,
        pitch: mode === '3d-nav' ? 58 : 0,
        zoom: targetZoom,
        padding: { top: 80, bottom: 40, left: 0, right: 0 },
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
>
  <div
    class="pointer-events-none absolute inset-x-0 top-0 h-24 z-10 bg-gradient-to-b from-slate-950/22 via-slate-950/6 to-transparent"
  ></div>
</div>
