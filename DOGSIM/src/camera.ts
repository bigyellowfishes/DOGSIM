import { engine, Entity, MainCamera, Transform, UiCanvasInformation, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import {
  CAM_ELEVATION_DEG,
  CAM_ORBIT_RADIUS,
  CAM_YAW_DEG,
  FLOOR_Y,
  ROOM_MIN,
  ROOM_TURN_SECONDS,
  ZOOM_BLEND_SECONDS,
  ZOOM_DEFAULT,
  ZOOM_FOVS
} from './config'
import { PARK_Y } from './park'

/** Seconds the camera takes to glide up to the park, or back down to a room. */
export const PARK_FLY_SECONDS = 1.8
/** Horizontal distance from the middle of the park (keeps the camera inside the parcel). */
const PARK_CAM_RADIUS = 7.2
const PARK_FOCUS = Vector3.create(8, PARK_Y + 0.15, 8)
/** The park is 2 x 2 rooms, so its lenses are wider to fit it all in. */
const PARK_FOVS = ZOOM_FOVS.map((f) => (2 * Math.atan(1.6 * Math.tan((f * Math.PI) / 360)) * 180) / Math.PI)

// Room frame vs world
// -------------------
// Every room is built (and all game logic runs) in the same "room frame": a 3.2 m square from
// ROOM_MIN to ROOM_MAX on x and z. In the world, the four rooms sit round a shared building centre,
// each turned a quarter turn from the last, with their open front edges touching their neighbours.
// Room k is the room frame turned by 90 * k degrees about BUILDING_CENTRE, with the room frame's
// (ROOM_MIN, ROOM_MIN) corner pinned to the centre.
//
// The camera is worked out in the room frame too, then turned by the same building angle. Moving to
// a neighbouring room just animates that angle by 90 degrees, which swings the camera round the
// centre of the building and brings the next room into view.

export const BUILDING_CENTRE = { x: 8, z: 8 }

/** Room-frame point -> world point, for a building angle in degrees. */
export function roomFrameToWorld(angleDeg: number, x: number, y: number, z: number) {
  const r = (angleDeg * Math.PI) / 180
  const lx = x - ROOM_MIN
  const lz = z - ROOM_MIN
  return Vector3.create(
    BUILDING_CENTRE.x + lx * Math.cos(r) + lz * Math.sin(r),
    y,
    BUILDING_CENTRE.z - lx * Math.sin(r) + lz * Math.cos(r)
  )
}

/** The point the camera orbits and looks at: the middle of the room, a little above the floor. */
const FOCUS = Vector3.create(8, FLOOR_Y + 0.45, 8)
let cameraPosition = Vector3.Zero() // in the room frame
let yaw = CAM_YAW_DEG
let targetYaw = CAM_YAW_DEG
let angle = 0 // building angle (degrees) currently shown
let turnFrom = 0
let turnTo = 0
let turnT = 1
let onTurned: (() => void) | null = null
let focusEntity: Entity

/**
 * One virtual camera per zoom level, all sharing the same spot. The explorer only reads a virtual
 * camera's field of view when it becomes active, so zooming switches to the camera with the wider
 * or narrower lens and lets the explorer blend between them.
 *
 * Zooming changes the lens rather than pulling the camera back: Decentraland switches a custom
 * camera off if it leaves the parcel.
 */
const cams: Entity[] = []
let zoomLevel = ZOOM_DEFAULT
// The same room views again, but blending in slowly: used when gliding back down from the park,
// then swapped for the normal ones (an identical view, so the swap is invisible).
const slowCams: Entity[] = []
const parkCams: Entity[] = []
let parkFocusEntity: Entity
let inPark = false
let landingTimer = 0
let parkCamPosition = Vector3.Zero()

function place() {
  const a = (yaw * Math.PI) / 180
  const height = CAM_ORBIT_RADIUS * Math.tan((CAM_ELEVATION_DEG * Math.PI) / 180)
  cameraPosition = Vector3.create(
    FOCUS.x + Math.cos(a) * CAM_ORBIT_RADIUS,
    FOCUS.y + height,
    FOCUS.z + Math.sin(a) * CAM_ORBIT_RADIUS
  )
  const worldCam = roomFrameToWorld(angle, cameraPosition.x, cameraPosition.y, cameraPosition.z)
  const worldFocus = roomFrameToWorld(angle, FOCUS.x, FOCUS.y, FOCUS.z)
  Transform.getMutable(focusEntity).position = worldFocus
  const rotation = Quaternion.fromLookAt(worldCam, worldFocus)
  for (const cam of cams.concat(slowCams)) {
    const t = Transform.getMutable(cam)
    t.position = worldCam
    t.rotation = rotation
  }

  // The park view looks the same way round as the room view, from further back and higher up.
  const r = (angle * Math.PI) / 180
  const dx = Math.cos(a) * Math.cos(r) + Math.sin(a) * Math.sin(r)
  const dz = -Math.cos(a) * Math.sin(r) + Math.sin(a) * Math.cos(r)
  const parkHeight = PARK_CAM_RADIUS * Math.tan((CAM_ELEVATION_DEG * Math.PI) / 180)
  parkCamPosition = Vector3.create(
    PARK_FOCUS.x + dx * PARK_CAM_RADIUS,
    PARK_FOCUS.y + parkHeight,
    PARK_FOCUS.z + dz * PARK_CAM_RADIUS
  )
  const parkRotation = Quaternion.fromLookAt(parkCamPosition, PARK_FOCUS)
  for (const cam of parkCams) {
    const t = Transform.getMutable(cam)
    t.position = parkCamPosition
    t.rotation = parkRotation
  }
}

function activate(level: number) {
  const set = inPark ? parkCams : landingTimer > 0 ? slowCams : cams
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: set[level] })
}

