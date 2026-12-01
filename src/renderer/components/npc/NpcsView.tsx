// The NPCs page: the adventure's NPCs, laid out like the PCs page (a list beside the selected NPC's pane). Rows: token,
// name, attitude, place; dead ones greyed. + NPC makes one and types its name in the pane; Delete (the key, or the
// trash in the pane's header) asks first. New and Delete are only here: elsewhere an NPC shows in place of the pane
// its link is in (npc-host.tsx). The list is grouped by the story: under each Part (in story order) the NPCs its events'
// notes link, each NPC once, under the first Part linking it; then those only events in no Part link ("No part"); then
// "Not in the story yet" (`npcsByPart`).

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Npc } from '@common/types'
import { npcsByPart } from '@common/npcs'
import { placeLabel } from '@common/location-map'
import { eventsOfPart } from '@common/story-events'
import { partTitle } from '@common/story'
import { useStory } from '../../hooks/use-story'
import { useAdventureStore } from '../../stores/adventure-store'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { PoppedPlaceholder } from '../shared/popped-pane'
import { usePopoutStore } from '../../stores/popout-store'
import { CombatToken } from '../combat/CombatToken'
import { EntityOpenContext } from '../entities/entity-open'
import { NpcPane } from './NpcPane'
import { AttitudePill } from './npc-attitude'
import { createNpc } from './npc-data'
import { KnownAsName } from '../shared/known-as'
import '../creature/statblock.css'
import './npc.css'

// Columns: token, name, attitude, place. Names and places are capped (longer ones end in an ellipsis, the full text in the tooltip).
const NPC_COLUMNS = 'max-content fit-content(200px) max-content fit-content(180px)'
// A heading row, the row list, or a row: spans every column and lines its cells up with the list's columns.
const SUBGRID = { gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'subgrid' } as const

const typingIn = (t: HTMLElement) => t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable

