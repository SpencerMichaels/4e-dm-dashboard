// What players see for each dashboard tab (the "Play Dashboard and Theater Inserts" proposal, build steps 5 and 6): a
// tab owns its Player window state, saved with it in adventure.json (`PlayTabRecord.player`), and the Player window shows
// the focused tab's. Main is the source of truth: it keeps which tab has focus (session state, sent by the DM window),
// applies the DM's actions to that tab's state (Show on Player window, Show map, the stage) and builds the `SceneState`
// players get from it (`sceneOfTab`). Revealed pins and rooms are the places' own, so they are shared by every tab.
// The stage (theater inserts): full-body portraits along the bottom of the Player window, any number, one maybe
// speaking, on two sides (two groups facing each other across an open middle; one side alone spreads over the whole
// stage, facing the middle: `stageLayout`), each entering already facing the way it walks and turning (`insertFacing`)
// only when its resting way changes. Pure, shared by main and both renderers.

import type { Connection, Facing, Location, Npc, PlayerCharacter, PlayerInsert, SceneState, StoryEvent } from './types'
import { mapHolder, type PlayTabRecord } from './play'
import { placesIn, playerMap } from './location-map'
import { partyFit, withPlayerAreas } from './location-areas'
import { playerName, type KnownAs } from './known-as'

/**
 * Who stands on the stage: "npc:<id>", "pc:<id>", or an encounter's creature row, "creature:<encounterId>:<row index>"
 * (the dashboard's Cast rows' keys).
 */
export type StageWho = string

/**
 * A tab's Player window state. Everything is optional: an empty state shows players its group's place's art (its
 * banner; a place without one shows none). It always follows the tab's group (`PlayTabRecord.placeId`): `view` says
 * how (the place's banner, or the map holding it), and a story event's banner the DM showed (`event`) stands in for
 * the place's until the group moves (`moved`). So a move anywhere brings players to where the party is, in the same
 * view (`playerShows`).
 */
export interface TabPlayer {
  /** How the place shows: its banner ("banner", the default when missing) or the map holding it ("map", Show map). */
  view?: PlayerView
  /**
   * How a map is framed (2026-12-02): missing, all (a masked map fits everything revealed, an unmasked one the whole
   * image); "party", around the group: its room or block and the areas it opens into (@common/location-areas `playerFocus`).
   */
  fit?: 'party'
  /**
   * A story event whose banner is shown instead of the place's (Show on Player window in its pane), one-shot: until the
   * group moves, or Show map, or another event. Players get only its image.
   */
  event?: string
  /** Older files: another place shown (`at`, `show`) or a map shown (`map`); read as following the group (`map`: its map). */
  at?: string
  show?: string
  map?: string
  /** Who is on stage, in order (left to right: the left side's, from its edge inward, then the right side's). */
  stage?: StageWho[]
  /** The side each of them stands on, kept only for the left (missing, as in older files: the right). */
  sides?: Record<StageWho, StageSide>
  /** Who of them is speaking. */
  speaking?: StageWho
}

export type PlayerView = 'banner' | 'map'

/** A side of the stage: its group stands from that edge inward, facing the other side. */
export type StageSide = 'left' | 'right'

/**
 * A state in the current shape: an older file's `map` reads as the map view, its `at` and `show` (another place
 * shown) and a `view` of "none" (nothing shown) as following the group's place, as now every tab does.
 */
function current(state: TabPlayer | undefined): TabPlayer {
  if (!state) return {}
  const { show: _show, map, at: _at, view, ...rest } = state
  const v = view === 'map' || view === 'banner' ? view : map ? 'map' : undefined
  return v ? { ...rest, view: v } : rest
}

/** The state after its group moved: the same view of the group's new place (an event shown is forgotten). */
export function moved(state: TabPlayer | undefined): TabPlayer | undefined {
  if (!state) return undefined
  const { event: _event, ...rest } = current(state)
  return tidy({ ...rest })
}

type MapPlace = Pick<Location, 'id' | 'parentId' | 'name' | 'key' | 'mapPos' | 'mapImageId' | 'mapSketch'>

