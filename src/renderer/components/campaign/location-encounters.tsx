// The location page's encounter (location-rows.tsx): its section, and in edit mode the Encounters selector tab, which
// lists the campaign's other encounters (a group of level variants once, as its variant for the party's level) like the
// compendium lists the other tabs show: double click makes it the location's encounter (named after it, taken from
// where it was; the one it replaces stays in the campaign).

import { useEffect, useMemo, useState } from 'react'
import type { Encounter, EncounterCreature, EncounterRowPreview, Location } from '@common/types'
import { challengeLevel, challengeXp, encounterFrame, encounterPartySize, isSkillChallenge } from '@common/rules/rewards'
import { groupVariants } from '@common/rules/encounter-variants'
import { useCampaignStore } from '../../stores/campaign-store'
import { useUiStore } from '../../stores/ui-store'
import { Icon } from '../shared/Icon'
import { VirtualizedList } from '../shared/VirtualizedList'
import { useParty } from '../treasure/treasure-data'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useChallengeFacts } from '../challenge/challenge-refs'
import { useTrapRows } from './EncounterTraps'
import { useTrapMissing } from '../trap/trap-refs'
import { missingName } from '../shared/missing'
import { StandaloneChallenge } from './SkillChallenges'
import { createLocationEncounter, detachEncounter, useLocationEncounter } from './location-rows'
import { encounterDifficulty, encounterLevel } from '../creature/dnd4e-utils'
import { ListHeader, PlainNumber, RowCells, RowName, kindCell, mutedCell, totalCell } from './encounter-rows'

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

/** The campaign's encounter groups other than `locationId`'s. */
export function EncounterSelector({ locationId, pickId, onPick, onAdd }: {
  locationId: string
  pickId: string | null
  onPick: (group: Encounter[]) => void
  onAdd: (group: Encounter[]) => void
}) {
  const encounters = useCampaignStore(s => s.encounters)
  const locations = useCampaignStore(s => s.locations)
  const party = useParty()
  const xp = useEncounterXp()
  const [search, setSearch] = useState('')
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const groups = groupVariants(encounters.filter(e => e.locationId !== locationId), party)
    return groups.filter(g => !q || g.shown.name.toLowerCase().includes(q)).sort((a, b) => a.shown.name.localeCompare(b.shown.name))
  }, [encounters, locationId, party, search])
  const cols = '1fr 120px 60px 34px'
  return (
    <div className="stat-block-4e record-compendium encounter-selector encounter-selector-encounters" style={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12 }}>
      <div className="sb-header" style={{ flexShrink: 0 }}>
        <input className="ghost sb-name" value={search} placeholder="Search..." aria-label="Search encounters" onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }} />
      </div>
      <div className="record-columns" style={{ gridTemplateColumns: cols }}>
        <span>Name</span><span>Location</span><span>XP</span><span>Level</span>
      </div>
      {rows.length === 0
        ? <div className="record-empty">{encounters.length ? 'No other encounters' : 'No encounters yet'}</div>
        : <VirtualizedList items={rows} renderRow={({ shown, variants }) => (
          <div className={`record-row${variants.some(v => v.id === pickId) ? ' active' : ''}`} style={{ gridTemplateColumns: cols }}
            onClick={() => onPick(variants)} onDoubleClick={() => onAdd(variants)} title="Double-click to make it this location's encounter">
            <span className="record-name">{shown.name}{variants.length > 1 && <span style={{ color: 'var(--muted)' }}> · {variants.length} levels</span>}</span>
            <span className="record-cell">{locations.find(l => l.id === shown.locationId)?.name ?? ''}</span>
            <span className="record-cell">{xp[shown.id]?.toLocaleString('en-US') ?? ''}</span>
            <span>{encounterFrame(shown, party.level) ?? ''}</span>
          </div>
        )} />}
      <div className="record-count">{`${rows.length.toLocaleString()} encounters`}</div>
    </div>
  )
}

