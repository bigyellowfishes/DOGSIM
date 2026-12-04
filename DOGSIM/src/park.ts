import { engine, Entity, Material, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { FLOOR_Y } from './config'
import { group, part, setBuildRoot, setPos, setRot, setScale } from './parts'

// The park: a floating garden island the size of all four rooms together (2 x 2), sitting above the
// building. It is built in world coordinates, centred on the building centre. You get here by
// stepping on the arrow tile in the corner of any room nearest the middle of the building; the
// little house marker on the centre plaza takes you back down.

export const PARK_HALF = 3.2
export const PARK_MIN = 8 - PARK_HALF
export const PARK_MAX = 8 + PARK_HALF
export const PARK_Y = FLOOR_Y + 2.4 // top of the lawn
/** The house marker in the middle of the plaza: step on it to go back down. */
export const PARK_HOME = { x: 8, z: 8, r: 0.24 }
/** Where the vet appears when arriving in the park. */
export const PARK_ARRIVE = { x: 7.45, z: 7.45 }

export type ParkRect = { x0: number; x1: number; z0: number; z1: number }
export const PARK_OBSTACLES: ParkRect[] = []

let root: Entity
const butterflies: { e: Entity; wings: Entity[]; cx: number; cz: number; r: number; speed: number; phase: number; h: number }[] = []

const Y = PARK_Y
const LAWN = '#A3DE8E'

function block(x: number, z: number, half: number) {
  PARK_OBSTACLES.push({ x0: x - half, x1: x + half, z0: z - half, z1: z + half })
}

export function getParkRoot() {
  return root
}

/** Shows or hides the whole park. */
export function showPark(visible: boolean) {
  const s = visible ? 1 : 0
  setScale(root, s, s, s)
}

export function buildPark() {
  root = group(undefined, [0, 0, 0])
  setBuildRoot(root)
  const S = PARK_HALF * 2

  // Island: wooden base, pink trim, a layer of soil and the lawn on top.
  part(undefined, 'box', [8, Y - 0.36, 8], [S + 0.26, 0.3, S + 0.26], '#F2CDA8')
  part(undefined, 'box', [8, Y - 0.205, 8], [S + 0.16, 0.03, S + 0.16], '#FFB3C6')
  part(undefined, 'box', [8, Y - 0.12, 8], [S + 0.06, 0.15, S + 0.06], '#B98A63')
  // One soft pastel green, like the rest of the clinic.
  part(undefined, 'box', [8, Y - 0.03, 8], [S, 0.06, S], LAWN)

  // Stepping-stone paths from each side meeting at a round plaza in the middle.
  part(undefined, 'cyl', [8, Y + 0.008, 8], [1.1, 0.02, 1.1], '#F3E9DC')
  part(undefined, 'cyl', [8, Y + 0.012, 8], [0.9, 0.02, 0.9], '#FBF4EA')
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]) {
    for (let i = 0; i < 6; i++) {
      const d = 0.78 + i * 0.4
      const wob = (i % 2 ? 1 : -1) * 0.05
      part(
        undefined,
        'cyl',
        [8 + dx * d + dz * wob, Y + 0.008, 8 + dz * d + dx * wob],
        [0.26 + (i % 3) * 0.02, 0.02, 0.22 + (i % 2) * 0.03],
        i % 2 ? '#EFE3D3' : '#F6EDE1',
        [0, i * 23, 0]
      )
    }
  }

  // The way home: a glowing ring with a little pink house on it.
  part(undefined, 'cyl', [8, Y + 0.02, 8], [0.46, 0.01, 0.46], '#FFD1DC', [0, 0, 0], 0.9)
  part(undefined, 'cyl', [8, Y + 0.024, 8], [0.36, 0.01, 0.36], '#FFFFFF', [0, 0, 0], 0.6)
  part(undefined, 'box', [8, Y + 0.075, 8], [0.12, 0.1, 0.12], '#FFFFFF', [0, 45, 0])
  part(undefined, 'cone', [8, Y + 0.16, 8], [0.2, 0.08, 0.2], '#FF8FAB', [0, 0, 0], 0.5)
  part(undefined, 'box', [8 - 0.03, Y + 0.06, 8 - 0.03], [0.04, 0.06, 0.012], '#FF8FAB', [0, 45, 0])

  // Fluffy trees, one in each corner of the lawn (one is a cherry blossom).
  tree(6.0, 6.1, ['#6CCB55', '#7AD565', '#5DBB4A'])
  tree(10.0, 6.0, ['#FFB7CF', '#FFC9DA', '#FFA5C2'])
  tree(10.1, 10.0, ['#6CCB55', '#86D96C', '#5DBB4A'])
  tree(5.9, 9.4, ['#5DBB4A', '#73D05C', '#66C653'])

  pond(9.6, 8.95)
  bench(6.55, 7.55, 90, '#FFB3C6')
  bench(8.55, 10.55, 180, '#A8E6CF')

  // Flower beds.
  flowers(6.7, 10.3, ['#FF8FAB', '#FFD166', '#FFFFFF', '#B8A1FF'])
  flowers(10.4, 7.3, ['#FFB3C6', '#FFE066', '#C9A8F0', '#FF8F8F'])
  flowers(7.2, 5.6, ['#FF8FAB', '#FFFFFF', '#FFD166', '#8BD3C7'])
  flowers(9.2, 6.9, ['#B8A1FF', '#FFB3C6', '#FFFFFF', '#FFE066'])

  // White picket fence round the edge.
  fence()

  // Butterflies.
  butterfly(7.0, 7.2, 0.7, '#FFB3C6', 0.0)
  butterfly(9.4, 9.0, 0.8, '#FFE066', 2.0)
  butterfly(9.0, 6.4, 0.6, '#B8A1FF', 4.0)

  setBuildRoot(undefined)
  showPark(false)
  engine.addSystem(parkSystem)
}

