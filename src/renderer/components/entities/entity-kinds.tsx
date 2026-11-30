// The kinds of entity a note can link to (locations, encounters, story events, PCs, NPCs, compendium entries) (`[Name](kind:id)` in Markdown, an entity link in the editor): each says how to
// search its entries (the @ picker), what an entry is now (its current name, so a rename shows everywhere; an image and
// an excerpt for its hover card), and how to open it (a pane may show it in place instead: entity-open.tsx). A new kind is one more entry here, and links to it
// then work in every note.

import { useEffect, useState, type ReactNode } from 'react'
import type { AdventureRecord, Encounter, Npc, NpcAttitude, StoryEvent } from '@common/types'
import { partTitle, storyOf } from '@common/story'
import { markdownExcerpt } from '@common/utils/markdown-excerpt'
import { RECORD_STORAGE, type RecordType } from '@common/adventure-records'
import { listedCreatures } from '@common/npcs'
import { placeKey, placeLabel } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLibraryStore } from '../../stores/library-store'
import { cachedPerVersion, useContentStore } from '../../stores/content-store'
import { useUiStore } from '../../stores/ui-store'
import { openPlace } from '../adventure/open-place'
import { RECORD_KINDS } from '../compendium/record-kinds'
import type { RecordRow } from '../compendium/RecordCompendium'
import { useImage } from '../../hooks/use-image'
import { encounterName, holdersNow } from '../adventure/encounter-name'
import { AttitudePill } from '../npc/npc-attitude'
import { KnownAsName } from '../shared/known-as'
import { hiddenAs } from '@common/known-as'

/** An entry the @ picker offers. */
export interface EntityHit {
  kind: string; id: string; name: string; detail?: string
  /** A place's key as shown ("A8"), shown after its name: "Sitting Room (A8)" (place-ref.tsx). */
  refKey?: string
  /** Not an entry yet: "New NPC: <name>", offered when @ matches nothing (entity-suggest.tsx). */
  create?: true
}
/** What an entry is now. */
export interface EntityInfo {
  name: string; imageId?: string; excerpt?: string; attitude?: NpcAttitude; /** A line under the name on its card (an event's Part). */ detail?: string
  /** An NPC's known-as name while players don't know the real one (@common/known-as). */
  knownAs?: string
  /** A place's key as shown ("A8"), after its name wherever it is referred to: "Sitting Room (A8)". */
  refKey?: string
}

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
function adventureKind<T extends { id: string; name: string }>(key: string, label: string, storeKey: 'locations' | 'encounters' | 'playerCharacters' | 'npcs' | 'events',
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

/**
 * Places: shown with their key after the name, "Sitting Room (A8)" (the key needs the parent's map letter, so it is
 * read from all the locations), and found by either ("@A8" too). A saved link keeps the name alone.
 */
function locationKind(): EntityKind {
  const all = () => useAdventureStore.getState().locations
  return {
    key: 'location', label: 'location', Card: LocationCard,
    // A room opens selected on the page holding it (open-place.ts).
    open: id => openPlace(id),
    search: async q => {
      const locations = all()
      return locations.filter(l => matches(placeLabel(l, locations, l.name), q))
        .map(l => ({ kind: 'location', id: l.id, name: l.name, refKey: placeKey(l, locations) || undefined }))
    },
    useInfo: id => {
      const l = useAdventureStore(s => s.locations.find(x => x.id === id))
      const refKey = useAdventureStore(s => { const x = s.locations.find(y => y.id === id); return x ? placeKey(x, s.locations) : '' })
      return l ? { name: l.name, imageId: l.sceneImageId, excerpt: markdownExcerpt(l.description), refKey: refKey || undefined } : null
    },
    nameNow: id => all().find(x => x.id === id)?.name,
  }
}

/** A compendium kind:the adventure's entries, the Library's, and the installed content pack's. */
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

/** An event's card: its banner, its Part, and the start of its notes. */
function EventCard({ info }: { info: EntityInfo }) {
  const url = useImage(info.imageId)
  return <>
    {url && <div style={{ height: 72, background: `center / cover no-repeat url("${url}")` }} />}
    {info.detail && <div className="entity-card-detail" style={{ padding: 'var(--space-2) var(--space-2) 0', color: 'var(--muted)', fontSize: 'var(--font-size-xs)' }}>{info.detail}</div>}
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
        {(info.attitude || info.knownAs) && <div style={{ padding: 'var(--space-2) var(--space-2) 0', display: 'flex', gap: 6, alignItems: 'baseline', minWidth: 0 }}>
          {info.attitude && <AttitudePill attitude={info.attitude} />}<KnownAsName of={{ knownAs: info.knownAs }} className="entity-card-known-as" /></div>}
        {info.excerpt && <div className="entity-card-excerpt">{info.excerpt}</div>}
      </div>
    </div>
  )
}

export const ENTITY_KINDS: EntityKind[] = [
  locationKind(),
  // A location's encounter is named after its location (encounter-name.ts).
  adventureKind<Encounter>('encounter', 'encounter', 'encounters', e => ({ name: encounterName(e, holdersNow()) }), id => setView({ type: 'encounter', encounterId: id }),
    undefined, e => encounterName(e, holdersNow())),
  // A story event: its Part and the start of its notes on its card; it opens on the Story page.
  adventureKind<StoryEvent>('event', 'event', 'events',
    ev => { const s = useAdventureStore.getState(); const p = storyOf(s.adventure, s.parts, { arcs: s.arcs }).byId(ev.partId); return { name: ev.name, imageId: ev.bannerImageId, detail: p ? partTitle(p) : 'No part', excerpt: markdownExcerpt(ev.notes ?? '') } },
    id => setView({ type: 'story', eventId: id }), EventCard),
  // The PCs page has no per-PC address yet: a PC link opens the page.
  adventureKind('pc', 'PC', 'playerCharacters', p => ({ name: p.name }), () => setView({ type: 'entity-list', entityType: 'player-character' })),
  adventureKind<Npc>('npc', 'NPC', 'npcs',
    n => ({ name: n.name, imageId: n.imageId ?? n.tokenImageId, excerpt: markdownExcerpt(n.background ?? ''), attitude: n.attitude, knownAs: hiddenAs(n) }),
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
