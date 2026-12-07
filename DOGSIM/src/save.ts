import { Schemas } from '@dcl/sdk/ecs'
import { isServer, registerMessages } from '@dcl/sdk/network'
import { Storage } from '@dcl/sdk/server'
import { PUPS } from './pups'

// Each player's progress, saved in Decentraland's World storage against their wallet so it lasts
// between visits: the Doggidex, the centre's star rating, your own pet and its daily wish, and the
// pups staying at the centre.
//
// Only the scene's server can read and write storage. On arrival the game asks the server for your
// profile; whenever it changes, the game sends the whole profile back to be stored. Anything that
// happens before the saved copy arrives is merged in, never lost.

export type Pet = { breed: string; name: string; traits: string[] }
export type Wish = { day: string; need: string; done: boolean }
/** A pup staying at the centre, so the same pups are there when you come back. */
export type SavedPup = { breed: string; name: string; traits: string[]; needs: string[]; happy: number; tried?: string[] }

export type Profile = {
  v: 1
  /** Doggidex: how many of each breed you've found a good home for. */
  dex: Record<string, number>
  /** Centre star rating, 0 to 5 in quarter steps. */
  rating: number
  homed: number
  returned: number
  /** Your own pup, if you've kept one. */
  pet: Pet | null
  /** Your pet's wish for the day. */
  wish: Wish | null
  /** Park friends your pups have made (other pups' names). */
  friends?: string[]
  /** The pups staying at the centre when you left. */
  pups?: SavedPup[]
  /** Coins, earned looking after pups and finding them homes; spent on beds and bowls. */
  coins?: number
  /** Pup places (a bed and bowls each) the centre has: two to start with, more bought with coins. */
  places?: number
  /** How many pups you'd like at the centre at once (up to your places, and what your stars allow). */
  wantPups?: number
  /** Background music on (true, the default) or switched off. */
  music?: boolean
  /** Language: 'pt' (Português) or 'en' (English). */
  lang?: 'pt' | 'en'
}

export const START_RATING = 1

export function emptyProfile(): Profile {
  return { v: 1, dex: {}, rating: START_RATING, homed: 0, returned: 0, pet: null, wish: null, friends: [] }
}

const Messages = {
  /** client -> server: please send my profile */
  profileLoad: Schemas.Map({ v: Schemas.Number }),
  /** client -> server: store this profile */
  profileSave: Schemas.Map({ json: Schemas.String }),
  /** server -> client: your saved profile */
  profileData: Schemas.Map({ json: Schemas.String })
}
const room = registerMessages(Messages)
const KEY = 'pawsome'
const OLD_KEY = 'doggidex'
const MAX_BYTES = 16000

// ---------------------------------------------------------------- server side

async function loadProfile(address: string): Promise<Profile> {
  const p = emptyProfile()
  try {
    const raw = await Storage.player.get<string>(address, KEY)
    if (raw) return { ...p, ...(JSON.parse(raw) as Partial<Profile>) }
    // earlier saves kept only the Doggidex, under its own key
    const old = await Storage.player.get<string>(address, OLD_KEY)
    if (old) p.dex = JSON.parse(old)
  } catch (e) {
    console.log('profile load failed', address, e)
  }
  return p
}

/** Runs on the scene's server only: keeps every player's profile. */
export function setupSaveServer() {
  room.onMessage('profileLoad', async (_data, ctx) => {
    if (!ctx) return
    const p = await loadProfile(ctx.from)
    await room.send('profileData', { json: JSON.stringify(p) }, { to: [ctx.from] })
  })
  room.onMessage('profileSave', async (data, ctx) => {
    if (!ctx || data.json.length > MAX_BYTES) return
    try {
      const p = JSON.parse(data.json) as Profile
      if (!p || p.v !== 1 || typeof p.dex !== 'object') return
      await Storage.player.set(ctx.from, KEY, JSON.stringify(p))
    } catch (e) {
      console.log('profile save failed', ctx.from, e)
    }
  })
}

// ---------------------------------------------------------------- client side

