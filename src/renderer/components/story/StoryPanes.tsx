// The Story page's panes besides an event's (EventPane.tsx): the adventure's (nothing selected in the Parts table: its
// name, banner and description (moved from Home when it became the play dashboard, 2026-11-30), its levels, the party
// size it's designed for and its first level, each changed by double click, and where the story is; a one-shot, which
// has no adventure pane, shows the description in its Part's pane)
// and a Part's (a Part selected in the Parts table, or a Part's storyline with no event selected: its name and notes
// edited in place, its level, the places and NPCs its events link, its quests, its treasure plan).

import { useEffect, useRef, useState } from 'react'
import { useImage } from '../../hooks/use-image'
import type { PartInfo } from '@common/story'
import { designedPartySize, partLabel, partTitle, partOwnName } from '@common/story'
import { eventsOfPart, linkedByEvents, storyParts, whereOfEvents } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { InPlaceText } from '../shared/InPlaceText'
import { PopoutButton } from '../shared/popped-pane'
import { Description } from '../adventure/location-pane'
import { SectionHeader } from '../adventure/location-rows'
import { useActivePcs } from '../adventure/location-places'
import { savePart } from '../treasure/treasure-data'
import { QuestSection } from '../rewards/Quests'
import { PartTreasure } from '../rewards/PartTreasure'
import { Chips, Fact } from './EventPane'
import { LevelChip } from './level-chip'
import { LevelMark, markMenuItems } from './level-mark'
import { Menu } from '../adventure/location-menus'

const pcs = (n: number) => `${n} ${n === 1 ? 'PC' : 'PCs'}`

/** The levels a Part spans, lowest first (its plans: usually one). */
const levelRange = (info: PartInfo) => Array.from({ length: info.maxLevel - info.minLevel + 1 }, (_, i) => info.minLevel + i)

/** "Levels 1-4" (one level: "Level 3"). */
export function levelsText(min: number, max: number) {
  return max <= min ? `Level ${min}` : `Levels ${min}-${max}`
}

/**
 * "For 5 PCs · 4 today": the size the adventure is designed for, and the active PCs now. `onEditEnd` makes the size
 * editable in place (a one-shot's name bar: double click, or `editing` from its ⋯ menu).
 */
export function SizeMark({ editing, onEditEnd }: { editing?: boolean; onEditEnd?: () => void } = {}) {
  const adventure = useAdventureStore(s => s.adventure)
  const active = useActivePcs().length
  const size = designedPartySize(adventure)
  const title = `Designed for ${pcs(size)}; ${pcs(active)} active today (the PCs page)`
  if (!onEditEnd) return <span className="story-size" title={title}>For {pcs(size)} · {active} today</span>
  return (
    <span className="story-size" title={title}>
      For&nbsp;<InPlaceText key={editing ? 'edit' : 'shown'} className="story-party-size" value={String(size)} label="Party size"
        title="The party size it's designed for: budgets and difficulty use it (double click to change)" autoEdit={editing} onEditEnd={onEditEnd}
        onCommit={t => { const n = Math.round(Number(t)); if (n >= 1 && n <= 12) void window.api.adventure.update({ partySize: n }) }} />&nbsp;{size === 1 ? 'PC' : 'PCs'} · {active} today
    </span>
  )
}

/** Renames a Part: its own name, typed with or without "Part N:" (that comes from its place in the order). */
export function renamePart(info: PartInfo, text: string) {
  void savePart({ ...info.part, name: text.replace(/^Part\s+\d+\s*:\s*/i, '').trim() })
}

/**
 * The adventure's description, a note like a location's (Markdown shown formatted; @ links an entity), edited in place
 * by double click; saved after a pause (each save rebroadcasts the whole adventure).
 */
export function AdventureDescription({ description, className }: { description: string; className?: string }) {
  const [text, setText] = useState(description)
  const sent = useRef(description)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => { if (description !== sent.current) { sent.current = description; setText(description) } }, [description])
  const flush = () => { clearTimeout(timer.current); if (text !== sent.current) { sent.current = text; void window.api.adventure.update({ description: text }) } }
  const latestFlush = useRef(flush)
  latestFlush.current = flush
  useEffect(() => () => latestFlush.current(), [])
  const change = (markdown: string) => {
    setText(markdown)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => latestFlush.current(), 500)
  }
  return (
    <Description value={text} onChange={change} className={`location-summary-prose adventure-description${className ? ' ' + className : ''}`} label="Description"
      placeholder="Describe the adventure: its premise, its threads, what the party is after. @ links a location, an encounter, a creature…" />
  )
}

const pickBanner = async () => { const id = await window.api.image.importDialog(); if (id) await window.api.adventure.update({ bannerImageId: id }) }