function tree(x: number, z: number, greens: string[]) {
  part(undefined, 'cyl', [x, Y + 0.25, z], [0.11, 0.5, 0.11], '#A9774F')
  part(undefined, 'cone', [x, Y + 0.03, z], [0.22, 0.08, 0.22], '#A9774F')
  part(undefined, 'sphere', [x, Y + 0.72, z], [0.62, 0.55, 0.62], greens[0])
  part(undefined, 'sphere', [x - 0.2, Y + 0.6, z + 0.1], [0.4, 0.36, 0.4], greens[1])
  part(undefined, 'sphere', [x + 0.18, Y + 0.62, z - 0.12], [0.42, 0.38, 0.42], greens[2])
  part(undefined, 'sphere', [x + 0.05, Y + 0.95, z + 0.02], [0.38, 0.34, 0.38], greens[1])
  block(x, z, 0.16)
}

function pond(x: number, z: number) {
  // Rim of round stones, see-through water, lily pads and a pink water lily.
  part(undefined, 'cyl', [x, Y + 0.012, z], [1.02, 0.03, 0.78], '#E3D7C7')
  const water = part(undefined, 'cyl', [x, Y + 0.022, z], [0.9, 0.03, 0.66])
  Material.setPbrMaterial(water, {
    albedoColor: Color4.create(0.5, 0.82, 0.97, 0.85),
    emissiveColor: Color3.create(0.42, 0.78, 0.95),
    emissiveIntensity: 0.4,
    roughness: 0.1,
    metallic: 0,
    specularIntensity: 1,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  for (const [dx, dz, s] of [
    [-0.22, 0.08, 0.16],
    [0.15, -0.12, 0.13],
    [0.25, 0.16, 0.11]
  ]) {
    part(undefined, 'cyl', [x + dx, Y + 0.042, z + dz], [s, 0.008, s], '#58B04A')
  }
  part(undefined, 'sphere', [x - 0.22, Y + 0.06, z + 0.08], [0.06, 0.04, 0.06], '#FF8FAB', [0, 0, 0], 0.6)
  part(undefined, 'sphere', [x - 0.22, Y + 0.075, z + 0.08], [0.025, 0.02, 0.025], '#FFE066', [0, 0, 0], 0.6)
  PARK_OBSTACLES.push({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.38, z1: z + 0.38 })
}

function bench(x: number, z: number, yaw: number, color: string) {
  const g = group(undefined, [x, Y, z], [0, yaw, 0])
  part(g, 'box', [0, 0.17, 0], [0.62, 0.04, 0.2], color)
  part(g, 'box', [0, 0.3, -0.09], [0.62, 0.14, 0.03], color)
  for (const sx of [-0.25, 0.25]) {
    part(g, 'box', [sx, 0.08, 0.05], [0.04, 0.16, 0.04], '#FFFFFF')
    part(g, 'box', [sx, 0.12, -0.08], [0.04, 0.24, 0.04], '#FFFFFF')
  }
  part(g, 'sphere', [0.18, 0.21, 0.01], [0.09, 0.06, 0.09], '#FFFFFF')
  const r = yaw % 180 === 0 ? { hx: 0.34, hz: 0.14 } : { hx: 0.14, hz: 0.34 }
  PARK_OBSTACLES.push({ x0: x - r.hx, x1: x + r.hx, z0: z - r.hz, z1: z + r.hz })
}

function flowers(x: number, z: number, colors: string[]) {
  const spots = [
    [0, 0],
    [0.12, 0.06],
    [-0.1, 0.09],
    [0.05, -0.12],
    [-0.13, -0.06],
    [0.16, -0.08]
  ]
  spots.forEach(([dx, dz], i) => {
    const h = 0.09 + (i % 3) * 0.025
    part(undefined, 'cyl', [x + dx, Y + h / 2, z + dz], [0.012, h, 0.012], '#4AA83B')
    part(undefined, 'sphere', [x + dx, Y + h, z + dz], [0.06, 0.045, 0.06], colors[i % colors.length], [0, 0, 0], 0.55)
  })
  part(undefined, 'sphere', [x, Y + 0.02, z], [0.34, 0.06, 0.3], '#8FD47A')
}

function fence() {
  const inset = 0.12
  const lo = PARK_MIN + inset
  const hi = PARK_MAX - inset
  const n = 9
  // (Corner posts are shared by two sides; doubling them up is harmless.)
  for (let i = 0; i < n; i++) {
    const t = lo + ((hi - lo) * i) / (n - 1)
    for (const [x, z] of [
      [t, lo],
      [t, hi],
      [lo, t],
      [hi, t]
    ]) {
      part(undefined, 'box', [x, Y + 0.13, z], [0.05, 0.26, 0.05], '#FFFFFF')
      part(undefined, 'cone', [x, Y + 0.29, z], [0.07, 0.06, 0.07], '#FFFFFF')
    }
  }
  for (const y of [0.09, 0.2]) {
    part(undefined, 'box', [8, Y + y, lo], [hi - lo, 0.03, 0.02], '#FFFFFF')
    part(undefined, 'box', [8, Y + y, hi], [hi - lo, 0.03, 0.02], '#FFFFFF')
    part(undefined, 'box', [lo, Y + y, 8], [0.02, 0.03, hi - lo], '#FFFFFF')
    part(undefined, 'box', [hi, Y + y, 8], [0.02, 0.03, hi - lo], '#FFFFFF')
  }
}

function butterfly(cx: number, cz: number, r: number, color: string, phase: number) {
  const e = group(undefined, [cx, Y + 0.5, cz])
  part(e, 'cyl', [0, 0, 0], [0.012, 0.06, 0.012], '#6B4F6B', [90, 0, 0])
  const wings: Entity[] = []
  for (const s of [-1, 1]) {
    const w = group(e, [0, 0, 0])
    part(w, 'sphere', [s * 0.04, 0, 0.01], [0.07, 0.008, 0.06], color, [0, 0, 0], 0.8)
    part(w, 'sphere', [s * 0.032, 0, -0.03], [0.05, 0.008, 0.04], color, [0, 0, 0], 0.8)
    wings.push(w)
  }
  butterflies.push({ e, wings, cx, cz, r, speed: 0.5 + phase * 0.05, phase, h: 0.45 + phase * 0.03 })
}

let time = 0
function parkSystem(dt: number) {
  time += dt
  for (const b of butterflies) {
    const a = time * b.speed + b.phase
    const x = b.cx + Math.cos(a) * b.r
    const z = b.cz + Math.sin(a * 1.3) * b.r * 0.7
    setPos(b.e, x, Y + b.h + Math.sin(time * 2.2 + b.phase) * 0.08, z)
    const dx = -Math.sin(a) * b.r
    const dz = Math.cos(a * 1.3) * b.r * 0.91
    setRot(b.e, 0, (Math.atan2(dx, dz) * 180) / Math.PI, 0)
    const flap = Math.sin(time * 22 + b.phase) * 55
    setRot(b.wings[0], 0, 0, flap)
    setRot(b.wings[1], 0, 0, -flap)
  }
}

