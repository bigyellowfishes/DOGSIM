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
import {
  flyToPark,
  flyToRoom,
  getCameraPosition,
  isTurning,
  PARK_FLY_SECONDS,
  rotateView,
  turnToNeighbour,
  worldDirToRoomFrame,
  zoomView
} from './camera'
import { getParkRoot, PARK_ARRIVE, PARK_HOME, PARK_Y, showPark } from './park'
import { buildDog, buildVet, DogModel, EYE_SCALE_DOG, EYE_SCALE_VET, VetModel } from './characters'
import {
  CLICK_MAX_PIXELS,
  DRAG_SENSITIVITY,
  ROTATE_KEY_SPEED,
  ROTATE_STEP,
  ZOOM_DRAG_PIXELS,
  DOG_SPEED,
  DOG_TROT_SPEED,
  FLOOR_Y,
  ROOM_MIN,
  MAX_HAPPY,
  PET_DISTANCE,
  PET_TIME,
  VET_SPEED
} from './config'
import {
  bubbleAt,
  say as sayAnywhere,
  setDogSpace,
  setPlayerSpace,
  showMarker,
  spawnHeart as heartAnywhere
} from './effects'
import { group, part, setPos, setRot, setScale, turnTowards, yawTo } from './parts'
import { BATH_FRONT, BATH_POOL } from './bath'
import { adoptions, arrivals } from './kennels'
import { groundAt, NAP_TOP, napWaypoint, onNapPlatform } from './mainroom'
import {
  BED,
  EXITS,
  getCurrentRoom,
  hideRooms,
  isFree,
  nearestFree,
  neighbour,
  PARK_SPACE,
  ROOM_BATH,
  ROOM_MAIN,
  ROOMS,
  showRoom,
  UP_TILE
} from './room'

/** Read by the UI. */
export const hud = {
  pets: 0,
  happy: 1,
  arrived: 0,
  adopted: 0,
  /** True once the player has clicked the pup; shows its happiness. */
  selected: false,
  /** True while the action menu is floating over the pup. */
  menu: false,
  /** Name of the room the vet is in. */
  room: 'Main Room',
  message: 'Click to walk  ·  Click the pup for pets  ·  Drag sideways to spin  ·  Drag up/down to zoom'
}

type P = { x: number; z: number }
const VET_R = 0.12
const DOG_R = 0.13

let vet: VetModel
let dog: DogModel
let time = 0

// The vet (the player).
const vetPos: P = { x: 7.3, z: 7.1 }
let vetYaw = 45
let vetTarget: P | null = null
let vetMoving = false
let wantsToPet = false
let petTimer = -1
let heartTimer = 0
let handReach = 0 // 0 = hand at side, 1 = hand on the pup's head
let vetBlink = 2

// The pup.
// away   = tucked inside the arrivals kennel, waiting to come in
// arrive = trotting out of the arrivals kennel
// leave  = heading into the adoptions kennel to meet a new family
// listen = sitting and looking up while the action menu is open
// sit / eat / drink / play / wash = doing what the player picked from the menu
type DogState =
  | 'idle'
  | 'walk'
  | 'wait'
  | 'petted'
  | 'happy'
  | 'nap'
  | 'away'
  | 'arrive'
  | 'leave'
  | 'listen'
  | 'sit'
  | 'eat'
  | 'drink'
  | 'play'
  | 'wash'
  | 'follow'

/** The actions in the pup's menu. */
export type DogAction = 'Pet' | 'Sit' | 'Follow' | 'Wash' | 'Eat' | 'Drink' | 'Play' | 'Sleep'
export const DOG_ACTIONS: DogAction[] = ['Pet', 'Sit', 'Follow', 'Wash', 'Eat', 'Drink', 'Play', 'Sleep']
const dogPos: P = { x: 8.3, z: 8.2 }
let dogYaw = 200
let dogState: DogState = 'away'
let dogTimer = 1.2
let dogTarget: P | null = null
let dogSpeed = DOG_SPEED
let dogMoving = false
let dogWalkPhase = 0
let dogBlink = 3
let goingToBed = false
let happyDecay = 0
let pose = { sit: 0, lie: 0, joy: 0 } // eased pose weights
let doorPhase: 'walk' | 'door' | 'through' = 'walk'
let dogY = FLOOR_Y // raised while hopping into and splashing in the pool
let dogRoom = ROOM_MAIN // which room the pup is in
let vetExitDir = 0 // +1 / -1 while the vet walks to the right / left exit to change rooms

// Up in the park.
let inPark = false
let parkReturnRoom = ROOM_MAIN // the room to go back down to
let parkTimer = 0 // counts down while the camera glides; then the space left behind is hidden
let upArmed = false // the up-arrow only fires once the vet has stepped off it and back on
let homeArmed = false

/** Where the vet's walking checks happen: the current room, or the park. */
function vetSpace() {
  return inPark ? PARK_SPACE : getCurrentRoom()
}

/** Step on the arrow tile: glide up to the park. */
function goUpToPark() {
  stopPetting()
  closeMenu()
  hud.selected = false
  vetExitDir = 0
  parkReturnRoom = getCurrentRoom()
  inPark = true
  homeArmed = false
  showPark(true)
  flyToPark()
  parkTimer = PARK_FLY_SECONDS
  vetPos.x = PARK_ARRIVE.x
  vetPos.z = PARK_ARRIVE.z
  vetTarget = { x: PARK_ARRIVE.x - 0.4, z: PARK_ARRIVE.z - 0.4 }
  vetYaw = 225
  hud.room = 'Park'
  // A following pup rides up too.
  if (dogState === 'follow' && dogRoom === parkReturnRoom) {
    dogParkFrom = parkReturnRoom
    dogRoom = PARK_SPACE
    dogPos.x = PARK_ARRIVE.x + 0.3
    dogPos.z = PARK_ARRIVE.z + 0.3
    dogY = PARK_Y
    dogYaw = 225
  }
}

/** Step on the little house in the park: glide back down to the room you came from. */
function goDownToRoom() {
  inPark = false
  upArmed = false
  showRoom(parkReturnRoom)
  flyToRoom()
  parkTimer = PARK_FLY_SECONDS
  vetPos.x = ROOM_MIN + 0.65
  vetPos.z = ROOM_MIN + 0.65
  vetTarget = { x: ROOM_MIN + 0.9, z: ROOM_MIN + 0.9 }
  vetYaw = 45
  hud.room = ROOMS[parkReturnRoom].name
  // ...and back down again.
  if (dogState === 'follow' && dogRoom === PARK_SPACE) {
    dogRoom = parkReturnRoom
    dogPos.x = ROOM_MIN + 0.45
    dogPos.z = ROOM_MIN + 0.95
    dogY = FLOOR_Y
    dogYaw = 45
  }
}

