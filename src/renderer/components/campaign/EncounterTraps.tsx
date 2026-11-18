// Traps and hazards in an encounter: rows in its list after the creatures (count, rename, visible to players, remove), and each row's level,
// role, and XP for the encounter budget. They're added from the builder's Traps tab (`withTrap`).

import { useMemo } from 'react'
import type { EncounterTrap, TrapRef } from '@common/types'
import { Icon } from '../shared/Icon'
import { customTrap, trapKey, useTrapSources } from '../trap/trap-refs'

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
    const e = index.find(x => x.id === et.compendiumId)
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

/** The encounter list's columns (name, level, role, XP, count, total, controls), shared by its creature, trap, and skill challenge rows. */
// A fixed controls column (a creature's M, T, Th, and remove) keeps every row's columns aligned with the header.
export const ENC_ROW_COLS = 'minmax(0, 1fr) 40px 60px 46px 28px 46px 92px'

const xs = { fontSize: 'var(--font-size-xs)' }
const muted: React.CSSProperties = { ...xs, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--muted)' }
/** A trap or skill challenge row's look among the creatures: the same columns, its kind in italics in the role cell. */
export const kindCell: React.CSSProperties = { ...muted, fontStyle: 'italic' }
export const rowGrid: React.CSSProperties = { display: 'grid', gridTemplateColumns: ENC_ROW_COLS, gap: 'var(--space-2)', alignItems: 'center', padding: '4px var(--space-2)', minHeight: 28, cursor: 'pointer', userSelect: 'none' }
export const removeStyle: React.CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', display: 'inline-flex', padding: 0 }

/** Trap rows in the encounter's list, after its creatures: rename, count, visible to players, remove. */
export function EncounterTraps({ traps, onChange, selectedKey, onSelect, location }: Props) {
  const fromLocation = (location?.traps ?? []).map(r => ({ ...r, count: 1 }))
  const rows = useTrapRows([...traps, ...fromLocation])
  const update = (key: string, patch: Partial<EncounterTrap>) => onChange(traps.map(t => trapKey(t) === key ? { ...t, ...patch } : t))
  const row = (key: string) => ({ onClick: () => onSelect(selectedKey === key ? null : key), style: { ...rowGrid, background: selectedKey === key ? 'var(--active)' : undefined } })
  // The role cell shows the kind (trap or hazard); its title adds the role.
  const kind = (info: TrapRowInfo | undefined) => info?.kind ?? ''
  const kindTitle = (info: TrapRowInfo | undefined) => info ? `${info.kind}${info.role ? ' (' + info.role.toLowerCase() + ')' : ''}` : ''

  return <>
    {traps.map(et => {
      const key = trapKey(et)
      const info = rows.find(r => r.key === key)
      return (
        <div key={key} className="encounter-trap-row" {...row(key)}>
          <input className="ghost" value={et.overrideName ?? info?.name ?? ''} placeholder={info?.name ?? 'Loading…'} onClick={e => e.stopPropagation()}
            onChange={e => update(key, { overrideName: e.target.value || undefined })} aria-label="Trap name" style={{ ...xs, minWidth: 0 }} />
          <span style={{ ...muted, textAlign: 'center' }}>{info?.level}</span>
          <span style={kindCell} title={kindTitle(info)}>{kind(info)}</span>
          <span style={muted}>{info?.xp.toLocaleString()}</span>
          <input className="ghost" type="number" min={1} value={et.count} onClick={e => e.stopPropagation()} aria-label="Count"
            onChange={e => update(key, { count: Math.max(1, Number(e.target.value) || 1) })} style={{ ...xs, width: 24 }} />
          <span style={{ ...xs, color: 'var(--text-secondary)', fontWeight: 600 }}>{info ? (info.xp * et.count).toLocaleString() : ''}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 3 }} onClick={e => e.stopPropagation()}>
            <button aria-pressed={!!et.visible} aria-label={et.visible ? 'Visible to players' : 'Hidden from players'}
              title={et.visible ? 'Players see this trap from the start of combat (click to hide it)' : 'Hidden from players until revealed (click to show it from the start of combat)'}
              onClick={() => update(key, { visible: !et.visible || undefined })} style={{ ...removeStyle, color: 'var(--text)', opacity: et.visible ? 0.8 : 0.4 }}>
              <Icon name={et.visible ? 'eye' : 'eye-off'} /></button>
            <button onClick={() => { onChange(traps.filter(t => trapKey(t) !== key)); if (selectedKey === key) onSelect(null) }}
              title="Remove" aria-label="Remove" style={removeStyle}><Icon name="x" /></button>
          </span>
        </div>
      )
    })}
    {fromLocation.map(et => {
      const key = trapKey(et)
      const info = rows.find(r => r.key === key)
      return (
        <div key={key} className="encounter-trap-row location-trap-row" {...row(key)} title={`Noted on ${location!.name}: it joins this encounter's combat, hidden (edit it on the location's page)`}>
          <span style={{ ...xs, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{info?.name ?? 'Loading…'} <span style={{ color: 'var(--muted)' }}>· from {location!.name}</span></span>
          <span style={{ ...muted, textAlign: 'center' }}>{info?.level}</span>
          <span style={kindCell} title={kindTitle(info)}>{kind(info)}</span>
          <span style={muted}>{info?.xp.toLocaleString()}</span>
          <span style={muted}>1</span>
          <span style={{ ...xs, color: 'var(--text-secondary)', fontWeight: 600 }}>{info?.xp.toLocaleString()}</span>
          <span />
        </div>
      )
    })}
  </>
}

/** The encounter's trap rows with one more of `ref` (another row, or one more on its row). */
export function withTrap(traps: EncounterTrap[], ref: TrapRef): EncounterTrap[] {
  const key = trapKey(ref)
  return traps.some(t => trapKey(t) === key) ? traps.map(t => trapKey(t) === key ? { ...t, count: t.count + 1 } : t) : [...traps, { ...ref, count: 1 }]
}
