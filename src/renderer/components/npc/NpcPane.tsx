// An NPC's pane, wherever it shows: the NPCs page beside its list, and in place of another pane when a link to it is
// clicked there (npc-host.tsx; Esc goes back). No edit mode: the name and the two notes are edited in place by double
// click; the portrait and token through the PC's image editor; the attitude from a small menu; the place from a picker
// in the pane; its creature as a line among the facts, its stat block under them (NpcCreature.tsx). The monitor in its
// header shows its portrait and name on the Player window (nothing else). Dead is the skull in its
// header (a toggle), Delete the trash (only on the NPCs page).

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Npc } from '@common/types'
import { ancestorsOf, byName } from '@common/location-tree'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLiveRecord } from '../treasure/treasure-data'
import { CreatureImageEditor } from '../shared/CreatureImageEditor'
import { InPlaceText } from '../shared/InPlaceText'
import { Icon } from '../shared/Icon'
import { PopoutButton } from '../shared/popped-pane'
import { Menu } from '../adventure/location-menus'
import { Description } from '../adventure/location-pane'
import { RecordCount } from '../compendium/RecordList'
import { useOpenEntity } from '../entities/entity-open'
import { PlaceName } from '../entities/place-ref'
import { placeLabel } from '@common/location-map'
import { ATTITUDE_TITLE, AttitudePill, attitudeMenu } from './npc-attitude'
import { CreatureBlock, CreatureFact, useCreatureControls } from './NpcCreature'
import '../creature/statblock.css'
import './npc.css'

export function NpcPane({ id, onDelete, autoRename, onRenameEnd, onGone, onPopout }: {
  id: string
  /** Opens it in its own window (not in that window). */
  onPopout?: () => void
  /** Delete (the trash in its header): only on the NPCs page. */
  onDelete?: () => void
  /** Its name is being typed (a new NPC). */
  autoRename?: boolean
  onRenameEnd?: () => void
  /** It was deleted (here or elsewhere). */
  onGone?: () => void
}) {
  const stored = useAdventureStore(s => s.npcs.find(n => n.id === id))
  const seen = useRef(false)
  if (stored) seen.current = true
  useEffect(() => { if (!stored && seen.current) onGone?.() }, [!stored])
  return stored ? <NpcPaneBody key={stored.id} stored={stored} onDelete={onDelete} autoRename={autoRename} onRenameEnd={onRenameEnd} onPopout={onPopout} /> : null
}

