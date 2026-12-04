import { engine, Entity, Material, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { FLOOR_Y, ROOM_MAX } from './config'
import { group, paintTexture, part, setPos, setRot, setScale } from './parts'

// The washing corner: a raised, tiled platform in the back corner (where the two walls meet) with a
// little square pool sunk into it, a shower dripping into the water, a bobbing rubber duck, rising
// bubbles, a puppy ramp, rolled towels and shampoo.
//
// Everything is in world coordinates. For now the platform is just something to walk around; the
// actual washing is still to be designed.

const F = FLOOR_Y
const B = ROOM_MAX - 0.025 // front of the wainscoting
const P0 = 8.35 // platform starts here on both x and z, and runs to the walls
const H = 0.14 // platform height
const STEP = 0.12 // width of the half-height step round the open sides
const POOL_C = 8.98 // pool centre (x and z)
const POOL_HALF = 0.35
const WATER_TOP = F + H - 0.035

/** The floor patch the platform and its step cover, for walking round. */
export const BATH_AREA = { x0: P0 - STEP, x1: ROOM_MAX, z0: P0 - STEP, z1: ROOM_MAX }
/** Where a pup stands before hopping up into the pool, and the pool's middle (floor height). */
export const BATH_FRONT = { x: P0 - STEP - 0.14, z: P0 - STEP - 0.14 }
export const BATH_POOL = { x: 8.98, z: 8.98, y: FLOOR_Y + 0.02 }

const SIDE = '#F3FBFF'
const TRIM = '#8FD3E8'
const TOP = '#DDF4FB'
const RIM = '#FFFFFF'

type Walls = { wallZ: Entity; wallX: Entity; decorZ: Entity; decorX: Entity }

let duck: Entity
const bubbles: { e: Entity; x: number; z: number; t: number; speed: number; size: number }[] = []
const drops: { e: Entity; t: number; x: number; z: number }[] = []
const SHOWER = { x: 9.3, z: B - 0.2, y: F + 1.02 }

/** Box from (x0, y0, z0) to (x1, y1, z1). */
function slab(parent: Entity | undefined, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string) {
  return part(parent, 'box', [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], color)
}

export function buildBath(w: Walls) {
  const pa = POOL_C - POOL_HALF
  const pb = POOL_C + POOL_HALF

  // Half-height step along both open sides, with an aqua nose.
  slab(undefined, P0 - STEP, B, F, F + H / 2, P0 - STEP, P0, SIDE)
  slab(undefined, P0 - STEP, P0, F, F + H / 2, P0, B, SIDE)
  slab(undefined, P0 - STEP - 0.005, B, F + H / 2 - 0.012, F + H / 2 + 0.004, P0 - STEP - 0.005, P0 - STEP + 0.02, TRIM)
  slab(undefined, P0 - STEP - 0.005, P0 - STEP + 0.02, F + H / 2 - 0.012, F + H / 2 + 0.004, P0 - STEP, B, TRIM)

  // The platform itself: four slabs round a square hole for the pool.
  slab(undefined, P0, B, F, F + H, P0, pa, SIDE)
  slab(undefined, P0, pa, F, F + H, pa, B, SIDE)
  slab(undefined, pa, B, F, F + H, pb, B, SIDE)
  slab(undefined, pb, B, F, F + H, pa, pb, SIDE)
  // Pale aqua tiles on top, and an aqua band round the front edges.
  slab(undefined, P0, B, F + H, F + H + 0.006, P0, pa, TOP)
  slab(undefined, P0, pa, F + H, F + H + 0.006, pa, B, TOP)
  slab(undefined, pa, B, F + H, F + H + 0.006, pb, B, TOP)
  slab(undefined, pb, B, F + H, F + H + 0.006, pa, pb, TOP)
  slab(undefined, P0 - 0.005, B, F + H - 0.03, F + H - 0.015, P0 - 0.006, P0 + 0.01, TRIM)
  slab(undefined, P0 - 0.006, P0 + 0.01, F + H - 0.03, F + H - 0.015, P0, B, TRIM)

  // Pool basin (deep blue floor) and see-through water on top.
  slab(undefined, pa, pb, F, F + 0.02, pa, pb, '#5CC2E6')
  const water = slab(undefined, pa + 0.002, pb - 0.002, WATER_TOP - 0.1, WATER_TOP, pa + 0.002, pb - 0.002, '#FFFFFF')
  Material.setPbrMaterial(water, {
    albedoColor: Color4.create(0.55, 0.86, 0.98, 0.72),
    emissiveColor: Color3.create(0.45, 0.82, 0.95),
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metallic: 0,
    specularIntensity: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })

  // Soft rounded white rim round the pool, with puffy corners.
  const rimY = F + H + 0.02
  const len = POOL_HALF * 2
  part(undefined, 'cyl', [POOL_C, rimY, pa], [0.05, len, 0.05], RIM, [0, 0, 90])
  part(undefined, 'cyl', [POOL_C, rimY, pb], [0.05, len, 0.05], RIM, [0, 0, 90])
  part(undefined, 'cyl', [pa, rimY, POOL_C], [0.05, len, 0.05], RIM, [90, 0, 0])
  part(undefined, 'cyl', [pb, rimY, POOL_C], [0.05, len, 0.05], RIM, [90, 0, 0])
  for (const x of [pa, pb]) for (const z of [pa, pb]) part(undefined, 'sphere', [x, rimY, z], [0.075, 0.075, 0.075], '#FFD1DC')

  // Puppy ramp from the platform down into the water, with little paw-grip stripes.
  const ramp = group(undefined, [pa + 0.12, F + H - 0.05, POOL_C + 0.06], [0, 0, -24])
  part(ramp, 'box', [0, 0, 0], [0.26, 0.022, 0.16], '#FFB3C6')
  for (const x of [-0.08, 0, 0.08]) part(ramp, 'box', [x, 0.013, 0], [0.018, 0.006, 0.13], '#FF8FAB')

  // Rubber duck.
  duck = group(undefined, [POOL_C + 0.12, WATER_TOP, POOL_C - 0.1], [0, 220, 0])
  part(duck, 'sphere', [0, 0.02, 0], [0.11, 0.08, 0.13], '#FFD84D', [0, 0, 0], 0.5)
  part(duck, 'sphere', [0, 0.04, -0.06], [0.05, 0.05, 0.04], '#FFD84D', [-30, 0, 0], 0.5)
  part(duck, 'sphere', [0, 0.085, 0.03], [0.07, 0.07, 0.07], '#FFD84D', [0, 0, 0], 0.5)
  part(duck, 'sphere', [0, 0.078, 0.07], [0.04, 0.016, 0.035], '#FF9F43', [0, 0, 0], 0.5)
  for (const s of [-1, 1]) {
    part(duck, 'sphere', [s * 0.022, 0.095, 0.058], [0.014, 0.016, 0.01], '#3B2B3B')
    part(duck, 'sphere', [s * 0.03, 0.076, 0.052], [0.018, 0.01, 0.006], '#FF9EB5', [0, 0, 0], 0.6)
  }

  // Foam on the water and bubbles drifting up.
  for (const [x, z, s] of [
    [-0.25, -0.24, 0.09],
    [-0.18, -0.27, 0.06],
    [0.26, 0.22, 0.08],
    [0.2, 0.27, 0.055],
    [-0.27, 0.2, 0.06]
  ]) {
    part(undefined, 'sphere', [POOL_C + x, WATER_TOP + 0.005, POOL_C + z], [s, s * 0.6, s], '#FFFFFF', [0, 0, 0], 0.6)
  }
  for (let i = 0; i < 7; i++) {
    const size = 0.025 + Math.random() * 0.03
    const e = part(undefined, 'sphere', [POOL_C, WATER_TOP, POOL_C], [size, size, size], i % 3 === 0 ? '#FFE3F0' : '#F2FCFF', [0, 0, 0], 0.8)
    bubbles.push({ e, x: 0, z: 0, t: Math.random() * 3, speed: 0.12 + Math.random() * 0.1, size })
  }

  // Tiled splashbacks on both walls (they lower with their wall).
  const top = F + H + 0.52
  paintTexture(part(w.wallZ, 'box', [(P0 + B) / 2, (F + H + top) / 2, B - 0.03], [B - P0, top - F - H, 0.015]), 'assets/textures/tiles.png')
  // Built like the other splashback and turned a quarter turn, so the tiles map the same way.
  paintTexture(
    part(w.wallX, 'box', [B - 0.03, (F + H + top) / 2, (P0 + B) / 2], [B - P0, top - F - H, 0.015], undefined, [0, 90, 0]),
    'assets/textures/tiles.png'
  )
  slab(w.wallZ, P0 - 0.01, B, top - 0.005, top + 0.02, B - 0.05, B - 0.02, RIM)
  slab(w.wallX, B - 0.05, B - 0.02, top - 0.005, top + 0.02, P0 - 0.01, B, RIM)

  // Shower on the back wall: pipe, arm and a pink rose, dripping into the pool.
  const d = w.decorZ
  part(d, 'cyl', [SHOWER.x, (F + H + SHOWER.y + 0.08) / 2, B - 0.05], [0.03, SHOWER.y + 0.08 - F - H, 0.03], '#D9E6EE')
  part(d, 'cyl', [SHOWER.x, SHOWER.y + 0.08, (B - 0.05 + SHOWER.z) / 2], [0.03, B - 0.05 - SHOWER.z, 0.03], '#D9E6EE', [90, 0, 0])
  part(d, 'sphere', [SHOWER.x, SHOWER.y + 0.08, B - 0.05], [0.045, 0.045, 0.045], '#D9E6EE')
  part(d, 'cone', [SHOWER.x, SHOWER.y + 0.045, SHOWER.z], [0.13, 0.07, 0.13], '#FF8FAB')
  part(d, 'cyl', [SHOWER.x, SHOWER.y + 0.008, SHOWER.z], [0.14, 0.012, 0.14], '#FFD1DC')
  // Two taps: warm pink and cool blue.
  for (const [dx, c] of [
    [-0.08, '#FF8FAB'],
    [0.08, '#7FC8F8']
  ] as [number, string][]) {
    part(d, 'cyl', [SHOWER.x + dx, F + H + 0.34, B - 0.06], [0.05, 0.04, 0.05], c, [90, 0, 0], 0.5)
  }
  for (let i = 0; i < 5; i++) {
    const e = part(d, 'sphere', [SHOWER.x, SHOWER.y, SHOWER.z], [0.022, 0.034, 0.022], '#A8E4FA', [0, 0, 0], 0.9)
    drops.push({ e, t: i / 5, x: (Math.random() - 0.5) * 0.08, z: (Math.random() - 0.5) * 0.08 })
  }

  // Rolled towels stacked by the step: pink, mint and lemon.
  const tx0 = 9.33
  const tz0 = P0 + 0.12
  for (const [dx, dy, c] of [
    [-0.075, 0, '#FFB3C6'],
    [0.075, 0, '#A8E6CF'],
    [0, 0.072, '#FFE29A']
  ] as [number, number, string][]) {
    part(undefined, 'cyl', [tx0 + dx, F + H + 0.04 + dy, tz0], [0.075, 0.2, 0.075], c, [90, 0, 0])
    part(undefined, 'cyl', [tx0 + dx, F + H + 0.04 + dy, tz0 - 0.101], [0.035, 0.004, 0.035], '#FFFFFF', [90, 0, 0])
  }

  // Shampoo bottles with pump tops, and a yellow sponge.
  for (const [x, z, c, h] of [
    [P0 + 0.08, B - 0.08, '#C9A8F0', 0.15],
    [P0 + 0.19, B - 0.07, '#FF8FAB', 0.12],
    [P0 + 0.09, B - 0.19, '#8BD3C7', 0.1]
  ] as [number, number, string, number][]) {
    part(undefined, 'cyl', [x, F + H + h / 2, z], [0.07, h, 0.07], c)
    part(undefined, 'sphere', [x, F + H + h, z], [0.07, 0.035, 0.07], c)
    part(undefined, 'cyl', [x, F + H + h + 0.03, z], [0.018, 0.04, 0.018], '#FFFFFF')
    part(undefined, 'box', [x + 0.015, F + H + h + 0.05, z], [0.04, 0.012, 0.016], '#FFFFFF')
    part(undefined, 'box', [x, F + H + h * 0.5, z - 0.036], [0.045, 0.04, 0.004], '#FFFFFF')
  }
  part(undefined, 'box', [P0 + 0.12, F + H + 0.025, P0 + 0.12], [0.11, 0.045, 0.07], '#FFE066', [0, 20, 0])
  part(undefined, 'box', [P0 + 0.12, F + H + 0.05, P0 + 0.12], [0.112, 0.01, 0.072], '#7BC67B', [0, 20, 0])

  engine.addSystem(bathSystem)
}

let time = 0
function bathSystem(dt: number) {
  time += dt
  // Duck bobs and turns lazily round the pool.
  const a = time * 0.35
  setPos(duck, POOL_C + Math.cos(a) * 0.14, WATER_TOP - 0.005 + Math.sin(time * 2.4) * 0.008, POOL_C + Math.sin(a) * 0.14)
  // Face along its little circle.
  setRot(duck, 0, (-a * 180) / Math.PI, 0)

  for (const b of bubbles) {
    b.t += dt * b.speed * 4
    if (b.t > 1.6) {
      b.t = 0
      b.x = POOL_C + (Math.random() - 0.5) * POOL_HALF * 1.6
      b.z = POOL_C + (Math.random() - 0.5) * POOL_HALF * 1.6
    }
    const k = b.t / 1.6
    const s = b.size * (k < 0.1 ? k / 0.1 : k > 0.85 ? (1 - k) / 0.15 : 1)
    setPos(b.e, b.x + Math.sin(time * 3 + b.size * 90) * 0.01, WATER_TOP + k * 0.35, b.z)
    setScale(b.e, s, s, s)
  }

  for (const d of drops) {
    d.t += dt * 1.6
    if (d.t > 1) {
      d.t -= 1
      d.x = (Math.random() - 0.5) * 0.08
      d.z = (Math.random() - 0.5) * 0.08
    }
    const y = SHOWER.y - d.t * (SHOWER.y - WATER_TOP)
    setPos(d.e, SHOWER.x + d.x, y, SHOWER.z + d.z)
  }
}
