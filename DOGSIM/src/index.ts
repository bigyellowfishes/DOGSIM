import { isServer, setupSaveClient, setupSaveServer } from './save'
import { setupParkFriends, setupParkServer } from './parkfriends'
import { setupCamera } from './camera'
import { setupEffects } from './effects'
import { setupGame } from './game'
import { buildPark } from './park'
import { setupRoom } from './room'
import { setupUi } from './ui'
import { startMusic } from './music'
import { setupPhoneLook } from './phone'

export function main() {
  // The scene's server (it runs this same code, headless) only keeps everyone's Doggidex.
  if (isServer()) {
    setupSaveServer()
    setupParkServer()
    return
  }
  setupSaveClient()
  setupRoom()
  buildPark()
  setupCamera()
  setupEffects()
  setupGame()
  setupParkFriends()
  startMusic()
  setupUi()
  setupPhoneLook()
}