let dogParkFrom = ROOM_MAIN // the room the pup came up to the park from

/** The floor height wherever the pup is. */
function dogFloor() {
  return groundIn(dogRoom, dogPos.x, dogPos.z)
}

/** Ground height at (x, z) in a room or the park (the main room has its raised nap area). */
function groundIn(space: number, x: number, z: number) {
  if (space === PARK_SPACE) return PARK_Y
  if (space === ROOM_MAIN) return groundAt(x, z)
  return FLOOR_Y
}

let vetY = FLOOR_Y // eased towards the ground height, so steps are climbed smoothly

/** The root entity of a room, or of the park. */
function spaceRoot(space: number) {
  return space === PARK_SPACE ? getParkRoot() : ROOMS[space].root
}
const activeProps: Entity[] = [] // bowls / ball currently out

/** Speech bubble over the pup, only if you're in the same room to see it. */
function say(text: string, seconds?: number) {
  if (dogRoom === vetSpace()) sayAnywhere(text, seconds)
}

function spawnHeart(x: number, y: number, z: number) {
  if (dogRoom === vetSpace()) heartAnywhere(x, y, z)
}

/** Keeps an entity hanging off a room's root, so it shows (and moves) with that room. */
function setRoomParent(e: Entity, room: number) {
  const t = Transform.getMutable(e)
  const root = spaceRoot(room)
  if (t.parent !== root) t.parent = root
}

/**
 * Walks the pup out of its room towards another room, one neighbour at a time, going out by the
 * left or right exit (whichever is the shorter way round). Returns true once it is in toRoom.
 */
function dogGoThroughDoor(toRoom: number, dt: number): boolean {
  if (dogRoom === toRoom) return true
  if (dogRoom === PARK_SPACE) {
    // Up in the park: trot to the little house and hop back down to the room it came up from.
    const home = { x: PARK_HOME.x, z: PARK_HOME.z }
    const moved = stepTowards(dogPos, home, DOG_TROT_SPEED * dt, DOG_R, true)
    dogSpeed = DOG_TROT_SPEED
    if (moved > 0) {
      dogMoving = true
      dogYaw = turnTowards(dogYaw, yawTo(home.x - dogPos.x, home.z - dogPos.z), dt * 8)
    }
    if ((home.x - dogPos.x) ** 2 + (home.z - dogPos.z) ** 2 < 0.01 || moved === 0) {
      dogRoom = dogParkFrom
      dogPos.x = ROOM_MIN + 0.45
      dogPos.z = ROOM_MIN + 0.45
      dogY = FLOOR_Y
    }
    return dogRoom === toRoom
  }
  const ahead = (toRoom - dogRoom + ROOMS.length) % ROOMS.length
  const dir = ahead === ROOMS.length - 1 ? -1 : 1
  const exit = dir > 0 ? EXITS.right : EXITS.left
  const moved = stepTowards(dogPos, exit, DOG_TROT_SPEED * dt, DOG_R, true)
  dogSpeed = DOG_TROT_SPEED
  if (moved > 0) {
    dogMoving = true
    dogYaw = turnTowards(dogYaw, yawTo(exit.x - dogPos.x, exit.z - dogPos.z), dt * 8)
  }
  const close = (exit.x - dogPos.x) ** 2 + (exit.z - dogPos.z) ** 2 < 0.0004
  if (close || moved === 0) {
    // Step across into the neighbour, arriving at its opposite exit and facing into the room.
    dogRoom = neighbour(dogRoom, dir)
    const entry = dir > 0 ? EXITS.left : EXITS.right
    dogPos.x = entry.x
    dogPos.z = entry.z
    dogYaw = dir > 0 ? 90 : 0
  }
  return dogRoom === toRoom
}
let shake = 0 // side-to-side wiggle (degrees) for splashing
let careAfterNap = false // a nap picked from the menu counts as care

// Props that pop up for menu actions.
let foodBowl: Entity
let waterBowl: Entity
let ball: Entity
let throwsLeft = 0
const ballFrom = { x: 0, z: 0 }
const ballTo = { x: 0, z: 0 }
let ballT = 1 // 0..1 while flying, 1 = landed
let washPhase: 'walk' | 'in' | 'splash' | 'out' = 'walk'
let hopT = 0

// ---------------------------------------------------------------- dev menu

/** Dev: bring a pup in through the arrivals door now (if there isn't one already). */
export function devSpawnDog() {
  if (dogState !== 'away') {
    hud.message = 'Dev: there is already a pup here.'
    return
  }
  dogTimer = 0
}

/** Dev: make the pup vanish on the spot. It stays gone until spawned again. */
export function devDespawnDog() {
  if (dogState === 'away') {
    hud.message = 'Dev: no pup to despawn.'
    return
  }
  stopPetting()
  vetTarget = null
  arrivals.setOpen(false)
  adoptions.setOpen(false)
  hideProps()
  dogY = FLOOR_Y
  dogRoom = ROOM_MAIN
  dogState = 'away'
  dogTimer = Infinity
  hud.selected = false
  hud.menu = false
  hud.message = 'Dev: pup despawned.'
}

/** Dev: send the pup straight to the adoptions door. */
export function devAdoptDog() {
  if (!dogInRoom()) {
    hud.message = 'Dev: the pup needs to be in the room first.'
    return
  }
  stopPetting()
  hideProps()
  dogState = 'leave'
  hud.selected = false
  hud.menu = false
  doorPhase = 'walk'
  hud.message = 'Dev: off to meet a new family...'
}

/** True while the pup is in the room and can be clicked and petted. */
function dogInRoom() {
  return dogState !== 'away' && dogState !== 'arrive' && dogState !== 'leave' && dogState !== 'wash'
}

/** Visible only once it has come through a door (it's tucked away inside a kennel otherwise). */
function dogVisible() {
  return dogState !== 'away' && dogRoom === vetSpace()
}

