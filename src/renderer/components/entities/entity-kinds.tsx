// The kinds of entity a note can link to (`[Name](kind:id)` in Markdown, an entity link in the editor): each says how to
// search its entries (the @ picker), what an entry is now (its current name, so a rename shows everywhere; an image and
// an excerpt for its hover card), and how to open it (a pane may show it in place instead: entity-open.tsx). A new kind is one more entry here, and links to it
// then work in every note.

import { useEffect, useState, type ReactNode } from 'react'
import type { AdventureRecord, Encounter, Npc, NpcAttitude } from '@common/types'
import { markdownExcerpt } from '@common/utils/markdown-excerpt'
import { RECORD_STORAGE, type RecordType } from '@common/adventure-records'
import { listedCreatures } from '@common/npcs'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLibraryStore } from '../../stores/library-store'
import { cachedPerVersion, useContentStore } from '../../stores/content-store'
import { useUiStore } from '../../stores/ui-store'
import { RECORD_KINDS } from '../compendium/record-kinds'
import type { RecordRow } from '../compendium/RecordCompendium'
import { useImage } from '../../hooks/use-image'
import { encounterName } from '../adventure/encounter-name'
import { AttitudePill } from '../npc/npc-attitude'

/** An entry the @ picker offers. */
export interface EntityHit {
  kind: string; id: string; name: string; detail?: string
  /** Not an entry yet: "New NPC: <name>", offered when @ matches nothing (entity-suggest.tsx). */
  create?: true
}
/** What an entry is now. */
export interface EntityInfo { name: string; imageId?: string; excerpt?: string; attitude?: NpcAttitude }

export interface EntityKind {
  /** The scheme in its links (`location` in `location:<id>`). */
  key: string
  /** What one is called ("location"), for the picker and a missing link. */
  label: string
  search: (query: string) => Promise<EntityHit[]>
  /** The entry now: undefined while it loads, null when it no longer exists. */
  useInfo: (id: string) => EntityInfo | null | undefined
  /** Its name now, when known without waiting (the text a saved link keeps). */
  nameNow: (id: string) => string | undefined
  open: (id: string) => void
  /** What its hover card shows under the name (none: no card). */
  Card?: (props: { info: EntityInfo }) => ReactNode
}

const matches = (name: string, q: string) => name.toLowerCase().includes(q.toLowerCase())
const setView = (...args: Parameters<ReturnType<typeof useUiStore.getState>['setView']>) => useUiStore.getState().setView(...args)

/** A kind kept in the adventure store (locations, encounters, PCs). */
function adventureKind<T extends { id: string; name: string }>(key: string, label: string, storeKey: 'locations' | 'encounters' | 'playerCharacters' | 'npcs',
  info: (e: T) => EntityInfo, open: (id: string) => void, Card?: EntityKind['Card'], nameOf: (e: T) => string = e => e.name): EntityKind {
  const all = () => (useAdventureStore.getState() as unknown as Record<string, T[]>)[storeKey] ?? []
  return {
    key, label, open, Card,
    search: async q => all().filter(e => matches(nameOf(e), q)).map(e => ({ kind: key, id: e.id, name: nameOf(e) })),
    useInfo: id => {
      const e = useAdventureStore(s => ((s as unknown as Record<string, T[]>)[storeKey] ?? []).find(x => x.id === id))
      return e ? info(e) : null
    },
    nameNow: id => { const e = all().find(x => x.id === id); return e && nameOf(e) },
  }
}

