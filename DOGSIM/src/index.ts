import { setupCamera } from './camera'
import { setupEffects } from './effects'
import { setupGame } from './game'
import { buildPark } from './park'
import { setupRoom } from './room'
import { setupUi } from './ui'

export function main() {
  setupRoom()
  buildPark()
  setupCamera()
  setupEffects()
  setupGame()
  setupUi()
}
