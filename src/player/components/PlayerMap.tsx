import { useEffect, useState } from 'react'
import type { PlayerMap as PlayerMapState } from '@common/types'
import { useImage } from '@renderer/hooks/use-image'
import { MapPin, PcChip } from '@renderer/components/campaign/location-pin'

/**
 * A map shown to players (the location page's Show map): the image as large as the window allows, its pins (only the
 * revealed ones and those with PCs there, main decides), each with its name and the PCs on it.
 */
export function PlayerMap({ map }: { map: PlayerMapState }) {
  const url = useImage(map.imageId)
  const [aspect, setAspect] = useState(4 / 3)
  useEffect(() => {
    if (!url) { setAspect(4 / 3); return }
    const img = new Image()
    img.onload = () => { if (img.naturalWidth && img.naturalHeight) setAspect(img.naturalWidth / img.naturalHeight) }
    img.src = url
  }, [url])
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 24, boxSizing: 'border-box', background: 'var(--background)', color: 'var(--text)' }}>
      <h1 className="player-map-title" style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '2.2rem', textAlign: 'center' }}>{map.title}</h1>
      <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', containerType: 'size' } as React.CSSProperties}>
        {/* As large as fits: the full width, or the full height at its aspect ratio. */}
        <div className={`player-map location-map${url ? '' : ' sketch'}`} style={{ aspectRatio: String(aspect), width: `min(100cqw, calc(100cqh * ${aspect}))`, border: '1px solid var(--border)' }}>
          {url && <img className="location-map-image" src={url} alt="" draggable={false} />}
          {map.pins.map(p => (
            <MapPin key={p.id} id={p.id} name={p.name} x={p.x} y={p.y} faceImageId={p.faceImageId} faceText={(p.name.trim()[0] ?? '?').toUpperCase()}
              pcs={p.pcs.length ? p.pcs.map(pc => <PcChip key={pc.id} pc={pc} title={pc.name} />) : null} />
          ))}
        </div>
      </div>
    </div>
  )
}