/** Moves straight towards a point, ignoring furniture (for walking through kennel doors). */
function walkStraight(p: P, target: P, distance: number): boolean {
  const dx = target.x - p.x
  const dz = target.z - p.z
  const len = Math.sqrt(dx * dx + dz * dz)
  if (len <= distance) {
    p.x = target.x
    p.z = target.z
    return true
  }
  p.x += (dx / len) * distance
  p.z += (dz / len) * distance
  return false
}

let wasDown = false

export function setupGame() {
  // The real avatar stays put (hidden under the backdrop); the vet moves by clicking.
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  vet = buildVet(vetPos.x, vetPos.z)
  dogPos.x = arrivals.inside.x
  dogPos.z = arrivals.inside.z
  dog = buildDog(dogPos.x, dogPos.z)
  buildProps()
  engine.addSystem(inputSystemUpdate)
  engine.addSystem(vetSystem)
  engine.addSystem(dogSystem)
}

// ---------------------------------------------------------------- input

let dragPixels = 0
let zoomDrag = 0
let uiPressed = false

/** Called by the on-screen camera buttons, so the same press doesn't also walk the vet. */
export function markUiPress() {
  uiPressed = true
}

/**
 * Mouse: drag sideways to orbit the room; a press that barely moves is a click (walk or pet).
 * Keys: A/D or E/F orbit, W/S zoom. The on-screen buttons do both too.
 */
function inputSystemUpdate(dt: number) {
  // Keep the cursor free so it can point into the room.
  if (PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked) {
    PointerLock.createOrReplace(engine.CameraEntity, { isPointerLocked: false })
  }

  const down = inputSystem.isPressed(InputAction.IA_POINTER)
  if (down && !wasDown) {
    dragPixels = 0
    zoomDrag = 0
  }
  if (down) {
    const delta = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.screenDelta
    if (delta) {
      dragPixels += Math.abs(delta.x) + Math.abs(delta.y)
      if (dragPixels > CLICK_MAX_PIXELS && !uiPressed) {
        // Sideways spins the room; up/down zooms (drag up = closer), the nearest thing to a
        // scroll wheel, which Decentraland doesn't pass to scenes.
        rotateView(-delta.x * DRAG_SENSITIVITY)
        zoomDrag += delta.y
        while (Math.abs(zoomDrag) >= ZOOM_DRAG_PIXELS) {
          const s = Math.sign(zoomDrag)
          zoomView(s)
          zoomDrag -= s * ZOOM_DRAG_PIXELS
        }
      }
    }
  }
  if (!down && wasDown) {
    if (dragPixels <= CLICK_MAX_PIXELS && !uiPressed) handleClick()
    uiPressed = false
  }
  wasDown = down

  if (inputSystem.isPressed(InputAction.IA_LEFT)) rotateView(ROTATE_KEY_SPEED * dt)
  if (inputSystem.isPressed(InputAction.IA_RIGHT)) rotateView(-ROTATE_KEY_SPEED * dt)
  if (inputSystem.isTriggered(InputAction.IA_FORWARD, PointerEventType.PET_DOWN)) zoomView(-1)
  if (inputSystem.isTriggered(InputAction.IA_BACKWARD, PointerEventType.PET_DOWN)) zoomView(1)
  if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) rotateView(ROTATE_STEP)
  if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) rotateView(-ROTATE_STEP)
}

function handleClick() {
  const worldDir = PrimaryPointerInfo.getOrNull(engine.RootEntity)?.worldRayDirection
  if (!worldDir || isTurning()) return
  // Work in the room frame, like everything else.
  const dir = worldDirToRoomFrame(worldDir)
  const cam = getCameraPosition()

  // Did the click land on the pup? (A sphere around its body and head.)
  const cx = dogPos.x - cam.x
  const cy = dogY + 0.2 - cam.y
  const cz = dogPos.z - cam.z
  const len = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z) || 1
  const along = (cx * dir.x + cy * dir.y + cz * dir.z) / len
  if (along > 0) {
    const px = cx - (dir.x / len) * along
    const py = cy - (dir.y / len) * along
    const pz = cz - (dir.z / len) * along
    if (dogVisible() && px * px + py * py + pz * pz < 0.24 * 0.24) {
      if (!dogInRoom()) return
      openMenu()
      return
    }
  }

  if (inPark) {
    // Up in the park: just walk to where the ray meets the lawn.
    if (dir.y >= -0.001) return
    const t = (PARK_Y - cam.y) / dir.y
    const hit = nearestFree(cam.x + dir.x * t, cam.z + dir.z * t, VET_R, PARK_SPACE)
    stopPetting()
    closeMenu()
    hud.selected = false
    vetTarget = hit
    showMarker(hit.x, hit.z, PARK_Y)
    return
  }

  // Otherwise walk to where the ray meets the floor (or the top of the nap platform).
  if (dir.y >= -0.001) return
  let t = (FLOOR_Y - cam.y) / dir.y
  if (getCurrentRoom() === ROOM_MAIN) {
    const tTop = (NAP_TOP - cam.y) / dir.y
    if (onNapPlatform(cam.x + dir.x * tTop, cam.z + dir.z * tTop)) t = tTop
  }
  const fx = cam.x + dir.x * t
  const fz = cam.z + dir.z * t
  stopPetting()
  closeMenu()
  hud.selected = false

  // Clicked the middle of an open edge? Walk over and cross into the neighbouring room.
  vetExitDir = 0
  for (const [exit, d] of [
    [EXITS.left, -1],
    [EXITS.right, 1]
  ] as [{ x: number; z: number }, number][]) {
    if ((fx - exit.x) ** 2 + (fz - exit.z) ** 2 < EXITS.reach * EXITS.reach) {
      vetExitDir = d
      vetTarget = { x: exit.x, z: exit.z }
      showMarker(exit.x, exit.z)
      return
    }
  }

  const hit = nearestFree(fx, fz, VET_R)
  vetTarget = hit
  showMarker(hit.x, hit.z)
}

/** Walk over to the pup and give it pets. */
function goPet() {
  if (!dogInRoom()) {
    wantsToPet = false
    return
  }
  // Pick a free spot next to the pup, preferring the side the vet is already on.
  const base = Math.atan2(vetPos.z - dogPos.z, vetPos.x - dogPos.x)
  for (const off of [0, 35, -35, 70, -70, 105, -105, 140, -140, 180]) {
    const a = base + (off * Math.PI) / 180
    const spot = { x: dogPos.x + Math.cos(a) * PET_DISTANCE, z: dogPos.z + Math.sin(a) * PET_DISTANCE }
    if (isFree(spot.x, spot.z, VET_R)) {
      wantsToPet = true
      vetTarget = spot
      if (dogState !== 'petted') {
        dogState = 'wait'
        dogTarget = null
        goingToBed = false
      }
      showMarker(spot.x, spot.z)
      return
    }
  }
  hud.message = 'The pup is tucked away. Try again in a moment!'
}

