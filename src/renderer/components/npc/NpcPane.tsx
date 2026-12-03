// An NPC's pane, wherever it shows: the NPCs page beside its list, and in place of another pane when a link to it is
// clicked there (npc-host.tsx; Esc goes back). No edit mode: the name and the three notes are edited in place by double
// click (Background, Developments, Tactics); what it carries (Treasure.npcId) under them; the portrait and token through the PC's image editor; the attitude from a small menu; where they are now from a
// picker in the pane (state: on Play too; main keeps the history), Hidden from players (an ambush) beside it, and With
// (a companion going with a PC) from a menu; its creature as a line among the facts, its stat block under them (NpcCreature.tsx). The monitor in its
// header shows its portrait and name on the Player window (nothing else). Dead is the skull in its
// header (a toggle), Delete the trash (only on the NPCs page). Known as (@common/known-as) is a line among the facts,
// edited in place; while it hides the name, the header shows it after the name and the eye-off reveals it.

import { useEffect, useRef, useState } from 'react'
import type { Npc } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { isActivePc } from '@common/rules/party'
import { moveNpcs } from '../adventure/location-places'
import { useFocusedTab, useStage } from '../../stores/play-store'
import { useLiveRecord } from '../treasure/treasure-data'
import { TreasureSection } from '../treasure/TreasureSection'
import { CreatureImageEditor } from '../shared/CreatureImageEditor'
import { InPlaceText } from '../shared/InPlaceText'
import { KnownAsName, RevealButton } from '../shared/known-as'
import { hiddenAs } from '@common/known-as'
import { Icon } from '../shared/Icon'
import { PopoutButton } from '../shared/popped-pane'
import { NoRecordHeader, useRecordHeader, useRecordHeaderSlots } from '../shared/record-header'
import { Menu } from '../adventure/location-menus'
import { Description } from '../adventure/location-pane'
import { PlacePicker } from '../adventure/place-picker'
import { useOpenEntity } from '../entities/entity-open'
import { PlaceName } from '../entities/place-ref'
import { placeLabel } from '@common/location-map'
import { ATTITUDE_TITLE, AttitudePill, attitudeMenu } from './npc-attitude'
import { CreatureBlock, CreatureFact, useCreatureControls } from './NpcCreature'
import { OpenPageButton, useViewOnly } from '../shared/view-only'
import '../creature/statblock.css'
import './npc.css'

