import { useRef } from 'react'
import type { PlayerMap as PlayerMapState } from '@common/types'
import { fitView, imageMatrix, rotatedSize, toScreen, type MapView, type Size } from '@common/location-map'
import { cellBox, type MapGrid } from '@common/map-grid'
import { useImage } from '@renderer/hooks/use-image'
import { MapImage, MapPin, NpcChip, PcChip, SKETCH_SIZE, useBoxSize, useImageSize, usePinLabels } from '@renderer/components/adventure/location-pin'

/**
 * A map shown to players (the location page's Show map): the whole image fitted to the window, turned as the DM reads
 * it, never titled with its place's name, with its pins (only the revealed ones and those with PCs there, main decides), each with its name and the PCs on it,
 * and the NPCs players see with them (rounded squares after the PCs' chips; dead ones greyed).
 * A map whose places have areas (rooms found on a battle map) is dark but for the revealed areas.
 */
export function PlayerMap({ map }: { map: PlayerMapState }) {
  const url = useImage(map.imageId)
  const loaded = useImageSize(url)
  const size = map.imageId ? loaded : SKETCH_SIZE
  const rotation = map.rotation ?? 0
  const box = useRef<HTMLDivElement>(null)
  const boxSize = useBoxSize(box)
  const view = size && boxSize && boxSize.w > 0 && boxSize.h > 0 ? fitView(boxSize, size, rotation) : null
  // Names placed clear of each other and of every marker (usePinLabels); with no room, left out.
  const pins = view && size ? map.pins.map(p => ({ pin: p, at: toScreen(p, size, rotation, view) })) : []
  const labels = usePinLabels(() => box.current, pins.map(({ pin: p, at }) => ({ id: p.id, at, name: p.name, chips: p.pcs.length + (p.npcs?.length ?? 0) })))
  return (
    <div style={{ height: '100cqh', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 24, boxSizing: 'border-box', background: 'var(--background)', color: 'var(--text)' }}>
      <div ref={box} className="player-map" data-rotation={rotation} style={{ flex: 1, minHeight: 0, width: '100%', position: 'relative', overflow: 'hidden' }}>
        {view && size && <MapImage url={map.imageId ? url : null} size={size} rotation={rotation} view={view} />}
        {view && size && map.masked && map.grid && <AreaMask areas={map.areas ?? []} grid={map.grid} size={size} rotation={rotation} view={view} />}
        {pins.map(({ pin: p, at }) => {
          return <MapPin key={p.id} id={p.id} name={p.name} x={at.x} y={at.y} labelAt={labels.placed.get(p.id)} faceImageId={p.faceImageId} faceText={(p.name.trim()[0] ?? '?').toUpperCase()}
            pcs={p.pcs.length || p.npcs?.length ? <>
              {p.pcs.map(pc => <PcChip key={pc.id} pc={pc} title={pc.name} />)}
              {/* The NPCs players see there (main sends only those: at the PCs' place, never a hidden one), named as they know them. */}
              {p.npcs?.map(n => <NpcChip key={n.key} npc={{ id: n.key, name: n.name, imageId: n.imageId, inside: n.inside, dead: n.dead }} title={n.name} />)}
            </> : null} />
        })}
      </div>
    </div>
  )
}

/** How far each revealed square is drawn past its edges, a share of a square: the room's own walls show. */
const SQUARE_BLEED = 0.1

/** Dark over the whole map but its revealed areas' squares, which show the image as it is. */
function AreaMask({ areas, grid, size, rotation, view }: { areas: NonNullable<PlayerMapState['areas']>; grid: MapGrid; size: Size; rotation: number; view: MapView }) {
  const r = rotatedSize(size, rotation)
  // A hair larger than the image, so no edge of it shows.
  const box = { x: view.x - 1, y: view.y - 1, width: r.w * view.scale + 2, height: r.h * view.scale + 2 }
  return (
    <svg className="player-map-mask" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      <defs>
        <mask id="player-map-revealed" maskUnits="userSpaceOnUse">
          <rect {...box} fill="white" />
          <g transform={imageMatrix(size, rotation, view)}>
            {areas.map(a => <g key={a.id} className="player-map-area" data-id={a.id}>
              {a.cells.map(c => {
                const b = cellBox(grid, c), m = (b.x1 - b.x0) * SQUARE_BLEED
                return <rect key={c.join()} x={b.x0 - m} y={b.y0 - m} width={b.x1 - b.x0 + 2 * m} height={b.y1 - b.y0 + 2 * m} fill="black" />
              })}
            </g>)}
          </g>
        </mask>
      </defs>
      <rect {...box} fill="#000" mask="url(#player-map-revealed)" />
    </svg>
  )
}
