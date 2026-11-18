// Skill challenges in encounters (RC p. 157: standing on their own as a noncombat encounter, or part of a combat
// one), by reference to challenge entries (campaign, Shared, published). In the encounter builder each is one
// line like a creature row (level here, complexity, XP), its statblock in the right pane; they're added from the
// builder's Skill challenges tab. A standalone one sits on a location ("a skill challenge to cross the bridge in
// B6") and is stored as an encounter holding only it, so it has a level, variants, treasure, XP on the Rewards
// page and a done flag like any encounter. While one runs, ChallengeCounter counts its successes and failures: in
// the location page's preview pane (the at-table reference) or in the combat strip. The builder only builds.

import { useState } from 'react'
import type { SkillChallenge } from '@kit'
import type { ChallengeRecord, Encounter, EncounterChallenge, Location } from '@common/types'
import { challengeLevel, challengeOutcome, challengeSuccesses, challengeXp, CHALLENGE_FAILURES, isSkillChallenge, recordChallengeCheck, type ChallengeProgress } from '@common/rules/rewards'
import { newRecord } from '@common/campaign-records'
import { scaffold } from '@common/authoring/core'
import { generateId } from '@common/utils/id'
import { isActivePc, partyLevel } from '@common/rules/party'
import { useCampaignStore } from '../../stores/campaign-store'
import { useUiStore } from '../../stores/ui-store'
import { WarningIcon } from './level-warnings'
import { ListRow, LevelStepper, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell, totalCell } from './encounter-rows'
import { useLiveRecord, useParty } from '../treasure/treasure-data'
import { ChallengeStatblock } from '../challenge/ChallengeStatblock'
import { challengeKey, useChallenge, useChallengeFacts } from '../challenge/challenge-refs'
import { askGrant } from '../treasure/grant'

const small = { fontSize: 'var(--font-size-xs)' }
const now = () => new Date().toISOString()

/** A new skill challenge entry in the open campaign (following the party's level), saved; returns its row reference. */
export async function createChallenge(name = 'New Skill Challenge'): Promise<{ challengeId: string; content: SkillChallenge }> {
  const id = generateId()
  const record = newRecord(id, scaffold('challenge', name) as SkillChallenge, now())
  await window.api.entity.save('challenge', record as unknown as Record<string, unknown>)
  return { challengeId: id, content: record.content }
}

/** The encounter's rows with one more challenge (a challenge appears once; adding it again does nothing). */
export function withChallenge(rows: EncounterChallenge[], ref: EncounterChallenge): EncounterChallenge[] {
  return rows.some(r => challengeKey(r) === challengeKey(ref)) ? rows : [...rows, ref]
}

/**
 * Skill challenge rows in the encounter's list, after its creatures and traps, on the creature rows' semantics
 * (encounter-rows.tsx): click selects (its statblock on the right), double click renames, chevrons step its level here,
 * remove. Its XP column is a monster of its level, and its count is its complexity (worth that many monsters,
 * RC pp. 293-294), fixed by the challenge. A complexity 3+ challenge in a fight gets a warning (DMG2 ch. 3).
 */
