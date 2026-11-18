// A location's encounter and traps. By the books' convention a location has at most one encounter (a fight, a skill
// challenge, or both, with its level variants): the one whose `locationId` is the location (derived, not listed on the
// location). It is named after the location, and renaming the location renames it. Its traps are its own, apart from
// the encounter's (its encounters take them into combat, hidden). Used by the location page and the map's sidebar.

import { useState } from 'react'
import type { Encounter, EncounterChallenge, Location, TrapRef } from '@common/types'
import { groupVariants } from '@common/rules/encounter-variants'
import { isActivePc, partyLevel } from '@common/rules/party'
import { generateId } from '@common/utils/id'
import { useCampaignStore } from '../../stores/campaign-store'
import { useParty } from '../treasure/treasure-data'
import { TrapPreview, useTrapRows, trapKey } from './EncounterTraps'
import { useTrapMissing } from '../trap/trap-refs'
import { missingName } from '../shared/missing'
import { withChallenge } from './SkillChallenges'
import { ListHeader, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell } from './encounter-rows'

const now = () => new Date().toISOString()

/** The location's encounter: its variant for the party's level and all its variants, or null. */
export function useLocationEncounter(locationId: string): { shown: Encounter; variants: Encounter[] } | null {
  const encounters = useCampaignStore(s => s.encounters)
  const party = useParty()
  return groupVariants(encounters.filter(e => e.locationId === locationId), party)[0] ?? null
}

const encountersAt = (locationId: string) => useCampaignStore.getState().encounters.filter(e => e.locationId === locationId)

/** Renames the location's encounter (all its variants) after the location. */
export async function renameLocationEncounter(locationId: string, name: string) {
  for (const e of encountersAt(locationId)) if (e.name !== name) await window.api.entity.save('encounter', { ...e, name, updatedAt: now() })
}

/** Makes `group` the location's encounter (named after it), taking it from where it was; the one it replaces stays in the campaign. */
export async function attachEncounter(location: Location, group: Encounter[]) {
  const ids = new Set(group.map(e => e.id))
  for (const e of encountersAt(location.id)) if (!ids.has(e.id)) await window.api.entity.save('encounter', { ...e, locationId: undefined, updatedAt: now() })
  for (const e of group) await window.api.entity.save('encounter', { ...e, locationId: location.id, name: location.name, updatedAt: now() })
}

/** Unlinks the location's encounter (it stays in the campaign). */
export async function detachEncounter(locationId: string) {
  for (const e of encountersAt(locationId)) await window.api.entity.save('encounter', { ...e, locationId: undefined, updatedAt: now() })
}

/** A new encounter here, named after the location and planned for the active party now. */
export async function createLocationEncounter(location: Location, patch: Partial<Encounter> = {}): Promise<Encounter> {
  const pcs = useCampaignStore.getState().playerCharacters
  const e: Encounter = { id: generateId(), name: location.name, creatures: [], tags: [], locationId: location.id, createdAt: now(), updatedAt: now(), ...patch }
  const level = partyLevel(pcs)
  if (level != null) e.level = level
  const active = pcs.filter(isActivePc).length
  if (active) e.partySize = active
  await window.api.entity.save('encounter', e as unknown as Record<string, unknown>)
  return e
}

/** Adds a skill challenge to the location's encounter (each of its variants), or makes an encounter of it. */
export async function addChallengeHere(location: Location, ref: EncounterChallenge) {
  const here = encountersAt(location.id)
  if (!here.length) { await createLocationEncounter(location, { challenges: [ref] }); return }
  for (const e of here) await window.api.entity.save('encounter', { ...e, challenges: withChallenge(e.challenges ?? [], ref), updatedAt: now() })
}

/**
 * The location's traps on the encounter builder's rows (name, level, kind, XP): click opens its stat block under it,
 * click again closes it; while editing, x removes it. A trap here has no count or name of its own (its encounters take
 * it as it is).
 */
export function LocationTraps({ location, onLocation, editing }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  editing: boolean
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
        const selected = open === key
        return (
          <div key={key}>
            <ListRow className="location-trap-row" selected={selected} onSelect={() => setOpen(selected ? null : key)}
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
                  }} />}
                </span>
              </RowCells>
            </ListRow>
            {selected && <div className="location-trap" onClick={e => e.stopPropagation()}><TrapPreview row={ref} /></div>}
          </div>
        )
      })}
    </div>
  </>
}
