import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { worldToScreen } from './camera'
import { MAX_HAPPY } from './config'
import {
  DOG_ACTIONS,
  DogAction,
  devAdoptDog,
  devDespawnDog,
  devSpawnDog,
  doAction,
  hud,
  isDogFollowing,
  isDogShown,
  markUiPress,
  menuAnchor
} from './game'

/** Colour dot for each action in the pup's menu. */
const ACTION_COLORS: Record<DogAction, string> = {
  Pet: '#FF8FAB',
  Sit: '#B8A1FF',
  Follow: '#FF9EB5',
  Wash: '#7FC8F8',
  Eat: '#FFB37A',
  Drink: '#8BD3C7',
  Play: '#FFD166',
  Sleep: '#C9A8F0'
}
const MENU_W = 190
// Whole menu height including the little dots underneath, so its bottom sits on the pup's head.
const MENU_H = 422

const PINK = Color4.fromHexString('#FF5C8A')
const SOFT = Color4.fromHexString('#FFE3ECEE')
const INK = Color4.fromHexString('#6B4F6B')

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(uiMenu, { virtualWidth: 1920, virtualHeight: 1080 })
}

/** One heart in the happiness meter: two round lobes over a turned square. */
const Heart = (props: { full: boolean; key: string }) => {
  const c = props.full ? PINK : Color4.fromHexString('#FFFFFFAA')
  return (
    <UiEntity key={props.key} uiTransform={{ width: 40, height: 40, margin: { left: 4, right: 4 } }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { left: 2, top: 4 }, width: 20, height: 20, borderRadius: 10 }}
        uiBackground={{ color: c }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { left: 18, top: 4 }, width: 20, height: 20, borderRadius: 10 }}
        uiBackground={{ color: c }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { left: 10, top: 14 }, width: 20, height: 20, borderRadius: { bottomRight: 6 } }}
        uiBackground={{ color: c }}
      />
    </UiEntity>
  )
}

/** Small developer panel on the right-hand edge, halfway down, for testing pups. */
const DevButton = (props: { label: string; key: string; onPress: () => void }) => (
  <UiEntity
    key={props.key}
    uiTransform={{ width: 200, height: 44, margin: { top: 6 }, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }}
    uiBackground={{ color: Color4.fromHexString('#3E3A6DDD') }}
    onMouseDown={() => {
      markUiPress()
      props.onPress()
    }}
  >
    <Label value={props.label} fontSize={20} color={Color4.White()} />
  </UiEntity>
)

const DevMenu = () => (
  <UiEntity
    uiTransform={{
      positionType: 'absolute',
      // Right-hand edge, centred halfway down: pinned at 50% then nudged up by half its height.
      position: { right: 24, top: '50%' },
      margin: { top: -100 },
      flexDirection: 'column',
      alignItems: 'center',
      padding: 10,
      borderRadius: 16
    }}
    uiBackground={{ color: Color4.fromHexString('#00000055') }}
  >
    <Label value="DEV" fontSize={18} color={Color4.fromHexString('#FFD166')} />
    <DevButton key="spawn" label="Spawn dog" onPress={devSpawnDog} />
    <DevButton key="despawn" label="Despawn dog" onPress={devDespawnDog} />
    <DevButton key="adopt" label="Adopt now" onPress={devAdoptDog} />
  </UiEntity>
)

/** One counter row on the left-hand panel. */
const Counter = (props: { label: string; value: number; key: string }) => (
  <UiEntity key={props.key} uiTransform={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 220, height: 44 }}>
    <Label value={props.label} fontSize={24} color={INK} />
    <Label value={String(props.value)} fontSize={30} color={PINK} />
  </UiEntity>
)

