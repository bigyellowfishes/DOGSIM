import { engine, Entity, Material, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

export type Shape = 'box' | 'sphere' | 'cyl' | 'cone' | 'none'
export type V3 = [number, number, number]

/** A soft, slightly self-lit pastel material: shading still reads, shadows never go muddy. */
export function paint(e: Entity, hex: string, glow = 0.32) {
  const c = Color4.fromHexString(hex)
  Material.setPbrMaterial(e, {
    albedoColor: c,
    roughness: 0.85,
    metallic: 0,
    specularIntensity: 0.15,
    emissiveColor: Color3.create(c.r, c.g, c.b),
    emissiveIntensity: glow
  })
}

export function paintTexture(e: Entity, src: string, glow = 0.35) {
  const tex = Material.Texture.Common({ src })
  Material.setPbrMaterial(e, {
    texture: tex,
    emissiveTexture: tex,
    emissiveColor: Color3.White(),
    emissiveIntensity: glow,
    roughness: 1,
    metallic: 0,
    specularIntensity: 0
  })
}

/** Adds a primitive part. Position and scale are in the parent's space; rotation is Euler degrees. */
export function part(
  parent: Entity | undefined,
  shape: Shape,
  pos: V3,
  scale: V3,
  color?: string,
  rot: V3 = [0, 0, 0],
  glow?: number
): Entity {
  const e = engine.addEntity()
  Transform.create(e, {
    parent: parent ?? buildRoot,
    position: Vector3.create(pos[0], pos[1], pos[2]),
    scale: Vector3.create(scale[0], scale[1], scale[2]),
    rotation: Quaternion.fromEulerDegrees(rot[0], rot[1], rot[2])
  })
  if (shape === 'box') MeshRenderer.setBox(e)
  else if (shape === 'sphere') MeshRenderer.setSphere(e)
  else if (shape === 'cyl') MeshRenderer.setCylinder(e, 0.5, 0.5)
  else if (shape === 'cone') MeshRenderer.setCylinder(e, 0.5, 0)
  if (color && shape !== 'none') paint(e, color, glow)
  return e
}

/**
 * While set, parts built without a parent go under this entity instead of the scene root. Rooms
 * use it so everything built for a room can be shown or hidden together.
 */
let buildRoot: Entity | undefined
export function setBuildRoot(e: Entity | undefined) {
  buildRoot = e
}

/** An empty group entity used as a pivot for animation. */
export function group(parent: Entity | undefined, pos: V3, rot: V3 = [0, 0, 0]): Entity {
  return part(parent, 'none', pos, [1, 1, 1], undefined, rot)
}

export function setPos(e: Entity, x: number, y: number, z: number) {
  Transform.getMutable(e).position = Vector3.create(x, y, z)
}

export function setRot(e: Entity, x: number, y: number, z: number) {
  Transform.getMutable(e).rotation = Quaternion.fromEulerDegrees(x, y, z)
}

export function setScale(e: Entity, x: number, y: number, z: number) {
  Transform.getMutable(e).scale = Vector3.create(x, y, z)
}

/** Yaw (degrees) that turns a model built facing +Z towards (dx, dz). */
export function yawTo(dx: number, dz: number): number {
  return (Math.atan2(dx, dz) * 180) / Math.PI
}

/** Eases an angle towards a target along the shortest way round. */
export function turnTowards(current: number, target: number, rate: number): number {
  let d = (((target - current) % 360) + 540) % 360 - 180
  return current + d * Math.min(1, rate)
}
