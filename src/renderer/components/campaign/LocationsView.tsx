// The Locations page: the campaign's places as a tree (a room in a crypt in a town, by `Location.parentId`), laid out
// like a compendium page: the tree with its columns (its encounter's level and difficulty, its traps, what its treasure
// not yet found is worth) beside the selected place as its page reads, compact (LocationView). Click selects, double click renames,
// Enter or the banner's open icon opens its page. Events (`Location.event`) are rows too, after the places beside them,
// marked with a bolt; they hold nothing. Drag a row onto another to move it inside, or onto the headings to
// move it to the top level. Keys, with the list focused: j/k or the arrows move, h/l collapse and expand (h on a
// collapsed place goes to its parent), Enter opens, r renames, Delete deletes; n makes a place inside the selected one
// (beside an event), N one beside it.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Location } from '@common/types'
import { canMoveInto, parentOf, treeRows, type TreeRow } from '@common/location-tree'
import { useCampaignStore } from '../../stores/campaign-store'
import { useUiStore } from '../../stores/ui-store'
import { useCampaignActions } from '../../hooks/use-campaign'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { useEncounterXp } from '../rewards/encounter-xp'
import { gp, useParty, usePlaces } from '../treasure/treasure-data'
import { useItemFacts } from '../treasure/item-refs'
import { treasureShare } from '@common/rules/treasure'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { Icon } from '../shared/Icon'
import { LocationView } from './LocationEditor'
import { EncounterCell } from './location-places'
import '../creature/statblock.css'

// Columns: location (indented by depth), encounter, traps, treasure.
const COLUMNS = 'minmax(160px, 1fr) max-content max-content max-content'
const SUBGRID = { gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'subgrid' } as const
const FITS = { overflow: 'visible' } as const
const INDENT = 16
// The chevron's width, and a leaf's blank in its place, so names at one depth line up.
const TOGGLE = 16
const COLLAPSED_KEY = 'locations-collapsed'

const now = () => new Date().toISOString()
const saveLocation = (l: Location, patch: Partial<Location>) => window.api.entity.save('location', { ...l, ...patch, updatedAt: now() })

/** The places whose contents are hidden in the tree; remembered in this window, a convenience. */
function useCollapsed(): [Set<string>, (id: string, collapse: boolean) => void] {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try { const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]'); return new Set(Array.isArray(v) ? v : []) } catch { return new Set() }
  })
  const set = (id: string, collapse: boolean) => setCollapsed(c => {
    if (c.has(id) === collapse) return c
    const next = new Set(c)
    if (collapse) next.add(id); else next.delete(id)
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next])) } catch { /* not remembered */ }
    return next
  })
  return [collapsed, set]
}

