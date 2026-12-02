// A derived level with its source, as one chip wherever a level shows (docs/story-and-npcs-plan.md, Revision 2):
// "L2 · from Plague House basement", "L1 · start", "L3 · from the end of Book 1". What follows the party (an event with
// a When and no mark of its own, and what takes its level from one) says so: "L2 · follows the party: L4 today" (fought
// at the party's level; Rewards counts it at its derived level). The tooltip says the same in a sentence.

import { useMemo } from 'react'
import type { DerivedLevel, SourceNames } from '@common/story-levels'
import { levelSourceText } from '@common/story-levels'
import type { Encounter } from '@common/types'
import { isOneShot, partLabel, partTitle } from '@common/story'
import { eventLabel } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { useFrames, useStory } from '../../hooks/use-story'
import { partyLevel } from '@common/rules/party'
import { placeLabel } from '@common/location-map'

/** The names a source's text uses: an event's name, a place's, a Part's title, an Arc's name. */
export function useLevelNames(): SourceNames {
  const story = useStory()
  const events = useAdventureStore(s => s.events)
  const locations = useAdventureStore(s => s.locations)
  const arcs = useAdventureStore(s => s.arcs)
  return useMemo(() => ({
    event: id => { const e = events.find(x => x.id === id); return e ? e.name || eventLabel(e) : undefined },
    place: id => { const l = locations.find(x => x.id === id); return l?.name ? placeLabel(l, locations) : undefined },
    part: id => { const p = story.byId(id); return p ? partTitle(p) : undefined },
    arc: id => arcs.find(x => x.id === id)?.name || undefined,
  }), [story, events, locations, arcs])
}

/** The chip's text and tooltip. `today`: the active party's level (what follows the party is fought at). */
export function levelChipText(d: DerivedLevel, names: SourceNames, today: number | undefined, max?: number, inPart?: string): { level: string; source: string; title: string } {
  const level = max != null && max > d.level ? `L${d.level}-${max}` : `L${d.level}`
  // A mark on the Part it is shown with: "Part mark" (its name is beside it already).
  const from = d.source.kind === 'part' && d.source.partId === inPart ? 'Part mark' : levelSourceText(d.source, names)
  const span = max != null && max > d.level ? `Levels ${d.level}-${max}: entered at level ${d.level}` : `Level ${d.level}`
  const why = d.source.kind === 'start' ? 'the adventure\'s start' : d.source.kind === 'part' ? `from the level mark on ${names.part?.(d.source.partId) ?? 'its Part'}` : from
  if (d.followsParty) {
    return {
      level, source: `follows the party${today != null ? `: L${today} today` : ''}`,
      title: `Follows the party (it has a When and no level mark): fought at the party's level${today != null ? `, ${today} today` : ''}; counted at level ${d.level} (${why}) on Rewards`,
    }
  }
  return { level, source: from, title: `${span}, ${why}` }
}

/**
 * "L2 · from Plague House basement". `max`: the highest level a Part spans ("L2-3 · from …"); `inPart`: the Part shown
 * beside it (its own mark then reads "Part mark").
 */
/** `short`: the level alone ("L2"), its source in the tooltip only, after `about` (Play's event title bar: one line). */
export function LevelChip({ level: d, max, inPart, className, style, short, about }: { level: DerivedLevel; max?: number; inPart?: string; className?: string; style?: React.CSSProperties; short?: boolean; about?: string }) {
  const names = useLevelNames()
  const today = partyLevel(useAdventureStore(s => s.playerCharacters))
  const t = levelChipText(d, names, today, max, inPart)
  return (
    <span className={`level-chip${className ? ` ${className}` : ''}`} data-level={d.level} data-source={d.source.kind} data-follows-party={d.followsParty ? '' : undefined}
      title={about ? `${about} · ${t.title}` : t.title} style={{ whiteSpace: 'nowrap', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', ...style }}>
      <span className="level-chip-level">{t.level}</span>{!short && <span className="level-chip-source" style={{ opacity: 0.75 }}> · {t.source}</span>}
    </span>
  )
}

/**
 * What an encounter is planned for: "Part 2 · L4 · from Old Chapel · for 5 PCs" (no Part, or a one-shot: without it), its derived
 * level and the party size the adventure is designed for.
 */
export function EncounterPlan({ encounter: e }: { encounter: Pick<Encounter, 'locationId' | 'partId' | 'eventId'> }) {
  const frames = useFrames()
  const p = frames.encounterPart(e)
  const size = frames.partySize
  return <>
    {p && !isOneShot(frames.story) && <span className="encounter-plan-part" title={partTitle(p)}>{partLabel(p)} · </span>}
    <LevelChip level={frames.encounterLevel(e)} inPart={p?.part.id} />
    <span> · for {size} {size === 1 ? 'PC' : 'PCs'}</span>
  </>
}
