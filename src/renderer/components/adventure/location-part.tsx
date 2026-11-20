// A place's Part (docs/story-and-npcs-plan.md, step 5): with no level mark of its own or above it, its encounter and
// treasure are planned at that Part's entry level (@common/story-levels). A line of its summary and of the location's
// own pane, "Part 2 · L4" (L: the place's derived level), or "Part 2 · L4 · from Old Chapel" when it takes
// the Part of a place holding it (`effectivePart`); shown when it has one, or when it has an encounter without one (then
// with the warning icon). The chevron after it opens the Parts; so does Part ▸ in the place's menu and the page's ⋯,
// with "Inherit" (or "None" when nothing holding it has a Part) to clear its own.

import { useState } from 'react'
import type { Location, Part } from '@common/types'
import { effectivePart, partLabel, partOwnName, partTitle, type Story } from '@common/story'
import { useAdventureStore } from '../../stores/adventure-store'
import { useStory } from '../../hooks/use-story'
import { Icon } from '../shared/Icon'
import { Menu, type MenuItem } from './location-menus'
import { WarningIcon } from './level-warnings'

/** The Parts to pick from for a place, then Inherit (or None) to clear its own. */
export function partChoices(location: Location, locations: readonly Location[], story: Story<Part>, onSave: (patch: Partial<Location>) => void): MenuItem[] {
  const parent = location.parentId ? locations.find(l => l.id === location.parentId) : undefined
  const inherited = parent && effectivePart(locations, parent)
  const info = inherited && story.byId(inherited.partId)
  return [
    ...story.parts.map((p): MenuItem => ({
      label: `${partLabel(p)} · L${p.level}${partOwnName(p.part) ? `: ${partOwnName(p.part)}` : ''}`,
      checked: location.partId === p.part.id,
      icon: 'bookmark',
      className: 'location-part-choice',
      onSelect: () => onSave({ partId: p.part.id }),
    })),
    {
      label: info ? `Inherit (${partLabel(info)} · L${info.level})` : 'None',
      title: info ? `Take the Part of ${(inherited?.from ?? parent)?.name || 'the place holding it'}` : 'No Part',
      checked: !location.partId,
      icon: info ? 'corner-left-up' : 'circle-off',
      className: 'location-part-clear',
      separated: true,
      onSelect: () => onSave({ partId: undefined }),
    },
  ]
}

/** Part ▸, for a place's menu and the page's ⋯. */
export const partMenuItem = (location: Location, locations: readonly Location[], story: Story<Part>, onSave: (patch: Partial<Location>) => void): MenuItem =>
  ({ label: 'Part', icon: 'bookmark', title: 'The Part its encounter and treasure belong to', className: 'location-menu-part', submenu: partChoices(location, locations, story, onSave) })

export function PartLine({ location, onSave }: { location: Location; onSave: (patch: Partial<Location>) => void }) {
  const story = useStory()
  const locations = useAdventureStore(s => s.locations)
  const hasEncounter = useAdventureStore(s => s.encounters.some(e => e.locationId === location.id))
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const p = effectivePart(locations, location)
  const info = p && story.byId(p.partId)
  const level = story.levels.levelOf('place', location.id).level
  if (!info && !hasEncounter) return null
  return (
    <div className="location-fact location-fact-part">
      <span className="location-fact-icon" title="Part"><Icon name="bookmark" label="Part" /></span>
      <span className="location-fact-text" style={{ gap: 4 }}>
        {info
          ? <span className="location-part-text" title={`${partTitle(info)} (entered at level ${info.level}; this place level ${level})${p?.from ? `, as ${p.from.name || 'the place holding it'}` : ''}`}>
              {partLabel(info)} · L{level}{p?.from ? ` · from ${p.from.name || 'Unnamed'}` : ''}</span>
          : <>
              <span className="location-part-text" style={{ color: 'var(--muted)' }}>No Part</span>
              <WarningIcon icon="triangle-exclamation-point" text="No Part: its encounter has no level" />
            </>}
        <button className="sb-icon-btn location-part-pick" aria-label="Set its Part" title="Set its Part" aria-haspopup="menu"
          onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.bottom + 2 }) }}>
          <Icon name="chevron-down" /></button>
      </span>
      {menu && <Menu items={partChoices(location, locations, story, onSave)} x={menu.x} y={menu.y} onClose={() => setMenu(null)} label="Part" />}
    </div>
  )
}
