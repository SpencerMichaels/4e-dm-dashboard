// A location's page: a place to read and run at the table, not a builder. A banner (its background image with the name
// over it, or a plain name bar without one), its description, then what is here: its encounter (location-rows.tsx; at
// most one, named after the location), its traps and its treasure. Edit (the pencil, or e) brings the selector tabs in
// a column beside the page (Encounters, Traps, Skill challenges, Items) and the remove buttons, and makes its text
// editable (the description, and the name by double click); double click in a tab adds. The map's location sidebar
// shows the same view, compact.

import { useEffect, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { generateId } from '@common/utils/id'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { useImage } from '../../hooks/use-image'
import { Icon } from '../shared/Icon'
import { NotesEditor } from '../entities/NotesEditor'
import { useRecordList } from '../compendium/RecordList'
import { CHALLENGE_KIND, ITEM_KIND, TRAP_KIND } from '../compendium/record-kinds'
import { createTreasure, useParty } from '../treasure/treasure-data'
import { RecordSelector, SelectorTabs, challengeRefOf, itemRefOf, trapRefOf, type SelectorPick, type SelectorTab } from './EncounterSelectors'
import { trapKey } from './EncounterTraps'
import { TreasureList, usePlaceTreasure } from './EncounterTreasure'
import { createChallenge } from './SkillChallenges'
import { LocationTraps, addChallengeHere, attachEncounter, renameLocationEncounter } from './location-rows'
import { EncounterSection, EncounterSelector } from './location-encounters'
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
    // Its encounter is named after it.
    if (patch.name !== undefined) void renameLocationEncounter(next.id, next.name)
  }
  return <LocationPage location={location} onLocation={save} />
}

function LocationPage({ location, onLocation }: { location: Location; onLocation: (patch: Partial<Location>) => void }) {
  const [editing, setEditing] = useState(false)
  useHotkeys([{ key: 'e', handler: () => setEditing(e => !e) }])
  return (
    // The page scrolls in the main area like any other. Editing never moves the banner (or the Edit button just
    // clicked): an image banner shrinks to a thin bar, and the selectors come in as a column beside what is under it.
    <div className="location-page">
      <LocationView location={location} onLocation={onLocation} editing={editing}
        side={editing && <LocationSelectors location={location} onLocation={onLocation} />}
          actions={<button className="sb-icon-btn location-edit" onClick={() => setEditing(e => !e)} aria-pressed={editing} aria-label="Edit"
            title={editing ? 'Done editing (e)' : 'Edit: add encounters, traps, skill challenges and treasure (e)'}><Icon name="pencil" /></button>} />
    </div>
  )
}

/**
 * The location as read at the table: banner, description, then its encounter, traps and treasure. `actions` go after
 * the banner's own icons (the page's Edit; the sidebar's open and close). `compact`: the map sidebar's lower banner.
 * `side`: a column beside everything under the banner (the page's selectors while editing); the banner keeps its width.
 */
export function LocationView({ location, onLocation, editing, actions, compact, renameOnOpen, side }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  editing: boolean
  actions?: React.ReactNode
  compact?: boolean
  /** Start with the name being typed (a new map pin's location). */
  renameOnOpen?: boolean
  side?: React.ReactNode
}) {
  const treasure = usePlaceTreasure({ locationId: location.id })
  const [treasureId, setTreasureId] = useState<string | null>(null)
  const hasTraps = !!location.traps?.length
  return (
    <div className="location-view" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <LocationBanner location={location} onLocation={onLocation} actions={actions} height={compact ? 120 : 180} bleed={compact ? 'var(--space-2)' : 'var(--space-6)'} editing={editing} thin={editing} renameOnOpen={renameOnOpen} />
      <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
        <Description location={location} onLocation={onLocation} editing={editing} />
        <div style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <EncounterSection location={location} editing={editing} />
          {(hasTraps || editing) && (
            <div className="stat-block-4e location-traps-section" style={{ fontSize: 12, lineHeight: 1.5 }}>
              <div className="sb-header"><span className="sb-name">Traps</span></div>
              {hasTraps ? <LocationTraps location={location} onLocation={onLocation} editing={editing} />
                : <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>Add traps and hazards from the Traps tab</div>}
            </div>
          )}
          {(treasure.length > 0 || editing) && (
            <div className="stat-block-4e location-treasure-list" style={{ fontSize: 12, lineHeight: 1.5 }}>
              <div className="sb-header"><span className="sb-name">Treasure</span></div>
              <TreasureList place={{ locationId: location.id }} selectedId={treasureId} onSelect={setTreasureId}
                empty="Add items from the Items tab, or + Money" />
            </div>
          )}
        </div>
      </div>
      {side}
      </div>
    </div>
  )
}

