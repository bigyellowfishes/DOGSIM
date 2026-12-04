import {
  AvatarModifierArea,
  AvatarModifierType,
  engine,
  Entity,
  Material,
  MeshCollider,
  MeshRenderer,
  Transform
} from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { BACKDROP_COLOR, BACKDROP_Y, FLOOR_Y, ROOM_MAX, ROOM_MIN, ROOM_SIZE, WALL_HEIGHT } from './config'
import { getCameraYawDeg } from './camera'
import { group, paintTexture, part } from './parts'

/** A patch of floor the characters walk around. dogOk = the pup may walk onto it (bed, bowls). */
export type Rect = { x0: number; x1: number; z0: number; z1: number; dogOk?: boolean }

export const OBSTACLES: Rect[] = [
  { x0: 8.85, x1: 9.6, z0: 6.95, z1: 8.05 }, // exam table
  { x0: 6.95, x1: 8.05, z0: 9.2, z1: 9.6 }, // cabinet
  { x0: 6.4, x1: 6.9, z0: 9.08, z1: 9.6 }, // plant
  { x0: 8.62, x1: 9.6, z0: 8.62, z1: 9.6, dogOk: true }, // dog bed
  { x0: 8.2, x1: 8.6, z0: 9.28, z1: 9.6, dogOk: true } // bowls
]

/** Centre of the pup's bed, where it likes to nap. */
export const BED = { x: 9.08, z: 9.08 }

/** True if a character of radius r can stand at (x, z). */
export function isFree(x: number, z: number, r: number, isDog = false): boolean {
  if (x < ROOM_MIN + r || x > ROOM_MAX - r || z < ROOM_MIN + r || z > ROOM_MAX - r) return false
  for (const o of OBSTACLES) {
    if (isDog && o.dogOk) continue
    if (x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r) return false
  }
  return true
}

/** Moves a clicked point to the nearest spot a character can stand on. */
export function nearestFree(x: number, z: number, r: number): { x: number; z: number } {
  x = Math.min(ROOM_MAX - r, Math.max(ROOM_MIN + r, x))
  z = Math.min(ROOM_MAX - r, Math.max(ROOM_MIN + r, z))
  for (const o of OBSTACLES) {
    if (!(x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r)) continue
    const options = [
      { x: o.x0 - r - 0.01, z },
      { x: o.x1 + r + 0.01, z },
      { x, z: o.z0 - r - 0.01 },
      { x, z: o.z1 + r + 0.01 }
    ].filter((p) => isFree(p.x, p.z, r))
    options.sort((a, b) => Math.abs(a.x - x) + Math.abs(a.z - z) - (Math.abs(b.x - x) + Math.abs(b.z - z)))
    if (options.length) return options[0]
  }
  return { x, z }
}

/** Backdrop, hidden avatar, and the whole cosy vet room. */
export function setupRoom() {
  setupStage()
  buildShell()
  buildFurniture()
  buildDecor()
}

function setupStage() {
  // Flat, unlit backdrop under the diorama. The camera always looks down, so this fills the view
  // and hides the ground and anything below it.
  const backdrop = engine.addEntity()
  Transform.create(backdrop, { position: Vector3.create(8, BACKDROP_Y, 8), scale: Vector3.create(15.9, 0.05, 15.9) })
  MeshRenderer.setBox(backdrop)
  Material.setBasicMaterial(backdrop, { diffuseColor: Color4.fromHexString(BACKDROP_COLOR) })

  // Backdrop walls round the parcel edge, so zooming out or orbiting never shows the world outside.
  for (const [x, z, sx, sz] of [
    [0.05, 8, 0.05, 15.9],
    [15.95, 8, 0.05, 15.9],
    [8, 0.05, 15.9, 0.05],
    [8, 15.95, 15.9, 0.05]
  ]) {
    const side = engine.addEntity()
    Transform.create(side, { position: Vector3.create(x, 8.2, z), scale: Vector3.create(sx, 11.6, sz) })
    MeshRenderer.setBox(side)
    Material.setBasicMaterial(side, { diffuseColor: Color4.fromHexString(BACKDROP_COLOR) })
  }

  // A floor for the real (hidden) avatar to stand on, underneath the backdrop.
  const ground = engine.addEntity()
  Transform.create(ground, { position: Vector3.create(8, -0.05, 8), scale: Vector3.create(15.9, 0.1, 15.9) })
  MeshCollider.setBox(ground)

  // The player is the little vet in the room, so hide real avatars.
  const hide = engine.addEntity()
  Transform.create(hide, { position: Vector3.create(8, 5, 8) })
  AvatarModifierArea.create(hide, {
    area: Vector3.create(16, 12, 16),
    modifiers: [AvatarModifierType.AMT_HIDE_AVATARS],
    excludeIds: []
  })
}

