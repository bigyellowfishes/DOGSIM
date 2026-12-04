import { Billboard, BillboardMode, engine, Entity, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color4, Vector3 } from '@dcl/sdk/math'
import { FLOOR_Y } from './config'
import { group, part, setPos, setScale } from './parts'

// Floating hearts, a speech bubble over the pup, and a little ring where you click.

type Heart = { e: Entity; t: number; x: number; y: number; z: number; drift: number; size: number }
const hearts: Heart[] = []
const HEART_LIFE = 1.5
const HEART_COLORS = ['#FF6F91', '#FF8FAB', '#FFB3C6', '#FF5C8A']

let bubble: Entity
let bubbleTimer = 0
let marker: Entity
let markerTimer = 1

export function setupEffects() {
  for (let i = 0; i < 10; i++) {
    const e = group(undefined, [8, -5, 8])
    Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
    const c = HEART_COLORS[i % HEART_COLORS.length]
    // A heart drawn in the XY plane: two round lobes over a square turned 45 degrees.
    part(e, 'sphere', [-0.28, 0.18, 0], [0.62, 0.62, 0.3], c, [0, 0, 0], 0.9)
    part(e, 'sphere', [0.28, 0.18, 0], [0.62, 0.62, 0.3], c, [0, 0, 0], 0.9)
    part(e, 'box', [0, -0.08, 0], [0.62, 0.62, 0.28], c, [0, 0, 45], 0.9)
    part(e, 'sphere', [-0.3, 0.3, -0.14], [0.16, 0.16, 0.05], '#FFFFFF', [0, 0, 0], 1)
    setScale(e, 0, 0, 0)
    hearts.push({ e, t: -1, x: 0, y: 0, z: 0, drift: 0, size: 0.1 })
  }

  bubble = engine.addEntity()
  Transform.create(bubble, { position: Vector3.create(8, -5, 8), scale: Vector3.Zero() })
  Billboard.create(bubble, { billboardMode: BillboardMode.BM_ALL })
  TextShape.create(bubble, {
    text: 'Woof!',
    fontSize: 1.4,
    textColor: Color4.fromHexString('#FF5C8A'),
    outlineColor: Color4.White(),
    outlineWidth: 0.25
  })

  marker = part(undefined, 'cyl', [8, -5, 8], [0, 0, 0], '#FF8FAB', [0, 0, 0], 0.8)

  engine.addSystem(effectsSystem)
}

// Effects are positioned in the room frame and hang off a room's root entity, so they show in the
// right room. Hearts and the speech bubble follow the pup's room; the click marker the vet's room.
let dogSpace: Entity | undefined
let playerSpace: Entity | undefined

function setParent(e: Entity, parent: Entity | undefined) {
  const t = Transform.getMutable(e)
  if (t.parent !== parent) t.parent = parent
}

/** The room root the pup is in. */
export function setDogSpace(e: Entity) {
  dogSpace = e
  setParent(bubble, e)
}

/** The room root the vet is in. */
export function setPlayerSpace(e: Entity) {
  playerSpace = e
  setParent(marker, e)
}

/** Pops a heart that floats up from (x, y, z). */
export function spawnHeart(x: number, y: number, z: number) {
  const h = hearts.find((h) => h.t < 0) ?? hearts[0]
  setParent(h.e, dogSpace)
  h.t = 0
  h.x = x + (Math.random() - 0.5) * 0.12
  h.y = y
  h.z = z + (Math.random() - 0.5) * 0.12
  h.drift = Math.random() * Math.PI * 2
  h.size = 0.07 + Math.random() * 0.05
}

/** Shows a short word above the pup, e.g. 'Woof!' or 'zzz'. */
export function say(text: string, seconds = 1.4) {
  TextShape.getMutable(bubble).text = text
  bubbleTimer = seconds
}

export function bubbleAt(x: number, y: number, z: number) {
  setPos(bubble, x, y, z)
}

/** A pink ring that pops on the floor where the player clicked. */
export function showMarker(x: number, z: number, floorY = FLOOR_Y) {
  setPos(marker, x, floorY + 0.012, z)
  markerTimer = 0
}

function effectsSystem(dt: number) {
  for (const h of hearts) {
    if (h.t < 0) continue
    h.t += dt
    const k = h.t / HEART_LIFE
    if (k >= 1) {
      h.t = -1
      setScale(h.e, 0, 0, 0)
      continue
    }
    // Pop in with a little overshoot, float up wobbling, then shrink away.
    const pop = k < 0.15 ? Math.sin((k / 0.15) * Math.PI * 0.5) * 1.25 : k > 0.75 ? (1 - k) / 0.25 : 1
    const s = h.size * pop
    setScale(h.e, s, s, s)
    setPos(h.e, h.x + Math.sin(h.t * 5 + h.drift) * 0.04, h.y + k * 0.45, h.z + Math.cos(h.t * 4 + h.drift) * 0.03)
  }

  if (bubbleTimer > 0) {
    bubbleTimer -= dt
    const k = Math.min(1, Math.min(bubbleTimer * 4, 1))
    const s = k * (1 + Math.sin(bubbleTimer * 18) * 0.05)
    setScale(bubble, s, s, s)
  } else {
    setScale(bubble, 0, 0, 0)
  }

  if (markerTimer < 1) {
    markerTimer += dt * 2.2
    const k = Math.min(1, markerTimer)
    const s = 0.08 + k * 0.16
    setScale(marker, s, 0.008 * (1 - k), s)
  }
}
