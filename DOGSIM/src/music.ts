import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'

// A gentle background tune, looped quietly under everything. The player can switch it off (and on
// again) from the button under the counters.

const VOLUME = 0.22
let player: Entity | null = null
let on = true

export function startMusic() {
  player = engine.addEntity()
  Transform.create(player)
  AudioSource.create(player, {
    audioClipUrl: 'assets/sounds/music-cute.mp3',
    loop: true,
    playing: true,
    volume: VOLUME,
    global: true
  })
}

export function isMusicOn() {
  return on
}

export function toggleMusic() {
  if (!player) return
  on = !on
  const a = AudioSource.getMutable(player)
  a.playing = on
  a.volume = on ? VOLUME : 0
}
