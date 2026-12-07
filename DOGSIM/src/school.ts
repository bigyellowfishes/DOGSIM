import { onLangChange, t } from './lang'
import { Entity, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { FLOOR_Y, ROOM_MAX, SHIFT } from './config'
import { group, model, setRot, setScale } from './parts'
import type { Rect, Room } from './room'

// Puppy School: a little learning space. A chalkboard with today's tricks, a training mat in front
// of it, a gold-star chart that fills up as pups learn, alphabet blocks, a treat jar, a bookshelf
// and a puzzle board. A pup on a "Learn" lesson sits on the mat and shows off its tricks.

const F = FLOOR_Y
const B = ROOM_MAX

/** Where the pup sits for a lesson, and where the carer stands to teach. */
export const LESSON_SPOT = { x: 8.2 + SHIFT, z: 8.95 + SHIFT }
export const TEACHER_SPOT = { x: 8.2 + SHIFT, z: 8.35 + SHIFT }

export const SCHOOL_OBSTACLES: Rect[] = [
  { x0: 6.55 + SHIFT, x1: 7.2 + SHIFT, z0: 9.0 + SHIFT, z1: 9.5 + SHIFT }, // alphabet blocks
  { x0: 9.05 + SHIFT, x1: 9.5 + SHIFT, z0: 9.05 + SHIFT, z1: 9.5 + SHIFT }, // treat table
  { x0: 9.3 + SHIFT, x1: B, z0: 6.65 + SHIFT, z1: 7.45 + SHIFT }, // bookshelf
  { x0: 7.05 + SHIFT, x1: 7.55 + SHIFT, z0: 7.0 + SHIFT, z1: 7.35 + SHIFT } // puzzle board
]

function text(parent: Entity | undefined, pos: [number, number, number], value: string, size: number, color: string, rotY = 0) {
  const e = group(parent, pos, [0, rotY, 0])
  TextShape.create(e, { text: value, fontSize: size, textColor: Color4.fromHexString(color) })
  return e
}

/** The Follow lesson's three marks on the classroom floor, in the order you walk to them. */
export const FOLLOW_MARKS = [
  { x: 7.05 + SHIFT, z: 8.3 + SHIFT },
  { x: 8.35 + SHIFT, z: 7.55 + SHIFT },
  { x: 8.95 + SHIFT, z: 8.45 + SHIFT }
]
const marks: { pad: Entity; star: Entity }[] = []

/**
 * Shows the Follow lesson's marks: the next one to walk to pulses, finished ones carry a gold
 * star, and the rest wait. next = -1 hides them all.
 */
/** Dev/tests: how many of the Follow lesson's marks are showing. */
export function devMarksShown() {
  return marks.filter((m) => Transform.get(m.pad).scale.x > 0).length
}

export function showMarks(next: number, done: number, t: number) {
  marks.forEach((m, i) => {
    const on = next >= 0
    const s = !on ? 0 : i === next ? 1 + Math.sin(t * 6) * 0.12 : 0.85
    setScale(m.pad, s * 1.6, 1.6 * (on ? 1 : 0), s * 1.6)
    const st = on && i < done ? 1.6 : 0
    setScale(m.star, st, st, st)
    setRot(m.star, 0, t * 90 + i * 40, 0)
  })
}

const stars: Entity[] = []
let starCount = 0

/** Pops a gold star onto the chart (it wraps round once the chart is full). */
export function addStar() {
  const s = stars[starCount % stars.length]
  if (starCount >= stars.length) for (const e of stars) setScale(e, 0, 0, 0)
  setScale(s, 1, 1, 1)
  starCount++
}

export function buildSchool(room: Room) {
  // The furniture is modelled (assets/props): the rug and teacher's mat, alphabet blocks, the treat
  // jar on its table, the bookshelf with its globe and mortarboard, and the puzzle board.
  model(undefined, 'school_floor.glb', [8 + SHIFT, F, 8 + SHIFT])

  // ---- chalkboard on the back-left wall, with today's lesson chalked on
  model(room.decorZ, 'school_board.glb', [8 + SHIFT, F, 8 + SHIFT])
  const bx = 8.2 + SHIFT
  const by = F + 0.86
  const bz = B - 0.04
  text(room.decorZ, [bx, by + 0.15, bz], 'Puppy School', 1.05, '#FFFFFF')
  const board = text(room.decorZ, [bx, by - 0.04, bz], 'SIT   PAW   SPIN', 0.8, '#FFE08A')
  text(room.decorZ, [bx, by - 0.17, bz], 'Good pups get stars!', 0.55, '#FFC2D4')

  // ---- gold-star chart on the back-right wall; the stars pop in as pups learn
  model(room.decorX, 'school_chart.glb', [8 + SHIFT, F, 8 + SHIFT])
  const cx = B - 0.025
  const cy = F + 0.86
  const cz = 8.1 + SHIFT
  const pupils = text(room.decorX, [cx - 0.045, cy + 0.22, cz], 'Star Pupils', 0.8, '#FF5C8A', 90)
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 5; c++) {
      const star = model(room.decorX, 'star.glb', [cx - 0.012, cy + 0.01 - r * 0.15, cz + 0.26 - c * 0.13], [0, 90, 0])
      setScale(star, 0, 0, 0)
      stars.push(star)
    }
  }

  // the Follow lesson's marks (hidden until a lesson needs them)
  for (const m of FOLLOW_MARKS) {
    const pad = model(undefined, 'lesson_mark.glb', [m.x, F + 0.012, m.z])
    const star = model(undefined, 'star.glb', [m.x, F + 0.16, m.z])
    setScale(pad, 0, 0, 0)
    setScale(star, 0, 0, 0)
    marks.push({ pad, star })
  }

  // a label on the treat jar
  const treats = text(undefined, [9.18 + SHIFT, F + 0.265, 9.18 + SHIFT], 'TREATS', 0.42, '#FF5C8A', 45)
  // the signs follow the language setting
  const signs = () => {
    TextShape.getMutable(board).text = t('SIT   PAW   SPIN', 'SENTA   PATA   GIRA')
    TextShape.getMutable(pupils).text = t('Star Pupils', 'Alunos Estrela')
    TextShape.getMutable(treats).text = t('TREATS', 'PETISCOS')
  }
  signs()
  onLangChange(signs)
}