/** What a tab shows: the group's place whose banner, or the place whose map, or the story event whose banner. */
export interface PlayerShows { view: PlayerView; banner?: string; map?: string; event?: string }

/**
 * What a tab shows players, its group at `placeId`: an event's banner the DM showed (with `events` given, one gone or
 * without a banner shows what the tab would without it); else in the "map" view the map holding the place (its own,
 * else the closest up, as `mapHolder` picks; its banner when no map shows it), else its banner.
 */
export function playerShows(state: TabPlayer | undefined, placeId: string | undefined, locations: readonly MapPlace[],
  events?: readonly Pick<StoryEvent, 'id' | 'bannerImageId'>[]): PlayerShows {
  const { view = 'banner', event } = current(state)
  if (event && (!events || events.some(e => e.id === event && e.bannerImageId))) return { view: 'banner', event }
  if (!placeId || !locations.some(l => l.id === placeId)) return { view }
  if (view === 'map') {
    const h = mapHolder(locations, placeId)
    const holder = h && locations.find(l => l.id === h.holderId)
    if (holder && (holder.mapImageId || holder.mapSketch)) return { view, map: holder.id }
  }
  return { view, banner: placeId }
}

/** What the DM does to a tab's Player window state. */
export type PlayerAction =
  /** How the group's place shows: its banner, or the map holding it (Show map); either ends an event shown. */
  | { kind: 'view'; view: PlayerView }
  /** A story event's banner, one-shot: until the group moves (then its new place's art again), Show map or another event. */
  | { kind: 'event'; eventId: string }
  /** How the map is framed: everything revealed ("all"), or around the group ("party"). */
  | { kind: 'fit'; fit: 'all' | 'party' }
  /**
   * With a `side`: on stage there, at that side's edge (moved there from the other side; already there, nothing). Without:
   * on stage on the side with fewer people (a tie: the right), or off it when there.
   */
  | { kind: 'stage'; who: StageWho; side?: StageSide }
  | { kind: 'unstage'; who: StageWho }
  /** That one speaks; again (or null): nobody speaks. */
  | { kind: 'speak'; who: StageWho | null }
  | { kind: 'clear-stage' }
  /** Moves an insert to index `to` (in the stage without it), onto `side` when given. */
  | { kind: 'move-insert'; who: StageWho; to: number; side?: StageSide }
  /** The stage as it was (Ctrl+Z on Play). */
  | { kind: 'set-stage'; stage: StageWho[]; speaking?: StageWho; sides?: Record<StageWho, StageSide> }

/** The side someone on stage stands on (older files: the right). */
export const sideOf = (state: Pick<TabPlayer, 'sides'> | undefined, who: StageWho): StageSide => state?.sides?.[who] ?? 'right'

/** The side someone put on stage without one goes to: the one with fewer people, the right on a tie. */
export function autoSide(state: Pick<TabPlayer, 'stage' | 'sides'> | undefined): StageSide {
  const stage = state?.stage ?? []
  const left = stage.filter(w => sideOf(state, w) === 'left').length
  return left < stage.length - left ? 'left' : 'right'
}