function stopPetting() {
  wantsToPet = false
  if (dogState === 'petted') {
    dogState = 'happy'
    dogTimer = 0.9
  } else if (dogState === 'wait') {
    dogState = 'idle'
    dogTimer = 1
  }
  petTimer = -1
}

// ---------------------------------------------------------------- action menu

/** True while the pup is following the vet (the menu then offers "Unfollow"). */
export function isDogFollowing() {
  return dogState === 'follow'
}

/** True while the pup is in view in the room you're in (the menu only shows then). */
export function isDogShown() {
  return dogVisible()
}

/** Where the menu floats: just above the pup's ears. */
export function menuAnchor() {
  return { x: dogPos.x, y: dogY + 0.62, z: dogPos.z }
}

function openMenu() {
  vetExitDir = 0
  hud.selected = true
  hud.menu = true
  // Sit and look up attentively while the player chooses.
  if (dogState === 'idle' || dogState === 'walk' || dogState === 'nap') {
    dogState = 'listen'
    dogTarget = null
    goingToBed = false
  }
}

function closeMenu() {
  hud.menu = false
  if (dogState === 'listen') {
    dogState = 'idle'
    dogTimer = 1
  }
}

/** One step of care: a heart of happiness. */
function care() {
  hud.happy = Math.min(MAX_HAPPY, hud.happy + 1)
  happyDecay = 0
}

/** Finishes an action with the usual happy spin (which also checks for adoption). */
function finishAction(line?: string) {
  hideProps()
  care()
  dogState = 'happy'
  dogTimer = 0.9
  if (line) say(line, 1.2)
}

/** Called by the menu buttons. */
export function doAction(action: DogAction) {
  hud.menu = false
  if (!dogInRoom()) return
  // Follow is a toggle: picking it again (shown as "Unfollow") lets the pup potter about again.
  if (action === 'Follow' && dogState === 'follow') {
    dogState = 'idle'
    dogTimer = 1.5
    say('Okay!', 1.2)
    return
  }
  stopPetting()
  hideProps()
  careAfterNap = false
  dogTarget = null
  goingToBed = false
  switch (action) {
    case 'Pet':
      dogState = 'idle'
      goPet()
      break
    case 'Sit':
      dogState = 'sit'
      dogTimer = 4
      say('*sits*', 1.4)
      break
    case 'Eat':
      placeInFront(foodBowl)
      dogState = 'eat'
      dogTimer = 3.5
      say('Nom nom!', 1.5)
      break
    case 'Drink':
      placeInFront(waterBowl)
      dogState = 'drink'
      dogTimer = 3
      say('Slurp!', 1.4)
      break
    case 'Play':
      throwsLeft = 3
      throwBall()
      dogState = 'play'
      say('Ball!!', 1.2)
      break
    case 'Wash':
      dogState = 'wash'
      washPhase = 'walk'
      break
    case 'Follow':
      dogState = 'follow'
      say('Coming!', 1.3)
      break
    case 'Sleep':
      dogState = 'nap'
      dogTimer = 8
      careAfterNap = true
      say('zzz', 2.5)
      break
  }
}

function buildProps() {
  foodBowl = group(undefined, [8, -5, 8])
  part(foodBowl, 'cyl', [0, 0.03, 0], [0.17, 0.06, 0.17], '#FF8FAB')
  for (const [dx, dz] of [
    [-0.03, 0],
    [0.03, 0.02],
    [0, -0.03],
    [0.01, 0.035],
    [-0.035, -0.03],
    [0.035, -0.02]
  ]) {
    part(foodBowl, 'sphere', [dx, 0.065, dz], [0.035, 0.03, 0.035], '#C98B5B')
  }
  waterBowl = group(undefined, [8, -5, 8])
  part(waterBowl, 'cyl', [0, 0.03, 0], [0.17, 0.06, 0.17], '#8BD3C7')
  part(waterBowl, 'cyl', [0, 0.058, 0], [0.13, 0.01, 0.13], '#7FC8F8', [0, 0, 0], 0.5)
  ball = group(undefined, [8, -5, 8])
  part(ball, 'sphere', [0, 0, 0], [0.09, 0.09, 0.09], '#FF8F8F')
  part(ball, 'sphere', [0, 0, 0], [0.093, 0.026, 0.093], '#FFE066', [20, 0, 15])
  hideProps()
}

function hideProps() {
  activeProps.length = 0
  for (const e of [foodBowl, waterBowl, ball]) {
    if (e === undefined) continue
    setPos(e, 8, -5, 8)
    setScale(e, 0, 0, 0)
  }
}

/** Props are only visible while you're in the same room as the pup. */
function showActiveProps() {
  for (const e of activeProps) {
    setRoomParent(e, dogRoom)
    setScale(e, 1, 1, 1)
  }
}

/** Puts a bowl on the floor just in front of the pup's nose. */
function placeInFront(e: Entity) {
  const a = (dogYaw * Math.PI) / 180
  setPos(e, dogPos.x + Math.sin(a) * 0.27, dogFloor(), dogPos.z + Math.cos(a) * 0.27)
  activeProps.push(e)
}

/** Tosses the ball to a fresh spot somewhere in the room. */
function throwBall() {
  ballFrom.x = dogPos.x
  ballFrom.z = dogPos.z
  ballTo.x = dogPos.x
  ballTo.z = dogPos.z
  for (let i = 0; i < 20; i++) {
    const a = Math.random() * Math.PI * 2
    const d = 0.6 + Math.random() * 0.6
    const x = dogPos.x + Math.cos(a) * d
    const z = dogPos.z + Math.sin(a) * d
    if (isFree(x, z, 0.12, true, dogRoom)) {
      ballTo.x = x
      ballTo.z = z
      break
    }
  }
  ballT = 0
  if (activeProps.indexOf(ball) < 0) activeProps.push(ball)
}

// ---------------------------------------------------------------- movement

