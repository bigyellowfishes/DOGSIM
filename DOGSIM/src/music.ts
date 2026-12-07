import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { markDirty, onProfileLoaded, profile } from './save'

// A gentle background tune, looped quietly under everything. The player can switch it off (and on
// again) from the button under the counters, and the choice is saved with their profile.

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
  // switched off last time: stays off (unless you've already changed it this visit)
  onProfileLoaded(() => {
    if (profile.music === false && on && !changedHere) setMusic(false)
  })
}

let changedHere = false

export function isMusicOn() {
  return on
}

function setMusic(v: boolean) {
  if (!player) return
  on = v
  const a = AudioSource.getMutable(player)
  a.playing = on
  a.volume = on ? VOLUME : 0
}

export function toggleMusic() {
  if (!player) return
  changedHere = true
  setMusic(!on)
  profile.music = on
  markDirty()
}
