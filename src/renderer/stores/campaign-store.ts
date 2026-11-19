import { create } from 'zustand'
import type { Campaign, CreatureRecord, Encounter, Location, PlayerCharacter, CompendiumAnnotation, ItemRecord, TrapRecord, DiseaseRecord, TemplateRecord, ThemeRecord, ChallengeRecord, Treasure, LevelPlan, Quest, Connection } from '@common/types'

export interface CampaignState {
  campaignId: string | null
  campaign: Campaign | null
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
  annotations: Record<string, CompendiumAnnotation>
  // Kit-native campaign records (CampaignRecord envelopes)
  traps: TrapRecord[]
  diseases: DiseaseRecord[]
  templates: TemplateRecord[]
  themes: ThemeRecord[]
  challenges: ChallengeRecord[]

  // Actions — populated from IPC broadcasts, not local mutations
  setCampaignState: (state: Partial<CampaignState>) => void
  reset: () => void
}

const initialState = {
  campaignId: null as string | null,
  campaign: null as Campaign | null,
  creatures: [] as CreatureRecord[],
  encounters: [] as Encounter[],
  locations: [] as Location[],
  items: [] as ItemRecord[],
  playerCharacters: [] as PlayerCharacter[],
  treasures: [] as Treasure[],
  levelPlans: [] as LevelPlan[],
  quests: [] as Quest[],
  connections: [] as Connection[],
  annotations: {} as Record<string, CompendiumAnnotation>,
  traps: [] as TrapRecord[],
  diseases: [] as DiseaseRecord[],
  templates: [] as TemplateRecord[],
  themes: [] as ThemeRecord[],
  challenges: [] as ChallengeRecord[],
}

export const useCampaignStore = create<CampaignState>()((set) => ({
  ...initialState,
  setCampaignState: (state) => set(state),
  reset: () => set(initialState),
}))
