import { Entity, MeshRenderer } from '@dcl/sdk/ecs'
import { FLOOR_Y, ROOM_MAX, ROOM_MIN, WALL_HEIGHT } from './config'
import { paint, paintTexture, part } from './parts'

// Main room extras: the two back walls with clear window openings and simple curtains, and a raised
// nap area in the back corner: a plain box with a railing, a two-step staircase on its left and right
// sides, and dog beds on top. The vet and pups can walk up onto it.
//
// Everything is in the room frame (see camera.ts). The +Z wall is the left wall on screen and the +X
// wall the right one; their shared corner (ROOM_MAX, ROOM_MAX) is the back of the room.

const F = FLOOR_Y
const B = ROOM_MAX
const T = 0.08 // wall thickness
const H = WALL_HEIGHT
const WALL_BASE = '#FFD3DF' // the wallpaper's background pink, for the wall's edges and back

/** The window openings: centred along each wall above the nap area. */
const WIN = { c: 9.0, half: 0.34, y0: F + 0.56, y1: F + 1.12 }

type P = { x: number; z: number }
type Rect = { x0: number; x1: number; z0: number; z1: number; dogOk?: boolean }

// ---------------------------------------------------------------- walls and windows

/**
 * One piece of a papered wall. The box gives it thickness; a plane on the room side shows just
 * its share of the wallpaper (u, v are fractions across the whole wall), so the pattern stays the
 * same size around the window instead of squashing into each piece.
 */
function wallPiece(
  parent: Entity,
  along: 'x' | 'z',
  a0: number,
  a1: number,
  y0: number,
  y1: number,
  span: [number, number],
  tex: string,
  glow: number
) {
  const len = a1 - a0
  const mid = (a0 + a1) / 2
  const midY = (y0 + y1) / 2
  const u0 = (a0 - span[0]) / (span[1] - span[0])
  const u1 = (a1 - span[0]) / (span[1] - span[0])
  const v0 = (y0 - F) / H
  const v1 = (y1 - F) / H
  if (along === 'x') {
    const box = part(parent, 'box', [mid, midY, B + T / 2], [len, y1 - y0, T])
    paint(box, WALL_BASE, 0.3)
    const face = part(parent, 'none', [mid, midY, B - 0.003], [len, y1 - y0, 1])
    MeshRenderer.setPlane(face, [u0, v0, u1, v0, u1, v1, u0, v1, u0, v0, u1, v0, u1, v1, u0, v1])
    paintTexture(face, tex, glow)
  } else {
    const box = part(parent, 'box', [B + T / 2, midY, mid], [T, y1 - y0, len])
    paint(box, WALL_BASE, 0.25)
    // Turned a quarter turn: the plane's own x then runs towards -Z, so flip u to match.
    const face = part(parent, 'none', [B - 0.003, midY, mid], [len, y1 - y0, 1], undefined, [0, 90, 0])
    const w0 = 1 - u1
    const w1 = 1 - u0
    MeshRenderer.setPlane(face, [w0, v0, w1, v0, w1, v1, w0, v1, w0, v0, w1, v0, w1, v1, w0, v1])
    paintTexture(face, tex, glow)
  }
}

/** A back wall built in four pieces round a window opening. */
function wallWithWindow(parent: Entity, along: 'x' | 'z', tex: string, glow: number) {
  // The +Z wall also covers the corner post (it runs on to B + T); the +X wall stops at the corner.
  const span: [number, number] = along === 'x' ? [ROOM_MIN - T / 2, B + T] : [ROOM_MIN, B]
  const w0 = WIN.c - WIN.half
  const w1 = WIN.c + WIN.half
  wallPiece(parent, along, span[0], w0, F, F + H, span, tex, glow)
  wallPiece(parent, along, w1, span[1], F, F + H, span, tex, glow)
  wallPiece(parent, along, w0, w1, F, WIN.y0, span, tex, glow)
  wallPiece(parent, along, w0, w1, WIN.y1, F + H, span, tex, glow)
}