/** Steps from p towards target, sliding along furniture. Returns how far it actually moved. */
function stepTowards(p: P, goal: P, distance: number, r: number, isDog: boolean): number {
  const space = isDog ? dogRoom : vetSpace()
  // In the main room, getting on or off the nap platform means going via its stairs.
  const target = space === ROOM_MAIN ? napWaypoint(p, goal) : goal
  const dx = target.x - p.x
  const dz = target.z - p.z
  const len = Math.sqrt(dx * dx + dz * dz)
  if (len < 1e-4) return 0
  const m = Math.min(distance, len)
  const nx = p.x + (dx / len) * m
  const nz = p.z + (dz / len) * m
  const tries: P[] = [
    { x: nx, z: nz },
    { x: nx, z: p.z },
    { x: p.x, z: nz }
  ]
  for (const t of tries) {
    if (isFree(t.x, t.z, r, isDog, space)) {
      const moved = Math.abs(t.x - p.x) + Math.abs(t.z - p.z)
      p.x = t.x
      p.z = t.z
      return moved
    }
  }
  return 0
}

// ---------------------------------------------------------------- vet

function vetSystem(dt: number) {
  time += dt
  vetMoving = false

  if (vetTarget) {
    const moved = stepTowards(vetPos, vetTarget, VET_SPEED * dt, VET_R, false)
    const dx = vetTarget.x - vetPos.x
    const dz = vetTarget.z - vetPos.z
    if (moved > 0) {
      vetMoving = true
      vetYaw = turnTowards(vetYaw, yawTo(dx, dz), dt * 12)
    }
    if (dx * dx + dz * dz < 0.0004 || moved === 0) {
      vetTarget = null
      if (wantsToPet) arrivedAtDog()
      if (vetExitDir !== 0) crossToNeighbour(vetExitDir)
    }
  }

  if (petTimer >= 0) {
    petTimer -= dt
    vetYaw = turnTowards(vetYaw, yawTo(dogPos.x - vetPos.x, dogPos.z - vetPos.z), dt * 10)
    heartTimer -= dt
    if (heartTimer <= 0) {
      heartTimer = 0.26
      spawnHeart(dogPos.x, dogY + 0.48, dogPos.z)
    }
    if (petTimer < 0) {
      wantsToPet = false
      dogState = 'happy'
      dogTimer = 0.9
      say('Arf! <3', 1.1)
    }
  }

  // Pose: bouncy walk, gentle breathing when still, lean in to pet.
  const petting = petTimer >= 0
  handReach += ((petting ? 1 : 0) - handReach) * Math.min(1, dt * 8)
  const walk = vetMoving ? time * 13 : 0
  const bounce = vetMoving ? Math.abs(Math.sin(walk)) * 0.03 : 0
  const breathe = 1 + Math.sin(time * 2.2) * 0.015
  const vetRootParent = inPark ? getParkRoot() : ROOMS[getCurrentRoom()].root
  if (Transform.get(vet.root).parent !== vetRootParent) Transform.getMutable(vet.root).parent = vetRootParent
  setPlayerSpace(vetRootParent)
  const vetGround = groundIn(vetSpace(), vetPos.x, vetPos.z)
  // Snap when changing level a long way (park trips); otherwise ease up and down steps.
  vetY = Math.abs(vetGround - vetY) > 0.5 ? vetGround : vetY + (vetGround - vetY) * Math.min(1, dt * 14)
  setPos(vet.root, vetPos.x, vetY, vetPos.z)

  // Once the glide has finished, hide whatever was left behind.
  if (parkTimer > 0) {
    parkTimer -= dt
    if (parkTimer <= 0) {
      if (inPark) hideRooms()
      else showPark(false)
    }
  }

  // The arrow tile (rooms) and the little house (park) send you up and down.
  if (!inPark) {
    const onTile = vetPos.x < UP_TILE.x1 && vetPos.z < UP_TILE.z1
    if (onTile && upArmed && !isTurning() && parkTimer <= 0) goUpToPark()
    else if (!onTile) upArmed = true
  } else {
    const onHome = (vetPos.x - PARK_HOME.x) ** 2 + (vetPos.z - PARK_HOME.z) ** 2 < PARK_HOME.r * PARK_HOME.r
    if (onHome && homeArmed && parkTimer <= 0) goDownToRoom()
    else if (!onHome) homeArmed = true
  }
  setRot(vet.root, 0, vetYaw, 0)
  setPos(vet.body, 0, bounce, 0)
  setRot(vet.body, handReach * 10, 0, vetMoving ? Math.sin(walk) * 6 : 0)
  setScale(vet.body, 1, breathe, 1)
  setPos(vet.footL, -0.045, 0.022 + (vetMoving ? Math.max(0, Math.sin(walk)) * 0.03 : 0), 0.01 + (vetMoving ? Math.sin(walk) * 0.03 : 0))
  setPos(vet.footR, 0.045, 0.022 + (vetMoving ? Math.max(0, -Math.sin(walk)) * 0.03 : 0), 0.01 - (vetMoving ? Math.sin(walk) * 0.03 : 0))
  const swing = vetMoving ? Math.sin(walk) * 0.025 : 0
  const rub = Math.sin(time * 14) * 0.035
  setPos(
    vet.handR,
    0.108 + (0.0 + rub - 0.108) * handReach,
    0.095 + (0.37 - 0.095) * handReach,
    0.015 - swing + (0.2 - 0.015) * handReach
  )
  setPos(vet.handL, -0.108, 0.095 + Math.max(0, Math.sin(time * 2.2)) * 0.004, 0.015 + swing)

  // Blink now and then; happy squint while petting.
  vetBlink -= dt
  if (vetBlink < -0.12) vetBlink = 2 + Math.random() * 3
  const closed = vetBlink < 0 || petting
  for (const e of vet.eyes) setScale(e, EYE_SCALE_VET.x * (closed ? 1.25 : 1), closed ? 0.012 : EYE_SCALE_VET.y, EYE_SCALE_VET.z)
}

/**
 * Step across the open edge into the neighbouring room while the camera swings round the building
 * to it. Both rooms show during the swing; afterwards only the new one does.
 */
function crossToNeighbour(dir: number) {
  vetExitDir = 0
  stopPetting()
  hud.menu = false
  hud.selected = false
  const from = getCurrentRoom()
  const next = neighbour(from, dir)
  showRoom(next, [from])
  hud.room = ROOMS[next].name
  // Arrive at the new room's opposite exit and walk a little way in.
  const entry = dir > 0 ? EXITS.left : EXITS.right
  vetPos.x = entry.x
  vetPos.z = entry.z
  vetYaw = dir > 0 ? 90 : 0
  vetTarget = dir > 0 ? { x: entry.x + 0.45, z: entry.z } : { x: entry.x, z: entry.z + 0.45 }
  turnToNeighbour(dir, () => showRoom(next))
  if (dogState === 'follow' && dogRoom === from) {
    dogRoom = next
    dogPos.x = entry.x
    dogPos.z = entry.z
    dogYaw = vetYaw
  }
  if (dogState === 'listen') {
    dogState = 'idle'
    dogTimer = 1
  }
}

