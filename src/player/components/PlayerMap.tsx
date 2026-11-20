import { useRef } from 'react'
import type { PlayerMap as PlayerMapState } from '@common/types'
import { fitView, rotatedSize, toScreen, type MapView, type Size } from '@common/location-map'
import { useImage } from '@renderer/hooks/use-image'
import { MapImage, MapPin, PcChip, SKETCH_SIZE, useBoxSize, useImageSize, usePinLabels } from '@renderer/components/adventure/location-pin'

/**
 * A map shown to players (the location page's Show map): the whole image fitted to the window, turned as the DM reads
 * it, with its pins (only the revealed ones and those with PCs there, main decides), each with its name and the PCs on it.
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
  const labels = usePinLabels(() => box.current, pins.map(({ pin: p, at }) => ({ id: p.id, at, name: p.name, chips: p.pcs.length })))
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 24, boxSizing: 'border-box', background: 'var(--background)', color: 'var(--text)' }}>
      <h1 className="player-map-title" style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '2.2rem', textAlign: 'center' }}>{map.title}</h1>
      <div ref={box} className="player-map" data-rotation={rotation} style={{ flex: 1, minHeight: 0, width: '100%', position: 'relative', overflow: 'hidden' }}>
        {view && size && <MapImage url={map.imageId ? url : null} size={size} rotation={rotation} view={view} />}
        {view && size && map.masked && <AreaMask areas={map.areas ?? []} size={size} rotation={rotation} view={view} />}
        {pins.map(({ pin: p, at }) => {
          return <MapPin key={p.id} id={p.id} name={p.name} x={at.x} y={at.y} labelAt={labels.placed.get(p.id)} faceImageId={p.faceImageId} faceText={(p.name.trim()[0] ?? '?').toUpperCase()}
            pcs={p.pcs.length ? p.pcs.map(pc => <PcChip key={pc.id} pc={pc} title={pc.name} />) : null} />
        })}
      </div>
    </div>
  )
}

/** Dark over the whole map but its revealed areas, which show the image as it is. */
function AreaMask({ areas, size, rotation, view }: { areas: NonNullable<PlayerMapState['areas']>; size: Size; rotation: number; view: MapView }) {
  const r = rotatedSize(size, rotation)
  // A hair larger than the image, so no edge of it shows.
  const box = { x: view.x - 1, y: view.y - 1, width: r.w * view.scale + 2, height: r.h * view.scale + 2 }
  return (
    <svg className="player-map-mask" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      <defs>
        <mask id="player-map-revealed" maskUnits="userSpaceOnUse">
          <rect {...box} fill="white" />
          {areas.map(a => <polygon key={a.id} fill="black" points={a.points.map(p => { const s = toScreen(p, size, rotation, view); return `${s.x},${s.y}` }).join(' ')} />)}
        </mask>
      </defs>
      <rect {...box} fill="#000" mask="url(#player-map-revealed)" />
    </svg>
  )
}
