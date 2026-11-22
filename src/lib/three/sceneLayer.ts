import maplibregl from 'maplibre-gl'
import * as THREE from 'three'
import type { CoordTuple, MapTheme } from '$lib/domain/schema'
import type { SimFrame } from '$lib/engine/simulation'
import type {
  PedestrianActor,
  StreetProp,
  TrafficActor,
  TrafficVehicleKind,
  WorldSnapshot,
} from '$lib/engine/traffic'

interface VehicleMeshRig {
  readonly root: THREE.Group
  readonly frontLeftPivot: THREE.Group
  readonly frontRightPivot: THREE.Group
  readonly wheelMeshes: THREE.Object3D[]
  readonly brakeGroup: THREE.Group
  readonly reverseGroup: THREE.Group
  readonly leftSigGroup: THREE.Group
  readonly rightSigGroup: THREE.Group
  readonly headlightCones: THREE.Group
}

interface PedestrianMeshRig {
  readonly root: THREE.Group
  readonly leftLeg: THREE.Mesh
  readonly rightLeg: THREE.Mesh
  readonly leftArm: THREE.Mesh
  readonly rightArm: THREE.Mesh
}

interface TrafficLightRig {
  readonly root: THREE.Group
  readonly redMat: THREE.MeshBasicMaterial
  readonly amberMat: THREE.MeshBasicMaterial
  readonly greenMat: THREE.MeshBasicMaterial
}

function makeRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string,
): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2)
    grad.addColorStop(0, innerColor)
    grad.addColorStop(0.55, midColor)
    grad.addColorStop(1, outerColor)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function makeHeadlightBeamTexture(): THREE.CanvasTexture {
  const w = 128
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, h, 0, 0)
    grad.addColorStop(0, 'rgba(255, 252, 224, 0.72)')
    grad.addColorStop(0.45, 'rgba(254, 243, 199, 0.24)')
    grad.addColorStop(1, 'rgba(254, 243, 199, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(w * 0.34, h)
    ctx.lineTo(w * 0.66, h)
    ctx.lineTo(w * 0.98, 0)
    ctx.lineTo(w * 0.02, 0)
    ctx.closePath()
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Generate a crisp studio sky-to-horizon reflection environment map via PMREM
 * so metallic clearcoat paint, alloy rims, and glass windshields reflect real sky light!
 */
function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0, '#38bdf8') // crisp zenith sky
    grad.addColorStop(0.38, '#e0f2fe') // bright sky band
    grad.addColorStop(0.49, '#ffffff') // bright studio horizon reflection strip
    grad.addColorStop(0.55, '#94a3b8') // horizon
    grad.addColorStop(1, '#334155') // asphalt ground bounce
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 128)

    // Soft sun specular hotspot
    const sun = ctx.createRadialGradient(180, 32, 2, 180, 32, 34)
    sun.addColorStop(0, 'rgba(255, 255, 255, 1)')
    sun.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = sun
    ctx.fillRect(140, 0, 80, 70)
  }
  const equirect = new THREE.CanvasTexture(canvas)
  equirect.mapping = THREE.EquirectangularReflectionMapping
  equirect.colorSpace = THREE.SRGBColorSpace
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envRT = pmrem.fromEquirectangular(equirect)
  equirect.dispose()
  pmrem.dispose()
  return envRT.texture
}

/**
 * Build a showroom-grade 3D sculpted vehicle in metric local coordinates:
 * +Y = forward (North when bearing=0), +X = right (East), +Z = up.
 */
