import { engine, Entity, GltfContainer, Material, MeshRenderer, TextureWrapMode, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

export type Shape = 'box' | 'sphere' | 'cyl' | 'cone' | 'none'
export type V3 = [number, number, number]

/** A soft, slightly self-lit pastel material: shading still reads, shadows never go muddy. */
// Everything painted here, so the glow can be turned down on phones once we know we're on one.
const painted = new Map<Entity, { hex?: string; src?: string; glow: number; repeat?: boolean }>()
let glowScale = 1

/** Lamps, signs and arrows (strong glow) stay as bright as they were; only the soft fill is scaled. */
function scaleFor(glow: number) {
  return glow >= 0.6 ? 1 : glowScale
}

function applyPaint(e: Entity, hex: string, glow: number) {
  const c = Color4.fromHexString(hex)
  Material.setPbrMaterial(e, {
    albedoColor: c,
    roughness: 0.85,
    metallic: 0,
    specularIntensity: 0.15,
    emissiveColor: Color3.create(c.r, c.g, c.b),
    emissiveIntensity: glow * scaleFor(glow)
  })
}

function applyTexture(e: Entity, src: string, glow: number, repeat = false) {
  const tex = Material.Texture.Common({ src, wrapMode: repeat ? TextureWrapMode.TWM_REPEAT : undefined })
  Material.setPbrMaterial(e, {
    texture: tex,
    emissiveTexture: tex,
    emissiveColor: Color3.White(),
    emissiveIntensity: glow * scaleFor(glow),
    roughness: 1,
    metallic: 0,
    specularIntensity: 0
  })
}

export function paint(e: Entity, hex: string, glow = 0.32) {
  painted.set(e, { hex, glow })
  applyPaint(e, hex, glow)
}

/** repeat: the texture wraps round (for faces whose UVs run past 1, so a pattern tiles). */
export function paintTexture(e: Entity, src: string, glow = 0.35, repeat = false) {
  painted.set(e, { src, glow, repeat })
  applyTexture(e, src, glow, repeat)
}

/**
 * Scales the self-lit glow of everything painted. Phones draw no shadows or ambient occlusion, so
 * the sun's light-and-dark on each face is the only shading left; a strong glow (which is the same
 * from every side) washes that out and the rooms look flat. Painting later uses the new scale too.
 */
export function setGlowScale(k: number) {
  if (k === glowScale) return
  glowScale = k
  for (const [e, p] of painted) {
    if (!Material.has(e)) {
      painted.delete(e)
      continue
    }
    if (p.hex !== undefined) applyPaint(e, p.hex, p.glow)
    else if (p.src !== undefined) applyTexture(e, p.src, p.glow, p.repeat)
  }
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

/** A modelled prop (a GLB from assets/props) with no colliders, so clicks pass through to the floor. */
export function model(parent: Entity | undefined, file: string, pos: V3, rot: V3 = [0, 0, 0]): Entity {
  const e = group(parent, pos, rot)
  GltfContainer.create(e, {
    src: `assets/props/${file}`,
    visibleMeshesCollisionMask: 0,
    invisibleMeshesCollisionMask: 0
  })
  return e
}

/** The size the room textures were drawn for (one wall's width): bigger walls repeat them. */
export const TEXTURE_METRES = 3.2

/**
 * A flat, two-sided face showing a texture at its drawn size. u0..u1 and v0..v1 are positions in
 * texture repeats (so 0..1.25 shows one and a quarter of the pattern); flipU mirrors it for faces
 * turned a quarter turn.
 */
/**
 * A plane's 16 UV numbers (4 corners on each of its 2 faces). The explorer takes each face's corners
 * in the order bottom-left, top-left, top-right, bottom-right: listed the other way round, the
 * picture comes out turned on its side and stretched.
 */
export function planeUvs(u0: number, u1: number, v0: number, v1: number): number[] {
  const face = [u0, v0, u0, v1, u1, v1, u1, v0]
  return [...face, ...face]
}

export function texturedFace(
  parent: Entity | undefined,
  pos: V3,
  scale: V3,
  rot: V3,
  src: string,
  glow: number,
  u0: number,
  u1: number,
  v0 = 0,
  v1 = 1
): Entity {
  const face = part(parent, 'none', pos, scale, undefined, rot)
  MeshRenderer.setPlane(face, planeUvs(u0, u1, v0, v1))
  paintTexture(face, src, glow, true)
  return face
}

/** The size one copy of a wall texture covers on the wall (metres): its full height, and as wide as its pixels say. */
export function wallTile(src: string, wallHeight: number) {
  // wall.png and bath_wall.png are 1024x512 (2:1), the old tiles.png 630x252 (2.5:1)
  const aspect = src.includes('tiles') ? 2.5 : 2
  return { w: wallHeight * aspect, h: wallHeight }
}

/**
 * Papers a stretch of wall with a texture at its true proportions. The stretch is cut into whole and
 * part copies of the texture, each its own face with coordinates inside 0..1, so nothing depends on
 * the explorer repeating a texture (where it doesn't, a repeated pattern comes out stretched).
 * Copies line up from the room's back corner (`corner`), so the two walls meet there.
 *
 * along 'x': the wall runs along X at z = at, facing -Z.
 * along 'z': the wall runs along Z at x = at, facing -X (turned a quarter turn).
 * a0..a1: where it runs from and to; y0..y1: its bottom and top; floorY: where the pattern starts.
 */
export function paperWall(
  parent: Entity | undefined,
  along: 'x' | 'z',
  at: number,
  a0: number,
  a1: number,
  y0: number,
  y1: number,
  corner: number,
  floorY: number,
  src: string,
  glow: number,
  tile: { w: number; h: number }
) {
  // s: distance along the wall in the direction the face's own x runs, with 0 at the corner
  const sOf = (a: number) => (along === 'x' ? a - corner : corner - a)
  const s0 = Math.min(sOf(a0), sOf(a1))
  const s1 = Math.max(sOf(a0), sOf(a1))
  const t0 = y0 - floorY
  const t1 = y1 - floorY
  for (let i = Math.floor(s0 / tile.w); i * tile.w < s1 - 1e-4; i++) {
    const c0 = i * tile.w
    const p0 = Math.max(c0, s0)
    const p1 = Math.min(c0 + tile.w, s1)
    if (p1 - p0 < 1e-4) continue
    for (let j = Math.floor(t0 / tile.h); j * tile.h < t1 - 1e-4; j++) {
      const r0 = j * tile.h
      const q0 = Math.max(r0, t0)
      const q1 = Math.min(r0 + tile.h, t1)
      if (q1 - q0 < 1e-4) continue
      const u0 = (p0 - c0) / tile.w
      const u1 = (p1 - c0) / tile.w
      const v0 = (q0 - r0) / tile.h
      const v1 = (q1 - r0) / tile.h
      const mid = (p0 + p1) / 2
      const y = floorY + (q0 + q1) / 2
      const pos: V3 = along === 'x' ? [corner + mid, y, at] : [at, y, corner - mid]
      const face = part(parent, 'none', pos, [p1 - p0, q1 - q0, 1], undefined, along === 'x' ? [0, 0, 0] : [0, 90, 0])
      MeshRenderer.setPlane(face, planeUvs(u0, u1, v0, v1))
      paintTexture(face, src, glow)
    }
  }
}