export function AdventurePane() {
  const adventure = useAdventureStore(s => s.adventure)
  const banner = useImage(adventure?.bannerImageId)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const events = useAdventureStore(s => s.events)
  const links = useAdventureStore(s => s.eventLinks)
  const active = useActivePcs().length
  const setView = useUiStore(s => s.setView)
  const story = useStory()
  const size = designedPartySize(adventure)
  const now = storyParts(story, events, links)
  return (
    <div className="stat-block-4e location-summary story-adventure-pane" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }}>
        <InPlaceText className="sb-name story-adventure-name" value={adventure?.name ?? ''} shown={adventure?.name || 'Adventure'} label="Adventure name"
          title="Double click to rename" style={{ flex: '0 1 auto', minWidth: 0 }} onCommit={n => { if (n) void window.api.adventure.update({ name: n }) }} />
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          <button className="sb-icon-btn story-adventure-more" aria-label="More" aria-haspopup="menu" title="The banner image"
            onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4 }) }}><Icon name="ellipsis" /></button>
        </span>
        <span style={{ marginLeft: 'auto', fontWeight: 'normal', fontSize: 'var(--font-size-xs)', whiteSpace: 'nowrap' }}>{levelsText(story.levels.minLevel, story.levels.maxLevel)}</span>
      </div>
      {menu && <Menu x={menu.x} y={menu.y} label="Banner" onClose={() => setMenu(null)} items={[
        { label: banner ? 'Replace banner' : 'Add banner', icon: 'image', title: 'The adventure\'s banner image (decoration here)', onSelect: () => void pickBanner() },
        ...(banner ? [{ label: 'Remove banner', icon: 'image-off', onSelect: () => void window.api.adventure.update({ bannerImageId: undefined }) }] : []),
      ]} />}
      {banner && <div className="location-summary-art story-adventure-banner" style={{ backgroundImage: `url("${banner}")` }} />}
      <AdventureDescription description={adventure?.description ?? ''} />
      <div className="location-facts-lines">
        <Fact kind="size" icon="users" label="Party size">
          Designed for&nbsp;<InPlaceText className="story-party-size" value={String(size)} label="Party size"
            title="The party size it's designed for: budgets and difficulty use it (double click to change)"
            onCommit={t => { const n = Math.round(Number(t)); if (n >= 1 && n <= 12) void window.api.adventure.update({ partySize: n }) }} />&nbsp;{size === 1 ? 'PC' : 'PCs'}; {active} active today
        </Fact>
        <Fact kind="start" icon="flag" label="First level">
          Starts at level&nbsp;<InPlaceText className="story-start-level" value={String(story.startLevel)} label="First level"
            title="Where the story starts, until a level mark says otherwise (double click to change)"
            onCommit={t => { const n = Math.round(Number(t)); if (n >= 1 && n <= 30) void window.api.adventure.update({ startLevel: n }) }} />
        </Fact>
        <Fact kind="now" icon="map-pin" label="Where the story is: the Parts of its next events">
          {now.length
            ? now.map((p, i) => <span key={p.part.id}>{i > 0 && ', '}<a href="#" className="story-now-link" onClick={e => { e.preventDefault(); setView({ type: 'story', partId: p.part.id }) }}>{partTitle(p)}</a></span>)
            : <span style={{ color: 'var(--muted)' }}>{events.length ? 'Nothing left to happen' : 'No events yet'}</span>}
        </Fact>
      </div>
    </div>
  )
}

/**
 * A Part's pane: `onOpen` adds the open icon (in the Parts table), `onPopout` the pop-out icon (not in its own window).
 * A one-shot's (`oneShot`) is named by the adventure, renamed by double click; the Part's own name is kept, unshown.
 */