function build3DVehicle(
  kind: TrafficVehicleKind,
  bodyColorHex: number,
  shadowTex: THREE.CanvasTexture,
  brakeGlowTex: THREE.CanvasTexture,
  beamTex: THREE.CanvasTexture,
  isPlayer: boolean,
): VehicleMeshRig {
  const root = new THREE.Group()
  const wheelMeshes: THREE.Object3D[] = []

  const isBus = kind === 'ttc-bus'
  const isSuv = kind === 'suv'
  const isHatch = kind === 'hatchback'

  // Slightly heroic +8% visual presence on player sedan so every body curve & wheel pops at 8cm aerial zoom
  const scaleBoost = isPlayer ? 1.08 : 1.0
  const length = (isBus ? 12.2 : isSuv ? 4.8 : isHatch ? 4.25 : 4.72) * scaleBoost
  const width = (isBus ? 2.55 : isSuv ? 1.98 : 1.88) * scaleBoost
  const bodyH = (isBus ? 2.9 : isSuv ? 0.82 : 0.64) * scaleBoost
  const wheelRadius = (isBus ? 0.52 : isSuv ? 0.39 : 0.35) * scaleBoost
  const wheelWidth = (isBus ? 0.32 : 0.25) * scaleBoost

  // 1. Soft Ground Contact Shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: isPlayer ? 0.88 : 0.76,
  })
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.55, length * 1.28),
    shadowMat,
  )
  shadowPlane.position.set(0, 0, 0.04)
  root.add(shadowPlane)

  // Showroom Automotive Clearcoat Paint Material (low metalness for pearl white so it gleams bright white, never grey!)
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColorHex,
    metalness: isPlayer ? 0.14 : isBus ? 0.12 : 0.35,
    roughness: isPlayer ? 0.16 : isBus ? 0.36 : 0.24,
    clearcoat: isBus ? 0.45 : 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.9,
  })

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.4,
    roughness: 0.55,
  })
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.92,
    roughness: 0.12,
  })
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.2,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
  })
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.9,
    metalness: 0.05,
  })

  if (isBus) {
    // Iconic Toronto TTC Transit Bus (Crisp Red & White Livery + Glowing Route Headsign)
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(width, length, bodyH), bodyMat)
    mainBody.position.set(0, 0, wheelRadius + bodyH / 2 - 0.1)
    root.add(mainBody)

    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.7,
    })
    const roofBand = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.04, length - 0.1, 0.58),
      whiteMat,
    )
    roofBand.position.set(0, 0, wheelRadius + bodyH - 0.28)
    root.add(roofBand)

    const blackStripe = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, length - 0.12, 0.18),
      trimMat,
    )
    blackStripe.position.set(0, 0, wheelRadius + bodyH * 0.4)
    root.add(blackStripe)

    const windows = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, length - 0.55, 1.08),
      glassMat,
    )
    windows.position.set(0, 0.12, wheelRadius + bodyH * 0.65)
    root.add(windows)

    // Amber LED TTC Headsign ("86 SCARBOROUGH")
    const headsign = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.68, 0.1, 0.26),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    )
    headsign.position.set(0, length / 2 + 0.03, wheelRadius + bodyH - 0.25)
    root.add(headsign)

    for (const yOff of [-2.8, 1.4]) {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.3), whiteMat)
      hvac.position.set(0, yOff, wheelRadius + bodyH + 0.06)
      root.add(hvac)
    }
  } else {
    // 2. Sculpted Multi-Part Modern Touring Sedan (Sleek Lower Body + Tapered Hood + Curved Fastback Greenhouse)
    const halfL = length / 2
    const lowerProfile = new THREE.Shape()
    lowerProfile.moveTo(-halfL + 0.05, 0.14)
    lowerProfile.quadraticCurveTo(-halfL, bodyH * 0.65, -halfL + 0.16, bodyH + 0.06) // rounded rear bumper
    lowerProfile.lineTo(-halfL + 0.88, bodyH + 0.14) // sculpted trunk lid
    lowerProfile.lineTo(halfL - 1.05, bodyH + 0.1) // beltline
    lowerProfile.quadraticCurveTo(halfL - 0.25, bodyH * 0.92, halfL, bodyH * 0.45) // sleek tapered hood
    lowerProfile.quadraticCurveTo(halfL + 0.02, 0.16, halfL - 0.16, 0.08) // rounded front bumper
    lowerProfile.lineTo(-halfL + 0.16, 0.08)
    lowerProfile.closePath()

    const lowerGeo = new THREE.ExtrudeGeometry(lowerProfile, {
      depth: width - 0.2,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.09,
      bevelSegments: 4,
    })
    lowerGeo.center()
    lowerGeo.rotateX(Math.PI / 2)
    lowerGeo.rotateZ(Math.PI / 2)
    const lowerMesh = new THREE.Mesh(lowerGeo, bodyMat)
    lowerMesh.position.set(0, 0, wheelRadius + bodyH * 0.42)
    root.add(lowerMesh)

    // 3. Tapered Sculpted Greenhouse (Narrower than lower body for authentic automotive shoulders!)
    const cabinW = width * 0.78
    const cabinProfile = new THREE.Shape()
    const cBack = isSuv ? -halfL + 0.35 : -halfL + 0.82
    const cFront = halfL - 1.1
    const cH = isSuv ? 0.64 * scaleBoost : 0.54 * scaleBoost
    cabinProfile.moveTo(cBack, 0)
    cabinProfile.lineTo(cBack + (isSuv ? 0.35 : 0.72), cH) // sleek sloped rear fastback glass
    cabinProfile.lineTo(cFront - 0.86, cH) // curved roofline
    cabinProfile.lineTo(cFront, 0) // raked front windshield
    cabinProfile.closePath()

    const glassGeo = new THREE.ExtrudeGeometry(cabinProfile, {
      depth: cabinW - 0.12,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 3,
    })
    glassGeo.center()
    glassGeo.rotateX(Math.PI / 2)
    glassGeo.rotateZ(Math.PI / 2)
    const glassMesh = new THREE.Mesh(glassGeo, glassMat)
    glassMesh.position.set(0, isSuv ? -0.18 : -0.14, wheelRadius + bodyH + cH * 0.4)
    root.add(glassMesh)

    // Sculpted Pearl-White Roof Panel sitting flush atop the greenhouse
    const roofLen = cFront - 0.86 - (cBack + (isSuv ? 0.35 : 0.72)) + 0.1
    const roofCenterY = (cFront - 0.86 + (cBack + (isSuv ? 0.35 : 0.72))) / 2
    const roofGeo = new THREE.BoxGeometry(cabinW - 0.04, Math.max(0.8, roofLen), 0.07)
    const roofMesh = new THREE.Mesh(roofGeo, bodyMat)
    roofMesh.position.set(0, roofCenterY, wheelRadius + bodyH + cH * 0.94)
    root.add(roofMesh)

    // Dark Panoramic Sunroof inset on Player Car
    if (isPlayer) {
      const sunroof = new THREE.Mesh(
        new THREE.BoxGeometry(cabinW * 0.72, Math.max(0.5, roofLen * 0.58), 0.04),
        glassMat,
      )
      sunroof.position.set(0, roofCenterY + 0.08, wheelRadius + bodyH + cH * 0.98)
      root.add(sunroof)
    }

    // Front Grille + Chrome Accent Bar + Rear Diffuser & Twin Exhaust Tips
    const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.56, 0.12, 0.24), trimMat)
    grille.position.set(0, halfL - 0.01, wheelRadius + 0.15)
    root.add(grille)

    const emblemBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.44, 0.14, 0.045), chromeMat)
    emblemBar.position.set(0, halfL + 0.01, wheelRadius + 0.23)
    root.add(emblemBar)

    const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.68, 0.1, 0.16), trimMat)
    rearDiffuser.position.set(0, -halfL + 0.01, wheelRadius - 0.02)
    root.add(rearDiffuser)

    for (const side of [-1, 1]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10), chromeMat)
      exhaust.position.set(side * (width * 0.26), -halfL - 0.03, wheelRadius - 0.02)
      root.add(exhaust)
    }

    // Rear License Plate (Ontario white plate silhouette)
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.05, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
    )
    plate.position.set(0, -halfL - 0.02, wheelRadius + 0.22)
    root.add(plate)

    // Sculpted Side Mirrors
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.11), bodyMat)
      mirror.position.set(side * (width / 2 + 0.08), 0.52 * scaleBoost, wheelRadius + bodyH + 0.12)
      root.add(mirror)
    }
  }

  // 4 Real 3D Rubber Tires + Bright Alloy Rims (Front wheels mounted on real steering pivots)
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 20)
  wheelGeo.rotateZ(Math.PI / 2)
  const rimGeo = new THREE.CylinderGeometry(
    wheelRadius * 0.6,
    wheelRadius * 0.6,
    wheelWidth + 0.025,
    12,
  )
  rimGeo.rotateZ(Math.PI / 2)

  function makeWheel(): THREE.Group {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(wheelGeo, tireMat))
    g.add(new THREE.Mesh(rimGeo, chromeMat))
    wheelMeshes.push(g)
    return g
  }

  const frontY = length * (isBus ? 0.34 : 0.31)
  const rearY = -length * (isBus ? 0.33 : 0.31)
  const wheelX = width / 2 - 0.06

  const frontLeftPivot = new THREE.Group()
  frontLeftPivot.position.set(-wheelX, frontY, wheelRadius)
  frontLeftPivot.add(makeWheel())
  root.add(frontLeftPivot)

  const frontRightPivot = new THREE.Group()
  frontRightPivot.position.set(wheelX, frontY, wheelRadius)
  frontRightPivot.add(makeWheel())
  root.add(frontRightPivot)

  const rearLeft = makeWheel()
  rearLeft.position.set(-wheelX, rearY, wheelRadius)
  root.add(rearLeft)

  const rearRight = makeWheel()
  rearRight.position.set(wheelX, rearY, wheelRadius)
  root.add(rearRight)

  // Swept LED DRL Headlights + Volumetric Forward Beams
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.14), headlightMat)
    hl.position.set(side * (width * 0.33), length / 2 + 0.01, wheelRadius + 0.28)
    root.add(hl)
  }

  const headlightCones = new THREE.Group()
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: isPlayer ? 0.55 : 0.28,
  })
  for (const side of [-1, 1]) {
    const cone = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 7.2), beamMat)
    cone.position.set(side * (width * 0.28), length / 2 + 3.6, 0.09)
    headlightCones.add(cone)
  }
  root.add(headlightCones)

  // Sleek Wraparound Rear LED Taillight Signature
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x991b1b })
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.13), tailMat)
    tl.position.set(side * (width * 0.33), -length / 2 - 0.01, wheelRadius + 0.34)
    root.add(tl)
  }

  // Active Bright Red LED Brake Bar + Soft Radial Pavement Wash (NO pink box!)
  const brakeGroup = new THREE.Group()
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b })
  for (const side of [-1, 1]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.16), brakeMat)
    bl.position.set(side * (width * 0.33), -length / 2 - 0.03, wheelRadius + 0.34)
    brakeGroup.add(bl)
  }
  // Center high-mount 3rd brake light strip
  if (!isBus) {
    const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.06), brakeMat)
    thirdBrake.position.set(0, -length / 2 + 0.85, wheelRadius + bodyH + 0.45)
    brakeGroup.add(thirdBrake)
  }
  const brakeGlowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.9, 2.8),
    new THREE.MeshBasicMaterial({
      map: brakeGlowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.72,
    }),
  )
  brakeGlowPlane.position.set(0, -length / 2 - 0.7, 0.07)
  brakeGroup.add(brakeGlowPlane)
  brakeGroup.visible = false
  root.add(brakeGroup)

  // White Reverse Lights
  const reverseGroup = new THREE.Group()
  const revMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
  for (const side of [-1, 1]) {
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.11), revMat)
    rl.position.set(side * 0.25, -length / 2 - 0.03, wheelRadius + 0.31)
    reverseGroup.add(rl)
  }
  reverseGroup.visible = false
  root.add(reverseGroup)

  // Blinking Amber Turn Signals (Front + Side Mirror Repeater + Rear)
  const sigMat = new THREE.MeshBasicMaterial({ color: 0xffb703 })
  const sigHaloMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  })
  const makeSigSide = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group()
    for (const y of [length / 2 + 0.02, -length / 2 - 0.02]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), sigMat)
      bulb.position.set(side * (width * 0.43), y, wheelRadius + 0.32)
      g.add(bulb)
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), sigHaloMat)
      halo.position.copy(bulb.position)
      g.add(halo)
    }
    if (!isBus) {
      const mir = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), sigMat)
      mir.position.set(side * (width / 2 + 0.16), 0.52 * scaleBoost, wheelRadius + bodyH + 0.14)
      g.add(mir)
    }
    g.visible = false
    return g
  }
  const leftSigGroup = makeSigSide(-1)
  const rightSigGroup = makeSigSide(1)
  root.add(leftSigGroup)
  root.add(rightSigGroup)

  return {
    root,
    frontLeftPivot,
    frontRightPivot,
    wheelMeshes,
    brakeGroup,
    reverseGroup,
    leftSigGroup,
    rightSigGroup,
    headlightCones,
  }
}

