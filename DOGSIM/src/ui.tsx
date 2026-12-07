import { getLang, setLang, t } from './lang'
import { answerPlaydate, parkHud } from './parkfriends'
import { book, coins, profile, stampedCount } from './save'
import { PUPS } from './pups'
import { isMusicOn, toggleMusic } from './music'
import { Color4 } from '@dcl/sdk/math'
import { engine, UiCanvasInformation } from '@dcl/sdk/ecs'
import { isMobile } from '@dcl/sdk/platform'
import { onPhone, platformName } from './phone'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { getZoom, isFirstPerson, setZoom, worldToScreen } from './camera'
import { MAX_HAPPY } from './config'
import {
  DOG_ACTIONS,
  DogAction,
  devAdoptDog,
  devDespawnDog,
  devSpawnDog,
  doAction,
  hud,
  actionLabel,
  miniButton,
  isDogShown,
  chooseOwner,
  keepPup,
  chooseLang,
  kennels,
  buyPlace,
  changeWantPups,
  maxPups,
  ownedPlaces,
  placePrice,
  starLimit,
  MAX_KENNELS,
  closeMatch,
  getMatch,
  markUiPress,
  menuAnchor,
  neededActions,
  FOOD_PT,
  toggleFirstPerson,
  grabZoomWheel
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
  Sleep: '#C9A8F0',
  Learn: '#FFC21A',
  Agility: '#8FD37E'
}
// ---------------------------------------------------------------- layout for every screen
// The UI is drawn on a virtual canvas: 1920x1080 on desktop, and 1600x720 on phones (the explorer
// swaps it in, as phones are wider than 16:9). The same sizes on the smaller phone canvas would be
// cramped and fiddly to tap, so on phones text and buttons go up by a third (k), the stats panel
// folds into a little pill, the pup's menu becomes a two-column grid, and the big panels fit
// themselves to what's left of the screen.

/** This frame's layout: phone or not, the size multiplier, and the screen and free area in virtual px. */
let L = { m: false, k: 1, w: 1920, h: 1080, aw: 1920, ah: 1080 }

function measure() {
  // phone sizes when it's a phone; the virtual canvas is whatever the renderer picked (it switches
  // to 1600x720 only when the explorer says exactly "mobile")
  const m = onPhone()
  const vw = isMobile() ? 1600 : 1920
  const vh = isMobile() ? 720 : 1080
  const c = UiCanvasInformation.getOrNull(engine.RootEntity)
  let w = vw
  let h = vh
  let aw = vw
  let ah = vh
  if (c && c.width > 0 && c.height > 0) {
    const s = Math.min(c.width / vw, c.height / vh)
    w = c.width / s
    h = c.height / s
    const ia = c.interactableArea
    aw = ia ? (c.width - ia.left - ia.right) / s : w
    ah = ia ? (c.height - ia.top - ia.bottom) / s : h
  }
  L = { m, k: m ? 1.35 : 1, w, h, aw, ah }
}

/** A size for text or something you tap: a third bigger on phones. */
const f = (n: number) => Math.round(n * L.k)

/** The pup's menu: one column on desktop, two on phones. */
function menuSize() {
  const cols = L.m ? 2 : 1
  const bw = L.m ? 210 : 166
  const bh = L.m ? 54 : 32
  const gap = L.m ? 8 : 4
  const rows = Math.ceil(DOG_ACTIONS.length / cols)
  const w = cols * bw + (cols + 1) * gap + 16
  // the body, plus the little thought-bubble dots underneath (its bottom sits on the pup's head)
  const body = rows * (bh + gap) + f(24) + 28
  return { cols, rows, bw, bh, gap, w, body, h: body + 40 }
}

const PINK = Color4.fromHexString('#FF5C8A')
const SOFT = Color4.fromHexString('#FFE3ECEE')
const INK = Color4.fromHexString('#6B4F6B')

export function setupUi() {
  // The HUD keeps to the part of the screen the explorer's own UI leaves free; things pinned to the
  // pup (its menu) use the whole screen, so they line up with it.
  ReactEcsRenderer.setUiRenderer(uiMenu, { virtualWidth: 1920, virtualHeight: 1080, screenInset: 'interactable' })
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), uiOverlay, { virtualWidth: 1920, virtualHeight: 1080, screenInset: 'none' })
}

/** One heart in the happiness meter: two round lobes over a turned square. */
const Heart = (props: { full: boolean; key: string }) => {
  const c = props.full ? PINK : Color4.fromHexString('#FFFFFFAA')
  return (
    <UiEntity key={props.key} uiTransform={{ width: f(40), height: f(40), margin: { left: f(4), right: f(4) } }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { left: f(2), top: f(4) }, width: f(20), height: f(20), borderRadius: f(10) }}
        uiBackground={{ color: c }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { left: f(18), top: f(4) }, width: f(20), height: f(20), borderRadius: f(10) }}
        uiBackground={{ color: c }}
      />
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { left: f(10), top: f(14) }, width: f(20), height: f(20), borderRadius: { bottomRight: f(6) } }}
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
    <Label textWrap="nowrap" value={props.label} fontSize={20} color={Color4.White()} />
  </UiEntity>
)

const DevMenu = () => (
  <UiEntity
    uiTransform={{
      positionType: 'absolute',
      // Bottom right (the zoom wheel has the middle of the right-hand edge).
      position: { right: 24, bottom: 24 },
      flexDirection: 'column',
      alignItems: 'center',
      padding: 10,
      borderRadius: 16
    }}
    uiBackground={{ color: Color4.fromHexString('#00000055') }}
  >
    <Label textWrap="nowrap" value="DEV" fontSize={18} color={Color4.fromHexString('#FFD166')} />
    <DevButton key="spawn" label="Spawn dog" onPress={devSpawnDog} />
    <DevButton key="despawn" label="Despawn dog" onPress={devDespawnDog} />
    <DevButton key="adopt" label="Adopt now" onPress={devAdoptDog} />
  </UiEntity>
)

/** One counter row on the left-hand panel. */
const Counter = (props: { label: string; value: number; key: string }) => (
  <UiEntity key={props.key} uiTransform={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: f(220), height: f(40) }}>
    <Label textWrap="nowrap" value={props.label} fontSize={f(22)} color={INK} />
    <Label textWrap="nowrap" value={String(props.value)} fontSize={f(28)} color={PINK} />
  </UiEntity>
)

