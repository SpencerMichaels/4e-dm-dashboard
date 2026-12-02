// An NPC's creature (docs/story-and-npcs-plan.md, step 3), in its pane: a line among its facts (the swords; name, level
// and role, own or linked), and under the facts its stat block once opened (the creature viewer, as the compendium shows
// it; whether it is open is remembered in localStorage, a per-viewer convenience). Linked creatures (an adventure,
// Shared or published one) are used live; the NPC's own is a creature record with `npcId`, listed nowhere else. Edit
// (the pencil in the stat block's title bar, or e) edits its own creature in place through its working copy, as the
// compendium does; a linked one first becomes the NPC's own copy (with its source and art). Without a creature,
// "+ Creature" opens a picker in the pane (the compendium's creature list: click previews, double click picks; New
// makes a blank own creature; Esc closes). The ⋯ on the line: Change creature…, Remove creature (an own one is
// deleted after the confirm).

import { useEffect, useRef, useState } from 'react'
import type { Monster } from '@kit'
import type { AdventureRecord, Npc, NpcCreature, RecordArt } from '@common/types'
import type { Draft } from '@common/authoring/types'
import { creatureSourceKey, ownCreatureId } from '@common/npcs'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLibraryStore } from '../../stores/library-store'
import { useAuthoringStore } from '../../stores/authoring-store'
import { useUiStore } from '../../stores/ui-store'
import { EntryEditor } from '../authoring/EntryEditor'
import { MonsterStatblock } from '../creature/MonsterStatblock'
import { MONSTER_KIND } from '../compendium/record-kinds'
import { RecordListPanel, useRecordList } from '../compendium/RecordList'
import type { RecordRow } from '../compendium/RecordCompendium'
import { RecordHeaderContext } from '../shared/record-header'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { Modal } from '../shared/Modal'
import { Icon } from '../shared/Icon'
import { useHostWindow } from '../shared/host-window'
import { Menu } from '../adventure/location-menus'
import { useViewOnly } from '../shared/view-only'

type Save = (patch: Partial<Npc>) => void

/** Where its creature comes from. */
export type CreatureSource = 'own' | 'adventure' | 'library' | 'published'
export interface NpcCreatureInfo {
  ref: NpcCreature
  source: CreatureSource
  /** The creature now: undefined while a published one loads, null when it is gone. */
  content: Monster | null | undefined
  art?: RecordArt
}

const sourceOf = (c: NpcCreature): CreatureSource => 'ownId' in c ? 'own' : 'creatureId' in c ? 'adventure' : 'libraryId' in c ? 'library' : 'published'
const SOURCE_TITLE: Record<CreatureSource, string> = {
  own: 'Its own creature, kept with it',
  adventure: 'Linked: a creature of this adventure',
  library: 'Linked: a Shared creature',
  published: 'Linked: a published creature',
}

/** Its creature as it is now: an adventure or Shared record live from the stores, a published one as loaded. */
export function useNpcCreature(npc: Pick<Npc, 'creature'>): NpcCreatureInfo | null {
  const ref = npc.creature
  const id = ref ? ('ownId' in ref ? ref.ownId : 'creatureId' in ref ? ref.creatureId : 'libraryId' in ref ? ref.libraryId : ref.compendiumId) : undefined
  const source = ref ? sourceOf(ref) : undefined
  const record = useAdventureStore(s => source === 'own' || source === 'adventure' ? s.creatures.find(r => r.id === id) : undefined)
  const shared = useLibraryStore(s => source === 'library' ? s.creatures.find(r => r.id === id) : undefined)
  const annotation = useAdventureStore(s => source === 'published' && id ? s.annotations[id] : undefined)
  const [published, setPublished] = useState<{ id: string; content: Monster | null } | null>(null)
  useEffect(() => {
    if (source !== 'published' || !id) return
    let cancelled = false
    void window.api.compendium.kitGet('monster', id).then((m: Monster | null) => { if (!cancelled) setPublished({ id, content: m ?? null }) })
    return () => { cancelled = true }
  }, [source, id])
  if (!ref || !source) return null
  if (source === 'published') return { ref, source, content: published && published.id === id ? published.content : undefined, art: annotation }
  const r = (source === 'library' ? shared : record) as AdventureRecord<Monster> | undefined
  return { ref, source, content: r?.content ?? null, art: r?.art }
}