function NpcPaneBody({ stored, onDelete, autoRename, onRenameEnd, onPopout }: { stored: Npc; onDelete?: () => void; autoRename?: boolean; onRenameEnd?: () => void; onPopout?: () => void }) {
  // Edits go on the latest version at once (a broadcast older than the last edit is ignored), so typing never jumps back.
  const [npc, save] = useLiveRecord(stored, 'npc')
  const place = useAdventureStore(s => npc.locationId ? s.locations.find(l => l.id === npc.locationId) : undefined)
  const locations = useAdventureStore(s => s.locations)
  const open = useOpenEntity()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [picking, setPicking] = useState(false)
  const creature = useCreatureControls(npc, save)
  // One picker at a time: the creature's closes the place's.
  useEffect(() => { if (creature.picking) setPicking(false) }, [creature.picking])
  const deadTitle = npc.dead ? 'Dead (click: alive)' : 'Alive (click: dead)'
  return (
    <div className={`stat-block-4e npc-pane${npc.dead ? ' dead' : ''}`} data-id={npc.id}>
      <div className="sb-header" style={{ gap: 6 }}>
        <InPlaceText className="sb-name npc-pane-name" value={npc.name} label="Name" title="Double click to rename" placeholder="Unnamed" style={{ flex: '0 1 auto', minWidth: 0 }}
          autoEdit={autoRename} onEditEnd={onRenameEnd} onCommit={name => { if (name) save({ name }) }} />
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          {onPopout && <PopoutButton onClick={onPopout} />}
          {/* Its portrait (else its token) and name, nothing else, over the Player window's background. */}
          <button className="sb-icon-btn npc-pane-show" aria-label="Show on Player window" title="Show on Player window"
            onClick={() => void window.api.scene.set({ mode: 'story', portrait: { name: npc.name, imageId: npc.imageId ?? npc.tokenImageId } })}><Icon name="monitor" /></button>
          <button className="sb-icon-btn npc-pane-dead" aria-pressed={!!npc.dead} aria-label="Dead" title={deadTitle}
            onClick={() => save({ dead: npc.dead ? undefined : true })}><Icon name="skull" /></button>
          {onDelete && <button className="sb-icon-btn npc-pane-delete" aria-label="Delete NPC" title="Delete NPC (Del)" onClick={onDelete}><Icon name="trash" /></button>}
        </span>
      </div>
      <div className="npc-pane-top">
        <div className="npc-pane-images">
          <CreatureImageEditor imageId={npc.imageId} tokenImageId={npc.tokenImageId} tokenCrop={npc.tokenCrop}
            onImageChange={imageId => save({ imageId })} onTokenChange={(tokenImageId, tokenCrop) => save({ tokenImageId, tokenCrop })} />
        </div>
        <div className="npc-pane-facts">
          <div className="npc-pane-fact">
            <span className="npc-pane-fact-icon" title={ATTITUDE_TITLE}><Icon name="handshake" label="Attitude" /></span>
            <button className={`ghost npc-attitude-btn${npc.attitude ? '' : ' unset'}`} aria-haspopup="menu" title={ATTITUDE_TITLE}
              onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4 }) }}>
              {npc.attitude ? <AttitudePill attitude={npc.attitude} /> : 'Not set'}
            </button>
          </div>
          <div className="npc-pane-fact">
            <span className="npc-pane-fact-icon" title="Where they usually are"><Icon name="map-pin" label="Place" /></span>
            {place
              ? <a href="#" className="npc-pane-place" title={`Open ${placeLabel(place, locations)}`} onClick={e => { e.preventDefault(); open('location', place.id) }}><PlaceName place={place} /></a>
              : <span className="npc-pane-place none">No place</span>}
            <button className="npc-icon-btn npc-pane-place-pick" aria-pressed={picking} aria-label="Change place" title="Change place"
              onClick={() => { creature.setPicking(false); setPicking(p => !p) }}><Icon name="pencil" /></button>
          </div>
          <CreatureFact c={creature} />
        </div>
      </div>
      {picking && <PlacePicker current={npc.locationId} onPick={locationId => { save({ locationId }); setPicking(false) }} onClose={() => setPicking(false)} />}
      {/* Its stat block (or the creature picker) under the facts. */}
      <CreatureBlock c={creature} hidden={picking} />
      {!picking && !creature.picking && <>
          <div className="npc-note npc-background">
            <div className="npc-note-label">Background</div>
            <Description className="npc-note-text" label="Background" value={npc.background ?? ''} empty="None"
              placeholder="Who they are. @ links a place, an NPC…" onChange={background => save({ background: background.trim() ? background : undefined })} />
          </div>
          <div className="npc-note npc-developments">
            <div className="npc-note-label">Developments</div>
            <Description className="npc-note-text" label="Developments" value={npc.developments ?? ''} empty="None"
              placeholder="What changed in play" onChange={developments => save({ developments: developments.trim() ? developments : undefined })} />
          </div>
        </>}
      {menu && <Menu x={menu.x} y={menu.y} label="Attitude" onClose={() => setMenu(null)} items={attitudeMenu(npc.attitude, attitude => save({ attitude }))} />}
    </div>
  )
}

/** Where an NPC usually is: every place (not events) with its path, searched by name; double click or Enter picks. */
function PlacePicker({ current, onPick, onClose }: { current?: string; onPick: (id: string | undefined) => void; onClose: () => void }) {
  const locations = useAdventureStore(s => s.locations)
  const [search, setSearch] = useState('')
  const [pick, setPick] = useState<string | null>(current ?? null)
  const all = useMemo(() => [...locations]
    .map(l => ({ l, path: ancestorsOf(locations, l.id).map(a => a.name).join(' › ') }))
    .sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }) || byName(a.l, b.l)), [locations])
  const q = search.trim().toLowerCase()
  const rows = q ? all.filter(r => placeLabel(r.l, locations, r.l.name).toLowerCase().includes(q)) : all
  const cols = '1fr 1fr'
  return (
    <div className="npc-place-picker" aria-label="Place"
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      <div className="stat-block-4e record-compendium" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: 12 }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <input className="ghost sb-name" value={search} autoFocus placeholder="Place…" aria-label="Search places"
            onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }}
            onKeyDown={e => { const id = q ? rows[0]?.l.id : pick; if (e.key === 'Enter' && id) { e.preventDefault(); onPick(id) } }} />
          {current && <button className="btn btn-sm npc-place-none" title="No usual place" onClick={() => onPick(undefined)}>None</button>}
        </div>
        <div className="record-columns" style={{ gridTemplateColumns: cols }}><span>Name</span><span>In</span></div>
        <div style={{ overflowY: 'auto', minHeight: 0, maxHeight: 320 }}>
          {rows.length === 0
            ? <div className="record-empty">No matching places</div>
            : rows.map(({ l, path }) => (
              <div key={l.id} data-id={l.id} tabIndex={0} className={`record-row npc-place-row${pick === l.id ? ' active' : ''}`}
                style={{ gridTemplateColumns: cols }} title="Double click to choose"
                onClick={() => setPick(l.id)} onDoubleClick={() => onPick(l.id)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onPick(l.id) } }}>
                <span className="record-name">{l.id === current && <Icon name="check" label="Its place now" />} <PlaceName place={l} /></span>
                <span className="record-cell" style={{ color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{path || '–'}</span>
              </div>
            ))}
        </div>
        <RecordCount>{`${rows.length.toLocaleString()} of ${all.length.toLocaleString()}`}</RecordCount>
      </div>
    </div>
  )
}