/** A creature row's adjusted monster, as combat would build it (main). */
function useRowPreviews(rows: EncounterCreature[]): (EncounterRowPreview | null)[] | null {
  const [previews, setPreviews] = useState<(EncounterRowPreview | null)[] | null>(null)
  const key = JSON.stringify(rows)
  useEffect(() => {
    let cancelled = false
    void Promise.all(rows.map(r => window.api.combat.previewRow(r) as Promise<EncounterRowPreview | null>)).then(p => { if (!cancelled) setPreviews(p) })
    return () => { cancelled = true }
  }, [key])
  return previews
}

/**
 * The location's encounter as a section of its page, with no name of its own (it follows the location's): its party and
 * XP, the party it's planned for (a dropdown of its level variants, when it has more than one), then a skill challenge standing alone where it runs (statblock, counter, Done), or
 * what a fight holds as the builder's rows, read only. Its header has same-size icons after its title, like an
 * entry's Edit: edit it in the builder, Start Combat, and (editing) unlink. Without one: New encounter,
 * which opens the builder.
 */
export function EncounterSection({ location, editing }: { location: Location; editing: boolean }) {
  const group = useLocationEncounter(location.id)
  const party = useParty()
  const setView = useUiStore(s => s.setView)
  const xp = useEncounterXp()
  const [shownId, setShownId] = useState<string | null>(null)
  const e = group ? group.variants.find(v => v.id === shownId) ?? group.shown : null
  const previews = useRowPreviews(e?.creatures ?? [])
  const trapRows = useTrapRows(e?.traps ?? [])
  const challengeFacts = useChallengeFacts()
  const missingTrap = useTrapMissing()
  const header = (title: string, actions?: React.ReactNode, level?: number, difficulty?: { label: string; color: string }) => (
    <div className="sb-header" style={{ gap: 6 }}>
      <span className="sb-name">{title}</span>
      {actions}
      {/* Its encounter level, as the builder's header shows it (the level whose XP per PC is nearest its own). */}
      {level != null && <span className="location-encounter-level" style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        Level {level}
        {/* Its difficulty for the party it's planned for, a pill in the builder's difficulty bar color for it (DMG p. 56). */}
        {difficulty && <span className="location-encounter-difficulty" style={{ padding: '0 6px', borderRadius: 999, fontSize: 10, fontWeight: 700, letterSpacing: '0.02em', background: difficulty.color, color: 'var(--on-fill)', fontFamily: 'var(--font-ui)' }}>{difficulty.label}</span>}
      </span>}
    </div>
  )
  if (!group || !e) return (
    <div className="stat-block-4e location-encounter">
      {header('Encounter')}
      <div className="sb-row" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <span style={{ flex: 1, color: 'var(--muted)', fontStyle: 'italic' }}>No encounter here{editing ? ' (or attach one from the Encounters tab)' : ''}</span>
        <button className="btn btn-sm" title="A fight or a skill challenge here, named after the location (build it in the encounter builder)"
          onClick={async () => { const n = await createLocationEncounter(location); setView({ type: 'encounter', encounterId: n.id }) }}>New encounter</button>
      </div>
    </div>
  )
  const variants = group.variants
  const frame = encounterFrame(e, party.level)
  const start = async () => {
    await window.api.combat.init(e.id)
    setView({ type: 'combat' })
  }
  const planFor = (v: Encounter) => `Party of ${encounterPartySize(v, party.size)} at level ${encounterFrame(v, party.level) ?? '–'}`
  const alone = isSkillChallenge(e)
  const total = xp[e.id] ?? 0
  const difficulty = total > 0 && frame != null ? encounterDifficulty(total, encounterPartySize(e, party.size), frame) : undefined
  const empty = !e.creatures.length && !(e.traps ?? []).length && !(e.challenges ?? []).length
  return (
    <div className="stat-block-4e location-encounter encounter-summary">
      {header(alone ? 'Skill challenge' : 'Encounter', (
        <span className="sb-header-actions">
          <button className="sb-icon-btn location-encounter-open" onClick={() => setView({ type: 'encounter', encounterId: e.id })} aria-label="Edit in the encounter builder"
            title="Edit it in the encounter builder (creatures, traps, skill challenges, treasure, variants)"><Icon name="pencil" /></button>
          {(e.creatures.length > 0 || (e.traps ?? []).length > 0) && <button className="sb-icon-btn location-encounter-start" onClick={() => void start()} aria-label="Start combat"
            title="Start combat with this encounter"><Icon name="play" /></button>}
          {editing && <button className="sb-icon-btn" onClick={() => void detachEncounter(location.id)} aria-label="Unlink the encounter"
            title="Unlink the encounter from this location (it stays in the campaign)"><Icon name="unlink" /></button>}
        </span>
      ), total > 0 ? encounterLevel(total, encounterPartySize(e, party.size)) : undefined, difficulty)}
      <div className="sb-subheader" style={{ gap: 8 }}>
        {/* With level variants, the party it's planned for picks which one shows (and runs): an underlined dropdown like
            the compendium's header filters. */}
        <span>
          {variants.length > 1
            ? <select className="ghost location-encounter-variant" value={e.id} onChange={ev => setShownId(ev.target.value)} aria-label="Level variant"
              title="Which level variant shows here (and runs with Start Combat)" style={{ color: 'inherit', font: 'inherit' }}>
              {variants.map(v => <option key={v.id} value={v.id}>{planFor(v)}</option>)}
            </select>
            : planFor(e)}
          {e.done ? ' · done' : ''}
        </span>
        <span style={{ whiteSpace: 'nowrap' }}>{xp[e.id] != null ? `${xp[e.id].toLocaleString('en-US')} XP` : ''}</span>
      </div>
      {alone ? <StandaloneChallenge key={e.id} encounter={e} /> : <>
        {!empty && <ListHeader labels={['Name', 'Lvl', 'Role', 'XP', '×', 'Total']} />}
        <div className="striped-rows" style={{ borderTop: empty ? '1px solid var(--sb-separator)' : 'none' }}>
          {empty && <div className="sb-row" style={{ color: 'var(--muted)', fontStyle: 'italic' }}>Nothing in it yet: build it in the encounter builder (the pencil)</div>}
          {e.creatures.map((ec, i) => {
            const m = previews?.[i]?.monster
            return (
              <RowCells key={i}>
                <RowName name={ec.overrideName || m?.name || (previews ? missingName('creature', ec) : 'Loading…')} />
                <PlainNumber value={m?.level} />
                <span style={mutedCell}>{m ? cap(m.role ?? '') : ''}</span>
                <span style={mutedCell}>{m?.xp.toLocaleString('en-US')}</span>
                <PlainNumber value={ec.count} />
                <span style={totalCell}>{m ? (m.xp * ec.count).toLocaleString('en-US') : ''}</span>
                <span />
              </RowCells>
            )
          })}
          {(e.traps ?? []).map((t, i) => {
            const info = trapRows[i]
            return (
              <RowCells key={`trap-${i}`}>
                <RowName name={info?.name ?? (missingTrap(t) ? missingName('trap', t) : 'Loading…')} />
                <PlainNumber value={info?.level} />
                <span style={kindCell}>{info?.kind}</span>
                <span style={mutedCell}>{info?.xp.toLocaleString('en-US')}</span>
                <PlainNumber value={t.count} />
                <span style={totalCell}>{info ? (info.xp * t.count).toLocaleString('en-US') : ''}</span>
                <span />
              </RowCells>
            )
          })}
          {(e.challenges ?? []).map((c, i) => {
            const f = challengeFacts(c)
            const level = challengeLevel(c, f, frame)
            return (
              <RowCells key={`challenge-${i}`}>
                <RowName name={c.overrideName || f?.name || (f === null ? missingName('skill challenge', c) : 'Loading…')} />
                <PlainNumber value={level} />
                <span style={kindCell}>Challenge</span>
                <span style={mutedCell}>{f ? challengeXp(level, 1).toLocaleString('en-US') : ''}</span>
                <PlainNumber value={f?.complexity} />
                <span style={totalCell}>{f ? challengeXp(level, f.complexity).toLocaleString('en-US') : ''}</span>
                <span />
              </RowCells>
            )
          })}
        </div>
      </>}
    </div>
  )
}
