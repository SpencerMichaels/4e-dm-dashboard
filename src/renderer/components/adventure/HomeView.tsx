import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useAdventureStore, type AdventureState } from '../../stores/adventure-store'
import { useCombatStore } from '../../stores/combat-store'
import { useUiStore, type ViewMode } from '../../stores/ui-store'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { Icon } from '../shared/Icon'
import { useDisease } from '../disease/disease-refs'
import { ConditionPill, buildConditionLabel } from '../combat/ConditionPill'
import { formatConditionName } from '../../utils/combat-utils'
import dnd4e from '@common/rules/dnd4e'
import { conditionName, pcConditionKey } from '@common/rules/pc-conditions'
import { CombatToken } from '../combat/CombatToken'
import { useImage } from '../../hooks/use-image'
import { InPlaceText } from '../shared/InPlaceText'
import { Description } from './location-pane'
import { NpcPaneHost } from '../npc/npc-host'
import { Menu, type MenuItem } from './location-menus'
import './location-map.css'
import { isActivePc, partyLevel, pcLevel } from '@common/rules/party'
import { partyPlaces } from '@common/location-map'
import { ancestorsOf } from '@common/location-tree'
import { shortList, storyParts } from '@common/story-events'
import { isOneShot, partLabel, partTitle } from '@common/story'
import { useStory } from '../../hooks/use-story'
import { PcLevelWarning } from './level-warnings'
import { PcConditionsDialog } from './PcConditions'
import { encounterName } from './encounter-name'
import { combatTitleText, useCombatTitle } from '../combat/combat-title'
import { RECORD_STORAGE, RECORD_TYPES, type RecordType } from '@common/adventure-records'
import { listedCreatures } from '@common/npcs'
import type { Adventure, AdventureRecord, PcCondition, PcDisease } from '@common/types'

export function HomeView() {
  const adventureId = useAdventureStore((s) => s.adventureId)
  const [adventures, setAdventures] = useState<Adventure[]>([])
  const [creating, setCreating] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const setSystemPlugin = useUiStore((s) => s.setSystemPlugin)
  const skipAutoOpen = useUiStore((s) => s.skipAutoOpen)

  useEffect(() => {
    window.api.adventure.list().then((list: Adventure[]) => {
      setAdventures(list)
      // Auto-open most recent adventure if none active (unless user explicitly closed)
      if (!adventureId && !skipAutoOpen && list.length > 0) {
        handleOpen(list[0].id)
      }
    })
  }, [])

  if (adventureId) {
    return <AdventureHome />
  }

  const handleCreate = async () => {
    if (!name.trim()) return
    await window.api.adventure.create(name.trim())
    const plugin = await window.api.system.getRules()
    setSystemPlugin(plugin)
    setCreating(false)
    setName('')
  }

  const handleOpen = async (id: string) => {
    const adventure = await window.api.adventure.open(id)
    if (adventure) {
      const plugin = await window.api.system.getRules()
      setSystemPlugin(plugin)
    }
  }

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <h1 style={{ fontSize: 'var(--font-size-2xl)', marginBottom: 'var(--space-6)' }}>
        4e DM Dashboard
      </h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-4)' }}>
        No adventure is open. {adventures.length > 0 ? 'Open one below or create a new one' : 'Create one to start'}: encounters, locations and PCs belong to an adventure. The compendium pages and shared entries work without one.
      </p>

      {creating ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <input
            autoFocus
            placeholder="Adventure name"
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreate()}
          />
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button
              onClick={handleCreate}
              className="btn btn-primary"
            >
              Create
            </button>
            <button
              onClick={() => setCreating(false)}
              className="btn"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setCreating(true)}
          className="btn btn-primary" style={{ padding: 'var(--space-2) var(--space-6)', marginBottom: 'var(--space-6)' }}
        >
          + New Adventure
        </button>
      )}

      {adventures.length > 0 && (
        <div role="list" style={{ marginTop: 'var(--space-6)' }}>
          <h2 style={{ fontSize: 'var(--font-size-lg)', marginBottom: 'var(--space-3)', color: 'var(--text-secondary)' }}>
            Recent Adventures
          </h2>
          {adventures.map(c => (
            <div
              key={c.id}
              role="listitem"
              style={{
                display: 'flex', alignItems: 'center',
                background: 'var(--surface-raised)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                marginBottom: 'var(--space-2)',
              }}
            >
              <button
                onClick={() => handleOpen(c.id)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'left',
                  padding: 'var(--space-3) var(--space-4)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--muted)' }}>
                  Last opened {c.lastOpenedAt ? new Date(c.lastOpenedAt).toLocaleDateString() : 'Never'}
                </div>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(c.id) }}
                title="Delete adventure"
                aria-label="Delete adventure"
                style={{
                  padding: 'var(--space-2) var(--space-3)',
                  background: 'transparent', border: 'none',
                  cursor: 'pointer', color: 'var(--muted)',
                  fontSize: 'var(--font-size-sm)',
                  display: 'inline-flex',
                }}
              >
                <Icon name="trash" />
              </button>
            </div>
          ))}
        </div>
      )}

      {confirmDeleteId && (() => {
        const adventure = adventures.find(c => c.id === confirmDeleteId)
        return (
          <ConfirmDialog
            message={`Delete adventure "${adventure?.name ?? 'Unknown'}"? This cannot be undone.`}
            onConfirm={async () => {
              await window.api.adventure.delete(confirmDeleteId)
              setAdventures(prev => prev.filter(p => p.id !== confirmDeleteId))
              setConfirmDeleteId(null)
            }}
            onCancel={() => setConfirmDeleteId(null)}
          />
        )
      })()}
    </div>
  )
}

