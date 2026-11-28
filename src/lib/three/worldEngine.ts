import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { CoordTuple, G2Route, MapTheme } from '$lib/domain/schema'
import { lerpAngle } from '$lib/engine/geo'
import type { SimFrame } from '$lib/engine/simulation'
import type { PedestrianActor, TrafficActor, WorldSnapshot } from '$lib/engine/traffic'
import { getFsdPalette } from './fsdTheme'
import {
  type BuiltWorldHandles,
  buildPortUnion3DWorld,
  computeRoadSlopePitchRad,
  getElevationAtXZ,
  lngLatToWorldXZ,
} from './roadBuilder'

export type DriveCameraStyle = 'chase' | 'driver' | 'aerial'
export type PlayerVehicleId = 'coupe' | 'tesla' | 'hatchback'

interface LoadedAssets {
  coupe?: THREE.Group
  tesla?: THREE.Group
  truck?: THREE.Group
  pedestrian?: { scene: THREE.Group; walkClip: THREE.AnimationClip | null }
}

interface PlayerCarRig {
  root: THREE.Group
  wheelNodes: THREE.Object3D[]
  frontWheelPivots: THREE.Group[]
  taillightMats: THREE.MeshStandardMaterial[]
  signalMats: THREE.MeshStandardMaterial[]
  brakeLightPointL: THREE.PointLight
  brakeLightPointR: THREE.PointLight
  flushSignalLeft: THREE.Mesh | null
  flushSignalRight: THREE.Mesh | null
  headlightLeft: THREE.SpotLight
  headlightRight: THREE.SpotLight
}

interface PedInstance {
  root: THREE.Group
  mixer: THREE.AnimationMixer | null
}

/** Soft radial AO contact shadow decal placed beneath every vehicle so cars look grounded to asphalt */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.46)')
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.24)')
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Normalize any loaded GLB so tires rest cleanly at y=0, centered on XZ, facing -Z (Three.js forward!) */
function normalizeVehicleGLB(
  raw: THREE.Group,
  targetLengthM: number,
  extraYawRad = 0,
): THREE.Group {
  const wrapper = new THREE.Group()
  const model = raw.clone(true)
  model.rotation.y += extraYawRad

  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })

  wrapper.add(model)
  wrapper.updateMatrixWorld(true)

  const box = new THREE.Box3().setFromObject(wrapper)
  const size = new THREE.Vector3()
  box.getSize(size)

  if (size.x > size.z * 1.15) {
    model.rotation.y += Math.PI / 2
    wrapper.updateMatrixWorld(true)
    box.setFromObject(wrapper)
    box.getSize(size)
  }

  const scale = targetLengthM / Math.max(size.z, size.x, 0.001)
  model.scale.multiplyScalar(scale)
  wrapper.updateMatrixWorld(true)

  const scaledBox = new THREE.Box3().setFromObject(wrapper)
  const scaledCenter = new THREE.Vector3()
  scaledBox.getCenter(scaledCenter)

  model.position.x -= scaledCenter.x
  model.position.z -= scaledCenter.z
  model.position.y -= scaledBox.min.y
  return wrapper
}

