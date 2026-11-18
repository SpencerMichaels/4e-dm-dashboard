// A location's page: a place to read and run at the table, not a builder. A banner (its background image with the name
// over it, or a plain name bar without one), then under it, like the encounter builder: at the left its description and
// what is here (the places inside it, location-places.tsx, whose path of places holding it shows in the banner; its
// encounter, location-rows.tsx, at most one and named after the location; its traps; its treasure), at the right the detail pane, the stat block of the selected row. Edit (the pencil, or e) brings the selector tabs
// under the detail pane (Encounters, Traps, Skill challenges, Items) and the remove buttons, and makes its text editable
// (the description, and the name by double click); double click in a tab adds. The map's location sidebar shows the
// same view, compact, in one column.

import { useEffect, useRef, useState } from 'react'
import type { Location, Treasure } from '@common/types'
import { generateId } from '@common/utils/id'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { useImage } from '../../hooks/use-image'
import { Icon } from '../shared/Icon'
import { NotesEditor } from '../entities/NotesEditor'
import { useRecordList } from '../compendium/RecordList'
import { CHALLENGE_KIND, ITEM_KIND, TRAP_KIND } from '../compendium/record-kinds'
import { useGlossary } from '../compendium/use-glossary'
import { Dnd4eCreatureViewer } from '../creature/Dnd4eCreatureViewer'
import { kitViewCreature } from '../creature/kit-view'
import { createTreasure, gp, levelTreasure, useParty, usePlaces } from '../treasure/treasure-data'
import { useItemFacts } from '../treasure/item-refs'
import { treasureShare } from '@common/rules/treasure'
import { useCampaignStore } from '../../stores/campaign-store'
import { ItemPreview, RecordSelector, SelectorTabs, challengeRefOf, itemRefOf, recordPick, trapRefOf, type SelectorPick, type SelectorTab } from './EncounterSelectors'
import { TrapPreview, trapKey } from './EncounterTraps'
import { TreasureList, usePlaceTreasure } from './LocationTreasure'
import { ChallengePreview, createChallenge } from './SkillChallenges'
import { LocationTraps, SectionHeader, addChallengeHere, attachEncounter, type LocationDetail } from './location-rows'
import { EncounterPickPreview, EncounterSection, EncounterSelector, useUnplacedEncounters } from './location-encounters'
import { LocationAdds, LocationPath, LocationPlaces } from './location-places'
import '../creature/statblock.css'

const TABS: { key: SelectorTab; label: string }[] = [
  { key: 'encounters', label: 'Encounters' }, { key: 'traps', label: 'Traps' }, { key: 'challenges', label: 'Skill challenges' }, { key: 'items', label: 'Items' },
]

/** Sends the location to the Player window: its background and name. */
export function showLocation(location: Location) {
  void window.api.scene.set({ mode: 'story', locationId: location.id, backgroundImageId: location.sceneImageId, title: location.name })
}

export function LocationEditor({ locationId }: { locationId?: string }) {
  const [location, setLocation] = useState<Location | null>(null)
  // The latest version, so a patch made after an await lands on what the page shows now.
  const latest = useRef<Location | null>(null)
  const show = (l: Location) => { latest.current = l; setLocation(l) }
  useEffect(() => {
    if (locationId) {
      window.api.entity.get('location', locationId).then((l: any) => show(l))
    } else {
      const now = new Date().toISOString()
      show({ id: generateId(), name: 'New Location', description: '', tags: [], createdAt: now, updatedAt: now })
    }
  }, [locationId])
  if (!location) return <div style={{ color: 'var(--muted)' }}>Loading...</div>
  const save = (patch: Partial<Location>) => {
    const next = { ...latest.current!, ...patch, updatedAt: new Date().toISOString() }
    show(next)
    window.api.entity.save('location', next)
  }
  return <LocationPage location={location} onLocation={save} />
}

