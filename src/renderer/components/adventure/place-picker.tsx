// A place picker in a pane: every place with its path, searched by name or key ("A8"); click selects, double click or
// Enter picks, Esc closes (when focus is in it; its host closes it on the page's Esc too). Used for an NPC's usual
// place and for where a story event happens. `cls` names its classes (`<cls>-picker`, `<cls>-row`, `<cls>-none`).

import { useMemo, useState } from 'react'
import { ancestorsOf, byName } from '@common/location-tree'
import { placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { Icon } from '../shared/Icon'
import { RecordCount } from '../compendium/RecordList'
import { PlaceName } from '../entities/place-ref'

export function PlacePicker({ cls, chosen = [], chosenLabel, placeholder = 'Place…', onPick, onNone, noneTitle, onClose, style }: {
  cls: string
  /** Places already chosen: a check before each. */
  chosen?: readonly string[]
  /** The check's label ("Its place now"). */
  chosenLabel?: string
  placeholder?: string
  onPick: (id: string) => void
  /** A None button (no place). */
  onNone?: () => void
  noneTitle?: string
  onClose: () => void
  style?: React.CSSProperties
}) {
  const locations = useAdventureStore(s => s.locations)
  const [search, setSearch] = useState('')
  const [pick, setPick] = useState<string | null>(chosen[0] ?? null)
  const all = useMemo(() => [...locations]
    .map(l => ({ l, path: ancestorsOf(locations, l.id).map(a => a.name).join(' › ') }))
    .sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }) || byName(a.l, b.l)), [locations])
  const q = search.trim().toLowerCase()
  const rows = q ? all.filter(r => placeLabel(r.l, locations, r.l.name).toLowerCase().includes(q)) : all
  const cols = '1fr 1fr'
  return (
    <div className={`${cls}-picker`} aria-label={placeholder.replace(/…$/, '')} style={style}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      <div className="stat-block-4e record-compendium" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12 }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <input className="ghost sb-name" value={search} autoFocus placeholder={placeholder} aria-label="Search places"
            onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }}
            onKeyDown={e => { const id = q ? rows[0]?.l.id : pick; if (e.key === 'Enter' && id) { e.preventDefault(); onPick(id) } }} />
          {onNone && <button className={`btn btn-sm ${cls}-none`} title={noneTitle} onClick={onNone}>None</button>}
        </div>
        <div className="record-columns" style={{ gridTemplateColumns: cols }}><span>Name</span><span>In</span></div>
        <div style={{ overflowY: 'auto', minHeight: 0, maxHeight: 320 }}>
          {rows.length === 0
            ? <div className="record-empty">No matching places</div>
            : rows.map(({ l, path }) => (
              <div key={l.id} data-id={l.id} tabIndex={0} className={`record-row ${cls}-row${pick === l.id ? ' active' : ''}`}
                style={{ gridTemplateColumns: cols }} title="Double click to choose"
                onClick={() => setPick(l.id)} onDoubleClick={() => onPick(l.id)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onPick(l.id) } }}>
                <span className="record-name">{chosen.includes(l.id) && <Icon name="check" label={chosenLabel ?? 'Chosen'} />} <PlaceName place={l} /></span>
                <span className="record-cell" style={{ color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{path || '–'}</span>
              </div>
            ))}
        </div>
        <RecordCount>{`${rows.length.toLocaleString()} of ${all.length.toLocaleString()}`}</RecordCount>
      </div>
    </div>
  )
}
