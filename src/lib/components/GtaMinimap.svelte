<script lang="ts">
  import { Maximize2 } from 'lucide-svelte'
  import maplibregl from 'maplibre-gl'
  import { onDestroy, onMount } from 'svelte'
  import type { MapTheme } from '$lib/domain/schema'
  import type { SimFrame } from '$lib/engine/simulation'

  interface Props {
    frame: SimFrame
    mapTheme?: MapTheme
    onExpandToFullMap: () => void
  }

  let { frame, mapTheme = 'satellite', onExpandToFullMap }: Props = $props()

  let container: HTMLDivElement | undefined = $state()
  let miniMap: maplibregl.Map | null = null
  let ready = $state(false)
  let lastSyncMs = 0
  let lastGeoDistM = -999
  const isNight = $derived(mapTheme === 'night')

  function toPositions(coords: readonly (readonly [number, number])[]): [number, number][] {
    return coords.map(([lon, lat]) => [lon, lat])
  }

  onMount(() => {
    if (!container || window.innerWidth < 640) return
    const m = new maplibregl.Map({
      container,
      interactive: false,
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          torontoOrtho2025: {
            type: 'raster',
            tiles: [
              'https://gis.toronto.ca/arcgis/rest/services/basemap/cot_ortho_2025_color_8cm/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            maxzoom: 20,
          },
        },
        layers: [
          {
            id: 'mini-ortho',
            type: 'raster',
            source: 'torontoOrtho2025',
            paint: { 'raster-saturation': -0.1, 'raster-contrast': 0.1 },
          },
        ],
      },
      center: [frame.position[0], frame.position[1]],
      zoom: 17.0,
      pitch: 40,
      bearing: frame.bearing,
    })

    miniMap = m
    m.on('load', () => {
      m.addSource('mini-route', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: toPositions(frame.remainingCoords) },
        },
      })
      m.addLayer({
        id: 'mini-route-line',
        type: 'line',
        source: 'mini-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#38bdf8',
          'line-width': 5,
          'line-opacity': 0.92,
        },
      })
      ready = true
    })
  })

  $effect(() => {
    const f = frame
    if (!miniMap || !ready) return
    const now = performance.now()
    const jumped = Math.abs(f.distanceM - lastGeoDistM) >= 16 || (f.distanceM === 0 && lastGeoDistM !== 0)
    // Bypass 250ms throttle immediately on checkpoint jumps, route switches, or resets!
    if (!jumped && now - lastSyncMs < 250) return
    lastSyncMs = now
    if (jumped) {
      lastGeoDistM = f.distanceM
      const src = miniMap.getSource('mini-route') as maplibregl.GeoJSONSource | undefined
      if (src) {
        src.setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: toPositions(f.remainingCoords) },
        })
      }
    }
    miniMap.jumpTo({
      center: [f.position[0], f.position[1]],
      bearing: f.bearing,
      pitch: 40,
      zoom: 17.0,
    })
  })

  onDestroy(() => {
    miniMap?.remove()
  })
</script>

<!-- GTA V / VI Style Corner Live Aerial GPS Radar (Tap to Expand Full 8cm Map) -->
<button
  type="button"
  data-testid="gta-minimap"
  data-night={isNight ? 'true' : 'false'}
  onclick={onExpandToFullMap}
  title="Tap to switch to Full-Screen 8cm Aerial Map"
  class={`hidden sm:block fixed left-4 top-28 z-25 w-44 h-28 rounded-2xl overflow-hidden border-2 shadow-[0_14px_34px_-6px_rgba(0,0,0,0.65)] bg-slate-950 cursor-pointer group hover:border-sky-400/80 transition ${
    isNight ? 'border-indigo-400/35' : 'border-white/30'
  }`}
>
  <div
    bind:this={container}
    class={`w-full h-full pointer-events-none transition duration-300 ${
      isNight ? 'brightness-[0.58] contrast-125 saturate-[0.65]' : ''
    }`}
  ></div>
  {#if isNight}
    <div class="pointer-events-none absolute inset-0 bg-indigo-950/30"></div>
  {/if}
  <!-- Fixed Center Player Heading Chevron -->
  <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
    <svg viewBox="0 0 24 24" class="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
      <path d="M12 3 L20 20 L12 16 L4 20 Z" fill="#ffffff" stroke="#1d4ed8" stroke-width="2" />
    </svg>
  </div>
  <div class="pointer-events-none absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-slate-950/75 text-[9px] font-bold text-sky-300 flex items-center gap-1 group-hover:bg-blue-600 group-hover:text-white transition">
    <span>GPS</span>
    <Maximize2 class="w-2.5 h-2.5" />
  </div>
</button>