/** Sleek Tesla FSD-style Toronto TTC 86 Transit Bus (frosted ceramic body + crisp TTC red stripe + glowing 86 LEDs) */
function buildTeslaFsdTTCBus(
  bodyMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  shadowMat: THREE.MeshBasicMaterial,
): THREE.Group {
  const g = new THREE.Group()
  const redStripeMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.32,
    metalness: 0.08,
  })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 })
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.65,
    roughness: 0.3,
  })

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 13.4), shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.03
  g.add(shadow)

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.75, 12.0), bodyMat)
  body.position.y = 1.72
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // Signature TTC red transit stripe wrapping lower hull
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.59, 0.42, 12.04), redStripeMat)
  stripe.position.y = 0.98
  g.add(stripe)

  const windows = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.06, 11.4), glassMat)
  windows.position.y = 2.18
  g.add(windows)

  // Glowing Amber LED TTC Headsign ("86 SCARBOROUGH") & Rear "86"
  const signCanvas = document.createElement('canvas')
  signCanvas.width = 256
  signCanvas.height = 48
  const ctx = signCanvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, 0, 256, 48)
    ctx.fillStyle = '#fbbf24'
    ctx.font = '900 24px JetBrains Mono, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('86 SCARBOROUGH', 128, 25)
  }
  const signTex = new THREE.CanvasTexture(signCanvas)
  signTex.colorSpace = THREE.SRGBColorSpace
  const frontSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.34),
    new THREE.MeshBasicMaterial({ map: signTex }),
  )
  frontSign.position.set(0, 2.86, -6.02)
  frontSign.rotation.y = Math.PI
  g.add(frontSign)

  const rearSignCanvas = document.createElement('canvas')
  rearSignCanvas.width = 128
  rearSignCanvas.height = 48
  const rctx = rearSignCanvas.getContext('2d')
  if (rctx) {
    rctx.fillStyle = '#0f172a'
    rctx.fillRect(0, 0, 128, 48)
    rctx.fillStyle = '#fbbf24'
    rctx.font = '900 32px JetBrains Mono, monospace'
    rctx.textAlign = 'center'
    rctx.textBaseline = 'middle'
    rctx.fillText('86', 64, 25)
  }
  const rearSignTex = new THREE.CanvasTexture(rearSignCanvas)
  rearSignTex.colorSpace = THREE.SRGBColorSpace
  const rearRouteSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.26),
    new THREE.MeshBasicMaterial({ map: rearSignTex }),
  )
  rearRouteSign.position.set(0, 2.86, 6.02)
  g.add(rearRouteSign)

  const roofHvac = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.24, 3.6), bodyMat)
  roofHvac.position.set(0, 3.2, -0.5)
  g.add(roofHvac)

  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 })
  for (const sx of [-0.94, 0.94]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), hlMat)
    hl.position.set(sx, 0.78, -6.02)
    g.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.06), tlMat)
    tl.position.set(sx, 1.05, 6.03)
    g.add(tl)
  }
  g.userData.brakeMat = tlMat

  // Subtle Tesla FSD yield alert ring underneath bus when stopped
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  })
  const yieldRing = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.5, 32), ringMat)
  yieldRing.rotation.x = -Math.PI / 2
  yieldRing.position.set(0, 0.05, 4.2)
  g.add(yieldRing)
  g.userData.yieldRingMat = ringMat

  const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.32, 16)
  tireGeo.rotateZ(Math.PI / 2)
  const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.34, 12)
  hubGeo.rotateZ(Math.PI / 2)
  for (const [wx, wz] of [
    [-1.18, -3.8],
    [1.18, -3.8],
    [-1.18, 3.6],
    [1.18, 3.6],
  ]) {
    const tire = new THREE.Mesh(tireGeo, darkMat)
    tire.position.set(wx, 0.52, wz)
    g.add(tire)
    const hub = new THREE.Mesh(hubGeo, rimMat)
    hub.position.set(wx, 0.52, wz)
    g.add(hub)
  }

  return g
}

/** Minimalist Tesla FSD Road Cyclist (clean ceramic-slate silhouette + bright safety light) */
function buildTeslaFsdCyclist(pedMat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group()
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 })

  const wheelGeo = new THREE.TorusGeometry(0.35, 0.035, 8, 18)
  wheelGeo.rotateY(Math.PI / 2)
  const frontW = new THREE.Mesh(wheelGeo, tireMat)
  frontW.position.set(0, 0.36, -0.58)
  g.add(frontW)
  const rearW = new THREE.Mesh(wheelGeo, tireMat)
  rearW.position.set(0, 0.36, 0.56)
  g.add(rearW)

  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 1.05), accentMat)
  tube.position.set(0, 0.64, 0)
  g.add(tube)

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.54, 0.24), pedMat)
  torso.position.set(0, 1.24, 0.06)
  torso.rotation.x = 0.48
  g.add(torso)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), accentMat)
  head.position.set(0, 1.56, -0.14)
  g.add(head)

  const rearLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  )
  rearLight.position.set(0, 0.82, 0.56)
  g.add(rearLight)

  return g
}

export interface WorldEngineHandle {
  readonly update: (
    frame: SimFrame,
    world: WorldSnapshot,
    cameraStyle: DriveCameraStyle,
    theme: MapTheme,
    deltaSec: number,
  ) => void
  readonly setRoute: (route: G2Route, rightLanePoints: readonly CoordTuple[]) => void
  readonly setPlayerVehicle: (vehicleId: PlayerVehicleId) => void
  readonly resize: (width: number, height: number) => void
  readonly dispose: () => void
}