/** "Level 5 Elite Soldier", as its stat block prints it. */
export function levelRole(m: Pick<Monster, 'level' | 'rank' | 'role' | 'classRole' | 'leader'>): string {
  const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s
  const rank = m.rank === 'standard' ? '' : cap(m.rank) + ' '
  const role = m.role ?? m.classRole ?? ''
  return `Level ${m.level} ${rank}${cap(role)}${m.leader ? ' (Leader)' : ''}`.trim()
}

// Whether the stat block shows (one choice for every NPC: a per-viewer convenience).
const OPEN_KEY = 'npc-creature-open'
const readOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1' } catch { return false } }
const writeOpen = (open: boolean) => { try { localStorage.setItem(OPEN_KEY, open ? '1' : '0') } catch { /* not remembered */ } }

const typingIn = (t: HTMLElement | null) => !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)

/** Its creature's state and actions, shared by its line among the facts and its block under them. */
export function useCreatureControls(npc: Npc, save: Save) {
  const info = useNpcCreature(npc)
  const win = useHostWindow()
  // On Play: its stat block to read, shown or hidden; no editing (e) or changing it.
  const viewOnly = useViewOnly()
  const adventureId = useAdventureStore(s => s.adventureId)
  const [open, setOpenState] = useState(readOpen)
  const [picking, setPicking] = useState(false)
  const [copyId, setCopyId] = useState<string | null>(null)
  const copy = useAuthoringStore(s => copyId ? s.drafts[copyId] : undefined)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  /** A confirm before its own creature is deleted (Remove, or a replacement). */
  const [confirm, setConfirm] = useState<{ message: string; label: string; run: () => void } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const editing = !!copyId
  const own = ownCreatureId(npc)
  const name = info?.content?.name ?? 'its creature'

  const setOpen = (o: boolean) => { setOpenState(o); writeOpen(o) }
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  /** Unapplied edits would be lost by leaving the editor: ask first. */
  const leaveEdit = () => !editing || !useAuthoringStore.getState().pendingFields.length || window.confirm('Discard unapplied edits?')
  const receive = (d: Draft) => {
    useAuthoringStore.getState().receive(d)
    if (!useAuthoringStore.getState().list.some(x => x.id === d.id)) void useAuthoringStore.getState().refreshList()
  }

  /** A new own creature, made at once (a blank one, or a copy of `from` with its source and art), and edited. */
  const makeOwn = async (from?: { key: string; content?: Monster }) => {
    if (!adventureId) throw new Error('No adventure is open')
    const d: Draft = await window.api.authoring.call('create_draft', {
      kind: 'monster', npcId: npc.id, destinations: [{ type: 'adventure', id: adventureId }],
      ...(from ? { from: from.key, ...(from.content ? { content: from.content } : {}) } : { name: npc.name || 'New Creature', level: 1 }),
    })
    const ownId = d.destinations[0]?.entityId
    if (!ownId) throw new Error('The creature was not saved')
    receive(d)
    save({ creature: { ownId } })
    setCopyId(d.id)
    setOpen(true)
  }

  /** Edit: its own creature's working copy; a linked one becomes its own copy first. Done again leaves the editor. */
  const toggleEdit = async () => {
    if (editing) { if (leaveEdit()) setCopyId(null); return }
    if (!info || busy.current) return
    busy.current = true
    try {
      if (own) {
        const d: Draft = await window.api.authoring.call('working_copy', { adventureId, kind: 'monster', entityId: own })
        receive(d)
        setCopyId(d.id)
        setOpen(true)
      } else {
        const key = adventureId ? creatureSourceKey(info.ref, adventureId) : undefined
        if (!key || !info.content) return
        await makeOwn({ key, content: info.content })
      }
    } catch (e) { fail(e) } finally { busy.current = false }
  }

  /** Deletes its own creature's record (after its link was replaced or removed). */
  const deleteOwn = (id: string) => window.api.entity.delete('creature', id)
  /** Sets its creature (or none), deleting its own one first confirmed. */
  const replace = (next: NpcCreature | undefined | 'new', what: string) => {
    const run = async () => {
      setConfirm(null)
      if (!leaveEdit()) return
      setCopyId(null)
      try {
        if (next === 'new') await makeOwn()
        else save({ creature: next })
        if (own) await deleteOwn(own)
      } catch (e) { fail(e) }
    }
    if (own) setConfirm({ message: `${what} Its own creature “${name}” will be deleted. This cannot be undone.`, label: next ? 'Replace' : 'Remove', run: () => void run() })
    else void run()
  }
  const pick = (r: RecordRow) => {
    setPicking(false)
    replace(r.custom ? (r.library ? { libraryId: r.id } : { creatureId: r.id }) : { compendiumId: r.id }, `Use “${r.name}”?`)
  }
  const makeNew = () => { setPicking(false); replace('new', 'A new creature?') }
  const remove = () => replace(undefined, 'Remove its creature?')

  // e: Edit, and done again (nothing typed in, no dialog or menu open), while it has a creature.
  const toggle = useRef(toggleEdit)
  toggle.current = toggleEdit
  useEffect(() => {
    if (!info || picking || viewOnly) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'e' || e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target as HTMLElement) || win.document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      void toggle.current()
    }
    // On its own window; in a popped-out pane before the key would go on to the DM window.
    const popped = win !== window
    win.addEventListener('keydown', key, popped)
    return () => win.removeEventListener('keydown', key, popped)
  }, [!!info, picking, win, viewOnly])

  // The agent's current_entry: its own creature, while it shows (only with the agent connection on).
  const agent = useUiStore(s => s.agentConnection)
  useEffect(() => {
    if (!agent || !own || !open) return
    void window.api.authoring.call('focus', { kind: 'monster', editing, adventureId, entityId: own })
  }, [agent, own, open, editing, adventureId])

  return {
    npc, info, own, open, viewOnly, setOpen, picking, setPicking, copy, editing, menu, setMenu, confirm, setConfirm, error, setError,
    toggleEdit, pick, makeNew, remove,
  }
}
export type CreatureControls = ReturnType<typeof useCreatureControls>

