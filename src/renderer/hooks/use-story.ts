// The open adventure's story (@common/story) as the views read it: its Parts with their numbers and levels, and the
// level frame of encounters, quests and treasure through their Parts (an event's encounter and treasure through the
// event's), for the party size the adventure is designed for.

import { useMemo } from 'react'
import type { Encounter, Quest, Treasure } from '@common/types'
import { currentPart, designedPartySize, effectivePart, encounterPart, partLabel, storyOf, treasurePart } from '@common/story'
import { partyLevel } from '@common/rules/party'
import { useAdventureStore } from '../stores/adventure-store'

export function useStory() {
  const adventure = useAdventureStore(s => s.adventure)
  const parts = useAdventureStore(s => s.parts)
  return useMemo(() => storyOf(adventure, parts), [adventure, parts])
}

type EncounterHome = Pick<Encounter, 'locationId' | 'partId' | 'eventId'>
type TreasureHome = Pick<Treasure, 'questId' | 'locationId' | 'partId' | 'eventId'>

/** Level frames through Parts, and the designed party size. */
export function useFrames() {
  const story = useStory()
  const adventure = useAdventureStore(s => s.adventure)
  const locations = useAdventureStore(s => s.locations)
  const quests = useAdventureStore(s => s.quests)
  const events = useAdventureStore(s => s.events)
  return useMemo(() => ({
    story,
    /** The party size the adventure is designed for (encounters and treasure are planned for it). */
    partySize: designedPartySize(adventure),
    encounterPart: (e: EncounterHome) => story.byId(encounterPart(e, locations, events)),
    encounterFrame: (e: EncounterHome) => story.byId(encounterPart(e, locations, events))?.level,
    treasurePart: (t: TreasureHome) => story.byId(treasurePart(t, locations, quests, events)),
    treasureFrame: (t: TreasureHome) => story.byId(treasurePart(t, locations, quests, events))?.level,
    questFrame: (q: Pick<Quest, 'partId'>) => story.byId(q.partId)?.level,
    /** What an encounter is planned for: "Part 2 · level 4, for 5 PCs" (no Part: "No Part, for 5 PCs"). */
    planText: (e: EncounterHome) => {
      const p = story.byId(encounterPart(e, locations, events))
      const size = designedPartySize(adventure)
      return `${p ? `${partLabel(p)} · level ${p.level}` : 'No Part'}, for ${size} ${size === 1 ? 'PC' : 'PCs'}`
    },
    /** A place's Part: its own, or inherited (`from` the place naming it). */
    placePart: (id: string | undefined) => {
      const l = id ? locations.find(x => x.id === id) : undefined
      const p = l ? effectivePart(locations, l) : undefined
      const info = p ? story.byId(p.partId) : undefined
      return info && p ? { ...info, from: p.from } : undefined
    },
  }), [story, adventure, locations, quests, events])
}

/** The Part new content goes into when nothing else says (`currentPart`), read once outside React. */
export function currentPartId(): string | undefined {
  const s = useAdventureStore.getState()
  return currentPart(storyOf(s.adventure, s.parts), partyLevel(s.playerCharacters))?.part.id
}
