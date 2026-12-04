import { engine, Entity, Material, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Color3 } from '@dcl/sdk/math'
import { FLOOR_Y, ROOM_MAX } from './config'
import { group, part, setPos } from './parts'
import { ROOMS, ROOM_MAIN } from './room'

// Two little dog houses set against the back walls:
//  - Arrivals (left wall): a mint kennel with a coral roof. New pups wait inside, the door halves
//    slide apart, and the pup trots out into the room.
//  - Adoptions (right wall): a lavender kennel with a mint roof, graduation bunting over the door,
//    a mortarboard on the roof and balloons. Pups ready for their new home trot in here.
//
// Both are flat fronts set against the wall, only standing out a few centimetres. Each is built in
// its own local frame: x runs along the wall, y is up, and +z points out of the wall into the room.
// The door sits on the front face at z = DEPTH; behind it is a dark doorway, and pups slip through
// it to a spot behind the wall where they are out of sight.

export type P = { x: number; z: number }

export type Kennel = {
  /** Behind the wall, past the doorway: out of sight. */
  inside: P
  /** Just in front of the door on the floor: where pups start or finish walking. */
  front: P
  /** Opens (true) or closes (false) the sliding door. */
  setOpen: (open: boolean) => void
  /** 0 = shut, 1 = fully open. */
  openness: () => number
}

const HALF_W = 0.37 // half the kennel's width
const DEPTH = 0.09 // the kennel is a shallow front set flat against the wall
const BODY_H = 0.52 // height of the walls under the roof
const DOOR_HALF = 0.17 // half the doorway's width
const DOOR_H = 0.46
const GABLE_H = 0.35 // roof pitch is 45 degrees: the gable is as tall as half its width
const WHITE = '#FFFFFF'
const GOLD = '#F6D46A'

type Style = {
  siding: string
  plank: string
  roof: string
  roofEdge: string
  door: string
  doorLine: string
  interior: string
}

type Doors = { left: Entity; right: Entity; open: number; target: number }
const allDoors: Doors[] = []
const balloons: { e: Entity; x: number; y: number; z: number; phase: number }[] = []

export let arrivals: Kennel
export let adoptions: Kennel

export function buildKennels() {
  const wall = ROOM_MAX - 0.025 // just in front of the wainscoting
  arrivals = buildKennel(7.45, wall, 180, {
    siding: '#A8E6CF',
    plank: '#93DBBF',
    roof: '#FF8FA3',
    roofEdge: '#FFB3C6',
    door: '#F7C59F',
    doorLine: '#E9AE85',
    interior: '#6B4A5C'
  }, decorateArrivals)
  adoptions = buildKennel(wall, 7.45, 270, {
    siding: '#CDB8F2',
    plank: '#BEA5EC',
    roof: '#8BD3C7',
    roofEdge: '#B5EAD7',
    door: '#FFE29A',
    doorLine: '#F5CF6E',
    interior: '#5E4B6E'
  }, decorateAdoptions)
  engine.addSystem(kennelSystem)
}