export function LocationsView() {
  const locations = useCampaignStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const { createLocation } = useCampaignActions()
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useCollapsed()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Location | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const dragId = useRef<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const xp = useEncounterXp()
  const party = useParty()
  const worth = useUnfoundWorth()

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return treeRows(locations, collapsed, q ? l => l.name.toLowerCase().includes(q) : undefined)
  }, [locations, collapsed, search])
  const selected = locations.find(l => l.id === selectedId) ?? rows[0]?.location
  const index = rows.findIndex(r => r.location.id === selected?.id)

  // The selected row stays in view as the keys move it.
  useEffect(() => {
    if (selected) listRef.current?.querySelector(`[data-id="${CSS.escape(selected.id)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selected?.id])
  useEffect(() => { listRef.current?.focus() }, [])

  const create = async (parentId: string | undefined, event?: boolean) => {
    const l = await createLocation(event ? 'New Event' : 'New Location', parentId, event)
    if (parentId) setCollapsed(parentId, false)
    setSearch('')
    setSelectedId(l.id)
    setRenamingId(l.id)
  }
  // An event holds nothing: inside one means beside it.
  const holder = selected && (selected.event ? parentOf(locations, selected) : selected.id)
  const createInside = () => void create(holder)
  const createBeside = () => void create(selected ? parentOf(locations, selected) : undefined)
  const createEvent = () => void create(holder, true)
  const holderName = holder ? locations.find(l => l.id === holder)?.name : undefined
  useHotkeys([{ key: 'n', handler: createInside }, { key: 'N', shift: true, handler: createBeside }])

  const open = (l: Location) => setView({ type: 'location', locationId: l.id })
  const move = (id: string, parentId: string | undefined) => {
    const l = locations.find(x => x.id === id)
    if (!l || parentOf(locations, l) === parentId || !canMoveInto(locations, id, parentId)) return
    if (parentId) setCollapsed(parentId, false)
    void saveLocation(l, { parentId })
  }

  // The list's own keys (not window hotkeys: j is End Turn in combat).
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
    const row = rows[index]
    const select = (r?: TreeRow<Location>) => { if (r) setSelectedId(r.location.id) }
    const handled = (() => {
      switch (e.key) {
        case 'j': case 'ArrowDown': select(rows[Math.min(rows.length - 1, index + 1)]); return true
        case 'k': case 'ArrowUp': select(rows[Math.max(0, index - 1)]); return true
        case 'l': case 'ArrowRight':
          if (!row?.hasChildren) return true
          if (collapsed.has(row.location.id) && !search) setCollapsed(row.location.id, false); else select(rows[index + 1])
          return true
        case 'h': case 'ArrowLeft': {
          if (!row) return true
          if (row.hasChildren && !collapsed.has(row.location.id) && !search) setCollapsed(row.location.id, true)
          else { const p = parentOf(locations, row.location); if (p) setSelectedId(p) }
          return true
        }
        case 'Enter': if (row) open(row.location); return true
        case 'r': case 'F2': if (row) setRenamingId(row.location.id); return true
        case 'Delete': if (row) setDeleting(row.location); return true
      }
      return false
    })()
    if (handled) { e.preventDefault(); e.stopPropagation() }
  }

  const dropProps = (parentId: string | undefined, key: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId.current || !canMoveInto(locations, dragId.current, parentId)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setDropTarget(key)
    },
    onDragLeave: () => setDropTarget(t => t === key ? null : t),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      setDropTarget(null)
      if (dragId.current) move(dragId.current, parentId)
      dragId.current = null
    },
  })

  const deletingChildren = deleting ? locations.filter(l => l.parentId === deleting.id).length : 0
  const deletingParent = deleting ? locations.find(l => l.id === parentOf(locations, deleting)) : undefined

  return (
    <div className="stat-block-4e compendium-split locations-page">
      <div className="compendium-list">
        <div className="sb-header" style={{ flexShrink: 0 }}>
          <input className="ghost sb-name" value={search} placeholder="Search locations..." aria-label="Search locations"
            onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setSearch(''); listRef.current?.focus() } }} style={{ color: 'inherit', flex: 1 }} />
          <span className="sb-header-actions">
            <button className="sb-icon-btn locations-new-beside" onClick={createBeside} aria-label="New location beside the selected one"
              title={`New location beside ${selected ? `"${selected.name}"` : 'the others'} (Shift+N)`}><Icon name="list-plus" /></button>
            <button className="sb-icon-btn locations-new" onClick={createInside} aria-label="New location inside the selected one"
              title={holderName ? `New location inside "${holderName}" (N)` : 'New location (N)'}><Icon name="plus" /></button>
            <button className="sb-icon-btn locations-new-event" onClick={createEvent} aria-label="New event in the selected place"
              title={holderName ? `New event in "${holderName}": something that happens there, with its own encounter and treasure` : 'New event: something that happens, with its own encounter and treasure'}><Icon name="zap" /></button>
          </span>
        </div>
        {/* Empty: the band under the title bar, as on the compendium pages (their filters). */}
        <div className="sb-subheader" style={{ flexShrink: 0, minHeight: 18 }} aria-hidden />
        <div ref={listRef} tabIndex={0} className="locations-tree" onKeyDown={onKeyDown} aria-label="Locations" role="tree"
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'grid', gridTemplateColumns: COLUMNS, columnGap: 'var(--space-2)', alignContent: 'start', outline: 'none' }}>
          <div className="sb-columns locations-top-drop" {...dropProps(undefined, ':top')} title="Drop a place here to move it to the top level"
            style={{ ...SUBGRID, position: 'sticky', top: 0, zIndex: 1, background: dropTarget === ':top' ? 'var(--active)' : 'var(--background)' }}>
            <span>Location</span>
            <span>Encounter</span>
            <span>Traps</span>
            <span title="Treasure here not yet found, as the Rewards page counts it: magic items, and the rest in gp">Treasure</span>
          </div>
          {locations.length === 0 ? (
            <div className="record-empty" style={{ gridColumn: '1 / -1', padding: 'var(--space-3)', color: 'var(--muted)' }}>No locations yet. Make one with +.</div>
          ) : rows.length === 0 ? (
            <div className="record-empty" style={{ gridColumn: '1 / -1', padding: 'var(--space-3)', color: 'var(--muted)' }}>No location matches.</div>
          ) : (
            <div className="striped-rows" style={SUBGRID}>
              {rows.map(r => (
                <LocationRow key={r.location.id} row={r} selected={r.location.id === selected?.id} expanded={!!search || !collapsed.has(r.location.id)}
                  xp={xp} party={party} worth={worth.get(r.location.id)} dropping={dropTarget === r.location.id} renaming={renamingId === r.location.id}
                  onSelect={() => { setSelectedId(r.location.id); listRef.current?.focus() }}
                  onToggle={() => setCollapsed(r.location.id, !collapsed.has(r.location.id))}
                  onRename={() => setRenamingId(r.location.id)}
                  onRenamed={name => { setRenamingId(null); listRef.current?.focus(); if (name && name !== r.location.name) void saveLocation(r.location, { name }) }}
                  onDragStart={() => { dragId.current = r.location.id }}
                  onDragEnd={() => { dragId.current = null; setDropTarget(null) }}
                  drop={dropProps(r.location.id, r.location.id)} />
              ))}
            </div>
          )}
        </div>
        <div style={{ color: 'var(--muted)', padding: 'var(--space-2)', flexShrink: 0, fontSize: 'var(--font-size-xs)' }}>
          {search ? `${rows.filter(r => r.location.name.toLowerCase().includes(search.trim().toLowerCase())).length} of ${locations.length}` : `${locations.length} ${locations.length === 1 ? 'location' : 'locations'}`}
        </div>
      </div>

      <div className="compendium-preview locations-preview">
        {selected
          ? <LocationView key={selected.id} location={selected} onLocation={patch => void saveLocation(selected, patch)} editing={false} compact
              actions={<>
                <button className="sb-icon-btn locations-open" onClick={() => open(selected)} aria-label="Open the location page"
                  title="Open the location page (Enter): to edit it, and add encounters, traps, skill challenges and treasure"><Icon name="square-arrow-up-right-exit" /></button>
                <button className="sb-icon-btn locations-delete" onClick={() => setDeleting(selected)} aria-label="Delete location" title="Delete location (Delete)"><Icon name="trash" /></button>
              </>} />
          : <div className="record-empty" style={{ color: 'var(--muted)' }}>Click a location to see it</div>}
      </div>

      {deleting && (
        <ConfirmDialog
          message={`Delete location "${deleting.name}"? This cannot be undone.${deletingChildren ? ` The ${deletingChildren === 1 ? 'place' : `${deletingChildren} places`} inside it move to ${deletingParent ? `"${deletingParent.name}"` : 'the top level'}.` : ''}`}
          onConfirm={async () => {
            const next = rows[index + 1] ?? rows[index - 1]
            await window.api.entity.delete('location', deleting.id)
            setSelectedId(next && next.location.id !== deleting.id ? next.location.id : null)
            setDeleting(null)
            listRef.current?.focus()
          }}
          onCancel={() => { setDeleting(null); listRef.current?.focus() }}
        />
      )}
    </div>
  )
}

interface Worth { items: number; gp: number }

/**
 * What each place's treasure not yet found is worth, by location id, counted as the Rewards page counts it
 * (`treasureShare` at the treasure's level frame): its magic items, and the rest (money, consumables, items at or
 * below the level) in gp.
 */
function useUnfoundWorth(): Map<string, Worth> {
  const treasures = useCampaignStore(s => s.treasures)
  const itemFacts = useItemFacts()
  const { frameOf } = usePlaces()
  return useMemo(() => {
    const worth = new Map<string, Worth>()
    for (const t of treasures) {
      if (!t.locationId || t.found) continue
      const share = treasureShare(t, t.item ? itemFacts(t.item) : undefined, frameOf(t))
      const w = worth.get(t.locationId) ?? { items: 0, gp: 0 }
      worth.set(t.locationId, { items: w.items + (share.item ? 1 : 0), gp: w.gp + share.gp })
    }
    return worth
  }, [treasures, itemFacts, frameOf])
}

/** "2 items · 1,250 gp", leaving out a part that is none; empty when there is nothing. */
function worthText(w: Worth | undefined): string {
  if (!w) return ''
  return [w.items && `${w.items} ${w.items === 1 ? 'item' : 'items'}`, w.gp && gp(w.gp)].filter(Boolean).join(' · ')
}

/** A place in the tree: its chevron (with places inside it), its name indented by depth, its encounter, traps and treasure. */
function LocationRow({ row, xp, party, worth, selected, expanded, dropping, renaming, onSelect, onToggle, onRename, onRenamed, onDragStart, onDragEnd, drop }: {
  row: TreeRow<Location>
  xp: Record<string, number>
  party: { level: number | undefined; size: number }
  /** What its treasure not yet found is worth (useUnfoundWorth). */
  worth: Worth | undefined
  selected: boolean
  expanded: boolean
  dropping: boolean
  renaming: boolean
  onSelect: () => void
  onToggle: () => void
  onRename: () => void
  onRenamed: (name: string) => void
  onDragStart: () => void
  onDragEnd: () => void
  drop: { onDragOver: (e: React.DragEvent) => void; onDragLeave: () => void; onDrop: (e: React.DragEvent) => void }
}) {
  const { location: l, depth, hasChildren } = row
  const [name, setName] = useState(l.name)
  useEffect(() => { if (renaming) setName(l.name) }, [renaming])
  const traps = l.traps?.length ?? 0
  const treasure = worthText(worth)
  return (
    <div role="treeitem" aria-selected={selected} aria-expanded={hasChildren ? expanded : undefined} aria-level={depth + 1}
      data-id={l.id} className="sb-list-row location-tree-row" draggable={!renaming}
      onClick={onSelect} onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.name); onDragStart() }} onDragEnd={onDragEnd} {...drop}
      style={{
        ...SUBGRID, padding: '2px var(--space-2)', cursor: 'pointer',
        ...(selected ? { background: 'var(--active)', fontWeight: 600 } : {}),
        ...(dropping ? { outline: '2px solid var(--accent)', outlineOffset: -2 } : {}),
      }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 2, paddingLeft: depth * INDENT }}>
        {hasChildren
          ? <button className="location-tree-toggle" onClick={e => { e.stopPropagation(); onToggle() }} aria-label={expanded ? `Collapse ${l.name}` : `Expand ${l.name}`}
              tabIndex={-1} style={{ width: TOGGLE, height: TOGGLE }}><Icon name={expanded ? 'chevron-down' : 'chevron-right'} /></button>
          : <span style={{ width: TOGGLE, flexShrink: 0 }} />}
        {renaming
          ? <input autoFocus className="ghost location-tree-rename" value={name} aria-label="Location name" onChange={e => setName(e.target.value)}
              onClick={e => e.stopPropagation()} onBlur={() => onRenamed(name.trim())}
              onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') onRenamed(name.trim()); if (e.key === 'Escape') onRenamed('') }}
              onFocus={e => e.target.select()} style={{ color: 'inherit', font: 'inherit', flex: 1, minWidth: 0 }} />
          : <>
              {l.event && <span title="An event" style={{ display: 'inline-flex', flexShrink: 0 }}><Icon name="zap" label="Event" /></span>}
              <span className="location-tree-name" title={l.name} onDoubleClick={onRename} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.name || <span style={{ color: 'var(--muted)' }}>{l.event ? 'Unnamed event' : 'Unnamed location'}</span>}</span>
            </>}
      </span>
      <EncounterCell locationId={l.id} xp={xp} party={party} />
      <span style={{ ...FITS, color: traps ? undefined : 'var(--muted)' }}>{traps || '–'}</span>
      <span className="location-tree-treasure" title={treasure ? 'Treasure here not yet found, as the Rewards page counts it' : undefined}
        style={{ ...FITS, whiteSpace: 'nowrap', color: treasure ? undefined : 'var(--muted)' }}>{treasure || '–'}</span>
    </div>
  )
}
