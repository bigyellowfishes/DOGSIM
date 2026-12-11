import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'
import { Storage } from '@dcl/sdk/server'
import { getPlayer } from '@dcl/sdk/players'
import { epochKey, epochReady } from './epoch'

// The daily leaderboard: who has found the most pups a home today (homes that stick, and keeping a
// pup yourself). Days run midnight to midnight UTC, so everyone shares the same board, and a new
// day starts a fresh one.
//
// The scene's server keeps each day's board in World storage. A client tells it when it finds a
// home; whenever the board changes, the server sends the new top of the board to everyone here.

const Messages = {
  /** client -> server: I just found a pup a home (my name as shown on the board) */
  boardAdd: Schemas.Map({ name: Schemas.String }),
  /** client -> server: please send me today's board */
  boardGet: Schemas.Map({ v: Schemas.Number }),
  /** server -> clients: today's board (the top, plus the asker's own row if it isn't in it) */
  boardData: Schemas.Map({ json: Schemas.String })
}
const room = registerMessages(Messages)

/** One row on the board. */
export type BoardRow = { id: string; name: string; homes: number; rank: number }
export type Board = { day: string; top: BoardRow[]; you?: BoardRow }

/** How many rows the board shows. */
export const BOARD_SIZE = 10
/** How many players a day's board keeps (the rest can't reach the top anyway). */
const KEEP = 300

/** Today, as the board counts days (UTC). */
export const boardDay = () => new Date().toISOString().slice(0, 10)

function ranked(rows: Record<string, { name: string; homes: number }>): BoardRow[] {
  const list = Object.entries(rows)
    .map(([id, r]) => ({ id, name: r.name, homes: r.homes, rank: 0 }))
    .sort((a, b) => b.homes - a.homes || a.name.localeCompare(b.name))
  // equal scores share a place
  list.forEach((r, i) => (r.rank = i > 0 && list[i - 1].homes === r.homes ? list[i - 1].rank : i + 1))
  return list
}

// ---------------------------------------------------------------- server side

let today: { day: string; rows: Record<string, { name: string; homes: number }> } | null = null

async function loadToday() {
  const day = boardDay()
  if (today && today.day === day) return today
  let rows: Record<string, { name: string; homes: number }> = {}
  try {
    await epochReady()
    const raw = await Storage.get<string>(epochKey('board:' + day))
    if (raw) rows = JSON.parse(raw)
  } catch (e) {
    console.log('board load failed', e)
  }
  // (another message may have loaded it while we waited)
  if (today && today.day === day) return today
  today = { day, rows }
  return today
}

function boardFor(b: { day: string; rows: Record<string, { name: string; homes: number }> }, who?: string): Board {
  const list = ranked(b.rows)
  const top = list.slice(0, BOARD_SIZE)
  const mine = who ? list.find((r) => r.id === who) : undefined
  return { day: b.day, top, you: mine && !top.includes(mine) ? mine : undefined }
}

/** Runs on the scene's server only. */
export function setupBoardServer() {
  room.onMessage('boardGet', async (_data, ctx) => {
    if (!ctx) return
    const b = await loadToday()
    await room.send('boardData', { json: JSON.stringify(boardFor(b, ctx.from.toLowerCase())) }, { to: [ctx.from] })
  })
  room.onMessage('boardAdd', async (data, ctx) => {
    if (!ctx) return
    const b = await loadToday()
    const id = ctx.from.toLowerCase()
    const row = b.rows[id] ?? { name: '', homes: 0 }
    row.homes += 1
    row.name = (data.name || 'Guest').slice(0, 24)
    b.rows[id] = row
    // keep the day's file small: only the best KEEP players
    const ids = Object.keys(b.rows)
    if (ids.length > KEEP) {
      const keep = new Set(ranked(b.rows).slice(0, KEEP).map((r) => r.id))
      for (const k of ids) if (!keep.has(k)) delete b.rows[k]
    }
    try {
      await Storage.set(epochKey('board:' + b.day), JSON.stringify(b.rows))
    } catch (e) {
      console.log('board save failed', e)
    }
    // everyone here sees the new top; the finder also gets their own row
    await room.send('boardData', { json: JSON.stringify(boardFor(b)) })
    await room.send('boardData', { json: JSON.stringify(boardFor(b, id)) }, { to: [ctx.from] })
  })
}

/** Admin: empties today's board (server only), and tells everyone. */
export async function clearBoard() {
  await epochReady()
  const day = boardDay()
  today = { day, rows: {} }
  try {
    await Storage.set(epochKey('board:' + day), JSON.stringify({}))
  } catch (e) {
    console.log('board clear failed', e)
  }
  await room.send('boardData', { json: JSON.stringify(boardFor(today)) })
}

// ---------------------------------------------------------------- client side

/** Today's board as last heard from the server (null until it arrives). */
export let board: Board | null = null
/** Homes you've found today, counted here too so your own score shows straight away. */
let mine = { day: '', homes: 0 }
let asked = 0

const myId = () => (getPlayer()?.userId ?? '').toLowerCase()

export function setupBoardClient() {
  room.onMessage('boardData', (data) => {
    try {
      const b = JSON.parse(data.json) as Board
      // a board for everyone keeps the "you" row we already had (if it's still today's)
      const you = b.you ?? (board && board.day === b.day && b.top.length && !b.top.some((r) => r.id === myId()) ? board.you : undefined)
      // an emptied board (an admin cleared it) forgets your homes today too
      if (!b.top.length) mine = { day: '', homes: 0 }
      board = { ...b, you }
      const me = [...b.top, ...(you ? [you] : [])].find((r) => r.id === myId())
      if (me && b.day === boardDay()) mine = { day: b.day, homes: Math.max(mine.day === b.day ? mine.homes : 0, me.homes) }
    } catch (e) {
      console.log('board: bad data', e)
    }
  })
  // ask once the connection's up
  if (room.isReady()) askBoard()
  else {
    const stop = room.onReady((ready) => {
      if (!ready) return
      stop()
      askBoard()
    })
  }
}

/** Asks the server for today's board (at most every few seconds). */
export function askBoard() {
  const now = Date.now()
  if (now - asked < 3000) return
  asked = now
  void room.send('boardGet', { v: 1 })
}

/** A pup found its home: one more on today's board. */
export function boardAddHome() {
  const day = boardDay()
  mine = { day, homes: (mine.day === day ? mine.homes : 0) + 1 }
  void room.send('boardAdd', { name: getPlayer()?.name ?? '' })
}

/** Your homes today (from the board when it knows, otherwise counted here). */
export function myHomesToday() {
  return mine.day === boardDay() ? mine.homes : 0
}

/** Is this row you? */
export function isMe(r: BoardRow) {
  return r.id === myId()
}

/** After a server reset: forget the board and your homes today, and ask again. */
export function forgetBoard() {
  board = null
  mine = { day: '', homes: 0 }
  asked = 0
  askBoard()
}

/** Dev/previews: shows this board as if the server had sent it. */
export function devSetBoard(b: Board) {
  board = b
}