function build3DPedestrian(
  shirtColorHex: number,
  shadowTex: THREE.CanvasTexture,
): PedestrianMeshRig {
  const root = new THREE.Group()

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  )
  shadow.position.set(0, 0, 0.04)
  root.add(shadow)

  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColorHex, roughness: 0.6 })
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.55 })

  const legGeo = new THREE.BoxGeometry(0.18, 0.2, 0.78)
  const leftLeg = new THREE.Mesh(legGeo, pantsMat)
  leftLeg.position.set(-0.12, 0, 0.39)
  root.add(leftLeg)

  const rightLeg = new THREE.Mesh(legGeo, pantsMat)
  rightLeg.position.set(0.12, 0, 0.39)
  root.add(rightLeg)

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.28, 0.68), shirtMat)
  torso.position.set(0, 0, 1.12)
  root.add(torso)

  const armGeo = new THREE.BoxGeometry(0.14, 0.16, 0.56)
  const leftArm = new THREE.Mesh(armGeo, shirtMat)
  leftArm.position.set(-0.34, 0, 1.1)
  root.add(leftArm)

  const rightArm = new THREE.Mesh(armGeo, shirtMat)
  rightArm.position.set(0.34, 0, 1.1)
  root.add(rightArm)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 14), skinMat)
  head.position.set(0, 0, 1.66)
  root.add(head)

  return { root, leftLeg, rightLeg, leftArm, rightArm }
}