const F = FLOOR_Y
const A = ROOM_MIN
const B = ROOM_MAX
const S = ROOM_SIZE
const T = 0.08 // wall thickness

function textured(
  pos: [number, number, number],
  scale: [number, number, number],
  src: string,
  glow = 0.35,
  parent?: Entity
): Entity {
  const e = part(parent, 'box', pos, scale)
  paintTexture(e, src, glow)
  return e
}

// Each back wall is two groups: the wall itself (which lowers to a stub when it would block the
// view) and the things hung on it (which hide while the wall is down). Groups sit at the world
// origin, so their children keep using world coordinates.
let wallZ: Entity // the wall along the far +Z side
let wallX: Entity // the wall along the far +X side
let decorZ: Entity
let decorX: Entity
const wallLevel = { z: 1, x: 1 }

function buildShell() {
  wallZ = group(undefined, [0, 0, 0])
  wallX = group(undefined, [0, 0, 0])
  decorZ = group(undefined, [0, 0, 0])
  decorX = group(undefined, [0, 0, 0])

  // Wooden diorama base and checkered floor.
  part(undefined, 'box', [8, F - 0.24, 8], [S + 0.22, 0.28, S + 0.22], '#F2CDA8')
  part(undefined, 'box', [8, F - 0.105, 8], [S + 0.12, 0.03, S + 0.12], '#FFB3C6')
  textured([8, F - 0.05, 8], [S, 0.1, S], 'assets/textures/floor.png', 0.4)

  // Two papered back walls (the front two are cut away so we can peek in).
  textured([8, F + WALL_HEIGHT / 2, B + T / 2], [S + T, WALL_HEIGHT, T], 'assets/textures/wall.png', 0.35, wallZ)
  textured([B + T / 2, F + WALL_HEIGHT / 2, 8], [T, WALL_HEIGHT, S], 'assets/textures/wall.png', 0.28, wallX)

  // Cream wainscoting with a pink rail, and soft white caps along the top.
  part(wallZ, 'box', [8, F + 0.19, B - 0.012], [S, 0.38, 0.025], '#FFF6EE')
  part(wallX, 'box', [B - 0.012, F + 0.19, 8], [0.025, 0.38, S], '#FFF6EE')
  part(wallZ, 'box', [8, F + 0.39, B - 0.02], [S, 0.035, 0.045], '#FF9EB8')
  part(wallX, 'box', [B - 0.02, F + 0.39, 8], [0.045, 0.035, S], '#FF9EB8')
  part(wallZ, 'box', [8 + T / 2, F + WALL_HEIGHT + 0.02, B + T / 2], [S + T + 0.06, 0.05, T + 0.06], '#FFFFFF')
  part(wallX, 'box', [B + T / 2, F + WALL_HEIGHT + 0.02, 8], [T + 0.06, 0.05, S + 0.06], '#FFFFFF')

  engine.addSystem(wallSystem)
}

/**
 * Lowers a back wall to a short stub while the camera is behind it, dollhouse style, so orbiting
 * round the room never hides the vet and the pup.
 */
function wallSystem(dt: number) {
  const a = (getCameraYawDeg() * Math.PI) / 180
  const k = Math.min(1, dt * 8)
  const targetZ = Math.sin(a) > 0.2 ? 0.12 : 1
  const targetX = Math.cos(a) > 0.2 ? 0.12 : 1
  wallLevel.z += (targetZ - wallLevel.z) * k
  wallLevel.x += (targetX - wallLevel.x) * k
  squash(wallZ, wallLevel.z)
  squash(wallX, wallLevel.x)
  const showZ = wallLevel.z > 0.8 ? 1 : 0
  const showX = wallLevel.x > 0.8 ? 1 : 0
  Transform.getMutable(decorZ).scale = Vector3.create(showZ, showZ, showZ)
  Transform.getMutable(decorX).scale = Vector3.create(showX, showX, showX)
}

