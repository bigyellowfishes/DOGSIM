import { onLangChange, t } from './lang'
import { Entity, TextShape } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { AGILITY_SIZE, FLOOR_Y, ROOM_MIN } from './config'
import { group, model } from './parts'
import type { Rect, Room } from './room'

// The Agility Course: a show-ring style run on green turf. Start posts, a hurdle, weave poles, a tyre
// jump, a tunnel and an A-frame, with rosettes, bunting and a scoreboard. A pup on an "Agility" run
// follows COURSE from start to finish, and the scoreboard shows its time.

const F = FLOOR_Y
// A bigger room than the others (4 m rather than 3.2 m), so the run has space round every obstacle.
const B = ROOM_MIN + AGILITY_SIZE
const C = ROOM_MIN + AGILITY_SIZE / 2

// (keep in step with /home/claude/props/agility.mjs, which models them)
const HURDLE = { x: 7.25, z: 8.65 }
const WEAVE = { x0: 7.55, z: 9.78, gap: 0.34, n: 6, swing: 0.12 }
const TYRE = { x: 9.84, z: 9.22, y: 0.3 }
const TUNNEL = { x: 9.84, z0: 7.43, z1: 8.49 }
const AFRAME = { x0: 8.15, x1: 9.35, z: 6.98, peak: 0.36 }
export const COURSE_START = { x: 7.25, z: 7.55 }

export const AGILITY_OBSTACLES: Rect[] = [
  { x0: HURDLE.x - 0.25, x1: HURDLE.x + 0.25, z0: HURDLE.z - 0.06, z1: HURDLE.z + 0.06 }, // hurdle
  { x0: WEAVE.x0 - 0.07, x1: WEAVE.x0 + WEAVE.gap * (WEAVE.n - 1) + 0.07, z0: WEAVE.z - 0.06, z1: WEAVE.z + 0.06 }, // weave poles
  { x0: TYRE.x - 0.29, x1: TYRE.x + 0.29, z0: TYRE.z - 0.07, z1: TYRE.z + 0.07 }, // tyre
  { x0: TUNNEL.x - 0.27, x1: TUNNEL.x + 0.27, z0: TUNNEL.z0, z1: TUNNEL.z1 }, // tunnel
  { x0: AFRAME.x0, x1: AFRAME.x1, z0: AFRAME.z - 0.18, z1: AFRAME.z + 0.18 } // A-frame
]

// ---------------------------------------------------------------- the run

export type CoursePoint = { x: number; z: number; s: number }

/** Control points of the run, smoothed into COURSE below. */
const CONTROL: [number, number][] = [
  [COURSE_START.x, COURSE_START.z],
  [HURDLE.x, 8.05],
  [HURDLE.x, HURDLE.z], // over the hurdle
  [7.28, 9.25],
  [7.3, 9.62],
  ...Array.from({ length: WEAVE.n }, (_, i): [number, number] => {
    // weave round the poles: level with each pole, on alternate sides, so the run crosses the line
    // of poles in the gaps between them (never through a pole)
    const x = WEAVE.x0 + i * WEAVE.gap
    return [x, WEAVE.z + (i % 2 === 0 ? WEAVE.swing : -WEAVE.swing)]
  }),
  [9.6, 9.62],
  [TYRE.x, 9.5],
  [TYRE.x, TYRE.z], // through the tyre
  [TYRE.x, 8.75],
  [TUNNEL.x, (TUNNEL.z0 + TUNNEL.z1) / 2], // through the tunnel
  [TUNNEL.x, 7.26],
  [9.8, 6.98], // round the front of the room
  [AFRAME.x1 - 0.02, AFRAME.z],
  [(AFRAME.x0 + AFRAME.x1) / 2, AFRAME.z], // over the A-frame
  [AFRAME.x0 + 0.02, AFRAME.z],
  [7.8, 7.22],
  [COURSE_START.x, COURSE_START.z]
]

/** The run as evenly spaced points (about 2 cm apart); s is the distance along the run. */
export const COURSE: CoursePoint[] = (() => {
  const dense: [number, number][] = []
  const P = (i: number) => CONTROL[Math.max(0, Math.min(CONTROL.length - 1, i))]
  for (let i = 0; i < CONTROL.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)]
    for (let k = 0; k < 20; k++) {
      const t = k / 20
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  dense.push(CONTROL[CONTROL.length - 1])
  const out: CoursePoint[] = [{ x: dense[0][0], z: dense[0][1], s: 0 }]
  let s = 0
  for (let i = 1; i < dense.length; i++) {
    s += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1])
    out.push({ x: dense[i][0], z: dense[i][1], s })
  }
  return out
})()
export const COURSE_LENGTH = COURSE[COURSE.length - 1].s