function arrivedAtDog() {
  const dx = dogPos.x - vetPos.x
  const dz = dogPos.z - vetPos.z
  if (dx * dx + dz * dz > (PET_DISTANCE + 0.15) * (PET_DISTANCE + 0.15)) {
    // Couldn't quite reach. Try again from here.
    goPet()
    return
  }
  petTimer = PET_TIME
  heartTimer = 0
  dogState = 'petted'
  hud.pets += 1
  hud.happy = Math.min(MAX_HAPPY, hud.happy + 1)
  happyDecay = 0
  hud.message = hud.happy >= MAX_HAPPY ? 'Happiest pup in the whole clinic!' : 'Good pup! Who is a good pup?'
  say(hud.pets % 3 === 0 ? 'Yip yip!' : 'Woof!', 1.3)
}

// ---------------------------------------------------------------- pup

function pickWanderTarget(): P {
  // Sometimes trot over to say hi to the vet, otherwise sniff around somewhere nearby.
  if (dogRoom === vetSpace() && Math.random() < 0.3) {
    const a = Math.random() * Math.PI * 2
    const p = { x: vetPos.x + Math.cos(a) * 0.5, z: vetPos.z + Math.sin(a) * 0.5 }
    if (isFree(p.x, p.z, DOG_R, true, dogRoom)) return p
  }
  for (let i = 0; i < 12; i++) {
    const p = { x: dogPos.x + (Math.random() - 0.5) * 2.2, z: dogPos.z + (Math.random() - 0.5) * 2.2 }
    if (isFree(p.x, p.z, DOG_R, true, dogRoom)) return p
  }
  return { x: dogPos.x, z: dogPos.z }
}

