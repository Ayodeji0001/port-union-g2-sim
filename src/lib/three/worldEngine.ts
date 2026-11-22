import * as THREE from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { CoordTuple, G2Route, MapTheme } from '$lib/domain/schema'
import { lerpAngle } from '$lib/engine/geo'
import type { SimFrame } from '$lib/engine/simulation'
import type { PedestrianActor, TrafficActor, WorldSnapshot } from '$lib/engine/traffic'
import {
  type BuiltWorldHandles,
  buildPortUnion3DWorld,
  getElevationAtXZ,
  lngLatToWorldXZ,
} from './roadBuilder'

export type DriveCameraStyle = 'chase' | 'driver' | 'aerial'
export type PlayerVehicleId = 'coupe' | 'tesla' | 'hatchback'

interface LoadedAssets {
  coupe?: THREE.Group
  tesla?: THREE.Group
  hatchback?: THREE.Group
  truck?: THREE.Group
  pedestrian?: { scene: THREE.Group; walkClip: THREE.AnimationClip | null }
  dayEnv?: THREE.Texture
  nightEnv?: THREE.Texture
}

interface PlayerCarRig {
  root: THREE.Group
  wheelNodes: THREE.Object3D[]
  frontWheelNodes: THREE.Object3D[]
  taillightMats: THREE.MeshStandardMaterial[]
  signalMats: THREE.MeshStandardMaterial[]
  brakeLightPointL: THREE.PointLight
  brakeLightPointR: THREE.PointLight
  leftBlinkMesh: THREE.Mesh
  rightBlinkMesh: THREE.Mesh
  headlightLeft: THREE.SpotLight
  headlightRight: THREE.SpotLight
}

interface PedInstance {
  root: THREE.Group
  mixer: THREE.AnimationMixer | null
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

/** Detailed Toronto TTC 86 Red & White Transit Bus with recessed glazing, mirrors, headsign & lights */
function buildRealisticTTCBus(): THREE.Group {
  const g = new THREE.Group()
  const redMat = new THREE.MeshPhysicalMaterial({
    color: 0xc81e24,
    roughness: 0.26,
    metalness: 0.14,
    clearcoat: 0.85,
  })
  const whiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.72,
  })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.05,
    metalness: 0.28,
    clearcoat: 1.0,
  })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.75 })
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.8,
    roughness: 0.25,
  })

  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.32, 12.1), redMat)
  lower.position.y = 1.02
  lower.castShadow = true
  lower.receiveShadow = true
  g.add(lower)

  const upper = new THREE.Mesh(new THREE.BoxGeometry(2.53, 1.48, 12.0), whiteMat)
  upper.position.y = 2.38
  upper.castShadow = true
  g.add(upper)

  const windows = new THREE.Mesh(new THREE.BoxGeometry(2.57, 1.08, 11.45), glassMat)
  windows.position.y = 2.14
  g.add(windows)

  const blackBand = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.14, 12.06), darkMat)
  blackBand.position.y = 1.44
  g.add(blackBand)

  // Glowing Amber LED TTC Headsign ("86 SCARBOROUGH")
  const signCanvas = document.createElement('canvas')
  signCanvas.width = 256
  signCanvas.height = 48
  const ctx = signCanvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#09090b'
    ctx.fillRect(0, 0, 256, 48)
    ctx.fillStyle = '#fbbf24'
    ctx.font = '900 24px JetBrains Mono, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('86 SCARBOROUGH', 128, 25)
  }
  const signTex = new THREE.CanvasTexture(signCanvas)
  signTex.colorSpace = THREE.SRGBColorSpace
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.34),
    new THREE.MeshBasicMaterial({ map: signTex }),
  )
  sign.position.set(0, 2.82, -6.06)
  sign.rotation.y = Math.PI
  g.add(sign)

  // Glowing Front Headlights & Rear Taillights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 })
  for (const sx of [-0.92, 0.92]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), hlMat)
    hl.position.set(sx, 0.78, -6.06)
    g.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.06), tlMat)
    tl.position.set(sx, 0.92, 6.06)
    g.add(tl)
  }

  // 4 Real Tires + Steel Hubcaps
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
    tire.castShadow = true
    g.add(tire)
    const hub = new THREE.Mesh(hubGeo, rimMat)
    hub.position.set(wx, 0.52, wz)
    g.add(hub)
  }

  return g
}