/**
 * The banner: the background image (also the Player window's) about 180px tall with the name over a dark gradient at
 * its bottom left, or a plain name bar without one. Double click the name to rename. Its icons, same size, in the
 * corner: Show to players, set or replace the image, remove it, then `actions`. `thin`: an image banner shrinks to a
 * bar its icons' height, the name beside them; its width and its icons' place never change.
 */
function LocationBanner({ location, onLocation, actions, height, renameOnOpen, thin, bleed, editing }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  actions?: React.ReactNode
  height: number
  renameOnOpen?: boolean
  /** Shrunk to a thin bar (while editing): the same width, its icons where they were. */
  thin?: boolean
  /** Renaming (double click on the name) only while editing; a new map pin's location opens renaming anyway. */
  editing?: boolean
  /** The padding around the banner, which an image banner cancels to reach the edges (left, top, right). */
  bleed: string
}) {
  const url = useImage(location.sceneImageId)
  const [renaming, setRenaming] = useState<string | null>(renameOnOpen ? location.name : null)
  const commit = () => { if (renaming !== null && renaming.trim() && renaming.trim() !== location.name) onLocation({ name: renaming.trim() }); setRenaming(null) }
  const pickImage = async () => { const id = await window.api.image.importDialog(); if (id) onLocation({ sceneImageId: id }) }
  const name = renaming !== null
    ? <input autoFocus className="ghost sb-name" value={renaming} aria-label="Location name" onChange={e => setRenaming(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setRenaming(null) }}
      style={{ color: 'inherit', font: 'inherit', width: 'auto', fieldSizing: 'content', minWidth: '6ch' } as React.CSSProperties} />
    : <span className="sb-name location-name" title={editing ? 'Double-click to rename' : undefined} onDoubleClick={editing ? () => setRenaming(location.name) : undefined}>{location.name || 'Unnamed location'}</span>
  const icons = (
    <span className="sb-header-actions" style={url ? { margin: 0 } : undefined}>
      <button className="sb-icon-btn" onClick={() => showLocation(location)} aria-label="Show to players"
        title="Show this location on the Player window (its background and name)"><Icon name="eye" /></button>
      <button className="sb-icon-btn" onClick={() => void pickImage()} aria-label={url ? 'Replace the image' : 'Set an image'}
        title={url ? 'Replace the background image (the banner and the Player window\'s)' : 'Set a background image (the banner and the Player window\'s)'}><Icon name="image" /></button>
      {location.sceneImageId && <button className="sb-icon-btn" onClick={() => onLocation({ sceneImageId: undefined })} aria-label="Remove the image"
        title="Remove the background image"><Icon name="image-off" /></button>}
      {actions}
    </span>
  )
  if (!url) return (
    <div className="stat-block-4e location-banner">
      <div className="sb-header" style={{ gap: 6 }}>{name}{icons}</div>
    </div>
  )
  return (
    <div className="stat-block-4e location-banner" style={{ position: 'relative', height: thin ? 32 : height, overflow: 'hidden', margin: `calc(-1 * ${bleed}) calc(-1 * ${bleed}) 0`, border: 'none', borderRadius: 0, background: `center / cover no-repeat url("${url}")`, transition: 'height 150ms ease' }}>
      <div style={{ position: 'absolute', inset: 0, background: thin ? 'var(--overlay)' : 'linear-gradient(to bottom, transparent 40%, var(--overlay))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: 6, right: 6, color: 'var(--on-dark)', filter: 'drop-shadow(0 1px 2px var(--overlay))' }}>{icons}</div>
      <div style={{ position: 'absolute', left: 12, right: thin ? 140 : 12, bottom: thin ? 0 : 8, top: thin ? 0 : undefined, display: 'flex', alignItems: thin ? 'center' : undefined, color: 'var(--on-dark)', fontFamily: 'var(--font-display)', fontSize: thin ? 'var(--font-size-lg)' : 'var(--font-size-2xl)', fontWeight: 600, textShadow: '0 1px 3px var(--overlay)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
        {name}
      </div>
    </div>
  )
}

/**
 * What the place is and notes about what is there: prose under the banner (Markdown, shown formatted; `@` links an
 * entity), growing with its text, with no outline at all (click and type). Edited only in edit mode; read only
 * otherwise, where an empty one says so (and keeps its column, so what is here doesn't stretch across the page).
 */
function Description({ location, onLocation, editing }: { location: Location; onLocation: (patch: Partial<Location>) => void; editing: boolean }) {
  const column: React.CSSProperties = { flex: '1 1 360px', minWidth: 0, padding: 'var(--space-2)' }
  if (!editing && !location.description.trim()) return (
    <div className="location-notes location-notes-empty" style={{ ...column, color: 'var(--muted)', fontStyle: 'italic' }}>This location has no description.</div>
  )
  return (
    <NotesEditor value={location.description} onChange={description => onLocation({ description })} editable={editing} label="Description"
      placeholder="Describe the place, and note what is here. @ links a location, an encounter, a creature…"
      className="location-notes" style={{ ...column, minHeight: editing ? '12em' : undefined }} />
  )
}

/** Edit mode's selector tabs: Encounters (the location's encounter), Traps, Skill challenges (into its encounter), Items (its treasure). */
function LocationSelectors({ location, onLocation }: { location: Location; onLocation: (patch: Partial<Location>) => void }) {
  const party = useParty()
  const [tab, setTab] = useState<SelectorTab>('encounters')
  const [pick, setPick] = useState<SelectorPick | null>(null)
  const [encounterPick, setEncounterPick] = useState<string | null>(null)
  const trapList = useRecordList(TRAP_KIND)
  const itemList = useRecordList(ITEM_KIND)
  const challengeList = useRecordList(CHALLENGE_KIND)
  const addTrap = (ref: ReturnType<typeof trapRefOf>) => {
    const traps = location.traps ?? []
    if (!traps.some(t => trapKey(t) === trapKey(ref))) onLocation({ traps: [...traps, ref] })
  }
  return (
    <div className="encounter-selectors location-selectors" style={{
      flex: '0 0 540px', position: 'sticky', top: 0, height: 'calc(100vh - var(--header-height) - 2 * var(--space-6))',
      display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minHeight: 0,
    }}>
      <SelectorTabs tab={tab} onTab={setTab} tabs={TABS} label="Add to the location" />
      {tab === 'encounters'
        ? <EncounterSelector locationId={location.id} pickId={encounterPick} onPick={g => setEncounterPick(g[0].id)} onAdd={g => void attachEncounter(location, g)} />
        : tab === 'traps'
          ? <RecordSelector kind="trap" list={trapList} pick={pick} onPick={setPick} onAdd={r => addTrap(trapRefOf(r))} />
        : tab === 'challenges'
          ? <RecordSelector kind="challenge" list={challengeList} pick={pick} onPick={setPick}
              onAdd={r => void addChallengeHere(location, challengeRefOf(r))}
              headerExtra={<button className="btn btn-sm" title="A new skill challenge in this campaign, in this location's encounter (it follows the party's level; edit it where it shows)"
                onClick={async () => { const c = await createChallenge(); await addChallengeHere(location, { challengeId: c.challengeId }) }}>New</button>} />
          : <RecordSelector kind="item" list={itemList} pick={pick} onPick={setPick}
              onAdd={r => void createTreasure(party.level ?? 1, { item: itemRefOf(r), locationId: location.id })}
              headerExtra={<button className="btn btn-sm" onClick={() => void createTreasure(party.level ?? 1, { money: { text: '', gp: 0 }, locationId: location.id })}
                title="Add coins, gems, or art objects (double-click its row to describe it)">+ Money</button>} />}
    </div>
  )
}
