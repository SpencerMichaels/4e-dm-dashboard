import { useRef } from 'react'
import type { PlayerMap as PlayerMapState } from '@common/types'
import { fitView, toScreen } from '@common/location-map'
import { useImage } from '@renderer/hooks/use-image'
import { MapImage, MapPin, PcChip, SKETCH_SIZE, useBoxSize, useImageSize, usePinLabels } from '@renderer/components/adventure/location-pin'

/**
 * A map shown to players (the location page's Show map): the whole image fitted to the window, turned as the DM reads
 * it, with its pins (only the revealed ones and those with PCs there, main decides), each with its name and the PCs on it.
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
        {pins.map(({ pin: p, at }) => {
          return <MapPin key={p.id} id={p.id} name={p.name} x={at.x} y={at.y} labelAt={labels.placed.get(p.id)} faceImageId={p.faceImageId} faceText={(p.name.trim()[0] ?? '?').toUpperCase()}
            pcs={p.pcs.length ? p.pcs.map(pc => <PcChip key={pc.id} pc={pc} title={pc.name} />) : null} />
        })}
      </div>
    </div>
  )
}