export function EncounterChallenges({ encounter, frame, save, selectedKey, onSelect }: {
  encounter: Encounter
  frame: number | undefined
  save: (patch: Partial<Encounter>) => void
  selectedKey: string | null
  onSelect: (key: string | null) => void
}) {
  const facts = useChallengeFacts()
  const rows = encounter.challenges ?? []
  if (!rows.length) return null
  const alone = isSkillChallenge(encounter)
  const update = (key: string, patch: Partial<EncounterChallenge>) => save({ challenges: rows.map(r => challengeKey(r) === key ? { ...r, ...patch } : r) })
  return <>
    {rows.map(row => {
      const key = challengeKey(row)
      const f = facts(row)
      const level = challengeLevel(row, f, frame)
      // Its level without this row's own: the challenge's, or the encounter's for one that follows the party.
      const base = challengeLevel({ ...row, level: undefined }, f, frame)
      const selected = selectedKey === key
      const name = f === undefined ? 'Loading…' : f === null ? 'This skill challenge no longer exists' : row.overrideName || f.name
      return (
        <ListRow key={key} className="encounter-challenge-row" selected={selected} onSelect={() => onSelect(selected ? null : key)}>
          <RowCells>
            <RowName name={name} original={row.overrideName ?? f?.name} renamed={!!row.overrideName}
              onRename={f ? (n => update(key, { overrideName: n })) : undefined}
              warning={f && !alone && f.complexity >= 3 && <WarningIcon icon="triangle-exclamation-point"
                text={'Complexity 3 or higher in the midst of combat: not enough monsters to keep the characters busy, or the challenge takes too much of the party\'s attention (DMG2 ch. 3, In-Combat Challenges). In a fight, use 1 or 2 (RC p. 159).'} />} />
            <LevelStepper level={level} adjusted={level !== base} canDown={level > 1} canUp={level < 30}
              title={level !== base ? `Its level here; ${base} without it` : f?.level == null ? 'It follows the party\'s level (the encounter\'s)' : 'Its own level'}
              onStep={d => { const next = Math.max(1, Math.min(30, level + d)); update(key, { level: next === base ? undefined : next }) }} />
            <span style={kindCell} title="Skill challenge">Challenge</span>
            <span style={mutedCell}>{f ? challengeXp(level, 1).toLocaleString('en-US') : ''}</span>
            <PlainNumber value={f?.complexity} title={f ? `Complexity ${f.complexity}: worth ${f.complexity} monsters of its level` : undefined} />
            <span style={totalCell}>{f ? challengeXp(level, f.complexity).toLocaleString('en-US') : ''}</span>
            <span style={controlsCell}>
              <RemoveButton onClick={() => { save({ challenges: rows.filter(r => challengeKey(r) !== key) }); if (selected) onSelect(null) }} />
            </span>
          </RowCells>
        </ListRow>
      )
    })}
  </>
}

/** A challenge's statblock by reference at a level, with an Edit link to its compendium page for the campaign's own. */
export function ChallengePreview({ challenge: ref, level }: { challenge: EncounterChallenge; level?: number }) {
  const c = useChallenge(ref)
  const setView = useUiStore(s => s.setView)
  if (!c) return null
  return <>
    <ChallengeStatblock challenge={c} level={level} />
    {(ref.challengeId || ref.libraryId) && <div style={{ padding: 'var(--space-2)' }}>
      <button className="btn btn-sm" onClick={() => setView({ type: 'compendium', kind: 'challenge', id: ref.challengeId ?? ref.libraryId })}>Edit on the Skill Challenges page</button>
    </div>}
  </>
}

/**
 * A standalone skill challenge for a location ("a skill challenge to cross the bridge in B6"): a new encounter holding
 * only it, planned for the party's level now like any new encounter (one that follows the party runs at it), linked
 * to the location. Returns the encounter.
 */
export async function placeChallenge(location: Location, ref: EncounterChallenge, name: string, onLocation: (patch: Partial<Location>) => void): Promise<Encounter> {
  const e: Encounter = { id: generateId(), name, creatures: [], tags: [], challenges: [ref], locationId: location.id, createdAt: now(), updatedAt: now() }
  const pcs = useCampaignStore.getState().playerCharacters
  const level = partyLevel(pcs)
  if (level != null) e.level = level
  const active = pcs.filter(isActivePc).length
  if (active) e.partySize = active
  await window.api.entity.save('encounter', e as unknown as Record<string, unknown>)
  onLocation({ encounterIds: [...(location.encounterIds ?? []), e.id] })
  return e
}

/**
 * A location's standalone challenge in the preview pane, where it runs: its statblock at its level (the campaign's
 * own edited in place), Done, Open (the encounter builder: level, treasure, variants), and the running counter.
 */
