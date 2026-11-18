// Traps and hazards in an encounter: rows in its list after the creatures (count, rename, visible to players, remove), and each row's level,
// role, and XP for the encounter budget. They're added from the builder's Traps tab (`withTrap`).

import { useMemo } from 'react'
import type { EncounterTrap, TrapRef } from '@common/types'
import { Icon } from '../shared/Icon'
import { CountStepper, ListRow, PlainNumber, RemoveButton, RowCells, RowName, controlsCell, kindCell, mutedCell, totalCell } from './encounter-rows'
import { customTrap, trapKey, useTrap, useTrapMissing, useTrapSources } from '../trap/trap-refs'
import { missingName } from '../shared/missing'
import { TrapStatblock } from '../trap/TrapStatblock'

export interface TrapRowInfo { key: string; name: string; level: number; role: string; kind: string; xp: number }

export { trapKey }
const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s

/** Level, role, and XP for each trap row (XP counts toward the encounter like a monster's). */
export function useTrapRows(traps: EncounterTrap[]): TrapRowInfo[] {
  const { records, library, index } = useTrapSources()
  return useMemo(() => traps.flatMap(et => {
    if (et.trapId || et.libraryId) {
      const t = customTrap(et, records, library)
      return t ? [{ key: trapKey(et), name: et.overrideName || t.name, level: t.level, role: cap(t.role), kind: cap(t.kind), xp: t.xp }] : []
    }
    const e = (index ?? []).find(x => x.id === et.compendiumId)
    return e ? [{ key: trapKey(et), name: et.overrideName || e.name, level: e.level, role: e.role, kind: e.trapType, xp: e.xp }] : []
  }), [traps, records, library, index])
}

interface Props {
  traps: EncounterTrap[]
  onChange: (traps: EncounterTrap[]) => void
  selectedKey: string | null
  onSelect: (key: string | null) => void
  /** Traps noted on the encounter's location: they join its combat (hidden), so they show here read-only. */
  location?: { name: string; traps: TrapRef[] }
}

/**
 * Trap rows in the encounter's list, after its creatures, on the creature rows' semantics (encounter-rows.tsx): click
 * selects, double click renames, a count, remove. A trap's level is fixed (there's no level adjustment for traps), and
 * its row adds an eye for whether players see it from the start. A location's traps show read-only: they're the location's.
 */
export function EncounterTraps({ traps, onChange, selectedKey, onSelect, location }: Props) {
  const fromLocation = (location?.traps ?? []).map(r => ({ ...r, count: 1 }))
  const rows = useTrapRows([...traps, ...fromLocation])
  const missing = useTrapMissing()
  const update = (key: string, patch: Partial<EncounterTrap>) => onChange(traps.map(t => trapKey(t) === key ? { ...t, ...patch } : t))
  const select = (key: string) => onSelect(selectedKey === key ? null : key)
  // The role cell shows the kind (trap or hazard); its title adds the role.
  const kindTitle = (info: TrapRowInfo | undefined) => info ? `${info.kind}${info.role ? ' (' + info.role.toLowerCase() + ')' : ''}` : ''

  return <>
    {traps.map(et => {
      const key = trapKey(et)
      const info = rows.find(r => r.key === key)
      const selected = selectedKey === key
      return (
        <ListRow key={key} className="encounter-trap-row" selected={selected} onSelect={() => select(key)}>
          <RowCells>
            <RowName name={info?.name ?? (missing(et) ? missingName('trap', et) : 'Loading…')} original={et.overrideName ?? info?.name} renamed={!!et.overrideName}
              onRename={name => update(key, { overrideName: name })} />
            <PlainNumber value={info?.level} />
            <span style={kindCell} title={kindTitle(info)}>{info?.kind}</span>
            <span style={mutedCell}>{info?.xp.toLocaleString()}</span>
            <CountStepper count={et.count || 1} onChange={c => update(key, { count: c })} />
            <span style={totalCell}>{info ? (info.xp * et.count).toLocaleString() : ''}</span>
            <span style={controlsCell} onClick={e => e.stopPropagation()}>
              <button aria-pressed={!!et.visible} aria-label={et.visible ? 'Visible to players' : 'Hidden from players'}
                title={et.visible ? 'Players see this trap from the start of combat (click to hide it)' : 'Hidden from players until revealed (click to show it from the start of combat)'}
                onClick={() => update(key, { visible: !et.visible || undefined })}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex', color: 'var(--text)', opacity: et.visible ? 0.8 : 0.4 }}>
                <Icon name={et.visible ? 'eye' : 'eye-off'} /></button>
              <RemoveButton onClick={() => { onChange(traps.filter(t => trapKey(t) !== key)); if (selected) onSelect(null) }} />
            </span>
          </RowCells>
        </ListRow>
      )
    })}
    {fromLocation.map(et => {
      const key = trapKey(et)
      const info = rows.find(r => r.key === key)
      const selected = selectedKey === key
      return (
        <ListRow key={key} className="encounter-trap-row location-trap-row" selected={selected} onSelect={() => select(key)}
          title={`Noted on ${location!.name}: it joins this encounter's combat, hidden (edit it on the location's page)`}>
          <RowCells>
            <RowName name={info?.name ?? (missing(et) ? missingName('trap', et) : 'Loading…')} suffix={`· from ${location!.name}`} />
            <PlainNumber value={info?.level} />
            <span style={kindCell} title={kindTitle(info)}>{info?.kind}</span>
            <span style={mutedCell}>{info?.xp.toLocaleString()}</span>
            <PlainNumber value={1} />
            <span style={totalCell}>{info?.xp.toLocaleString()}</span>
            <span />
          </RowCells>
        </ListRow>
      )
    })}
  </>
}

/** The encounter's trap rows with one more of `ref` (another row, or one more on its row). */
export function withTrap(traps: EncounterTrap[], ref: TrapRef): EncounterTrap[] {
  const key = trapKey(ref)
  return traps.some(t => trapKey(t) === key) ? traps.map(t => trapKey(t) === key ? { ...t, count: t.count + 1 } : t) : [...traps, { ...ref, count: 1 }]
}

/** A trap row's stat block (under its name here, if it has one). */
export function TrapPreview({ row }: { row: EncounterTrap | TrapRef | undefined }) {
  const trap = useTrap(row)
  if (!trap) return null
  const name = row && 'overrideName' in row ? row.overrideName : undefined
  return <TrapStatblock trap={name ? { ...trap, name } : trap} />
}
