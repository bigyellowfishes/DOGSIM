import {
  engine,
  Entity,
  InputAction,
  InputModifier,
  inputSystem,
  PointerEventType,
  PointerLock,
  PrimaryPointerInfo,
  Transform
} from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { setupBoss, spawnBoss } from './boss'
import { addPiece, buildCell, buildLevel, MODEL_ORIGIN } from './build'
import { resetCrumble, setupCrumble } from './crumble'
import { getCameraPosition, rotateView } from './camera'
import { BOSS_HITS, BOSS_MODE, HEARTS, CLICK_MAX_PIXELS, DRAG_SENSITIVITY, GOAL_PAUSE, MODEL_SCALE, WALK_SPEED } from './config'
import { resetRearrange, setupRearrange } from './rearrange'
import { CELL, cellCenter, findPath, generateLevel, GRID, indexOf, Level, MARGIN, pathPoints, Point } from './level'

/** Read by the UI. */
export const hud = { seed: 0, message: '', bossHealth: BOSS_HITS, hearts: HEARTS }

let level: Level
let walker: Entity
let currentCell = 0 // the cell the traveller stands on, or is walking into
let fromCell = 0 // the cell the traveller last stood in the middle of
let position: Point // where the traveller is right now (full-size level coordinates)
let queue: Point[] = [] // points still to walk through
let goalTimer = -1
let fallTimer = -1 // counts down while the traveller is falling

let pressed = false
let dragPixels = 0
let pickedCell = -1

/** Builds a fresh random layout and puts the traveller on its start tile. */
export function newGame(seed: number = Date.now() % 2147483647) {
  level = generateLevel(seed)
  hud.seed = seed
  hud.message = ''
  queue = []
  goalTimer = -1
  fallTimer = -1
  pickedCell = -1
  currentCell = level.start
  fromCell = level.start
  resetRearrange()
  resetCrumble()
  position = cellCenter(level, level.start)
  buildLevel(level, (cell) => {
    pickedCell = cell
  })
  walker = addPiece(level.theme, 'walker', Vector3.create(position.x, position.y, position.z))
  spawnBoss(level.theme)
}

/** Walks the traveller to a cell along the shortest route, if there is one. */
function travelTo(cell: number, rerouting = false) {
  if (goalTimer >= 0 || fallTimer >= 0) return
  // Finish walking into the current cell, then follow the new route.
  const keep = queue.length > 0 && !queue[0].center ? queue.slice(0, 2) : queue.slice(0, 1)
  const path = findPath(level, currentCell, cell)
  if (!path) {
    hud.message = rerouting ? 'The boss cut the path' : 'No way there right now'
    if (rerouting) queue = keep
    return
  }
  hud.message = ''
  queue = keep.concat(pathPoints(level, path))
}

/** The cell that is physically under the traveller right now. */
function standingCell(): number {
  return queue.length === 0 || queue[0].center ? currentCell : fromCell
}

/** The tile under the traveller dropped away: lose a heart and fall. */
function fall() {
  queue = []
  hud.hearts -= 1
  hud.message = hud.hearts > 0 ? 'The ground gave way!' : 'The boss wins...'
  fallTimer = 1.4
}

/** After a fall: back to the start of this layout with every tile restored, or a fresh fight at zero hearts. */
function recover() {
  if (hud.hearts <= 0) {
    hud.hearts = HEARTS
    hud.bossHealth = BOSS_HITS
    newGame()
    return
  }
  level.cells.forEach((c, i) => {
    if (c && c.gone) {
      c.gone = false
      buildCell(level, i)
    }
  })
  resetCrumble()
  fallTimer = -1
  currentCell = level.start
  fromCell = level.start
  position = cellCenter(level, level.start)
  Transform.getMutable(walker).position = Vector3.create(position.x, position.y, position.z)
  hud.message = ''
}

/** The level changed under a walking traveller: re-plan, or back off a tile that is no longer there. */
function levelChanged() {
  if (queue.length === 0) return
  const destination = queue[queue.length - 1].cell
  if (level.cells[currentCell]?.gone) {
    // The tile being walked onto has gone. Turn back to the one just left.
    currentCell = fromCell
    queue = [cellCenter(level, fromCell)]
    hud.message = 'The boss cut the path'
    return
  }
  travelTo(destination, true)
}