/** One pill in the pup's menu. Actions the pup needs glow warm yellow with a little "!". */
const ActionButton = (props: { action: DogAction; key: string; needed: boolean }) => {
  const ms = menuSize()
  return (
  <UiEntity
    key={props.key}
    uiTransform={{
      width: ms.bw,
      height: ms.bh,
      margin: { top: ms.gap / 2, bottom: ms.gap / 2, left: ms.gap / 2, right: ms.gap / 2 },
      borderRadius: ms.bh / 2,
      flexDirection: 'row',
      alignItems: 'center',
      padding: { left: f(14) }
    }}
    uiBackground={{ color: props.needed ? Color4.fromHexString('#FFF1B8') : Color4.White() }}
    onMouseDown={() => {
      markUiPress()
      doAction(props.action)
    }}
  >
    <UiEntity
      uiTransform={{ width: f(16), height: f(16), borderRadius: f(8), margin: { right: f(12) } }}
      uiBackground={{ color: Color4.fromHexString(ACTION_COLORS[props.action]) }}
    />
    <Label
      value={actionLabel(props.action)}
      fontSize={f(19)}
      color={INK}
    />
    {props.needed ? (
      <Label
        value="!"
        fontSize={f(22)}
        color={Color4.White()}
        uiTransform={{ positionType: 'absolute', position: { right: f(10) }, width: f(24), height: f(24), borderRadius: f(12) }}
        uiBackground={{ color: Color4.fromHexString('#F2A900') }}
      />
    ) : null}
  </UiEntity>
  )
}

/** The pup's action menu, floating just above its head and following it around. */
const ActionMenu = () => {
  const needed = neededActions()
  const a = menuAnchor()
  const p = worldToScreen(a.x, a.y, a.z)
  if (!p) return null
  const ms = menuSize()
  // over the pup's head, but always wholly on screen (clear of the zoom wheel on the right)
  const edge = 10
  const left = Math.max(edge, Math.min(L.w - ms.w - edge - f(70), p.x * L.w - ms.w / 2))
  const top = Math.max(edge, Math.min(L.h - ms.h - edge, p.y * L.h - ms.h))
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left, top },
        width: ms.w,
        flexDirection: 'column',
        alignItems: 'center'
      }}
    >
      <UiEntity
        uiTransform={{
          width: ms.w,
          flexDirection: 'column',
          alignItems: 'center',
          padding: { top: 8, bottom: 12, left: 8, right: 8 },
          borderRadius: f(26),
          borderWidth: 4,
          borderColor: Color4.fromHexString('#FFB3C6')
        }}
        uiBackground={{ color: Color4.fromHexString('#FFE3ECF2') }}
      >
        <Label textWrap="nowrap" value={t('What shall we do?', 'O que vamos fazer?')} fontSize={f(17)} color={PINK} uiTransform={{ height: f(24) }} />
        {Array.from({ length: ms.rows }, (_, r) => (
          <UiEntity key={'r' + r} uiTransform={{ flexDirection: 'row', justifyContent: 'center' }}>
            {DOG_ACTIONS.slice(r * ms.cols, (r + 1) * ms.cols).map((action) => (
              <ActionButton key={'a' + action} action={action} needed={needed.includes(action)} />
            ))}
          </UiEntity>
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
/** Five stars for the centre's rating: full, half or empty (the rating moves in quarter steps). */
const Stars = (props: { rating: number; size: number }) => (
  <UiEntity uiTransform={{ flexDirection: 'row', alignSelf: 'center' }}>
    {[0, 1, 2, 3, 4].map((i) => {
      const r = props.rating - i
      const kind = r >= 0.75 ? 'full' : r >= 0.25 ? 'half' : 'empty'
      return (
        <UiEntity
          key={'s' + i}
          uiTransform={{ width: props.size, height: props.size, margin: { left: 1, right: 1 } }}
          uiBackground={{ textureMode: 'stretch', texture: { src: `assets/ui/star_${kind}.png` } }}
        />
      )
    })}
  </UiEntity>
)

/** The lesson buttons in Portuguese. */
const MINI_PT: Record<string, string> = { 'Sit!': 'Senta!', Treat: 'Petisco', 'Come!': 'Vem!', 'Stir!': 'Mexer!', ...FOOD_PT }

/** The language switch: Português | English. */
const LangToggle = () => (
  <UiEntity uiTransform={{ flexDirection: 'row', alignSelf: 'center', margin: { top: 8 } }}>
    {(['pt', 'en'] as const).map((l) => (
      <UiEntity
        key={'lang' + l}
        uiTransform={{ width: f(56), height: f(34), margin: { left: 3, right: 3 }, borderRadius: f(17), justifyContent: 'center', alignItems: 'center' }}
        uiBackground={{ color: Color4.fromHexString(getLang() === l ? '#FFB3C6' : '#FFFFFF') }}
        onMouseDown={() => {
          markUiPress()
          chooseLang(l)
        }}
      >
        <Label textWrap="nowrap" value={l === 'pt' ? 'PT' : 'EN'} fontSize={f(16)} color={INK} />
      </UiEntity>
    ))}
  </UiEntity>
)

/** The stats panel's contents: room, rating, kennels, totals, music, Doggidex, language. */
const PanelBody = () => (
  <UiEntity uiTransform={{ flexDirection: 'column' }}>
    <Label textWrap="nowrap" value={hud.room} fontSize={f(20)} color={PINK} uiTransform={{ height: f(30), alignSelf: 'center' }} />
    <Label textWrap="nowrap" value={t('Centre rating', 'Nota do centro')} fontSize={f(14)} color={INK} uiTransform={{ height: f(18), alignSelf: 'center' }} />
    <Stars rating={profile.rating} size={f(26)} />
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'center', margin: { top: 6 } }}>
      <PupsControl b={f} />
      <CoinsBadge b={f} />
    </UiEntity>
    <Counter key="arrived" label={t('Arrived', 'Chegaram')} value={hud.arrived} />
    <Counter key="adopted" label={t('Adopted', 'Adotados')} value={hud.adopted} />
    <Counter key="returned" label={t('Came back', 'Voltaram')} value={hud.returned} />
    <UiEntity
      uiTransform={{ height: f(34), margin: { top: f(8) }, padding: { left: f(14), right: f(14) }, borderRadius: f(17), alignSelf: 'center', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.fromHexString(isMusicOn() ? '#FFB3C6' : '#FFFFFF') }}
      onMouseDown={() => {
        markUiPress()
        toggleMusic()
      }}
    >
      <Label textWrap="nowrap" value={isMusicOn() ? t('Music: on', 'Música: ligada') : t('Music: off', 'Música: desligada')} fontSize={f(16)} color={INK} />
    </UiEntity>
    <UiEntity
      uiTransform={{ height: f(38), margin: { top: f(8) }, padding: { left: f(14), right: f(14) }, borderRadius: f(19), alignSelf: 'center', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.fromHexString('#FF8FAB') }}
      onMouseDown={() => {
        markUiPress()
        hud.dex = !hud.dex
        panelOpen = false
      }}
    >
      <Label textWrap="nowrap" value={`Doggidex ${stampedCount()}/${PUPS.length}`} fontSize={f(17)} color={Color4.White()} />
    </UiEntity>
    <LangToggle />
    <Label textWrap="nowrap" value={platformName() || '...'} fontSize={f(11)} color={Color4.fromHexString('#C9B8C9')} uiTransform={{ height: f(16), alignSelf: 'center', margin: { top: 4 } }} />
  </UiEntity>
)

/**
 * Little icons drawn from bars, so they don't depend on the font having the symbol: plus, minus,
 * a three-bar menu, and its open state (one bar, fold away).
 */
const Bars = (props: { kind: 'plus' | 'minus' | 'menu' | 'fold'; size: number; color: Color4 }) => {
  const z = props.size
  const t = Math.max(3, Math.round(z * 0.16))
  const bar = (w: number, h: number, key: string, top?: number) => (
    <UiEntity
      key={key}
      uiTransform={{ positionType: 'absolute', position: { left: (z - w) / 2, top: top ?? (z - h) / 2 }, width: w, height: h, borderRadius: t / 2 }}
      uiBackground={{ color: props.color }}
    />
  )
  return (
    <UiEntity uiTransform={{ width: z, height: z }}>
      {props.kind === 'plus' ? [bar(z, t, 'h'), bar(t, z, 'v')] : null}
      {props.kind === 'minus' || props.kind === 'fold' ? bar(z, t, 'h') : null}
      {props.kind === 'menu' ? [bar(z, t, 'a', z * 0.15), bar(z, t, 'b', (z - t) / 2), bar(z, t, 'c', z * 0.85 - t)] : null}
    </UiEntity>
  )
}

/** On phones the stats panel folds away: this opens it. */
let panelOpen = false
/** Dev/tests (the UI previewer): open the folded stats panel. */
export function devOpenPanel() {
  panelOpen = true
}

const panelLook = {
  borderRadius: 24,
  borderWidth: 4,
  borderColor: Color4.fromHexString('#FFB3C6')
}

/** Your coins, with a "+n" for a moment after you earn some. */
const CoinsBadge = (props: { b: (n: number) => number }) => {
  const b = props.b
  const gain = hud.coinGain
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', margin: { left: b(6), right: b(6) } }}>
      <UiEntity uiTransform={{ width: b(26), height: b(26), margin: { right: b(5) } }} uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/ui/coin.png' } }} />
      <Label textWrap="nowrap" value={String(coins())} fontSize={b(22)} color={Color4.fromHexString('#C98A12')} uiTransform={{ width: b(54), height: b(30) }} textAlign="middle-left" />
      <Label textWrap="nowrap" value={gain ? `+${gain.n}` : ''} fontSize={b(16)} color={GREEN} uiTransform={{ width: b(40), height: b(30) }} textAlign="middle-left" />
    </UiEntity>
  )
}

