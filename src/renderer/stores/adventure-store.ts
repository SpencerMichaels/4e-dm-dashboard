import { create } from 'zustand'
import type { Adventure, CreatureRecord, Encounter, Location, PlayerCharacter, CompendiumAnnotation, ItemRecord, TrapRecord, DiseaseRecord, TemplateRecord, ThemeRecord, ChallengeRecord, Treasure, LevelPlan, Quest, Connection, Npc } from '@common/types'

export interface AdventureState {
  adventureId: string | null
  adventure: Adventure | null
  creatures: CreatureRecord[]
  encounters: Encounter[]
  locations: Location[]
  items: ItemRecord[]
  playerCharacters: PlayerCharacter[]
  // Treasure by level frame, and per-level plans (treasure mode, rolled slots)
  treasures: Treasure[]
  levelPlans: LevelPlan[]
  quests: Quest[]
  // Ways between places (DM only)
  connections: Connection[]
  npcs: Npc[]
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
  quests: [] as Quest[],
  connections: [] as Connection[],
  npcs: [] as Npc[],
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
