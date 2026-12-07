import { Entity, MeshRenderer } from '@dcl/sdk/ecs'
import { FLOOR_Y, ROOM_MAX, ROOM_MIN, SHIFT, WALL_HEIGHT } from './config'
import { model, paint, paperWall, part, setScale, wallTile } from './parts'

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
const WIN = { c: 9.0 + SHIFT, half: 0.34, y0: F + 0.56, y1: F + 1.12 }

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
  void span
  if (along === 'x') {
    const box = part(parent, 'box', [mid, midY, B + T / 2], [len, y1 - y0, T])
    paint(box, WALL_BASE, 0.3)
  } else {
    const box = part(parent, 'box', [B + T / 2, midY, mid], [T, y1 - y0, len])
    paint(box, WALL_BASE, 0.25)
  }
  // the paper on the room side, at its true size, lined up from the back corner
  paperWall(parent, along, B - 0.003, a0, a1, y0, y1, B, F, tex, glow, wallTile(tex, H))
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
 * The window dressing is modelled (assets/props/window.glb): frame, cross bars, sill with a potted
 * plant, rod with finials and gathered curtains. It's built for the +Z wall; on the +X wall the same
 * model is turned a quarter turn.
 */
function windowDressing(parent: Entity, onX: boolean) {
  if (onX) model(parent, 'window.glb', [B, F, WIN.c], [0, 90, 0])
  else model(parent, 'window.glb', [WIN.c, F, B])
}

// ---------------------------------------------------------------- nap area

/** The raised platform in the back corner. */
const NAP = { x0: 8.3 + SHIFT, z0: 8.3 + SHIFT, top: F + 0.18 }
const STEP_H = (NAP.top - F) / 3
const STEP_D = 0.13 // depth of each step
const GAP_HALF = 0.25 // half the width of each staircase
// The two staircases start right at the front corner and wrap round it in an L, so there's no
// little stub of railing between them for anyone to snag on.
const STAIR_C = NAP.x0 + GAP_HALF // where along each open side its staircase sits
const STAIR_END = STAIR_C + GAP_HALF

/** The middles of the two dog beds on the platform (purple, then mint), as modelled in nap_area.glb. */
export const NAP_BEDS: P[] = [
  { x: 9.25 + SHIFT, z: 8.9 + SHIFT },
  { x: 8.9 + SHIFT, z: 9.25 + SHIFT }
]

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
  // The platform, steps, railings and the two dog beds are modelled (assets/props/nap_area.glb).
  model(undefined, 'nap_area.glb', [8 + SHIFT, F, 8 + SHIFT])
  // Railings to walk round, along both open sides; the gaps are where the stairs are.
  railRun(true, STAIR_END, B)
  railRun(false, STAIR_END, B)
}

/** A run of railing as a thin obstacle, so nobody walks through it. */
function railRun(alongZ: boolean, a0: number, a1: number) {
  if (a1 - a0 < 0.01) return
  const fixed = alongZ ? NAP.x0 : NAP.z0
  NAP_OBSTACLES.push(
    alongZ
      ? { x0: fixed - 0.02, x1: fixed + 0.02, z0: a0, z1: a1 }
      : { x0: a0, x1: a1, z0: fixed - 0.02, z1: fixed + 0.02 }
  )
}

// ---------------------------------------------------------------- extra pup places
// Beyond the two beds on the platform, each pup place you buy brings a round bed with its own food
// and water bowls into the Main Room (assets/props/place_*.glb, bowls to the bed's +X side).

export const EXTRA_PLACES: { bed: P; glb: string }[] = [
  { bed: { x: 9.75, z: 6.95 }, glb: 'place_mint.glb' },
  { bed: { x: 6.95, z: 9.4 }, glb: 'place_peach.glb' },
  { bed: { x: 8.85, z: 6.9 }, glb: 'place_lilac.glb' }
]
const placeModels: Entity[] = []
let placesShown = 0

/** Builds the extra places (hidden until bought). Call while the Main Room is being built. */
export function buildPlaces() {
  for (const p of EXTRA_PLACES) {
    const e = model(undefined, p.glb, [p.bed.x, F, p.bed.z])
    setScale(e, 0, 0, 0)
    placeModels.push(e)
  }
}

/** The footprint of place i (bed and bowls): pups may stand on it, the carer walks round. */
function placeRect(i: number): Rect {
  const b = EXTRA_PLACES[i].bed
  return { x0: b.x - 0.16, x1: b.x + 0.4, z0: b.z - 0.16, z1: b.z + 0.16, dogOk: true }
}

/** Shows the first n extra places (they only ever get added), with their footprints and shadows. */
export function showPlaces(n: number, obstacles: Rect[], addShadows: (rects: Rect[]) => void) {
  const want = Math.max(0, Math.min(EXTRA_PLACES.length, n))
  const added: Rect[] = []
  for (let i = placesShown; i < want; i++) {
    setScale(placeModels[i], 1, 1, 1)
    const r = placeRect(i)
    obstacles.push(r)
    added.push(r)
  }
  if (added.length) addShadows(added)
  placesShown = Math.max(placesShown, want)
}

/** The extra beds that are in the room. */
export function extraBeds(): P[] {
  return EXTRA_PLACES.slice(0, placesShown).map((p) => ({ ...p.bed }))
}