/**
 * How many pups at once: − n +. Under it, why you can't have more yet: buy the next bed and bowls
 * (a button, greyed out until you can afford it), or how many stars the next pup needs.
 */
const PupsControl = (props: { b: (n: number) => number }) => {
  const b = props.b
  const n = kennels()
  const canLess = n > 1
  const canMore = n < maxPups()
  const price = placePrice()
  const needBed = n >= ownedPlaces() && ownedPlaces() < MAX_KENNELS
  const needStars = !needBed && n >= starLimit() && starLimit() < MAX_KENNELS
  const round = (kind: 'plus' | 'minus', on: boolean, key: string, go: () => void) => (
    <UiEntity
      key={key}
      uiTransform={{ width: b(30), height: b(30), borderRadius: b(15), justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.fromHexString(on ? '#FF8FAB' : '#F1E3EA') }}
      onMouseDown={() => {
        markUiPress()
        if (on) go()
      }}
    >
      <Bars kind={kind} size={b(14)} color={on ? Color4.White() : Color4.fromHexString('#D2C0CE')} />
    </UiEntity>
  )
  const afford = coins() >= price
  return (
    <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', margin: { left: b(4), right: b(4) } }}>
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center' }}>
        <Label textWrap="nowrap" value={t('Pups at once', 'Filhotes')} fontSize={b(14)} color={INK} uiTransform={{ width: b(96), height: b(30) }} />
        {round('minus', canLess, 'less', () => changeWantPups(-1))}
        <Label textWrap="nowrap" value={String(n)} fontSize={b(24)} color={PINK} uiTransform={{ width: b(34), height: b(30) }} />
        {round('plus', canMore, 'more', () => changeWantPups(1))}
      </UiEntity>
      {needBed ? (
        <UiEntity
          uiTransform={{ height: b(24), margin: { top: b(3) }, padding: { left: b(10), right: b(10) }, borderRadius: b(12), flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
          uiBackground={{ color: Color4.fromHexString(afford ? '#FFD166' : '#F4ECF0') }}
          onMouseDown={() => {
            markUiPress()
            if (afford) buyPlace()
          }}
        >
          <Label textWrap="nowrap" value={t(`Buy bed + bowls`, `Comprar caminha + tigelas`)} fontSize={b(13)} color={afford ? INK : Color4.fromHexString('#B9A8B9')} uiTransform={{ height: b(22) }} />
          <UiEntity uiTransform={{ width: b(16), height: b(16), margin: { left: b(6), right: b(3) } }} uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/ui/coin.png' } }} />
          <Label textWrap="nowrap" value={String(price)} fontSize={b(13)} color={afford ? INK : Color4.fromHexString('#B9A8B9')} uiTransform={{ height: b(22) }} />
        </UiEntity>
      ) : needStars ? (
        <Label textWrap="nowrap" value={t(`More pups at ${starLimit() + 1} stars`, `Mais filhotes com ${starLimit() + 1} estrelas`)} fontSize={b(12)} color={PINK} uiTransform={{ height: b(24), margin: { top: b(3) } }} />
      ) : !canMore && n >= MAX_KENNELS ? (
        <Label textWrap="nowrap" value={t('A full house!', 'Casa cheia!')} fontSize={b(12)} color={PINK} uiTransform={{ height: b(24), margin: { top: b(3) } }} />
      ) : (
        <UiEntity uiTransform={{ height: b(24), margin: { top: b(3) } }} />
      )}
    </UiEntity>
  )
}

/** How wide the desktop top bar is at full size (it shrinks to fit a narrow window). */
const TOPBAR_W = 1390

/**
 * Desktop: the centre's stats as one bar across the top. Where you are and the star rating, the
 * three totals, then music, the Doggidex and the language.
 */
const TopBar = () => {
  const k = Math.min(1, (L.aw - 40) / TOPBAR_W)
  const b = (n: number) => Math.round(n * k)
  const divider = (key: string) => <UiEntity key={key} uiTransform={{ width: 2, height: b(44), margin: { left: b(14), right: b(14) } }} uiBackground={{ color: Color4.fromHexString('#FFB3C6') }} />
  const stat = (key: string, label: string, value: number) => (
    <UiEntity key={key} uiTransform={{ width: b(96), flexDirection: 'column', alignItems: 'center' }}>
      <Label textWrap="nowrap" value={String(value)} fontSize={b(26)} color={PINK} uiTransform={{ height: b(30) }} />
      <Label textWrap="nowrap" value={label} fontSize={b(14)} color={INK} uiTransform={{ height: b(18) }} />
    </UiEntity>
  )
  const pill = (key: string, label: string, w: number, bg: string, ink: Color4, go: () => void) => (
    <UiEntity
      key={key}
      uiTransform={{ width: b(w), height: b(38), borderRadius: b(19), margin: { left: b(4), right: b(4) }, justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.fromHexString(bg) }}
      onMouseDown={() => {
        markUiPress()
        go()
      }}
    >
      <Label textWrap="nowrap" value={label} fontSize={b(16)} color={ink} />
    </UiEntity>
  )
  const kennelLine = t('Centre rating', 'Nota do centro')
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 14, left: 0 }, width: '100%', flexDirection: 'row', justifyContent: 'center' }}>
      <UiEntity
        uiTransform={{ height: b(76), flexDirection: 'row', alignItems: 'center', padding: { left: b(22), right: b(18) }, ...panelLook, borderRadius: b(38) }}
        uiBackground={{ color: SOFT }}
        onMouseDown={() => markUiPress()}
      >
        {/* where you are, and how the centre is doing */}
        <UiEntity uiTransform={{ width: b(250), flexDirection: 'column', alignItems: 'center' }}>
          <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center' }}>
            <Label textWrap="nowrap" value={hud.room} fontSize={b(20)} color={PINK} uiTransform={{ height: b(28), margin: { right: b(8) } }} />
            <Stars rating={profile.rating} size={b(22)} />
          </UiEntity>
          <Label textWrap="nowrap" value={kennelLine} fontSize={b(13)} color={INK} uiTransform={{ height: b(18) }} />
        </UiEntity>
        {divider('d1')}
        {stat('arrived', t('Arrived', 'Chegaram'), hud.arrived)}
        {stat('adopted', t('Adopted', 'Adotados'), hud.adopted)}
        {stat('returned', t('Came back', 'Voltaram'), hud.returned)}
        {divider('d2')}
        <PupsControl b={b} />
        <CoinsBadge b={b} />
        {divider('d4')}
        {pill('music', isMusicOn() ? t('Music: on', 'Música: ligada') : t('Music: off', 'Música: desligada'), 150, isMusicOn() ? '#FFB3C6' : '#FFFFFF', INK, toggleMusic)}
        {pill('dex', `Doggidex ${stampedCount()}/${PUPS.length}`, 156, '#FF8FAB', Color4.White(), () => (hud.dex = !hud.dex))}
        {divider('d3')}
        {(['pt', 'en'] as const).map((l) => pill('lang' + l, l.toUpperCase(), 50, getLang() === l ? '#FFB3C6' : '#FFFFFF', INK, () => chooseLang(l)))}
      </UiEntity>
    </UiEntity>
  )
}