/** Scales a world-origin group vertically about the floor line. */
function squash(g: Entity, s: number) {
  const t = Transform.getMutable(g)
  t.position = Vector3.create(0, F - F * s, 0)
  t.scale = Vector3.create(1, s, 1)
}

function buildFurniture() {
  // Exam table against the right wall.
  part(undefined, 'box', [9.22, F + 0.19, 7.5], [0.5, 0.38, 0.86], '#CDB8F2')
  part(undefined, 'box', [9.2, F + 0.4, 7.5], [0.7, 0.06, 1.04], '#FFFFFF')
  part(undefined, 'box', [9.2, F + 0.445, 7.5], [0.6, 0.035, 0.92], '#FFB3C6')
  part(undefined, 'sphere', [8.96, F + 0.25, 7.25], [0.05, 0.05, 0.05], '#FF8FAB')
  part(undefined, 'sphere', [8.96, F + 0.25, 7.75], [0.05, 0.05, 0.05], '#FF8FAB')
  // A tiny first-aid kit with a heart on it.
  part(undefined, 'box', [9.32, F + 0.51, 7.9], [0.17, 0.1, 0.13], '#FFFFFF')
  part(undefined, 'box', [9.32, F + 0.51, 7.83], [0.1, 0.03, 0.01], '#FF6F91')
  part(undefined, 'box', [9.32, F + 0.51, 7.83], [0.03, 0.07, 0.01], '#FF6F91')

  // Pet scale the pup can hop onto.
  part(undefined, 'box', [9.25, F + 0.02, 6.66], [0.38, 0.04, 0.38], '#8BD3C7')
  part(undefined, 'box', [9.25, F + 0.045, 6.66], [0.32, 0.015, 0.32], '#FFFFFF')

  // Mint cabinet against the back wall with treat jars on top.
  part(undefined, 'box', [7.5, F + 0.36, B - 0.17], [1.0, 0.72, 0.34], '#A8E6CF')
  part(undefined, 'box', [7.5, F + 0.74, B - 0.17], [1.06, 0.04, 0.38], '#FFF6EE')
  part(undefined, 'box', [7.5, F + 0.37, B - 0.342], [0.015, 0.6, 0.01], '#7CCFB3')
  part(undefined, 'sphere', [7.44, F + 0.42, B - 0.345], [0.04, 0.04, 0.03], '#FF8FAB')
  part(undefined, 'sphere', [7.56, F + 0.42, B - 0.345], [0.04, 0.04, 0.03], '#FF8FAB')
  part(undefined, 'cyl', [7.15, F + 0.85, B - 0.17], [0.15, 0.18, 0.15], '#BDE0FE')
  part(undefined, 'cyl', [7.15, F + 0.95, B - 0.17], [0.16, 0.03, 0.16], '#FF8FAB')
  part(undefined, 'sphere', [7.15, F + 0.975, B - 0.17], [0.04, 0.04, 0.04], '#FF8FAB')
  bone(undefined, [7.15, F + 0.86, B - 0.255], 0.55, 0, '#FFF1C9')
  part(undefined, 'cyl', [7.42, F + 0.82, B - 0.15], [0.11, 0.12, 0.11], '#FFE29A')
  part(undefined, 'cyl', [7.42, F + 0.89, B - 0.15], [0.12, 0.025, 0.12], '#8BD3C7')
  // A little stack of books.
  part(undefined, 'box', [7.78, F + 0.78, B - 0.15], [0.2, 0.04, 0.14], '#B8A1FF')
  part(undefined, 'box', [7.79, F + 0.82, B - 0.15], [0.18, 0.04, 0.13], '#FFB3C6')
  part(undefined, 'box', [7.77, F + 0.86, B - 0.15], [0.19, 0.04, 0.13], '#8BD3C7')

  // Potted plant in the corner.
  const pot = part(undefined, 'cyl', [6.66, F + 0.13, 9.33], [0.28, 0.26, 0.28], '#F4A582')
  MeshRenderer.setCylinder(pot, 0.4, 0.5)
  part(undefined, 'cyl', [6.66, F + 0.27, 9.33], [0.3, 0.04, 0.3], '#F7B79B')
  part(undefined, 'sphere', [6.66, F + 0.43, 9.33], [0.26, 0.26, 0.26], '#7BC67B')
  part(undefined, 'sphere', [6.57, F + 0.53, 9.38], [0.2, 0.2, 0.2], '#8FD18F')
  part(undefined, 'sphere', [6.76, F + 0.55, 9.3], [0.19, 0.19, 0.19], '#6DBE6D')
  part(undefined, 'sphere', [6.66, F + 0.65, 9.36], [0.17, 0.17, 0.17], '#8FD18F')
  part(undefined, 'sphere', [6.6, F + 0.6, 9.24], [0.06, 0.06, 0.06], '#FF8FAB', [0, 0, 0], 0.6)
  part(undefined, 'sphere', [6.78, F + 0.45, 9.22], [0.05, 0.05, 0.05], '#FFD166', [0, 0, 0], 0.6)

  // Puffy dog bed in the back corner.
  part(undefined, 'cyl', [BED.x, F + 0.03, BED.z], [0.74, 0.06, 0.74], '#C9B6F5')
  part(undefined, 'cyl', [BED.x, F + 0.07, BED.z], [0.56, 0.03, 0.56], '#FFF6EE')
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    part(undefined, 'sphere', [BED.x + Math.cos(a) * 0.32, F + 0.09, BED.z + Math.sin(a) * 0.32], [0.17, 0.15, 0.17], '#B8A1FF')
  }

  // Food and water bowls.
  const bowl1 = part(undefined, 'cyl', [8.3, F + 0.03, B - 0.17], [0.17, 0.06, 0.17], '#FF8FAB')
  MeshRenderer.setCylinder(bowl1, 0.36, 0.5)
  part(undefined, 'cyl', [8.3, F + 0.058, B - 0.17], [0.13, 0.01, 0.13], '#7FC8F8', [0, 0, 0], 0.5)
  const bowl2 = part(undefined, 'cyl', [8.5, F + 0.03, B - 0.17], [0.17, 0.06, 0.17], '#8BD3C7')
  MeshRenderer.setCylinder(bowl2, 0.36, 0.5)
  for (const [dx, dz] of [
    [-0.03, 0],
    [0.03, 0.02],
    [0, -0.03],
    [0.01, 0.035],
    [-0.035, -0.03]
  ]) {
    part(undefined, 'sphere', [8.5 + dx, F + 0.065, B - 0.17 + dz], [0.035, 0.03, 0.035], '#C98B5B')
  }
}

