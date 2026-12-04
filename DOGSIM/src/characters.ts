import { Entity } from '@dcl/sdk/ecs'
import { FLOOR_Y } from './config'
import { group, part } from './parts'

// Both characters are chibi models built from primitives. They face +Z with their feet at y = 0.

export type VetModel = {
  root: Entity
  body: Entity
  footL: Entity
  footR: Entity
  handR: Entity
  handL: Entity
  eyes: Entity[]
}

export type DogModel = {
  root: Entity
  bob: Entity
  torso: Entity
  head: Entity
  tail: Entity
  legs: Entity[]
  eyes: Entity[]
  tongue: Entity
  ears: Entity[]
}

const SKIN = '#FFE0C7'
const HAIR = '#8A5A44'
const JUMPER = '#FFD58A' // a cosy butter-yellow jumper
const TROUSERS = '#8FAEDD'
const APRON = '#8BD3C7'
const PINK = '#FF8FAB'
const BLUSH = '#FF9EB5'
const INK = '#3B2B3B'

export const EYE_SCALE_VET = { x: 0.034, y: 0.05, z: 0.02 }
export const EYE_SCALE_DOG = { x: 0.04, y: 0.046, z: 0.02 }

export function buildVet(x: number, z: number): VetModel {
  const root = group(undefined, [x, FLOOR_Y, z])
  const body = group(root, [0, 0, 0])

  // Little feet.
  const footL = part(root, 'sphere', [-0.045, 0.022, 0.01], [0.07, 0.045, 0.095], '#6B4F6B')
  const footR = part(root, 'sphere', [0.045, 0.022, 0.01], [0.07, 0.045, 0.095], '#6B4F6B')

  // Day-centre carer: a cosy jumper, a mint apron with a big pocket, and a pink heart on it.
  part(body, 'cyl', [0, 0.06, 0], [0.13, 0.06, 0.12], TROUSERS)
  part(body, 'cyl', [0, 0.135, 0], [0.19, 0.15, 0.17], JUMPER)
  part(body, 'cyl', [0, 0.212, 0], [0.12, 0.02, 0.11], JUMPER)
  part(body, 'box', [0, 0.12, 0.078], [0.13, 0.13, 0.012], APRON)
  part(body, 'box', [0, 0.09, 0.086], [0.08, 0.04, 0.008], '#A9E2D8')
  part(body, 'sphere', [-0.011, 0.155, 0.085], [0.026, 0.026, 0.01], PINK)
  part(body, 'sphere', [0.011, 0.155, 0.085], [0.026, 0.026, 0.01], PINK)
  part(body, 'box', [0, 0.143, 0.085], [0.024, 0.024, 0.01], PINK, [0, 0, 45])

  // Arms (sleeves) and hands. The right hand does the petting.
  part(body, 'sphere', [-0.1, 0.15, 0], [0.065, 0.09, 0.065], JUMPER)
  part(body, 'sphere', [0.1, 0.15, 0], [0.065, 0.09, 0.065], JUMPER)
  const handL = part(body, 'sphere', [-0.108, 0.095, 0.015], [0.05, 0.05, 0.05], SKIN)
  const handR = part(body, 'sphere', [0.108, 0.095, 0.015], [0.05, 0.05, 0.05], SKIN)

  // Big round head.
  const head = group(body, [0, 0.33, 0])
  part(head, 'sphere', [0, 0, 0], [0.24, 0.23, 0.23], SKIN)
  // Hair: a cap over the back of the head, bangs, and two buns with pink bows.
  part(head, 'sphere', [0, 0.025, -0.02], [0.255, 0.24, 0.235], HAIR)
  part(head, 'sphere', [0, 0.085, 0.055], [0.2, 0.075, 0.12], HAIR)
  part(head, 'sphere', [-0.065, 0.075, 0.075], [0.09, 0.06, 0.07], HAIR, [0, 0, 20])
  for (const s of [-1, 1]) {
    part(head, 'sphere', [s * 0.12, 0.09, -0.03], [0.09, 0.09, 0.09], HAIR)
    part(head, 'sphere', [s * 0.15, 0.13, -0.01], [0.05, 0.04, 0.03], PINK, [0, 0, s * 30])
    part(head, 'sphere', [s * 0.11, 0.15, -0.01], [0.05, 0.04, 0.03], PINK, [0, 0, -s * 30])
  }

  // Face: shiny eyes, rosy cheeks and a tiny smile.
  const eyes: Entity[] = []
  for (const s of [-1, 1]) {
    const eye = part(head, 'sphere', [s * 0.048, -0.005, 0.1], [EYE_SCALE_VET.x, EYE_SCALE_VET.y, EYE_SCALE_VET.z], INK)
    part(eye, 'sphere', [0.18, 0.22, 0.4], [0.38, 0.28, 0.4], '#FFFFFF', [0, 0, 0], 1)
    eyes.push(eye)
    part(head, 'sphere', [s * 0.078, -0.038, 0.088], [0.045, 0.024, 0.012], BLUSH, [0, 0, 0], 0.6)
  }
  part(head, 'sphere', [0, -0.045, 0.108], [0.022, 0.012, 0.01], '#E0607E')

  return { root, body, footL, footR, handR, handL, eyes }
}