// The session board: a one-page reference for running the adventure. It never scrolls; its rows
// link to the pages where things are edited, and a few controls open dialogs that edit (a PC's
// diseases). Its panels are stat block panels with striped lists, like the compendium's. The
// adventure's banner image, like a location's, gives up its height first so the rest always fits.
// No edit mode, as on the Location page: the name and the description are edited in place by
// double click, and the banner's image is set or removed from its ⋯ (or a right click on it).
function AdventureHome() {
  const adventure = useAdventureStore((s) => s.adventure)
  // The main area doesn't pad the board (AppShell.module.css), so the banner reaches the window's edges; overflow clips
  // at the padding box, so the banner's bleed over the board's own padding still shows.
  return (
    <div className="home-board" style={{
      height: '100%', padding: '0 var(--space-6) var(--space-6)',
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
    }}>
      {adventure && <AdventureBanner name={adventure.name} imageId={adventure.bannerImageId} />}
      <CombatInProgress />
      {/* The description in the space left of the party: at least as tall as the party panel, and the height Recently
          changed leaves (it scrolls inside if longer). */}
      <div style={{ ...panel, flexGrow: 1, minHeight: 'min-content', display: 'flex', gap: 'var(--space-6)' }}>
        {/* A click on an NPC's link in it shows the NPC's pane in its place (Esc, or a click elsewhere on the board, goes back),
            at least 20em tall (as editing the description takes 12em; the banner gives up its height first). */}
        {adventure && <NpcPaneHost page=".home-board" className="home-npc" style={{ flex: '1 1 0', minWidth: 0, minHeight: '20em', contain: 'size', overflowY: 'auto' }}>
          <AdventureDescription description={adventure.description ?? ''} />
        </NpcPaneHost>}
        <Party />
      </div>
      <RecentlyChanged />
    </div>
  )
}

/**
 * The adventure's description, a note like a location's (Markdown shown formatted; `@` links an entity), edited in place
 * by double click (location-pane.tsx `Description`). It never sets the height of its row (size containment), editing
 * or not, so the board still fits and starting to edit moves nothing; it scrolls inside.
 */
function AdventureDescription({ description }: { description: string }) {
  // Typing shows at once; the adventure is saved after a pause (each save rebroadcasts the whole adventure).
  const [text, setText] = useState(description)
  const sent = useRef(description)
  const timer = useRef<ReturnType<typeof setTimeout>>()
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
    <Description value={text} onChange={change} className="home-description"
      placeholder="Describe the adventure: its premise, its threads, what the party is after. @ links a location, an encounter, a creature…"
      style={{ flex: '1 1 0', minWidth: 0, contain: 'size', overflowY: 'auto' }} />
  )
}

const pickBanner = async () => { const id = await window.api.image.importDialog(); if (id) await window.api.adventure.update({ bannerImageId: id }) }

// Below this height the banner is a bar: a dark overlay with the name and its icons on one line, as a location's scrolled down.
const BANNER_BAR = 64

