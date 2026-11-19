// A location's encounter and traps. By the books' convention a location has at most one encounter (a fight, a skill
// challenge, or both): the one whose `locationId` is the location (derived, not listed on the
// location). It shows the location's name (encounter-name.ts) and keeps its own, never overwritten. Its traps are its
// own, apart from the encounter's (its encounters take them into combat, hidden). Used by the location page's right pane (location-pane.tsx).

import { useState } from 'react'
import type { Encounter, EncounterChallenge, EncounterRowPreview, EncounterTrap, ItemRef, Location, TrapRef } from '@common/types'
import { encounterPart } from '@common/story'
import { generateId } from '@common/utils/id'
import { useAdventureStore } from '../../stores/adventure-store'
import { TrapPreview, useTrapRows, trapKey } from './EncounterTraps'
import { useTrapMissing } from '../trap/trap-refs'
import { missingName } from '../shared/missing'
import { Icon } from '../shared/Icon'
import { withChallenge } from './SkillChallenges'
import type { SelectorPick } from './EncounterSelectors'
import { ListHeader, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell } from './encounter-rows'

const now = () => new Date().toISOString()

/**
 * What the location page's detail pane (at its right) shows: a row of what is here (a creature, trap or skill challenge
 * of its encounter, one of its traps, its treasure), or what a selector tab has picked. `key` marks the selected row.
 */
export type LocationDetail = { key: string } & (
  | { kind: 'trap'; ref: TrapRef | EncounterTrap }
  | { kind: 'creature'; preview: EncounterRowPreview; name: string; compendiumId?: string }
  | { kind: 'challenge'; ref: EncounterChallenge; level?: number }
  | { kind: 'item'; ref: ItemRef }
  | { kind: 'money' }
  | { kind: 'pick'; pick: SelectorPick }
  | { kind: 'encounter'; encounter: Encounter }
)

/**
 * A section's header on the location page (its encounter, traps, treasure): its title, then `children` (icons, its
 * level); with `onToggle`, a click anywhere on it (but its icons) collapses or expands the section, a chevron first.
 */
export function SectionHeader({ title, titleNode, collapsed, onToggle, children }: {
  title: string
  /** In place of the title (an encounter's name, edited in place); `title` still labels its chevron. */
  titleNode?: React.ReactNode
  collapsed?: boolean
  onToggle?: () => void
  children?: React.ReactNode
}) {
  return (
    <div className="sb-header location-section-header" onClick={onToggle} style={{ gap: 6, ...(onToggle && { cursor: 'pointer', userSelect: 'none' }) }}>
      {/* No handler of its own: its click (or Enter) reaches the header's. */}
      {onToggle && <button className="sb-icon-btn location-section-toggle" aria-expanded={!collapsed} aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}><Icon name={collapsed ? 'chevron-right' : 'chevron-down'} /></button>}
      {titleNode ?? <span className="sb-name">{title}</span>}
      {children}
    </div>
  )
}

/** The location's encounter, or null. */
export function useLocationEncounter(locationId: string): Encounter | null {
  return useAdventureStore(s => s.encounters.find(e => e.locationId === locationId)) ?? null
}

/** A story event's encounter, or null (none for an empty id). */
export function useEventEncounter(eventId: string): Encounter | null {
  return useAdventureStore(s => eventId ? s.encounters.find(e => e.eventId === eventId) : undefined) ?? null
}

const encountersAt = (locationId: string) => useAdventureStore.getState().encounters.filter(e => e.locationId === locationId)

/** Makes `encounter` the location's encounter (shown with its name; the encounter keeps its own); the one it replaces stays in the adventure, unlinked. */
export async function attachEncounter(location: Location, encounter: Encounter) {
  for (const e of encountersAt(location.id)) if (e.id !== encounter.id) await window.api.entity.save('encounter', unlinked(e, location) as unknown as Record<string, unknown>)
  await window.api.entity.save('encounter', { ...encounter, locationId: location.id, updatedAt: now() })
}