/** A cartoon bone made of a stick and four knobbly ends. */
function bone(parent: Entity | undefined, pos: [number, number, number], size: number, yaw: number, color: string) {
  const g = group(parent, pos, [0, yaw, 0])
  part(g, 'cyl', [0, 0, 0], [0.045 * size, 0.2 * size, 0.045 * size], color, [0, 0, 90])
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      part(g, 'sphere', [sx * 0.1 * size, 0, sz * 0.025 * size], [0.06 * size, 0.06 * size, 0.06 * size], color)
    }
  }
  return g
}

function buildDecor() {
  // Round rug with a giant pink paw print.
  part(undefined, 'cyl', [7.75, F + 0.006, 7.75], [1.35, 0.012, 1.35], '#FFFFFF')
  part(undefined, 'cyl', [7.75, F + 0.008, 7.75], [1.22, 0.014, 1.22], '#FFE3EC')
  part(undefined, 'cyl', [7.75, F + 0.01, 7.67], [0.34, 0.016, 0.28], '#FFB3C6')
  for (const [dx, dz] of [
    [-0.25, 0.08],
    [-0.1, 0.22],
    [0.08, 0.24],
    [0.23, 0.1]
  ]) {
    part(undefined, 'cyl', [7.75 + dx, F + 0.01, 7.75 + dz], [0.13, 0.016, 0.15], '#FFB3C6')
  }

  // Toys: a stripy ball and a chew bone.
  part(undefined, 'sphere', [7.05, F + 0.07, 6.95], [0.14, 0.14, 0.14], '#FF8F8F')
  part(undefined, 'sphere', [7.05, F + 0.07, 6.95], [0.145, 0.04, 0.145], '#FFE066', [20, 0, 15])
  bone(undefined, [8.45, F + 0.03, 6.8], 1, 35, '#FFFFFF')

  // Window with a sunny sky, white frame, curtains and a flower on the sill.
  const wz = B - 0.02
  part(decorZ, 'box', [8.85, F + 0.86, wz], [0.72, 0.6, 0.03], '#FFFFFF')
  textured([8.85, F + 0.86, wz - 0.012], [0.62, 0.5, 0.012], 'assets/textures/window.png', 0.7, decorZ)
  part(decorZ, 'box', [8.85, F + 0.86, wz - 0.022], [0.03, 0.5, 0.02], '#FFFFFF')
  part(decorZ, 'box', [8.85, F + 0.86, wz - 0.022], [0.62, 0.03, 0.02], '#FFFFFF')
  part(decorZ, 'box', [8.85, F + 0.55, wz - 0.04], [0.82, 0.035, 0.09], '#FFFFFF')
  part(decorZ, 'box', [8.85 - 0.42, F + 0.88, wz - 0.045], [0.13, 0.68, 0.03], '#FFB3C6')
  part(decorZ, 'box', [8.85 + 0.42, F + 0.88, wz - 0.045], [0.13, 0.68, 0.03], '#FFB3C6')
  part(decorZ, 'box', [8.85, F + 1.2, wz - 0.05], [0.98, 0.05, 0.05], '#FF9EB8')
  part(decorZ, 'cyl', [9.06, F + 0.6, wz - 0.06], [0.07, 0.06, 0.07], '#F4A582')
  part(decorZ, 'cyl', [9.06, F + 0.66, wz - 0.06], [0.012, 0.07, 0.012], '#6DBE6D')
  part(decorZ, 'sphere', [9.06, F + 0.71, wz - 0.06], [0.06, 0.06, 0.05], '#FF8FAB', [0, 0, 0], 0.6)
  part(decorZ, 'sphere', [9.06, F + 0.71, wz - 0.085], [0.025, 0.025, 0.02], '#FFE066', [0, 0, 0], 0.6)

  // Paw-print poster above the exam table.
  const px = B - 0.015
  part(decorX, 'box', [px, F + 0.92, 7.5], [0.02, 0.56, 0.56], '#FF9EB8')
  textured([px - 0.012, F + 0.92, 7.5], [0.01, 0.5, 0.5], 'assets/textures/poster.png', 0.45, decorX)

  // Round paw clock.
  const clock = group(decorX, [B - 0.02, F + 1.0, 8.75])
  part(clock, 'cyl', [0, 0, 0], [0.32, 0.03, 0.32], '#FF9EB8', [0, 0, 90])
  part(clock, 'cyl', [-0.012, 0, 0], [0.27, 0.02, 0.27], '#FFF6EE', [0, 0, 90])
  part(clock, 'box', [-0.026, 0.04, 0], [0.008, 0.09, 0.016], '#6B4F6B')
  part(clock, 'box', [-0.028, 0, 0.03], [0.008, 0.016, 0.07], '#6B4F6B')
  part(clock, 'sphere', [-0.03, 0, 0], [0.025, 0.025, 0.025], '#FF8FAB')

  // Fairy lights strung along the top of both walls.
  const colors = ['#FF8FAB', '#FFD166', '#8BD3C7', '#B8A1FF']
  const n = 11
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1)
    const sag = 0.05 * Math.abs(Math.sin(f * Math.PI * 3))
    const y = F + WALL_HEIGHT - 0.05 - sag
    part(decorZ, 'sphere', [A + 0.1 + f * (S - 0.2), y, B - 0.03], [0.05, 0.06, 0.05], colors[i % 4], [0, 0, 0], 1.6)
    part(decorX, 'sphere', [B - 0.03, y, A + 0.1 + f * (S - 0.2)], [0.05, 0.06, 0.05], colors[(i + 2) % 4], [0, 0, 0], 1.6)
  }
}
