// A location's page: a place to read and run at the table, not a builder. A banner (its background image with the name
// over it, or a plain name bar without one), its description, then what is here: its encounter (location-rows.tsx; at
// most one, named after the location), its traps and its treasure. Edit (the pencil, or e) brings the selector tabs in
// a column beside the page (Encounters, Traps, Skill challenges, Items) and the remove buttons; double click in a tab
// adds. The map's location sidebar shows the same view, compact.

import { useEffect, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { generateId } from '@common/utils/id'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { useImage } from '../../hooks/use-image'
import { Icon } from '../shared/Icon'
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
    // The page scrolls in the main area like any other; editing adds the selectors as a column at its side, held in view.
    <div className="location-page" style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <LocationView location={location} onLocation={onLocation} editing={editing}
          actions={<button className="sb-icon-btn location-edit" onClick={() => setEditing(e => !e)} aria-pressed={editing} aria-label="Edit"
            title={editing ? 'Done editing (e)' : 'Edit: add encounters, traps, skill challenges and treasure (e)'}><Icon name="pencil" /></button>} />
      </div>
      {editing && <LocationSelectors location={location} onLocation={onLocation} />}
    </div>
  )
}

/**
 * The location as read at the table: banner, description, then its encounter, traps and treasure. `actions` go after
 * the banner's own icons (the page's Edit; the sidebar's open and close). `compact`: the map sidebar's lower banner.
 */
export function LocationView({ location, onLocation, editing, actions, compact, renameOnOpen }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  editing: boolean
  actions?: React.ReactNode
  compact?: boolean
  /** Start with the name being typed (a new map pin's location). */
  renameOnOpen?: boolean
}) {
  const treasure = usePlaceTreasure({ locationId: location.id })
  const [treasureId, setTreasureId] = useState<string | null>(null)
  const hasTraps = !!location.traps?.length
  return (
    <div className="location-view" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <LocationBanner location={location} onLocation={onLocation} actions={actions} height={compact ? 120 : 180} renameOnOpen={renameOnOpen} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
        <Description location={location} onLocation={onLocation} />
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
    </div>
  )
}

/**
 * The banner: the background image (also the Player window's) about 180px tall with the name over a dark gradient at
 * its bottom left, or a plain name bar without one. Double click the name to rename. Its icons, same size, in the
 * corner: Show to players, set or replace the image, remove it, then `actions`.
 */
function LocationBanner({ location, onLocation, actions, height, renameOnOpen }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  actions?: React.ReactNode
  height: number
  renameOnOpen?: boolean
}) {
  const url = useImage(location.sceneImageId)
  const [renaming, setRenaming] = useState<string | null>(renameOnOpen ? location.name : null)
  const commit = () => { if (renaming !== null && renaming.trim() && renaming.trim() !== location.name) onLocation({ name: renaming.trim() }); setRenaming(null) }
  const pickImage = async () => { const id = await window.api.image.importDialog(); if (id) onLocation({ sceneImageId: id }) }
  const name = renaming !== null
    ? <input autoFocus className="ghost sb-name" value={renaming} aria-label="Location name" onChange={e => setRenaming(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setRenaming(null) }}
      style={{ color: 'inherit', font: 'inherit', width: 'auto', fieldSizing: 'content', minWidth: '6ch' } as React.CSSProperties} />
    : <span className="sb-name location-name" title="Double-click to rename" onDoubleClick={() => setRenaming(location.name)}>{location.name || 'Unnamed location'}</span>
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
    <div className="stat-block-4e location-banner" style={{ position: 'relative', height, overflow: 'hidden', background: `center / cover no-repeat url("${url}")` }}>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, transparent 40%, var(--overlay))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: 6, right: 6, color: 'var(--on-dark)', filter: 'drop-shadow(0 1px 2px var(--overlay))' }}>{icons}</div>
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 8, color: 'var(--on-dark)', fontFamily: 'var(--font-display)', fontSize: 'var(--font-size-2xl)', fontWeight: 600, textShadow: '0 1px 3px var(--overlay)' }}>
        {name}
      </div>
    </div>
  )
}

/** What the place is and notes about what is there: prose under the banner. */
function Description({ location, onLocation }: { location: Location; onLocation: (patch: Partial<Location>) => void }) {
  return (
    <textarea className="ghost location-notes" value={location.description} onChange={e => onLocation({ description: e.target.value })}
      placeholder="Describe the place, and note what is here…" aria-label="Description"
      style={{ flex: '1 1 360px', minWidth: 0, minHeight: '12em', resize: 'vertical', padding: 'var(--space-2)', fontSize: 'var(--font-size-md, 1rem)', lineHeight: 1.6, color: 'inherit', fieldSizing: 'content' } as React.CSSProperties} />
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