const Counters = () => {
  if (hud.dex || hud.match) return null
  if (!L.m) return <TopBar />
  // phones: a little pill in the top corner (room and stars); tap it for the full panel. It steps
  // aside while a mini game, the Doggidex or the home cards have the screen.
  if (hud.mini || hud.dex || hud.match) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 12, top: 10 }, flexDirection: 'column', alignItems: 'flex-start' }}>
      <UiEntity
        uiTransform={{ flexDirection: 'row', alignItems: 'center', height: f(48), padding: { left: f(16), right: f(10) }, ...panelLook, borderRadius: f(24) }}
        uiBackground={{ color: SOFT }}
        onMouseDown={() => {
          markUiPress()
          panelOpen = !panelOpen
        }}
      >
        <Label textWrap="nowrap" value={hud.room} fontSize={f(18)} color={PINK} uiTransform={{ margin: { right: f(8) } }} />
        <Stars rating={profile.rating} size={f(20)} />
        <UiEntity
          uiTransform={{ width: f(36), height: f(36), borderRadius: f(18), margin: { left: f(10) }, justifyContent: 'center', alignItems: 'center' }}
          uiBackground={{ color: Color4.fromHexString(panelOpen ? '#FF8FAB' : '#FFFFFF') }}
        >
          <Bars kind={panelOpen ? 'fold' : 'menu'} size={f(18)} color={panelOpen ? Color4.White() : INK} />
        </UiEntity>
      </UiEntity>
      {panelOpen ? (
        <UiEntity
          uiTransform={{ flexDirection: 'column', margin: { top: 8 }, padding: { top: 8, bottom: 12, left: 18, right: 18 }, ...panelLook }}
          uiBackground={{ color: SOFT }}
          onMouseDown={() => markUiPress()}
        >
          <PanelBody />
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

/** The zoom wheel on the right-hand edge: tap a notch to jump there, tap + or −, or press and slide. */
const ZoomWheel = () => {
  const z = getZoom()
  if (z.locked || hud.match || hud.dex) return null
  const notchH = f(L.m ? 30 : 22)
  const btn = (kind: 'plus' | 'minus', to: number, key: string) => (
    <UiEntity
      key={key}
      uiTransform={{ width: f(44), height: f(44), borderRadius: f(22), justifyContent: 'center', alignItems: 'center', margin: { top: 4, bottom: 4 } }}
      uiBackground={{ color: Color4.fromHexString('#FFB3C6') }}
      onMouseDown={() => {
        grabZoomWheel()
        setZoom(to)
      }}
    >
      <Bars kind={kind} size={f(18)} color={INK} />
    </UiEntity>
  )
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { right: 14, top: '50%' },
        margin: { top: -(z.levels * notchH + f(44) * 2 + 40) / 2 },
        width: f(56),
        flexDirection: 'column',
        alignItems: 'center',
        padding: { top: 6, bottom: 6 },
        borderRadius: f(28),
        borderWidth: 3,
        borderColor: Color4.fromHexString('#FFB3C6')
      }}
      uiBackground={{ color: Color4.fromHexString('#FFF3F7DD') }}
    >
      {btn('plus', z.level - 1, 'zin')}
      {/* the track: a notch per zoom step (closest at the top), and a pink thumb that glides along it */}
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center' }}>
        {Array.from({ length: z.levels }, (_, i) => (
          <UiEntity
            key={'zn' + i}
            uiTransform={{ width: f(44), height: notchH, justifyContent: 'center', alignItems: 'center' }}
            uiBackground={{ color: Color4.create(1, 1, 1, 0.01) }}
            onMouseDown={() => {
              grabZoomWheel()
              setZoom(i)
            }}
          >
            <UiEntity uiTransform={{ width: f(10), height: f(10), borderRadius: f(5) }} uiBackground={{ color: Color4.fromHexString('#E6C9D5') }} />
          </UiEntity>
        ))}
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { top: z.value * notchH + (notchH - f(22)) / 2, left: (f(44) - f(22)) / 2 }, width: f(22), height: f(22), borderRadius: f(11) }}
          uiBackground={{ color: Color4.fromHexString('#FF5C8A') }}
        />
      </UiEntity>
      {btn('minus', z.level + 1, 'zout')}
    </UiEntity>
  )
}

/** Wide enough for the row of buttons (the kitchen has five). */
function panelW(m: { buttons?: string[] }) {
  const n = m.buttons?.length ?? 0
  return Math.min(L.aw - 24, Math.max(f(460), n > 3 ? n * f(112) + 40 : 0))
}

const GREEN = Color4.fromHexString('#2FA84F')

