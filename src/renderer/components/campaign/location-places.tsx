// Where a location sits among the campaign's places (location-tree.ts): the path of places that hold it, shown in its
// banner, and the places and events inside it, sections of its page (Places, Events) and rows of the Locations page. A place's encounter
// shows at a glance in both (EncounterCell).

import { useEffect, useState } from 'react'
import type { Location } from '@common/types'
import { ancestorsOf, childrenOf } from '@common/location-tree'
import { encounterFrame, encounterPartySize, isSkillChallenge } from '@common/rules/rewards'
import { useCampaignStore } from '../../stores/campaign-store'
import { useUiStore } from '../../stores/ui-store'
import { useCampaignActions } from '../../hooks/use-campaign'
import { useEncounterXp } from '../rewards/encounter-xp'
import { useParty } from '../treasure/treasure-data'
import { encounterDifficulty, encounterLevel } from '../creature/dnd4e-utils'
import { Icon } from '../shared/Icon'
import { DifficultyPill } from './location-encounters'
import { SectionHeader, createLocationEncounter, useLocationEncounter } from './location-rows'

const FITS = { overflow: 'visible' } as const

/** A place's encounter at a glance: its level and difficulty for the party it's planned for, a skill challenge as such, done marked. */
export function EncounterCell({ locationId, xp, party }: { locationId: string; xp: Record<string, number>; party: { level: number | undefined; size: number } }) {
  const e = useCampaignStore(s => s.encounters.find(x => x.locationId === locationId))
  if (!e) return <span style={{ ...FITS, color: 'var(--muted)' }}>–</span>
  const total = xp[e.id] ?? 0
  const size = encounterPartySize(e, party.size)
  const frame = encounterFrame(e, party.level)
  const alone = isSkillChallenge(e)
  const difficulty = !alone && total > 0 && frame != null ? encounterDifficulty(total, size, frame) : undefined
  return (
    <span className="location-tree-encounter" style={{ ...FITS, display: 'inline-flex', alignItems: 'center', gap: 6, opacity: e.done ? 0.55 : 1 }}
      title={e.done ? 'Done' : undefined}>
      {alone ? 'Skill challenge' : total > 0 ? `Level ${encounterLevel(total, size)}` : 'Empty'}
      {difficulty && <DifficultyPill difficulty={difficulty} />}
      {e.done && <Icon name="check" label="done" />}
    </span>
  )
}

/** The places that hold this one, outermost first, each a link to its page; nothing at the top level. */
export function LocationPath({ location, style }: { location: Location; style?: React.CSSProperties }) {
  const locations = useCampaignStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const path = ancestorsOf(locations, location.id)
  if (!path.length) return null
  return (
    <nav className="location-path" aria-label="Where this location is" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, fontFamily: 'var(--font-ui)', fontSize: 'var(--font-size-sm)', fontWeight: 400, ...style }}>
      {path.map(l => (
        <span key={l.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <a href="#" className="location-path-link" onClick={e => { e.preventDefault(); setView({ type: 'location', locationId: l.id }) }}
            style={{ color: 'inherit', textDecoration: 'none' }}>{l.name || 'Unnamed location'}</a>
          <Icon name="chevron-right" />
        </span>
      ))}
    </nav>
  )
}

const KINDS = {
  place: { title: 'Places', add: '+ Place', name: 'New Location', addTitle: 'A new place inside this one: a room, a building (type its name)' },
  event: { title: 'Events', add: '+ Event', name: 'New Event', addTitle: 'A new event here: something that happens in this place, with its own encounter and treasure (type its name)' },
} as const

/**
 * The places inside this one (the rooms of a crypt, the buildings of a town), or its events (`kind`), each a link to
 * its page with its encounter at a glance. Shown once it has one (before that, its + is in the add row,
 * LocationAdds); while editing, the + in its header makes another. A new one's name is typed first (`newId`: one made
 * from the add row).
 */
