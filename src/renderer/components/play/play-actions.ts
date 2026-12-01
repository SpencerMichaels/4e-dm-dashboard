// What the dashboard does to the adventure, shared by its panels, its windows and the quick search (CommandPalette).

import type { PlayTabRecord } from '@common/play'
import { movePcs } from '../adventure/location-places'

/** Moves a tab's group to a place, together (the tab goes with it: its PCs are where it is). */
export const moveGroup = (tab: PlayTabRecord, placeId: string) => { if (tab.pcs.length && placeId !== tab.placeId) void movePcs(tab.pcs, placeId) }