function build3DStopSign(): THREE.Group {
  const g = new THREE.Group()
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 2.6, 8),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 }),
  )
  pole.rotation.x = Math.PI / 2
  pole.position.set(0, 0, 1.3)
  g.add(pole)

  const sign = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.5, 0.06, 8),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32 }),
  )
  sign.position.set(0, 0, 2.65)
  g.add(sign)
  return g
}

function build3DTrafficLight(): TrafficLightRig {
  const root = new THREE.Group()
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.65,
    roughness: 0.35,
  })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 5.2, 10), poleMat)
  pole.rotation.x = Math.PI / 2
  pole.position.set(0, 0, 2.6)
  root.add(pole)

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.42, 1.35),
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 }),
  )
  box.position.set(0, 0, 4.8)
  root.add(box)

  const redMat = new THREE.MeshBasicMaterial({ color: 0x450a0a })
  const amberMat = new THREE.MeshBasicMaterial({ color: 0x451a03 })
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e })

  const lensGeo = new THREE.SphereGeometry(0.14, 10, 10)
  const red = new THREE.Mesh(lensGeo, redMat)
  red.position.set(0, -0.22, 5.18)
  root.add(red)
  const amber = new THREE.Mesh(lensGeo, amberMat)
  amber.position.set(0, -0.22, 4.8)
  root.add(amber)
  const green = new THREE.Mesh(lensGeo, greenMat)
  green.position.set(0, -0.22, 4.42)
  root.add(green)

  return { root, redMat, amberMat, greenMat }
}