/**
 * An encounter taken off its location, keeping what it was called (one without a name of its own takes the location's)
 * and its Part (the location's, which it took).
 */
const unlinked = (e: Encounter, location: Location | undefined): Encounter => {
  const locations = useAdventureStore.getState().locations
  return { ...e, locationId: undefined, partId: encounterPart(e, locations), name: e.name?.trim() || location?.name || '', updatedAt: now() }
}

/** Unlinks the location's encounter (it stays in the adventure). */
export async function detachEncounter(locationId: string) {
  const location = useAdventureStore.getState().locations.find(l => l.id === locationId)
  for (const e of encountersAt(locationId)) await window.api.entity.save('encounter', unlinked(e, location) as unknown as Record<string, unknown>)
}

/** A new encounter here, unnamed (so called after the location), planned at the location's Part's level. */
export async function createLocationEncounter(location: Location, patch: Partial<Encounter> = {}): Promise<Encounter> {
  const e: Encounter = { id: generateId(), name: '', creatures: [], tags: [], locationId: location.id, createdAt: now(), updatedAt: now(), ...patch }
  await window.api.entity.save('encounter', e as unknown as Record<string, unknown>)
  return e
}

/** Adds a skill challenge to the location's encounter, or makes an encounter of it. */
export async function addChallengeHere(location: Location, ref: EncounterChallenge) {
  const here = encountersAt(location.id)
  if (!here.length) { await createLocationEncounter(location, { challenges: [ref] }); return }
  for (const e of here) await window.api.entity.save('encounter', { ...e, challenges: withChallenge(e.challenges ?? [], ref), updatedAt: now() })
}

/**
 * The location's traps on the encounter builder's rows (name, level, kind, XP): click selects it for the page's detail
 * pane (`onSelect`; without one, its stat block opens under it), click again deselects; while
 * editing, x removes it. A trap here has no count or name of its own (its encounters take it as it is).
 */
export function LocationTraps({ location, onLocation, editing, selectedKey, onSelect }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  editing: boolean
  selectedKey?: string | null
  onSelect?: (detail: LocationDetail | null) => void
}) {
  const traps = location.traps ?? []
  const rows = useTrapRows(traps.map(r => ({ ...r, count: 1 })))
  const missing = useTrapMissing()
  const [open, setOpen] = useState<string | null>(null)
  if (!traps.length) return null
  return <>
    <ListHeader labels={['Name', 'Lvl', 'Kind', 'XP', '', '']} />
    <div className="striped-rows location-traps" style={{ borderTop: 'none' }}>
      {traps.map((ref: TrapRef) => {
        const key = trapKey(ref)
        const info = rows.find(r => r.key === key)
        const detailKey = `here:trap:${key}`
        const selected = onSelect ? selectedKey === detailKey : open === key
        const select = () => onSelect ? onSelect(selected ? null : { key: detailKey, kind: 'trap', ref }) : setOpen(selected ? null : key)
        return (
          <div key={key}>
            <ListRow className="location-trap-row" selected={selected} onSelect={select}
              title="Its encounter here takes it into combat, hidden">
              <RowCells>
                <RowName name={info?.name ?? (missing(ref) ? missingName('trap', ref) : 'Loading…')} />
                <PlainNumber value={info?.level} />
                <span style={kindCell} title={info ? `${info.kind}${info.role ? ' (' + info.role.toLowerCase() + ')' : ''}` : ''}>{info?.kind}</span>
                <span style={mutedCell}>{info?.xp.toLocaleString('en-US')}</span>
                <span />
                <span />
                <span style={controlsCell}>
                  {editing && <RemoveButton label="Remove from this location" onClick={() => {
                    const rest = traps.filter(t => trapKey(t) !== key)
                    onLocation({ traps: rest.length ? rest : undefined })
                    if (selected) onSelect?.(null)
                  }} />}
                </span>
              </RowCells>
            </ListRow>
            {selected && !onSelect && <div className="location-trap" onClick={e => e.stopPropagation()}><TrapPreview row={ref} /></div>}
          </div>
        )
      })}
    </div>
  </>
}
