import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { addPiece } from './build'
import { getCameraYawDeg } from './camera'
import { BOSS_HEIGHT } from './config'

let boss: Entity | null = null
let time = 0
let casting = false
let swell = 1

/** Puts the boss in the sky above the middle of the level. Call after the level is built. */
export function spawnBoss(theme: string) {
  boss = addPiece(theme, 'boss', Vector3.create(8, BOSS_HEIGHT, 8))
}

/** The boss hovers, sways, and always turns its face towards the camera. */
function bossSystem(dt: number) {
  if (!boss) return
  const t = Transform.getMutableOrNull(boss)
  if (!t) return
  time += dt
  t.position = Vector3.create(8, BOSS_HEIGHT + Math.sin(time * 1.3) * 0.35, 8)
  // The face is on the model's +Z side, so turn +Z towards the camera.
  const facing = 90 - getCameraYawDeg()
  // Swell up while it is moving a piece of the level.
  swell += ((casting ? 1.25 : 1) - swell) * Math.min(1, dt * 8)
  t.scale = Vector3.create(swell, swell, swell)
  t.rotation = Quaternion.fromEulerDegrees(
    Math.sin(time * 0.9) * 4,
    facing + Math.sin(time * 0.6) * 8,
    Math.sin(time * 0.7) * 3
  )
}

/** Tells the boss whether it is in the middle of rearranging the level. */
export function setBossCasting(on: boolean) {
  casting = on
}

export function setupBoss() {
  engine.addSystem(bossSystem)
}
