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
import { getCameraYawDeg, roomFrameToWorld } from './camera'
import { BACKDROP_COLOR, BACKDROP_Y, FLOOR_Y, ROOM_MAX, ROOM_MIN, ROOM_SIZE, WALL_HEIGHT } from './config'
import { BATH_AREA, buildBath } from './bath'
import { buildKennels } from './kennels'
import { buildNapArea, buildWindowWalls, NAP_OBSTACLES } from './mainroom'
import { PARK_MAX, PARK_MIN, PARK_OBSTACLES } from './park'
import { group, paintTexture, part, setBuildRoot, setScale } from './parts'

// The clinic is four little isometric rooms arranged round the middle of the building, each turned
// a quarter turn from the last (see camera.ts). Only the room the vet is in is shown (plus its
// neighbour while the camera swings round), so the rooms never see each other.
//
// Each room's two open front edges meet its neighbours: walk to the middle of the left edge to go to
// the room on the left, or the middle of the right edge for the room on the right.

/** A patch of floor the characters walk around. dogOk = the pup may walk onto it (bed, bowls). */
export type Rect = { x0: number; x1: number; z0: number; z1: number; dogOk?: boolean }

export type Room = {
  name: string
  /** Everything built for the room hangs off this, so the room can be shown or hidden at once. */
  root: Entity
  /** Furniture the characters walk around in this room. */
  obstacles: Rect[]
  wallZ: Entity
  wallX: Entity
  decorZ: Entity
  decorX: Entity
  level: { z: number; x: number }
}

export const ROOM_MAIN = 0
export const ROOM_BATH = 1
export const ROOMS: Room[] = []
let current = ROOM_MAIN

/** Pseudo room index for the park on top of the building (for walking checks). */
export const PARK_SPACE = 99

/**
 * The floor tile nearest the middle of the building (the room frame's ROOM_MIN corner). It has an
 * arrow pointing at the centre; stepping on it takes you up to the park.
 */
export const UP_TILE = { x0: ROOM_MIN, x1: ROOM_MIN + 0.4, z0: ROOM_MIN, z1: ROOM_MIN + 0.4 }

/** Where the pup goes to nap. With no bed yet, it just curls up wherever it is. */
export const BED: { x: number; z: number } | null = null

const F = FLOOR_Y
const A = ROOM_MIN
const B = ROOM_MAX
const S = ROOM_SIZE
const T = 0.08 // wall thickness

/**
 * The two ways out of a room, in the room frame. The left exit is the middle of the open x = ROOM_MIN
 * edge, the right exit the middle of the open z = ROOM_MIN edge. Leaving by the right exit, you come
 * into the next room at its left exit (and the other way round), because those edges touch.
 */
export const EXITS = {
  left: { x: A + 0.15, z: 8 },
  right: { x: 8, z: A + 0.15 },
  /** How close to an exit's middle a click has to land. */
  reach: 0.45
}

export function getCurrentRoom() {
  return current
}

/** The neighbouring room: dir = +1 for the room on the right, -1 for the room on the left. */
export function neighbour(i: number, dir: number) {
  return (i + dir + ROOMS.length) % ROOMS.length
}

/** Makes room i the current room. Shows it (and any extra rooms listed) and hides the rest. */
export function showRoom(i: number, alsoShow: number[] = []) {
  current = i
  ROOMS.forEach((r, j) => {
    const s = j === i || alsoShow.indexOf(j) >= 0 ? 1 : 0
    setScale(r.root, s, s, s)
  })
}

/** Hides every room (while you're up in the park). */
export function hideRooms() {
  for (const r of ROOMS) setScale(r.root, 0, 0, 0)
}