export function NpcsView({ initialId }: { initialId?: string }) {
  const npcs = useAdventureStore(s => s.npcs)
  const locations = useAdventureStore(s => s.locations)
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Npc | null>(null)
  // Its own creature goes with it (main deletes it): the confirm names it.
  const ownCreature = useAdventureStore(s => deleting ? s.creatures.find(r => r.npcId === deleting.id)?.content.name : undefined)
  // Opened again from a link to another NPC: that one is selected.
  useEffect(() => { if (initialId) setSelectedId(initialId) }, [initialId])

  const events = useAdventureStore(s => s.events)
  const story = useStory()
  // The groups (by Part, then No part, then the rest), each searched; `rows` in the order shown.
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase()
    const shown = q ? npcs.filter(n => n.name.toLowerCase().includes(q)) : npcs
    const known = new Set(story.parts.map(p => p.part.id))
    return npcsByPart(shown, [
      ...story.parts.map(p => ({ partId: p.part.id, events: eventsOfPart(events, p.part.id) })),
      { partId: undefined, events: events.filter(e => !e.partId || !known.has(e.partId)) },
    ]).map(g => {
      const info = story.byId(g.partId)
      return { key: g.rest ? ':rest' : g.partId ?? ':none', title: g.rest ? 'Not in the story yet' : info ? partTitle(info) : 'No part', npcs: g.npcs }
    })
  }, [npcs, events, story, search])
  const rows = useMemo(() => groups.flatMap(g => g.npcs), [groups])
  // The selected NPC, or the first one listed.
  const selected = npcs.find(n => n.id === selectedId) ?? rows[0]
  const placeName = (id?: string) => { const l = id ? locations.find(x => x.id === id) : undefined; return l && placeLabel(l, locations) }
  // Its pane in its own window follows the selection.
  const popped = usePopoutStore(s => s.npcPopped)
  useEffect(() => { if (selected) usePopoutStore.getState().showNpc(selected.id) }, [selected?.id])

  const create = useCallback(async () => {
    const npc = await createNpc('New NPC')
    setSearch('')
    setSelectedId(npc.id)
    setRenamingId(npc.id)
  }, [])

  // The page's keys (nothing typed in, no dialog or menu open): N makes one, Delete deletes the selected one, j/k or the
  // arrows move the selection.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = e => {
    const t = e.target as HTMLElement
    if (deleting || typingIn(t) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"], [role="menu"]')) return
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); void create() }
    else if (e.key === 'Delete' && selected) { e.preventDefault(); setDeleting(selected) }
    else if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key) && rows.length) {
      e.preventDefault()
      const i = rows.findIndex(n => n.id === selected?.id)
      const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'j' || e.key === 'ArrowDown' ? 1 : -1)))]
      setSelectedId(next.id)
      document.querySelector<HTMLElement>(`.npc-row[data-id="${next.id}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => onKey.current(e)
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  const remove = async (npc: Npc) => {
    const i = rows.findIndex(n => n.id === npc.id)
    const next = rows[i + 1] ?? rows[i - 1]
    await window.api.entity.delete('npc', npc.id)
    setSelectedId(next?.id ?? null)
    setDeleting(null)
  }

  return (
    <div className="stat-block-4e compendium-split npc-library">
      <div className="compendium-list" style={{ flex: '0 1 auto' }}>
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <input className="ghost sb-name" value={search} placeholder="Search NPCs..." aria-label="Search NPCs"
            onChange={e => setSearch(e.target.value)} style={{ color: 'inherit', flex: 1 }} />
          <span className="sb-header-actions">
            <button className="btn btn-sm npc-new" onClick={() => void create()} title="New NPC (N)">+ NPC</button>
          </span>
        </div>
        {/* Empty for now: the band under the title bar, as on the PCs page. */}
        <div className="sb-subheader" style={{ flexShrink: 0, minHeight: 18 }} aria-hidden />
        {/* One grid for the headings and every row (rows are subgrids), so each column is as wide as its widest cell. */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', gridTemplateColumns: NPC_COLUMNS, columnGap: 'var(--space-2)', alignContent: 'start' }}>
          <div className="sb-columns" style={{ ...SUBGRID, position: 'sticky', top: 0, zIndex: 1, background: 'var(--background)' }}>
            {/* Over the token and the name. */}
            <span style={{ gridColumn: 'span 2' }}>Name</span>
            <span>Attitude</span>
            <span title="Where they are now">At</span>
          </div>
          {npcs.length === 0 ? (
            <div className="record-empty" style={{ gridColumn: '1 / -1', padding: 'var(--space-3)', color: 'var(--muted)' }}>No NPCs yet</div>
          ) : (
            groups.map(g => (
            <Fragment key={g.key}>
            <div className="npc-group-row" role="heading" aria-level={3} style={SUBGRID}><span style={{ gridColumn: '1 / -1' }}>{g.title}</span></div>
            <div className="striped-rows" role="list" style={SUBGRID}>
              {g.npcs.map(n => {
                const place = placeName(n.locationId)
                return (
                  <div key={n.id} role="listitem" data-id={n.id} className={`sb-list-row npc-row${n.dead ? ' dead' : ''}`} aria-selected={n.id === selected?.id}
                    onClick={() => setSelectedId(n.id)} title={n.dead ? 'Dead' : undefined}
                    style={{ ...SUBGRID, alignItems: 'center', padding: '2px var(--space-2)', cursor: 'pointer', ...(n.id === selected?.id ? { background: 'var(--active)' } : {}) }}>
                    <CombatToken name={n.name || '?'} imageId={n.imageId} tokenImageId={n.tokenImageId} hp={1} maxHp={1} size={30} hideHpRing isDead={n.dead} />
                    <span className="npc-row-name" title={n.name || undefined}>{n.name || <span style={{ color: 'var(--muted)' }}>Unnamed</span>}{n.knownAs?.trim() && <> <KnownAsName of={n} reserve /></>}</span>
                    <span className="npc-row-attitude">{n.attitude ? <AttitudePill attitude={n.attitude} /> : <span style={{ color: 'var(--muted)' }}>–</span>}</span>
                    <span className="npc-row-place" title={place}>{place ?? <span style={{ color: 'var(--muted)' }}>–</span>}</span>
                  </div>
                )
              })}
            </div>
            </Fragment>
            ))
          )}
        </div>
        <div style={{ color: 'var(--muted)', padding: 'var(--space-2)', flexShrink: 0, fontSize: 'var(--font-size-xs)' }}>
          {rows.length} of {npcs.length}
        </div>
      </div>

      <div className="compendium-preview">
        {/* A link to another NPC in its notes selects that one. */}
        <EntityOpenContext.Provider value={(kind, id) => { if (kind !== 'npc') return false; setSelectedId(id); return true }}>
          {popped
            ? <PoppedPlaceholder onBack={() => usePopoutStore.getState().closeNpc()} />
            : selected
            ? <NpcPane key={selected.id} id={selected.id} onDelete={() => setDeleting(selected)} onPopout={() => usePopoutStore.getState().popNpc(selected.id)}
                autoRename={renamingId === selected.id} onRenameEnd={() => setRenamingId(null)} />
            : <div className="record-empty" style={{ color: 'var(--muted)' }}>No NPC selected</div>}
        </EntityOpenContext.Provider>
      </div>

      {deleting && (
        <ConfirmDialog message={`Delete NPC "${deleting.name}"${ownCreature ? ` and its own creature "${ownCreature}"` : ''}? This cannot be undone.`}
          onConfirm={() => void remove(deleting)} onCancel={() => setDeleting(null)} />
      )}
    </div>
  )
}
