// Traps by reference (an adventure trap record, a Library one, or a published trap), shared by encounters and
// locations: the sources to resolve them, whether a reference finds nothing, and a loader for the kit trap. Library traps
// are used live, like published ones.

import { useEffect, useMemo, useState } from 'react'
import type { Trap } from '@kit'
import type { TrapIndexEntry, TrapRef } from '@common/types'
import { useAdventureStore } from '../../stores/adventure-store'
import { useLibraryStore } from '../../stores/library-store'
import { cachedPerVersion, useContentStore } from '../../stores/content-store'

export const trapKey = (ref: TrapRef) => ref.trapId ? `trap:${ref.trapId}` : ref.libraryId ? `library:${ref.libraryId}` : `published:${ref.compendiumId}`

const loadIndex = cachedPerVersion<TrapIndexEntry[]>(() => window.api.compendium.trapIndex())

type TrapRecords = { id: string; content: Trap }[]

/** The published trap index, the adventure's trap records, and the Library's. */
export function useTrapSources() {
  const records = useAdventureStore(s => s.traps)
  const library = useLibraryStore(s => s.traps)
  // null until the published index has loaded (so a reference it lacks can be told from one still loading).
  const [index, setIndex] = useState<TrapIndexEntry[] | null>(null)
  const version = useContentStore(s => s.version)
  useEffect(() => { void loadIndex(version).then(setIndex) }, [version])
  return { records, library, index }
}

/**
 * Whether a reference finds no trap: an adventure or Shared trap since deleted, or a published one the installed
 * content pack doesn't have. Undefined while the published index loads.
 */
export function useTrapMissing(): (ref: TrapRef) => boolean | undefined {
  const { records, library, index } = useTrapSources()
  return useMemo(() => (ref: TrapRef) => {
    const custom = customTrap(ref, records, library)
    if (custom !== undefined) return custom === null
    return index === null ? undefined : !index.some(e => e.id === ref.compendiumId)
  }, [records, library, index])
}

/** An adventure or Library trap a reference points to (undefined for a published reference). */
export function customTrap(ref: TrapRef, records: TrapRecords, library: TrapRecords): Trap | null | undefined {
  if (ref.trapId) return records.find(r => r.id === ref.trapId)?.content ?? null
  if (ref.libraryId) return library.find(r => r.id === ref.libraryId)?.content ?? null
  return undefined
}

/** The kit trap a reference points to: the adventure or Library record, or the published entry converted by main. */
export async function loadTrap(ref: TrapRef, records: TrapRecords, library: TrapRecords): Promise<Trap | null> {
  const custom = customTrap(ref, records, library)
  if (custom !== undefined) return custom
  return ref.compendiumId ? window.api.compendium.kitGet('trap', ref.compendiumId) : null
}

/** The kit trap for a reference: undefined while loading, null when it no longer exists. */
export function useTrap(ref: TrapRef | undefined): Trap | null | undefined {
  const records = useAdventureStore(s => s.traps)
  const library = useLibraryStore(s => s.traps)
  const [trap, setTrap] = useState<Trap | null | undefined>(undefined)
  useEffect(() => {
    let cancelled = false
    setTrap(undefined)
    if (ref) void loadTrap(ref, records, library).then(t => { if (!cancelled) setTrap(t) })
    return () => { cancelled = true }
  }, [ref?.trapId, ref?.libraryId, ref?.compendiumId, records, library])
  return trap
}


/** Several kit traps at once (references that no longer resolve are left out). */
export function useTraps(refs: TrapRef[]): Trap[] {
  const records = useAdventureStore(s => s.traps)
  const library = useLibraryStore(s => s.traps)
  const [traps, setTraps] = useState<Trap[]>([])
  const key = refs.map(trapKey).join('|')
  useEffect(() => {
    let cancelled = false
    void Promise.all(refs.map(r => loadTrap(r, records, library))).then(ts => { if (!cancelled) setTraps(ts.filter((t): t is Trap => !!t)) })
    return () => { cancelled = true }
  }, [key, records, library])
  return traps
}
