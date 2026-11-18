// A location's list: its encounters (a group of level variants as one row, the variant for the party's level), its
// standalone skill challenges, then its traps, on the encounter builder's rows and columns (encounter-rows.tsx): click
// selects (and previews on the right), click again deselects, double click on the name renames, x or Delete removes.
// Departures, each for a reason: an encounter's level is its frame, set in the builder (its row only shows it), and
// it has no per-monster XP or count, only its total; a trap here is a reference with no count or name of its own (the
// encounters here take it as it is). Done shows as a check, as granted treasure does: it is set where things run (combat,
// the challenge's counter, the Rewards page). Used by the location page and the map's location sidebar.

import type { Encounter, Location, TrapRef } from '@common/types'
import { challengeLevel, challengeXp, encounterFrame, isSkillChallenge } from '@common/rules/rewards'
import { groupVariants } from '@common/rules/encounter-variants'
import { useCampaignStore } from '../../stores/campaign-store'
import { Icon } from '../shared/Icon'
import { useLiveRecord, useParty } from '../treasure/treasure-data'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useChallengeFacts } from '../challenge/challenge-refs'
import { useTrapRows, trapKey } from './EncounterTraps'
import { LevelStepper, ListHeader, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell, totalCell } from './encounter-rows'

/** What is selected in a location's list: an encounter (the shown variant's id), a standalone challenge (its encounter's id), or a trap. */
export type LocationSelection = { kind: 'encounter' | 'challenge'; id: string } | { kind: 'trap'; key: string } | null

const sameSelection = (a: LocationSelection, b: LocationSelection) =>
  !!a && !!b && a.kind === b.kind && (a.kind === 'trap' ? a.key === (b as { key: string }).key : a.id === (b as { id: string }).id)

/** The location's encounters (not its standalone challenges) as groups of level variants, and its standalone challenges. */
export function useLocationEncounters(location: Location) {
  const encounters = useCampaignStore(s => s.encounters)
  const party = useParty()
  const linked = (location.encounterIds ?? []).map(id => encounters.find(e => e.id === id)).filter((e): e is Encounter => !!e)
  return {
    groups: groupVariants(linked.filter(e => !isSkillChallenge(e)), party),
    challenges: linked.filter(isSkillChallenge),
  }
}

/** Links a group of encounters here, taking them from the location they were on (an encounter has one place). */
export async function linkEncounters(location: Location, group: Encounter[], onLocation: (patch: Partial<Location>) => void) {
  const ids = new Set(group.map(e => e.id))
  const { locations } = useCampaignStore.getState()
  for (const other of locations) {
    if (other.id === location.id || !(other.encounterIds ?? []).some(id => ids.has(id))) continue
    await window.api.entity.save('location', { ...other, encounterIds: other.encounterIds!.filter(id => !ids.has(id)), updatedAt: new Date().toISOString() })
  }
  onLocation({ encounterIds: [...(location.encounterIds ?? []).filter(id => !ids.has(id)), ...group.map(e => e.id)] })
  for (const e of group) await window.api.entity.save('encounter', { ...e, locationId: location.id })
}

/** Unlinks a group of encounters (they stay in the campaign). */
export async function unlinkEncounters(location: Location, group: Encounter[], onLocation: (patch: Partial<Location>) => void) {
  const ids = new Set(group.map(e => e.id))
  onLocation({ encounterIds: (location.encounterIds ?? []).filter(id => !ids.has(id)) })
  for (const e of group) await window.api.entity.save('encounter', { ...e, locationId: undefined })
}

/** Removes a standalone challenge: its encounter goes (the challenge entry stays). */
export async function removeStandalone(location: Location, e: Encounter, onLocation: (patch: Partial<Location>) => void) {
  onLocation({ encounterIds: (location.encounterIds ?? []).filter(id => id !== e.id) })
  await window.api.entity.delete('encounter', e.id)
}

/** Removes whatever is selected (the Delete key). */
export function removeSelection(location: Location, selection: LocationSelection, onLocation: (patch: Partial<Location>) => void) {
  if (!selection) return
  const encounters = useCampaignStore.getState().encounters
  if (selection.kind === 'trap') {
    const traps = (location.traps ?? []).filter(t => trapKey(t) !== selection.key)
    onLocation({ traps: traps.length ? traps : undefined })
  } else if (selection.kind === 'challenge') {
    const e = encounters.find(x => x.id === selection.id)
    if (e) void removeStandalone(location, e, onLocation)
  } else {
    const party = { level: undefined, size: 0 }
    const linked = (location.encounterIds ?? []).map(id => encounters.find(e => e.id === id)).filter((e): e is Encounter => !!e && !isSkillChallenge(e))
    const group = groupVariants(linked, party).find(g => g.variants.some(v => v.id === selection.id))
    if (group) void unlinkEncounters(location, group.variants, onLocation)
  }
}

const doneMark = (done: boolean | undefined, what: string) => done
  ? <span className="location-row-done" title={`The party has ${what}`} style={{ color: 'var(--muted)', display: 'inline-flex' }}><Icon name="check" label="Done" /></span>
  : null