function travelSystem(dt: number) {
  if (fallTimer >= 0) {
    fallTimer -= dt
    const t = Transform.getMutable(walker)
    t.position = Vector3.create(t.position.x, t.position.y - 14 * dt, t.position.z)
    if (fallTimer < 0) recover()
    return
  }
  if (goalTimer >= 0) {
    goalTimer -= dt
    if (goalTimer < 0) {
      if (hud.bossHealth <= 0) {
        hud.bossHealth = BOSS_HITS
        hud.hearts = HEARTS
      }
      newGame()
    }
    return
  }
  let budget = WALK_SPEED * dt
  let moved = false
  while (queue.length > 0 && budget > 0) {
    const next = queue[0]
    currentCell = next.cell
    const dx = next.x - position.x
    const dy = next.y - position.y
    const dz = next.z - position.z
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
    const t = Transform.getMutable(walker)
    if (Math.abs(dx) + Math.abs(dz) > 0.001) {
      t.rotation = Quaternion.fromEulerDegrees(0, (Math.atan2(dx, dz) * 180) / Math.PI, 0)
    }
    if (length <= budget) {
      position = next
      if (next.center) fromCell = next.cell
      budget -= length
      queue.shift()
    } else {
      const k = budget / length
      position = { ...position, x: position.x + dx * k, y: position.y + dy * k, z: position.z + dz * k }
      budget = 0
    }
    t.position = Vector3.create(position.x, position.y, position.z)
    moved = true
  }
  if (moved && queue.length === 0 && currentCell === level.goal) {
    hud.bossHealth -= 1
    if (hud.bossHealth <= 0) {
      hud.message = 'The boss is defeated!'
      goalTimer = GOAL_PAUSE * 2.5
    } else {
      hud.message = 'A hit! The boss reshapes the world...'
      goalTimer = GOAL_PAUSE
    }
  }
}

/**
 * Finds the walkable cell under the cursor by marching along the cursor ray through the level's
 * height map. Used when the engine's own pointer event did not report a piece.
 */
function pickUnderCursor(): number {
  const dir = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.worldRayDirection
  if (!dir) return -1
  const cam = getCameraPosition()
  for (let d = 4; d < 16; d += 0.01) {
    const x = (cam.x + dir.x * d - MODEL_ORIGIN.x) / MODEL_SCALE
    const y = (cam.y + dir.y * d - MODEL_ORIGIN.y) / MODEL_SCALE
    const z = (cam.z + dir.z * d - MODEL_ORIGIN.z) / MODEL_SCALE
    if (y < 0) return -1
    const cx = Math.floor((x - MARGIN) / CELL)
    const cz = Math.floor((z - MARGIN) / CELL)
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) continue
    const c = level.cells[indexOf(cx, cz)]
    if (!c || c.gone) continue
    let top = c.h
    if (c.kind === 'stairs') {
      const fx = (x - MARGIN) / CELL - cx
      const fz = (z - MARGIN) / CELL - cz
      top += [fx, fz, 1 - fx, 1 - fz][c.dir]
    }
    if (y <= top) return c.walk ? indexOf(cx, cz) : -1
  }
  return -1
}

/** Drag = rotate the view. Press and release without moving = travel to the piece under the cursor. */
function inputSystemUpdate() {
  // Keep the cursor free so it can point at tiles.
  if (PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked) {
    PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  }

  const down = inputSystem.isPressed(InputAction.IA_POINTER)
  if (down && !pressed) dragPixels = 0
  if (down) {
    const delta = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.screenDelta
    if (delta) {
      dragPixels += Math.abs(delta.x) + Math.abs(delta.y)
      if (dragPixels > CLICK_MAX_PIXELS) rotateView(-delta.x * DRAG_SENSITIVITY)
    }
  }
  if (!down && pressed) {
    if (dragPixels <= CLICK_MAX_PIXELS) {
      const cell = pickedCell >= 0 ? pickedCell : pickUnderCursor()
      if (cell >= 0) travelTo(cell)
    }
    pickedCell = -1
  }
  pressed = down

  // Keyboard fallback: E and F turn the view a quarter turn.
  if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) rotateView(90)
  if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) rotateView(-90)
}

export function setupGame() {
  // The real avatar stays put (hidden under the backdrop); the traveller moves by clicking.
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  engine.addSystem(inputSystemUpdate)
  engine.addSystem(travelSystem)
  setupRearrange({
    level: () => (BOSS_MODE === 'rearrange' && goalTimer < 0 && fallTimer < 0 ? level : null),
    travellerCell: () => currentCell,
    travellerIdle: () => queue.length === 0,
    blocked: () => (queue.length === 0 ? [] : [fromCell, currentCell]),
    liftTraveller: (lift) => {
      Transform.getMutable(walker).position = Vector3.create(position.x, position.y + lift, position.z)
    },
    carryTraveller: (cell) => {
      currentCell = cell
      fromCell = cell
      position = cellCenter(level, cell)
    },
    changed: levelChanged
  })
  setupCrumble({
    level: () => (BOSS_MODE === 'crumble' && goalTimer < 0 && fallTimer < 0 ? level : null),
    standingCell,
    travellerIdle: () => queue.length === 0,
    route: () => queue.filter((p) => p.center).map((p) => p.cell),
    fall,
    changed: levelChanged
  })
  setupBoss()
  newGame()
}
