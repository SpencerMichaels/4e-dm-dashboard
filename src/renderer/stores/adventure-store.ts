import { create } from 'zustand'
import type { Adventure, CreatureRecord, Encounter, Location, PlayerCharacter, CompendiumAnnotation, ItemRecord, TrapRecord, DiseaseRecord, TemplateRecord, ThemeRecord, ChallengeRecord, Treasure, LevelPlan, Arc, Part, Quest, Connection, Npc, StoryEvent, EventLink } from '@common/types'

export interface AdventureState {
  adventureId: string | null
  adventure: Adventure | null
  creatures: CreatureRecord[]
  encounters: Encounter[]
  locations: Location[]
  items: ItemRecord[]
  playerCharacters: PlayerCharacter[]
  // Treasure, each level's plan (its treasure mode and rolled slots), and the story's Arcs and Parts
  treasures: Treasure[]
  levelPlans: LevelPlan[]
  arcs: Arc[]
  parts: Part[]
  quests: Quest[]
  // Ways between places (DM only)
  connections: Connection[]
  npcs: Npc[]
  // The story's events and the "leads to" links between them
  events: StoryEvent[]
  eventLinks: EventLink[]
  annotations: Record<string, CompendiumAnnotation>
  // Kit-native adventure records (AdventureRecord envelopes)
  traps: TrapRecord[]
  diseases: DiseaseRecord[]
  templates: TemplateRecord[]
  themes: ThemeRecord[]
  challenges: ChallengeRecord[]

  // Actions — populated from IPC broadcasts, not local mutations
  setAdventureState: (state: Partial<AdventureState>) => void
  reset: () => void
}

const initialState = {
  adventureId: null as string | null,
  adventure: null as Adventure | null,
  creatures: [] as CreatureRecord[],
  encounters: [] as Encounter[],
  locations: [] as Location[],
  items: [] as ItemRecord[],
  playerCharacters: [] as PlayerCharacter[],
  treasures: [] as Treasure[],
  levelPlans: [] as LevelPlan[],
  arcs: [] as Arc[],
  parts: [] as Part[],
  quests: [] as Quest[],
  connections: [] as Connection[],
  npcs: [] as Npc[],
  events: [] as StoryEvent[],
  eventLinks: [] as EventLink[],
  annotations: {} as Record<string, CompendiumAnnotation>,
  traps: [] as TrapRecord[],
  diseases: [] as DiseaseRecord[],
  templates: [] as TemplateRecord[],
  themes: [] as ThemeRecord[],
  challenges: [] as ChallengeRecord[],
}

export const useAdventureStore = create<AdventureState>()((set) => ({
  ...initialState,
  setAdventureState: (state) => set(state),
  reset: () => set(initialState),
}))
