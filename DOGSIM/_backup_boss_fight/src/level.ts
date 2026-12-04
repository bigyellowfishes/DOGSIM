// Procedural level generator and walk graph.
// Pure TypeScript with no Decentraland imports, so it can also be run with plain Node for testing.

/** Grid is GRID x GRID cells. 7 cells of 2 m fills one 16 m parcel with a 1 m margin. */
export const GRID = 7
/** Size of one cell in metres (the kit pieces are built for 2). */
export const CELL = 2
/** Metres from the parcel edge to the first cell. */
export const MARGIN = (16 - GRID * CELL) / 2
/** Highest walkable level (1 level = 1 m). */
export const MAX_LEVEL = 4

export const THEMES = ['dawn', 'lagoon', 'dusk'] as const
export type Theme = (typeof THEMES)[number]

/** Directions: 0 = +X, 1 = +Z, 2 = -X, 3 = -Z */
export const DX = [1, 0, -1, 0]
export const DZ = [0, 1, 0, -1]
export const opposite = (d: number) => (d + 2) % 4

export type Cell = {
  x: number
  z: number
  /** 'stairs' rise from level h (low edge) to h + 1 (high edge) towards `dir`. */
  kind: 'flat' | 'stairs'
  h: number
  dir: number
  /** Floating slab instead of a solid column. */
  bridge: boolean
  /** False when a decoration blocks the cell. */
  walk: boolean
  deco: 'none' | 'arch' | 'pillar'
  /** True while the tile has crumbled away (crumble mode). It comes back later. */
  gone: boolean
  /** For arches: true when the passage runs along X instead of Z. */
  decoAlongX: boolean
}

export type Tower = { x: number; z: number; base: number; storeys: number; cap: 'dome' | 'spire' | 'battlement' }

export type Level = {
  seed: number
  theme: Theme
  cells: (Cell | null)[]
  towers: Tower[]
  start: number
  goal: number
  /** Changes the boss has made that are currently in force. */
  active: Move[]
}

export type Point = { x: number; y: number; z: number; cell: number; center: boolean }

export const indexOf = (x: number, z: number) => z * GRID + x
const inBounds = (x: number, z: number) => x >= 0 && z >= 0 && x < GRID && z < GRID

/** Small deterministic random number generator (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: T[], rng: () => number): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = a[i]
    a[i] = a[j]
    a[j] = t
  }
  return a
}

/** Builds a level from a seed. The same seed always gives the same level. */
export function generateLevel(seed: number): Level {
  for (let attempt = 0; attempt < 200; attempt++) {
    const level = tryGenerate(seed, makeRng(seed + attempt * 7919))
    if (level) return level
  }
  throw new Error('level generation failed')
}

function tryGenerate(seed: number, rng: () => number): Level | null {
  const cells: (Cell | null)[] = new Array(GRID * GRID).fill(null)
  const rnd = (n: number) => Math.floor(rng() * n)
  const free = (x: number, z: number) => inBounds(x, z) && cells[indexOf(x, z)] === null
  const put = (x: number, z: number, kind: Cell['kind'], h: number, dir: number): number => {
    const i = indexOf(x, z)
    cells[i] = { x, z, kind, h, dir, bridge: false, walk: true, deco: 'none', gone: false, decoAlongX: false }
    return i
  }

  // 1. A self-avoiding walk that climbs and descends. This is the guaranteed route from start to goal.
  let x = rnd(GRID)
  let z = rnd(GRID)
  let h = 1 + rnd(2)
  const path: number[] = [put(x, z, 'flat', h, 0)]
  const steps: number[] = [] // direction taken to reach path[i + 1]
  const wanted = 13 + rnd(8)
  while (path.length < wanted) {
    let moved = false
    for (const d of shuffled([0, 1, 2, 3], rng)) {
      const nx = x + DX[d]
      const nz = z + DZ[d]
      if (!free(nx, nz)) continue
      const fx = nx + DX[d]
      const fz = nz + DZ[d]
      if (rng() < 0.4 && free(fx, fz)) {
        const up = h >= MAX_LEVEL ? false : h <= 1 ? true : rng() < 0.6
        if (up) {
          path.push(put(nx, nz, 'stairs', h, d))
          h += 1
        } else {
          path.push(put(nx, nz, 'stairs', h - 1, opposite(d)))
          h -= 1
        }
        path.push(put(fx, fz, 'flat', h, 0))
        steps.push(d, d)
        x = fx
        z = fz
      } else {
        path.push(put(nx, nz, 'flat', h, 0))
        steps.push(d)
        x = nx
        z = nz
      }
      moved = true
      break
    }
    if (!moved) break
  }
  if (path.length < 10) return null

  // 2. Dress the route: floating bridges and gateways on straight runs.
  for (let i = 1; i < path.length - 1; i++) {
    const c = cells[path[i]]!
    if (c.kind !== 'flat' || steps[i - 1] !== steps[i]) continue
    const roll = rng()
    if (roll < 0.3 && c.h >= 2) c.bridge = true
    else if (roll < 0.5) {
      c.deco = 'arch'
      c.decoAlongX = steps[i] === 0 || steps[i] === 2
    }
  }

  // 3. Widen the route with side terraces. Some carry a pillar.
  for (const i of path) {
    const c = cells[i]!
    if (c.kind !== 'flat' || c.bridge) continue
    for (let d = 0; d < 4; d++) {
      const nx = c.x + DX[d]
      const nz = c.z + DZ[d]
      if (!free(nx, nz) || rng() > 0.2) continue
      const t = cells[put(nx, nz, 'flat', c.h, 0)]!
      if (rng() < 0.4) {
        t.deco = 'pillar'
        t.walk = false
      }
    }
  }

  // 4. Towers on some of the remaining empty cells.
  const empty: number[] = []
  for (let i = 0; i < cells.length; i++) if (cells[i] === null) empty.push(i)
  const towers: Tower[] = []
  const caps: Tower['cap'][] = ['dome', 'spire', 'battlement']
  for (const i of shuffled(empty, rng).slice(0, 2 + rnd(3))) {
    towers.push({ x: i % GRID, z: Math.floor(i / GRID), base: rnd(4), storeys: 1 + rnd(2), cap: caps[rnd(3)] })
  }

  // 5. The goal is the flat cell that is the longest walk from the start.
  const level: Level = { seed, theme: THEMES[rnd(THEMES.length)], cells, towers, start: path[0], goal: path[0], active: [] }
  let best = 0
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    if (!c || !c.walk || c.kind !== 'flat') continue
    const route = findPath(level, level.start, i)
    if (route && route.length > best) {
      best = route.length
      level.goal = i
    }
  }
  return best >= 9 ? level : null
}

