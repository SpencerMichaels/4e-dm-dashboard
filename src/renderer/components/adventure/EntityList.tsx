// The `entity-list` view: the PCs page (PCListView), and the compendium page for creatures and items. Encounters have
// no list of their own (2026-11-19): they are reached through their locations and events, the Rewards page, the
// + Encounter picker and the command palette.

import { RecordCompendium } from '../compendium/RecordCompendium'
import { RECORD_KINDS } from '../compendium/record-kinds'
import type { EntityType } from '@common/types'
import { PCListView } from './PCListView'

export function EntityList({ entityType, id }: { entityType: EntityType; /** The PC selected at first. */ id?: string }) {
  // The PCs page's keys (n, i) are its own.
  if (entityType === 'player-character') return <PCListView initialId={id} />
  if (entityType === 'creature' || entityType === 'item') return <RecordCompendium kind={RECORD_KINDS[entityType]} />
  return null
}