/** "Favourite: Kibble, Rice and Chicken", each food turning green (with a tick) once it's in the pot. */
const RecipeLine = (props: { items: { name: string; done: boolean }[] }) => {
  const n = props.items.length
  const size = f(18)
  // a width for each word, from its length (labels without one get squeezed and wrap mid-word)
  const wide = (text: string) => Math.ceil(text.length * size * 0.56) + 6
  const parts: { text: string; color: Color4; key: string; tick?: boolean }[] = [{ text: t('Favourite:', 'Favorito:'), color: INK, key: 'fav' }]
  props.items.forEach((it, i) => {
    const comma = i < n - 2 ? ',' : ''
    parts.push({ text: it.name + comma, color: it.done ? GREEN : PINK, key: 'f' + i, tick: it.done })
    if (i === n - 2) parts.push({ text: t('and', 'e'), color: PINK, key: 'a' + i })
  })
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', margin: { top: 2 } }}>
      {parts.map((p) => (
        <UiEntity key={p.key} uiTransform={{ flexDirection: 'row', alignItems: 'center', margin: { left: 2, right: 2 } }}>
          {p.tick ? <UiEntity uiTransform={{ width: f(16), height: f(16), margin: { right: 3 } }} uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/ui/tick.png' } }} /> : null}
          <Label textWrap="nowrap" value={p.text} fontSize={size} color={p.color} uiTransform={{ width: wide(p.text), height: f(26) }} />
        </UiEntity>
      ))}
    </UiEntity>
  )
}

/** The mini games (bath, lessons, cooking): what step you're on, what to tap, and progress bubbles. */
const MiniPanel = () => {
  const m = hud.mini
  if (!m || hud.dex) return null
  const many = (m.buttons?.length ?? 0) > 3
  const dots = Array.from({ length: m.total }, (_, i) => i < m.done)
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: '50%', top: 24 },
        margin: { left: -panelW(m) / 2 },
        width: panelW(m),
        flexDirection: 'column',
        alignItems: 'center',
        padding: { top: 10, bottom: 12, left: 16, right: 16 },
        borderRadius: f(26),
        borderWidth: 4,
        borderColor: Color4.fromHexString('#9EDCF0')
      }}
      uiBackground={{ color: Color4.fromHexString('#EAF8FFEE') }}
    >
      <Label textWrap="nowrap" value={m.title} fontSize={f(28)} color={INK} uiTransform={{ height: f(36) }} />
      {hud.fp ? (
        // step back to the room view (or back into first person)
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { right: 12, top: 10 }, width: f(118), height: f(34), borderRadius: f(17), justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: Color4.fromHexString('#9EDCF0') }}
          uiBackground={{ color: Color4.White() }}
          onMouseDown={() => {
            markUiPress()
            toggleFirstPerson()
          }}
        >
          <Label textWrap="nowrap" value={hud.fp === 'on' ? t('Room view', 'Vista da sala') : t('Close up', 'De perto')} fontSize={f(14)} color={INK} />
        </UiEntity>
      ) : null}
      {m.hint ? <Label value={m.hint} fontSize={f(18)} color={PINK} textWrap="wrap" uiTransform={{ width: panelW(m) - 40, minHeight: f(26) }} /> : null}
      {m.recipe ? <RecipeLine items={m.recipe} /> : null}
      {m.total ? (
        <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 6 } }}>
          {dots.map((on, i) => (
            <UiEntity
              key={'d' + i}
              uiTransform={{ width: f(26), height: f(26), borderRadius: f(13), margin: { left: 4, right: 4 }, borderWidth: 3, borderColor: Color4.fromHexString('#9EDCF0') }}
              uiBackground={{ color: on ? Color4.fromHexString('#7FC8F8') : Color4.White() }}
            />
          ))}
        </UiEntity>
      ) : null}
      {m.buttons ? (
        <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 8 } }}>
          {m.buttons.map((b) => (
            <UiEntity
              key={'b' + b}
              uiTransform={{ width: many ? f(104) : f(130), height: f(L.m ? 52 : 44), borderRadius: f(L.m ? 26 : 22), margin: { left: many ? 4 : 8, right: many ? 4 : 8 }, justifyContent: 'center', alignItems: 'center' }}
              uiBackground={{ color: Color4.fromHexString(b === 'Treat' ? '#FFE29A' : '#FFB3C6') }}
              onMouseDown={() => {
                markUiPress()
                miniButton(b)
              }}
            >
              <Label
                textWrap="nowrap"
                value={MINI_PT[b] ? t(b, MINI_PT[b]) : b}
                fontSize={(MINI_PT[b] ? t(b, MINI_PT[b]) : b).length > 8 ? f(many ? 16 : 19) : f(many ? 19 : 22)}
                color={INK}
                uiTransform={{ width: many ? f(104) : f(130), height: f(L.m ? 52 : 44) }}
              />
            </UiEntity>
          ))}
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