function LocationPage({ location, onLocation }: { location: Location; onLocation: (patch: Partial<Location>) => void }) {
  const [editing, setEditing] = useState(false)
  useHotkeys([{ key: 'e', handler: () => setEditing(e => !e) }])
  return (
    // The banner stays put, reaching the window's edges (the main area neither pads nor scrolls this page,
    // AppShell.module.css); what is under it scrolls, and an image banner shrinks as it does. Editing never moves the
    // banner (or the Edit button just clicked, first after the name) or anything under it: the image icons come in after
    // Edit, and the selector tabs under the detail pane.
    <div className="location-page" style={{ height: '100%', padding: 'var(--space-6) var(--space-6) 0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <LocationView location={location} onLocation={onLocation} editing={editing} page
          edit={<button className="sb-icon-btn location-edit" onClick={() => setEditing(e => !e)} aria-pressed={editing} aria-label="Edit"
            title={editing ? 'Done editing (e)' : 'Edit: add encounters, traps, skill challenges and treasure (e)'}><Icon name="pencil" /></button>} />
    </div>
  )
}

const COLLAPSED_KEY = 'location-sections-collapsed'
type Section = 'encounter' | 'traps' | 'treasure' | 'places' | 'events'

/** Which of the page's sections are collapsed (from their headers); remembered in this window, a convenience. */
function useCollapsedSections(): [Section[], (s: Section) => void] {
  const [collapsed, setCollapsed] = useState<Section[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
  })
  const toggle = (s: Section) => setCollapsed(c => {
    const next = c.includes(s) ? c.filter(x => x !== s) : [...c, s]
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)) } catch { /* not remembered */ }
    return next
  })
  return [collapsed, toggle]
}

/**
 * The location as read at the table: banner, description, then its encounter, traps and treasure. `edit` (the page's
 * Edit) goes first after the name, `actions` after the banner's own icons (the sidebars' open, close or delete).
 * `compact`: the sidebars' lower banner.
 * `page`: the location page, laid out like the encounter builder: at the left the description and what is here (each
 * section collapsible from its header), scrolling under the banner; at
 * the right the detail pane, the stat block of the selected row, and while editing the selector tabs under it, their
 * picks shown in it too. Nothing at the left moves when editing.
 */