const KNOWN_AS_TITLE = 'Known as: what players call them until the name is revealed'
const WITH_TITLE = 'With the party: a companion goes where its PC goes, is in its tab\'s Cast and fights on the party\'s side'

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
  // A host showing it as itself (the dashboard's Notes): its controls first among the title bar's icons.
  const host = useRecordHeader()
  const slots = useRecordHeaderSlots()
  // On Play (shared/view-only.tsx): the stage and the reveal (play), no editing controls; its page by the arrow.
  const viewOnly = useViewOnly()
  const place = useAdventureStore(s => npc.locationId ? s.locations.find(l => l.id === npc.locationId) : undefined)
  const locations = useAdventureStore(s => s.locations)
  const open = useOpenEntity()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [withMenu, setWithMenu] = useState<{ x: number; y: number } | null>(null)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const withPc = npc.with ? pcs.find(p => p.id === npc.with) : undefined
  const [picking, setPicking] = useState(false)
  const creature = useCreatureControls(npc, save)
  // The Player window's stage is the focused dashboard tab's.
  const focused = useFocusedTab()
  const onStage = useStage(focused?.id).stage.includes(`npc:${npc.id}`)
  // One picker at a time: the creature's closes the place's.
  useEffect(() => { if (creature.picking) setPicking(false) }, [creature.picking])
  const deadTitle = npc.dead ? 'Dead (click: alive)' : 'Mark dead'
  return <NoRecordHeader>
    <div className={`stat-block-4e npc-pane${npc.dead ? ' dead' : ''}`} data-id={npc.id}>
      <div className="sb-header" style={{ gap: 6 }}>
        {slots.lead}
        <InPlaceText className="sb-name npc-pane-name" value={npc.name} label="Name" title={viewOnly ? `${npc.name || 'Unnamed'} (double click to rename)` : 'Double click to rename'} placeholder="Unnamed" style={{ flex: '0 1 auto', minWidth: 0 }}
          autoEdit={autoRename} onEditEnd={onRenameEnd} onCommit={name => { if (name) save({ name }) }} />
        <span className="sb-header-actions" style={{ marginLeft: 2, marginRight: hiddenAs(npc) ? 0 : undefined }}>
          {host}
          {onPopout && <PopoutButton onClick={onPopout} />}
          {viewOnly && <OpenPageButton view={{ type: 'npcs', id: npc.id }} title="NPCs page" className="npc-pane-page" />}
          {slots.after}
          {/* On the focused dashboard tab's stage (theater inserts, @common/play-player), named as players know it; again takes it off. */}
          <button className="sb-icon-btn npc-pane-show" aria-pressed={onStage} aria-label={onStage ? 'Take off stage' : 'Put on stage'} title={onStage ? 'On stage (click: off)' : 'Put on stage'}
            onClick={() => void window.api.play.player({ kind: 'stage', who: `npc:${npc.id}` }, focused?.id)}><Icon name="monitor" /></button>
          {/* A fixed slot (2026-12-01: one order in every pane), kept unseen without a known-as name, so no other icon
              moves. Revealed everywhere at once (every combat too: main follows the record). */}
          <RevealButton of={npc} reserve className="sb-icon-btn npc-pane-reveal" onToggle={revealed => save({ nameRevealed: revealed || undefined })} />
          {/* Dead is state, not detail: a toggle on Play too (shared/view-only.tsx). */}
          <button className="sb-icon-btn npc-pane-dead" aria-pressed={!!npc.dead} aria-label="Dead" title={deadTitle}
            onClick={() => save({ dead: npc.dead ? undefined : true })}><Icon name="skull" /></button>
          {onDelete && <button className="sb-icon-btn npc-pane-delete" aria-label="Delete NPC" title="Delete NPC (Del)" onClick={onDelete}><Icon name="trash" /></button>}
        </span>
        {/* After the icons, so revealing (it goes) moves no button. */}
        <KnownAsName of={npc} className="npc-pane-known-as" style={{ flex: '0 1 auto', marginRight: 'auto' }} />
      </div>
      <div className="npc-pane-top">
        <div className="npc-pane-images">
          <CreatureImageEditor imageId={npc.imageId} tokenImageId={npc.tokenImageId} tokenCrop={npc.tokenCrop}
            onImageChange={imageId => save({ imageId })} onTokenChange={(tokenImageId, tokenCrop) => save({ tokenImageId, tokenCrop })}
            facing={npc.facing} onFacingChange={facing => save({ facing })} />
        </div>
        <div className="npc-pane-facts">
          <div className="npc-pane-fact">
            <span className="npc-pane-fact-icon" title={KNOWN_AS_TITLE}><Icon name="venetian-mask" label="Known as" /></span>
            {/* Muted once revealed: kept for reference. */}
            <InPlaceText className={`npc-pane-known-as-text${npc.knownAs && npc.nameRevealed ? ' revealed' : ''}`} value={npc.knownAs ?? ''} label="Known as"
              title={`${KNOWN_AS_TITLE} (double click to change)`} placeholder="Not set"
              onCommit={knownAs => save({ knownAs: knownAs || undefined })} />
          </div>
          <div className="npc-pane-fact">
            <span className="npc-pane-fact-icon" title={ATTITUDE_TITLE}><Icon name="handshake" label="Attitude" /></span>
            {viewOnly
              ? <span className="npc-attitude-shown" title={ATTITUDE_TITLE} style={npc.attitude ? undefined : { color: 'var(--muted)' }}>{npc.attitude ? <AttitudePill attitude={npc.attitude} /> : 'Not set'}</span>
              : <button className={`ghost npc-attitude-btn${npc.attitude ? '' : ' unset'}`} aria-haspopup="menu" title={ATTITUDE_TITLE}
              onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4 }) }}>
              {npc.attitude ? <AttitudePill attitude={npc.attitude} /> : 'Not set'}
            </button>}
          </div>
          <div className="npc-pane-fact">
            <span className="npc-pane-fact-icon" title="At: where they are now"><Icon name="map-pin" label="At" /></span>
            {place
              ? <a href="#" className="npc-pane-place" title={`Open ${placeLabel(place, locations)}`} onClick={e => { e.preventDefault(); open('location', place.id) }}><PlaceName place={place} /></a>
              : <span className="npc-pane-place none">No place</span>}
            {/* Where they are is state (play moves them): on Play too. */}
            <button className="npc-icon-btn npc-pane-place-pick" aria-pressed={picking} aria-label="Move to…" title="Move to…"
              onClick={() => { creature.setPicking(false); setPicking(p => !p) }}><Icon name="move" /></button>
          </div>
          <div className="npc-pane-fact">
            <span className="npc-pane-fact-icon" title={WITH_TITLE}><Icon name="users" label="With" /></span>
            {/* A companion (state: on Play too): it goes where its PC goes. */}
            <button className={`ghost npc-with-btn${withPc ? '' : ' unset'}`} aria-haspopup="menu" title={WITH_TITLE}
              onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setWithMenu({ x: r.left, y: r.bottom + 4 }) }}>
              {withPc ? `With ${withPc.name || 'a PC'}` : 'Not with the party'}
            </button>
          </div>
          <CreatureFact c={creature} />
        </div>
      </div>
      {/* Where an NPC is now: every place with its path, searched by name or key; main keeps where they came from. */}
      {picking && <PlacePicker cls="npc-place" chosen={npc.locationId ? [npc.locationId] : []} chosenLabel="Its place now"
        onPick={locationId => { void moveNpcs([npc.id], locationId); setPicking(false) }} onNone={npc.locationId ? () => { void moveNpcs([npc.id], null); setPicking(false) } : undefined}
        noneTitle="No place" onClose={() => setPicking(false)} />}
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
          <div className="npc-note npc-tactics">
            <div className="npc-note-label">Tactics</div>
            <Description className="npc-note-text" label="Tactics" value={npc.tactics ?? ''} empty="None"
              placeholder="How they fight or scheme" onChange={tactics => save({ tactics: tactics.trim() ? tactics : undefined })} />
          </div>
          <NpcCarries npc={npc} />
        </>}
      {menu && <Menu x={menu.x} y={menu.y} label="Attitude" onClose={() => setMenu(null)} items={attitudeMenu(npc.attitude, attitude => save({ attitude }))} />}
      {withMenu && <Menu x={withMenu.x} y={withMenu.y} label="With" onClose={() => setWithMenu(null)} items={[
        ...pcs.filter(isActivePc).map(pc => ({ label: `With ${pc.name || 'Unnamed'}`, dot: pc.color ?? 'var(--muted)', checked: npc.with === pc.id,
          title: `Goes where ${pc.name || 'this PC'} goes (now there too)`, onSelect: () => save({ with: pc.id }) })),
        ...(npc.with ? [{ label: 'Leave the party', icon: 'user-minus', separated: true, onSelect: () => save({ with: undefined }) }] : []),
      ]} />}
    </div>
  </NoRecordHeader>
}

/**
 * What the NPC carries (Treasure.npcId): its treasure rows, and on the reference pages adding an item or currency as a
 * place's treasure is added (adding is detail: on Play only the rows, each found or not). At the level of where the NPC
 * is now; End Combat offers it once the NPC is defeated.
 */
function NpcCarries({ npc }: { npc: Npc }) {
  return (
    <div className="npc-note npc-carries">
      <TreasureSection place={{ npcId: npc.id }} label={<div className="npc-note-label">Carries</div>} />
    </div>
  )
}