/** One pill in the pup's menu. */
const ActionButton = (props: { action: DogAction; key: string }) => (
  <UiEntity
    key={props.key}
    uiTransform={{
      width: MENU_W - 24,
      height: 36,
      margin: { top: 6 },
      borderRadius: 18,
      flexDirection: 'row',
      alignItems: 'center',
      padding: { left: 14 }
    }}
    uiBackground={{ color: Color4.White() }}
    onMouseDown={() => {
      markUiPress()
      doAction(props.action)
    }}
  >
    <UiEntity
      uiTransform={{ width: 16, height: 16, borderRadius: 8, margin: { right: 12 } }}
      uiBackground={{ color: Color4.fromHexString(ACTION_COLORS[props.action]) }}
    />
    <Label
      value={props.action === 'Follow' && isDogFollowing() ? 'Unfollow' : props.action}
      fontSize={21}
      color={INK}
    />
  </UiEntity>
)

/** The pup's action menu, floating just above its head and following it around. */
const ActionMenu = () => {
  const a = menuAnchor()
  const p = worldToScreen(a.x, a.y, a.z)
  if (!p) return null
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: `${p.x * 100}%`, top: `${p.y * 100}%` },
        margin: { left: -MENU_W / 2, top: -MENU_H },
        width: MENU_W,
        flexDirection: 'column',
        alignItems: 'center'
      }}
    >
      <UiEntity
        uiTransform={{
          width: MENU_W,
          flexDirection: 'column',
          alignItems: 'center',
          padding: { top: 8, bottom: 12 },
          borderRadius: 26,
          borderWidth: 4,
          borderColor: Color4.fromHexString('#FFB3C6')
        }}
        uiBackground={{ color: Color4.fromHexString('#FFE3ECF2') }}
      >
        <Label value="What shall we do?" fontSize={17} color={PINK} uiTransform={{ height: 24 }} />
        {DOG_ACTIONS.map((action) => (
          <ActionButton key={'a' + action} action={action} />
        ))}
      </UiEntity>
      {/* Thought-bubble dots leading down to the pup. */}
      <UiEntity
        uiTransform={{ width: 18, height: 18, borderRadius: 9, margin: { top: 4 } }}
        uiBackground={{ color: Color4.fromHexString('#FFE3ECF2') }}
      />
      <UiEntity
        uiTransform={{ width: 10, height: 10, borderRadius: 5, margin: { top: 3 } }}
        uiBackground={{ color: Color4.fromHexString('#FFE3ECF2') }}
      />
    </UiEntity>
  )
}

/** Arrived / Adopted totals, on the left-hand edge halfway down. */
const Counters = () => (
  <UiEntity
    uiTransform={{
      positionType: 'absolute',
      position: { left: 24, top: '50%' },
      margin: { top: -75 },
      flexDirection: 'column',
      padding: { top: 10, bottom: 10, left: 22, right: 22 },
      borderRadius: 24,
      borderWidth: 4,
      borderColor: Color4.fromHexString('#FFB3C6')
    }}
    uiBackground={{ color: SOFT }}
  >
    <Label value={hud.room} fontSize={20} color={PINK} uiTransform={{ height: 30, alignSelf: 'center' }} />
    <Counter key="arrived" label="Arrived" value={hud.arrived} />
    <Counter key="adopted" label="Adopted" value={hud.adopted} />
  </UiEntity>
)

/** The selected pup's happiness, shown along the bottom once you click a pup. */
const Happiness = () => (
  <UiEntity
    uiTransform={{
      flexDirection: 'row',
      alignItems: 'center',
      padding: { top: 8, bottom: 8, left: 28, right: 28 },
      borderRadius: 30,
      borderWidth: 4,
      borderColor: Color4.fromHexString('#FFB3C6')
    }}
    uiBackground={{ color: SOFT }}
  >
    <Label value="Happiness" fontSize={24} color={INK} uiTransform={{ margin: { right: 10 } }} />
    {Array.from({ length: MAX_HAPPY }, (_, i) => (
      <Heart key={'h' + i} full={i < hud.happy} />
    ))}
  </UiEntity>
)

export const uiMenu = () => (
  <UiEntity
    uiTransform={{
      width: '100%',
      height: '100%',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      alignItems: 'center',
      padding: { bottom: 40 }
    }}
  >
    <Counters />
    {hud.selected ? <Happiness /> : null}
    {hud.menu && isDogShown() ? <ActionMenu /> : null}
    <DevMenu />
  </UiEntity>
)