/** Its line among the pane's facts: the creature (a click shows or hides its stat block), or + Creature. */
export function CreatureFact({ c }: { c: CreatureControls }) {
  const { info, open } = c
  const m = info?.content
  if (!info && c.viewOnly) return null
  return (
    <div className="npc-pane-fact npc-pane-creature">
      <span className="npc-pane-fact-icon" title="Creature"><Icon name="swords" label="Creature" /></span>
      {!info
        ? <button className="btn btn-sm npc-creature-add" aria-pressed={c.picking} title="A stat block for it" onClick={() => c.setPicking(!c.picking)}>+ Creature</button>
        : <>
          <a href="#" className={`npc-creature-line${m ? '' : ' none'}`} title={`${SOURCE_TITLE[info.source]}${open ? ' (click: hide)' : ' (click: show its stat block)'}`}
            aria-expanded={open} onClick={e => { e.preventDefault(); c.setOpen(!open) }}>
            {m ? <>{m.name} · {levelRole(m)}</> : m === null ? 'Missing creature' : '…'}
            {' '}<span className="npc-creature-kind">({info.source === 'own' ? 'own' : 'linked'})</span>
          </a>
          <button className="npc-icon-btn npc-creature-toggle" aria-expanded={open} aria-label={open ? 'Hide stat block' : 'Show stat block'}
            title={open ? 'Hide stat block' : 'Show stat block'} onClick={() => c.setOpen(!open)}><Icon name={open ? 'chevron-up' : 'chevron-down'} /></button>
          {!c.viewOnly && <button className="npc-icon-btn npc-creature-more" aria-label="Creature actions" title="Change, remove" aria-haspopup="menu"
            onMouseDown={e => e.stopPropagation()}
            onClick={e => { const r = e.currentTarget.getBoundingClientRect(); c.setMenu(c.menu ? null : { x: r.left, y: r.bottom + 4 }) }}><Icon name="ellipsis" /></button>}
        </>}
    </div>
  )
}

/**
 * Under the facts: its stat block while open (or its editor while editing), or the picker. Also the line's menu and
 * the dialogs (the confirm before its own creature is deleted, an error).
 */
