import { engine } from '@dcl/sdk/ecs'
import { setBossCasting } from './boss'
import { buildCell, setCellLift } from './build'
import { CRUMBLE_FIRST_DELAY, CRUMBLE_INTERVAL, CRUMBLE_REGROW, CRUMBLE_WARN } from './config'
import { findPath, Level } from './level'

/** What crumbling needs from the game. */
export type CrumbleHooks = {
  /** The current level, or null while nothing should crumble (between layouts, during a fall, other boss mode). */
  level: () => Level | null
  /** The cell physically under the traveller. */
  standingCell: () => number
  /** True while the traveller is standing still. */
  travellerIdle: () => boolean
  /** The cells the traveller is about to walk through, in order. */
  route: () => number[]
  /** Called when the tile under the traveller drops. */
  fall: () => void
  /** Called after tiles have gone or come back. */
  changed: () => void
}

const FALL_TIME = 0.7
const RISE_TIME = 0.5
const DEPTH = 14 // how far a tile drops, in full-size metres

type Tile = { cell: number; phase: 'warn' | 'fall' | 'gone' | 'rise'; timer: number }

let hooks: CrumbleHooks
let tiles: Tile[] = []
let nextMark = CRUMBLE_FIRST_DELAY

/** Forgets every crumbling tile and starts the rhythm again. Call when a layout is built or restored. */
export function resetCrumble() {
  tiles = []
  nextMark = CRUMBLE_FIRST_DELAY
  setBossCasting(false)
}

/** Chooses the next tile to drop: under the traveller, on its route, on the way to the goal, or anywhere. */
function chooseTile(level: Level): number {
  const busy = new Set(tiles.map((t) => t.cell))
  const ok = (i: number) => {
    const c = level.cells[i]
    return !!c && c.walk && !c.gone && i !== level.goal && !busy.has(i)
  }
  const pick = (list: number[]) => {
    const good = list.filter(ok)
    return good.length > 0 ? good[Math.floor(Math.random() * good.length)] : -1
  }
  const here = hooks.standingCell()
  const roll = Math.random()
  let cell = -1
  // Standing still is dangerous...
  if (hooks.travellerIdle() && roll < 0.45) cell = pick([here])
  // ...and so is the road ahead.
  if (cell < 0 && roll < 0.8) {
    const ahead = hooks.route().slice(1, 5)
    const toGoal = (findPath(level, here, level.goal) ?? []).slice(1, 6)
    cell = pick(ahead.length > 0 ? ahead : toGoal)
  }
  if (cell < 0) cell = pick(level.cells.map((_, i) => i))
  return cell
}

function crumbleSystem(dt: number) {
  const level = hooks.level()
  if (!level) return

  nextMark -= dt
  if (nextMark <= 0) {
    nextMark = CRUMBLE_INTERVAL
    const cell = chooseTile(level)
    if (cell >= 0) tiles.push({ cell, phase: 'warn', timer: CRUMBLE_WARN })
  }
  setBossCasting(tiles.some((t) => t.phase === 'warn'))

  for (const t of tiles) {
    t.timer -= dt
    const c = level.cells[t.cell]
    if (!c) continue
    if (t.phase === 'warn') {
      // Shake harder and sag a little as the drop gets closer.
      const k = 1 - Math.max(0, t.timer) / CRUMBLE_WARN
      setCellLift(t.cell, Math.sin(t.timer * 50) * (0.03 + 0.1 * k) - 0.25 * k)
      if (t.timer <= 0) {
        c.gone = true
        t.phase = 'fall'
        t.timer = FALL_TIME
        if (hooks.standingCell() === t.cell) hooks.fall()
        else hooks.changed()
      }
    } else if (t.phase === 'fall') {
      const k = 1 - Math.max(0, t.timer) / FALL_TIME
      setCellLift(t.cell, -0.25 - DEPTH * k * k)
      if (t.timer <= 0) {
        buildCell(level, t.cell) // the tile is gone, so this just removes its pieces
        t.phase = 'gone'
        t.timer = CRUMBLE_REGROW
      }
    } else if (t.phase === 'gone') {
      if (t.timer <= 0) {
        c.gone = false
        buildCell(level, t.cell, -DEPTH)
        t.phase = 'rise'
        t.timer = RISE_TIME
      }
    } else {
      const k = Math.max(0, t.timer) / RISE_TIME
      setCellLift(t.cell, -DEPTH * k * k)
      if (t.timer <= 0) {
        t.timer = -999
        hooks.changed()
      }
    }
  }
  tiles = tiles.filter((t) => !(t.phase === 'rise' && t.timer <= -999))
}

export function setupCrumble(h: CrumbleHooks) {
  hooks = h
  engine.addSystem(crumbleSystem)
}
