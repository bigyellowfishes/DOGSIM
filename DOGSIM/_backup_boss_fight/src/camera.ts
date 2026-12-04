import { engine, Entity, MainCamera, Transform, VirtualCamera } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import {
  CAM_ELEVATION_DEG,
  CAM_FOV_DEG,
  CAM_ORBIT_RADIUS,
  CAM_START_YAW_DEG,
  MODEL_BASE_Y,
  MODEL_SCALE
} from './config'

/** The point the camera orbits and looks at: the middle of the model, three levels up. */
const FOCUS = Vector3.create(8, MODEL_BASE_Y + 3 * MODEL_SCALE, 8)
let cameraEntity: Entity
let yaw = CAM_START_YAW_DEG
let targetYaw = CAM_START_YAW_DEG
let cameraPosition = Vector3.Zero()

function place() {
  const a = (yaw * Math.PI) / 180
  const height = CAM_ORBIT_RADIUS * Math.tan((CAM_ELEVATION_DEG * Math.PI) / 180)
  cameraPosition = Vector3.create(
    FOCUS.x + Math.cos(a) * CAM_ORBIT_RADIUS,
    FOCUS.y + height,
    FOCUS.z + Math.sin(a) * CAM_ORBIT_RADIUS
  )
  const t = Transform.getMutable(cameraEntity)
  t.position = cameraPosition
  t.rotation = Quaternion.fromLookAt(cameraPosition, FOCUS)
}

/** Replaces the normal avatar camera with a fixed-angle camera that orbits the model. */
export function setupCamera() {
  const focus = engine.addEntity()
  Transform.create(focus, { position: FOCUS })

  cameraEntity = engine.addEntity()
  Transform.create(cameraEntity)
  VirtualCamera.create(cameraEntity, {
    lookAtEntity: focus,
    fov: CAM_FOV_DEG,
    defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0) }
  })
  place()
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: cameraEntity })

  engine.addSystem((dt: number) => {
    const diff = targetYaw - yaw
    if (Math.abs(diff) < 0.01) return
    yaw += diff * Math.min(1, dt * 14)
    place()
  })
}

/** Spins the view around the model. Any angle, no limits. */
export function rotateView(degrees: number) {
  if (Number.isFinite(degrees)) targetYaw += degrees
}

export function getCameraPosition(): Vector3 {
  return cameraPosition
}

/** Direction the camera sits in, seen from the model (degrees around the vertical axis). */
export function getCameraYawDeg(): number {
  return yaw
}