// Corgi colours: warm peach-orange coat, creamy white fluff, pink ears and collar, gold tag.
const FUR = '#F0AE72'
const WHITE = '#FFF8F0'
const EAR_PINK = '#F7A9A8'
const COLLAR = '#F2858A'
const GOLD = '#F6D46A'
const NOSE = '#3A2626'
const EYE = '#3B2220'

export function buildDog(x: number, z: number): DogModel {
  const root = group(undefined, [x, FLOOR_Y, z])
  const bob = group(root, [0, 0, 0])

  // Four short stubby legs pivoting at the hip: white front legs, orange back legs, white paws.
  const legs: Entity[] = []
  for (const [lx, lz] of [
    [-0.058, 0.1],
    [0.058, 0.1],
    [-0.062, -0.1],
    [0.062, -0.1]
  ]) {
    const front = lz > 0
    const hip = group(bob, [lx, 0.07, lz])
    part(hip, 'cyl', [0, -0.03, 0], [0.058, 0.06, 0.058], front ? WHITE : FUR)
    part(hip, 'sphere', [0, -0.058, 0.01], [0.066, 0.042, 0.078], WHITE)
    legs.push(hip)
  }

  // Long loaf-shaped body: orange back, white tummy, fluffy white chest ruff.
  const torso = group(bob, [0, 0.125, 0])
  part(torso, 'sphere', [0, 0.005, -0.01], [0.2, 0.15, 0.34], FUR)
  part(torso, 'sphere', [0, -0.04, 0], [0.17, 0.1, 0.3], WHITE)
  part(torso, 'sphere', [0, -0.005, 0.12], [0.17, 0.16, 0.13], WHITE)
  part(torso, 'sphere', [-0.05, -0.03, 0.14], [0.08, 0.09, 0.07], WHITE, [0, 0, 20])
  part(torso, 'sphere', [0.05, -0.03, 0.14], [0.08, 0.09, 0.07], WHITE, [0, 0, -20])
  part(torso, 'sphere', [0, -0.055, 0.15], [0.07, 0.07, 0.06], WHITE)
  // Pink collar with a round gold tag hanging at the front.
  part(torso, 'cyl', [0, 0.065, 0.12], [0.155, 0.026, 0.13], COLLAR, [35, 0, 0])
  part(torso, 'box', [0, 0.028, 0.188], [0.01, 0.025, 0.008], GOLD, [0, 0, 0], 0.5)
  part(torso, 'cyl', [0, 0.005, 0.192], [0.042, 0.01, 0.042], GOLD, [90, 0, 0], 0.5)

  // Fluffy tail sticking up, orange with a white tip.
  const tail = group(torso, [0, 0.04, -0.165])
  part(tail, 'sphere', [0, 0.035, -0.01], [0.06, 0.085, 0.06], FUR, [-25, 0, 0])
  part(tail, 'sphere', [0, 0.08, -0.025], [0.052, 0.06, 0.052], WHITE, [-25, 0, 0])

  // Big round head: orange with a white stripe, puffy white cheeks, a big nose and an open smile.
  const head = group(torso, [0, 0.145, 0.15])
  part(head, 'sphere', [0, 0, 0], [0.25, 0.22, 0.21], FUR)
  part(head, 'sphere', [0, 0.035, 0.085], [0.05, 0.15, 0.05], WHITE)
  part(head, 'sphere', [0, -0.05, 0.055], [0.22, 0.13, 0.15], WHITE)
  part(head, 'sphere', [-0.085, -0.055, 0.03], [0.08, 0.08, 0.09], WHITE)
  part(head, 'sphere', [0.085, -0.055, 0.03], [0.08, 0.08, 0.09], WHITE)
  part(head, 'sphere', [0, -0.025, 0.1], [0.11, 0.08, 0.09], WHITE)
  part(head, 'sphere', [0, -0.005, 0.145], [0.052, 0.036, 0.036], NOSE)
  part(head, 'sphere', [0.01, 0.006, 0.16], [0.016, 0.009, 0.008], '#FFFFFF', [0, 0, 0], 1)
  part(head, 'sphere', [0, -0.058, 0.125], [0.062, 0.036, 0.03], '#B8475A')

  // Tall rounded ears with pink insides.
  const ears: Entity[] = []
  for (const s of [-1, 1]) {
    const ear = group(head, [s * 0.078, 0.075, -0.015], [0, 0, -s * 18])
    part(ear, 'sphere', [0, 0.075, 0], [0.095, 0.17, 0.045], FUR)
    part(ear, 'cone', [0, 0.14, 0], [0.06, 0.06, 0.035], FUR)
    part(ear, 'sphere', [0, 0.07, 0.016], [0.06, 0.125, 0.02], EAR_PINK)
    ears.push(ear)
  }

  // Big shiny brown eyes.
  const eyes: Entity[] = []
  for (const s of [-1, 1]) {
    const eye = part(head, 'sphere', [s * 0.06, 0.02, 0.088], [EYE_SCALE_DOG.x, EYE_SCALE_DOG.y, EYE_SCALE_DOG.z], EYE)
    part(eye, 'sphere', [0.22, 0.24, 0.4], [0.38, 0.32, 0.4], '#FFFFFF', [0, 0, 0], 1)
    eyes.push(eye)
  }
  // The tongue pokes out of the smile; its size is animated (bigger when happy).
  const tongue = part(head, 'sphere', [0, -0.07, 0.132], [0, 0, 0], '#F27C8E', [20, 0, 0])

  return { root, bob, torso, head, tail, legs, eyes, tongue, ears }
}