/** True if a character of radius r can stand at (x, z) in a room (the current one by default). */
export function isFree(x: number, z: number, r: number, isDog = false, room = current): boolean {
  const lo = (room === PARK_SPACE ? PARK_MIN + 0.12 : ROOM_MIN) + r
  const hi = (room === PARK_SPACE ? PARK_MAX - 0.12 : ROOM_MAX) - r
  if (x < lo || x > hi || z < lo || z > hi) return false
  const obstacles: Rect[] = room === PARK_SPACE ? PARK_OBSTACLES : ROOMS[room]?.obstacles ?? []
  for (const o of obstacles) {
    if (isDog && o.dogOk) continue
    if (x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r) return false
  }
  return true
}

/** Moves a clicked point to the nearest spot a character can stand on (current room by default). */
export function nearestFree(x: number, z: number, r: number, room = current): { x: number; z: number } {
  const lo = (room === PARK_SPACE ? PARK_MIN + 0.12 : ROOM_MIN) + r
  const hi = (room === PARK_SPACE ? PARK_MAX - 0.12 : ROOM_MAX) - r
  x = Math.min(hi, Math.max(lo, x))
  z = Math.min(hi, Math.max(lo, z))
  const obstacles: Rect[] = room === PARK_SPACE ? PARK_OBSTACLES : ROOMS[room].obstacles
  for (const o of obstacles) {
    if (!(x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r)) continue
    const options = [
      { x: o.x0 - r - 0.01, z },
      { x: o.x1 + r + 0.01, z },
      { x, z: o.z0 - r - 0.01 },
      { x, z: o.z1 + r + 0.01 }
    ].filter((p) => isFree(p.x, p.z, r, false, room))
    options.sort((a, b) => Math.abs(a.x - x) + Math.abs(a.z - z) - (Math.abs(b.x - x) + Math.abs(b.z - z)))
    if (options.length) return options[0]
  }
  return { x, z }
}

type RoomStyle = { name: string; wall: string; door: string; doorTrim: string; windows?: boolean }

const STYLES: RoomStyle[] = [
  { name: 'Main Room', wall: 'assets/textures/wall.png', door: '#A8E6CF', doorTrim: '#7CCFB3', windows: true },
  { name: 'Bathroom', wall: 'assets/textures/tiles.png', door: '#9EDCF0', doorTrim: '#6EC4E0' },
  { name: 'Room 3', wall: 'assets/textures/wall.png', door: '#FFD6A5', doorTrim: '#F7B98B' },
  { name: 'Room 4', wall: 'assets/textures/wall.png', door: '#CDB8F2', doorTrim: '#B39DE6' }
]