function buildKennel(ox: number, oz: number, yaw: number, st: Style, decorate: (g: Entity) => void): Kennel {
  const g = group(undefined, [ox, FLOOR_Y, oz], [0, yaw, 0])
  const D = DEPTH
  const gableY = BODY_H + GABLE_H / 2

  // Sides and front of the house, with a triangular gable. A flattened cone seen from the front is
  // a neat triangle.
  for (const s of [-1, 1]) {
    part(g, 'box', [s * (HALF_W - 0.015), BODY_H / 2, D / 2], [0.03, BODY_H, D], st.siding)
    const pillarW = HALF_W - DOOR_HALF
    part(g, 'box', [s * (DOOR_HALF + pillarW / 2), BODY_H / 2, D - 0.02], [pillarW, BODY_H, 0.04], st.siding)
    // Siding planks.
    for (const y of [0.13, 0.26, 0.39]) {
      part(g, 'box', [s * (DOOR_HALF + pillarW / 2), y, D + 0.001], [pillarW, 0.008, 0.004], st.plank)
    }
    // White corner trims and door frame.
    part(g, 'box', [s * (HALF_W - 0.012), BODY_H / 2, D + 0.002], [0.03, BODY_H, 0.02], WHITE)
    part(g, 'box', [s * (DOOR_HALF + 0.015), DOOR_H / 2, D + 0.004], [0.03, DOOR_H + 0.01, 0.022], WHITE)
  }
  part(g, 'box', [0, (DOOR_H + BODY_H) / 2, D - 0.02], [DOOR_HALF * 2, BODY_H - DOOR_H, 0.04], st.siding)
  part(g, 'box', [0, DOOR_H + 0.012, D + 0.004], [DOOR_HALF * 2 + 0.06, 0.03, 0.022], WHITE)
  part(g, 'cone', [0, gableY, D - 0.02], [HALF_W * 2, GABLE_H, 0.04], st.siding)
  // Doorstep.
  part(g, 'box', [0, 0.012, D + 0.035], [DOOR_HALF * 2 + 0.08, 0.024, 0.08], WHITE)

  // Dark doorway just behind the door halves. Pups pass through it into the wall.
  part(g, 'box', [0, DOOR_H / 2, 0.0125], [DOOR_HALF * 2, DOOR_H, 0.015], st.interior, [0, 0, 0], 0.08)

  // Pitched roof with puffy scalloped edges and a white ridge.
  const roofLen = D + 0.06
  const roofZ = roofLen / 2
  for (const s of [-1, 1]) {
    part(g, 'box', [s * 0.228, 0.698, roofZ], [0.62, 0.05, roofLen], st.roof, [0, 0, -s * 45])
    for (let i = 0; i <= 5; i++) {
      const t = i / 5
      const x = s * (0.43 - 0.43 * t)
      const y = 0.46 + 0.43 * t
      part(g, 'sphere', [x, y, D + 0.05], [0.065, 0.065, 0.035], st.roofEdge)
    }
  }
  part(g, 'cyl', [0, 0.905, roofZ], [0.07, roofLen + 0.02, 0.07], WHITE, [90, 0, 0])

  // Two sliding door halves, sitting just behind the front so they can slip behind the pillars.
  const doorZ = D - 0.055
  const left = group(g, [-DOOR_HALF / 2, 0, doorZ])
  const right = group(g, [DOOR_HALF / 2, 0, doorZ])
  for (const [door, s] of [
    [left, -1],
    [right, 1]
  ] as [Entity, number][]) {
    part(door, 'box', [0, DOOR_H / 2, 0], [DOOR_HALF, DOOR_H - 0.004, 0.02], st.door)
    for (const lx of [-0.045, 0, 0.045]) {
      part(door, 'box', [lx, DOOR_H / 2, 0.011], [0.006, DOOR_H - 0.03, 0.004], st.doorLine)
    }
    // Round knob near the middle, and a little paw print on each half.
    part(door, 'sphere', [-s * 0.06, 0.22, 0.016], [0.028, 0.028, 0.02], GOLD, [0, 0, 0], 0.5)
    part(door, 'sphere', [s * 0.01, 0.31, 0.012], [0.05, 0.04, 0.008], '#FF9EB5')
    for (const [px, py] of [
      [-0.026, 0.343],
      [-0.009, 0.352],
      [0.009, 0.352],
      [0.026, 0.343]
    ]) {
      part(door, 'sphere', [s * 0.01 + px, py, 0.012], [0.016, 0.019, 0.008], '#FF9EB5')
    }
  }
  const doors: Doors = { left, right, open: 0, target: 0 }
  allDoors.push(doors)

  decorate(g)

  // Local (x, z) in the kennel's frame to world (x, z).
  const r = (yaw * Math.PI) / 180
  const toWorld = (lx: number, lz: number): P => ({
    x: ox + lx * Math.cos(r) + lz * Math.sin(r),
    z: oz - lx * Math.sin(r) + lz * Math.cos(r)
  })

  // Keep characters from walking through the house, its lanterns and balloons.
  const corners = [toWorld(-0.58, 0), toWorld(0.58, 0), toWorld(-0.58, D + 0.06), toWorld(0.58, D + 0.06)]
  ROOMS[ROOM_MAIN].obstacles.push({
    x0: Math.min(...corners.map((c) => c.x)),
    x1: Math.max(...corners.map((c) => c.x)),
    z0: Math.min(...corners.map((c) => c.z)),
    z1: Math.max(...corners.map((c) => c.z))
  })

  return {
    inside: toWorld(0, -0.3),
    front: toWorld(0, D + 0.42),
    setOpen: (open) => {
      doors.target = open ? 1 : 0
    },
    openness: () => doors.open
  }
}

/** A bone drawn facing out of the wall (in the kennel's XY plane). */
function boneSign(g: Entity, x: number, y: number, z: number, size: number, color: string) {
  part(g, 'cyl', [x, y, z], [0.05 * size, 0.2 * size, 0.03 * size], color, [0, 0, 90])
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      part(g, 'sphere', [x + sx * 0.1 * size, y + sy * 0.028 * size, z], [0.065 * size, 0.065 * size, 0.035 * size], color)
    }
  }
}

