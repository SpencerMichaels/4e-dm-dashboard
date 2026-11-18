// A location's page, laid out like the encounter builder: on the left its card (the name and Show to players in the
// stat block header, one list of what is here on the builder's rows: encounters, standalone skill challenges, traps;
// the player-screen background in the footer) over selector tabs (Encounters, Traps, Skill challenges, Items) that
// add to it; on the right a preview of what is picked, or the location's notes when nothing is. Items is treasure
// mode: the list shows the location's treasure. Part planning, part the at-table reference: a standalone challenge
// runs in its preview (its counter and Done), and an encounter's preview can start its combat.

import { useEffect, useRef, useState } from 'react'
import type { Encounter, Location } from '@common/types'
import { generateId } from '@common/utils/id'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { useCampaignActions } from '../../hooks/use-campaign'
import { Icon } from '../shared/Icon'
import { BackgroundImagePicker } from '../shared/BackgroundImagePicker'
import { useRecordList } from '../compendium/RecordList'
import { CHALLENGE_KIND, ITEM_KIND, TRAP_KIND } from '../compendium/record-kinds'
import { createTreasure, deleteTreasure, useParty } from '../treasure/treasure-data'
import { ItemPreview, RecordSelector, SelectorTabs, challengeRefOf, itemRefOf, trapRefOf, type SelectorPick, type SelectorTab } from './EncounterSelectors'
import { TrapPreview, trapKey } from './EncounterTraps'
import { TreasureList, usePlaceTreasure } from './EncounterTreasure'
import { ChallengePreview, StandaloneChallenge, createChallenge, placeChallenge } from './SkillChallenges'
import { LocationRows, linkEncounters, removeSelection, useLocationEncounters, type LocationSelection } from './location-rows'
import { EncounterSelector, EncounterSummary } from './location-encounters'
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
  // The latest version, so a patch made after an await (linking a new encounter) lands on what the page shows now.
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

/** What the preview shows: a row of the list, a treasure (treasure mode), or an entry picked in a selector tab. */
type Pick = SelectorPick | { kind: 'encounter'; variants: Encounter[] }