/** Backdrop, hidden avatar, and the four rooms. Starts in the main room. */
export function setupRoom() {
  setupStage()
  STYLES.forEach((style, k) => {
    // Room k is the room frame turned k quarter turns round the building centre.
    const p = roomFrameToWorld(90 * k, 0, 0, 0)
    const root = group(undefined, [p.x, 0, p.z], [0, 90 * k, 0])
    setBuildRoot(root)
    const room = buildShell(style, root)
    ROOMS.push(room)
    buildExitArrows(style)
    buildUpArrow()
    buildFairyLights(room)
    const index = ROOMS.length - 1
    if (index === ROOM_MAIN) {
      buildKennels()
      buildNapArea()
      room.obstacles.push(...NAP_OBSTACLES)
    } else if (index === ROOM_BATH) {
      buildBath(room)
      room.obstacles.push(BATH_AREA)
      buildBathMat()
    }
    setBuildRoot(undefined)
  })
  engine.addSystem(wallSystem)
  showRoom(ROOM_MAIN)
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

function textured(
  pos: [number, number, number],
  scale: [number, number, number],
  src: string,
  glow = 0.35,
  parent?: Entity,
  rot: [number, number, number] = [0, 0, 0]
): Entity {
  const e = part(parent, 'box', pos, scale, undefined, rot)
  paintTexture(e, src, glow)
  return e
}

// The two back walls. With the camera at its starting corner, the +Z wall is on the left of the
// screen and the +X wall is on the right. Each wall is a group that lowers to a short stub while the
// camera is behind it, dollhouse style. Groups sit at the world origin, so their children keep using
// world coordinates. Things hung on a wall go in its decor group, which hides while the wall is down.
function buildShell(style: RoomStyle, root: Entity): Room {
  const room: Room = {
    name: style.name,
    root,
    obstacles: [],
    wallZ: group(undefined, [0, 0, 0]),
    wallX: group(undefined, [0, 0, 0]),
    decorZ: group(undefined, [0, 0, 0]),
    decorX: group(undefined, [0, 0, 0]),
    level: { z: 1, x: 1 }
  }

  // Wooden diorama base with a pink trim, and the checkered floor.
  part(undefined, 'box', [8, F - 0.24, 8], [S + 0.22, 0.28, S + 0.22], '#F2CDA8')
  part(undefined, 'box', [8, F - 0.105, 8], [S + 0.12, 0.03, S + 0.12], '#FFB3C6')
  textured([8, F - 0.05, 8], [S, 0.1, S], 'assets/textures/floor.png', 0.4)

  // Papered (or tiled) walls with cream wainscoting, a pink rail and soft white caps. The +X wall is
  // built along X and turned a quarter turn so its pattern maps the same way as the other wall's.
  if (style.windows) {
    // Walls with real window openings (and curtains), built in pieces round each window.
    buildWindowWalls(room.wallZ, room.wallX, room.decorZ, room.decorX, style.wall)
  } else {
    textured([8, F + WALL_HEIGHT / 2, B + T / 2], [S + T, WALL_HEIGHT, T], style.wall, 0.35, room.wallZ)
    textured([B + T / 2, F + WALL_HEIGHT / 2, 8], [S, WALL_HEIGHT, T], style.wall, 0.28, room.wallX, [0, 90, 0])
  }
  part(room.wallZ, 'box', [8, F + 0.19, B - 0.012], [S, 0.38, 0.025], '#FFF6EE')
  part(room.wallX, 'box', [B - 0.012, F + 0.19, 8], [0.025, 0.38, S], '#FFF6EE')
  part(room.wallZ, 'box', [8, F + 0.39, B - 0.02], [S, 0.035, 0.045], '#FF9EB8')
  part(room.wallX, 'box', [B - 0.02, F + 0.39, 8], [0.045, 0.035, S], '#FF9EB8')
  part(room.wallZ, 'box', [8 + T / 2, F + WALL_HEIGHT + 0.02, B + T / 2], [S + T + 0.06, 0.05, T + 0.06], '#FFFFFF')
  part(room.wallX, 'box', [B + T / 2, F + WALL_HEIGHT + 0.02, 8], [T + 0.06, 0.05, S + 0.06], '#FFFFFF')
  return room
}

/**
 * Little glowing chevrons on the floor at the middle of each open edge, pointing out of the room (the chevrons point along local -Z):
 * click there to go to the neighbouring room.
 */
function buildExitArrows(style: RoomStyle) {
  for (const [x, z, yaw] of [
    [A + 0.12, 8, 90],
    [8, A + 0.12, 0]
  ]) {
    const g = group(undefined, [x, F + 0.006, z], [0, yaw, 0])
    part(g, 'cyl', [0, 0, 0], [0.32, 0.006, 0.2], '#FFFFFF', [0, 0, 0], 0.5)
    for (const dz of [-0.04, 0.03]) {
      part(g, 'box', [-0.035, 0.006, dz], [0.1, 0.008, 0.028], style.door, [0, 40, 0], 0.9)
      part(g, 'box', [0.035, 0.006, dz], [0.1, 0.008, 0.028], style.door, [0, -40, 0], 0.9)
    }
  }
}

/**
 * A glowing arrow on the corner tile nearest the middle of the building, pointing at the centre:
 * step on it to go up to the park.
 */
function buildUpArrow() {
  const cx = (UP_TILE.x0 + UP_TILE.x1) / 2
  const cz = (UP_TILE.z0 + UP_TILE.z1) / 2
  // The chevrons point along local -Z; turned 45 degrees they point at the building centre.
  const g = group(undefined, [cx, F + 0.006, cz], [0, 45, 0])
  part(g, 'cyl', [0, 0, 0], [0.36, 0.006, 0.36], '#E3F7D4', [0, 0, 0], 0.6)
  part(g, 'cyl', [0, 0.002, 0], [0.3, 0.006, 0.3], '#FFFFFF', [0, 0, 0], 0.5)
  for (const dz of [-0.06, 0.02, 0.1]) {
    part(g, 'box', [-0.038, 0.006, dz], [0.11, 0.008, 0.03], '#6CCB55', [0, 40, 0], 1)
    part(g, 'box', [0.038, 0.006, dz], [0.11, 0.008, 0.03], '#6CCB55', [0, -40, 0], 1)
  }
  // A tiny leafy sprig so it reads as "to the park".
  part(g, 'sphere', [0.1, 0.01, 0.11], [0.05, 0.012, 0.03], '#7AD565', [0, 30, 0], 0.8)
  part(g, 'sphere', [0.12, 0.01, 0.07], [0.05, 0.012, 0.03], '#7AD565', [0, -30, 0], 0.8)
}

/** Fairy lights strung along the top of both walls. */
function buildFairyLights(room: Room) {
  const colors = ['#FF8FAB', '#FFD166', '#8BD3C7', '#B8A1FF']
  const n = 11
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1)
    const sag = 0.05 * Math.abs(Math.sin(f * Math.PI * 3))
    const y = F + WALL_HEIGHT - 0.05 - sag
    part(room.decorZ, 'sphere', [A + 0.1 + f * (S - 0.2), y, B - 0.03], [0.05, 0.06, 0.05], colors[i % 4], [0, 0, 0], 1.6)
    part(room.decorX, 'sphere', [B - 0.03, y, A + 0.1 + f * (S - 0.2)], [0.05, 0.06, 0.05], colors[(i + 2) % 4], [0, 0, 0], 1.6)
  }
}

