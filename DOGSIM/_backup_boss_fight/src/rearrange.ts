import { engine } from '@dcl/sdk/ecs'
import { setBossCasting } from './boss'
import { buildCell, setCellLift } from './build'
import {
  REARRANGE_FIRST_DELAY,
  REARRANGE_INTERVAL,
  REARRANGE_LIFT,
  REARRANGE_SETTLE,
  REARRANGE_WARN
} from './config'
import { chooseMove, findPath, Level, Move, moveCells, withMove } from './level'

/** What the rearranging needs from the game. */
export type RearrangeHooks = {
  /** The current level, or null while nothing should be rearranged (for example between layouts). */
  level: () => Level | null
  /** The cell the traveller is on, or is walking into. */
  travellerCell: () => number
  /** True while the traveller is standing still. */
  travellerIdle: () => boolean
  /** Cells the boss must leave alone right now (the ones the traveller is walking across). */
  blocked: () => number[]
  /** Raises the traveller with the tile it is riding. */
  liftTraveller: (lift: number) => void
  /** Puts the traveller on a cell, after its tile was slid there. */
  carryTraveller: (cell: number) => void
  /** Called after the level data has changed. */
  changed: () => void
}

let hooks: RearrangeHooks
let phase: 'wait' | 'warn' | 'settle' = 'wait'
let timer = REARRANGE_FIRST_DELAY
let move: Move | null = null
let settling: number[] = []
let riding = false
let closedMoves = 0

/** Starts the rhythm again from the top. Call when a new layout is built. */
export function resetRearrange() {
  phase = 'wait'
  timer = REARRANGE_FIRST_DELAY
  move = null
  settling = []
  riding = false
  closedMoves = 0
  setBossCasting(false)
}

function rearrangeSystem(dt: number) {
  const level = hooks.level()
  if (!level) return
  timer -= dt

  if (phase === 'wait') {
    if (timer > 0) return
    const at = hooks.travellerCell()
    move = chooseMove(level, at, new Set(hooks.blocked()), Math.random, closedMoves >= 2)
    if (!move) {
      timer = 1
      return
    }
    riding = hooks.travellerIdle() && move.cell === at
    phase = 'warn'
    timer = REARRANGE_WARN
    setBossCasting(true)
    return
  }

  if (phase === 'warn' && move) {
    // The tile rises and trembles as a warning.
    const k = Math.min(1, 1 - timer / REARRANGE_WARN)
    const lift = REARRANGE_LIFT * k * k + Math.sin(timer * 40) * 0.04
    setCellLift(move.cell, lift)
    if (riding) hooks.liftTraveller(lift)
    if (timer > 0) return

    const cells = moveCells(move)
    const busy = hooks.blocked()
    const stillRiding = riding && hooks.travellerIdle() && hooks.travellerCell() === move.cell
    if (cells.some((c) => busy.includes(c)) || (riding && !stillRiding)) {
      // The traveller stepped onto (or off) the tile in the meantime, so put it back unchanged.
      settling = [move.cell]
      riding = false
    } else {
      const next = withMove(level, move)
      level.cells = next.cells
      level.active = next.active
      for (const c of cells) buildCell(level, c, REARRANGE_LIFT)
      settling = [move.to]
      if (riding) hooks.carryTraveller(move.to)
      hooks.changed()
      closedMoves = findPath(level, hooks.travellerCell(), level.goal) ? 0 : closedMoves + 1
    }
    phase = 'settle'
    timer = REARRANGE_SETTLE
    setBossCasting(false)
    return
  }

  if (phase === 'settle') {
    const lift = Math.max(0, (REARRANGE_LIFT * timer) / REARRANGE_SETTLE)
    for (const c of settling) setCellLift(c, lift)
    if (riding) hooks.liftTraveller(lift)
    if (timer > 0) return
    riding = false
    phase = 'wait'
    timer = REARRANGE_INTERVAL
  }
}

export function setupRearrange(h: RearrangeHooks) {
  hooks = h
  engine.addSystem(rearrangeSystem)
}
