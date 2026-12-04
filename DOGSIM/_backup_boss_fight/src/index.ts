import { setupStage } from './build'
import { setupCamera } from './camera'
import { setupGame } from './game'
import { setupUi } from './ui'

export function main() {
  setupStage()
  setupCamera()
  setupGame()
  setupUi()
}
