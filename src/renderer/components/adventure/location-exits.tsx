// Exits on the DM's map (2026-12-02, the DM: "clickable arrows pointing out of the current region and into each adjacent
// one"): for a group standing in a room or on a block of this map, a small arrow at each opening of that area into
// another (@common/map-exits: Find rooms' openings, else shared sides; a connection's way too), just outside it,
// pointing out. A click moves the group there (onto a block: it stands in the passage, which main reveals). Screen-sized
// and upright on a turned map (only the arrow turns); never on the Player window. The chips of PCs and NPCs on a block
// stand at its middle square (`BlockChips`).

import { useMemo } from 'react'
import type { Location, MapBlock } from '@common/types'
import { toScreen, placeLabel, type MapView } from '@common/location-map'
import { liveConnections } from '@common/location-connections'
import { blockRegion, exitMarkers, placeRegion, regionAdjacency, regionAreas, regionSpot, type RegionKey, type Spot } from '@common/map-exits'
import { blockCells, middleCell } from '@common/map-blocks'
import { cellCentre, latticeOf, type MapGrid } from '@common/map-grid'
import { BLOCK_NAME } from '@common/play'
import { byName } from '@common/npcs'
import { isActivePc } from '@common/rules/party'
import { useAdventureStore } from '../../stores/adventure-store'
import { Icon } from '../shared/Icon'
import { chipNodes } from './location-places'
import { pinScreenSizes } from '@common/pin-size'

/** A group the map shows exits for: its PCs and where it stands. */
export interface ExitGroup { pcs: string[]; spot: Spot }

/** How far past the opening an arrow sits, in screen pixels (just outside the area being left). */
const OUT = 12

interface Frame { size: { w: number; h: number }; rotation: number; view: MapView }

/** A spot's region on this map (the map of `holderId`), if it is one of its areas. */
function regionOnMap(spot: Spot, holderId: string, places: readonly Location[]): RegionKey | null {
  if (spot.blockId) return spot.placeId === holderId ? blockRegion(spot.blockId) : null
  return places.some(p => p.id === spot.placeId) ? placeRegion(spot.placeId) : null
}

/** The exit arrows of each group standing in an area of this map. */
export function ExitLayer({ holder, places, grid, frame, groups, onMove }: {
  holder: Location
  places: readonly Location[]
  grid: MapGrid
  frame: Frame
  groups: readonly ExitGroup[]
  onMove: (group: ExitGroup, to: Spot) => void
}) {
  const locations = useAdventureStore(s => s.locations)
  const pcs = useAdventureStore(s => s.playerCharacters)
  const connections = useAdventureStore(s => s.connections)
  const adjacency = useMemo(() => regionAdjacency(holder, places, liveConnections(connections, locations)), [holder, places, connections, locations])
  const areas = useMemo(() => regionAreas(holder, places), [holder, places])
  const onMap = groups.flatMap(g => { const r = regionOnMap(g.spot, holder.id, places); return r && areas.has(r) ? [{ group: g, region: r }] : [] })
  if (!onMap.length) return null
  const { size, rotation, view } = frame
  const screen = (x: number, y: number) => toScreen({ x: x / size.w, y: y / size.h }, size, rotation, view)
  const nameOf = (to: RegionKey) => {
    const spot = regionSpot(holder.id, to)
    if (spot.blockId) return BLOCK_NAME
    const l = places.find(p => p.id === spot.placeId)
    return l ? placeLabel(l, locations) : '?'
  }
  return (
    <div className="map-exits" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {onMap.flatMap(({ group, region }) => (adjacency.get(region) ?? []).flatMap(exit => exitMarkers(grid, exit, areas, region).map((m, i) => {
        const at = screen(m.x, m.y), ahead = screen(m.x + m.dx * grid.size, m.y + m.dy * grid.size)
        const dx = ahead.x - at.x, dy = ahead.y - at.y, n = Math.hypot(dx, dy) || 1
        const angle = Math.atan2(dy, dx) * 180 / Math.PI
        const to = nameOf(exit.to)
        const who = onMap.length > 1 ? `${group.pcs.map(id => pcs.find(p => p.id === id)?.name || '?').join(', ')} → ` : ''
        const title = `${who}${to}${exit.secret ? ' (secret)' : ''}`
        return (
          <button key={`${group.pcs.join()}:${exit.to}:${i}`} className={`map-exit${exit.secret ? ' secret' : ''}`} data-to={exit.to}
            style={{ left: at.x + dx / n * OUT, top: at.y + dy / n * OUT }} aria-label={`Move to ${to}`} title={title}
            onPointerDown={e => { if (e.button === 0) e.stopPropagation() }}
            onClick={e => { e.stopPropagation(); onMove(group, regionSpot(holder.id, exit.to)) }}
            onDoubleClick={e => e.stopPropagation()}
            onContextMenu={e => { e.preventDefault(); e.stopPropagation() }}>
            <Icon name="arrow-right" style={{ transform: `rotate(${angle}deg)` }} />
            {exit.secret && <Icon name="lock" className="map-exit-lock" />}
          </button>
        )
      })))}
    </div>
  )
}

/** The NPCs' (and on Play the active PCs') chips on each block of this map, at its middle square (a block has no pin). */
export function BlockChips({ holder, blocks, grid, frame, party }: { holder: Location; blocks: readonly MapBlock[]; grid: MapGrid; frame: Frame; /** The PCs too (Play's Map window; never the Locations page). */ party: boolean }) {
  const pcs = useAdventureStore(s => s.playerCharacters)
  const npcs = useAdventureStore(s => s.npcs)
  const { size, rotation, view } = frame
  return <>{blocks.flatMap(b => {
    const here = party ? pcs.filter(p => isActivePc(p) && p.locationId === holder.id && p.blockId === b.id) : []
    const them = npcs.filter(n => n.locationId === holder.id && n.blockId === b.id).sort(byName)
    const cell = here.length || them.length ? middleCell(grid, blockCells(b)) : null
    if (!cell) return []
    const c = cellCentre(grid, cell)
    const at = toScreen({ x: c.x / size.w, y: c.y / size.h }, size, rotation, view)
    // Sized with the map, as a pin's (@common/pin-size); too small to tell apart, a count.
    const { chip } = pinScreenSizes(latticeOf(grid, cell[2]).size, view.scale)
    const nodes = chipNodes(here.map(p => ({ id: p.id, name: p.name || '?', color: p.color, imageId: p.tokenImageId, inside: false })),
      them.map(n => ({ id: n.id, name: n.name || '?', imageId: n.tokenImageId, inside: false, dead: n.dead })), chip, true)
    return [
      <div key={b.id} className="map-block-chips" data-block={b.id} style={{ position: 'absolute', left: at.x, top: at.y, transform: 'translate(-50%, -50%)', zIndex: 2 }}>
        {chip == null ? <span className="map-pin-chip-count" style={{ width: 20, height: 14 }} title={[...here, ...them].map(x => x.name).join(', ')}>{nodes.length}</span> : nodes}
      </div>,
    ]
  })}</>
}