/** A tab's state after an action (undefined when nothing is left in it). */
export function applyPlayerAction(state: TabPlayer | undefined, action: PlayerAction): TabPlayer | undefined {
  const s: TabPlayer = { ...current(state), stage: [...state?.stage ?? []] }
  const stage = s.stage!
  const sides: Record<StageWho, StageSide> = Object.fromEntries(stage.map(w => [w, sideOf(state, w)]))
  // On a side at its edge: the left's first, the right's last.
  const enter = (who: StageWho, side: StageSide) => { sides[who] = side; if (side === 'left') stage.unshift(who); else stage.push(who) }
  switch (action.kind) {
    // The stage stays: it stands over either.
    case 'view':
      s.view = action.view
      delete s.event
      break
    case 'event':
      s.view = 'banner'; s.event = action.eventId
      break
    case 'fit':
      s.fit = action.fit === 'party' ? 'party' : undefined
      break
    case 'stage': {
      const i = stage.indexOf(action.who)
      if (i >= 0 && !action.side) stage.splice(i, 1)
      else if (i < 0) enter(action.who, action.side ?? autoSide({ stage, sides }))
      else if (sides[action.who] !== action.side) { stage.splice(i, 1); enter(action.who, action.side!) }
      break
    }
    case 'unstage': { const i = stage.indexOf(action.who); if (i >= 0) stage.splice(i, 1); break }
    case 'speak': s.speaking = action.who && action.who !== s.speaking && stage.includes(action.who) ? action.who : undefined; break
    case 'clear-stage': stage.length = 0; break
    case 'move-insert': {
      const i = stage.indexOf(action.who)
      if (i < 0) break
      stage.splice(i, 1)
      stage.splice(Math.max(0, Math.min(stage.length, action.to)), 0, action.who)
      if (action.side) sides[action.who] = action.side
      break
    }
    case 'set-stage':
      stage.splice(0, stage.length, ...action.stage); s.speaking = action.speaking
      for (const w of stage) sides[w] = action.sides?.[w] ?? 'right'
      break
  }
  if (s.speaking && !stage.includes(s.speaking)) delete s.speaking
  // Left to right: the left side's, then the right side's, each keeping its order.
  stage.splice(0, stage.length, ...stage.filter(w => sides[w] === 'left'), ...stage.filter(w => sides[w] !== 'left'))
  const lefts = stage.filter(w => sides[w] === 'left')
  s.sides = lefts.length ? Object.fromEntries(lefts.map(w => [w, 'left' as const])) : undefined
  return tidy(s)
}

const tidy = (s: TabPlayer): TabPlayer | undefined => {
  if (!s.stage?.length) { delete s.stage; delete s.sides }
  for (const k of Object.keys(s) as (keyof TabPlayer)[]) if (s[k] === undefined) delete s[k]
  return Object.keys(s).length ? s : undefined
}

/** The tab that drives the Player window: the focused one, else the first. */
export function focusedTab<T extends { id: string }>(tabs: readonly T[] | undefined, focused: string | null | undefined): T | undefined {
  return tabs?.find(t => t.id === focused) ?? tabs?.[0]
}

/**
 * The tabs the DM window saves (it derives them from where the PCs are), each with the Player window state main keeps
 * for its id: the DM window never writes it, so a save can't undo an action main applied meanwhile. A tab whose group
 * moved (its place changed) follows it: the same view of its new place, another place the DM showed forgotten
 * (`moved`); the stage stays. A tab that closed takes its state with it. A new tab (some PCs split off) starts with the
 * view and stage of the tab most of its PCs came from, on its own place. A tab with no PCs that is gone while a tab
 * that moved is now at its place was merged into it (@common/play `deriveTabs`): its state joins that tab's
 * (`mergePlayer`).
 */
