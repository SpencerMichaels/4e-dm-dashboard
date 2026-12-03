// The open adventure's story (@common/story) as the views read it: its Parts in reading order with their numbers and
// entry levels, and the derived level of everything (@common/story-levels: marks, else Parts' entry levels, else the
// adventure's start), for the party size the adventure is designed for.

import { useMemo } from 'react'
import type { Encounter, Quest, Treasure } from '@common/types'
import { currentPart, designedPartySize, effectivePart, encounterPart, questPart, storyOf, treasurePart } from '@common/story'
import { runLevel } from '@common/story-levels'
import { partyLevel } from '@common/rules/party'
import { useAdventureStore, type AdventureState } from '../stores/adventure-store'

const storyFrom = (s: Pick<AdventureState, 'adventure' | 'parts' | 'arcs' | 'events' | 'locations' | 'encounters' | 'quests' | 'treasures' | 'npcs'>) =>
  storyOf(s.adventure, s.parts, { arcs: s.arcs, events: s.events, locations: s.locations, encounters: s.encounters, quests: s.quests, treasures: s.treasures, npcs: s.npcs })

export function useStory() {
  const adventure = useAdventureStore(s => s.adventure)
  const parts = useAdventureStore(s => s.parts)
  const arcs = useAdventureStore(s => s.arcs)
  const events = useAdventureStore(s => s.events)
  const locations = useAdventureStore(s => s.locations)
  const encounters = useAdventureStore(s => s.encounters)
  const quests = useAdventureStore(s => s.quests)
  const treasures = useAdventureStore(s => s.treasures)
  // What an NPC carries is at the level of where it is now.
  const npcs = useAdventureStore(s => s.npcs)
  return useMemo(() => storyFrom({ adventure, parts, arcs, events, locations, encounters, quests, treasures, npcs }), [adventure, parts, arcs, events, locations, encounters, quests, treasures, npcs])
}

type EncounterHome = Pick<Encounter, 'locationId' | 'partId' | 'eventId'>
type TreasureHome = Pick<Treasure, 'questId' | 'locationId' | 'partId' | 'eventId' | 'npcId'>

/** Derived levels (each with its source), the Parts content belongs to, and the designed party size. */
export function useFrames() {
  const story = useStory()
  const adventure = useAdventureStore(s => s.adventure)
  const locations = useAdventureStore(s => s.locations)
  const quests = useAdventureStore(s => s.quests)
  const events = useAdventureStore(s => s.events)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const npcs = useAdventureStore(s => s.npcs)
  const today = useMemo(() => partyLevel(pcs), [pcs])
  return useMemo(() => {
    const { levels } = story
    return {
      story,
      levels,
      /** The party size the adventure is designed for (encounters and treasure are planned for it). */
      partySize: designedPartySize(adventure),
      /** The active party's level now (`partyLevel`), what follows the party is fought at. */
      partyLevel: today,
      encounterPart: (e: EncounterHome) => story.byId(encounterPart(e, locations, events)),
      /** An encounter's derived level with its source (Rewards counts it there). */
      encounterLevel: (e: EncounterHome) => levels.encounter(e),
      encounterFrame: (e: EncounterHome) => levels.encounter(e).level,
      /** The level an encounter is fought at: its derived level, or the party's now when it follows the party (`runLevel`). */
      runLevel: (e: EncounterHome) => runLevel(levels.encounter(e), today),
      treasurePart: (t: TreasureHome) => story.byId(treasurePart(t, locations, quests, events, npcs)),
      treasureLevel: (t: TreasureHome) => levels.treasure(t),
      treasureFrame: (t: TreasureHome) => levels.treasure(t).level,
      questPart: (q: Pick<Quest, 'partId' | 'eventId'>) => story.byId(questPart(q, events)),
      questLevel: (q: Pick<Quest, 'partId' | 'eventId'>) => levels.quest(q),
      questFrame: (q: Pick<Quest, 'partId' | 'eventId'>) => levels.quest(q).level,
      /** A place's Part: its own, or inherited (`from` the place naming it). */
      placePart: (id: string | undefined) => {
        const l = id ? locations.find(x => x.id === id) : undefined
        const p = l ? effectivePart(locations, l) : undefined
        const info = p ? story.byId(p.partId) : undefined
        return info && p ? { ...info, from: p.from } : undefined
      },
      /** A place's derived level. */
      placeLevel: (id: string | undefined) => levels.levelOf('place', id).level,
    }
  }, [story, adventure, locations, quests, events, npcs, today])
}

/** The Part new content goes into when nothing else says (`currentPart`), read once outside React. */
export function currentPartId(): string | undefined {
  const s = useAdventureStore.getState()
  return currentPart(storyFrom(s), partyLevel(s.playerCharacters))?.part.id
}