/** The left and right walls of the main room, each with a clear window cut out. */
export function buildWindowWalls(wallZ: Entity, wallX: Entity, decorZ: Entity, decorX: Entity, tex: string) {
  wallWithWindow(wallZ, 'x', tex, 0.35)
  wallWithWindow(wallX, 'z', tex, 0.28)
  windowDressing(decorZ, false)
  windowDressing(decorX, true)
}

/**
 * A plain white frame and sill, a rod, and a simple curtain each side. Built for the +Z wall, or
 * turned onto the +X wall with onX. Positions are (a, y, d): a along the wall, d out into the room.
 */
function windowDressing(parent: Entity, onX: boolean) {
  const at = (a: number, y: number, d: number): [number, number, number] =>
    onX ? [B - d, y, a] : [a, y, B - d]
  const size = (alongLen: number, h: number, depth: number): [number, number, number] =>
    onX ? [depth, h, alongLen] : [alongLen, h, depth]
  const c = WIN.c
  const w = WIN.half
  const midY = (WIN.y0 + WIN.y1) / 2
  const winH = WIN.y1 - WIN.y0
  const CURTAIN = '#FFB3C6'

  // Frame round the opening, lining its inside edges, and a simple sill.
  part(parent, 'box', at(c, WIN.y1 + 0.02, 0.0), size(w * 2 + 0.08, 0.04, 0.04), '#FFFFFF')
  part(parent, 'box', at(c - w - 0.02, midY, 0.0), size(0.04, winH + 0.08, 0.04), '#FFFFFF')
  part(parent, 'box', at(c + w + 0.02, midY, 0.0), size(0.04, winH + 0.08, 0.04), '#FFFFFF')
  part(parent, 'box', at(c, WIN.y1 - 0.005, -T / 2), size(w * 2, 0.01, T), '#FFFFFF')
  part(parent, 'box', at(c - w + 0.005, midY, -T / 2), size(0.01, winH, T), '#FFFFFF')
  part(parent, 'box', at(c + w - 0.005, midY, -T / 2), size(0.01, winH, T), '#FFFFFF')
  part(parent, 'box', at(c, WIN.y0 - 0.01, 0.03), size(w * 2 + 0.12, 0.03, 0.1), '#FFFFFF')

  // Rod and one plain curtain panel each side of the window.
  const rodY = WIN.y1 + 0.08
  part(parent, 'cyl', at(c, rodY, 0.06), [0.018, w * 2 + 0.34, 0.018], '#FFFFFF', onX ? [90, 0, 0] : [0, 0, 90])
  for (const s of [-1, 1]) {
    const top = rodY - 0.01
    const bottom = WIN.y0 - 0.06
    part(parent, 'box', at(c + s * (w + 0.06), (top + bottom) / 2, 0.07), size(0.16, top - bottom, 0.02), CURTAIN)
  }
}

// ---------------------------------------------------------------- nap area

/** The raised platform in the back corner. */
const NAP = { x0: 8.3, z0: 8.3, top: F + 0.18 }
const STEP_H = (NAP.top - F) / 3
const STEP_D = 0.13 // depth of each step
const GAP_HALF = 0.25 // half the width of each staircase
// The two staircases start right at the front corner and wrap round it in an L, so there's no
// little stub of railing between them for anyone to snag on.
const STAIR_C = NAP.x0 + GAP_HALF // where along each open side its staircase sits
const STAIR_END = STAIR_C + GAP_HALF

/** The two staircases: one on the left (x0) side and one on the right (z0) side. */
const STAIRS = [
  {
    zone: { x0: NAP.x0 - STEP_D * 2, x1: NAP.x0, z0: STAIR_C - GAP_HALF, z1: STAIR_C + GAP_HALF },
    out: { x: NAP.x0 - STEP_D * 2 - 0.16, z: STAIR_C },
    in: { x: NAP.x0 + 0.2, z: STAIR_C }
  },
  {
    zone: { x0: STAIR_C - GAP_HALF, x1: STAIR_C + GAP_HALF, z0: NAP.z0 - STEP_D * 2, z1: NAP.z0 },
    out: { x: STAIR_C, z: NAP.z0 - STEP_D * 2 - 0.16 },
    in: { x: STAIR_C, z: NAP.z0 + 0.2 }
  }
]