export function CreatureBlock({ c, hidden }: { c: CreatureControls; hidden?: boolean }) {
  const { info, open, copy, editing, own } = c
  const m = info?.content
  const record = useAdventureStore(s => own ? s.creatures.find(r => r.id === own) : undefined)
  const setArt = (art: RecordArt) => {
    if (record) void window.api.entity.save('creature', { ...record, art: { ...record.art, ...art }, updatedAt: new Date().toISOString() } as unknown as Record<string, unknown>)
  }
  const actions = info && <>
    <span className="sb-header-home" title={SOURCE_TITLE[info.source]}>{info.source === 'own' ? 'Own' : 'Linked'}</span>
    {!c.viewOnly && <button className="sb-icon-btn npc-creature-edit" aria-label={editing ? 'Done' : 'Edit'} aria-pressed={editing} onClick={() => void c.toggleEdit()}
      title={editing ? 'Done editing (e)' : info.source === 'own' ? 'Edit (e)' : `Edit (e); makes it ${c.npc.name || 'this NPC'}'s own copy first`}>
      <Icon name="pencil" /></button>}
  </>
  return <>
    {!hidden && c.picking && <CreaturePicker current={info?.ref} onPick={c.pick} onNew={c.makeNew} onClose={() => c.setPicking(false)} />}
    {!hidden && !c.picking && info && (open || editing) && (
      <div className="npc-creature-block">
        <RecordHeaderContext.Provider value={actions}>
          {editing
            ? copy ? <div className="record-entry-editor"><EntryEditor key={copy.id} draft={copy} art={record?.art} onArtChange={record ? setArt : undefined} /></div>
              : <div className="record-empty">Loading…</div>
            : m ? <MonsterStatblock value={m} art={info.art} onArtChange={info.source === 'own' && !c.viewOnly ? setArt : undefined} />
            : <div className="record-empty">{m === null ? 'Its creature is gone' : 'Loading…'}</div>}
        </RecordHeaderContext.Provider>
      </div>
    )}
    {c.menu && <Menu x={c.menu.x} y={c.menu.y} label="Creature" onClose={() => c.setMenu(null)} items={[
      { label: 'Change creature…', icon: 'replace', title: 'Pick another creature', onSelect: () => c.setPicking(true) },
      { label: 'Remove creature', icon: own ? 'trash' : 'x', danger: !!own, title: own ? 'Its own creature is deleted' : 'Unlinks it', onSelect: c.remove },
    ]} />}
    {c.confirm && <ConfirmDialog message={c.confirm.message} confirmLabel={c.confirm.label} onConfirm={c.confirm.run} onCancel={() => c.setConfirm(null)} />}
    {c.error && <Modal title="Could not change the creature" onClose={() => c.setError(null)} maxWidth={420}
      footer={<button className="btn btn-primary" onClick={() => c.setError(null)}>OK</button>}><p>{c.error}</p></Modal>}
  </>
}

const rowRef = (r: RecordRow): NpcCreature => r.custom ? (r.library ? { libraryId: r.id } : { creatureId: r.id }) : { compendiumId: r.id }
const sameRef = (a: NpcCreature | undefined, b: NpcCreature) => !!a && JSON.stringify(a) === JSON.stringify(b)

/** The compendium's creature list as a selector: click previews under it, double click (or Enter) picks; New makes its own. Esc closes. */
function CreaturePicker({ current, onPick, onNew, onClose }: { current?: NpcCreature; onPick: (r: RecordRow) => void; onNew: () => void; onClose: () => void }) {
  const list = useRecordList(MONSTER_KIND)
  const [pick, setPick] = useState<RecordRow | null>(null)
  const preview = useNpcCreature({ creature: pick ? rowRef(pick) : undefined })
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.querySelector<HTMLInputElement>('input')?.focus() }, [])
  return (
    <div ref={box} className="npc-creature-picker" aria-label="Creature" tabIndex={-1}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
        else if (e.key === 'Enter' && pick && !(e.target as HTMLElement).closest('select')) { e.preventDefault(); onPick(pick) }
      }}>
      <RecordListPanel list={list} className="stat-block-4e record-compendium npc-creature-list"
        style={{ display: 'flex', flexDirection: 'column', height: 320, minHeight: 0, fontSize: 12 }}
        isActive={r => !!pick && r.id === pick.id && !!r.custom === !!pick.custom && !!r.library === !!pick.library}
        onSelect={setPick} onActivate={onPick}
        headerExtra={<button className="btn btn-sm npc-creature-new" title="A new creature of its own" onClick={onNew}>New</button>}
        footer={current && pick && sameRef(current, rowRef(pick)) ? <span style={{ color: 'var(--muted)' }}>Its creature now</span> : undefined} />
      {preview?.content && <div className="npc-creature-preview"><MonsterStatblock value={preview.content} art={preview.art} /></div>}
    </div>
  )
}
