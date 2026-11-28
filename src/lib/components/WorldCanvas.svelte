<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import type { CoordTuple, G2Route, MapTheme } from '$lib/domain/schema'
  import type { SimFrame } from '$lib/engine/simulation'
  import type { WorldSnapshot } from '$lib/engine/traffic'
  import {
    createPortUnionWorldEngine,
    type DriveCameraStyle,
    type PlayerVehicleId,
    type WorldEngineHandle,
  } from '$lib/three/worldEngine'

  interface Props {
    route: G2Route
    rightLaneRouteCoords: readonly CoordTuple[]
    frame: SimFrame
    world: WorldSnapshot
    cameraStyle: DriveCameraStyle
    mapTheme: MapTheme
    playerVehicle: PlayerVehicleId
  }

  let {
    route,
    rightLaneRouteCoords,
    frame,
    world,
    cameraStyle,
    mapTheme,
    playerVehicle,
  }: Props = $props()

  let wrapperEl: HTMLDivElement | undefined = $state()
  let canvasEl: HTMLCanvasElement | undefined = $state()
  let engine: WorldEngineHandle | null = null
  let lastRenderMs = 0
  let lastRouteId = ''
  let glbReady = $state(false)

  const isDark = $derived(mapTheme === 'night')

  onMount(() => {
    if (!canvasEl || !wrapperEl) return
    lastRouteId = route.id
    engine = createPortUnionWorldEngine(canvasEl, route, rightLaneRouteCoords, () => {
      glbReady = true
    })

    const syncSize = () => {
      if (!wrapperEl || !engine) return
      const w = wrapperEl.clientWidth
      const h = wrapperEl.clientHeight
      if (w > 0 && h > 0) engine.resize(w, h)
    }

    const ro = new ResizeObserver(syncSize)
    ro.observe(wrapperEl)
    window.addEventListener('resize', syncSize)
    syncSize()

    return () => {
      ro.disconnect()
      window.removeEventListener('resize', syncSize)
    }
  })

  $effect(() => {
    const r = route
    const coords = rightLaneRouteCoords
    if (!engine || r.id === lastRouteId) return
    lastRouteId = r.id
    engine.setRoute(r, coords)
  })

  $effect(() => {
    if (!engine) return
    engine.setPlayerVehicle(playerVehicle)
  })

  $effect(() => {
    const f = frame
    const w = world
    const cam = cameraStyle
    const theme = mapTheme
    if (!engine) return
    const now = performance.now()
    const dt = lastRenderMs === 0 ? 0.016 : Math.min(0.1, (now - lastRenderMs) / 1000)
    lastRenderMs = now
    engine.update(f, w, cam, theme, dt)
  })

  onDestroy(() => {
    engine?.dispose()
    engine = null
  })
</script>

<div
  bind:this={wrapperEl}
  data-testid="world-3d-canvas"
  class={`relative w-full h-full overflow-hidden transition-colors duration-300 ${
    isDark ? 'bg-[#13171f]' : 'bg-[#e6ebf1]'
  }`}
>
  <canvas bind:this={canvasEl} class="block w-full h-full"></canvas>
  {#if !glbReady}
    <div
      class={`pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md border ${
        isDark
          ? 'bg-slate-900/75 text-slate-200 border-white/10'
          : 'bg-white/80 text-slate-700 border-slate-900/10'
      }`}
    >
      Initializing 3D visualization…
    </div>
  {/if}
</div>