// ---------------------------------------------------------------- walking

/** Height at which a cell is entered or left through its edge facing `d`, or null if that edge is closed. */
function edgeLevel(c: Cell, d: number): number | null {
  if (c.kind === 'flat') return c.h
  if (d === c.dir) return c.h + 1
  if (d === opposite(c.dir)) return c.h
  return null
}

/** Cells you can step to from cell `i`. */
export function neighbours(level: Level, i: number): { cell: number; dir: number }[] {
  const out: { cell: number; dir: number }[] = []
  const a = level.cells[i]
  if (!a || !a.walk || a.gone) return out
  for (let d = 0; d < 4; d++) {
    const nx = a.x + DX[d]
    const nz = a.z + DZ[d]
    if (!inBounds(nx, nz)) continue
    const b = level.cells[indexOf(nx, nz)]
    if (!b || !b.walk || b.gone) continue
    const ea = edgeLevel(a, d)
    const eb = edgeLevel(b, opposite(d))
    if (ea !== null && ea === eb) out.push({ cell: indexOf(nx, nz), dir: d })
  }
  return out
}

/** Shortest route between two cells (breadth-first), or null if there is none. */
export function findPath(level: Level, from: number, to: number): number[] | null {
  if (from === to) return [from]
  const prev = new Map<number, number>([[from, from]])
  const queue = [from]
  for (let q = 0; q < queue.length; q++) {
    for (const n of neighbours(level, queue[q])) {
      if (prev.has(n.cell)) continue
      prev.set(n.cell, queue[q])
      if (n.cell === to) {
        const path = [to]
        while (path[0] !== from) path.unshift(prev.get(path[0])!)
        return path
      }
      queue.push(n.cell)
    }
  }
  return null
}

/** World position of the middle of a cell's walking surface. */
export function cellCenter(level: Level, i: number): Point {
  const c = level.cells[i]!
  return {
    x: MARGIN + (c.x + 0.5) * CELL,
    y: c.kind === 'stairs' ? c.h + 0.5 : c.h,
    z: MARGIN + (c.z + 0.5) * CELL,
    cell: i,
    center: true
  }
}

/** Turns a cell route into the points to walk through (cell centres plus the edges between them). */
export function pathPoints(level: Level, path: number[]): Point[] {
  const pts: Point[] = []
  for (let k = 1; k < path.length; k++) {
    const a = level.cells[path[k - 1]]!
    const b = level.cells[path[k]]!
    const d = [0, 1, 2, 3].find((dir) => a.x + DX[dir] === b.x && a.z + DZ[dir] === b.z)!
    const from = cellCenter(level, path[k - 1])
    pts.push({
      x: from.x + (DX[d] * CELL) / 2,
      y: edgeLevel(a, d)!,
      z: from.z + (DZ[d] * CELL) / 2,
      cell: path[k],
      center: false
    })
    pts.push(cellCenter(level, path[k]))
  }
  return pts
}

// ---------------------------------------------------------------- the boss rearranging the level