export function LocationPlaces({ location, kind = 'place', editing, collapsed, onToggle, newId }: {
  location: Location
  kind?: 'place' | 'event'
  editing: boolean
  collapsed?: boolean
  onToggle?: () => void
  newId?: string | null
}) {
  const k = KINDS[kind]
  const locations = useCampaignStore(s => s.locations)
  const setView = useUiStore(s => s.setView)
  const { createLocation } = useCampaignActions()
  const xp = useEncounterXp()
  const party = useParty()
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const places = childrenOf(locations, location.id).filter(l => !!l.event === (kind === 'event'))
  const made = newId ? places.find(l => l.id === newId) : undefined
  useEffect(() => { if (made) setRenaming({ id: made.id, name: made.name }) }, [made?.id])
  if (!places.length) return null
  const rename = () => {
    const l = renaming && locations.find(x => x.id === renaming.id)
    if (l && renaming.name.trim() && renaming.name.trim() !== l.name) void window.api.entity.save('location', { ...l, name: renaming.name.trim(), updatedAt: new Date().toISOString() })
    setRenaming(null)
  }
  return (
    <div className={`stat-block-4e location-places location-${kind}s`} style={{ fontSize: 12, lineHeight: 1.5, flexShrink: 0 }}>
      <SectionHeader title={k.title} collapsed={collapsed} onToggle={onToggle}>
        {editing && <button className={`btn btn-sm location-add-${kind}`} title={k.addTitle}
          onClick={async e => { e.stopPropagation(); const l = await createLocation(k.name, location.id, kind === 'event'); setRenaming({ id: l.id, name: l.name }) }}>{k.add}</button>}
      </SectionHeader>
      {!collapsed && (
          <div className="striped-rows" role="list">
            {places.map(l => renaming?.id === l.id
              ? <div key={l.id} role="listitem" className="sb-list-row" style={{ height: 22, display: 'flex', alignItems: 'center' }}>
                  <input autoFocus className="ghost" value={renaming.name} aria-label="Location name" onFocus={e => e.target.select()}
                    onChange={e => setRenaming({ id: l.id, name: e.target.value })} onBlur={rename}
                    onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRenaming(null) }} style={{ color: 'inherit', font: 'inherit', flex: 1 }} />
                </div>
              : <div key={l.id} role="listitem" className="sb-list-row sb-row-link location-place-row" style={{ height: 22, display: 'flex', alignItems: 'center' }}>
                  <button className="sb-row-button" onClick={() => setView({ type: 'location', locationId: l.id })}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.name || (l.event ? 'Unnamed event' : 'Unnamed location')}</span>
                    <EncounterCell locationId={l.id} xp={xp} party={party} />
                  </button>
                </div>)}
          </div>)}
    </div>
  )
}

/**
 * Quiet buttons for what the location doesn't have yet, read or editing alike (so Edit moves nothing): + Place (a
 * place inside it), + Event (an event here), both named by typing, and + Encounter (a fight or a skill challenge here,
 * opened in the builder). Once it has one, its section shows instead. An event holds no places or events.
 */
export function LocationAdds({ location, onNew }: { location: Location; onNew: (id: string) => void }) {
  const locations = useCampaignStore(s => s.locations)
  const children = locations.filter(l => l.parentId === location.id)
  const encounter = useLocationEncounter(location.id)
  const setView = useUiStore(s => s.setView)
  const { createLocation } = useCampaignActions()
  const holds = !location.event
  const hasPlaces = !holds || children.some(l => !l.event)
  const hasEvents = !holds || children.some(l => l.event)
  if (hasPlaces && hasEvents && encounter) return null
  const add = (kind: 'place' | 'event') => (
    <button className={`btn btn-sm location-add-${kind}`} title={KINDS[kind].addTitle}
      onClick={async () => { const l = await createLocation(KINDS[kind].name, location.id, kind === 'event'); onNew(l.id) }}>{KINDS[kind].add}</button>
  )
  return (
    <div className="location-adds" style={{ flexShrink: 0, display: 'flex', gap: 'var(--space-2)' }}>
      {!hasPlaces && add('place')}
      {!hasEvents && add('event')}
      {!encounter && <button className="btn btn-sm location-add-encounter" title="A fight or a skill challenge here, named after the location (build it in the encounter builder; or attach one from the Encounters tab while editing)"
        onClick={async () => { const n = await createLocationEncounter(location); setView({ type: 'encounter', encounterId: n.id }) }}>+ Encounter</button>}
    </div>
  )
}