/** A heart in the kennel's XY plane. */
function heart(g: Entity, x: number, y: number, z: number, size: number, color: string, glow = 0.5) {
  part(g, 'sphere', [x - 0.28 * size, y + 0.18 * size, z], [0.62 * size, 0.62 * size, 0.3 * size], color, [0, 0, 0], glow)
  part(g, 'sphere', [x + 0.28 * size, y + 0.18 * size, z], [0.62 * size, 0.62 * size, 0.3 * size], color, [0, 0, 0], glow)
  part(g, 'box', [x, y - 0.08 * size, z], [0.62 * size, 0.62 * size, 0.28 * size], color, [0, 0, 45], glow)
}

/**
 * Extra turn (degrees) applied to both mats' artwork. The mats are flat boxes with the word painted
 * into their texture; if the words show up sideways or upside down in the preview, change this
 * (90, 180 or 270) to line them up.
 */
const MAT_ART_TURN = 90

/**
 * A rug in front of the door with the word painted on it (see assets/textures/mat_*.png).
 * facingDoor = false: the word reads the right way up for a pup stepping out of the door ("Welcome").
 * facingDoor = true: it reads the right way up for a pup walking towards the door ("Goodbye").
 */
function mat(g: Entity, src: string, facingDoor: boolean) {
  // The box's top face maps the picture's width along the box's local Z, so the box is built long in
  // Z and turned a quarter turn to lie along the wall.
  const e = part(g, 'box', [0, 0.007, DEPTH + 0.3], [0.31, 0.012, 0.62], undefined, [0, (facingDoor ? 180 : 0) + MAT_ART_TURN, 0])
  const tex = Material.Texture.Common({ src })
  Material.setPbrMaterial(e, {
    texture: tex,
    emissiveTexture: tex,
    emissiveColor: Color3.White(),
    emissiveIntensity: 0.35,
    roughness: 1,
    metallic: 0,
    specularIntensity: 0,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
    alphaTest: 0.5
  })
}

/** Glowing lantern on a little post. */
function lantern(g: Entity, x: number, z: number, glowColor: string, capColor: string) {
  part(g, 'cyl', [x, 0.2, z], [0.022, 0.4, 0.022], WHITE)
  part(g, 'cyl', [x, 0.01, z], [0.07, 0.02, 0.07], WHITE)
  part(g, 'sphere', [x, 0.44, z], [0.08, 0.09, 0.08], glowColor, [0, 0, 0], 1.6)
  part(g, 'cone', [x, 0.505, z], [0.09, 0.05, 0.09], capColor)
  part(g, 'sphere', [x, 0.535, z], [0.02, 0.02, 0.02], capColor)
}

function decorateArrivals(g: Entity) {
  const D = DEPTH
  // Bone sign and a heart on the gable.
  boneSign(g, 0, 0.62, D + 0.005, 0.85, '#FFF6EE')
  heart(g, 0, 0.74, D + 0.002, 0.07, '#FF6F91')
  // Lanterns either side of the door.
  lantern(g, -0.53, D - 0.04, '#FFE7A3', '#FF8FA3')
  lantern(g, 0.53, D - 0.04, '#FFE7A3', '#FF8FA3')
  // Little flowers by the posts.
  for (const [x, c] of [
    [-0.42, '#FFB3C6'],
    [0.42, '#B8A1FF']
  ] as [number, string][]) {
    part(g, 'cyl', [x, 0.05, D + 0.07], [0.08, 0.1, 0.08], '#F4A582')
    part(g, 'sphere', [x, 0.12, D + 0.07], [0.09, 0.07, 0.09], '#7BC67B')
    part(g, 'sphere', [x, 0.16, D + 0.08], [0.045, 0.045, 0.045], c, [0, 0, 0], 0.7)
  }
  mat(g, 'assets/textures/mat_welcome.png', false)
}

