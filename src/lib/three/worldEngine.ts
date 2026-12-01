import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { CoordTuple, G2Route, MapTheme } from '$lib/domain/schema'
import { lerpAngle } from '$lib/engine/geo'
import type { SimFrame } from '$lib/engine/simulation'
import { INITIAL_SUSPENSION_STATE, stepSuspensionDynamics } from '$lib/engine/suspension'
import type { TrafficActor, WorldSnapshot } from '$lib/engine/traffic'
import { getFsdPalette } from './fsdTheme'
import {
  type BuiltWorldHandles,
  buildPortUnion3DWorld,
  computeRoadSlopePitchRad,
  getElevationAtXZ,
  lngLatToWorldXZ,
} from './roadBuilder'

export type DriveCameraStyle = 'chase' | 'driver' | 'aerial'
export type PlayerVehicleId = 'tesla' | 'coupe' | 'hatchback'

interface LoadedAssets {
  tesla?: THREE.Group
  coupe?: THREE.Group
}

interface PlayerCarRig {
  root: THREE.Group
  wheelNodes: THREE.Object3D[]
  frontWheelPivots: THREE.Group[]
  taillightMats: THREE.MeshStandardMaterial[]
  signalMats: THREE.MeshStandardMaterial[]
  brakeLightPointL: THREE.PointLight
  brakeLightPointR: THREE.PointLight
  signalPointL: THREE.PointLight
  signalPointR: THREE.PointLight
  flushSignalLeft: THREE.Mesh | null
  flushSignalRight: THREE.Mesh | null
  flushFrontSignalLeft: THREE.Mesh | null
  flushFrontSignalRight: THREE.Mesh | null
  reverseLightLeft: THREE.Mesh
  reverseLightRight: THREE.Mesh
  reverseLightPoint: THREE.PointLight
  headlightLeft: THREE.SpotLight
  headlightRight: THREE.SpotLight
}