export function createPortUnionWorldEngine(
  canvas: HTMLCanvasElement,
  initialRoute: G2Route,
  initialRightLanePoints: readonly CoordTuple[],
  onAssetsLoaded?: () => void,
): WorldEngineHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })

  const gl = renderer.getContext()
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info')
  const gpuRenderer = debugExt
    ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) ?? '')
    : ''
  const isSoftwareWebGL =
    !debugExt ||
    /swiftshader|llvmpipe|softpipe|mesa offscreen|software/i.test(gpuRenderer) ||
    navigator.webdriver === true

  renderer.setPixelRatio(isSoftwareWebGL ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.setSize(
    canvas.clientWidth || window.innerWidth,
    canvas.clientHeight || window.innerHeight,
    false,
  )
  renderer.shadowMap.enabled = !isSoftwareWebGL
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const initPalette = getFsdPalette(false)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(initPalette.skyHex)
  scene.fog = new THREE.FogExp2(initPalette.fogHex, initPalette.fogDensity)

  const camera = new THREE.PerspectiveCamera(
    44,
    (canvas.clientWidth || 640) / Math.max(1, canvas.clientHeight || 720),
    0.15,
    420,
  )

  // Procedural Apple/Tesla Studio RoomEnvironment (0ms, 0 network bytes, gorgeous car clearcoat!)
  const pmrem = new THREE.PMREMGenerator(renderer)
  let studioEnvTex: THREE.Texture | null = null
  if (!isSoftwareWebGL) {
    const roomEnv = new RoomEnvironment()
    studioEnvTex = pmrem.fromScene(roomEnv, 0.04).texture
    scene.environment = studioEnvTex
    roomEnv.dispose()
  }

  // Clean 3-Point Studio Lighting (Tesla FSD Soft Overcast Overhead Key + Hemisphere Fill)
  const hemiLight = new THREE.HemisphereLight(
    initPalette.hemiSkyHex,
    initPalette.hemiGroundHex,
    initPalette.hemiIntensity,
  )
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xffffff, initPalette.sunIntensity)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(1024, 1024)
  sunLight.shadow.camera.near = 5
  sunLight.shadow.camera.far = 140
  sunLight.shadow.camera.left = -40
  sunLight.shadow.camera.right = 40
  sunLight.shadow.camera.top = 40
  sunLight.shadow.camera.bottom = -40
  sunLight.shadow.bias = -0.0004
  scene.add(sunLight)
  scene.add(sunLight.target)

  const worldHandles: BuiltWorldHandles = buildPortUnion3DWorld(scene)
  worldHandles.setRoutePolyline(initialRoute, initialRightLanePoints)

  // Shared Tesla FSD Frosted Ceramic Materials (updated dynamically in <1ms on Day <-> Dark!)
  const fsdTrafficBodyMat = new THREE.MeshPhysicalMaterial({
    color: initPalette.trafficBodyHex,
    metalness: 0.14,
    roughness: 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  })
  const fsdTrafficGlassMat = new THREE.MeshPhysicalMaterial({
    color: initPalette.trafficGlassHex,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 0.85,
  })
  const fsdBusBodyMat = new THREE.MeshPhysicalMaterial({
    color: initPalette.busBodyHex,
    metalness: 0.1,
    roughness: 0.32,
    clearcoat: 0.4,
  })
  const fsdPedMat = new THREE.MeshStandardMaterial({
    color: initPalette.pedestrianHex,
    roughness: 0.65,
    metalness: 0.08,
  })
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.82,
  })

  // Asset Loading (Player Studio GLB + Optional Tesla Model S + Delivery Truck + Rigged Pedestrian)
  const assets: LoadedAssets = {}
  const dracoLoader = new DRACOLoader()
  dracoLoader.setDecoderPath('/draco/')
  const gltfLoader = new GLTFLoader()
  gltfLoader.setDRACOLoader(dracoLoader)

  let activeIsDark = false
  let activeVehicleId: PlayerVehicleId = 'coupe'
  let playerRig: PlayerCarRig | null = null
  const trafficPool = new Map<string, THREE.Group>()
  const pedPool = new Map<string, PedInstance>()
  let teslaLoading = false

  function ensureTeslaLoaded() {
    if (assets.tesla || teslaLoading) return
    teslaLoading = true
    gltfLoader.load('/assets/models/car_tesla.glb', (gltf) => {
      assets.tesla = normalizeVehicleGLB(gltf.scene, 4.5, 0)
      if (activeVehicleId === 'tesla') {
        playerRig = buildPlayerRig('tesla')
      }
    })
  }

  function applyThemeLighting(theme: MapTheme) {
    const isDark = theme === 'night'
    activeIsDark = isDark
    const p = getFsdPalette(isDark)

    scene.background = new THREE.Color(p.skyHex)
    scene.fog = new THREE.FogExp2(p.fogHex, p.fogDensity)
    sunLight.intensity = p.sunIntensity
    hemiLight.color.setHex(p.hemiSkyHex)
    hemiLight.groundColor.setHex(p.hemiGroundHex)
    hemiLight.intensity = p.hemiIntensity
    renderer.toneMappingExposure = p.exposure

    worldHandles.applyFsdTheme(isDark)

    // Sync frosted Tesla FSD ceramic vehicle & pedestrian materials cleanly
    fsdTrafficBodyMat.color.setHex(p.trafficBodyHex)
    fsdTrafficGlassMat.color.setHex(p.trafficGlassHex)
    fsdBusBodyMat.color.setHex(p.busBodyHex)
    fsdPedMat.color.setHex(p.pedestrianHex)
    contactShadowMat.opacity = isDark ? 0.55 : 0.82
  }

  function buildPlayerRig(vehicleId: PlayerVehicleId): PlayerCarRig {
    if (playerRig) {
      scene.remove(playerRig.root)
    }

    const root = new THREE.Group()
    root.rotation.order = 'YXZ'
    const wheelNodes: THREE.Object3D[] = []
    const frontWheelPivots: THREE.Group[] = []
    const taillightMats: THREE.MeshStandardMaterial[] = []
    const signalMats: THREE.MeshStandardMaterial[] = []

    // Ground contact shadow beneath hero car (anchors car crisply on both Day & Dark studio floor!)
    const heroShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 5.45), contactShadowMat)
    heroShadow.rotation.x = -Math.PI / 2
    heroShadow.position.y = 0.035
    root.add(heroShadow)

    const isMidnightSedan = vehicleId === 'hatchback'
    const sourceModel = vehicleId === 'tesla' ? assets.tesla : assets.coupe

    if (sourceModel) {
      const carClone = sourceModel.clone(true)
      if (isMidnightSedan) {
        carClone.scale.set(1.0, 1.08, 0.97)
      }
      const frontRawNodes: THREE.Object3D[] = []
      carClone.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true
          child.receiveShadow = true
          const mat = child.material as THREE.MeshStandardMaterial
          if (mat && mat.name === 'Body_Color') {
            // Iconic Tesla Studio Pearl White (or Midnight Silver Metallic for Sedan option)
            child.material = new THREE.MeshPhysicalMaterial({
              color: isMidnightSedan ? 0x334155 : 0xffffff,
              metalness: isMidnightSedan ? 0.5 : 0.18,
              roughness: 0.12,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
            })
          } else if (mat && mat.name === 'Glass_Gray') {
            child.material = new THREE.MeshPhysicalMaterial({
              color: 0x0f172a,
              metalness: 0.15,
              roughness: 0.04,
              transparent: true,
              opacity: 0.86,
              clearcoat: 1.0,
            })
          } else if (mat && mat.name === 'Taillight_Glass') {
            const cloned = mat.clone()
            cloned.emissive = new THREE.Color(0xdc2626)
            cloned.emissiveIntensity = 0.65
            child.material = cloned
            taillightMats.push(cloned)
          } else if (mat && mat.name === 'Turn_Signal_LED') {
            const cloned = mat.clone()
            cloned.emissive = new THREE.Color(0xf59e0b)
            cloned.emissiveIntensity = 0
            child.material = cloned
            signalMats.push(cloned)
          }
        }
        const lname = child.name.toLowerCase()
        if (lname === 'wheel_fl' || lname === 'wheel_fr') {
          frontRawNodes.push(child)
          wheelNodes.push(child)
        } else if (lname === 'wheel_rl' || lname === 'wheel_rr') {
          wheelNodes.push(child)
        }
      })

      for (const fw of frontRawNodes) {
        const parent = fw.parent
        if (!parent) continue
        const pivot = new THREE.Group()
        pivot.position.copy(fw.position)
        fw.position.set(0, 0, 0)
        parent.add(pivot)
        pivot.add(fw)
        frontWheelPivots.push(pivot)
      }

      root.add(carClone)
    } else {
      const ph = new THREE.Mesh(
        new THREE.BoxGeometry(1.88, 1.32, 4.55),
        new THREE.MeshPhysicalMaterial({ color: 0xffffff, clearcoat: 1, roughness: 0.16 }),
      )
      ph.position.y = 0.7
      ph.castShadow = true
      root.add(ph)
    }

    const brakeLightPointL = new THREE.PointLight(0xff2222, 0, 4.5)
    brakeLightPointL.position.set(-0.72, 0.78, 2.42)
    root.add(brakeLightPointL)

    const brakeLightPointR = new THREE.PointLight(0xff2222, 0, 4.5)
    brakeLightPointR.position.set(0.72, 0.78, 2.42)
    root.add(brakeLightPointR)

    let flushSignalLeft: THREE.Mesh | null = null
    let flushSignalRight: THREE.Mesh | null = null
    if (vehicleId === 'tesla') {
      const barGeo = new THREE.BoxGeometry(0.24, 0.045, 0.025)
      const barMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      flushSignalLeft = new THREE.Mesh(barGeo, barMat)
      flushSignalLeft.position.set(-0.68, 0.82, 2.18)
      flushSignalLeft.visible = false
      root.add(flushSignalLeft)

      flushSignalRight = new THREE.Mesh(barGeo, barMat)
      flushSignalRight.position.set(0.68, 0.82, 2.18)
      flushSignalRight.visible = false
      root.add(flushSignalRight)
    }

    const headlightLeft = new THREE.SpotLight(0xfffbeb, 0, 44, Math.PI / 5, 0.55, 1.4)
    headlightLeft.position.set(-0.72, 0.75, -2.1)
    headlightLeft.target.position.set(-0.6, 0, -18)
    root.add(headlightLeft)
    root.add(headlightLeft.target)

    const headlightRight = new THREE.SpotLight(0xfffbeb, 0, 44, Math.PI / 5, 0.55, 1.4)
    headlightRight.position.set(0.72, 0.75, -2.1)
    headlightRight.target.position.set(0.6, 0, -18)
    root.add(headlightRight)
    root.add(headlightRight.target)

    scene.add(root)
    return {
      root,
      wheelNodes,
      frontWheelPivots,
      taillightMats,
      signalMats,
      brakeLightPointL,
      brakeLightPointR,
      flushSignalLeft,
      flushSignalRight,
      headlightLeft,
      headlightRight,
    }
  }

  playerRig = buildPlayerRig(activeVehicleId)

  gltfLoader.load('/assets/models/car_sports.glb', (gltf) => {
    assets.coupe = normalizeVehicleGLB(gltf.scene, 4.6, 0)
    if (activeVehicleId === 'coupe' || activeVehicleId === 'hatchback') {
      playerRig = buildPlayerRig(activeVehicleId)
    }
    onAssetsLoaded?.()
  })

  gltfLoader.load('/assets/models/truck_delivery.glb', (gltf) => {
    const normalized = normalizeVehicleGLB(gltf.scene, 6.0, -Math.PI / 2)
    // Apply uniform Tesla FSD frosted ceramic shading to delivery truck
    normalized.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = fsdTrafficBodyMat
      }
    })
    assets.truck = normalized
  })

  gltfLoader.load('/assets/models/pedestrian_walk.glb', (gltf) => {
    const walkClip =
      gltf.animations.find((a) => a.name.toLowerCase().includes('walk')) ??
      gltf.animations[0] ??
      null
    assets.pedestrian = { scene: gltf.scene, walkClip }
  })

  /**
   * Sculpted Tesla FSD Frosted Ceramic Traffic Silhouette (Sedan / SUV / Hatchback).
   * Shared dynamic ceramic-gray body & smoked glass materials + crisp red LED lightbars + contact shadow!
   */
  function buildTeslaFsdTrafficCar(kind: TrafficActor['kind']): THREE.Group {
    const isSuv = kind === 'suv'
    const isHatch = kind === 'hatchback'
    const g = new THREE.Group()

    const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 })
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.88 })
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ec,
      metalness: 0.55,
      roughness: 0.3,
    })

    const bodyLen = isSuv ? 4.65 : isHatch ? 4.25 : 4.6
    const halfL = bodyLen / 2

    // Soft ground contact shadow
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.45, bodyLen + 0.7), contactShadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.03
    g.add(shadow)

    // Sculpted side profile
    const profile = new THREE.Shape()
    if (isSuv) {
      profile.moveTo(-halfL, 0.36)
      profile.lineTo(-halfL + 0.14, 0.94)
      profile.lineTo(-halfL + 1.18, 1.04)
      profile.lineTo(-halfL + 1.82, 1.66)
      profile.lineTo(halfL - 0.52, 1.66)
      profile.lineTo(halfL - 0.08, 1.08)
      profile.lineTo(halfL, 0.42)
      profile.lineTo(-halfL, 0.36)
    } else if (isHatch) {
      profile.moveTo(-halfL, 0.3)
      profile.lineTo(-halfL + 0.14, 0.8)
      profile.lineTo(-halfL + 1.12, 0.9)
      profile.lineTo(-halfL + 1.78, 1.44)
      profile.lineTo(halfL - 0.68, 1.42)
      profile.lineTo(halfL - 0.08, 0.92)
      profile.lineTo(halfL, 0.36)
      profile.lineTo(-halfL, 0.3)
    } else {
      profile.moveTo(-halfL, 0.28)
      profile.lineTo(-halfL + 0.14, 0.78)
      profile.lineTo(-halfL + 1.24, 0.9)
      profile.lineTo(-halfL + 1.9, 1.42)
      profile.lineTo(halfL - 1.28, 1.42)
      profile.lineTo(halfL - 0.56, 0.96)
      profile.lineTo(halfL - 0.06, 0.88)
      profile.lineTo(halfL, 0.34)
      profile.lineTo(-halfL, 0.28)
    }
    profile.closePath()

    const bodyW = isSuv ? 1.72 : 1.66
    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: bodyW,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.08,
      bevelSegments: 2,
    })
    bodyGeo.translate(0, 0, -bodyW / 2)
    bodyGeo.rotateY(-Math.PI / 2)
    const bodyMesh = new THREE.Mesh(bodyGeo, fsdTrafficBodyMat)
    bodyMesh.castShadow = true
    bodyMesh.receiveShadow = true
    g.add(bodyMesh)

    // Recessed dark greenhouse glazing
    const cabinShape = new THREE.Shape()
    if (isSuv) {
      cabinShape.moveTo(-halfL + 1.26, 1.06)
      cabinShape.lineTo(-halfL + 1.84, 1.58)
      cabinShape.lineTo(halfL - 0.56, 1.58)
      cabinShape.lineTo(halfL - 0.16, 1.08)
    } else if (isHatch) {
      cabinShape.moveTo(-halfL + 1.18, 0.92)
      cabinShape.lineTo(-halfL + 1.8, 1.36)
      cabinShape.lineTo(halfL - 0.7, 1.35)
      cabinShape.lineTo(halfL - 0.18, 0.94)
    } else {
      cabinShape.moveTo(-halfL + 1.3, 0.92)
      cabinShape.lineTo(-halfL + 1.92, 1.36)
      cabinShape.lineTo(halfL - 1.3, 1.36)
      cabinShape.lineTo(halfL - 0.62, 0.98)
    }
    cabinShape.closePath()
    const glassW = bodyW + 0.04
    const glassGeo = new THREE.ExtrudeGeometry(cabinShape, { depth: glassW, bevelEnabled: false })
    glassGeo.translate(0, 0, -glassW / 2)
    glassGeo.rotateY(-Math.PI / 2)
    g.add(new THREE.Mesh(glassGeo, fsdTrafficGlassMat))

    for (const sx of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.13), fsdTrafficBodyMat)
      mirror.position.set(sx * (bodyW / 2 + 0.12), isSuv ? 1.1 : 0.96, -0.5)
      g.add(mirror)
    }

    // Crisp LED headlights & glowing red taillights (brighten on braking!)
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 })
    const lightY = isSuv ? 0.84 : 0.72
    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.07), hlMat)
      hl.position.set(sx, lightY, -halfL - 0.03)
      g.add(hl)
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.07), tlMat)
      tl.position.set(sx, lightY + 0.06, halfL + 0.04)
      g.add(tl)
    }
    const rearStrip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.04, 0.05), tlMat)
    rearStrip.position.set(0, lightY + 0.06, halfL + 0.05)
    g.add(rearStrip)
    g.userData.brakeMat = tlMat

    const wheelR = isSuv ? 0.38 : 0.34
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 14)
    tireGeo.rotateZ(Math.PI / 2)
    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, 0.255, 10)
    rimGeo.rotateZ(Math.PI / 2)
    const axleZ = isSuv ? 1.44 : isHatch ? 1.32 : 1.42
    const trackX = bodyW / 2 + 0.04
    for (const [wx, wz] of [
      [-trackX, -axleZ],
      [trackX, -axleZ],
      [-trackX, axleZ],
      [trackX, axleZ],
    ]) {
      const tire = new THREE.Mesh(tireGeo, tireMat)
      tire.position.set(wx, wheelR, wz)
      g.add(tire)
      const rim = new THREE.Mesh(rimGeo, rimMat)
      rim.position.set(wx, wheelR, wz)
      g.add(rim)
    }

    // Subtle dark front grille strip
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 0.07), trimMat)
    grille.position.set(0, isSuv ? 0.62 : 0.52, -halfL - 0.04)
    g.add(grille)

    return g
  }

  function spawnTrafficMesh(actor: TrafficActor): THREE.Group {
    if (actor.kind === 'ttc-bus') {
      return buildTeslaFsdTTCBus(fsdBusBodyMat, fsdTrafficGlassMat, contactShadowMat)
    }
    if (actor.kind === 'cyclist') {
      return buildTeslaFsdCyclist(fsdPedMat)
    }
    if (actor.id.includes('oncoming-2') && assets.truck) {
      const g = new THREE.Group()
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 6.6), contactShadowMat)
      shadow.rotation.x = -Math.PI / 2
      shadow.position.y = 0.03
      g.add(shadow)
      g.add(assets.truck.clone(true))
      return g
    }
    return buildTeslaFsdTrafficCar(actor.kind)
  }

  let smoothedBearing = 0
  const cameraPos = new THREE.Vector3(0, 4.5, 9)
  const cameraLook = new THREE.Vector3(0, 0.4, -14)
  let cameraInitialized = false
  let lastFrameDistM = -1
  let wheelSpinRad = 0
  let lastTrafficAssetKey = ''
  let lastFov = 44
  let nextAllowedRenderMs = 0
  let lastRenderedCamStyle: DriveCameraStyle = 'chase'
  let lastRenderedVehicle: PlayerVehicleId = activeVehicleId
  let dwellAnimSec = 0
  let smoothedPitchRad = 0

  function update(
    frame: SimFrame,
    world: WorldSnapshot,
    cameraStyle: DriveCameraStyle,
    theme: MapTheme,
    deltaSec: number,
  ) {
    const isDark = theme === 'night'
    const nowMs = performance.now()
    const jumpedDistance = lastFrameDistM >= 0 && Math.abs(frame.distanceM - lastFrameDistM) > 25
    const forceRender =
      !cameraInitialized ||
      jumpedDistance ||
      cameraStyle !== lastRenderedCamStyle ||
      activeVehicleId !== lastRenderedVehicle ||
      isDark !== activeIsDark
    if (!forceRender && nowMs < nextAllowedRenderMs) {
      return
    }
    const renderStartMs = performance.now()
    lastRenderedCamStyle = cameraStyle
    lastRenderedVehicle = activeVehicleId

    if (isDark !== activeIsDark) applyThemeLighting(theme)

    worldHandles.updateAheadGuidance(frame.distanceM)

    // 1. Update Hero Vehicle Position, Elevation, Heading, Slope Pitch, Front Wheels & Lights
    const [px, pz] = lngLatToWorldXZ(frame.position)
    const py = getElevationAtXZ(px, pz)
    if (!cameraInitialized || jumpedDistance) {
      smoothedBearing = frame.bearing
      cameraInitialized = false
    } else {
      smoothedBearing = lerpAngle(smoothedBearing, frame.bearing, 0.22)
    }
    lastFrameDistM = frame.distanceM
    const yawRad = -(smoothedBearing * Math.PI) / 180
    const targetPitch = computeRoadSlopePitchRad(px, pz, smoothedBearing)
    smoothedPitchRad =
      !cameraInitialized || jumpedDistance
        ? targetPitch
        : smoothedPitchRad + (targetPitch - smoothedPitchRad) * 0.2

    if (frame.isDwelling) {
      dwellAnimSec += deltaSec
    } else {
      dwellAnimSec = 0
    }
    let maneuverYawOffset = 0
    if (frame.isDwelling && frame.activeCheckpoint.kind === 'three-point-turn') {
      maneuverYawOffset = Math.sin(Math.min(1, dwellAnimSec / 4.2) * Math.PI) * 0.88
    } else if (frame.isDwelling && frame.activeCheckpoint.kind === 'parallel-park') {
      maneuverYawOffset = Math.sin(Math.min(1, dwellAnimSec / 2.6) * Math.PI) * -0.24
    }

    if (playerRig) {
      playerRig.root.position.set(px, py, pz)
      playerRig.root.rotation.y = yawRad + maneuverYawOffset
      playerRig.root.rotation.x = smoothedPitchRad

      const steerRad = -(frame.wheelSteerDeg * Math.PI) / 180
      for (const pivot of playerRig.frontWheelPivots) {
        pivot.rotation.y = steerRad
      }

      if (frame.speedKmh > 0.5) {
        wheelSpinRad -= (frame.speedKmh / 3.6) * deltaSec * 2.8
        for (const w of playerRig.wheelNodes) {
          w.rotation.x = wheelSpinRad
        }
      }

      const braking = frame.isBraking || frame.gear === 'P'
      for (const m of playerRig.taillightMats) {
        m.emissiveIntensity = braking ? 4.2 : isDark ? 1.4 : 0.6
      }
      playerRig.brakeLightPointL.intensity = braking ? 2.8 : 0
      playerRig.brakeLightPointR.intensity = braking ? 2.8 : 0

      const blinkOn = Math.floor(performance.now() / 340) % 2 === 0
      const leftSig = blinkOn && (frame.signal === 'left' || frame.signal === 'hazard')
      const rightSig = blinkOn && (frame.signal === 'right' || frame.signal === 'hazard')
      if (playerRig.flushSignalLeft) playerRig.flushSignalLeft.visible = leftSig
      if (playerRig.flushSignalRight) playerRig.flushSignalRight.visible = rightSig
      for (const sm of playerRig.signalMats) {
        sm.emissiveIntensity = leftSig || rightSig ? 5.0 : 0
      }

      const hlIntensity = isDark ? 16 : 0
      playerRig.headlightLeft.intensity = hlIntensity
      playerRig.headlightRight.intensity = hlIntensity
    }

    // Focused Soft Studio Key Light tracking Hero Car
    sunLight.position.set(px + 28, py + 62, pz + 24)
    sunLight.target.position.set(px, py, pz)
    sunLight.target.updateMatrixWorld()

    // 2. Sync Surrounding Tesla FSD Ceramic Traffic Fleet
    const assetKey = `${Boolean(assets.truck)}`
    if (assetKey !== lastTrafficAssetKey) {
      for (const m of trafficPool.values()) scene.remove(m)
      trafficPool.clear()
      lastTrafficAssetKey = assetKey
    }

    const activeTrafficIds = new Set<string>()
    for (const actor of world.traffic) {
      activeTrafficIds.add(actor.id)
      let mesh = trafficPool.get(actor.id)
      if (!mesh) {
        mesh = spawnTrafficMesh(actor)
        mesh.rotation.order = 'YXZ'
        trafficPool.set(actor.id, mesh)
        scene.add(mesh)
      }
      const [tx, tz] = lngLatToWorldXZ(actor.position)
      const ty = getElevationAtXZ(tx, tz)
      mesh.position.set(tx, ty, tz)
      mesh.rotation.y = -(actor.bearing * Math.PI) / 180
      mesh.rotation.x = computeRoadSlopePitchRad(tx, tz, actor.bearing)
      if (mesh.userData.brakeMat instanceof THREE.MeshBasicMaterial) {
        mesh.userData.brakeMat.color.setHex(actor.isBraking ? 0xff2b2b : 0xb91c1c)
      }
      if (mesh.userData.yieldRingMat instanceof THREE.MeshBasicMaterial) {
        mesh.userData.yieldRingMat.opacity = actor.isBraking ? 0.52 : 0
      }
    }
    for (const [id, mesh] of trafficPool) {
      if (!activeTrafficIds.has(id)) {
        scene.remove(mesh)
        trafficPool.delete(id)
      }
    }

    // 3. Sync Minimalist Tesla FSD Pedestrians on Crosswalks
    for (const ped of world.pedestrians as readonly PedestrianActor[]) {
      let inst = pedPool.get(ped.id)
      if (!inst && assets.pedestrian) {
        const group = new THREE.Group()
        const clone = SkeletonUtils.clone(assets.pedestrian.scene) as THREE.Group
        clone.scale.setScalar(ped.heightScale)
        clone.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true
            o.material = fsdPedMat
          }
        })
        group.add(clone)

        // Subtle Tesla ground ring beneath pedestrian for high-contrast crosswalk detection
        const pedRing = new THREE.Mesh(
          new THREE.RingGeometry(0.28, 0.36, 16),
          new THREE.MeshBasicMaterial({
            color: 0x3b82f6,
            transparent: true,
            opacity: 0.4,
            side: THREE.DoubleSide,
          }),
        )
        pedRing.rotation.x = -Math.PI / 2
        pedRing.position.y = 0.06
        group.add(pedRing)

        const mixer = new THREE.AnimationMixer(clone)
        if (assets.pedestrian.walkClip) {
          const action = mixer.clipAction(assets.pedestrian.walkClip)
          action.play()
        }
        scene.add(group)
        inst = { root: group, mixer }
        pedPool.set(ped.id, inst)
      }
      if (inst) {
        const [gx, gz] = lngLatToWorldXZ(ped.position)
        const gy = getElevationAtXZ(gx, gz)
        const distToPlayer = Math.hypot(gx - px, gz - pz)
        inst.root.visible = distToPlayer < 170
        inst.root.position.set(gx, gy, gz)
        inst.root.rotation.y = -(ped.bearing * Math.PI) / 180 + Math.PI
        if (inst.mixer && distToPlayer < 130) {
          inst.mixer.update(ped.isCrossing ? deltaSec * 1.1 : 0)
        }
      }
    }

    // 4. Sync Working Overhead Traffic Lights
    const firstLight = world.props.find((p) => p.kind === 'traffic-light')
    for (const tl of worldHandles.trafficLights) {
      tl.redMat.color.setHex(firstLight?.lightState === 'red' ? 0xff2b2b : 0x3b0a0a)
      tl.amberMat.color.setHex(firstLight?.lightState === 'amber' ? 0xfbbf24 : 0x3b1a03)
      tl.greenMat.color.setHex(firstLight?.lightState === 'green' ? 0x22c55e : 0x052e16)
    }

    // 5. Authentic Tesla FSD Elevated Vantage Camera (Frames hero car in lower third + surrounding lanes!)
    const fwdX = -Math.sin(yawRad)
    const fwdZ = -Math.cos(yawRad)
    const rightX = Math.cos(yawRad)
    const rightZ = -Math.sin(yawRad)

    const isNarrow = camera.aspect < 0.85
    const desiredPos = new THREE.Vector3()
    const desiredLook = new THREE.Vector3()
    let targetFov = 44

    if (cameraStyle === 'driver') {
      desiredPos.set(px - rightX * 0.34 + fwdX * 0.45, py + 1.44, pz - rightZ * 0.34 + fwdZ * 0.45)
      desiredLook.set(px + fwdX * 36, py + 1.05, pz + fwdZ * 36)
      targetFov = isNarrow ? 62 : 54
    } else {
      // Signature elevated Tesla FSD camera showing car + adjacent lanes + traffic ahead cleanly!
      const dist = isNarrow ? 9.8 : 9.0
      const height = isNarrow ? 4.65 : 4.25
      desiredPos.set(px - fwdX * dist, py + height, pz - fwdZ * dist)
      desiredLook.set(px + fwdX * 14.5, py + 0.15, pz + fwdZ * 14.5)
      targetFov = isNarrow ? 48 : 44
    }

    if (Math.abs(targetFov - lastFov) > 0.1) {
      camera.fov = targetFov
      camera.updateProjectionMatrix()
      lastFov = targetFov
    }

    if (!cameraInitialized || cameraPos.distanceTo(desiredPos) > 35) {
      cameraPos.copy(desiredPos)
      cameraLook.copy(desiredLook)
      cameraInitialized = true
    } else {
      const smooth = cameraStyle === 'driver' ? 0.36 : 0.16
      cameraPos.lerp(desiredPos, smooth)
      cameraLook.lerp(desiredLook, smooth)
    }

    camera.position.copy(cameraPos)
    camera.lookAt(cameraLook)
    renderer.render(scene, camera)

    const elapsedRenderMs = performance.now() - renderStartMs
    if (isSoftwareWebGL) {
      nextAllowedRenderMs = performance.now() + 180
    } else if (elapsedRenderMs > 28) {
      nextAllowedRenderMs = performance.now() + Math.min(200, elapsedRenderMs * 2.2)
    } else {
      nextAllowedRenderMs = 0
    }
  }

  function setRoute(route: G2Route, rightLanePoints: readonly CoordTuple[]) {
    worldHandles.setRoutePolyline(route, rightLanePoints)
    cameraInitialized = false
  }

  function setPlayerVehicle(vehicleId: PlayerVehicleId) {
    if (vehicleId === activeVehicleId) return
    activeVehicleId = vehicleId
    if (vehicleId === 'tesla') ensureTeslaLoaded()
    playerRig = buildPlayerRig(vehicleId)
  }

  function resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
  }

  function dispose() {
    dracoLoader.dispose()
    pmrem.dispose()
    studioEnvTex?.dispose()
    renderer.dispose()
  }

  return { update, setRoute, setPlayerVehicle, resize, dispose }
}