export function LocationView({ location, onLocation, editing, edit, actions, compact, renameOnOpen, page }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  editing: boolean
  edit?: React.ReactNode
  actions?: React.ReactNode
  compact?: boolean
  /** Start with the name being typed (a new map pin's location). */
  renameOnOpen?: boolean
  page?: boolean
}) {
  const treasure = usePlaceTreasure({ locationId: location.id })
  const party = useParty()
  const [treasureId, setTreasureId] = useState<string | null>(null)
  const [detail, setDetail] = useState<LocationDetail | null>(null)
  const [collapsed, toggle] = useCollapsedSections()
  // A place or event just made from the add row: its name is typed first.
  const [newId, setNewId] = useState<string | null>(null)
  // Another location shows nothing selected; leaving edit mode drops what a tab picked.
  useEffect(() => setDetail(null), [location.id])
  useEffect(() => { if (!editing) setDetail(d => d && (d.kind === 'pick' || d.kind === 'encounter') ? null : d) }, [editing])
  // While editing, the selector list under the detail pane (its tab); a row selected at the left closes it, so its stat
  // block has the whole column, and a tab opens it again (editing again opens the last one).
  const [tab, setTab] = useState<SelectorTab | null>('encounters')
  const lastTab = useRef<SelectorTab>('encounters')
  const openTab = (t: SelectorTab) => { lastTab.current = t; setTab(t) }
  useEffect(() => { if (editing) setTab(lastTab.current) }, [editing])
  const selectHere = (d: LocationDetail | null) => { setDetail(d); if (d) setTab(null) }
  const hasTraps = !!location.traps?.length
  // On the page, the column under the banner, whose scrolling shrinks it.
  const content = useRef<HTMLDivElement>(null)
  const banner = <LocationBanner location={location} onLocation={onLocation} edit={edit} actions={actions} height={compact ? 120 : 180} bleed={compact ? 'var(--space-2)' : 'var(--space-6)'}
    editing={editing} renameOnOpen={renameOnOpen} scroller={page ? content : undefined} />
  if (!page) return (
    <div className="location-view" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      {banner}
      <div className="location-content" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
        <Description location={location} onLocation={onLocation} editing={editing} />
        <div style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <LocationPlaces location={location} editing={editing} newId={newId} />
          <LocationPlaces location={location} kind="event" editing={editing} newId={newId} />
          <LocationAdds location={location} onNew={setNewId} />
          <EncounterSection location={location} editing={editing} />
          {hasTraps && (
            <div className="stat-block-4e location-traps-section" style={{ fontSize: 12, lineHeight: 1.5 }}>
              <SectionHeader title="Traps" />
              <LocationTraps location={location} onLocation={onLocation} editing={editing} />
            </div>
          )}
          {treasure.length > 0 && (
            <div className="stat-block-4e location-treasure-list" style={{ fontSize: 12, lineHeight: 1.5 }}>
              <SectionHeader title="Treasure" />
              <TreasureList place={{ locationId: location.id }} selectedId={treasureId} onSelect={setTreasureId} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
  const selectTreasure = (id: string | null) => {
    const t = id ? treasure.find(x => x.id === id) : undefined
    selectHere(t ? (t.item ? { key: `treasure:${t.id}`, kind: 'item', ref: t.item } : { key: `treasure:${t.id}`, kind: 'money' }) : null)
  }
  const selectedTreasure = detail?.key.startsWith('treasure:') ? detail.key.slice('treasure:'.length) : null
  return (
    <div className="location-view" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', flex: 1, minHeight: 0 }}>
      {banner}
      <div className="location-body" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 'var(--space-3)', paddingBottom: 'var(--space-6)' }}>
        <div className="location-main" style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          {/* Room for its scrollbar always, so a growing list doesn't shift it. */}
          <div ref={content} className="location-content" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', scrollbarGutter: 'stable', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <Description location={location} onLocation={onLocation} editing={editing} page />
            <LocationPlaces location={location} editing={editing} collapsed={collapsed.includes('places')} onToggle={() => toggle('places')} newId={newId} />
            <LocationPlaces location={location} kind="event" editing={editing} collapsed={collapsed.includes('events')} onToggle={() => toggle('events')} newId={newId} />
            <LocationAdds location={location} onNew={setNewId} />
            <EncounterSection location={location} editing={editing} collapsed={collapsed.includes('encounter')} onToggle={() => toggle('encounter')}
              selectedKey={detail?.key} onSelect={selectHere} />
            {/* Only once it has a trap, even while editing (traps are added from the Traps tab). */}
            {hasTraps && (
              <div className="stat-block-4e location-traps-section" style={{ fontSize: 12, lineHeight: 1.5, flexShrink: 0 }}>
                <SectionHeader title="Traps" collapsed={collapsed.includes('traps')} onToggle={() => toggle('traps')} />
                {!collapsed.includes('traps') && <LocationTraps location={location} onLocation={onLocation} editing={editing} selectedKey={detail?.key} onSelect={selectHere} />}
              </div>
            )}
            {(treasure.length > 0 || editing) && (
              <div className="stat-block-4e location-treasure-list" style={{ fontSize: 12, lineHeight: 1.5, flexShrink: 0 }}>
                <SectionHeader title="Treasure" collapsed={collapsed.includes('treasure')} onToggle={() => toggle('treasure')}>
                  {/* While editing, currency is added here (items come from the Items tab). */}
                  {editing && <button className="btn btn-sm location-add-currency" onClick={e => { e.stopPropagation(); void createTreasure(party.level ?? 1, { money: { text: '', gp: 0 }, locationId: location.id }) }}
                    title="Add coins, gems, or art objects (double-click its row to describe it)">+ Currency</button>}
                </SectionHeader>
                <TreasureSummary locationId={location.id} />
                {!collapsed.includes('treasure') && <TreasureList place={{ locationId: location.id }} selectedId={selectedTreasure} onSelect={selectTreasure}
                  empty="Add items from the Items tab, or + Currency" />}
              </div>
            )}
          </div>
        </div>
        {/* While editing, the selector list (as tall as it is, up to half) and its tabs go under the detail pane. */}
        <div className="location-side" style={{ flex: '1 1 360px', minWidth: 280, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div className="stat-block-4e location-detail" style={{ flex: '1 1 0', minHeight: 0, overflow: 'auto', fontSize: 12 }}>
            <DetailPane detail={detail} />
          </div>
          {editing && <LocationSelectors location={location} onLocation={onLocation} detail={detail} onDetail={setDetail} tab={tab} onTab={openTab} />}
        </div>
      </div>
    </div>
  )
}

/**
 * The Treasure section's subheader (kept when it is collapsed, like the encounter's): the treasure budget of the party's
 * level, as the Rewards page counts it (its plan: DMG parcels, RC rolls, or the DMG budget when free), and this
 * location's part of it: its treasure planned for that level, magic items and currency as `treasureShare` counts them
 * (consumables and items at or below the level count as currency, at their price). Treasure here planned for other
 * levels is left out, and counted after.
 */
function TreasureSummary({ locationId }: { locationId: string }) {
  const party = useParty()
  const treasures = useCampaignStore(s => s.treasures)
  const levelPlans = useCampaignStore(s => s.levelPlans)
  const itemFacts = useItemFacts()
  const { placeOf, frameOf } = usePlaces()
  const level = party.level
  if (level == null) return null
  const facts = (t: Treasure) => t.item ? itemFacts(t.item) : undefined
  const { budget } = levelTreasure(level, levelPlans, treasures, party.size, facts, t => !!placeOf(t), frameOf)
  const here = treasures.filter(t => t.locationId === locationId)
  const atLevel = here.filter(t => frameOf(t) === level)
  const shares = atLevel.map(t => treasureShare(t, facts(t), level))
  const items = shares.filter(x => x.item).length
  const gold = shares.reduce((sum, x) => sum + x.gp, 0)
  const pct = (n: number, of: number) => of > 0 ? ` (${Math.round(n / of * 100)}%)` : ''
  const others = here.length - atLevel.length
  return (
    <div className="sb-subheader location-treasure-summary" style={{ gap: 8 }}>
      <span>Level {level}: {budget.items} magic {budget.items === 1 ? 'item' : 'items'}, {gp(budget.gp)}</span>
      <span style={{ whiteSpace: 'nowrap' }}>
        Here: {items} magic {items === 1 ? 'item' : 'items'}{pct(items, budget.items)}, {gp(gold)}{pct(gold, budget.gp)}
        {others > 0 && ` · +${others} for other levels`}
      </span>
    </div>
  )
}

/** The page's detail pane: the selected row's stat block, or a quiet line when there is none (or it is money). */
function DetailPane({ detail }: { detail: LocationDetail | null }) {
  const { tooltip } = useGlossary()
  if (!detail || detail.kind === 'money') return (
    <div className="location-detail-empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--muted)', fontStyle: 'italic', padding: 'var(--space-4)', textAlign: 'center' }}>
      Select a row to see it here
    </div>
  )
  switch (detail.kind) {
    case 'trap': return <TrapPreview row={detail.ref} />
    case 'creature': return <Dnd4eCreatureViewer creature={kitViewCreature(detail.preview.monster, detail.preview.attribution, { id: 'selected', name: detail.name })}
      tooltip={tooltip} compendiumId={detail.compendiumId} />
    case 'challenge': return <ChallengePreview challenge={detail.ref} level={detail.level} />
    case 'item': return <ItemPreview item={detail.ref} />
    case 'encounter': return <EncounterPickPreview encounter={detail.encounter} />
    case 'pick': {
      const p = detail.pick
      return p.kind === 'trap' ? <TrapPreview row={p.ref} /> : p.kind === 'challenge' ? <ChallengePreview challenge={p.ref} /> : <ItemPreview item={p.ref} />
    }
  }
}

// An image banner scrolled down to this height or less is a bar: a dark overlay with the name and its icons on one line.
const BANNER_BAR = 64
// The least an image banner shrinks to as the page scrolls.
const BANNER_MIN = 32

/**
 * How much an image banner of `height` has shrunk as `scroller` (the column under it) scrolled: as much as it scrolled,
 * down to BANNER_MIN, and back as it scrolls up. The scroller grows by what the banner gives up, which takes as much off
 * how far it can scroll; so the banner gives up at most half the overflow it had at full height, and the bottom of the
 * column is still reached at a scroll position that keeps the banner where it is (no shrinking and growing back there).
 * With no overflow nothing changes. The overflow is measured against the banner's height as laid out, so it holds while
 * a render is pending; content that changes size is caught up on the next scroll (the browser clamps one gone too far).
 */
function useScrollShrink(banner: React.RefObject<HTMLDivElement | null>, scroller: React.RefObject<HTMLDivElement | null> | undefined, height: number, active: boolean): number {
  const [shrink, setShrink] = useState(0)
  useEffect(() => {
    const el = scroller?.current
    if (!el || !active) { setShrink(0); return }
    const update = () => {
      const given = banner.current ? height - banner.current.getBoundingClientRect().height : 0
      const overflow = el.scrollHeight - el.clientHeight + given
      setShrink(Math.max(0, Math.min(Math.round(el.scrollTop), height - BANNER_MIN, Math.floor(overflow / 2))))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    return () => el.removeEventListener('scroll', update)
  }, [scroller, height, active])
  return shrink
}

/**
 * The banner: the background image (also the Player window's) about 180px tall with the name over a dark gradient at
 * its bottom left, or a plain name bar without one. Double click the name to rename (while editing). Its icons, same
 * size, right after the name: `edit` first (so it never moves as the others come and go), Show to players, while
 * editing set or replace the image and remove it, then `actions`. With a `scroller`, an image banner shrinks as that
 * column scrolls (useScrollShrink), a bar from BANNER_BAR down; its width never changes.
 */
function LocationBanner({ location, onLocation, edit, actions, height, renameOnOpen, bleed, editing, scroller }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  edit?: React.ReactNode
  actions?: React.ReactNode
  height: number
  renameOnOpen?: boolean
  /** Renaming (double click on the name) and the image icons only while editing; a new map pin's location opens renaming anyway. */
  editing?: boolean
  /** The padding around the banner, which an image banner cancels to reach the edges (left, top, right). */
  bleed: string
  /** The scrolling column under the banner (the page's), whose scroll shrinks an image banner. */
  scroller?: React.RefObject<HTMLDivElement | null>
}) {
  const url = useImage(location.sceneImageId)
  const ref = useRef<HTMLDivElement>(null)
  const shrink = useScrollShrink(ref, scroller, height, !!url)
  const [renaming, setRenaming] = useState<string | null>(renameOnOpen ? location.name : null)
  const commit = () => { if (renaming !== null && renaming.trim() && renaming.trim() !== location.name) onLocation({ name: renaming.trim() }); setRenaming(null) }
  const pickImage = async () => { const id = await window.api.image.importDialog(); if (id) onLocation({ sceneImageId: id }) }
  const name = renaming !== null
    ? <input autoFocus className="ghost sb-name" value={renaming} aria-label="Location name" onChange={e => setRenaming(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setRenaming(null) }}
      style={{ color: 'inherit', font: 'inherit', width: 'auto', fieldSizing: 'content', minWidth: '6ch' } as React.CSSProperties} />
    : <span className="sb-name location-name" title={editing ? 'Double-click to rename' : undefined} onDoubleClick={editing ? () => setRenaming(location.name) : undefined}
        style={url ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } : undefined}>{location.name || 'Unnamed location'}</span>
  // An event says so before its name.
  const eventMark = location.event && <span className="location-event-mark" title="An event: something that happens in the place holding it" style={{ display: 'inline-flex', flexShrink: 0 }}><Icon name="zap" label="Event" /></span>
  const icons = (
    <span className="sb-header-actions" style={url ? { margin: 0, flexShrink: 0, fontFamily: 'var(--font-ui)', textShadow: 'none', filter: 'drop-shadow(0 1px 2px var(--overlay))' } : undefined}>
      {edit}
      <button className="sb-icon-btn" onClick={() => showLocation(location)} aria-label="Show to players"
        title="Show this location on the Player window (its background and name)"><Icon name="eye" /></button>
      {editing && <button className="sb-icon-btn" onClick={() => void pickImage()} aria-label={url ? 'Replace the image' : 'Set an image'}
        title={url ? 'Replace the background image (the banner and the Player window\'s)' : 'Set a background image (the banner and the Player window\'s)'}><Icon name="image" /></button>}
      {editing && location.sceneImageId && <button className="sb-icon-btn" onClick={() => onLocation({ sceneImageId: undefined })} aria-label="Remove the image"
        title="Remove the background image"><Icon name="image-off" /></button>}
      {actions}
    </span>
  )
  if (!url) return (
    <div className="stat-block-4e location-banner" style={{ flexShrink: 0 }}>
      <div className="sb-header" style={{ gap: 6 }}><LocationPath location={location} style={{ opacity: 0.75 }} />{eventMark}{name}{icons}</div>
    </div>
  )
  const shown = height - shrink
  const bar = shown <= BANNER_BAR
  return (
    <div ref={ref} className="stat-block-4e location-banner" style={{ position: 'relative', flexShrink: 0, height: shown, overflow: 'hidden', margin: `calc(-1 * ${bleed}) calc(-1 * ${bleed}) 0`, border: 'none', borderRadius: 0, background: `center / cover no-repeat url("${url}")` }}>
      <div style={{ position: 'absolute', inset: 0, background: bar ? 'var(--overlay)' : 'linear-gradient(to bottom, transparent 40%, var(--overlay))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: bar ? 0 : 8, top: bar ? 0 : undefined, display: 'flex', alignItems: bar ? 'center' : 'flex-start', color: 'var(--on-dark)', fontFamily: 'var(--font-display)', fontSize: bar ? 'var(--font-size-lg)' : 'var(--font-size-2xl)', fontWeight: 600, textShadow: '0 1px 3px var(--overlay)', whiteSpace: 'nowrap', overflow: 'hidden', flexDirection: bar ? 'row' : 'column', gap: bar ? 6 : 0, justifyContent: bar ? undefined : 'flex-end' }}>
        <LocationPath location={location} style={{ flexWrap: 'nowrap' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%' }}>{eventMark}{name}{icons}</span>
      </div>
    </div>
  )
}

/**
 * What the place is and notes about what is there: prose under the banner (Markdown, shown formatted; `@` links an
 * entity), growing with its text, with no outline at all (click and type). Edited only in edit mode; read only
 * otherwise, where an empty one says so (and keeps its column, so what is here doesn't stretch across the page). On the
 * page it sits over what is here, and while read only stops at about a dozen lines, scrolling inside, so a long
 * description doesn't push the encounter out of view.
 */
function Description({ location, onLocation, editing, page }: { location: Location; onLocation: (patch: Partial<Location>) => void; editing: boolean; page?: boolean }) {
  const column: React.CSSProperties = page
    ? { flexShrink: 0, padding: 'var(--space-2)', ...(!editing && { maxHeight: '16em', overflowY: 'auto' }) }
    : { flex: '1 1 360px', minWidth: 0, padding: 'var(--space-2)' }
  if (!editing && !location.description.trim()) return (
    <div className="location-notes location-notes-empty" style={{ ...column, color: 'var(--muted)', fontStyle: 'italic' }}>This location has no description.</div>
  )
  return (
    <NotesEditor value={location.description} onChange={description => onLocation({ description })} editable={editing} label="Description"
      placeholder="Describe the place, and note what is here. @ links a location, an encounter, a creature…"
      className="location-notes" style={column} />
  )
}

/**
 * Edit mode's selector lists, under the detail pane: as tall as the list, up to 40% of the column (it scrolls past).
 * Its tabs sit at the right of the list's count line: Encounters (the location's encounter), Traps, Skill challenges
 * (into its encounter), Items (its treasure); a tab clicked shows its first row in the detail pane. Click shows a row
 * there; double click adds it. Closed (a row at the left selected), only the tabs show, and none is selected.
 */
function LocationSelectors({ location, onLocation, detail, onDetail, tab, onTab }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  detail: LocationDetail | null
  onDetail: (d: LocationDetail | null) => void
  /** The open list's tab, or null (closed: only the tabs show). */
  tab: SelectorTab | null
  onTab: (t: SelectorTab) => void
}) {
  const party = useParty()
  const pick = detail?.kind === 'pick' ? detail.pick : null
  const onPick = (p: SelectorPick) => onDetail({ key: `pick:${p.key}`, kind: 'pick', pick: p })
  const trapList = useRecordList(TRAP_KIND)
  const itemList = useRecordList(ITEM_KIND)
  const challengeList = useRecordList(CHALLENGE_KIND)
  const addTrap = (ref: ReturnType<typeof trapRefOf>) => {
    const traps = location.traps ?? []
    if (!traps.some(t => trapKey(t) === trapKey(ref))) onLocation({ traps: [...traps, ref] })
  }
  // A tab clicked shows its list's first row in the detail pane (once the list has its rows), or nothing for an empty list.
  const unplaced = useUnplacedEncounters()
  const [pickFirst, setPickFirst] = useState(false)
  useEffect(() => {
    if (!pickFirst || !tab) return
    if (tab === 'encounters') {
      const g = unplaced[0]
      onDetail(g ? { key: `pick-encounter:${g.id}`, kind: 'encounter', encounter: g } : null)
    } else {
      const [kind, list] = tab === 'traps' ? ['trap' as const, trapList] : tab === 'challenges' ? ['challenge' as const, challengeList] : ['item' as const, itemList]
      if (list.published === null) return
      if (list.rows[0]) onPick(recordPick(kind, list.rows[0])); else onDetail(null)
    }
    setPickFirst(false)
  }, [pickFirst, tab, unplaced, trapList, challengeList, itemList])
  const tabs = <SelectorTabs tab={tab} onTab={t => { onTab(t); setPickFirst(true) }} tabs={TABS} label="Add to the location" style={{ marginBottom: 0 }} />
  if (!tab) return (
    <div className="encounter-selectors location-selectors" style={{ flexShrink: 0, display: 'flex', justifyContent: 'flex-end' }}>{tabs}</div>
  )
  const list: React.CSSProperties = { flex: '0 1 auto' }
  return (
    <div className="encounter-selectors location-selectors" style={{ flex: '0 1 auto', maxHeight: '40%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {tab === 'encounters'
        ? <EncounterSelector pickId={detail?.kind === 'encounter' ? detail.encounter.id : null} footer={tabs} style={list}
            onPick={e => onDetail({ key: `pick-encounter:${e.id}`, kind: 'encounter', encounter: e })} onAdd={e => void attachEncounter(location, e)} />
        : tab === 'traps'
          ? <RecordSelector kind="trap" list={trapList} pick={pick} onPick={onPick} onAdd={r => addTrap(trapRefOf(r))} footer={tabs} style={list} />
        : tab === 'challenges'
          ? <RecordSelector kind="challenge" list={challengeList} pick={pick} onPick={onPick} footer={tabs} style={list}
              onAdd={r => void addChallengeHere(location, challengeRefOf(r))}
              headerExtra={<button className="btn btn-sm" title="A new skill challenge in this campaign, in this location's encounter (it follows the party's level; edit it where it shows)"
                onClick={async () => { const c = await createChallenge(); await addChallengeHere(location, { challengeId: c.challengeId }) }}>New</button>} />
          : <RecordSelector kind="item" list={itemList} pick={pick} onPick={onPick} footer={tabs} style={list}
              onAdd={r => void createTreasure(party.level ?? 1, { item: itemRefOf(r), locationId: location.id })} />}
    </div>
  )
}
