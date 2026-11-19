// An NPC's attitude toward the party (@common/npcs ATTITUDES: PF2e's attitude conditions, Player Core pp. 444, 447):
// a pill in its color, and the menu of the five plus "Not set".

import type { NpcAttitude } from '@common/types'
import { ATTITUDES, attitudeOf } from '@common/npcs'
import type { MenuItem } from '../adventure/location-menus'
import './npc.css'

export const ATTITUDE_TITLE = 'Attitude toward the party (PF2e Player Core pp. 444, 447)'

const ICONS: Record<NpcAttitude, string> = { helpful: 'heart-handshake', friendly: 'smile', indifferent: 'meh', unfriendly: 'frown', hostile: 'angry' }

/** The pill: its label on its color, as the encounter difficulty pills are drawn. */
export function AttitudePill({ attitude, title }: { attitude: NpcAttitude; title?: string }) {
  const a = attitudeOf(attitude)
  if (!a) return null
  return <span className={`npc-attitude-pill npc-attitude-${a.id}`} title={title} style={{ background: `var(${a.token})` }}>{a.label}</span>
}

/** The attitude menu's items: the five (the current one checked), then Not set. */
export function attitudeMenu(current: NpcAttitude | undefined, onPick: (attitude: NpcAttitude | undefined) => void): MenuItem[] {
  return [
    ...ATTITUDES.map((a): MenuItem => ({ label: a.label, icon: ICONS[a.id], dot: `var(${a.token})`, checked: current === a.id, onSelect: () => onPick(a.id) })),
    { label: 'Not set', icon: 'circle-dashed', checked: !current, separated: true, onSelect: () => onPick(undefined) },
  ]
}
