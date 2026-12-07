import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { FLOOR_Y } from './config'
import type { Rect } from './room'

// Soft contact shadows. Phones draw the scene without real-time shadows or ambient occlusion, so
// furniture and characters float on a flat floor. A dark, soft-edged patch under each one puts
// them back on the ground; on desktop it sits under the real shadow and just deepens the contact.

const BLOB = 'assets/textures/shadow_blob.png'
const RECT = 'assets/textures/shadow_rect.png'

function shade(e: Entity, src: string, alpha: number) {
  Material.setPbrMaterial(e, {
    texture: Material.Texture.Common({ src }),
    albedoColor: Color4.create(0, 0, 0, alpha),
    emissiveColor: Color3.Black(),
    emissiveIntensity: 0,
    roughness: 1,
    metallic: 0,
    specularIntensity: 0,
    castShadows: false,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
}

function patch(parent: Entity | undefined, src: string, alpha: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { parent, rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: { x: 0, y: 0, z: 1 } })
  MeshRenderer.setPlane(e)
  shade(e, src, alpha)
  return e
}

/** How far a contact shadow spreads past the furniture's footprint, each side (metres). */
const SPREAD = 0.14
/** Just above the floor, under paw prints (+12 mm), above bath tiles (+8 mm). */
const LIFT = 0.01

/** One soft patch under each piece of furniture in a room (its obstacle footprints). */
export function furnitureShadows(root: Entity, obstacles: Rect[], alpha = 0.32) {
  for (const o of obstacles) {
    const w = o.x1 - o.x0
    const d = o.z1 - o.z0
    // thin rails and edges of the room do not need one
    if (w * d < 0.01) continue
    const e = patch(root, RECT, alpha)
    const t = Transform.getMutable(e)
    t.position = { x: (o.x0 + o.x1) / 2, y: FLOOR_Y + LIFT, z: (o.z0 + o.z1) / 2 }
    t.scale = { x: w + SPREAD * 2, y: d + SPREAD * 2, z: 1 }
  }
}

const followers = new Map<Entity, Entity>()

/**
 * A soft round shadow that follows a character. `key` is the character's root entity; `ground`
 * is the floor height under it and `height` how far its feet are above that (hops, jumps).
 * Pass size 0 to hide it.
 */
export function followShadow(key: Entity, parent: Entity, x: number, ground: number, z: number, size: number, height = 0, alpha = 0.42) {
  let e = followers.get(key)
  if (!e) {
    e = patch(parent, BLOB, alpha)
    followers.set(key, e)
  }
  const t = Transform.getMutable(e)
  if (t.parent !== parent) t.parent = parent
  // lifted feet: the shadow shrinks a little (no alpha change, so no material churn per frame)
  // (well up on a table or a ramp, the floor patch would only peek out from under it: hide it)
  const up = Math.max(0, height)
  const s = size <= 0 || up > 0.45 ? 0 : size * Math.max(0.55, 1 - up * 1.4)
  t.position = { x, y: ground + LIFT + 0.002, z }
  t.scale = { x: s, y: s, z: 1 }
}