/** The Doggidex: a two-page book of every breed. Stamped breeds show in colour with a count. */
/** The book's layout: cards per row and per page, and how big they are (c). */
function dexLayout() {
  // six across on a wide screen, five or four on a squarer one; as big as fits, up to 1.15x on phones
  const rows = L.m ? 2 : 3
  const wantC = L.m ? 1.15 : 1
  const fitH = (L.ah - f(56) - f(44) - 150) / (rows * 196)
  let cols = 6
  while (cols > 4 && (L.aw - 120) / (cols * 166) < Math.min(wantC, fitH) * 0.92) cols--
  const fitW = (L.aw - 120) / (cols * 166)
  const c = Math.max(0.55, Math.min(wantC, fitW, fitH))
  return { cols, rows, per: cols * rows, c }
}
const DexCard = (props: { key: string; n: number; id: string; name: string; c: number }) => {
  const count = book[props.id] ?? 0
  const got = count > 0
  const c = props.c
  const r = (n: number) => Math.round(n * c)
  return (
    <UiEntity
      key={props.key}
      uiTransform={{ width: r(154), height: r(184), margin: 5, flexDirection: 'column', alignItems: 'center', borderRadius: r(18), borderWidth: 3, borderColor: Color4.fromHexString(got ? '#FFB3C6' : '#EFE2E8') }}
      uiBackground={{ color: Color4.fromHexString(got ? '#FFFFFF' : '#FBF6F8') }}
    >
      <Label textWrap="nowrap" value={`No. ${String(props.n).padStart(2, '0')}`} fontSize={r(L.m ? 14 : 12)} color={Color4.fromHexString('#B39CB0')} uiTransform={{ height: r(18), alignSelf: 'flex-start', margin: { left: r(10), top: 4 } }} />
      <UiEntity
        uiTransform={{ width: r(116), height: r(116) }}
        uiBackground={{ textureMode: 'stretch', texture: { src: `assets/dex/${props.id}${got ? '' : '_shadow'}.png` } }}
      />
      <Label value={got ? props.name : '???'} fontSize={r(L.m ? 15 : 13)} color={got ? INK : Color4.fromHexString('#B39CB0')} textWrap="wrap" uiTransform={{ width: r(140), height: r(36) }} />
      {got ? (
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { right: r(6), top: r(6) }, width: r(40), height: r(40), borderRadius: r(20), justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: Color4.White() }}
          uiBackground={{ color: Color4.fromHexString('#FF8FAB') }}
        >
          <Label textWrap="nowrap" value={`x${count}`} fontSize={r(L.m ? 17 : 15)} color={Color4.White()} />
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

const DexBook = () => {
  const dl = dexLayout()
  const pages = Math.ceil(PUPS.length / dl.per)
  const page = Math.min(hud.dexPage, pages - 1)
  const items = PUPS.slice(page * dl.per, (page + 1) * dl.per)
  // card sizes plus margins, with a little slack all round so rounding never pushes a card over
  const gridW = dl.cols * (Math.round(154 * dl.c) + 10) + 8
  const bookW = gridW + 64
  const headH = f(56)
  const navH = f(44)
  const bookH = headH + dl.rows * (Math.round(184 * dl.c) + 10) + navH + 80
  const navBtn = (label: string, key: string, on: boolean, go: () => void) => (
    <UiEntity
      key={key}
      uiTransform={{ width: f(130), height: navH, borderRadius: navH / 2, margin: { left: 10, right: 10 }, justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.fromHexString(on ? '#FFB3C6' : '#F4ECF0') }}
      onMouseDown={() => {
        markUiPress()
        if (on) go()
      }}
    >
      <Label textWrap="nowrap" value={label} fontSize={f(18)} color={on ? INK : Color4.fromHexString('#C9B8C9')} />
    </UiEntity>
  )
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: '50%', top: '50%' },
        margin: { left: -bookW / 2, top: -bookH / 2 },
        width: bookW,
        height: bookH,
        flexDirection: 'column',
        alignItems: 'center',
        padding: 16,
        borderRadius: f(34),
        borderWidth: 6,
        borderColor: Color4.fromHexString('#FFB3C6')
      }}
      uiBackground={{ color: Color4.fromHexString('#FFF8ECF5') }}
      onMouseDown={() => markUiPress()}
    >
      <UiEntity uiTransform={{ width: '100%', height: headH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: { left: 16, right: 6 } }}>
        <UiEntity uiTransform={{ flexDirection: 'column' }}>
          <Label textWrap="nowrap" value="Doggidex" fontSize={f(34)} color={INK} textAlign="middle-left" uiTransform={{ height: f(38) }} />
          <Label textWrap="nowrap" value={t(`${stampedCount()} of ${PUPS.length} breeds stamped`, `${stampedCount()} de ${PUPS.length} raças carimbadas`)} fontSize={f(16)} color={PINK} textAlign="middle-left" uiTransform={{ height: f(20) }} />
        </UiEntity>
        <UiEntity
          uiTransform={{ width: f(110), height: f(44), borderRadius: f(22), justifyContent: 'center', alignItems: 'center' }}
          uiBackground={{ color: Color4.fromHexString('#FFB3C6') }}
          onMouseDown={() => {
            markUiPress()
            hud.dex = false
          }}
        >
          <Label textWrap="nowrap" value={t('Close', 'Fechar')} fontSize={f(18)} color={INK} />
        </UiEntity>
      </UiEntity>
      <UiEntity uiTransform={{ width: gridW, flexDirection: 'column', alignItems: 'flex-start', margin: { top: 8 } }}>
        {Array.from({ length: dl.rows }, (_, r) => (
          <UiEntity key={'r' + r} uiTransform={{ flexDirection: 'row' }}>
            {items.slice(r * dl.cols, (r + 1) * dl.cols).map((p, k) => (
              <DexCard key={'c' + p.id} n={page * dl.per + r * dl.cols + k + 1} id={p.id} name={p.name} c={dl.c} />
            ))}
          </UiEntity>
        ))}
      </UiEntity>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 14 }, flexDirection: 'row', alignItems: 'center' }}>
        {navBtn(t('Previous', 'Anterior'), 'prev', page > 0, () => (hud.dexPage = page - 1))}
        <Label textWrap="nowrap" value={t(`Page ${page + 1} of ${pages}`, `Página ${page + 1} de ${pages}`)} fontSize={f(16)} color={INK} uiTransform={{ width: f(130), height: navH }} />
        {navBtn(t('Next', 'Próxima'), 'next', page < pages - 1, () => (hud.dexPage = page + 1))}
      </UiEntity>
    </UiEntity>
  )
}

/** A fresh stamp: pops up for a few seconds after a match sticks. */
const StampToast = () => {
  const st = hud.stamp
  if (!st) return null
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: '50%', top: f(150) },
        margin: { left: -f(460) / 2 },
        width: f(460),
        height: f(136),
        flexDirection: 'row',
        alignItems: 'center',
        padding: 10,
        borderRadius: f(26),
        borderWidth: 4,
        borderColor: Color4.fromHexString('#FF8FAB')
      }}
      uiBackground={{ color: Color4.fromHexString('#FFF8ECF5') }}
    >
      <UiEntity uiTransform={{ width: f(100), height: f(100) }} uiBackground={{ textureMode: 'stretch', texture: { src: `assets/dex/${st.id}.png` } }} />
      <UiEntity uiTransform={{ flexDirection: 'column', margin: { left: 12 }, width: f(320) }}>
        <Label textWrap="nowrap" value={st.isNew ? t('New Doggidex stamp!', 'Carimbo novo no Doggidex!') : t('Doggidex stamp', 'Carimbo no Doggidex')} fontSize={f(24)} color={PINK} textAlign="middle-left" uiTransform={{ height: f(32) }} />
        <Label textWrap="nowrap" value={st.breed} fontSize={f(20)} color={INK} textAlign="middle-left" uiTransform={{ height: f(28) }} />
        <Label textWrap="nowrap" value={st.isNew ? t(`${stampedCount()} of ${PUPS.length} breeds`, `${stampedCount()} de ${PUPS.length} raças`) : t(`${st.count} homed so far`, `${st.count} com lar até agora`)} fontSize={f(16)} color={INK} textAlign="middle-left" uiTransform={{ height: f(22) }} />
        {st.rating > 0 ? (
          <Label textWrap="nowrap" value={st.rating >= 0.5 ? t('Centre rating +half a star', 'Nota do centro +meia estrela') : t('Centre rating +a quarter star', 'Nota do centro +um quarto de estrela')} fontSize={f(15)} color={Color4.fromHexString('#E0962A')} textAlign="middle-left" uiTransform={{ height: f(20) }} />
        ) : null}
      </UiEntity>
    </UiEntity>
  )
}

