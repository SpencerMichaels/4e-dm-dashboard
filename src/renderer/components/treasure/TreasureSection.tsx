// The treasure placed in a location, a story event or a quest (its reward): its rows, and adding an item or monetary treasure here.
// The same records the Rewards page counts, each at its place's or quest's Part's level (`treasureFrame`).

import type { Treasure } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { Icon } from '../shared/Icon'
import { ItemSearch, useItemFacts } from './item-refs'
import { TreasureHeader, TreasureRow, treasureColumns } from './TreasureRow'
import { createTreasure, usePlaces } from './treasure-data'
import { useFrames } from '../../hooks/use-story'
import { useViewOnly } from '../shared/view-only'

type Place = { locationId: string } | { eventId: string } | { questId: string }

/**
 * `level`: the level item searches here start at (default this place's or quest's Part's).
 * `search`: an item search here. Rows have no place
 * picker: the place is this one (moving treasure elsewhere is the Part pane's, on the Story page).
 */
export function TreasureSection({ place, label, encounterStyle, level: frame, search = true }: { place: Place; label?: React.ReactNode; encounterStyle?: boolean; level?: number; search?: boolean }) {
  const treasures = useAdventureStore(s => s.treasures)
  const facts = useItemFacts()
  const setView = useUiStore(s => s.setView)
  const { frameOf } = usePlaces()
  const frames = useFrames()
  const here = treasures
    .filter(t => 'locationId' in place ? t.locationId === place.locationId : 'eventId' in place ? t.eventId === place.eventId : t.questId === place.questId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const level = frame ?? frames.treasureFrame(place) ?? 1
  // On Home: its rows alone (whether each was found), no adds.
  const viewOnly = useViewOnly()
  const add = (patch: Partial<Treasure>) => void createTreasure({ ...patch, ...place })
  const toPage = () => setView({ type: 'rewards', level: (here[0] && frameOf(here[0])) ?? level })
  const controls = viewOnly ? null : (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
      {search && <ItemSearch onAdd={item => add({ item })} level={level} style={{ flex: 1, maxWidth: 220 }} />}
      <button className="btn btn-sm" onClick={() => add({ money: { text: '', gp: 0 } })} title="Add coins, gems, or art objects">+ Currency</button>
      <button className="sb-icon-btn" onClick={toPage} title="Open the Rewards page at this level" aria-label="Open the Rewards page"><Icon name="coins" /></button>
    </span>
  )
  if (viewOnly && !here.length) return encounterStyle ? null : <div className="treasure-section" style={{ marginBottom: 'var(--space-3)' }}>{label} <span style={{ color: 'var(--muted)' }}>None</span></div>
  return (
    <div className="treasure-section" style={encounterStyle ? { borderTop: '1px solid var(--sb-separator)' } : { marginBottom: 'var(--space-3)' }}>
      {encounterStyle
        ? <div className="sb-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}><b className="sb-label">Treasure</b>{controls}</div>
        : <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{label}{controls}</div>}
      {here.length > 0 && <TreasureHeader {...treasureColumns({ showPlace: false, viewOnly })} />}
      {here.map(t => <TreasureRow key={t.id} treasure={t} facts={t.item ? facts(t.item) : undefined} showPlace={false} />)}
    </div>
  )
}