export function PartPane({ info, onOpen, onPopout, oneShot }: { info: PartInfo; onOpen?: () => void; onPopout?: () => void; oneShot?: boolean }) {
  const adventure = useAdventureStore(s => s.adventure)
  const events = useAdventureStore(s => s.events)
  const locations = useAdventureStore(s => s.locations)
  const npcs = useAdventureStore(s => s.npcs)
  const part = info.part
  const evs = eventsOfPart(events, part.id)
  const places = whereOfEvents(evs, locations)
  const people = linkedByEvents(evs, 'npc').filter(id => npcs.some(n => n.id === id))
  const done = evs.filter(e => e.done).length
  const story = useStory()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const entry = story.levels.levelOf('part', part.id)
  // Its level mark's menu (⋯, or a right click on its header).
  const contextMenu = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a, button, input, [contenteditable]')) return; e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }) }
  return <>
    <div className="stat-block-4e location-summary story-part-pane" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <div className="sb-header" style={{ gap: 6 }} onContextMenu={contextMenu}>
        {oneShot
          ? <InPlaceText className="sb-name story-part-pane-name" value={adventure?.name ?? ''} shown={adventure?.name || 'Adventure'} label="Adventure name"
              title="Double click to rename" style={{ flex: '0 1 auto', minWidth: 0 }} onCommit={n => { if (n) void window.api.adventure.update({ name: n }) }} />
          : <InPlaceText className="sb-name story-part-pane-name" value={partOwnName(part) ?? ''} shown={partOwnName(part) ?? ''} label="Part name"
              prefix={editing => partOwnName(part) || editing ? `${partLabel(info)}: ` : partLabel(info)}
              title="Double click to rename" style={{ flex: '0 1 auto', minWidth: 0 }} onCommit={t => renamePart(info, t)} />}
        <span className="sb-header-actions" style={{ marginLeft: 2 }}>
          {onPopout && <PopoutButton onClick={onPopout} />}
          {onOpen && <button className="sb-icon-btn story-part-open" onClick={onOpen} aria-label="Open its storyline" title="Open its storyline (Enter, or double click)"><Icon name="arrow-right" /></button>}
          <button className="sb-icon-btn story-part-more" aria-label="More" aria-haspopup="menu" title="Level mark"
            onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4 }) }}><Icon name="ellipsis" /></button>
        </span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontWeight: 'normal', fontSize: 'var(--font-size-xs)' }}>
          <LevelMark on="part" id={part.id} mark={part.levelMark} inEffect={entry.level} where="pane" />
          <LevelChip className="story-part-level" level={entry} max={info.maxLevel} inPart={part.id} />
        </span>
      </div>
      {menu && <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Part" items={markMenuItems('part', part.id, part.levelMark, 'pane')} />}
      {oneShot && <AdventureDescription description={adventure?.description ?? ''} className="story-one-shot-description" />}
      <Description className="location-summary-prose story-part-notes" value={part.notes ?? ''} onChange={notes => void savePart({ ...latestPart(part.id) ?? part, notes })}
        empty="No notes" label="Notes" placeholder="What this Part is about. @ links places, NPCs, events…" />
      <div className="location-facts-lines">
        {evs.length > 0 && <Fact kind="events" icon="zap" label="Events">{evs.length} {evs.length === 1 ? 'event' : 'events'}, {done} done</Fact>}
        {places.length > 0 && <Fact kind="places" icon="map-pin" label="Where its events happen">
          <Chips kind="location" ids={places} name={id => locations.find(l => l.id === id)?.name ?? ''} /></Fact>}
        {people.length > 0 && <Fact kind="npcs" icon="user" label="NPCs its events link">
          <Chips kind="npc" ids={people} name={id => npcs.find(n => n.id === id)?.name ?? ''} /></Fact>}
      </div>
    </div>
    <div className="stat-block-4e story-part-quests" style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
      <QuestSection partId={part.id} header={add => (
        <SectionHeader title="Quests">
          <button className="sb-icon-btn location-section-add story-add-quest" style={{ marginLeft: 'auto' }} aria-label="New quest"
            title="A quest: XP and treasure for reaching its goal (DMG p. 122)" onClick={add}><Icon name="plus" /></button>
        </SectionHeader>
      )} />
    </div>
    {levelRange(info).map(level => {
      // The level's plan is shared by every Part whose levels include it.
      const shared = story.parts.filter(p => p.part.id !== part.id && p.minLevel <= level && level <= p.maxLevel)
      return (
        <div key={level} className="stat-block-4e story-part-treasure" data-level={level} style={{ flexShrink: 0, fontSize: 12, lineHeight: 1.5 }}>
          <SectionHeader title={`Level ${level}'s plan`}>
            {shared.length > 0 && <span className="story-plan-shared" style={{ marginLeft: 'auto', fontWeight: 'normal', fontSize: 'var(--font-size-xs)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              title={`Level ${level}'s treasure plan is one for the whole level: ${shared.map(p => partTitle(p)).join(', ')} ${shared.length === 1 ? 'shares' : 'share'} it`}>
              shared with {shared.map(p => partLabel(p)).join(', ')}</span>}
          </SectionHeader>
          <PartTreasure info={info} level={level} plain />
        </div>
      )
    })}
  </>
}

const latestPart = (id: string) => useAdventureStore.getState().parts.find(p => p.id === id)

/** The pane over the events in no Part, with none selected. */
export function NoPartPane() {
  return (
    <div className="stat-block-4e story-no-part-pane"><div className="sb-header"><span className="sb-name">No part</span></div>
      <div style={{ padding: 'var(--space-6) var(--space-4)', textAlign: 'center', color: 'var(--muted)', fontStyle: 'italic' }}>Select an event; its menu moves it into a Part</div></div>
  )
}