/** Another player's pup would like a play-date with yours. */
const PlayAsk = () => {
  const a = parkHud.ask
  if (!a) return null
  const btn = (label: string, yes: boolean, col: string) => (
    <UiEntity
      key={label}
      uiTransform={{ width: f(150), height: f(L.m ? 50 : 42), borderRadius: f(L.m ? 25 : 21), margin: { left: 8, right: 8 }, justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.fromHexString(col) }}
      onMouseDown={() => {
        markUiPress()
        answerPlaydate(yes)
      }}
    >
      <Label textWrap="nowrap" value={label} fontSize={f(20)} color={INK} />
    </UiEntity>
  )
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: '50%', top: f(150) },
        margin: { left: -f(480) / 2 },
        width: f(480),
        flexDirection: 'column',
        alignItems: 'center',
        padding: 14,
        borderRadius: 26,
        borderWidth: 4,
        borderColor: Color4.fromHexString('#A8E6CF')
      }}
      uiBackground={{ color: Color4.fromHexString('#F4FFF8F5') }}
      onMouseDown={() => markUiPress()}
    >
      <Label textWrap="nowrap" value={t('Play-date?', 'Encontro no parque?')} fontSize={f(26)} color={INK} uiTransform={{ height: f(34) }} />
      <Label value={t(`${a.fromName}'s pup ${a.pup} wants to play with ${a.theirPup}!`, `${a.pup}, de ${a.fromName}, quer brincar com ${a.theirPup}!`)} fontSize={f(17)} color={PINK} textWrap="wrap" uiTransform={{ width: f(440), height: f(48) }} />
      <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 6 } }}>
        {btn(t('Yes!', 'Sim!'), true, '#A8E6CF')}
        {btn(t('Not now', 'Agora não'), false, '#FFFFFF')}
      </UiEntity>
    </UiEntity>
  )
}

/** The selected pup's happiness, shown along the bottom once you click a pup. */
const Happiness = () => (
  <UiEntity
    uiTransform={{
      // along the bottom on desktop; at the top on phones, where the pups by the front would be hidden
      ...(L.m ? { positionType: 'absolute' as const, position: { top: 10, right: f(80) } } : {}),
      flexDirection: 'row',
      alignItems: 'center',
      padding: { top: 8, bottom: 8, left: f(28), right: f(28) },
      borderRadius: f(30),
      borderWidth: 4,
      borderColor: Color4.fromHexString('#FFB3C6')
    }}
    uiBackground={{ color: SOFT }}
  >
    <UiEntity uiTransform={{ flexDirection: 'column', margin: { right: 14 } }}>
      <Label
        value={hud.name ? t(`${hud.name} the ${hud.breed}`, `${hud.name}, ${hud.breed}`) : hud.breed || t('Happiness', 'Felicidade')}
        fontSize={f(24)}
        color={INK}
        uiTransform={{ height: f(30) }}
      />
      {hud.traits ? <Label textWrap="nowrap" value={hud.traits} fontSize={f(17)} color={PINK} uiTransform={{ height: f(22) }} /> : null}
    </UiEntity>
    {Array.from({ length: MAX_HAPPY }, (_, i) => (
      <Heart key={'h' + i} full={i < hud.happy} />
    ))}
  </UiEntity>
)

/** The Match panel's scale this frame (its cards shrink together to fit a small screen). */
let mq = 1
const q = (n: number) => Math.round(n * mq)

/** One stat bar on an owner card. */
/**
 * One thing about their home, as five pips filled in their colour. What they're really into (four
 * or five) reads in bold ink, what they can do without (none or one) fades back.
 */
const StatBar = (props: { key: string; label: string; value: number; accent: Color4 }) => {
  const n = Math.max(0, Math.min(5, Math.round(props.value / 20)))
  const strong = n >= 4
  const weak = n <= 1
  return (
    <UiEntity key={props.key} uiTransform={{ width: q(156), height: q(24), flexDirection: 'row', alignItems: 'center' }}>
      <Label textWrap="nowrap" value={props.label} fontSize={q(strong ? 15 : 14)} color={weak ? Color4.fromHexString('#B9A8B9') : INK} textAlign="middle-left" uiTransform={{ width: q(66), height: q(22) }} />
      {[0, 1, 2, 3, 4].map((i) => (
        <UiEntity
          key={'p' + i}
          uiTransform={{ width: q(14), height: q(14), borderRadius: q(7), margin: { left: q(2), right: q(1) }, borderWidth: 2, borderColor: i < n ? props.accent : Color4.fromHexString('#EADCE5') }}
          uiBackground={{ color: i < n ? props.accent : Color4.White() }}
        />
      ))}
    </UiEntity>
  )
}

type CardOwner = ReturnType<typeof getMatch>['owners'][number]

/** One would-be owner on the Match panel, drawn as a little trading card. */
const OwnerCard = (props: { i: number; key: string; o: CardOwner }) => {
  const o = props.o
  const accent = Color4.fromHexString(o.accent)
  return (
    <UiEntity
      key={props.key}
      uiTransform={{ width: q(344), height: q(400), margin: { left: q(10), right: q(10) }, flexDirection: 'column', alignItems: 'center', padding: q(10), borderRadius: q(24), borderWidth: 4, borderColor: accent }}
      uiBackground={{ color: Color4.White() }}
    >
      {/* portrait and who they are */}
      <UiEntity uiTransform={{ width: '100%', height: q(130), flexDirection: 'row' }}>
        <UiEntity
          uiTransform={{ width: q(150), height: q(130), borderRadius: q(16), overflow: 'hidden' }}
          uiBackground={{ color: Color4.fromHexString('#FFE3EC') }}
        >
          <UiEntity
            uiTransform={{ width: q(150), height: q(130) }}
            uiBackground={{ textureMode: 'stretch', texture: { src: o.portrait } }}
          />
        </UiEntity>
        <UiEntity uiTransform={{ width: q(160), height: q(130), flexDirection: 'column', margin: { left: q(10) } }}>
          <Label textWrap="nowrap" value={o.name} fontSize={q(o.name.length > 9 ? 19 : 24)} color={INK} textAlign="middle-left" uiTransform={{ width: q(160), height: q(32) }} />
          <UiEntity uiTransform={{ height: q(22), padding: { left: q(8), right: q(8) }, borderRadius: q(11), alignSelf: 'flex-start', justifyContent: 'center' }} uiBackground={{ color: accent }}>
            <Label textWrap="nowrap" value={o.kind} fontSize={q(13)} color={INK} />
          </UiEntity>
          <Label value={o.home} fontSize={q(14)} color={PINK} textAlign="top-left" textWrap="wrap" uiTransform={{ width: q(160), height: q(66), margin: { top: q(6) } }} />
        </UiEntity>
      </UiEntity>
      {/* what home is like: what they love doing, and what they don't */}
      <Label textWrap="nowrap" value={t('Life at home', 'Como é a casa')} fontSize={q(13)} color={PINK} uiTransform={{ height: q(18), margin: { top: q(6) } }} />
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}>
        <UiEntity uiTransform={{ flexDirection: 'column' }}>
          {o.stats.slice(0, 3).map((st, k) => <StatBar key={'l' + k} label={st.label} value={st.value} accent={accent} />)}
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'column' }}>
          {o.stats.slice(3).map((st, k) => <StatBar key={'r' + k} label={st.label} value={st.value} accent={accent} />)}
        </UiEntity>
      </UiEntity>
      <Label value={`"${o.wish}"`} fontSize={q(16)} color={INK} textWrap="wrap" uiTransform={{ width: q(316), height: q(44), margin: { top: q(4) } }} />
      {/* the one kind of pup that won't work for them, where you can't miss it */}
      <UiEntity
        uiTransform={{ width: q(316), height: q(40), flexDirection: 'row', alignItems: 'center', padding: { left: q(10), right: q(10) }, borderRadius: q(12), margin: { bottom: q(4) } }}
        uiBackground={{ color: Color4.fromHexString('#FFE8EB') }}
      >
        <UiEntity uiTransform={{ width: q(18), height: q(18), margin: { right: q(8) } }} uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/ui/cross.png' } }} />
        <Label value={t(`Not for: ${o.notFor}`, `Não combina: ${o.notFor}`)} fontSize={q(14)} color={Color4.fromHexString('#B23A4B')} textAlign="middle-left" textWrap="wrap" uiTransform={{ width: q(270), height: q(36) }} />
      </UiEntity>
      <UiEntity
        uiTransform={{ width: q(290), height: q(40), borderRadius: q(20), justifyContent: 'center', alignItems: 'center', margin: { top: q(4) } }}
        uiBackground={{ color: accent }}
        onMouseDown={() => {
          markUiPress()
          chooseOwner(props.i)
        }}
      >
        <Label textWrap="nowrap" value={t(`Choose ${o.name}`, `Escolher ${o.name}`)} fontSize={q(o.name.length > 10 ? 16 : 19)} color={INK} />
      </UiEntity>
    </UiEntity>
  )
}