/**
 * The adventure's name over its banner image (decoration only, never shown to players), up to 180px tall with the name
 * over a dark gradient at its foot; the first thing to shrink, down to a 32px bar, when the board needs the room.
 * Without an image, the name as a heading. Double click the name to rename the adventure; ⋯ right after it (also a right
 * click on the banner) sets, replaces or removes the image, as the Location page's ⋯ does.
 */
function AdventureBanner({ name, imageId }: { name: string; imageId?: string }) {
  const url = useImage(imageId)
  const ref = useRef<HTMLDivElement>(null)
  const [short, setShort] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setShort(el.clientHeight < BANNER_BAR)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [!!url])
  const items: MenuItem[] = [
    { label: url ? 'Replace banner' : 'Add banner', icon: 'image', title: 'The adventure\'s banner image (decoration on this page)', onSelect: () => void pickBanner() },
    ...(url ? [{ label: 'Remove banner', icon: 'image-off', onSelect: () => void window.api.adventure.update({ bannerImageId: undefined }) }] : []),
  ]
  const contextMenu = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a, button, [contenteditable]')) return; e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }) }
  const more = (className: string) => (
    <button className={className} aria-label="More" aria-haspopup="menu" title="The banner image"
      onMouseDown={e => e.stopPropagation()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 4 }) }}><Icon name="ellipsis" /></button>
  )
  const title = <InPlaceText value={name} label="Adventure name" title="Double click to rename" onCommit={n => { if (n) void window.api.adventure.update({ name: n }) }} />
  const menuEl = menu && <Menu x={menu.x} y={menu.y} label="Banner" items={items} onClose={() => setMenu(null)} />
  if (!url) return (
    <div className="home-heading" onContextMenu={contextMenu} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexShrink: 0, paddingTop: 'var(--space-6)', marginBottom: 'var(--space-4)' }}>
      <h1 style={{ fontSize: 'var(--font-size-2xl)', margin: 0 }}>{title}</h1>
      {more('btn btn-icon btn-sm')}
      {menuEl}
    </div>
  )
  return (
    <div ref={ref} className="stat-block-4e home-banner" onContextMenu={contextMenu} style={{
      position: 'relative', flex: '0 1 180px', minHeight: 32, overflow: 'hidden', margin: '0 calc(-1 * var(--space-6)) var(--space-4)',
      border: 'none', borderRadius: 0, background: `center / cover no-repeat url("${url}")`,
    }}>
      <div style={{ position: 'absolute', inset: 0, background: short ? 'var(--overlay)' : 'linear-gradient(to bottom, transparent 40%, var(--overlay))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 'var(--space-6)', right: 'var(--space-6)', bottom: short ? 0 : 8, top: short ? 0 : undefined, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--on-dark)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
        <h1 style={{ margin: 0, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: 'var(--font-display)', fontSize: short ? 'var(--font-size-lg)' : 'var(--font-size-2xl)', fontWeight: 600, textShadow: '0 1px 3px var(--overlay)' }}>
          {title}
        </h1>
        <span className="sb-header-actions" style={{ margin: 0, flexShrink: 0, filter: 'drop-shadow(0 1px 2px var(--overlay))' }}>
          {more('sb-icon-btn')}
        </span>
      </div>
      {menuEl}
    </div>
  )
}

const panel = { flexShrink: 0, marginBottom: 'var(--space-4)' }

function CombatInProgress() {
  const combat = useCombatStore((s) => s.combat)
  const setView = useUiStore((s) => s.setView)
  const title = useCombatTitle(combat)
  if (!combat) return null
  const name = combatTitleText(title) ?? 'Combat'
  const where = combat.phase === 'initiative-entry' ? 'Rolling initiative' : combat.phase === 'ended' ? 'Ended' : `Round ${combat.round}`
  return (
    <div className="stat-block-4e home-combat" style={{ ...panel, alignSelf: 'flex-start', minWidth: 560 }}>
      <div className="sb-header" style={{ alignItems: 'center', gap: 'var(--space-2)' }}>
        <span className="sb-name" style={{ flex: 1 }}><Icon name="swords" style={{ verticalAlign: '-0.125em' }} /> {name}</span>
        <span>{where}</span>
        <button className="btn btn-sm" onClick={() => setView({ type: 'combat' })} title="Back to the combat tracker (C)" style={{ color: 'inherit', font: 'inherit' }}>Resume</button>
      </div>
    </div>
  )
}

// Party columns: character, AC, Fort, Ref, Will, passive Perception, passive Insight, conditions.
const PARTY_COLUMNS = 'minmax(200px, 1fr) repeat(6, 36px) minmax(120px, auto)'

/** The active PCs' numbers the DM asks about at the table, from their imported sheets. A row opens the PCs page. */
function Party() {
  const pcs = useAdventureStore((s) => s.playerCharacters)
  const setView = useUiStore((s) => s.setView)
  const combat = useCombatStore((s) => s.combat)
  const [conditionsOf, setConditionsOf] = useState<string | null>(null)
  const active = pcs.filter(isActivePc)
  const level = partyLevel(pcs)
  const conditionsPc = pcs.find(pc => pc.id === conditionsOf)
  const toPcs = () => setView({ type: 'entity-list', entityType: 'player-character' })
  const num = (n: number | undefined) => <span>{n ?? <span style={{ color: 'var(--muted)' }}>–</span>}</span>

  return (
    <div className="stat-block-4e home-party" style={{ flexShrink: 0, marginLeft: 'auto', alignSelf: 'flex-start', minWidth: 560 }}>
      <div className="sb-header" style={{ alignItems: 'center', gap: 'var(--space-2)' }}>
        <span className="sb-name" style={{ flex: 1 }}>Party{level != null && ` (Level ${level})`}</span>
        <span>{active.length} {active.length === 1 ? 'Player' : 'Players'}</span>
      </div>
      <PartyWhere />
      {active.length === 0 ? (
        <div style={{ padding: 'var(--space-2)', color: 'var(--muted)', fontSize: 'var(--font-size-xs)' }}>
          No active PCs. Add or import them on the <button className="btn btn-sm" onClick={toPcs}>PCs</button> page.
        </div>
      ) : <>
        <div className="sb-columns" style={{ gridTemplateColumns: PARTY_COLUMNS }}>
          <span>Character</span>
          <span title="Armor Class">AC</span><span title="Fortitude">Fort</span><span title="Reflex">Ref</span><span title="Will">Will</span>
          <span title="Passive Perception">Perc</span><span title="Passive Insight">Ins</span>
          <span>Conditions</span>
        </div>
        <div className="striped-rows" role="list">
          {active.map(pc => {
            const sheet = pc.sheet
            const open = () => setConditionsOf(pc.id)
            // In combat, the encounter's own conditions on this PC, on top of its lasting ones (those were carried in).
            const combatant = combat && Object.values(combat.combatants).find(c => c.entityId === pc.id)
            const encounterOnly = (combatant?.conditions ?? []).filter(c => !c.carried && c.conditionId !== 'reacted')
            return (
              <div key={pc.id} role="listitem" className="sb-list-row" onClick={toPcs} title="Open the PCs page" style={{ gridTemplateColumns: PARTY_COLUMNS, cursor: 'pointer', padding: '3px var(--space-2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <CombatToken name={pc.name || '?'} imageId={pc.imageId} tokenImageId={pc.tokenImageId} hp={1} maxHp={1} size={36} hideHpRing={!!pc.color} solidRingColor={pc.color} />
                  <div style={{ minWidth: 0 }}>
                    <b>{pc.name || 'Unnamed Character'}</b>
                    {pc.playerName && <span style={{ color: 'var(--muted)' }}> ({pc.playerName})</span>}
                    <div style={{ color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {[pcLevel(pc) != null ? `Level ${pcLevel(pc)}` : 'No level', sheet?.race, sheet?.class].filter(Boolean).join(' ')}{sheet ? '' : ' (no sheet)'}
                      <PcLevelWarning pc={pc} partyLevel={level} />
                    </div>
                  </div>
                </div>
                {num(sheet?.defenses.ac)}
                {num(sheet?.defenses.fortitude)}
                {num(sheet?.defenses.reflex)}
                {num(sheet?.defenses.will)}
                {num(sheet?.passivePerception)}
                {num(sheet?.passiveInsight)}
                {/* Lasting conditions open the PC's conditions dialog; the + adds one. */}
                <div className="home-pc-conditions" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, whiteSpace: 'normal' }}>
                  {(pc.conditions ?? []).map(c => <LastingCondition key={pcConditionKey(c)} condition={c} onOpen={open} />)}
                  {encounterOnly.map((c, i) => {
                    const name = formatConditionName(c.conditionId, dnd4e.conditions, c.customName)
                    return <ConditionPill key={c.conditionId + i} conditionId={c.conditionId} customColor={c.customColor} customIcon={c.customIcon} damageType={c.customDescription} title={`${name}: this encounter only`}
                      label={buildConditionLabel({ conditionId: c.conditionId, name, value: c.value, customDescription: c.customDescription, damageType: c.customDescription })} />
                  })}
                  <button className="btn btn-icon btn-sm" aria-label="Add a condition" title="Add a lasting condition, disease, or effect for this PC"
                    onClick={(e) => { e.stopPropagation(); open() }}><Icon name="plus" /></button>
                </div>
              </div>
            )
          })}
        </div>
      </>}
      {conditionsPc && <PcConditionsDialog pc={conditionsPc} onClose={() => setConditionsOf(null)} />}
    </div>
  )
}

/**
 * Where the party is, under the Party panel's title: the path of places to the active PCs' place, or each PC's place
 * when they are split; each place a link to its page. At the right, the Parts where the story is (storyParts: "Part 2:
 * The Old Chapel" for one, "Part 2, Part 3" for two, "Part 2 +2" for more, the rest in the tooltip), each a link to it on
 * the Story page (not in a one-shot, isOneShot). Nothing while there is neither.
 */
function PartyWhere() {
  const locations = useAdventureStore((s) => s.locations)
  const pcs = useAdventureStore((s) => s.playerCharacters)
  const events = useAdventureStore((s) => s.events)
  const links = useAdventureStore((s) => s.eventLinks)
  const story = useStory()
  const setView = useUiStore((s) => s.setView)
  const at = partyPlaces(locations, pcs)
  // A one-shot's Part is the whole story: not named here.
  const now = isOneShot(story) ? [] : storyParts(story, events, links)
  const { shown, more } = shortList(now)
  if (!at.length && !now.length) return null
  const link = (id: string, key?: string) => (
    <a key={key ?? id} href="#" className="home-party-place" onClick={e => { e.preventDefault(); setView({ type: 'location', locationId: id }) }}
      style={{ color: 'inherit' }}>{locations.find(l => l.id === id)?.name || 'Unnamed location'}</a>
  )
  const parts = at.length === 1
    ? [...ancestorsOf(locations, at[0]).map(l => l.id), at[0]].map((id, i) => <span key={id}>{i > 0 && ' › '}{link(id)}</span>)
    : at.map((id, i) => <span key={id}>{i > 0 && ' · '}{pcs.filter(isActivePc).filter(pc => pc.locationId === id).map(pc => pc.name || '?').join(', ')}: {link(id)}</span>)
  return (
    <div className="sb-subheader home-party-where" style={{ justifyContent: 'flex-start', gap: 4, whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {at.length > 0 && <>
        <Icon name="map-pin" style={{ verticalAlign: '-0.125em', flexShrink: 0 }} />
        <span className="home-party-places" style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }} title={at.length === 1 ? 'Where the party is' : 'Where the PCs are (the party is split)'}>{parts}</span>
      </>}
      {now.length > 0 && (
        <span className="home-story-parts" title={now.length === 1 ? 'Where the story is: its next event is in this Part' : `Where the story is: its next events are in ${now.map(p => partTitle(p)).join(', ')}`}
          style={{ marginLeft: 'auto', paddingLeft: 'var(--space-3)', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, maxWidth: '50%', overflow: 'hidden' }}>
          <Icon name="scroll-text" style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {shown.map((p, i) => <span key={p.part.id}>{i > 0 && ', '}<a href="#" className="home-story-part" onClick={e => { e.preventDefault(); setView({ type: 'story', partId: p.part.id }) }}
              style={{ color: 'inherit' }}>{now.length === 1 ? partTitle(p) : partLabel(p)}</a></span>)}
            {more > 0 && <span className="home-story-more"> +{more}</span>}
          </span>
        </span>
      )}
    </div>
  )
}

/** A chip for one of a PC's lasting conditions; it opens the PC's conditions dialog. */
function LastingCondition({ condition, onOpen }: { condition: PcCondition; onOpen: () => void }) {
  const chip = (className: string, title: string, label: React.ReactNode) => (
    <button className={`btn btn-sm home-pc-condition ${className}`} onClick={(e) => { e.stopPropagation(); onOpen() }} title={title}>{label}</button>
  )
  switch (condition.kind) {
    case 'disease': return <LastingDisease carried={condition} chip={chip} />
    case 'condition': return chip('home-pc-status', condition.note ? `Until ${condition.note}` : 'Lasting condition', conditionName(condition.conditionId))
    case 'effect': return chip('home-pc-effect', condition.description ?? 'Effect', condition.name)
  }
}

function LastingDisease({ carried, chip }: { carried: PcDisease; chip: (className: string, title: string, label: React.ReactNode) => React.ReactNode }) {
  const disease = useDisease(carried)
  if (disease === undefined) return null
  return chip('home-pc-disease', 'Stages and Endurance checks',
    <>{disease?.name ?? 'Unknown disease'} <span style={{ color: 'var(--muted)' }}>{carried.stage === 'exposed' ? 'exposed' : `stage ${carried.stage}`}</span></>)
}

const RECORD_LABELS: Record<RecordType, string> = { creature: 'Creatures', item: 'Items', trap: 'Traps', disease: 'Diseases', template: 'Templates', theme: 'Themes', challenge: 'Skill Challenges' }
// Every row has this height, so the rows that fit the remaining height can be counted.
const ROW_HEIGHT = 24
// The rows Recently changed shows at most (fewer if no kind has that many, or if they don't fit), and the height of its
// heading and panel title bars above them; the description takes the rest of the board.
const RECENT_ROWS = 5
const RECENT_HEADINGS = 72

interface RecentRow { key: string; name: string; updatedAt: string; view: ViewMode }
interface RecentColumn { label: string; rows: RecentRow[] }

const newestFirst = (rows: RecentRow[]) => rows.filter(r => r.updatedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

/** The adventure's most recently changed entries (by the DM or the agent), a column per kind, up to five each. */
function RecentlyChanged() {
  const state = useAdventureStore()
  const setView = useUiStore((s) => s.setView)
  const columns = useMemo(() => {
    const all: RecentColumn[] = [
      { label: 'Encounters', rows: state.encounters.map(e => ({ key: e.id, name: encounterName(e, [...state.locations, ...state.events]), updatedAt: e.updatedAt, view: { type: 'encounter', encounterId: e.id } })) },
      { label: 'Locations', rows: state.locations.map(l => ({ key: l.id, name: l.name, updatedAt: l.updatedAt, view: { type: 'location', locationId: l.id } })) },
      ...RECORD_TYPES.map((type): RecentColumn => ({
        label: RECORD_LABELS[type],
        // (An NPC's own creature is its NPC's, not listed.)
        rows: listedCreatures(state[RECORD_STORAGE[type].storeKey as keyof AdventureState] as AdventureRecord<{ name: string }>[])
          .map(r => ({ key: r.id, name: r.content.name, updatedAt: r.updatedAt, view: { type: 'compendium', kind: type, id: r.id } })),
      })),
    ]
    return all.map(c => ({ ...c, rows: newestFirst(c.rows) })).filter(c => c.rows.length > 0)
  }, [state])

  // How many rows fit under the panel title bars.
  const listRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(0)
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const measure = () => setFit(Math.floor(el.clientHeight / ROW_HEIGHT))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [columns.length > 0])

  if (columns.length === 0) return null
  const rows = Math.min(RECENT_ROWS, Math.max(...columns.map(c => c.rows.length)))
  // A panel per kind, side by side: each its own list, so rows across panels don't read as one row.
  return (
    <nav className="home-recent" aria-label="Recently changed" style={{ flex: `0 0 ${RECENT_HEADINGS + rows * ROW_HEIGHT}px`, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <h2 style={{ fontSize: 'var(--font-size-lg)', marginBottom: 'var(--space-2)' }}>Recently changed</h2>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `repeat(${columns.length}, minmax(0, 220px))`, gridTemplateRows: 'minmax(0, 1fr)', gap: 'var(--space-3)' }}>
        {columns.map((c, i) => (
          <div key={c.label} className="stat-block-4e home-recent-kind" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="sb-header">
              <span className="sb-name" style={{ minWidth: 0 }}>{c.label}</span>
            </div>
            <div ref={i === 0 ? listRef : undefined} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <div className="striped-rows" role="list">
                {c.rows.slice(0, Math.min(fit, RECENT_ROWS)).map(r => (
                  <div key={r.key} role="listitem" className="sb-list-row sb-row-link" style={{ height: ROW_HEIGHT }}>
                    <button className="sb-row-button" onClick={() => setView(r.view)} title={`${r.name}, changed ${when(r.updatedAt)}`}>{r.name}</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </nav>
  )
}

/** The time for today, otherwise the date. */
function when(iso: string): string {
  const d = new Date(iso)
  return d.toDateString() === new Date().toDateString()
    ? `today ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString()
}