function LocationPage({ location, onLocation }: { location: Location; onLocation: (patch: Partial<Location>) => void }) {
  const party = useParty()
  const { createEncounter } = useCampaignActions()
  const [tab, setTab] = useState<SelectorTab>('encounters')
  const treasureMode = tab === 'items'
  const [selection, setSelection] = useState<LocationSelection>(null)
  const [treasureId, setTreasureId] = useState<string | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const treasure = usePlaceTreasure({ locationId: location.id }).find(t => t.id === treasureId)
  const trapList = useRecordList(TRAP_KIND)
  const itemList = useRecordList(ITEM_KIND)
  const challengeList = useRecordList(CHALLENGE_KIND)

  // One thing previews at a time: a row, a treasure, or a selector's pick.
  const select = (s: LocationSelection) => { setSelection(s); if (s) setPick(null) }
  const selectTreasure = (id: string | null) => { setTreasureId(id); if (id) setPick(null) }
  const pickFromSelector = (p: Pick) => { setPick(p); setSelection(null); setTreasureId(null) }

  const removeSelected = () => {
    if (treasureMode) {
      if (treasureId) { void deleteTreasure(treasureId); setTreasureId(null) }
      return
    }
    removeSelection(location, selection, onLocation)
    setSelection(null)
  }
  useHotkeys([
    { key: 'Delete', handler: removeSelected },
    { key: 'Backspace', handler: removeSelected },
  ])

  const addTrap = (ref: ReturnType<typeof trapRefOf>) => {
    const traps = location.traps ?? []
    if (!traps.some(t => trapKey(t) === trapKey(ref))) onLocation({ traps: [...traps, ref] })
  }
  const newEncounter = async () => {
    const e = await createEncounter('New Encounter')
    await linkEncounters(location, [e], onLocation)
    select({ kind: 'encounter', id: e.id })
  }
  const addChallenge = async (ref: Parameters<typeof placeChallenge>[1], name: string) => {
    const e = await placeChallenge(location, ref, name, onLocation)
    select({ kind: 'challenge', id: e.id })
  }

  const preview = (() => {
    if (pick) {
      if (pick.kind === 'encounter') return <EncounterSummary key={pick.variants[0].id} variants={pick.variants} />
      if (pick.kind === 'trap') return <TrapPreview row={pick.ref} />
      if (pick.kind === 'challenge') return <ChallengePreview challenge={pick.ref} level={party.level} />
      return <ItemPreview item={pick.ref} />
    }
    if (treasureMode) return treasure?.item ? <ItemPreview item={treasure.item} /> : <Notes location={location} onLocation={onLocation} />
    return <LocationPreview location={location} onLocation={onLocation} selection={selection} />
  })()

  return (
    <div className="location-page" style={{ height: 'calc(100vh - var(--header-height) - 2 * var(--space-6))', display: 'flex', gap: 'var(--space-3)' }}>
      {/* ─── Left column: the location (top) + the selectors (bottom), each half, so neither moves ─── */}
      <div style={{ flex: '1 1 360px', minWidth: 280, display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minHeight: 0 }}>
        <div className="stat-block-4e location-card" style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12, lineHeight: 1.5 }}>
          <div className="sb-header" style={{ gap: 6 }}>
            <input className="ghost sb-name" value={location.name} onChange={e => onLocation({ name: e.target.value })} placeholder="Location Name" aria-label="Location name"
              style={{ color: 'inherit', width: 'auto', fieldSizing: 'content' } as React.CSSProperties} />
            <span className="sb-header-actions">
              <button className="sb-icon-btn" onClick={() => showLocation(location)} aria-label="Show to players"
                title="Show this location on the Player window (its background and name)"><Icon name="eye" /></button>
            </span>
          </div>
          <div className="location-body" style={{ flex: 1, minHeight: 0, overflowX: 'hidden', overflowY: 'auto' }}>
            {treasureMode
              ? <div className="location-treasure-list"><TreasureList place={{ locationId: location.id }} selectedId={treasureId} onSelect={selectTreasure} /></div>
              : <LocationRows location={location} onLocation={onLocation} selection={selection} onSelect={select}
                empty="Add encounters, traps, and skill challenges from the tabs below" />}
          </div>
          <div style={{
            padding: '4px var(--space-2)', borderTop: '1px solid var(--sb-separator)',
            display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexShrink: 0, fontSize: 'var(--font-size-xs)',
          }}>
            <BackgroundImagePicker imageId={location.sceneImageId} onChange={id => onLocation({ sceneImageId: id })} />
          </div>
        </div>

        <div className="encounter-selectors location-selectors" style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', minHeight: 0 }}>
          <SelectorTabs tab={tab} onTab={setTab} tabs={TABS} label="Add to the location" />
          {tab === 'encounters'
            ? <EncounterSelector locationId={location.id} pickId={pick?.kind === 'encounter' ? pick.variants[0].id : null}
                onPick={variants => pickFromSelector({ kind: 'encounter', variants })}
                onAdd={variants => { void linkEncounters(location, variants, onLocation); setPick(null); select({ kind: 'encounter', id: variants[0].id }) }}
                onNew={() => void newEncounter()} />
            : tab === 'traps'
              ? <RecordSelector kind="trap" list={trapList} pick={pick?.kind === 'encounter' ? null : pick} onPick={pickFromSelector} onAdd={r => addTrap(trapRefOf(r))} />
            : tab === 'challenges'
              ? <RecordSelector kind="challenge" list={challengeList} pick={pick?.kind === 'encounter' ? null : pick} onPick={pickFromSelector}
                  onAdd={r => void addChallenge(challengeRefOf(r), r.name)}
                  headerExtra={<button className="btn btn-sm" title="A new skill challenge in this campaign, standing on its own here (it follows the party's level; edit it in its preview)"
                    onClick={async () => { const c = await createChallenge(); await addChallenge({ challengeId: c.challengeId }, c.content.name) }}>New</button>} />
              // Items: treasure placed here, which the list above shows on this tab.
              : <RecordSelector kind="item" list={itemList} pick={pick?.kind === 'encounter' ? null : pick} onPick={pickFromSelector}
                  onAdd={r => void createTreasure(party.level ?? 1, { item: itemRefOf(r), locationId: location.id })}
                  headerExtra={<button className="btn btn-sm" onClick={() => void createTreasure(party.level ?? 1, { money: { text: '', gp: 0 }, locationId: location.id })}
                    title="Add coins, gems, or art objects (double-click its row to describe it)">+ Money</button>} />}
        </div>
      </div>

      {/* ─── Right column: preview ─── */}
      <div className="stat-block-4e location-preview" style={{ flex: '1 1 320px', minWidth: 280, overflow: 'auto', minHeight: 0, fontSize: 12, display: 'flex', flexDirection: 'column' }}>
        {preview}
      </div>
    </div>
  )
}

/** The selected row's preview (an encounter's summary, a standalone challenge where it runs, a trap), or the notes. */
export function LocationPreview({ location, onLocation, selection }: { location: Location; onLocation: (patch: Partial<Location>) => void; selection: LocationSelection }) {
  const { groups, challenges } = useLocationEncounters(location)
  if (selection?.kind === 'encounter') {
    const group = groups.find(g => g.variants.some(v => v.id === selection.id))
    if (group) return <EncounterSummary key={group.shown.id} variants={group.variants} />
  } else if (selection?.kind === 'challenge') {
    const e = challenges.find(x => x.id === selection.id)
    if (e) return <StandaloneChallenge key={e.id} encounter={e} />
  } else if (selection?.kind === 'trap') {
    const ref = (location.traps ?? []).find(t => trapKey(t) === selection.key)
    if (ref) return <TrapPreview row={ref} />
  }
  return <Notes location={location} onLocation={onLocation} />
}

/** The location's notes: the preview pane when nothing is picked. */
export function Notes({ location, onLocation }: { location: Location; onLocation: (patch: Partial<Location>) => void }) {
  return (
    <textarea className="ghost location-notes" value={location.description} onChange={e => onLocation({ description: e.target.value })}
      placeholder="Notes about this location…" aria-label="Notes"
      style={{ flex: 1, width: '100%', minHeight: 120, resize: 'none', padding: 'var(--space-2)', fontSize: 'var(--font-size-sm)', color: 'inherit' }} />
  )
}