/** Where along the run (s in metres) the pup is: position and direction of travel. */
export function courseAt(s: number) {
  s = Math.max(0, Math.min(COURSE_LENGTH, s))
  let lo = 0
  let hi = COURSE.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (COURSE[mid].s <= s) lo = mid
    else hi = mid
  }
  const a = COURSE[lo]
  const b = COURSE[hi]
  const k = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: b.x - a.x, dz: b.z - a.z }
}

/**
 * Height above the floor at (x, z) on the run, and whether the pup is hidden inside the tunnel.
 * jump scales the hurdle and tyre leaps to the pup's size.
 */
export function courseHeight(x: number, z: number, jump: number): { y: number; hidden: boolean; obstacle: string } {
  if (Math.abs(x - HURDLE.x) < 0.2 && Math.abs(z - HURDLE.z) < 0.3)
    return { y: jump * Math.cos(((z - HURDLE.z) / 0.3) * Math.PI * 0.5), hidden: false, obstacle: 'Hup!' }
  if (Math.abs(x - TYRE.x) < 0.2 && Math.abs(z - TYRE.z) < 0.3)
    return { y: (jump + 0.06) * Math.cos(((z - TYRE.z) / 0.3) * Math.PI * 0.5), hidden: false, obstacle: 'Tyre!' }
  if (Math.abs(x - TUNNEL.x) < 0.2 && z > TUNNEL.z0 + 0.02 && z < TUNNEL.z1 - 0.02) return { y: 0, hidden: true, obstacle: 'Tunnel!' }
  if (Math.abs(z - AFRAME.z) < 0.16 && x > AFRAME.x0 && x < AFRAME.x1) {
    const mid = (AFRAME.x0 + AFRAME.x1) / 2
    const half = (AFRAME.x1 - AFRAME.x0) / 2
    return { y: AFRAME.peak * (1 - Math.abs(x - mid) / half) + 0.02, hidden: false, obstacle: 'Climb!' }
  }
  if (z > WEAVE.z - 0.2 && x > WEAVE.x0 - 0.15 && x < WEAVE.x0 + WEAVE.gap * WEAVE.n) return { y: 0, hidden: false, obstacle: 'Weave!' }
  return { y: 0, hidden: false, obstacle: '' }
}

// ---------------------------------------------------------------- scoreboard

let lastRun = 0
let bestRun = 0
let lastText: Entity
let bestText: Entity

/** Shows the last run's time and the best so far on the scoreboard. */
export function setRunTimes(last: number, best: number) {
  lastRun = last
  bestRun = best
  TextShape.getMutable(lastText).text = `${t('Last', 'Última')}  ${last.toFixed(1)}s`
  TextShape.getMutable(bestText).text = `${t('Best', 'Melhor')}  ${best.toFixed(1)}s`
}

function text(parent: Entity | undefined, pos: [number, number, number], value: string, size: number, color: string, rotY = 0) {
  const e = group(parent, pos, [0, rotY, 0])
  TextShape.create(e, { text: value, fontSize: size, textColor: Color4.fromHexString(color) })
  return e
}

// ---------------------------------------------------------------- building

export function buildAgility(room: Room) {
  // Everything physical is modelled (assets/props): turf, start posts, hurdle, weave poles, tyre,
  // tunnel and A-frame on the floor; the banner, rosettes and bunting on the left wall; the
  // scoreboard, a rosette and bunting on the right wall. The words stay live text.
  model(undefined, 'agility_floor.glb', [8, F, 8])
  model(room.decorZ, 'agility_wallz.glb', [8, F, 8])
  model(room.decorX, 'agility_wallx.glb', [8, F, 8])

  const champ = text(room.decorZ, [C, F + 1.0, B - 0.05], 'AGILITY CHAMPIONSHIP', 0.75, '#FFFFFF')
  const clear = text(room.decorX, [B - 0.06, F + 1.0, C + 0.1], 'CLEAR ROUND', 0.7, '#FFD166', 90)
  lastText = text(room.decorX, [B - 0.06, F + 0.86, C + 0.1], 'Last  --', 0.75, '#FFFFFF', 90)
  bestText = text(room.decorX, [B - 0.06, F + 0.74, C + 0.1], 'Best  --', 0.75, '#8FD37E', 90)
  // the signs follow the language setting
  const signs = () => {
    TextShape.getMutable(champ).text = t('AGILITY CHAMPIONSHIP', 'CAMPEONATO DE AGILITY')
    TextShape.getMutable(clear).text = t('CLEAR ROUND', 'PERCURSO PERFEITO')
    TextShape.getMutable(lastText).text = `${t('Last', 'Última')}  ${lastRun ? lastRun.toFixed(1) + 's' : '--'}`
    TextShape.getMutable(bestText).text = `${t('Best', 'Melhor')}  ${bestRun ? bestRun.toFixed(1) + 's' : '--'}`
  }
  signs()
  onLangChange(signs)
}