/** Glide up to the park. */
export function flyToPark() {
  inPark = true
  landingTimer = 0
  activate(zoomLevel)
}

/** Glide back down to the current room. */
export function flyToRoom() {
  inPark = false
  landingTimer = PARK_FLY_SECONDS
  activate(zoomLevel)
}

export function isInParkView() {
  return inPark
}

/** Replaces the normal avatar camera with an isometric camera that orbits the room. */
export function setupCamera() {
  focusEntity = engine.addEntity()
  Transform.create(focusEntity)

  parkFocusEntity = engine.addEntity()
  Transform.create(parkFocusEntity, { position: PARK_FOCUS })
  const makeCam = (fov: number, look: Entity, blend: number) => {
    const cam = engine.addEntity()
    Transform.create(cam)
    VirtualCamera.create(cam, {
      lookAtEntity: look,
      fov,
      defaultTransition: { transitionMode: VirtualCamera.Transition.Time(blend) }
    })
    return cam
  }
  ZOOM_FOVS.forEach((fov, i) => {
    cams.push(makeCam(fov, focusEntity, ZOOM_BLEND_SECONDS))
    slowCams.push(makeCam(fov, focusEntity, PARK_FLY_SECONDS))
    parkCams.push(makeCam(PARK_FOVS[i], parkFocusEntity, inParkBlend()))
  })
  place()
  activate(zoomLevel)

  engine.addSystem((dt: number) => {
    let changed = false
    if (landingTimer > 0) {
      landingTimer -= dt
      if (landingTimer <= 0) activate(zoomLevel)
    }
    const diff = targetYaw - yaw
    if (Math.abs(diff) > 0.01) {
      yaw += diff * Math.min(1, dt * 10)
      changed = true
    }
    if (turnT < 1) {
      turnT = Math.min(1, turnT + dt / ROOM_TURN_SECONDS)
      const e = turnT * turnT * (3 - 2 * turnT)
      angle = turnFrom + (turnTo - turnFrom) * e
      changed = true
      if (turnT >= 1 && onTurned) {
        const done = onTurned
        onTurned = null
        done()
      }
    }
    if (changed) place()
  })
}

/**
 * Swings the camera a quarter turn round the building to the neighbouring room.
 * dir = +1 for the room on the right, -1 for the room on the left.
 */
export function turnToNeighbour(dir: number, done: () => void) {
  turnFrom = angle
  turnTo = angle + dir * 90
  turnT = 0
  onTurned = done
}

export function isTurning() {
  return turnT < 1
}

/** Park cameras blend in slowly (that's the glide up). */
function inParkBlend() {
  return PARK_FLY_SECONDS
}

/** A world direction (such as the pointer ray) turned into the room frame (the park uses world). */
export function worldDirToRoomFrame(d: { x: number; y: number; z: number }) {
  if (inPark) return { x: d.x, y: d.y, z: d.z }
  const r = (angle * Math.PI) / 180
  return { x: d.x * Math.cos(r) - d.z * Math.sin(r), y: d.y, z: d.x * Math.sin(r) + d.z * Math.cos(r) }
}

/** Spins the view around the room. Any angle, no limits. */
export function rotateView(degrees: number) {
  if (Number.isFinite(degrees)) targetYaw += degrees
}

/** +1 zooms out one level, -1 zooms in one level. */
export function zoomView(steps: number) {
  const next = Math.min(cams.length - 1, Math.max(0, zoomLevel + Math.round(steps)))
  if (next === zoomLevel) return
  zoomLevel = next
  activate(zoomLevel)
}

/** Camera position in the room frame (or in the world, while in the park). */
export function getCameraPosition(): Vector3 {
  return inPark ? parkCamPosition : cameraPosition
}

/** Direction the camera sits in, seen from the room (degrees around the vertical axis). */
export function getCameraYawDeg(): number {
  return yaw
}

/**
 * Where a room-frame point appears on screen, as fractions of the screen (0..1 from the left and
 * from the top), or null if it is behind the camera. Used to float menus over things in the room.
 */
export function worldToScreen(x: number, y: number, z: number): { x: number; y: number } | null {
  const camPos = inPark ? parkCamPosition : cameraPosition
  const focus = inPark ? PARK_FOCUS : FOCUS
  const fx = focus.x - camPos.x
  const fy = focus.y - camPos.y
  const fz = focus.z - camPos.z
  const fl = Math.sqrt(fx * fx + fy * fy + fz * fz)
  const f = { x: fx / fl, y: fy / fl, z: fz / fl }
  // right = up x forward, camUp = forward x right
  const rl = Math.sqrt(f.z * f.z + f.x * f.x)
  const r = { x: f.z / rl, y: 0, z: -f.x / rl }
  const u = { x: f.y * r.z - f.z * r.y, y: f.z * r.x - f.x * r.z, z: f.x * r.y - f.y * r.x }
  const px = x - camPos.x
  const py = y - camPos.y
  const pz = z - camPos.z
  const depth = px * f.x + py * f.y + pz * f.z
  if (depth <= 0.01) return null
  const canvas = UiCanvasInformation.getOrNull(engine.RootEntity)
  const aspect = canvas && canvas.height > 0 ? canvas.width / canvas.height : 16 / 9
  const t = Math.tan((((inPark ? PARK_FOVS : ZOOM_FOVS)[zoomLevel] / 2) * Math.PI) / 180)
  const nx = (px * r.x + py * r.y + pz * r.z) / (depth * t * aspect)
  const ny = (px * u.x + py * u.y + pz * u.z) / (depth * t)
  return { x: (nx + 1) / 2, y: (1 - ny) / 2 }
}