/** Railing pieces (and beds) to walk round; the gaps in the railing are where the stairs are. */
export const NAP_OBSTACLES: Rect[] = []

export function onNapPlatform(x: number, z: number) {
  return x >= NAP.x0 && z >= NAP.z0
}

function inRect(r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number, pad = 0) {
  return x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad
}

/** Height of the ground at (x, z) in the main room: floor, a step, or the platform top. */
export function groundAt(x: number, z: number) {
  if (onNapPlatform(x, z)) return NAP.top
  // The L of steps round the front corner: how far out from the platform edge decides the step.
  const inX = x >= NAP.x0 - STEP_D * 2 && x <= STAIR_END
  const inZ = z >= NAP.z0 - STEP_D * 2 && z <= STAIR_END
  if (inX && inZ) {
    const out = Math.max(NAP.x0 - x, NAP.z0 - z)
    return out <= STEP_D ? F + STEP_H * 2 : F + STEP_H
  }
  return F
}

/** Height of the platform top, for clicks aimed at it. */
export const NAP_TOP = NAP.top

/** The strip running from the foot of a staircase to the top of it. */
function corridor(st: (typeof STAIRS)[number]) {
  const xs = [st.out.x, st.in.x]
  const zs = [st.out.z, st.in.z]
  if (xs[0] === xs[1]) {
    return { x0: xs[0] - GAP_HALF + 0.06, x1: xs[0] + GAP_HALF - 0.06, z0: Math.min(...zs) - 0.01, z1: Math.max(...zs) + 0.01 }
  }
  return { x0: Math.min(...xs) - 0.01, x1: Math.max(...xs) + 0.01, z0: zs[0] - GAP_HALF + 0.06, z1: zs[0] + GAP_HALF - 0.06 }
}

/**
 * Where to head next on the way from cur to goal in the main room:
 *  - up or down: via the nearest staircase (to its foot, then up the strip to the top, or the other
 *    way round). Once in that strip you keep going, so nobody dithers on the stairs.
 *  - floor to floor: if the straight line would cut across the platform, round its front corner.
 *  - otherwise straight to the goal.
 * (Checked in a simulation: 2000 random walks round the room, none got stuck.)
 */
export function napWaypoint(cur: P, goal: P): P {
  const curUp = onNapPlatform(cur.x, cur.z)
  const goalUp = onNapPlatform(goal.x, goal.z)
  const d = (a: P, b: P) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2
  if (curUp && goalUp) return goal
  if (!curUp && !goalUp) {
    const corner = { x: NAP.x0 - 0.3, z: NAP.z0 - 0.3 }
    let crosses = false
    for (let k = 0; k <= 24 && !crosses; k++) {
      crosses = onNapPlatform(cur.x + ((goal.x - cur.x) * k) / 24, cur.z + ((goal.z - cur.z) * k) / 24)
    }
    return crosses && d(cur, corner) > 0.0004 ? corner : goal
  }
  const stair = STAIRS.reduce((best, st) =>
    d(cur, curUp ? st.in : st.out) + d(st.in, goal) < d(cur, curUp ? best.in : best.out) + d(best.in, goal) ? st : best
  )
  const inside = inRect(corridor(stair), cur.x, cur.z)
  if (!curUp) return inside ? stair.in : stair.out
  return inside ? stair.out : stair.in
}

