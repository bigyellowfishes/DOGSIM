import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { hud, newGame } from './game'

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(uiMenu, { virtualWidth: 1920, virtualHeight: 1080 })
}

export const uiMenu = () => (
  <UiEntity
    uiTransform={{
      width: '100%',
      height: '100%',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      alignItems: 'center',
      padding: { bottom: 48 }
    }}
  >
    <Label value={hud.message} fontSize={30} color={Color4.create(0.15, 0.15, 0.2, 1)} uiTransform={{ height: 48 }} />
    <UiEntity
      uiTransform={{ width: 760, height: 40, justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.45) }}
    >
      <Label
        value={'Drag to rotate  ·  Click a tile to travel  ·  Hearts ' + hud.hearts + '  ·  Boss health ' + hud.bossHealth}
        fontSize={20}
        color={Color4.White()}
      />
    </UiEntity>
    <Button
      value="New layout"
      variant="secondary"
      fontSize={20}
      uiTransform={{ width: 200, height: 48, margin: { top: 8 } }}
      onMouseDown={() => newGame()}
    />
  </UiEntity>
)