export function StandaloneChallenge({ encounter }: { encounter: Encounter }) {
  const [e, update] = useLiveRecord(encounter, 'encounter')
  const setView = useUiStore(s => s.setView)
  const party = useParty()
  const row = e.challenges![0]
  const c = useChallenge(row)
  const record = useCampaignStore(s => row.challengeId ? s.challenges.find(r => r.id === row.challengeId) : undefined)
  const [editing, setEditing] = useState(false)
  const level = challengeLevel(row, c, e.level ?? party.level)
  const grant = () => askGrant({ encounterId: e.id }, `Grant treasure: ${c?.name ?? e.name ?? 'the skill challenge'}`)
  if (c === undefined) return null
  if (c === null) return <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>This skill challenge no longer exists</div>
  return (
    <div className="location-challenge">
      {record && editing
        ? <RecordEditor record={record} onName={name => { if (name && name !== e.name) update({ name }) }} />
        : <ChallengeStatblock challenge={c} level={level} />}
      <ChallengeCounter complexity={c.complexity} progress={row}
        onChange={p => {
          const done = challengeDone(c.complexity, p, e.done)
          update({ challenges: [{ ...row, ...p }, ...e.challenges!.slice(1)], done })
          // Reaching its end offers its treasure (the count stands either way).
          if (done && !e.done) void grant()
        }} />
      <div className="sb-row" style={{ display: 'flex', gap: 6, alignItems: 'center', ...small }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title="The party has completed this challenge (RC p. 158: XP either way)">
          <input type="checkbox" checked={!!e.done} aria-label="Done"
            onChange={async ev => { const done = ev.target.checked; if (done && await grant() === 'cancel') return; update({ done: done || undefined }) }} />
          Done
        </label>
        <span style={{ flex: 1 }} />
        {record && <button className="btn btn-sm" aria-pressed={editing} onClick={() => setEditing(!editing)} title="Edit this campaign's skill challenge here">{editing ? 'Done editing' : 'Edit'}</button>}
        <button className="btn btn-sm" onClick={() => setView({ type: 'encounter', encounterId: e.id })} title="Open it in the encounter builder (level, treasure, variants)">Open</button>
      </div>
    </div>
  )
}

/** The campaign's own challenge edited in place (its record saved as it changes); a standalone encounter takes its name. */
function RecordEditor({ record, onName }: { record: ChallengeRecord; onName: (name: string) => void }) {
  const [r, update] = useLiveRecord(record, 'challenge')
  return <ChallengeStatblock challenge={r.content} onChange={content => { update({ content }); onName(content.name) }} />
}

/**
 * Successes and failures while a challenge runs: click counts one, right click takes one back; it ends at
 * its successes or three failures (RC p. 158). `onCheck` hears each check and how the challenge ended, if it did.
 */
export function ChallengeCounter({ complexity, progress: p, onChange, onCheck }: {
  complexity: number
  progress: ChallengeProgress
  onChange: (p: ChallengeProgress) => void
  onCheck?: (outcome: 'success' | 'failure', count: string, result: 'success' | 'failure' | undefined) => void
}) {
  const ended = challengeOutcome(complexity, p)
  const goals = { success: challengeSuccesses(complexity), failure: CHALLENGE_FAILURES }
  const count = (outcome: 'success' | 'failure', delta: 1 | -1) => {
    const next = recordChallengeCheck(complexity, { successes: p.successes, failures: p.failures }, outcome, delta)
    if (next.successes === p.successes && next.failures === p.failures) return
    onChange(next)
    if (delta > 0) onCheck?.(outcome, `${next[outcome === 'success' ? 'successes' : 'failures'] ?? 0}/${goals[outcome]}`, challengeOutcome(complexity, next))
  }
  const counter = (outcome: 'success' | 'failure', n: number, text: string) => (
    <button className="btn btn-sm" disabled={!!ended && n < goals[outcome]} onClick={() => count(outcome, 1)}
      onContextMenu={e => { e.preventDefault(); if (n > 0) count(outcome, -1) }}
      title={`A ${outcome} (${goals[outcome]} ${outcome === 'success' ? 'succeed' : 'fail'} the challenge). Right click: take one back`}>
      {text} {n}/{goals[outcome]}
    </button>
  )
  return (
    <div className="sb-row challenge-counter" style={{ display: 'flex', gap: 6, alignItems: 'center', ...small }}>
      {counter('success', p.successes ?? 0, 'Successes')}
      {counter('failure', p.failures ?? 0, 'Failures')}
      {ended && <b className="challenge-result" style={{ color: ended === 'success' ? 'var(--success)' : 'var(--danger)' }}>{ended === 'success' ? 'Succeeded' : 'Failed'}</b>}
      <span style={{ flex: 1 }} />
      {(p.successes || p.failures) && <button className="btn btn-sm" onClick={() => onChange({ successes: undefined, failures: undefined })} title="Clear the count to run it again">Reset</button>}
    </div>
  )
}

/** A standalone challenge is done once it ends (XP either way, RC p. 158); a reset count clears that, otherwise the DM's mark stays. */
const challengeDone = (complexity: number, p: ChallengeProgress, done: boolean | undefined) =>
  challengeOutcome(complexity, p) ? true : p.successes || p.failures ? done : undefined