export function keepPlayerStates(incoming: readonly PlayTabRecord[], stored: readonly PlayTabRecord[] | undefined): PlayTabRecord[] {
  const before = stored ?? []
  return incoming.map(t => {
    const { player: _ignored, ...rest } = t
    const own = before.find(s => s.id === t.id)
    const from = own ?? [...before].map(s => ({ s, n: s.pcs.filter(id => t.pcs.includes(id)).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n)[0]?.s
    let player = from && (from === own && own.placeId === t.placeId && (own.blockId ?? '') === (t.blockId ?? '') ? from.player : moved(from.player))
    if (own?.placeId !== t.placeId) {
      for (const gone of before) {
        if (gone.noPcs && gone.placeId === t.placeId && !incoming.some(i => i.id === gone.id)) player = mergePlayer(player, gone.player)
      }
    }
    return player ? { ...rest, player: structuredClone(player) } : rest
  })
}

/**
 * The state of a tab that a tab with no PCs was merged into: its own (`into`; with none, the other's), and the other's
 * inserts after its own on the stage (each on its side; its speaker when none speaks).
 */
export function mergePlayer(into: TabPlayer | undefined, other: TabPlayer | undefined): TabPlayer | undefined {
  if (!other) return into
  if (!into) return structuredClone(current(other))
  const a = current(into), b = current(other)
  const s: TabPlayer = { ...a, stage: [...a.stage ?? []] }
  const sides: Record<StageWho, StageSide> = Object.fromEntries((a.stage ?? []).map(w => [w, sideOf(a, w)]))
  for (const w of b.stage ?? []) if (!s.stage!.includes(w)) { s.stage!.push(w); sides[w] = sideOf(b, w) }
  s.speaking = a.speaking ?? b.speaking
  const stage = s.stage!
  stage.splice(0, stage.length, ...stage.filter(w => sides[w] === 'left'), ...stage.filter(w => sides[w] !== 'left'))
  const lefts = stage.filter(w => sides[w] === 'left')
  s.sides = lefts.length ? Object.fromEntries(lefts.map(w => [w, 'left' as const])) : undefined
  return tidy(s)
}

// ── The stage ─────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The window the stage is laid out for, in pixels, and each insert's art aspect (width over height, in stage order;
 * missing: a full-body figure's, `ART_ASPECT`). Without one, a 1600 by 900 window (the DM's preview).
 */
export interface StageFrame {
  width: number
  height: number
  arts?: readonly (number | undefined)[]
  /**
   * The stage stands over a map (not a banner): the middle stays clear for what the map shows (the PCs, the rooms
   * revealed), each side standing in its outer band (`STAGE_BAND`), even one person alone.
   */
  map?: boolean
}
export const DEFAULT_FRAME: StageFrame = { width: 1600, height: 900 }
/** A full-body figure's aspect, until its art has loaded. */
export const ART_ASPECT = 0.5
/**
 * A nominal insert box, a share of the window's width and height: the DM's preview draws them. On the Player window each
 * stands up to `INSERT_HEIGHT` of the room above the plate strip (`StageSpot.height`), as wide as its art's aspect makes it.
 */
export const INSERT_WIDTH = 0.22
export const INSERT_HEIGHT = 0.88
/** How small a crowd gets, a share of the full size. */
export const STAGE_MIN_SCALE = 0.68
/** Neighbours' art boxes may overlap by this share of their width (art is mostly transparent round the figure) before anyone shrinks. */
export const STAGE_OVERLAP = 0.18
/** The clear space between neighbours that fit with room to spare, a share of the width (less when the room is less). */
export const STAGE_GAP = 0.06
/** The margin at each window edge, a share of the width. */
export const STAGE_MARGIN = 0.02
/** With both sides, the open middle between them, a share of the width. */
export const STAGE_MIDDLE = 0.1
/**
 * Over a map, each side's band, a share of the width from its edge (the margin included): inserts stand only there, so
 * the middle (1 - 2 * STAGE_BAND, 0.4 of the width) stays clear for the map's focus (`stageClear`).
 */
export const STAGE_BAND = 0.3
/** With one side alone, someone facing away from the middle turns only once this far past it. */
export const TURN_MARGIN = 0.1

/**
 * The name plates' metrics (stage.css draws them from `StageSpot`): the text is `PLATE_FONT` of the window's width or
 * height (the smaller) at the stage's scale, never below `PLATE_MIN_FONT` px; a plate is `PLATE_EM` of it tall plus its
 * border; the strip holding them has `PLATE_BOTTOM` of the height below (at least 10px) and `PLATE_TOP` em above.
 */
export const PLATE_FONT = { width: 0.0155, height: 0.028 }
export const PLATE_MIN_FONT = 18
export const PLATE_EM = 1.75
export const PLATE_BORDER = 6
const PLATE_BOTTOM = 0.016
const PLATE_TOP = 0.45
const PLATE_ROW_GAP = 0.3
/** Neighbours closer than this many em of their plates' text would crowd a long name: their plates alternate between two rows. */
export const PLATE_ROOM_EM = 13

/** Where an insert stands at rest, and which way it faces there. */
export interface StageSpot {
  /** Its centre, 0-1 across the window. */
  x: number
  /** Its stacking order (the speaker over all). */
  z: number
  side: StageSide
  /** The way it faces at rest: its side's way (toward the other side); with one side alone, toward the middle. */
  facing: Facing
  /** Both sides have people (each faces the other); else one side alone spreads over the whole stage. */
  twoSided: boolean
  /** How large everyone on the stage stands (`stageScale`): one for all, so no one is smaller than the rest. */
  scale: number
  /** Its art's box: its width a share of the window's, its height a share of the window's (standing on the strip). */
  width: number
  height: number
  /** The strip along the bottom holding the name plates, a share of the window's height: the art stands on it. */
  strip: number
  /** Its plate's row in the strip (0 the lower, 1 on a crowded stage), its vertical centre (a share of the height up from the bottom) and the room across it may take (a share of the width; none: no neighbour). */
  plateRow: number
  plateY: number
  plateRoom?: number
  /** The plates' text size, px. */
  plateFont: number
}

/**
 * How large the stage's people stand, given how far its row overflows its room at full size (`overflow`: the width the
 * art needs, neighbours overlapping by `STAGE_OVERLAP`, over the width it has; on two sides the fuller side's): full
 * size while it fits, then "zooming out" on a smooth curve toward `STAGE_MIN_SCALE`, at first about as fast as the row
 * needs (so it just fits), then easing off, so a crowd fans out more rather than shrinking out of sight.
 */
export function stageScale(overflow: number): number {
  if (overflow <= 1) return 1
  return STAGE_MIN_SCALE + (1 - STAGE_MIN_SCALE) * Math.exp(-(overflow - 1) / (1 - STAGE_MIN_SCALE))
}

/** The way a side faces: toward the other side. */
export const sideFacing = (side: StageSide): Facing => side === 'left' ? 'right' : 'left'

/** A plate's text size in px at a scale. */
const plateFontAt = (f: StageFrame, k: number) => Math.max(PLATE_MIN_FONT, Math.min(PLATE_FONT.width * f.width, PLATE_FONT.height * f.height) * k)
/** The plate strip's height in px, for its rows at a text size. */
const stripPx = (f: StageFrame, font: number, rows: number) =>
  Math.max(10, PLATE_BOTTOM * f.height) + rows * (PLATE_EM * font + PLATE_BORDER) + (rows - 1) * PLATE_ROW_GAP * font + PLATE_TOP * font

/** Boxes of these widths in a room from `a` to `b`: their centres. Fitting, centred with `STAGE_GAP` between (less when tight); else spread edge to edge, overlapping evenly. */
function row(widths: number[], a: number, b: number): number[] {
  const room = b - a, total = widths.reduce((s, w) => s + w, 0), m = widths.length
  const free = room - total
  const gap = free >= 0 ? Math.min(STAGE_GAP, free / (m + 1)) : m > 1 ? free / (m - 1) : 0
  let x = free >= 0 ? a + (room - total - (m - 1) * gap) / 2 : m > 1 ? a : a + free / 2
  return widths.map(w => { const c = x + w / 2; x += w + gap; return c })
}

/** The width boxes of these widths need side by side, neighbours overlapping by `STAGE_OVERLAP` of the narrower. */
const need = (widths: number[]) => widths.reduce((s, w, i) => s + w - (i ? STAGE_OVERLAP * Math.min(w, widths[i - 1]) : 0), 0)

/**
 * Where each insert stands, given each one's side in stage order (left to right), who is speaking and the window
 * (`frame`, with the art's aspects). A strip along the bottom holds the name plates; the art stands on it, its full
 * size `INSERT_HEIGHT` of the room above it, as wide as its aspect makes it. With both sides occupied, each group has its
 * half (a margin at the edge, `STAGE_MIDDLE` open between them), the inner ones over the outer ones, each facing its
 * side's way, so the two groups face each other; with one side alone, the whole stage, later ones over earlier ones,
 * each facing the middle (the one in the middle, its side's way). Everyone stands at full size, side by side with clear
 * space between them, while they fit (overlapping by up to `STAGE_OVERLAP`); when they no longer do, everyone zooms out
 * together (`stageScale`), and when even that leaves too little room they fan out over it, overlapping more. Art wider
 * than its whole room alone (a dragon on a narrow window) makes everyone smaller, so it fits. Over a map (`frame.map`)
 * the middle stays clear: each side stands in its outer band (`STAGE_BAND`), one person alone too, facing the middle.
 */
export function stageLayout(sides: readonly StageSide[], speaking?: number, frame: StageFrame = DEFAULT_FRAME): StageSpot[] {
  const n = sides.length
  const lefts = sides.filter(s => s === 'left').length
  const twoSided = lefts > 0 && lefts < n
  const ratio = frame.width / frame.height
  const font1 = plateFontAt(frame, 1)
  const height1 = INSERT_HEIGHT * (1 - stripPx(frame, font1, 1) / frame.height)
  const full = sides.map((_, i) => height1 * (frame.arts?.[i] ?? ART_ASPECT) / ratio)
  // Each group: its members (indices) and its room.
  // Over a map, each side in its outer band, however many stand there (one alone too), the middle clear.
  const on = (side: StageSide) => [...Array(n).keys()].filter(i => sides[i] === side)
  const groups: { ids: number[]; a: number; b: number }[] = frame.map
    ? [{ ids: on('left'), a: STAGE_MARGIN, b: STAGE_BAND }, { ids: on('right'), a: 1 - STAGE_BAND, b: 1 - STAGE_MARGIN }].filter(g => g.ids.length)
    : twoSided
    ? [{ ids: [...Array(lefts).keys()], a: STAGE_MARGIN, b: 0.5 - STAGE_MIDDLE / 2 }, { ids: [...Array(n - lefts).keys()].map(i => i + lefts), a: 0.5 + STAGE_MIDDLE / 2, b: 1 - STAGE_MARGIN }]
    : [{ ids: [...Array(n).keys()], a: STAGE_MARGIN, b: 1 - STAGE_MARGIN }]
  const overflow = Math.max(0, ...groups.map(g => need(g.ids.map(i => full[i])) / (g.b - g.a)))
  const widest = Math.max(0, ...groups.flatMap(g => g.ids.map(i => full[i] / (g.b - g.a))))
  const scale = Math.min(stageScale(overflow), widest > 1 ? 1 / widest : 1)
  const xs: number[] = []
  for (const g of groups) row(g.ids.map(i => full[i] * scale), g.a, g.b).forEach((x, j) => { xs[g.ids[j]] = x })
  // The plates: one row while neighbours stand apart, else alternating between two.
  const sorted = [...xs].sort((a, b) => a - b)
  const apart = (step: number) => Math.min(Infinity, ...sorted.slice(step).map((x, i) => x - sorted[i]))
  const font = plateFontAt(frame, scale)
  const crowded = apart(1) * frame.width < PLATE_ROOM_EM * font
  const rows = crowded ? 2 : 1
  const strip = stripPx(frame, font, rows) / frame.height
  const room = crowded ? apart(2) : apart(1)
  const bottom = Math.max(10, PLATE_BOTTOM * frame.height)
  const plateH = PLATE_EM * font + PLATE_BORDER
  const middle = (n - 1) / 2
  return sides.map((side, i) => {
    const j = side === 'left' ? i : n - 1 - i
    const plateRow = crowded ? sorted.indexOf(xs[i]) % 2 : 0
    // In bands (both sides, or over a map): each faces its side's way, the inner ones over the outer ones.
    const banded = twoSided || !!frame.map
    const facing: Facing = banded ? sideFacing(side) : i === middle ? sideFacing(side) : i < middle ? 'right' : 'left'
    return {
      x: xs[i], z: i === speaking ? n + 1 : banded ? j + 1 : i + 1, side, facing, twoSided, scale,
      width: full[i] * scale, height: height1 * scale, strip,
      plateRow, plateY: (bottom + plateRow * (plateH + PLATE_ROW_GAP * font) + plateH / 2) / frame.height,
      ...(Number.isFinite(room) ? { plateRoom: room } : {}), plateFont: font,
    }
  })
}

/** A box of the window, its edges shares of the width (x) and of the height (y, down from the top). */
export interface StageRect { x0: number; y0: number; x1: number; y1: number }

/**
 * Over a map, the part of the window the stage leaves clear, where the map fits its focus (`playerMapView`): above the
 * plate strip, between the bands people stand in (`STAGE_BAND`), out to the window's edge on a side nobody stands on.
 * None while nobody is on stage.
 */
export function stageClear(spots: readonly Pick<StageSpot, 'side' | 'strip'>[]): StageRect | null {
  if (!spots.length) return null
  return {
    x0: spots.some(s => s.side === 'left') ? STAGE_BAND : 0,
    x1: spots.some(s => s.side === 'right') ? 1 - STAGE_BAND : 1,
    y0: 0,
    y1: 1 - Math.max(...spots.map(s => s.strip)),
  }
}

/** The edge an insert enters by: behind it, so it walks the way it faces. */
export const entryEdge = (spot: Pick<StageSpot, 'facing'>): StageSide => spot.facing === 'right' ? 'left' : 'right'

/** The edge an insert leaves by: the nearer one (in the middle: its side's). */
export const exitEdge = (spot: Pick<StageSpot, 'x' | 'side'>): StageSide => Math.abs(spot.x - 0.5) < 1e-6 ? spot.side : spot.x < 0.5 ? 'left' : 'right'

/**
 * Which way an insert faces as it moves to `spot` (in stage order, it walks the way it faces): entering, its resting way
 * from the start (it comes in by the edge behind it, `entryEdge`), so it never turns on arrival; shifting as others come
 * and go (`kept`: the way it faced), its way until its resting way changes: with both sides, as soon as it does (it
 * changed side, or the stage became two-sided); with one side alone, only once it stands more than `TURN_MARGIN` past
 * the middle facing away from it; leaving, toward the edge it leaves by (`exitEdge`). With reduced motion nothing slides
 * or turns: its resting way.
 */
export function insertFacing(phase: 'enter' | 'stay' | 'leave', spot: Omit<StageSpot, 'z'>, kept?: Facing, reducedMotion = false): Facing {
  if (reducedMotion || phase === 'enter') return spot.facing
  if (phase === 'leave') return exitEdge(spot)
  if (!kept || kept === spot.facing || spot.twoSided) return spot.facing
  return Math.abs(spot.x - 0.5) > TURN_MARGIN ? spot.facing : kept
}

/** What an insert shows, before its name is made player-safe. */
export interface StageArt extends KnownAs {
  name: string
  imageId?: string
  facing?: Facing
}

/** A stage key players may see: no name or record id in it, stable for the same `who`. */
export function insertKey(who: StageWho): string {
  let h = 0x811c9dc5
  for (let i = 0; i < who.length; i++) h = Math.imul(h ^ who.charCodeAt(i), 0x01000193)
  return 'i' + (h >>> 0).toString(36)
}

/**
 * The stage as players see it: each insert named as they know it (the known-as name until the reveal), with its side
 * (`sides`, the right when missing); unknown ones left out.
 */
export function playerInserts(stage: readonly StageWho[], speaking: StageWho | undefined, artOf: (who: StageWho) => StageArt | undefined,
  sides?: Record<StageWho, StageSide>): PlayerInsert[] {
  return stage.flatMap(who => {
    const art = artOf(who)
    if (!art) return []
    return [{
      key: insertKey(who), name: playerName(art),
      ...(art.imageId ? { imageId: art.imageId } : {}),
      ...(art.facing === 'left' ? { facing: 'left' as const } : {}),
      ...(who === speaking ? { speaking: true } : {}),
      ...(sideOf({ sides }, who) === 'left' ? { side: 'left' as const } : {}),
    }]
  })
}

/** An NPC's art on stage: its portrait (else its creature's art, `creature`, else either token) and its facing. */
export function npcArt(npc: Npc, creature?: { imageId?: string; tokenImageId?: string; facing?: Facing }): StageArt {
  const imageId = npc.imageId ?? creature?.imageId ?? npc.tokenImageId ?? creature?.tokenImageId
  const facing = npc.imageId ? npc.facing : creature?.imageId ? creature.facing : npc.facing
  return { name: npc.name, knownAs: npc.knownAs, nameRevealed: npc.nameRevealed, imageId, facing }
}

/** A PC's art on stage: its portrait (else its token). */
export const pcArt = (pc: PlayerCharacter): StageArt => ({ name: pc.name, imageId: pc.imageId ?? pc.tokenImageId, facing: pc.facing })

// ── The scene ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a scene is built from: the adventure's places, PCs and NPCs, and the art of encounter creatures on stage. */
export interface SceneWorld {
  locations: readonly Location[]
  pcs: readonly PlayerCharacter[]
  npcs: readonly Npc[]
  /** The connections (a map framed around the party: a way to a room is an exit too). */
  connections?: readonly Connection[]
  /** The story's events (an event shown: its banner). */
  events?: readonly Pick<StoryEvent, 'id' | 'bannerImageId'>[]
  /** An insert's art main resolved (an encounter creature's; an NPC's with its creature's art). */
  stageArt?: (who: StageWho) => StageArt | undefined
}

/** An insert's art from the world: main's resolution first, else the NPC's or PC's own. */
function artIn(world: SceneWorld) {
  return (who: StageWho): StageArt | undefined => {
    const resolved = world.stageArt?.(who)
    if (resolved) return resolved
    const [kind, id] = who.split(':')
    if (kind === 'npc') { const n = world.npcs.find(x => x.id === id); return n && npcArt(n) }
    if (kind === 'pc') { const p = world.pcs.find(x => x.id === id); return p && pcArt(p) }
    return undefined
  }
}

/**
 * What players see for a tab's state, its group at `placeId` (`playerShows`): its place's banner (never its name: it
 * may give away what is there, or be the DM's alone), or a story event's banner (its image alone), or a map (only what players may see: `playerMap`, `withPlayerAreas`), else nothing; the stage over either, each insert named as
 * players know it (never the real name before the reveal).
 */
export function sceneOfTab(player: TabPlayer | undefined, world: SceneWorld, placeId?: string, group?: { pcs: readonly string[]; blockId?: string }): SceneState {
  const scene: SceneState = { mode: 'story' }
  const shows = playerShows(player, placeId, world.locations, world.events ?? [])
  // An event's banner: its image alone (never its name, notes or id).
  const event = shows.event ? world.events?.find(e => e.id === shows.event) : undefined
  if (event?.bannerImageId) scene.backgroundImageId = event.bannerImageId
  const shown = shows.banner ? world.locations.find(l => l.id === shows.banner) : undefined
  if (shown) Object.assign(scene, { locationId: shown.id, backgroundImageId: shown.sceneImageId })
  const mapOf = shows.map ? world.locations.find(l => l.id === shows.map) : undefined
  if (mapOf) {
    scene.mapOf = { locationId: mapOf.id }
    // A map whose places or blocks have areas shows only the revealed ones' squares (@common/location-areas).
    scene.map = withPlayerAreas(playerMap(world.locations, world.pcs, mapOf), placesIn(world.locations, mapOf.id), mapOf.mapImageId ? mapOf.mapGrid : undefined, mapOf.mapBlocks ?? [])
    // Framed around the party (2026-12-02): its area and the areas it opens into, else its markers.
    if (player?.fit === 'party' && placeId && group?.pcs.length) {
      scene.map.fit = partyFit(mapOf, placesIn(world.locations, mapOf.id), world.connections ?? [], { placeId, ...(group.blockId && { blockId: group.blockId }) }, group.pcs, !!scene.map.masked)
    }
  }
  const stage = player?.stage?.length ? playerInserts(player.stage, player.speaking, artIn(world), player.sides) : []
  if (stage.length) scene.stage = stage
  return scene
}