/** A fluffy round bath mat in the middle of the bathroom. */
function buildBathMat() {
  part(undefined, 'cyl', [7.6, F + 0.008, 7.6], [0.8, 0.016, 0.8], '#A8E6CF')
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    part(undefined, 'sphere', [7.6 + Math.cos(a) * 0.38, F + 0.015, 7.6 + Math.sin(a) * 0.38], [0.08, 0.035, 0.08], '#FFFFFF')
  }
  part(undefined, 'cyl', [7.6, F + 0.012, 7.6], [0.45, 0.016, 0.45], '#FFFFFF')
}

function wallSystem(dt: number) {
  const a = (getCameraYawDeg() * Math.PI) / 180
  const k = Math.min(1, dt * 8)
  const targetZ = Math.sin(a) > 0.2 ? 0.12 : 1
  const targetX = Math.cos(a) > 0.2 ? 0.12 : 1
  for (const room of ROOMS) {
    room.level.z += (targetZ - room.level.z) * k
    room.level.x += (targetX - room.level.x) * k
    squash(room.wallZ, room.level.z)
    squash(room.wallX, room.level.x)
    const showZ = room.level.z > 0.8 ? 1 : 0
    const showX = room.level.x > 0.8 ? 1 : 0
    Transform.getMutable(room.decorZ).scale = Vector3.create(showZ, showZ, showZ)
    Transform.getMutable(room.decorX).scale = Vector3.create(showX, showX, showX)
  }
}

/** Scales a world-origin group vertically about the floor line. */
function squash(g: Entity, s: number) {
  const t = Transform.getMutable(g)
  t.position = Vector3.create(0, F - F * s, 0)
  t.scale = Vector3.create(1, s, 1)
}
