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

  let canvasEl: HTMLCanvasElement | undefined = $state()
  let engine: WorldEngineHandle | null = null
  let lastRenderMs = 0
  let lastRouteId = ''
  let glbReady = $state(false)

  onMount(() => {
    if (!canvasEl) return
    lastRouteId = route.id
    engine = createPortUnionWorldEngine(canvasEl, route, rightLaneRouteCoords, () => {
      glbReady = true
    })

    const onResize = () => {
      if (!canvasEl || !engine) return
      engine.resize(canvasEl.clientWidth, canvasEl.clientHeight)
    }
    window.addEventListener('resize', onResize)
    onResize()

    return () => {
      window.removeEventListener('resize', onResize)
    }
  })

  // Only rebuild route polyline when active route ID genuinely switches (never per-frame!)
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

<div data-testid="world-3d-canvas" class="relative w-full h-full bg-slate-950">
  <canvas bind:this={canvasEl} class="block w-full h-full"></canvas>
  {#if !glbReady}
    <div
      class="pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full glass-dark text-[11px] font-semibold text-slate-200 border border-white/10"
    >
      Loading 3D vehicles &amp; HDRI sky…
    </div>
  {/if}
</div>