function decorateAdoptions(g: Entity) {
  const D = DEPTH
  const bz = D + 0.075

  // Graduation bunting: two swags of pastel pennants on a gold string, draped from the eaves up to
  // the peak over the door.
  const flagColors = ['#FF8FAB', '#8BD3C7', '#FFD166', '#B8A1FF', '#FFFFFF']
  let flag = 0
  for (const s of [-1, 1]) {
    const x0 = s * 0.45
    const y0 = 0.5
    const x1 = 0
    const y1 = 0.83
    const at = (t: number) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t - 0.07 * Math.sin(Math.PI * t) })
    const segs = 6
    for (let i = 0; i < segs; i++) {
      const a = at(i / segs)
      const b = at((i + 1) / segs)
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
      part(g, 'box', [(a.x + b.x) / 2, (a.y + b.y) / 2, bz], [len + 0.004, 0.008, 0.008], GOLD, [0, 0, ang], 0.6)
    }
    for (const t of [0.12, 0.3, 0.48, 0.66, 0.84]) {
      const p = at(t)
      part(g, 'cone', [p.x, p.y - 0.042, bz + 0.002], [0.07, 0.085, 0.006], flagColors[flag++ % 5], [0, 0, 180], 0.55)
    }
  }

  // Mortarboard perched jauntily on the roof, gold tassel swinging off one corner.
  const cap = group(g, [0.02, 0.95, 0.12], [0, 25, -10])
  part(cap, 'cyl', [0, 0, 0], [0.13, 0.07, 0.13], '#3E3A6D')
  part(cap, 'box', [0, 0.04, 0], [0.24, 0.018, 0.24], '#3E3A6D', [0, 45, 0])
  part(cap, 'sphere', [0, 0.055, 0], [0.028, 0.02, 0.028], GOLD, [0, 0, 0], 0.6)
  part(cap, 'box', [0.085, 0.052, 0], [0.17, 0.006, 0.008], GOLD, [0, 0, 0], 0.6)
  part(cap, 'cyl', [0.168, 0.01, 0], [0.008, 0.08, 0.008], GOLD, [0, 0, 0], 0.6)
  part(cap, 'sphere', [0.168, -0.04, 0], [0.03, 0.05, 0.03], GOLD, [0, 0, 0], 0.6)

  // A heart medal on the gable.
  heart(g, 0, 0.66, D + 0.004, 0.09, '#FF6F91')
  part(g, 'sphere', [0, 0.665, D + 0.02], [0.04, 0.04, 0.01], GOLD, [0, 0, 0], 0.7)

  // Balloons tied either side, bobbing gently.
  for (const [x, y, c] of [
    [0.5, 0.86, '#FF8FAB'],
    [0.58, 0.78, '#8BD3C7'],
    [0.46, 0.74, '#FFD166'],
    [-0.52, 0.82, '#B8A1FF']
  ] as [number, number, string][]) {
    const z = D - 0.04
    const anchorX = x > 0 ? 0.5 : -0.5
    // String from the little gold weight (y 0.07) up to the balloon's knot.
    const top = y - 0.075
    const dx = x - anchorX
    const dy = top - 0.07
    const ang = (Math.atan2(dx, dy) * 180) / Math.PI
    part(g, 'cyl', [(x + anchorX) / 2, (top + 0.07) / 2, z], [0.006, Math.hypot(dx, dy), 0.006], '#FFFFFF', [0, 0, -ang])
    const b = part(g, 'sphere', [x, y, z], [0.13, 0.15, 0.13], c, [0, 0, 0], 0.7)
    part(b, 'sphere', [-0.2, 0.22, 0.35], [0.22, 0.26, 0.2], '#FFFFFF', [0, 0, 0], 1)
    part(b, 'cone', [0, -0.53, 0], [0.18, 0.12, 0.18], c, [180, 0, 0], 0.7)
    balloons.push({ e: b, x, y, z, phase: x * 7 })
  }
  // Little weight the balloons are tied to.
  for (const ax of [-0.5, 0.5]) heart(g, ax, 0.05, D - 0.04, 0.08, GOLD, 0.6)

  // Rolled-up diplomas tied with pink ribbon, waiting on the step.
  for (const [x, ry] of [
    [-0.36, 20],
    [0.34, -15]
  ] as [number, number][]) {
    const d = group(g, [x, 0.028, D + 0.16], [0, ry, 0])
    part(d, 'cyl', [0, 0, 0], [0.05, 0.2, 0.05], '#FFF6EE', [0, 0, 90])
    part(d, 'cyl', [0, 0, 0], [0.056, 0.02, 0.056], '#FF6F91', [0, 0, 90])
  }

  mat(g, 'assets/textures/mat_goodbye.png', true)
}

function kennelSystem(dt: number) {
  for (const d of allDoors) {
    const diff = d.target - d.open
    if (Math.abs(diff) > 0.001) {
      d.open += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.2)
      // Ease in and out so the halves glide rather than snap.
      const e = d.open * d.open * (3 - 2 * d.open)
      const slide = DOOR_HALF * 1.02 * e
      setPos(d.left, -DOOR_HALF / 2 - slide, 0, DEPTH - 0.055)
      setPos(d.right, DOOR_HALF / 2 + slide, 0, DEPTH - 0.055)
    }
  }
  const t = Date.now() / 1000
  for (const b of balloons) {
    setPos(b.e, b.x + Math.sin(t * 1.1 + b.phase) * 0.012, b.y + Math.sin(t * 1.7 + b.phase) * 0.015, b.z)
  }
}