/** A compendium kind: the adventure's entries, the Library's, and the installed content pack's. */
function recordKind(type: RecordType, label: string): EntityKind {
  const kind = RECORD_KINDS[type]
  const { storeKey } = RECORD_STORAGE[type]
  const published = cachedPerVersion<RecordRow[]>(() => kind.index())
  const custom = (): AdventureRecord<{ name: string }>[] => [
    ...((useAdventureStore.getState() as unknown as Record<string, AdventureRecord<{ name: string }>[]>)[storeKey] ?? []),
    ...((useLibraryStore.getState() as unknown as Record<string, AdventureRecord<{ name: string }>[]>)[storeKey] ?? []),
  ]
  return {
    key: type, label,
    open: id => setView({ type: 'compendium', kind: type, id }),
    search: async q => {
      const rows = await published(useContentStore.getState().version)
      return [
        // An NPC's own creature belongs to it: not offered here.
        ...listedCreatures(custom()).filter(r => matches(r.content.name, q)).map(r => ({ kind: type, id: r.id, name: r.content.name, detail: 'Custom' })),
        ...rows.filter(r => matches(r.name, q)).map(r => ({ kind: type, id: r.id, name: r.name, detail: r.level > 0 ? `Level ${r.level}` : undefined })),
      ]
    },
    useInfo: id => {
      const own = useAdventureStore(s => ((s as unknown as Record<string, AdventureRecord<{ name: string }>[]>)[storeKey] ?? []).find(r => r.id === id))
      const shared = useLibraryStore(s => ((s as unknown as Record<string, AdventureRecord<{ name: string }>[]>)[storeKey] ?? []).find(r => r.id === id))
      const record = own ?? shared
      const version = useContentStore(s => s.version)
      const [rows, setRows] = useState<RecordRow[] | undefined>(() => published.peek(version))
      useEffect(() => { if (!record) void published(version).then(setRows) }, [record, version])
      if (record) return { name: record.content.name, imageId: record.art?.imageId }
      if (!rows) return undefined
      const row = rows.find(r => r.id === id)
      return row ? { name: row.name } : null
    },
    nameNow: id => custom().find(r => r.id === id)?.content.name ?? published.peek(useContentStore.getState().version)?.find(r => r.id === id)?.name,
  }
}

/** A location's card: its banner image and the start of its description. */
function LocationCard({ info }: { info: EntityInfo }) {
  const url = useImage(info.imageId)
  return <>
    {url && <div style={{ height: 96, background: `center / cover no-repeat url("${url}")` }} />}
    {info.excerpt && <div className="entity-card-excerpt">{info.excerpt}</div>}
  </>
}

/** An NPC's card: its portrait, its attitude toward the party, and the start of its background. */
function NpcCard({ info }: { info: EntityInfo }) {
  const url = useImage(info.imageId)
  return (
    <div className="entity-card-npc" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      {url && <div className="entity-card-portrait" style={{ width: 64, height: 86, flexShrink: 0, background: `center top / cover no-repeat url("${url}")` }} />}
      <div style={{ minWidth: 0, flex: 1 }}>
        {info.attitude && <div style={{ padding: 'var(--space-2) var(--space-2) 0' }}><AttitudePill attitude={info.attitude} /></div>}
        {info.excerpt && <div className="entity-card-excerpt">{info.excerpt}</div>}
      </div>
    </div>
  )
}

export const ENTITY_KINDS: EntityKind[] = [
  adventureKind<{ id: string; name: string; sceneImageId?: string; description: string }>('location', 'location', 'locations',
    l => ({ name: l.name, imageId: l.sceneImageId, excerpt: markdownExcerpt(l.description) }), id => setView({ type: 'location', locationId: id }), LocationCard),
  // A location's encounter is named after its location (encounter-name.ts).
  adventureKind<Encounter>('encounter', 'encounter', 'encounters', e => ({ name: encounterName(e, useAdventureStore.getState().locations) }), id => setView({ type: 'encounter', encounterId: id }),
    undefined, e => encounterName(e, useAdventureStore.getState().locations)),
  // The PCs page has no per-PC address yet: a PC link opens the page.
  adventureKind('pc', 'PC', 'playerCharacters', p => ({ name: p.name }), () => setView({ type: 'entity-list', entityType: 'player-character' })),
  adventureKind<Npc>('npc', 'NPC', 'npcs',
    n => ({ name: n.name, imageId: n.imageId ?? n.tokenImageId, excerpt: markdownExcerpt(n.background ?? ''), attitude: n.attitude }),
    id => setView({ type: 'npcs', id }), NpcCard),
  recordKind('creature', 'creature'),
  recordKind('item', 'item'),
  recordKind('trap', 'trap'),
  recordKind('disease', 'disease'),
  recordKind('challenge', 'skill challenge'),
]

export const entityKind = (key: string) => ENTITY_KINDS.find(k => k.key === key)

/** The @ picker's entries for a query: each kind's matches, the adventure's own kinds first. */
export async function searchEntities(query: string, limit = 8): Promise<EntityHit[]> {
  const q = query.trim()
  const results = await Promise.all(ENTITY_KINDS.map(k => k.search(q)))
  return results.flatMap(r => r.slice(0, limit)).slice(0, limit)
}