/** One change the boss can make: raise or sink a tile, flip a staircase, or slide a tile sideways. */
export type Move = { kind: 'raise' | 'sink' | 'flip' | 'slide'; cell: number; to: number }

/** How many of the boss's changes can be in force at once. Beyond this it has to undo one first. */
export const MAX_ACTIVE_MOVES = 3

/** Cells whose contents change when a move is applied. */
export const moveCells = (m: Move): number[] => (m.kind === 'slide' ? [m.cell, m.to] : [m.cell])

function inverse(m: Move): Move {
  if (m.kind === 'slide') return { kind: 'slide', cell: m.to, to: m.cell }
  return { kind: m.kind === 'raise' ? 'sink' : m.kind === 'sink' ? 'raise' : 'flip', cell: m.cell, to: m.cell }
}

/**
 * Every move the boss could make right now, leaving the `blocked` cells alone: fresh changes to
 * untouched tiles (while fewer than MAX_ACTIVE_MOVES are in force) plus undoing any change in force.
 */
export function candidateMoves(level: Level, blocked: Set<number>): Move[] {
  const moves: Move[] = []
  const touched = new Set<number>()
  for (const a of level.active) {
    touched.add(a.cell)
    touched.add(a.to)
    if (!blocked.has(a.cell) && !blocked.has(a.to)) moves.push(inverse(a))
  }
  if (level.active.length >= MAX_ACTIVE_MOVES) return moves
  const towerAt = new Set(level.towers.map((t) => indexOf(t.x, t.z)))
  level.cells.forEach((c, i) => {
    if (!c || !c.walk || c.gone || c.deco !== 'none' || i === level.goal || blocked.has(i) || touched.has(i)) return
    if (c.kind === 'stairs') {
      moves.push({ kind: 'flip', cell: i, to: i })
      return
    }
    if (c.h < MAX_LEVEL) moves.push({ kind: 'raise', cell: i, to: i })
    if (c.h > 1) moves.push({ kind: 'sink', cell: i, to: i })
    for (let d = 0; d < 4; d++) {
      const nx = c.x + DX[d]
      const nz = c.z + DZ[d]
      if (!inBounds(nx, nz)) continue
      const j = indexOf(nx, nz)
      if (level.cells[j] === null && !towerAt.has(j) && !blocked.has(j) && !touched.has(j)) {
        moves.push({ kind: 'slide', cell: i, to: j })
      }
    }
  })
  return moves
}

/** Returns a copy of the level with the move applied. The original is left untouched. */
export function withMove(level: Level, m: Move): Level {
  const cells = level.cells.slice()
  const c: Cell = { ...cells[m.cell]! }
  if (m.kind === 'raise') c.h += 1
  if (m.kind === 'sink') c.h -= 1
  if (m.kind === 'flip') c.dir = opposite(c.dir)
  if (m.kind === 'slide') {
    c.x = m.to % GRID
    c.z = Math.floor(m.to / GRID)
    cells[m.cell] = null
  }
  cells[m.to] = c
  // A move on a tile that already has a change in force is that change being undone.
  const undone = level.active.findIndex((a) => a.to === m.cell)
  const active = undone >= 0 ? level.active.filter((_, k) => k !== undone) : level.active.concat([m])
  return { ...level, cells, active }
}

/**
 * Picks the boss's next move. While the traveller has a route to the goal the boss usually breaks it;
 * while there is no route, the boss's move usually opens one, and otherwise undoes an earlier change.
 * `traveller` is the cell the traveller is on (it rides along if its own tile is slid).
 * Pass `mustOpen` when the route has been closed for a while, to stop the boss piling on more changes.
 */
export function chooseMove(
  level: Level,
  traveller: number,
  blocked: Set<number>,
  rng: () => number,
  mustOpen = false
): Move | null {
  const moves = candidateMoves(level, blocked)
  if (moves.length === 0) return null
  const open = findPath(level, traveller, level.goal) !== null
  const opening: Move[] = []
  const closing: Move[] = []
  for (const m of moves) {
    const from = m.kind === 'slide' && m.cell === traveller ? m.to : traveller
    if (findPath(withMove(level, m), from, level.goal) !== null) opening.push(m)
    else closing.push(m)
  }
  const pick = (list: Move[]) => list[Math.floor(rng() * list.length)]
  if (open) return closing.length > 0 && rng() < 0.65 ? pick(closing) : pick(opening.length > 0 ? opening : moves)
  const isUndo = (m: Move) => level.active.some((a) => a.to === m.cell)
  if (opening.length > 0) {
    // Usually reopen straight away; now and then pile on one more change first.
    const more = closing.filter((m) => !isUndo(m))
    return !mustOpen && more.length > 0 && level.active.length < 2 && rng() < 0.3 ? pick(more) : pick(opening)
  }
  const undo = moves.filter(isUndo)
  return pick(undo.length > 0 ? undo : moves)
}
