import { useUiStore } from '../../stores/ui-store'
import { useAdventureStore } from '../../stores/adventure-store'
import { PlayView } from '../play/PlayView'
import { EncounterEditor } from '../adventure/EncounterEditor'
import { LocationEditor } from '../adventure/LocationEditor'
import { EntityList } from '../adventure/EntityList'
import { CombatView } from '../combat/CombatView'
import { RewardsView } from '../rewards/RewardsView'
import { NpcsView } from '../npc/NpcsView'
import { StoryView } from '../story/StoryView'
import { RecordCompendium } from '../compendium/RecordCompendium'
import { RECORD_KINDS } from '../compendium/record-kinds'

export function ContentArea() {
  const view = useUiStore((s) => s.view)
  const adventureId = useAdventureStore((s) => s.adventureId)

  // Compendium pages work without an adventure: published entries and Workshop drafts.
  if (view.type === 'compendium') {
    return <RecordCompendium kind={RECORD_KINDS[view.kind]} initialId={view.id} draftId={view.draftId} key={view.kind} />
  }
  if (!adventureId) {
    return <PlayView />
  }

  switch (view.type) {
    case 'play':
      return <PlayView />
    case 'encounter':
      return <EncounterEditor encounterId={view.encounterId} key={view.encounterId} />
    case 'location':
      return <LocationEditor locationId={view.locationId} selectId={view.selectId} selectBlock={view.selectBlock} rename={view.rename} n={view.n} key={view.locationId ?? ':top'} />
    case 'rewards':
      return <RewardsView initialLevel={view.level} key={view.level ?? ''} />
    case 'story':
      return <StoryView partId={view.partId} eventId={view.eventId} selectId={view.selectId} noPart={view.noPart} />
    case 'npcs':
      return <NpcsView initialId={view.id} />
    case 'combat':
      return <CombatView />
    case 'entity-list':
      return <EntityList entityType={view.entityType} id={view.id} key={view.entityType} />
    default:
      return <PlayView />
  }
}