/** Soft radial AO contact shadow decal placed beneath every vehicle so cars sit firmly on asphalt */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(10, 15, 25, 0.56)')
    grad.addColorStop(0.55, 'rgba(10, 15, 25, 0.28)')
    grad.addColorStop(1, 'rgba(10, 15, 25, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Normalize any loaded vehicle GLB to authentic Tesla Model 3 / Model S dimensions
 * (default 4.25m length, max 1.80m width) resting cleanly at y=0 facing -Z!
 */
function normalizeVehicleGLB(
  raw: THREE.Group,
  targetLengthM: number,
  extraYawRad = 0,
  maxWidthM = 1.8,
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

  const uniformScale = targetLengthM / Math.max(size.z, 0.001)
  model.scale.multiplyScalar(uniformScale)
  wrapper.updateMatrixWorld(true)

  const scaledBox = new THREE.Box3().setFromObject(wrapper)
  const scaledSize = new THREE.Vector3()
  scaledBox.getSize(scaledSize)

  // Clamp width so hero car fits authentically inside Ontario 3.6m lanes like a real Tesla FSD render!
  if (scaledSize.x > maxWidthM) {
    const shrink = maxWidthM / scaledSize.x
    model.scale.multiplyScalar(shrink)
    wrapper.updateMatrixWorld(true)
  }

  const finalBox = new THREE.Box3().setFromObject(wrapper)
  const finalCenter = new THREE.Vector3()
  finalBox.getCenter(finalCenter)

  model.position.x -= finalCenter.x
  model.position.z -= finalCenter.z
  model.position.y -= finalBox.min.y
  return wrapper
}

/** Crisp Tesla FSD-style Toronto TTC 86 Transit Bus (sharp rear glazing, glowing 86 LEDs & brake lights!) */
function buildTeslaFsdTTCBus(
  bodyMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  shadowMat: THREE.MeshBasicMaterial,
): THREE.Group {
  const g = new THREE.Group()
  const redStripeMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.3,
    metalness: 0.08,
  })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.72 })
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ec,
    metalness: 0.65,
    roughness: 0.28,
  })

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 12.8), shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.03
  g.add(shadow)

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.68, 11.6), bodyMat)
  body.position.y = 1.68
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // Iconic TTC red stripe wrapping all 4 sides
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.42, 11.66), redStripeMat)
  stripe.position.y = 0.98
  g.add(stripe)

  // Side windows + front windshield + proud rear window (clearly visible from behind!)
  const sideWindows = new THREE.Mesh(new THREE.BoxGeometry(2.52, 1.04, 10.9), glassMat)
  sideWindows.position.y = 2.12
  g.add(sideWindows)

  const rearWindow = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.92, 0.08), glassMat)
  rearWindow.position.set(0, 2.16, 5.82)
  g.add(rearWindow)

  const rearGrille = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.44, 0.08), darkMat)
  rearGrille.position.set(0, 0.72, 5.82)
  g.add(rearGrille)

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.22, 0.16), darkMat)
  rearBumper.position.set(0, 0.42, 5.84)
  g.add(rearBumper)

  // Glowing Amber LED TTC Headsign ("86 SCARBOROUGH") & Proud Rear "86" LED Display
  const signCanvas = document.createElement('canvas')
  signCanvas.width = 256
  signCanvas.height = 48
  const ctx = signCanvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#090d16'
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
    new THREE.PlaneGeometry(1.85, 0.34),
    new THREE.MeshBasicMaterial({ map: signTex }),
  )
  frontSign.position.set(0, 2.8, -5.84)
  frontSign.rotation.y = Math.PI
  g.add(frontSign)

  const rearSignCanvas = document.createElement('canvas')
  rearSignCanvas.width = 160
  rearSignCanvas.height = 56
  const rctx = rearSignCanvas.getContext('2d')
  if (rctx) {
    rctx.fillStyle = '#090d16'
    rctx.fillRect(0, 0, 160, 56)
    rctx.fillStyle = '#fbbf24'
    rctx.font = '900 32px JetBrains Mono, monospace'
    rctx.textAlign = 'center'
    rctx.textBaseline = 'middle'
    rctx.fillText('TTC 86', 80, 29)
  }
  const rearSignTex = new THREE.CanvasTexture(rearSignCanvas)
  rearSignTex.colorSpace = THREE.SRGBColorSpace
  const rearRouteSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 0.34),
    new THREE.MeshBasicMaterial({ map: rearSignTex }),
  )
  rearRouteSign.position.set(0, 2.8, 5.84)
  g.add(rearRouteSign)

  const roofHvac = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 3.5), bodyMat)
  roofHvac.position.set(0, 3.12, -0.5)
  g.add(roofHvac)

  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b })
  const turnLeftMat = new THREE.MeshBasicMaterial({ color: 0x78350f })
  const turnRightMat = new THREE.MeshBasicMaterial({ color: 0x78350f })
  for (const sx of [-0.96, 0.96]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat)
    hl.position.set(sx, 0.78, -5.84)
    g.add(hl)
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.08), tlMat)
    tl.position.set(sx, 1.38, 5.84)
    g.add(tl)
    const turn = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.16, 0.09),
      sx < 0 ? turnLeftMat : turnRightMat,
    )
    turn.position.set(sx, 0.78, 5.84)
    g.add(turn)
  }
  g.userData.brakeMat = tlMat
  g.userData.turnLeftMat = turnLeftMat
  g.userData.turnRightMat = turnRightMat

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  })
  const yieldRing = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.55, 32), ringMat)
  yieldRing.rotation.x = -Math.PI / 2
  yieldRing.position.set(0, 0.05, 4.0)
  g.add(yieldRing)
  g.userData.yieldRingMat = ringMat

  const tireGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 16)
  tireGeo.rotateZ(Math.PI / 2)
  const hubGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.34, 12)
  hubGeo.rotateZ(Math.PI / 2)
  for (const [wx, wz] of [
    [-1.14, -3.6],
    [1.14, -3.6],
    [-1.14, 3.5],
    [1.14, 3.5],
  ]) {
    const tire = new THREE.Mesh(tireGeo, darkMat)
    tire.position.set(wx, 0.5, wz)
    g.add(tire)
    const hub = new THREE.Mesh(hubGeo, rimMat)
    hub.position.set(wx, 0.5, wz)
    g.add(hub)
  }

  return g
}