export function LocationRows({ location, onLocation, selection, onSelect, empty }: {
  location: Location
  onLocation: (patch: Partial<Location>) => void
  selection: LocationSelection
  onSelect: (s: LocationSelection) => void
  /** What the empty list says. */
  empty: string
}) {
  const { groups, challenges } = useLocationEncounters(location)
  const party = useParty()
  const xp = useEncounterXp()
  const traps = location.traps ?? []
  const trapRows = useTrapRows(traps.map(r => ({ ...r, count: 1 })))
  const select = (s: LocationSelection) => onSelect(sameSelection(selection, s) ? null : s)
  const has = groups.length + challenges.length + traps.length > 0
  return <>
    {has && <ListHeader labels={['Name', 'Lvl', 'Kind', 'XP', '×', 'Total']} />}
    <div className="striped-rows location-rows" style={{ borderTop: has ? 'none' : '1px solid var(--sb-separator)' }}>
      {!has && <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>{empty}</div>}
      {groups.map(({ shown, variants }) => {
        const s = { kind: 'encounter' as const, id: shown.id }
        const level = encounterFrame(shown, party.level)
        return (
          <ListRow key={shown.id} className="location-encounter-row" selected={sameSelection(selection, s)} onSelect={() => select(s)}>
            <RowCells>
              <RowName name={shown.name} suffix={variants.length > 1 ? `· ${variants.length} levels` : undefined}
                onRename={name => { if (name) for (const v of variants) void window.api.entity.save('encounter', { ...v, name, updatedAt: new Date().toISOString() }) }} />
              <PlainNumber value={level} title={shown.level != null ? `Planned for party level ${shown.level} (open it to change)` : 'At the party\'s level now'} />
              <span style={kindCell}>Encounter</span>
              <span />
              <span />
              <span style={totalCell}>{xp[shown.id] != null ? xp[shown.id].toLocaleString('en-US') : ''}</span>
              <span style={controlsCell}>
                {doneMark(shown.done, 'overcome this encounter')}
                <RemoveButton label={variants.length > 1 ? 'Unlink the encounter and its level variants (they stay in the campaign)' : 'Unlink the encounter (it stays in the campaign)'}
                  onClick={() => { void unlinkEncounters(location, variants, onLocation); if (sameSelection(selection, s)) onSelect(null) }} />
              </span>
            </RowCells>
          </ListRow>
        )
      })}
      {challenges.map(e => <ChallengeRow key={e.id} encounter={e} partyLevel={party.level} selected={sameSelection(selection, { kind: 'challenge', id: e.id })}
        onSelect={() => select({ kind: 'challenge', id: e.id })}
        onRemove={() => { void removeStandalone(location, e, onLocation); if (sameSelection(selection, { kind: 'challenge', id: e.id })) onSelect(null) }} />)}
      {traps.map((ref: TrapRef) => {
        const key = trapKey(ref)
        const info = trapRows.find(r => r.key === key)
        const s = { kind: 'trap' as const, key }
        return (
          <ListRow key={key} className="location-trap-row" selected={sameSelection(selection, s)} onSelect={() => select(s)}
            title="Its encounters here take it into their combat, hidden">
            <RowCells>
              <RowName name={info?.name ?? 'Loading…'} />
              <PlainNumber value={info?.level} />
              <span style={kindCell} title={info ? `${info.kind}${info.role ? ' (' + info.role.toLowerCase() + ')' : ''}` : ''}>{info?.kind}</span>
              <span style={mutedCell}>{info?.xp.toLocaleString('en-US')}</span>
              <span />
              <span style={totalCell}>{info?.xp.toLocaleString('en-US')}</span>
              <span style={controlsCell}>
                <RemoveButton label="Remove from this location" onClick={() => {
                  const rest = traps.filter(t => trapKey(t) !== key)
                  onLocation({ traps: rest.length ? rest : undefined })
                  if (sameSelection(selection, s)) onSelect(null)
                }} />
              </span>
            </RowCells>
          </ListRow>
        )
      })}
    </div>
  </>
}

/**
 * A standalone challenge as the builder's challenge row: its name is its encounter's (what the Rewards page lists), its
 * level steps as there, its count is its complexity.
 */
function ChallengeRow({ encounter, partyLevel, selected, onSelect, onRemove }: {
  encounter: Encounter
  partyLevel: number | undefined
  selected: boolean
  onSelect: () => void
  onRemove: () => void
}) {
  const [e, update] = useLiveRecord(encounter, 'encounter')
  const facts = useChallengeFacts()
  const row = e.challenges![0]
  const f = facts(row)
  const frame = encounterFrame(e, partyLevel)
  const level = challengeLevel(row, f, frame)
  const base = challengeLevel({ ...row, level: undefined }, f, frame)
  const name = f === undefined ? 'Loading…' : f === null ? 'This skill challenge no longer exists' : e.name || f.name
  return (
    <ListRow className="location-challenge-row" selected={selected} onSelect={onSelect}>
      <RowCells>
        <RowName name={name} renamed={!!f && !!e.name && e.name !== f.name} original={e.name || f?.name}
          onRename={f ? (n => update({ name: n ?? f.name })) : undefined} />
        <LevelStepper level={level} adjusted={level !== base} canDown={level > 1} canUp={level < 30}
          title={level !== base ? `Its level here; ${base} without it` : f?.level == null ? 'It follows the party\'s level' : 'Its own level'}
          onStep={d => { const next = Math.max(1, Math.min(30, level + d)); update({ challenges: [{ ...row, level: next === base ? undefined : next }, ...e.challenges!.slice(1)] }) }} />
        <span style={kindCell} title="Skill challenge">Challenge</span>
        <span style={mutedCell}>{f ? challengeXp(level, 1).toLocaleString('en-US') : ''}</span>
        <PlainNumber value={f?.complexity} title={f ? `Complexity ${f.complexity}: worth ${f.complexity} monsters of its level` : undefined} />
        <span style={totalCell}>{f ? challengeXp(level, f.complexity).toLocaleString('en-US') : ''}</span>
        <span style={controlsCell}>
          {doneMark(e.done, 'completed this challenge')}
          <RemoveButton label="Remove this skill challenge from the location (the entry stays)" onClick={onRemove} />
        </span>
      </RowCells>
    </ListRow>
  )
}