function dogSystem(dt: number) {
  dogMoving = false
  const toVetX = vetPos.x - dogPos.x
  const toVetZ = vetPos.z - dogPos.z
  const vetDist = Math.sqrt(toVetX * toVetX + toVetZ * toVetZ)

  // Happiness slowly drifts down, so the pup always wants more pets.
  happyDecay += dt
  if (happyDecay > 30 && hud.happy > 0) {
    hud.happy -= 1
    happyDecay = 0
  }

  switch (dogState) {
    case 'idle':
      dogTimer -= dt
      if (vetDist < 0.8) dogYaw = turnTowards(dogYaw, yawTo(toVetX, toVetZ), dt * 5)
      if (dogTimer <= 0) {
        if (Math.random() < 0.18) {
          goingToBed = true
          dogTarget = BED ? { x: BED.x, z: BED.z } : { x: dogPos.x, z: dogPos.z }
          dogSpeed = DOG_SPEED
        } else {
          goingToBed = false
          dogTarget = pickWanderTarget()
          dogSpeed = Math.random() < 0.4 ? DOG_TROT_SPEED : DOG_SPEED
        }
        dogState = 'walk'
      }
      break
    case 'walk': {
      if (!dogTarget) {
        dogState = 'idle'
        break
      }
      const moved = stepTowards(dogPos, dogTarget, dogSpeed * dt, DOG_R, true)
      const dx = dogTarget.x - dogPos.x
      const dz = dogTarget.z - dogPos.z
      if (moved > 0) {
        dogMoving = true
        dogYaw = turnTowards(dogYaw, yawTo(dx, dz), dt * 8)
      }
      if (dx * dx + dz * dz < 0.0004 || moved === 0) {
        dogTarget = null
        if (goingToBed) {
          dogState = 'nap'
          dogTimer = 7 + Math.random() * 5
          say('zzz', 2.5)
        } else {
          dogState = 'idle'
          dogTimer = 1.2 + Math.random() * 2.8
        }
        goingToBed = false
      }
      break
    }
    case 'nap':
      dogTimer -= dt
      if (Math.floor(dogTimer * 10) % 30 === 0 && dogTimer > 0.5) say('zzz', 2.5)
      if (dogTimer <= 0) {
        if (careAfterNap) {
          careAfterNap = false
          finishAction('What a lovely nap!')
        } else {
          dogState = 'idle'
          dogTimer = 1
        }
      }
      break
    case 'wait':
      // Sit nicely and watch the vet come over.
      dogYaw = turnTowards(dogYaw, yawTo(toVetX, toVetZ), dt * 6)
      break
    case 'petted':
      dogYaw = turnTowards(dogYaw, yawTo(toVetX, toVetZ), dt * 6)
      break
    case 'happy':
      // A joyful little spin and hop.
      dogTimer -= dt
      dogYaw += dt * 420
      if (dogTimer <= 0) {
        if (hud.happy >= MAX_HAPPY) {
          // Stand-in for the real cleaning/adoption steps: a fully happy pup is ready for its new home.
          dogState = 'leave'
          hud.selected = false
          hud.menu = false
          doorPhase = 'walk'
          hud.message = 'All ready! Off to meet a new family...'
        } else {
          dogState = 'idle'
          dogTimer = 1.5 + Math.random() * 2
        }
      }
      break
    case 'follow': {
      // Trot along a little behind the vet; wait beside them (wagging) when they stop.
      if (dogRoom !== vetSpace()) break
      const back = (vetYaw * Math.PI) / 180
      const spot = { x: vetPos.x - Math.sin(back) * 0.4, z: vetPos.z - Math.cos(back) * 0.4 }
      const far = vetDist > 0.5
      if (far) {
        let moved = stepTowards(dogPos, spot, DOG_TROT_SPEED * 1.1 * dt, DOG_R, true)
        if (moved === 0) moved = stepTowards(dogPos, { x: vetPos.x, z: vetPos.z }, DOG_TROT_SPEED * 1.1 * dt, DOG_R, true)
        dogSpeed = DOG_TROT_SPEED
        if (moved > 0) {
          dogMoving = true
          dogYaw = turnTowards(dogYaw, yawTo(spot.x - dogPos.x, spot.z - dogPos.z), dt * 8)
        }
      } else {
        dogYaw = turnTowards(dogYaw, yawTo(toVetX, toVetZ), dt * 6)
      }
      break
    }
    case 'listen':
      // Sitting nicely, looking up at the vet while the menu is open.
      dogYaw = turnTowards(dogYaw, yawTo(toVetX, toVetZ), dt * 6)
      break
    case 'sit':
      dogTimer -= dt
      dogYaw = turnTowards(dogYaw, yawTo(toVetX, toVetZ), dt * 6)
      if (dogTimer <= 0) {
        dogState = 'idle'
        dogTimer = 1
        say('Good sit!', 1.2)
      }
      break
    case 'eat':
    case 'drink':
      dogTimer -= dt
      if (dogTimer <= 0) finishAction(dogState === 'eat' ? 'Yum!' : 'Ahh!')
      break
    case 'play': {
      if (ballT < 1) {
        // Ball in flight: a bouncy arc.
        ballT = Math.min(1, ballT + dt * 1.6)
        const bx = ballFrom.x + (ballTo.x - ballFrom.x) * ballT
        const bz = ballFrom.z + (ballTo.z - ballFrom.z) * ballT
        setPos(ball, bx, dogFloor() + 0.045 + Math.abs(Math.sin(ballT * Math.PI * 2)) * 0.25 * (1 - ballT * 0.6), bz)
      }
      // Chase wherever the ball is landing.
      const tx = ballTo.x
      const tz = ballTo.z
      const moved = stepTowards(dogPos, { x: tx, z: tz }, DOG_TROT_SPEED * 1.15 * dt, DOG_R, true)
      dogSpeed = DOG_TROT_SPEED
      if (moved > 0) {
        dogMoving = true
        dogYaw = turnTowards(dogYaw, yawTo(tx - dogPos.x, tz - dogPos.z), dt * 10)
      }
      const near = (tx - dogPos.x) ** 2 + (tz - dogPos.z) ** 2 < 0.14 * 0.14
      if (ballT >= 1 && (near || moved === 0)) {
        throwsLeft -= 1
        if (throwsLeft > 0) {
          say(throwsLeft === 1 ? 'Again!' : 'Got it!', 0.9)
          throwBall()
        } else {
          finishAction('Best game ever!')
        }
      }
      break
    }
    case 'wash': {
      const pool = BATH_POOL
      if (washPhase === 'walk' && dogRoom !== ROOM_BATH) {
        // Off through the door to the bathroom first.
        dogGoThroughDoor(ROOM_BATH, dt)
      } else if (washPhase === 'walk') {
        const moved = stepTowards(dogPos, BATH_FRONT, DOG_TROT_SPEED * dt, DOG_R, true)
        dogSpeed = DOG_TROT_SPEED
        if (moved > 0) {
          dogMoving = true
          dogYaw = turnTowards(dogYaw, yawTo(BATH_FRONT.x - dogPos.x, BATH_FRONT.z - dogPos.z), dt * 8)
        }
        const close = (BATH_FRONT.x - dogPos.x) ** 2 + (BATH_FRONT.z - dogPos.z) ** 2 < 0.0004
        if (close || moved === 0) {
          washPhase = 'in'
          hopT = 0
          dogPos.x = BATH_FRONT.x
          dogPos.z = BATH_FRONT.z
          dogYaw = yawTo(pool.x - dogPos.x, pool.z - dogPos.z)
          say('Splash time!', 1.2)
        }
      } else if (washPhase === 'in' || washPhase === 'out') {
        // A big happy hop up onto the platform and into the water (or back out).
        hopT = Math.min(1, hopT + dt * 1.1)
        const from = washPhase === 'in' ? BATH_FRONT : pool
        const to = washPhase === 'in' ? pool : BATH_FRONT
        const y0 = washPhase === 'in' ? FLOOR_Y : pool.y
        const y1 = washPhase === 'in' ? pool.y : FLOOR_Y
        dogPos.x = from.x + (to.x - from.x) * hopT
        dogPos.z = from.z + (to.z - from.z) * hopT
        dogY = y0 + (y1 - y0) * hopT + Math.sin(hopT * Math.PI) * 0.3
        dogYaw = yawTo(to.x - from.x, to.z - from.z)
        if (hopT >= 1) {
          if (washPhase === 'in') {
            washPhase = 'splash'
            dogTimer = 4
            heartTimer = 0
            say('Splish splash!', 1.6)
          } else {
            dogY = FLOOR_Y
            finishAction('So fresh!')
          }
        }
      } else {
        // Splashing about: wiggles, bobs, paddles round and a stream of hearts.
        dogTimer -= dt
        dogY = pool.y + Math.sin(time * 6) * 0.01
        dogYaw += dt * 40
        heartTimer -= dt
        if (heartTimer <= 0) {
          heartTimer = 0.35
          spawnHeart(dogPos.x, dogY + 0.45, dogPos.z)
        }
        if (dogTimer <= 0) {
          washPhase = 'out'
          hopT = 0
          say('Shake shake!', 1.2)
        }
      }
      break
    }
    case 'away':
      // Waiting behind the arrivals door. After a moment the door slides open.
      dogTimer -= dt
      if (dogTimer <= 0) {
        arrivals.setOpen(true)
        dogRoom = ROOM_MAIN
        dogState = 'arrive'
        doorPhase = 'door'
        dogPos.x = arrivals.inside.x
        dogPos.z = arrivals.inside.z
        dogYaw = yawTo(arrivals.front.x - dogPos.x, arrivals.front.z - dogPos.z)
      }
      break
    case 'arrive':
      if (doorPhase === 'door') {
        if (arrivals.openness() > 0.95) doorPhase = 'through'
      } else {
        dogMoving = true
        dogSpeed = DOG_TROT_SPEED
        if (walkStraight(dogPos, arrivals.front, DOG_TROT_SPEED * dt)) {
          arrivals.setOpen(false)
          dogState = 'happy'
          dogTimer = 0.9
          hud.happy = 1
          hud.arrived += 1
          hud.message = 'A new pup has arrived! Give them some love.'
          say('Woof!', 1.4)
        }
      }
      break
    case 'leave':
      if (doorPhase === 'walk' && dogRoom !== ROOM_MAIN) {
        // Head back to the main room first.
        dogGoThroughDoor(ROOM_MAIN, dt)
      } else if (doorPhase === 'walk') {
        // Trot over to the adoptions door, going round any furniture.
        dogSpeed = DOG_TROT_SPEED
        const t = adoptions.front
        const moved = stepTowards(dogPos, t, DOG_TROT_SPEED * dt, DOG_R, true)
        if (moved > 0) {
          dogMoving = true
          dogYaw = turnTowards(dogYaw, yawTo(t.x - dogPos.x, t.z - dogPos.z), dt * 8)
        }
        const dx = t.x - dogPos.x
        const dz = t.z - dogPos.z
        if (dx * dx + dz * dz < 0.0004 || moved === 0) {
          adoptions.setOpen(true)
          doorPhase = 'door'
        }
      } else if (doorPhase === 'door') {
        const ix = adoptions.inside.x - dogPos.x
        const iz = adoptions.inside.z - dogPos.z
        dogYaw = turnTowards(dogYaw, yawTo(ix, iz), dt * 8)
        if (adoptions.openness() > 0.95) doorPhase = 'through'
      } else {
        dogMoving = true
        if (walkStraight(dogPos, adoptions.inside, DOG_TROT_SPEED * dt)) {
          adoptions.setOpen(false)
          hud.adopted += 1
          hud.message = 'Adopted! Another pup found their forever home.'
          dogState = 'away'
          dogTimer = 3
        }
      }
      break
  }

  if (!(dogState === 'wash' && washPhase !== 'walk') && dogState !== 'away') {
    const g = groundIn(dogRoom, dogPos.x, dogPos.z)
    dogY = Math.abs(g - dogY) > 0.5 ? g : dogY + (g - dogY) * Math.min(1, dt * 14)
  }
  showActiveProps()
  animateDog(dt)
}