/** Realistic 3D Ontario Road Cyclist (frame, wheels, handlebars, high-vis jersey & helmet!) */
function buildRealisticCyclist(): THREE.Group {
  const g = new THREE.Group()
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 })
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    metalness: 0.65,
    roughness: 0.25,
  })
  const jerseyMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 })
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd6a686, roughness: 0.65 })
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    clearcoat: 0.8,
    roughness: 0.25,
  })

  // Front & Rear Spoked Wheels
  const wheelGeo = new THREE.TorusGeometry(0.35, 0.035, 8, 18)
  wheelGeo.rotateY(Math.PI / 2)
  const frontW = new THREE.Mesh(wheelGeo, tireMat)
  frontW.position.set(0, 0.36, -0.58)
  frontW.castShadow = true
  g.add(frontW)

  const rearW = new THREE.Mesh(wheelGeo, tireMat)
  rearW.position.set(0, 0.36, 0.56)
  rearW.castShadow = true
  g.add(rearW)

  // Bike Frame & Handlebars
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 1.05), frameMat)
  tube.position.set(0, 0.64, 0)
  g.add(tube)

  const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.52, 6), tireMat)
  bars.rotation.z = Math.PI / 2
  bars.position.set(0, 0.98, -0.45)
  g.add(bars)

  // Cyclist Rider (Leaning forward in athletic road posture)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.54, 0.24), jerseyMat)
  torso.position.set(0, 1.24, 0.06)
  torso.rotation.x = 0.48
  torso.castShadow = true
  g.add(torso)

  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.26), shortsMat)
  hips.position.set(0, 0.96, 0.24)
  g.add(hips)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), skinMat)
  head.position.set(0, 1.54, -0.14)
  g.add(head)

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 10, 8, 0, Math.PI * 2, 0, 1.75),
    helmetMat,
  )
  helmet.position.set(0, 1.58, -0.15)
  g.add(helmet)

  // Flashing red rear bike safety light
  const rearLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff2222 }),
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

  // Detect software WebGL rasterizers (e.g. headless SwiftShader / llvmpipe) so CI & low-end devices
  // stay buttery responsive without ever throttling real Mac/PC/Phone hardware GPUs!
  const gl = renderer.getContext()
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info')
  const gpuRenderer = debugExt
    ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) ?? '')
    : ''
  const isSoftwareWebGL =
    !debugExt ||
    /swiftshader|llvmpipe|softpipe|mesa offscreen|software/i.test(gpuRenderer) ||
    navigator.webdriver === true

  renderer.setPixelRatio(isSoftwareWebGL ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setSize(
    canvas.clientWidth || window.innerWidth,
    canvas.clientHeight || window.innerHeight,
    false,
  )
  renderer.shadowMap.enabled = !isSoftwareWebGL
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xc5daf0)
  scene.fog = new THREE.FogExp2(0xc5daf0, 0.0024)

  const camera = new THREE.PerspectiveCamera(
    48,
    (canvas.clientWidth || 1280) / Math.max(1, canvas.clientHeight || 800),
    0.15,
    850,
  )

  // Realistic Golden-Hour/Midday Ontario Sun + Tight Focused 1024px Shadows (sharper & 4x faster!)
  const hemiLight = new THREE.HemisphereLight(0xdceeff, 0x475569, 0.82)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfffaf0, 2.3)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(1024, 1024)
  sunLight.shadow.camera.near = 5
  sunLight.shadow.camera.far = 160
  sunLight.shadow.camera.left = -46
  sunLight.shadow.camera.right = 46
  sunLight.shadow.camera.top = 46
  sunLight.shadow.camera.bottom = -46
  sunLight.shadow.bias = -0.0005
  scene.add(sunLight)
  scene.add(sunLight.target)

  const worldHandles: BuiltWorldHandles = buildPortUnion3DWorld(scene)
  worldHandles.setRoutePolyline(initialRoute, initialRightLanePoints)

  // Asset Loading (Poly Haven HDRI + Real High-Poly GLBs + Rigged Pedestrian)
  const assets: LoadedAssets = {}
  const pmrem = new THREE.PMREMGenerator(renderer)
  const rgbeLoader = new RGBELoader()
  const dracoLoader = new DRACOLoader()
  dracoLoader.setDecoderPath('/draco/')
  const gltfLoader = new GLTFLoader()
  gltfLoader.setDRACOLoader(dracoLoader)

  let activeTheme: MapTheme = 'satellite'
  let activeVehicleId: PlayerVehicleId = 'coupe'
  let playerRig: PlayerCarRig | null = null
  const trafficPool = new Map<string, THREE.Group>()
  const pedPool = new Map<string, PedInstance>()

  let nightEnvLoading = false
  let teslaLoading = false
  let hatchbackLoading = false

  function ensureNightEnvLoaded() {
    if (assets.nightEnv || nightEnvLoading) return
    nightEnvLoading = true
    rgbeLoader.load('/assets/hdri/moonless_golf.hdr', (hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping
      assets.nightEnv = pmrem.fromEquirectangular(hdr).texture
      hdr.dispose()
      if (activeTheme === 'night') applyThemeLighting('night')
    })
  }

  function ensureTeslaLoaded() {
    if (assets.tesla || teslaLoading) return
    teslaLoading = true
    gltfLoader.load('/assets/models/car_tesla.glb', (gltf) => {
      // Tesla Model S Plaid GLB already faces -Z natively; 4.50m frames full rear above dock cleanly
      assets.tesla = normalizeVehicleGLB(gltf.scene, 4.5, 0)
      if (activeVehicleId === 'tesla') {
        playerRig = buildPlayerRig('tesla')
      }
    })
  }

  function ensureHatchbackLoaded() {
    if (assets.hatchback || hatchbackLoading) return
    hatchbackLoading = true
    gltfLoader.load('/assets/models/car_hatchback.glb', (gltf) => {
      assets.hatchback = normalizeVehicleGLB(gltf.scene, 4.35, Math.PI)
      if (activeVehicleId === 'hatchback') {
        playerRig = buildPlayerRig('hatchback')
      }
    })
  }

  function applyThemeLighting(theme: MapTheme) {
    activeTheme = theme
    const isNight = theme === 'night'
    if (isNight) {
      ensureNightEnvLoaded()
      if (assets.nightEnv) {
        scene.environment = assets.nightEnv
        scene.background = assets.nightEnv
      } else {
        scene.background = new THREE.Color(0x090f1d)
      }
      scene.fog = new THREE.FogExp2(0x0b1220, 0.004)
      sunLight.intensity = 0.3
      hemiLight.intensity = 0.24
      renderer.toneMappingExposure = 0.92
      worldHandles.streetLampBulbMat.color.setHex(0xfde68a)
    } else {
      if (assets.dayEnv) {
        scene.environment = assets.dayEnv
        scene.background = assets.dayEnv
      } else {
        scene.background = new THREE.Color(0xc5daf0)
      }
      scene.fog = new THREE.FogExp2(0xc5daf0, 0.0022)
      sunLight.intensity = 2.3
      hemiLight.intensity = 0.82
      renderer.toneMappingExposure = 1.04
      worldHandles.streetLampBulbMat.color.setHex(0xe2e8f0)
    }
  }

  function buildPlayerRig(vehicleId: PlayerVehicleId): PlayerCarRig {
    if (playerRig) {
      scene.remove(playerRig.root)
    }

    const root = new THREE.Group()
    const wheelNodes: THREE.Object3D[] = []
    const frontWheelNodes: THREE.Object3D[] = []
    const taillightMats: THREE.MeshStandardMaterial[] = []
    const signalMats: THREE.MeshStandardMaterial[] = []

    const sourceModel =
      vehicleId === 'tesla'
        ? assets.tesla
        : vehicleId === 'hatchback'
          ? assets.hatchback
          : assets.coupe

    if (sourceModel) {
      const carClone = sourceModel.clone(true)
      carClone.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true
          child.receiveShadow = true
          const mat = child.material as THREE.MeshStandardMaterial
          if (mat && mat.name === 'Body_Color') {
            child.material = new THREE.MeshPhysicalMaterial({
              color: 0xf1f5f9,
              metalness: 0.35,
              roughness: 0.14,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
            })
          } else if (mat && mat.name === 'Glass_Gray') {
            child.material = new THREE.MeshPhysicalMaterial({
              color: 0x0f172a,
              metalness: 0.15,
              roughness: 0.04,
              transparent: true,
              opacity: 0.8,
              clearcoat: 1.0,
            })
          } else if (mat && mat.name === 'Taillight_Glass') {
            const cloned = mat.clone()
            cloned.emissive = new THREE.Color(0x991b1b)
            cloned.emissiveIntensity = 0.5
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
          frontWheelNodes.push(child)
          wheelNodes.push(child)
        } else if (lname === 'wheel_rl' || lname === 'wheel_rr') {
          wheelNodes.push(child)
        }
      })
      root.add(carClone)
    } else {
      const ph = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 1.35, 4.6),
        new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, clearcoat: 1, roughness: 0.2 }),
      )
      ph.position.y = 0.72
      ph.castShadow = true
      root.add(ph)
    }

    const brakeLightPointL = new THREE.PointLight(0xff2222, 0, 5.0)
    brakeLightPointL.position.set(-0.72, 0.78, 2.45)
    root.add(brakeLightPointL)

    const brakeLightPointR = new THREE.PointLight(0xff2222, 0, 5.0)
    brakeLightPointR.position.set(0.72, 0.78, 2.45)
    root.add(brakeLightPointR)

    const sigSphereGeo = new THREE.SphereGeometry(0.06, 8, 8)
    const leftBlinkMesh = new THREE.Mesh(
      sigSphereGeo,
      new THREE.MeshBasicMaterial({ color: 0xffb703 }),
    )
    leftBlinkMesh.position.set(-0.74, 0.77, 2.24)
    leftBlinkMesh.visible = false
    root.add(leftBlinkMesh)

    const rightBlinkMesh = new THREE.Mesh(
      sigSphereGeo,
      new THREE.MeshBasicMaterial({ color: 0xffb703 }),
    )
    rightBlinkMesh.position.set(0.74, 0.77, 2.24)
    rightBlinkMesh.visible = false
    root.add(rightBlinkMesh)

    const headlightLeft = new THREE.SpotLight(0xfffbeb, 0, 46, Math.PI / 5, 0.55, 1.4)
    headlightLeft.position.set(-0.72, 0.75, -2.1)
    headlightLeft.target.position.set(-0.6, 0, -18)
    root.add(headlightLeft)
    root.add(headlightLeft.target)

    const headlightRight = new THREE.SpotLight(0xfffbeb, 0, 46, Math.PI / 5, 0.55, 1.4)
    headlightRight.position.set(0.72, 0.75, -2.1)
    headlightRight.target.position.set(0.6, 0, -18)
    root.add(headlightRight)
    root.add(headlightRight.target)

    scene.add(root)
    return {
      root,
      wheelNodes,
      frontWheelNodes,
      taillightMats,
      signalMats,
      brakeLightPointL,
      brakeLightPointR,
      leftBlinkMesh,
      rightBlinkMesh,
      headlightLeft,
      headlightRight,
    }
  }

  playerRig = buildPlayerRig(activeVehicleId)

  // Priority 1 Immediate Loads: Sky HDRI + Player GLB Car + Delivery Truck + Rigged Pedestrian
  rgbeLoader.load('/assets/hdri/kloofendal_48d_partly_cloudy_puresky.hdr', (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping
    assets.dayEnv = pmrem.fromEquirectangular(hdr).texture
    hdr.dispose()
    if (activeTheme !== 'night') applyThemeLighting(activeTheme)
  })

  gltfLoader.load('/assets/models/car_sports.glb', (gltf) => {
    assets.coupe = normalizeVehicleGLB(gltf.scene, 4.65, 0)
    if (activeVehicleId === 'coupe') {
      playerRig = buildPlayerRig('coupe')
    }
    onAssetsLoaded?.()
    // Priority 2 Deferred Loads: Chevy Bolt hatchback (1.5MB) after initial frame renders smoothly!
    window.setTimeout(() => {
      ensureHatchbackLoaded()
    }, 350)
  })

  gltfLoader.load('/assets/models/truck_delivery.glb', (gltf) => {
    assets.truck = normalizeVehicleGLB(gltf.scene, 6.2, -Math.PI / 2)
  })

  gltfLoader.load('/assets/models/pedestrian_walk.glb', (gltf) => {
    const walkClip =
      gltf.animations.find((a) => a.name.toLowerCase().includes('walk')) ??
      gltf.animations[0] ??
      null
    assets.pedestrian = { scene: gltf.scene, walkClip }
  })

  const TORONTO_TRAFFIC_PAINTS = [0x94a3b8, 0x1e293b, 0x334155, 0x1e3a5f, 0x991b1b, 0xe2e8f0]

  /** Lightweight, sculpted clearcoat PBR Toronto Sedan/SUV (~350 tris vs 66k tris for distant traffic!) */
  function buildClearcoatTrafficCar(kind: TrafficActor['kind'], colorHex: number): THREE.Group {
    const isSuv = kind === 'suv'
    const g = new THREE.Group()
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      metalness: 0.45,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    })
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1220,
      roughness: 0.05,
      metalness: 0.25,
      clearcoat: 1.0,
    })
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 })
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.8,
      roughness: 0.2,
    })

    const bodyH = isSuv ? 0.72 : 0.56
    const bodyLen = isSuv ? 4.7 : 4.55
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.88, bodyH, bodyLen), bodyMat)
    lower.position.y = 0.34 + bodyH / 2
    lower.castShadow = true
    lower.receiveShadow = true
    g.add(lower)

    const cabinLen = isSuv ? 2.75 : 2.15
    const cabinH = isSuv ? 0.62 : 0.52
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, cabinH, cabinLen), glassMat)
    cabin.position.set(0, 0.34 + bodyH + cabinH / 2 - 0.06, isSuv ? 0.2 : 0.15)
    cabin.castShadow = true
    g.add(cabin)

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, cabinLen - 0.25), bodyMat)
    roof.position.set(0, 0.34 + bodyH + cabinH - 0.04, isSuv ? 0.2 : 0.15)
    g.add(roof)

    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 })
    for (const sx of [-0.64, 0.64]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.06), hlMat)
      hl.position.set(sx, 0.66, -bodyLen / 2 - 0.01)
      g.add(hl)
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.06), tlMat)
      tl.position.set(sx, 0.72, bodyLen / 2 + 0.01)
      g.add(tl)
    }

    const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12)
    tireGeo.rotateZ(Math.PI / 2)
    const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 8)
    hubGeo.rotateZ(Math.PI / 2)
    for (const [wx, wz] of [
      [-0.88, -1.42],
      [0.88, -1.42],
      [-0.88, 1.42],
      [0.88, 1.42],
    ]) {
      const tire = new THREE.Mesh(tireGeo, darkMat)
      tire.position.set(wx, 0.34, wz)
      g.add(tire)
      const hub = new THREE.Mesh(hubGeo, rimMat)
      hub.position.set(wx, 0.34, wz)
      g.add(hub)
    }

    return g
  }

  function spawnTrafficMesh(actor: TrafficActor): THREE.Group {
    if (actor.kind === 'ttc-bus') {
      return buildRealisticTTCBus()
    }
    if (actor.kind === 'cyclist') {
      return buildRealisticCyclist()
    }
    if (actor.id.includes('oncoming-2') && assets.truck) {
      return assets.truck.clone(true)
    }
    // Use real shuttle/van GLB for hatchback/shuttle slot; sleek clearcoat sedans/SUVs for passenger traffic
    if (actor.kind === 'hatchback' && assets.hatchback) {
      return assets.hatchback.clone(true)
    }
    const paintHex =
      TORONTO_TRAFFIC_PAINTS[
        Math.abs(actor.id.length * 7 + actor.colorHex) % TORONTO_TRAFFIC_PAINTS.length
      ]
    return buildClearcoatTrafficCar(actor.kind, paintHex)
  }

  let smoothedBearing = 0
  const cameraPos = new THREE.Vector3(0, 4, 8)
  const cameraLook = new THREE.Vector3(0, 0.4, -10)
  let cameraInitialized = false
  let lastFrameDistM = -1
  let wheelSpinRad = 0
  let lastTrafficAssetKey = ''
  let lastFov = 48
  let nextAllowedRenderMs = 0
  let lastRenderedCamStyle: DriveCameraStyle = 'chase'
  let lastRenderedVehicle: PlayerVehicleId = activeVehicleId

  function update(
    frame: SimFrame,
    world: WorldSnapshot,
    cameraStyle: DriveCameraStyle,
    theme: MapTheme,
    deltaSec: number,
  ) {
    // Adaptive frame pacing: 60/120fps on hardware GPUs, yields cleanly on software WebGL (CI)
    const nowMs = performance.now()
    const jumpedDistance = lastFrameDistM >= 0 && Math.abs(frame.distanceM - lastFrameDistM) > 25
    const forceRender =
      !cameraInitialized ||
      jumpedDistance ||
      cameraStyle !== lastRenderedCamStyle ||
      activeVehicleId !== lastRenderedVehicle ||
      theme !== activeTheme
    if (!forceRender && nowMs < nextAllowedRenderMs) {
      return
    }
    const renderStartMs = performance.now()
    lastRenderedCamStyle = cameraStyle
    lastRenderedVehicle = activeVehicleId

    if (theme !== activeTheme) applyThemeLighting(theme)
    const isNight = theme === 'night'

    // Update throttled Next-115m Ahead AR Guidance Ribbon (only rebuilds every >=6m traveled!)
    worldHandles.updateAheadGuidance(frame.distanceM)

    // 1. Update Player GLB Car Position, Elevation, Heading, Wheels & Lights
    const [px, pz] = lngLatToWorldXZ(frame.position)
    const py = getElevationAtXZ(px, pz)
    if (!cameraInitialized || jumpedDistance) {
      // Snap heading + camera immediately behind car on start or checkpoint jump!
      smoothedBearing = frame.bearing
      cameraInitialized = false
    } else {
      smoothedBearing = lerpAngle(smoothedBearing, frame.bearing, 0.22)
    }
    lastFrameDistM = frame.distanceM
    const yawRad = -(smoothedBearing * Math.PI) / 180

    if (playerRig) {
      playerRig.root.position.set(px, py, pz)
      playerRig.root.rotation.y = yawRad

      if (frame.speedKmh > 0.5) {
        wheelSpinRad -= (frame.speedKmh / 3.6) * deltaSec * 2.8
        for (const w of playerRig.wheelNodes) {
          w.rotation.x = wheelSpinRad
        }
      }

      const braking = frame.isBraking || frame.gear === 'P'
      for (const m of playerRig.taillightMats) {
        m.emissiveIntensity = braking ? 4.2 : isNight ? 1.2 : 0.38
      }
      playerRig.brakeLightPointL.intensity = braking ? 3.2 : 0
      playerRig.brakeLightPointR.intensity = braking ? 3.2 : 0

      const blinkOn = Math.floor(performance.now() / 340) % 2 === 0
      const leftSig = blinkOn && (frame.signal === 'left' || frame.signal === 'hazard')
      const rightSig = blinkOn && (frame.signal === 'right' || frame.signal === 'hazard')
      playerRig.leftBlinkMesh.visible = leftSig
      playerRig.rightBlinkMesh.visible = rightSig
      for (const sm of playerRig.signalMats) {
        sm.emissiveIntensity = leftSig || rightSig ? 5.0 : 0
      }

      const hlIntensity = isNight ? 18 : 0
      playerRig.headlightLeft.intensity = hlIntensity
      playerRig.headlightRight.intensity = hlIntensity
    }

    // Move Dynamic Focused Shadow Sun with Player Car
    sunLight.position.set(px + 44, py + 68, pz + 32)
    sunLight.target.position.set(px, py, pz)
    sunLight.target.updateMatrixWorld()

    // 2. Sync Diverse Real GLB Traffic Fleet (TTC Bus, Cyclist, Delivery Truck, Bolt, Tesla, Sedans)
    const assetKey = `${Boolean(assets.coupe)}-${Boolean(assets.tesla)}-${Boolean(assets.hatchback)}-${Boolean(assets.truck)}`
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
        trafficPool.set(actor.id, mesh)
        scene.add(mesh)
      }
      const [tx, tz] = lngLatToWorldXZ(actor.position)
      const ty = getElevationAtXZ(tx, tz)
      mesh.position.set(tx, ty, tz)
      mesh.rotation.y = -(actor.bearing * Math.PI) / 180
    }
    for (const [id, mesh] of trafficPool) {
      if (!activeTrafficIds.has(id)) {
        scene.remove(mesh)
        trafficPool.delete(id)
      }
    }

    // 3. Sync Real Rigged Skeletal-Animated Human Pedestrians
    for (const ped of world.pedestrians as readonly PedestrianActor[]) {
      let inst = pedPool.get(ped.id)
      if (!inst && assets.pedestrian) {
        const clone = SkeletonUtils.clone(assets.pedestrian.scene) as THREE.Group
        clone.scale.setScalar(0.95)
        clone.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true
            o.receiveShadow = true
          }
        })
        const mixer = new THREE.AnimationMixer(clone)
        if (assets.pedestrian.walkClip) {
          const action = mixer.clipAction(assets.pedestrian.walkClip)
          action.play()
        }
        scene.add(clone)
        inst = { root: clone, mixer }
        pedPool.set(ped.id, inst)
      }
      if (inst) {
        const [gx, gz] = lngLatToWorldXZ(ped.position)
        const gy = getElevationAtXZ(gx, gz)
        inst.root.position.set(gx, gy, gz)
        inst.root.rotation.y = -(ped.bearing * Math.PI) / 180 + Math.PI
        if (inst.mixer) {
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

    // 5. Adaptive Desktop/Mobile Chase Camera (Frames Full Car Cleanly Above Bottom Dock!) & Hood/Driver POV
    const fwdX = -Math.sin(yawRad)
    const fwdZ = -Math.cos(yawRad)
    const rightX = Math.cos(yawRad)
    const rightZ = -Math.sin(yawRad)

    const isPortrait = camera.aspect < 0.85
    const desiredPos = new THREE.Vector3()
    const desiredLook = new THREE.Vector3()
    let targetFov = 48

    if (cameraStyle === 'driver') {
      // Authentic Driver Eye-Level Hood POV (clean sightline over pearl-white hood!)
      desiredPos.set(px - rightX * 0.34 + fwdX * 0.45, py + 1.44, pz - rightZ * 0.34 + fwdZ * 0.45)
      desiredLook.set(px + fwdX * 36, py + 1.05, pz + fwdZ * 36)
      targetFov = isPortrait ? 64 : 56
    } else {
      // Low GTA V / Forza Chase Camera tuned so entire car + tires + asphalt shadow sit cleanly ABOVE the bottom dock!
      const dist = isPortrait ? 9.4 : 8.1
      const height = isPortrait ? 3.55 : 3.05
      desiredPos.set(px - fwdX * dist, py + height, pz - fwdZ * dist)
      desiredLook.set(px + fwdX * 11.5, py + 0.22, pz + fwdZ * 11.5)
      targetFov = isPortrait ? 52 : 47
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
      const smooth = cameraStyle === 'driver' ? 0.36 : 0.15
      cameraPos.lerp(desiredPos, smooth)
      cameraLook.lerp(desiredLook, smooth)
    }

    camera.position.copy(cameraPos)
    camera.lookAt(cameraLook)
    renderer.render(scene, camera)

    const elapsedRenderMs = performance.now() - renderStartMs
    if (isSoftwareWebGL) {
      // Prevent software WebGL compositor queue saturation while still keeping instant UI clicks!
      nextAllowedRenderMs = performance.now() + 180
    } else if (elapsedRenderMs > 28) {
      nextAllowedRenderMs = performance.now() + Math.min(220, elapsedRenderMs * 2.5)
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
    if (vehicleId === 'hatchback') ensureHatchbackLoaded()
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
    assets.dayEnv?.dispose()
    assets.nightEnv?.dispose()
    renderer.dispose()
  }

  return { update, setRoute, setPlayerVehicle, resize, dispose }
}