/** This player's profile, as far as we know. */
export const profile: Profile = emptyProfile()
/** Backwards-friendly name for the Doggidex part. */
export const book = profile.dex
let loaded = false
/** Changes made before the saved copy arrived (added on top of it). */
let early = { rating: 0, homed: 0, returned: 0, coins: 0 }
let dirty = false
let saveTimer = 0
const listeners: (() => void)[] = []

/** Called once the saved profile has arrived (or straight away if it already has). */
export function onProfileLoaded(f: () => void) {
  if (loaded) f()
  else listeners.push(f)
}

export function setupSaveClient() {
  room.onMessage('profileData', (data) => {
    try {
      const saved = { ...emptyProfile(), ...(JSON.parse(data.json) as Partial<Profile>) }
      for (const k of Object.keys(saved.dex)) profile.dex[k] = Math.max(profile.dex[k] ?? 0, saved.dex[k])
      profile.rating = clampRating(saved.rating + early.rating)
      profile.homed = saved.homed + early.homed
      profile.returned = saved.returned + early.returned
      profile.pet = profile.pet ?? saved.pet
      profile.wish = profile.wish ?? saved.wish
      profile.lang = profile.lang ?? saved.lang
      profile.music = profile.music ?? saved.music
      profile.coins = (saved.coins ?? 0) + early.coins
      profile.places = Math.max(profile.places ?? 0, saved.places ?? 0) || undefined
      profile.wantPups = profile.wantPups ?? saved.wantPups
      profile.pups = profile.pups ?? saved.pups ?? []
      profile.friends = Array.from(new Set([...(saved.friends ?? []), ...(profile.friends ?? [])]))
      early = { rating: 0, homed: 0, returned: 0, coins: 0 }
      loaded = true
      listeners.splice(0).forEach((f) => f())
      if (dirty) flush()
    } catch (e) {
      console.log('profile: bad data from server', e)
    }
  })
  const ask = () => void room.send('profileLoad', { v: 1 })
  if (room.isReady()) ask()
  else {
    const stop = room.onReady((ready) => {
      if (!ready) return
      stop()
      ask()
    })
  }
}

export function isProfileLoaded() {
  return loaded
}

/** Saves soon (several changes in a row become one save). */
export function markDirty() {
  dirty = true
  saveTimer = 0.5
}

/** Call every frame: sends a pending save once things settle. */
export function saveSystem(dt: number) {
  if (!dirty || !loaded) return
  saveTimer -= dt
  if (saveTimer <= 0) flush()
}

function flush() {
  if (!loaded) return
  dirty = false
  void room.send('profileSave', { json: JSON.stringify(profile) })
}

const clampRating = (r: number) => Math.max(0, Math.min(5, Math.round(r * 4) / 4))

/** Moves the centre's star rating (quarter-star steps). Returns the change actually made. */
export function changeRating(delta: number): number {
  const before = profile.rating
  profile.rating = clampRating(profile.rating + delta)
  if (!loaded) early.rating += profile.rating - before
  markDirty()
  return profile.rating - before
}

export function countHomed() {
  profile.homed++
  if (!loaded) early.homed++
  markDirty()
}

export function countReturned() {
  profile.returned++
  if (!loaded) early.returned++
  markDirty()
}

/** Stamps a breed (shown at once) and saves it. True if it's a breed you hadn't stamped before. */
export function stampBreed(id: string): boolean {
  const isNew = !profile.dex[id]
  profile.dex[id] = (profile.dex[id] ?? 0) + 1
  markDirty()
  return isNew
}

export function stampedCount() {
  return PUPS.filter((p) => profile.dex[p.id]).length
}

export { isServer, room as netRoom }

/** Your coins. */
export function coins() {
  return profile.coins ?? 0
}

/** Earns coins (and saves). */
export function addCoins(n: number) {
  profile.coins = coins() + n
  if (!loaded) early.coins += n
  markDirty()
}

/** Spends coins if you have enough. True if spent. */
export function spendCoins(n: number): boolean {
  if (coins() < n) return false
  profile.coins = coins() - n
  if (!loaded) early.coins -= n
  markDirty()
  return true
}