function animateDog(dt: number) {
  const k = Math.min(1, dt * 7)
  const sitting = dogState === 'wait' || dogState === 'petted' || dogState === 'listen' || dogState === 'sit' ? 1 : 0
  const lying = dogState === 'nap' ? 1 : 0
  const joy = dogState === 'petted' || dogState === 'happy' || (dogState === 'wash' && washPhase === 'splash') ? 1 : 0
  pose = {
    sit: pose.sit + (sitting - pose.sit) * k,
    lie: pose.lie + (lying - pose.lie) * k,
    joy: pose.joy + (joy - pose.joy) * k
  }

  if (dogMoving) dogWalkPhase += dt * (dogSpeed > DOG_SPEED ? 20 : 15)
  const step = dogMoving ? Math.sin(dogWalkPhase) : 0
  const hop =
    dogState === 'happy' ? Math.abs(Math.sin(time * 10)) * 0.07 : dogState === 'petted' ? Math.abs(Math.sin(time * 7)) * 0.015 : 0

  setRoomParent(dog.root, dogRoom)
  setDogSpace(spaceRoot(dogRoom))
  setPos(dog.root, dogPos.x, dogY, dogPos.z)
  const shown = dogVisible() ? 1 : 0
  setScale(dog.root, shown, shown, shown)
  setRot(dog.root, 0, dogYaw, shake)
  setPos(dog.bob, 0, (dogMoving ? Math.abs(step) * 0.02 : 0) + hop - pose.lie * 0.055, 0)

  // Sitting tips the nose up and drops the rear; napping lays it flat.
  const breathe = 1 + Math.sin(time * (lying ? 1.6 : 2.6)) * (lying ? 0.03 : 0.015)
  setPos(dog.torso, 0, 0.15 - pose.sit * 0.015, -pose.sit * 0.015)
  setRot(dog.torso, -pose.sit * 22, 0, 0)
  setScale(dog.torso, 1, breathe, 1)

  // Legs trot, tuck under when sitting, and fold away when napping.
  const legAngles = [step * 30, -step * 30, -step * 30, step * 30]
  dog.legs.forEach((leg, i) => {
    const back = i >= 2
    setRot(leg, legAngles[i] + (back ? -pose.sit * 50 : pose.sit * 12), 0, 0)
    const s = 1 - pose.lie * 0.75
    setScale(leg, 1, s, 1)
  })

  // Head: looks around when idle, tilts with joy, rests low when napping.
  const tilt = joy ? Math.sin(time * 6) * 14 : dogState === 'idle' ? Math.sin(time * 0.9) * 8 : 0
  const eating = dogState === 'eat' || dogState === 'drink'
  const nod =
    pose.lie * 18 +
    (dogState === 'idle' ? Math.sin(time * 1.3) * 4 : 0) +
    pose.sit * 10 -
    (dogState === 'listen' ? 18 : 0) +
    (eating ? 32 + Math.sin(time * (dogState === 'eat' ? 12 : 16)) * 6 : 0)
  // Splashing in the bath: a happy wiggle.
  shake = dogState === 'wash' && washPhase === 'splash' ? Math.sin(time * 18) * 8 : 0
  setRot(dog.head, nod, dogState === 'idle' ? Math.sin(time * 0.7) * 20 : 0, tilt)

  // Tail wags: lazy when idle, a blur when happy, still when asleep.
  const wagSpeed = joy ? 26 : dogMoving ? 14 : lying ? 0 : 7
  const wagSize = joy ? 40 : lying ? 0 : 22
  setRot(dog.tail, 0, Math.sin(time * wagSpeed) * wagSize, 0)

  // Ears perk up and wiggle when happy.
  dog.ears.forEach((ear, i) => {
    const s = i === 0 ? 1 : -1
    setRot(ear, 0, 0, s * (18 + pose.joy * 10 + (joy ? Math.sin(time * 9 + i) * 8 : 0) + pose.lie * 25))
  })

  // Eyes: blink, squeeze shut with happiness, closed while napping.
  dogBlink -= dt
  if (dogBlink < -0.12) dogBlink = 2.5 + Math.random() * 3
  const closed = dogBlink < 0 || pose.joy > 0.5 || lying
  for (const e of dog.eyes) {
    setScale(e, EYE_SCALE_DOG.x * (closed ? 1.25 : 1), closed ? 0.011 : EYE_SCALE_DOG.y, EYE_SCALE_DOG.z)
  }
  // Always smiling with the tongue out, like the reference corgi; it gets bigger and wiggles when happy.
  const tongue = lying ? 0 : 0.75 + pose.joy * 0.35 + (dogMoving ? 0.1 : 0)
  const lick = 1 + (joy ? Math.sin(time * 16) * 0.12 : 0)
  setScale(dog.tongue, 0.036 * tongue, 0.012 * tongue, 0.045 * tongue * lick)

  bubbleAt(dogPos.x, dogY + 0.68 + hop, dogPos.z)
}