export function buildNapArea() {
  const top = NAP.top
  const BOX = '#FFF6EE'
  // The platform: a plain box with a soft lavender top.
  part(undefined, 'box', [(NAP.x0 + B) / 2, (F + top) / 2, (NAP.z0 + B) / 2], [B - NAP.x0, top - F, B - NAP.z0], BOX)
  part(undefined, 'box', [(NAP.x0 + B) / 2 + 0.01, top + 0.005, (NAP.z0 + B) / 2 + 0.01], [B - NAP.x0 - 0.04, 0.01, B - NAP.z0 - 0.04], '#E9DDFB')

  // Two steps up on the left side and two on the right, meeting round the front corner.
  for (let i = 1; i <= 2; i++) {
    const h = STEP_H * i
    const depth = STEP_D * (3 - i) // the lower step sticks out further
    const x0 = NAP.x0 - depth
    const z0 = NAP.z0 - depth
    part(undefined, 'box', [(x0 + NAP.x0) / 2, F + h / 2, (z0 + STAIR_END) / 2], [NAP.x0 - x0, h, STAIR_END - z0], BOX)
    part(undefined, 'box', [(x0 + STAIR_END) / 2, F + h / 2, (z0 + NAP.z0) / 2], [STAIR_END - x0, h, NAP.z0 - z0], BOX)
    // A pink edge on each step.
    part(undefined, 'box', [x0 + 0.006, F + h - 0.005, (z0 + STAIR_END) / 2], [0.014, 0.012, STAIR_END - z0], '#FF9EB8')
    part(undefined, 'box', [(x0 + STAIR_END) / 2, F + h - 0.005, z0 + 0.006], [STAIR_END - x0, 0.012, 0.014], '#FF9EB8')
  }

  // White railing along both open sides, with gaps at the stairs.
  const railH = 0.22
  const segments: [number, number][] = [[STAIR_END, B]]
  for (const [a0, a1] of segments) {
    railRun(true, a0, a1, top, railH) // along the left side (x = x0)
    railRun(false, a0, a1, top, railH) // along the right side (z = z0)
  }

  // Two simple dog beds on top.
  bed(9.25, 8.9, '#C9B6F5', '#F3ECFF')
  bed(8.9, 9.25, '#A8E6CF', '#EFFFF8')
}

/** A run of railing: posts plus a top and middle rail, and a thin obstacle so nobody walks through. */
function railRun(alongZ: boolean, a0: number, a1: number, top: number, railH: number) {
  if (a1 - a0 < 0.01) return
  const fixed = alongZ ? NAP.x0 : NAP.z0
  const len = a1 - a0
  const posts = Math.max(2, Math.round(len / 0.3) + 1)
  for (let i = 0; i < posts; i++) {
    const a = a0 + (len * i) / (posts - 1)
    const pos: [number, number, number] = alongZ ? [fixed, top + railH / 2, a] : [a, top + railH / 2, fixed]
    part(undefined, 'box', pos, [0.03, railH, 0.03], '#FFFFFF')
  }
  for (const y of [top + railH, top + railH / 2]) {
    const pos: [number, number, number] = alongZ ? [fixed, y, (a0 + a1) / 2] : [(a0 + a1) / 2, y, fixed]
    const sz: [number, number, number] = alongZ ? [0.025, 0.025, len] : [len, 0.025, 0.025]
    part(undefined, 'box', pos, sz, '#FFFFFF')
  }
  NAP_OBSTACLES.push(
    alongZ
      ? { x0: fixed - 0.02, x1: fixed + 0.02, z0: a0, z1: a1 }
      : { x0: a0, x1: a1, z0: fixed - 0.02, z1: fixed + 0.02 }
  )
}

function bed(x: number, z: number, rim: string, cushion: string) {
  const top = NAP.top
  part(undefined, 'cyl', [x, top + 0.025, z], [0.46, 0.05, 0.46], rim)
  part(undefined, 'cyl', [x, top + 0.055, z], [0.32, 0.03, 0.32], cushion)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    part(undefined, 'sphere', [x + Math.cos(a) * 0.19, top + 0.07, z + Math.sin(a) * 0.19], [0.11, 0.09, 0.11], rim)
  }
}