/** Choosing a home: three would-be owners, and a "Not yet". */
/** Your own card: your avatar, and the choice to keep the pup yourself. */
const YouCard = (props: { pup: string; userId: string }) => (
  <UiEntity
    uiTransform={{ width: q(230), height: q(400), margin: { left: q(10), right: q(10) }, flexDirection: 'column', alignItems: 'center', padding: q(10), borderRadius: q(24), borderWidth: 4, borderColor: Color4.fromHexString('#FFD166') }}
    uiBackground={{ color: Color4.fromHexString('#FFFBEF') }}
  >
    <UiEntity uiTransform={{ width: q(170), height: q(170), borderRadius: q(16) }} uiBackground={{ color: Color4.fromHexString('#FFF1C9') }}>
      {props.userId ? (
        <UiEntity uiTransform={{ width: q(170), height: q(170) }} uiBackground={{ textureMode: 'stretch', avatarTexture: { userId: props.userId } }} />
      ) : null}
    </UiEntity>
    <Label textWrap="nowrap" value={t('You!', 'Você!')} fontSize={q(26)} color={INK} uiTransform={{ height: q(34), margin: { top: q(6) } }} />
    <Label value={t(`Keep ${props.pup} as your own pup. They'll follow you everywhere, and be here next time you visit.`, `Fique com ${props.pup} para você. Vai te seguir para todo lado e estará aqui na próxima visita.`)} fontSize={q(14)} color={INK} textWrap="wrap" uiTransform={{ width: q(206), height: q(84) }} />
    <UiEntity
      uiTransform={{ width: q(190), height: q(40), borderRadius: q(20), justifyContent: 'center', alignItems: 'center', margin: { top: q(6) } }}
      uiBackground={{ color: Color4.fromHexString('#FFD166') }}
      onMouseDown={() => {
        markUiPress()
        keepPup()
      }}
    >
      <Label textWrap="nowrap" value={t(`Keep ${props.pup}`, `Ficar com ${props.pup}`)} fontSize={q(19)} color={INK} />
    </UiEntity>
  </UiEntity>
)

const MatchPanel = () => {
  const m = getMatch()
  // the cards keep their layout and scale together to fit the free area (a touch bigger on phones)
  mq = Math.max(0.5, Math.min(L.m ? 1.1 : 1, (L.aw - 24) / (m.keep.can ? 1390 : 1140), (L.ah - 30) / 580))
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: '50%', bottom: q(20) },
        margin: { left: -q(m.keep.can ? 1390 : 1140) / 2 },
        width: q(m.keep.can ? 1390 : 1140),
        flexDirection: 'column',
        alignItems: 'center',
        padding: { top: q(10), bottom: q(12) },
        borderRadius: q(30),
        borderWidth: 4,
        borderColor: Color4.fromHexString('#FFB3C6')
      }}
      uiBackground={{ color: SOFT }}
    >
      <Label textWrap="nowrap" value={t(`Who should take ${m.pup} home?`, `Quem vai levar ${m.pup} para casa?`)} fontSize={q(28)} color={INK} uiTransform={{ height: q(36) }} />
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', margin: { bottom: q(6) } }}>
        <Label textWrap="nowrap" value={t(`${m.pup} the ${m.breed} is`, `${m.pup}, ${m.breed}:`)} fontSize={q(20)} color={PINK} uiTransform={{ height: q(30), margin: { right: q(6) } }} />
        {m.traitList.map((x, k) => (
          <UiEntity key={'t' + k} uiTransform={{ height: q(30), padding: { left: q(12), right: q(12) }, margin: { left: q(3), right: q(3) }, borderRadius: q(15), justifyContent: 'center', alignItems: 'center' }} uiBackground={{ color: Color4.fromHexString('#FFB3C6') }}>
            <Label textWrap="nowrap" value={x} fontSize={q(17)} color={INK} uiTransform={{ height: q(24) }} />
          </UiEntity>
        ))}
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row' }}>
        {m.owners.map((o, i) => (
          <OwnerCard key={'o' + i} i={i} o={o} />
        ))}
        {m.keep.can ? <YouCard pup={m.pup} userId={m.keep.userId} /> : null}
      </UiEntity>
      <UiEntity
        uiTransform={{ width: q(160), height: q(36), borderRadius: q(18), justifyContent: 'center', alignItems: 'center', margin: { top: q(10) } }}
        uiBackground={{ color: Color4.White() }}
        onMouseDown={() => {
          markUiPress()
          closeMatch()
        }}
      >
        <Label textWrap="nowrap" value={t('Not yet', 'Ainda não')} fontSize={q(19)} color={INK} />
      </UiEntity>
    </UiEntity>
  )
}

/** In a mini game (bath, lesson, cooking): only its own panel shows, the rest of the HUD steps aside. */
const inMiniGame = () => !!hud.mini || isFirstPerson()

/** The HUD, inside the part of the screen the explorer's own UI leaves free. */
export const uiMenu = () => {
  measure()
  const mini = inMiniGame()
  return (
    <UiEntity
      uiTransform={{
        width: '100%',
        height: '100%',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        alignItems: 'center',
        padding: { bottom: L.m ? 14 : 40 }
      }}
    >
      {mini ? null : <Counters />}
      {hud.selected && !hud.match && !hud.dex && !mini ? <Happiness /> : null}
      {hud.match ? <MatchPanel /> : null}
      <MiniPanel />
      {mini ? null : <ZoomWheel />}
      <StampToast />
      {mini ? null : <PlayAsk />}
      {hud.dex ? <DexBook /> : null}
      {L.m || hud.match || hud.dex || mini ? null : <DevMenu />}
    </UiEntity>
  )
}

/** Things pinned to the pup (its menu), over the whole screen so they line up with it. */
export const uiOverlay = () => {
  measure()
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
      {hud.menu && isDogShown() && !hud.dex && !hud.match && !inMiniGame() ? <ActionMenu /> : null}
    </UiEntity>
  )
}