/** Minimalist Tesla FSD Road Cyclist (clean ceramic-slate silhouette + high-vis helmet & red safety light) */
function buildTeslaFsdCyclist(): THREE.Group {
  const g = new THREE.Group()
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
  const riderMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 })
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 })

  const wheelGeo = new THREE.TorusGeometry(0.34, 0.034, 8, 18)
  wheelGeo.rotateY(Math.PI / 2)
  const frontW = new THREE.Mesh(wheelGeo, tireMat)
  frontW.position.set(0, 0.35, -0.56)
  g.add(frontW)
  const rearW = new THREE.Mesh(wheelGeo, tireMat)
  rearW.position.set(0, 0.35, 0.54)
  g.add(rearW)

  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 1.02), accentMat)
  tube.position.set(0, 0.62, 0)
  g.add(tube)

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.52, 0.22), riderMat)
  torso.position.set(0, 1.22, 0.06)
  torso.rotation.x = 0.48
  g.add(torso)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), accentMat)
  head.position.set(0, 1.54, -0.14)
  g.add(head)

  const rearLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  )
  rearLight.position.set(0, 0.82, 0.54)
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
  renderer.toneMappingExposure = 0.94
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const initPalette = getFsdPalette(false)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(initPalette.skyHex)
  // Linear horizon fog: 0..85m is 100% razor-sharp zero fog, smooth fade from 85..255m!
  scene.fog = new THREE.Fog(initPalette.fogHex, initPalette.fogNear, initPalette.fogFar)

  const camera = new THREE.PerspectiveCamera(
    38,
    (canvas.clientWidth || 640) / Math.max(1, canvas.clientHeight || 720),
    0.15,
    420,
  )

  const pmrem = new THREE.PMREMGenerator(renderer)
  let studioEnvTex: THREE.Texture | null = null
  if (!isSoftwareWebGL) {
    const roomEnv = new RoomEnvironment()
    studioEnvTex = pmrem.fromScene(roomEnv, 0.04).texture
    scene.environment = studioEnvTex
    scene.environmentIntensity = 0.55
    roomEnv.dispose()
  }

  // Calibrated Studio Lighting (Crisp contrast — zero blown-out whitewash!)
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

  // Shared High-Contrast Tesla FSD Ceramic Traffic Materials (instant Day <-> Dark switch!)
  const fsdTrafficBodyMat = new THREE.MeshPhysicalMaterial({
    color: initPalette.trafficBodyHex,
    metalness: 0.16,
    roughness: 0.3,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
  })
  const fsdTrafficGlassMat = new THREE.MeshPhysicalMaterial({
    color: initPalette.trafficGlassHex,
    roughness: 0.08,
    metalness: 0.18,
    clearcoat: 0.9,
  })
  const fsdBusBodyMat = new THREE.MeshPhysicalMaterial({
    color: initPalette.busBodyHex,
    metalness: 0.12,
    roughness: 0.28,
    clearcoat: 0.45,
  })
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  })

  // Asset Loading (Default: Real Tesla Model S GLB! Zero pedestrian GLB bloat!)
  const assets: LoadedAssets = {}
  const dracoLoader = new DRACOLoader()
  dracoLoader.setDecoderPath('/draco/')
  const gltfLoader = new GLTFLoader()
  gltfLoader.setDRACOLoader(dracoLoader)

  let activeIsDark = false
  let activeVehicleId: PlayerVehicleId = 'tesla'
  let playerRig: PlayerCarRig | null = null
  const trafficPool = new Map<string, THREE.Group>()
  let coupeLoading = false

  function ensureCoupeLoaded() {
    if (assets.coupe || coupeLoading) return
    coupeLoading = true
    gltfLoader.load('/assets/models/car_sports.glb', (gltf) => {
      assets.coupe = normalizeVehicleGLB(gltf.scene, 4.25, 0, 1.8)
      if (activeVehicleId === 'coupe' || activeVehicleId === 'hatchback') {
        playerRig = buildPlayerRig(activeVehicleId)
      }
    })
  }

  function applyThemeLighting(theme: MapTheme) {
    const isDark = theme === 'night'
    activeIsDark = isDark
    const p = getFsdPalette(isDark)

    scene.background = new THREE.Color(p.skyHex)
    scene.fog = new THREE.Fog(p.fogHex, p.fogNear, p.fogFar)
    sunLight.intensity = p.sunIntensity
    hemiLight.color.setHex(p.hemiSkyHex)
    hemiLight.groundColor.setHex(p.hemiGroundHex)
    hemiLight.intensity = p.hemiIntensity
    renderer.toneMappingExposure = p.exposure

    worldHandles.applyFsdTheme(isDark)

    fsdTrafficBodyMat.color.setHex(p.trafficBodyHex)
    fsdTrafficGlassMat.color.setHex(p.trafficGlassHex)
    fsdBusBodyMat.color.setHex(p.busBodyHex)
    contactShadowMat.opacity = isDark ? 0.62 : 0.85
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

    const heroShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 4.9), contactShadowMat)
    heroShadow.rotation.x = -Math.PI / 2
    heroShadow.position.y = 0.035
    root.add(heroShadow)

    const isMidnightSedan = vehicleId === 'hatchback'
    const sourceModel = vehicleId === 'tesla' ? assets.tesla : assets.coupe

    if (sourceModel) {
      const carClone = sourceModel.clone(true)
      if (isMidnightSedan) {
        carClone.scale.set(1.0, 1.07, 0.98)
      }
      const frontRawNodes: THREE.Object3D[] = []
      carClone.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true
          child.receiveShadow = true
          const mat = child.material as THREE.MeshStandardMaterial
          if (mat && mat.name === 'Body_Color') {
            child.material = new THREE.MeshPhysicalMaterial({
              color: isMidnightSedan ? 0x334155 : 0xf8fafc,
              metalness: isMidnightSedan ? 0.5 : 0.2,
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
              opacity: 0.88,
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
      // Sleek sculpted Tesla-proportioned instant placeholder while car_tesla.glb streams in
      const ph = buildTeslaFsdTrafficCar('sedan', 0xffffff)
      root.add(ph)
    }

    const brakeLightPointL = new THREE.PointLight(0xff2222, 0, 4.2)
    brakeLightPointL.position.set(-0.62, 0.72, 2.25)
    root.add(brakeLightPointL)

    const brakeLightPointR = new THREE.PointLight(0xff2222, 0, 4.2)
    brakeLightPointR.position.set(0.62, 0.72, 2.25)
    root.add(brakeLightPointR)

    const signalPointL = new THREE.PointLight(0xf59e0b, 0, 3.2)
    signalPointL.position.set(-0.78, 0.72, 2.15)
    root.add(signalPointL)

    const signalPointR = new THREE.PointLight(0xf59e0b, 0, 3.2)
    signalPointR.position.set(0.78, 0.72, 2.15)
    root.add(signalPointR)

    // Sleek recessed OEM amber LEDs tucked cleanly inside Tesla rear & front light clusters (ZERO overhang!)
    let flushSignalLeft: THREE.Mesh | null = null
    let flushSignalRight: THREE.Mesh | null = null
    let flushFrontSignalLeft: THREE.Mesh | null = null
    let flushFrontSignalRight: THREE.Mesh | null = null
    if (vehicleId === 'tesla') {
      const barGeo = new THREE.BoxGeometry(0.12, 0.036, 0.02)
      const barMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      flushSignalLeft = new THREE.Mesh(barGeo, barMat)
      flushSignalLeft.position.set(-0.56, 0.75, 2.02)
      flushSignalLeft.visible = false
      root.add(flushSignalLeft)

      flushSignalRight = new THREE.Mesh(barGeo, barMat)
      flushSignalRight.position.set(0.56, 0.75, 2.02)
      flushSignalRight.visible = false
      root.add(flushSignalRight)

      flushFrontSignalLeft = new THREE.Mesh(barGeo, barMat)
      flushFrontSignalLeft.position.set(-0.66, 0.66, -1.96)
      flushFrontSignalLeft.visible = false
      root.add(flushFrontSignalLeft)

      flushFrontSignalRight = new THREE.Mesh(barGeo, barMat)
      flushFrontSignalRight.position.set(0.66, 0.66, -1.96)
      flushFrontSignalRight.visible = false
      root.add(flushFrontSignalRight)
    }

    // Crisp white OEM reverse lights (illuminate whenever Gear === 'R' during Parallel Park & 3-Point Turn!)
    const revGeo = new THREE.BoxGeometry(0.11, 0.036, 0.02)
    const revMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    const reverseLightLeft = new THREE.Mesh(revGeo, revMat)
    reverseLightLeft.position.set(-0.42, 0.75, 2.03)
    reverseLightLeft.visible = false
    root.add(reverseLightLeft)

    const reverseLightRight = new THREE.Mesh(revGeo, revMat)
    reverseLightRight.position.set(0.42, 0.75, 2.03)
    reverseLightRight.visible = false
    root.add(reverseLightRight)

    const reverseLightPoint = new THREE.PointLight(0xf8fafc, 0, 5.0)
    reverseLightPoint.position.set(0, 0.75, 2.35)
    root.add(reverseLightPoint)

    const headlightLeft = new THREE.SpotLight(0xfffbeb, 0, 46, Math.PI / 5, 0.55, 1.4)
    headlightLeft.position.set(-0.64, 0.7, -2.0)
    headlightLeft.target.position.set(-0.55, 0, -18)
    root.add(headlightLeft)
    root.add(headlightLeft.target)

    const headlightRight = new THREE.SpotLight(0xfffbeb, 0, 46, Math.PI / 5, 0.55, 1.4)
    headlightRight.position.set(0.64, 0.7, -2.0)
    headlightRight.target.position.set(0.55, 0, -18)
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
      signalPointL,
      signalPointR,
      flushSignalLeft,
      flushSignalRight,
      flushFrontSignalLeft,
      flushFrontSignalRight,
      reverseLightLeft,
      reverseLightRight,
      reverseLightPoint,
      headlightLeft,
      headlightRight,
    }
  }

  /**
   * Sculpted Tesla FSD Ceramic Traffic Silhouette (Sedan / SUV / Hatchback).
   * Sized to authentic Toronto commuter dimensions (4.15–4.45m length, ~1.74m width)
   * with crisp smoked windows, glowing red LED lightbar, headlights & contact shadow!
   */
  function buildTeslaFsdTrafficCar(
    kind: TrafficActor['kind'],
    overrideColor?: number,
  ): THREE.Group {
    const isSuv = kind === 'suv'
    const isHatch = kind === 'hatchback'
    const g = new THREE.Group()

    const bodyMaterial =
      overrideColor !== undefined
        ? new THREE.MeshPhysicalMaterial({
            color: overrideColor,
            metalness: 0.16,
            roughness: 0.2,
            clearcoat: 1.0,
          })
        : fsdTrafficBodyMat
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x26303e, roughness: 0.72 })
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.88 })
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ec,
      metalness: 0.55,
      roughness: 0.28,
    })

    const bodyLen = isSuv ? 4.4 : isHatch ? 4.05 : 4.35
    const halfL = bodyLen / 2

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, bodyLen + 0.65), contactShadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.03
    g.add(shadow)

    const profile = new THREE.Shape()
    if (isSuv) {
      profile.moveTo(-halfL, 0.34)
      profile.lineTo(-halfL + 0.14, 0.9)
      profile.lineTo(-halfL + 1.12, 1.0)
      profile.lineTo(-halfL + 1.72, 1.6)
      profile.lineTo(halfL - 0.48, 1.6)
      profile.lineTo(halfL - 0.08, 1.04)
      profile.lineTo(halfL, 0.4)
      profile.lineTo(-halfL, 0.34)
    } else if (isHatch) {
      profile.moveTo(-halfL, 0.28)
      profile.lineTo(-halfL + 0.14, 0.78)
      profile.lineTo(-halfL + 1.06, 0.88)
      profile.lineTo(-halfL + 1.68, 1.4)
      profile.lineTo(halfL - 0.62, 1.38)
      profile.lineTo(halfL - 0.08, 0.88)
      profile.lineTo(halfL, 0.34)
      profile.lineTo(-halfL, 0.28)
    } else {
      profile.moveTo(-halfL, 0.26)
      profile.lineTo(-halfL + 0.14, 0.76)
      profile.lineTo(-halfL + 1.18, 0.88)
      profile.lineTo(-halfL + 1.82, 1.38)
      profile.lineTo(halfL - 1.2, 1.38)
      profile.lineTo(halfL - 0.52, 0.94)
      profile.lineTo(halfL - 0.06, 0.86)
      profile.lineTo(halfL, 0.32)
      profile.lineTo(-halfL, 0.26)
    }
    profile.closePath()

    const bodyW = isSuv ? 1.62 : 1.56
    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: bodyW,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.075,
      bevelSegments: 2,
    })
    bodyGeo.translate(0, 0, -bodyW / 2)
    bodyGeo.rotateY(-Math.PI / 2)
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial)
    bodyMesh.castShadow = true
    bodyMesh.receiveShadow = true
    g.add(bodyMesh)

    const cabinShape = new THREE.Shape()
    if (isSuv) {
      cabinShape.moveTo(-halfL + 1.2, 1.02)
      cabinShape.lineTo(-halfL + 1.75, 1.52)
      cabinShape.lineTo(halfL - 0.52, 1.52)
      cabinShape.lineTo(halfL - 0.15, 1.04)
    } else if (isHatch) {
      cabinShape.moveTo(-halfL + 1.12, 0.9)
      cabinShape.lineTo(-halfL + 1.72, 1.32)
      cabinShape.lineTo(halfL - 0.65, 1.31)
      cabinShape.lineTo(halfL - 0.16, 0.9)
    } else {
      cabinShape.moveTo(-halfL + 1.24, 0.9)
      cabinShape.lineTo(-halfL + 1.84, 1.32)
      cabinShape.lineTo(halfL - 1.22, 1.32)
      cabinShape.lineTo(halfL - 0.58, 0.95)
    }
    cabinShape.closePath()
    const glassW = bodyW + 0.04
    const glassGeo = new THREE.ExtrudeGeometry(cabinShape, { depth: glassW, bevelEnabled: false })
    glassGeo.translate(0, 0, -glassW / 2)
    glassGeo.rotateY(-Math.PI / 2)
    g.add(new THREE.Mesh(glassGeo, fsdTrafficGlassMat))

    for (const sx of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.12), bodyMaterial)
      mirror.position.set(sx * (bodyW / 2 + 0.11), isSuv ? 1.06 : 0.94, -0.46)
      g.add(mirror)
    }

    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 })
    const lightY = isSuv ? 0.8 : 0.7
    for (const sx of [-0.58, 0.58]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.07), hlMat)
      hl.position.set(sx, lightY, -halfL - 0.03)
      g.add(hl)
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.07), tlMat)
      tl.position.set(sx, lightY + 0.05, halfL + 0.04)
      g.add(tl)
    }
    const rearStrip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.05), tlMat)
    rearStrip.position.set(0, lightY + 0.05, halfL + 0.05)
    g.add(rearStrip)
    g.userData.brakeMat = tlMat

    const wheelR = isSuv ? 0.36 : 0.32
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.22, 14)
    tireGeo.rotateZ(Math.PI / 2)
    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, 0.235, 10)
    rimGeo.rotateZ(Math.PI / 2)
    const axleZ = isSuv ? 1.36 : isHatch ? 1.24 : 1.34
    const trackX = bodyW / 2 + 0.03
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

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.2, 0.07), trimMat)
    grille.position.set(0, isSuv ? 0.6 : 0.5, -halfL - 0.04)
    g.add(grille)

    return g
  }

  /**
   * Sculpted Tesla FSD Ceramic Delivery Van / Box Truck (strictly oriented forward along -Z!).
   * Replaces the reversed Cesium_Milk_Truck GLB so EVERY oncoming & same-lane vehicle faces forward!
   */
  function buildTeslaFsdDeliveryVan(): THREE.Group {
    const g = new THREE.Group()
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x26303e, roughness: 0.72 })
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.88 })
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ec,
      metalness: 0.55,
      roughness: 0.28,
    })

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6.2), contactShadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.03
    g.add(shadow)

    // Rear ceramic cargo box (+Z = rear, -Z = front)
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.08, 2.02, 3.7), fsdTrafficBodyMat)
    cargo.position.set(0, 1.56, 0.92)
    cargo.castShadow = true
    cargo.receiveShadow = true
    g.add(cargo)

    // Sloped forward cab at -Z
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.56, 1.75), fsdTrafficBodyMat)
    cab.position.set(0, 1.24, -1.78)
    cab.castShadow = true
    cab.receiveShadow = true
    g.add(cab)

    // Forward hood nose at -Z
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.74, 0.55), fsdTrafficBodyMat)
    nose.position.set(0, 0.82, -2.74)
    nose.castShadow = true
    g.add(nose)

    // Dark smoked front windshield facing -Z (unmistakably forward!)
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 0.12), fsdTrafficGlassMat)
    windshield.position.set(0, 1.56, -2.62)
    windshield.rotation.x = 0.24
    g.add(windshield)

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.62, 1.1), fsdTrafficGlassMat)
    sideWin.position.set(0, 1.54, -1.85)
    g.add(sideWin)

    // Bright white headlights at -Z (FRONT) & glowing red taillights at +Z (REAR)
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 })
    for (const sx of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), hlMat)
      hl.position.set(sx, 0.78, -3.03)
      g.add(hl)
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.08), tlMat)
      tl.position.set(sx, 0.9, 2.79)
      g.add(tl)
    }
    g.userData.brakeMat = tlMat

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.28, 0.08), trimMat)
    grille.position.set(0, 0.62, -3.03)
    g.add(grille)

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.2, 0.14), trimMat)
    rearBumper.position.set(0, 0.48, 2.8)
    g.add(rearBumper)

    const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.26, 14)
    tireGeo.rotateZ(Math.PI / 2)
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 10)
    rimGeo.rotateZ(Math.PI / 2)
    for (const [wx, wz] of [
      [-0.98, -1.85],
      [0.98, -1.85],
      [-0.98, 1.55],
      [0.98, 1.55],
    ]) {
      const tire = new THREE.Mesh(tireGeo, tireMat)
      tire.position.set(wx, 0.4, wz)
      g.add(tire)
      const rim = new THREE.Mesh(rimGeo, rimMat)
      rim.position.set(wx, 0.4, wz)
      g.add(rim)
    }

    return g
  }

  playerRig = buildPlayerRig(activeVehicleId)

  // Priority 1 Immediate Load: Real Tesla Model S GLB!
  gltfLoader.load('/assets/models/car_tesla.glb', (gltf) => {
    assets.tesla = normalizeVehicleGLB(gltf.scene, 4.25, 0, 1.8)
    if (activeVehicleId === 'tesla') {
      playerRig = buildPlayerRig('tesla')
    }
    onAssetsLoaded?.()
  })

  function spawnTrafficMesh(actor: TrafficActor): THREE.Group {
    if (actor.kind === 'ttc-bus') {
      return buildTeslaFsdTTCBus(fsdBusBodyMat, fsdTrafficGlassMat, contactShadowMat)
    }
    if (actor.kind === 'cyclist') {
      return buildTeslaFsdCyclist()
    }
    if (actor.id.includes('oncoming-2')) {
      return buildTeslaFsdDeliveryVan()
    }
    return buildTeslaFsdTrafficCar(actor.kind)
  }

  let smoothedBearing = 0
  const cameraPos = new THREE.Vector3(0, 6.5, 13.5)
  const cameraLook = new THREE.Vector3(0, 0.2, -18.5)
  let cameraInitialized = false
  let lastFrameDistM = -1
  let wheelSpinRad = 0
  let lastFov = 38
  let nextAllowedRenderMs = 0
  let lastRenderedCamStyle: DriveCameraStyle = 'chase'
  let lastRenderedVehicle: PlayerVehicleId = activeVehicleId
  let smoothedPitchRad = 0
  let suspensionState = INITIAL_SUSPENSION_STATE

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
    lastRenderedCamStyle = cameraStyle
    lastRenderedVehicle = activeVehicleId

    if (isDark !== activeIsDark) applyThemeLighting(theme)

    // 1. Update Hero Tesla Position, Elevation, Heading, Slope Pitch, Steering & Lights
    const [px, pz] = lngLatToWorldXZ(frame.position)
    const py = getElevationAtXZ(px, pz)
    worldHandles.updateAheadGuidance(
      frame.distanceM,
      frame.activeManeuver ? undefined : px,
      frame.activeManeuver ? undefined : pz,
    )
    if (!cameraInitialized || jumpedDistance) {
      smoothedBearing = frame.bearing
      cameraInitialized = false
    } else {
      // Frame-rate independent exponential yaw smoothing (silky on 30Hz, 60Hz, and 120Hz displays!)
      const bearingAlpha = 1 - Math.exp(-10.5 * Math.max(0.008, Math.min(0.1, deltaSec)))
      smoothedBearing = lerpAngle(smoothedBearing, frame.bearing, bearingAlpha)
    }
    lastFrameDistM = frame.distanceM
    const yawRad = -(smoothedBearing * Math.PI) / 180
    const targetPitch = computeRoadSlopePitchRad(px, pz, smoothedBearing)
    const shouldResetSuspension = !cameraInitialized || jumpedDistance
    smoothedPitchRad = shouldResetSuspension
      ? targetPitch
      : smoothedPitchRad + (targetPitch - smoothedPitchRad) * 0.2

    suspensionState = stepSuspensionDynamics(
      suspensionState,
      {
        speedKmh: frame.speedKmh,
        bearingDeg: smoothedBearing,
        isBraking: frame.isBraking,
        isDwelling: frame.isDwelling,
      },
      deltaSec,
      shouldResetSuspension,
    )

    if (playerRig) {
      playerRig.root.position.set(px, py + suspensionState.heaveM, pz)
      playerRig.root.rotation.y = yawRad
      playerRig.root.rotation.x = smoothedPitchRad + suspensionState.pitchOffsetRad
      playerRig.root.rotation.z = suspensionState.rollRad

      const steerRad = -(frame.wheelSteerDeg * Math.PI) / 180
      for (const pivot of playerRig.frontWheelPivots) {
        pivot.rotation.y = steerRad
      }

      if (frame.speedKmh > 0.5) {
        const dirSign = frame.gear === 'R' ? -1 : 1
        wheelSpinRad -= dirSign * (frame.speedKmh / 3.6) * deltaSec * 2.8
        for (const w of playerRig.wheelNodes) {
          w.rotation.x = wheelSpinRad
        }
      }

      const braking = frame.isBraking || frame.gear === 'P'
      for (const m of playerRig.taillightMats) {
        m.emissiveIntensity = braking ? 4.2 : isDark ? 1.4 : 0.65
      }
      playerRig.brakeLightPointL.intensity = braking ? 2.6 : 0
      playerRig.brakeLightPointR.intensity = braking ? 2.6 : 0

      const isReversing = frame.gear === 'R'
      playerRig.reverseLightLeft.visible = isReversing
      playerRig.reverseLightRight.visible = isReversing
      playerRig.reverseLightPoint.intensity = isReversing ? 3.2 : 0

      const blinkOn = Math.floor(performance.now() / 340) % 2 === 0
      const leftSig = blinkOn && (frame.signal === 'left' || frame.signal === 'hazard')
      const rightSig = blinkOn && (frame.signal === 'right' || frame.signal === 'hazard')
      if (playerRig.flushSignalLeft) playerRig.flushSignalLeft.visible = leftSig
      if (playerRig.flushSignalRight) playerRig.flushSignalRight.visible = rightSig
      if (playerRig.flushFrontSignalLeft) playerRig.flushFrontSignalLeft.visible = leftSig
      if (playerRig.flushFrontSignalRight) playerRig.flushFrontSignalRight.visible = rightSig
      playerRig.signalPointL.intensity = leftSig ? 2.4 : 0
      playerRig.signalPointR.intensity = rightSig ? 2.4 : 0
      for (const sm of playerRig.signalMats) {
        sm.emissiveIntensity = leftSig || rightSig ? 5.0 : 0
      }

      const hlIntensity = isDark ? 16 : 0
      playerRig.headlightLeft.intensity = hlIntensity
      playerRig.headlightRight.intensity = hlIntensity
    }

    sunLight.position.set(px + 28, py + 62, pz + 24)
    sunLight.target.position.set(px, py, pz)
    sunLight.target.updateMatrixWorld()

    // 2. Sync Surrounding Tesla FSD Ceramic Traffic Fleet
    const trafficBlinkOn = Math.floor(performance.now() / 340) % 2 === 0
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
      if (mesh.userData.turnLeftMat instanceof THREE.MeshBasicMaterial) {
        mesh.userData.turnLeftMat.color.setHex(
          trafficBlinkOn && actor.signal === 'left' ? 0xfbbf24 : 0x78350f,
        )
      }
      if (mesh.userData.turnRightMat instanceof THREE.MeshBasicMaterial) {
        mesh.userData.turnRightMat.color.setHex(
          trafficBlinkOn && actor.signal === 'right' ? 0xfbbf24 : 0x78350f,
        )
      }
      if (mesh.userData.yieldRingMat instanceof THREE.MeshBasicMaterial) {
        mesh.userData.yieldRingMat.opacity = actor.isBraking ? 0.55 : 0
      }
    }
    for (const [id, mesh] of trafficPool) {
      if (!activeTrafficIds.has(id)) {
        scene.remove(mesh)
        trafficPool.delete(id)
      }
    }

    // 3. Sync Working Overhead Traffic Lights (Per-Intersection Synchronized Phases!)
    const skProp = world.props.find((p) => p.id === 'light-sheppard-kingston')
    const krProp = world.props.find((p) => p.id === 'light-kingston-rylander')
    for (const tl of worldHandles.trafficLights) {
      const matched = tl.id.includes('kingston-rylander') ? krProp : skProp
      const state = matched?.lightState ?? 'green'
      tl.redMat.color.setHex(state === 'red' ? 0xff2b2b : 0x3b0a0a)
      tl.amberMat.color.setHex(state === 'amber' ? 0xfbbf24 : 0x3b1a03)
      tl.greenMat.color.setHex(state === 'green' ? 0x22c55e : 0x052e16)
    }

    // 4. Authentic Pulled-Back Tesla v12 FSD Camera (Compact hero Tesla + full multi-lane traffic view!)
    const fwdX = -Math.sin(yawRad)
    const fwdZ = -Math.cos(yawRad)
    const rightX = Math.cos(yawRad)
    const rightZ = -Math.sin(yawRad)

    const isNarrow = camera.aspect < 0.85
    const desiredPos = new THREE.Vector3()
    const desiredLook = new THREE.Vector3()
    let targetFov = 38

    if (cameraStyle === 'driver') {
      desiredPos.set(px - rightX * 0.34 + fwdX * 0.45, py + 1.38, pz - rightZ * 0.34 + fwdZ * 0.45)
      desiredLook.set(px + fwdX * 36, py + 1.0, pz + fwdZ * 36)
      targetFov = isNarrow ? 60 : 52
    } else if (frame.activeManeuver) {
      // Steady, elevated street-aligned examiner camera during Parallel Park & 3-Point Turn!
      // Prevents dizzy 180° camera whipping and shows BOTH curbs, target car, wheels & blinkers clearly!
      const [rcx, rcz] = lngLatToWorldXZ(frame.roadCenterPosition)
      const streetBrg = (((frame.bearing - frame.activeManeuver.yawOffsetDeg) % 360) + 360) % 360
      const streetYawRad = -(streetBrg * Math.PI) / 180
      const sfwdX = -Math.sin(streetYawRad)
      const sfwdZ = -Math.cos(streetYawRad)
      const dist = isNarrow ? 17.5 : 15.8
      const height = isNarrow ? 10.6 : 9.4
      desiredPos.set(rcx - sfwdX * dist, py + height, rcz - sfwdZ * dist)
      desiredLook.set(rcx + sfwdX * 1.8, py + 0.3, rcz + sfwdZ * 1.8)
      targetFov = isNarrow ? 44 : 40
    } else {
      // Exact Tesla FSD proportions: hero Tesla is crisp & compact (~18% width) showing all lanes + cars around you!
      const dist = isNarrow ? 14.4 : 13.5
      const height = isNarrow ? 6.8 : 6.4
      desiredPos.set(px - fwdX * dist, py + height, pz - fwdZ * dist)
      desiredLook.set(px + fwdX * 18.5, py + 0.1, pz + fwdZ * 18.5)
      targetFov = isNarrow ? 42 : 38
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
      const rate = cameraStyle === 'driver' ? 14 : 8.5
      const smooth = 1 - Math.exp(-rate * Math.max(0.008, Math.min(0.1, deltaSec)))
      cameraPos.lerp(desiredPos, smooth)
      cameraLook.lerp(desiredLook, smooth)
    }

    camera.position.copy(cameraPos)
    camera.lookAt(cameraLook)
    renderer.render(scene, camera)

    if (isSoftwareWebGL) {
      nextAllowedRenderMs = performance.now() + 140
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
    if (vehicleId === 'coupe' || vehicleId === 'hatchback') ensureCoupeLoaded()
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