export interface ThreeSceneController {
  readonly layer: maplibregl.CustomLayerInterface
  readonly update: (
    frame: SimFrame,
    world: WorldSnapshot,
    theme: MapTheme,
    smoothedBearing: number,
  ) => void
  readonly dispose: () => void
}

export function createPortUnion3DLayer(originCoord: CoordTuple): ThreeSceneController {
  const originMerc = maplibregl.MercatorCoordinate.fromLngLat([originCoord[0], originCoord[1]], 0)
  const meterScale = originMerc.meterInMercatorCoordinateUnits()

  const camera = new THREE.Camera()
  const scene = new THREE.Scene()

  // Warm Natural Toronto Daylight + Sky Hemisphere Lighting
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x475569, 1.8)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 2.2)
  sunLight.position.set(45, -35, 90)
  scene.add(sunLight)

  const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.95)
  fillLight.position.set(-55, 45, 50)
  scene.add(fillLight)

  const shadowTex = makeRadialGlowTexture(
    'rgba(2, 6, 23, 0.78)',
    'rgba(2, 6, 23, 0.42)',
    'rgba(2, 6, 23, 0)',
  )
  const brakeGlowTex = makeRadialGlowTexture(
    'rgba(239, 68, 68, 0.85)',
    'rgba(220, 38, 38, 0.34)',
    'rgba(220, 38, 38, 0)',
  )
  const beamTex = makeHeadlightBeamTexture()

  // Player's Showroom Pearl-White 3D Touring Sedan
  const playerRig = build3DVehicle('sedan', 0xffffff, shadowTex, brakeGlowTex, beamTex, true)
  scene.add(playerRig.root)

  const trafficRigs = new Map<string, VehicleMeshRig>()
  const pedRigs = new Map<string, PedestrianMeshRig>()
  const propMeshes = new Map<string, THREE.Group>()
  const lightRigs = new Map<string, TrafficLightRig>()

  let renderer: THREE.WebGLRenderer | null = null
  let envMapTex: THREE.Texture | null = null
  let mapRef: maplibregl.Map | null = null
  let wheelSpinRad = 0

  function lngLatToMeters(coord: CoordTuple): [number, number] {
    const mc = maplibregl.MercatorCoordinate.fromLngLat([coord[0], coord[1]], 0)
    const dx = (mc.x - originMerc.x) / meterScale
    const dy = -(mc.y - originMerc.y) / meterScale
    return [dx, dy]
  }

  function bearingToZRot(bearingDeg: number): number {
    return -(bearingDeg * Math.PI) / 180
  }

  const layer: maplibregl.CustomLayerInterface = {
    id: 'port-union-3d-world',
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      mapRef = map
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      })
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.15
      envMapTex = createStudioEnvMap(renderer)
      scene.environment = envMapTex
    },
    render(_gl, options) {
      if (!renderer) return
      const matrixArr = (options as { defaultProjectionData?: { mainMatrix?: ArrayLike<number> } })
        .defaultProjectionData?.mainMatrix
      if (!matrixArr) return

      const modelMatrix = new THREE.Matrix4()
        .makeTranslation(originMerc.x, originMerc.y, originMerc.z ?? 0)
        .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))

      const projMatrix = new THREE.Matrix4().fromArray(Array.from(matrixArr))
      camera.projectionMatrix = projMatrix.multiply(modelMatrix)

      renderer.resetState()
      renderer.render(scene, camera)
      mapRef?.triggerRepaint()
    },
  }

  function update(frame: SimFrame, world: WorldSnapshot, theme: MapTheme, smoothedBearing: number) {
    const isNight = theme === 'night'
    hemiLight.intensity = isNight ? 0.65 : 1.85
    sunLight.intensity = isNight ? 0.7 : 2.25
    fillLight.intensity = isNight ? 0.45 : 0.95

    const [px, py] = lngLatToMeters(frame.position)
    playerRig.root.position.set(px, py, 0)
    playerRig.root.rotation.z = bearingToZRot(smoothedBearing)

    const steerRad = -(frame.wheelSteerDeg * Math.PI) / 180
    playerRig.frontLeftPivot.rotation.z = steerRad
    playerRig.frontRightPivot.rotation.z = steerRad

    if (frame.speedKmh > 0.5) {
      wheelSpinRad -= (frame.speedKmh / 3.6) * 0.05
      for (const w of playerRig.wheelMeshes) {
        w.rotation.x = wheelSpinRad
      }
    }

    const blinkOn = Math.floor(performance.now() / 340) % 2 === 0
    playerRig.brakeGroup.visible = frame.isBraking || frame.gear === 'P'
    playerRig.reverseGroup.visible = frame.gear === 'R'
    playerRig.leftSigGroup.visible =
      blinkOn && (frame.signal === 'left' || frame.signal === 'hazard')
    playerRig.rightSigGroup.visible =
      blinkOn && (frame.signal === 'right' || frame.signal === 'hazard')
    playerRig.headlightCones.visible = isNight || theme === 'satellite'

    const activeTrafficIds = new Set<string>()
    for (const actor of world.traffic as readonly TrafficActor[]) {
      activeTrafficIds.add(actor.id)
      let rig = trafficRigs.get(actor.id)
      if (!rig) {
        rig = build3DVehicle(actor.kind, actor.colorHex, shadowTex, brakeGlowTex, beamTex, false)
        trafficRigs.set(actor.id, rig)
        scene.add(rig.root)
      }
      const [tx, ty] = lngLatToMeters(actor.position)
      rig.root.position.set(tx, ty, 0)
      rig.root.rotation.z = bearingToZRot(actor.bearing)
      rig.brakeGroup.visible = actor.isBraking
      rig.headlightCones.visible = !actor.isParked && isNight
    }
    for (const [id, rig] of trafficRigs) {
      if (!activeTrafficIds.has(id)) {
        scene.remove(rig.root)
        trafficRigs.delete(id)
      }
    }

    for (const ped of world.pedestrians as readonly PedestrianActor[]) {
      let rig = pedRigs.get(ped.id)
      if (!rig) {
        rig = build3DPedestrian(ped.shirtColorHex, shadowTex)
        pedRigs.set(ped.id, rig)
        scene.add(rig.root)
      }
      const [gx, gy] = lngLatToMeters(ped.position)
      rig.root.position.set(gx, gy, 0)
      rig.root.rotation.z = bearingToZRot(ped.bearing)
      const swing = ped.isCrossing ? Math.sin(ped.walkPhase) * 0.48 : 0
      rig.leftLeg.rotation.x = swing
      rig.rightLeg.rotation.x = -swing
      rig.leftArm.rotation.x = -swing * 0.78
      rig.rightArm.rotation.x = swing * 0.78
    }

    for (const prop of world.props as readonly StreetProp[]) {
      if (prop.kind === 'stop-sign') {
        let mesh = propMeshes.get(prop.id)
        if (!mesh) {
          mesh = build3DStopSign()
          propMeshes.set(prop.id, mesh)
          scene.add(mesh)
        }
        const [sx, sy] = lngLatToMeters(prop.position)
        mesh.position.set(sx, sy, 0)
        mesh.rotation.z = bearingToZRot(prop.bearing)
      } else {
        let rig = lightRigs.get(prop.id)
        if (!rig) {
          rig = build3DTrafficLight()
          lightRigs.set(prop.id, rig)
          scene.add(rig.root)
        }
        const [lx, ly] = lngLatToMeters(prop.position)
        rig.root.position.set(lx, ly, 0)
        rig.root.rotation.z = bearingToZRot(prop.bearing)
        rig.redMat.color.setHex(prop.lightState === 'red' ? 0xff2b2b : 0x3b0a0a)
        rig.amberMat.color.setHex(prop.lightState === 'amber' ? 0xfbbf24 : 0x3b1a03)
        rig.greenMat.color.setHex(prop.lightState === 'green' ? 0x22c55e : 0x052e16)
      }
    }
  }

  function dispose() {
    shadowTex.dispose()
    brakeGlowTex.dispose()
    beamTex.dispose()
    envMapTex?.dispose()
    renderer?.dispose()
    renderer = null
    mapRef = null
  }

  return { layer, update, dispose }
}
