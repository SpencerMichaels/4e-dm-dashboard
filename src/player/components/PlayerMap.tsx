import { useEffect, useRef, useState } from 'react'
import type { PlayerInsert, PlayerMap as PlayerMapState, PlayerPin } from '@common/types'
import { imageMatrix, rotatedSize, toScreen, type MapView, type Size } from '@common/location-map'
import { pinPoint, playerChips, playerFocus, playerMapView } from '@common/location-areas'
import { cellBox, type MapGrid } from '@common/map-grid'
import { useImage } from '@renderer/hooks/use-image'
import { MapImage, PcChip, SKETCH_SIZE, useBoxSize, useImageSize } from '@renderer/components/adventure/location-pin'
import { stageClear } from '@common/play-player'
import { useStageLayout } from './Stage'
import { usePlayerViewport } from './viewport'

/**
 * A map shown to players (the location page's Show map), turned as the DM reads it, on black (the image's edges never
 * show where the map ends, 2026-12-01): a masked map fitted to what players have discovered (`playerMapView`: the
 * revealed squares, else the PCs' markers; easing to each new fit), any other the whole image fitted to the window.
 * The active PCs' chips centred on their places' points (on a sketch, a dot for each revealed place too; main sends
 * only those). No place's name, key or other text, anywhere: labels are the DM's alone; and no NPCs: the map shows
 * which room the PCs are in, NPCs come in on the stage (2026-12-01).
 * A map whose places have areas (rooms found on a battle map) is black but for the revealed areas.
 * With people on stage (`stage`, laid out over a map: the sides in their outer bands), the focus fits in the part of the
 * window they leave clear (`stageClear`, `playerMapView`), easing there as the stage changes.
 */
export function PlayerMap({ map, stage = [] }: { map: PlayerMapState; stage?: readonly PlayerInsert[] }) {
  const url = useImage(map.imageId)
  const loaded = useImageSize(url)
  const size = map.imageId ? loaded : SKETCH_SIZE
  const rotation = map.rotation ?? 0
  const box = useRef<HTMLDivElement>(null)
  const boxSize = useBoxSize(box)
  // With people on stage, the part of the window they leave clear (`stageClear`), in the box's pixels: the focus fits there.
  const viewport = usePlayerViewport()
  const clearShare = stageClear(useStageLayout(stage, viewport))
  const clear = clearShare && boxSize ? {
    x0: Math.max(0, clearShare.x0 * viewport.width - PAD), x1: Math.min(boxSize.w, clearShare.x1 * viewport.width - PAD),
    y0: Math.max(0, clearShare.y0 * viewport.height - PAD), y1: Math.min(boxSize.h, clearShare.y1 * viewport.height - PAD),
  } : null
  const target = size && boxSize && boxSize.w > 0 && boxSize.h > 0 ? playerMapView(map, size, boxSize, clear) : null
  // A new fit (more revealed, the map turned or changed, the stage taking or leaving room) eases there; a resized window jumps.
  const focus = size ? JSON.stringify([map.imageId, rotation, playerFocus(map, size), clearShare]) : ''
  const view = useEasedView(target, focus)
  const pins = view && size ? map.pins.map(p => ({ pin: p, at: toScreen(pinPoint(map, size, p), size, rotation, view) })) : []
  return (
    <div style={{ height: '100cqh', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: PAD, boxSizing: 'border-box', background: '#000', color: 'var(--text)' }}>
      <div ref={box} className="player-map" data-rotation={rotation} style={{ flex: 1, minHeight: 0, width: '100%', position: 'relative', overflow: 'hidden' }}>
        {view && size && <MapImage url={map.imageId ? url : null} size={size} rotation={rotation} view={view} />}
        {view && size && map.masked && map.grid && <AreaMask areas={map.areas ?? []} grid={map.grid} size={size} rotation={rotation} view={view} />}
        {view && size && pins.map(({ pin: p, at }) => <PlayerMarker key={p.id} pin={p} x={at.x} y={at.y} chips={playerChips(map, size, view.scale, p)} />)}
      </div>
    </div>
  )
}

/** The padding round the map's box, px. */
const PAD = 24

/** How long a new fit takes to ease in (none with reduced motion). */
const FIT_MS = 700

/** `target`, easing to it over FIT_MS when `key` changes (not on the first view, a resize or with reduced motion). */
function useEasedView(target: MapView | null, key: string): MapView | null {
  const [view, setView] = useState<MapView | null>(target)
  const shown = useRef<MapView | null>(target)
  const lastKey = useRef(key)
  const want = target && JSON.stringify(target)
  useEffect(() => {
    const from = shown.current
    const ease = !!from && !!target && key !== lastKey.current && !matchMedia('(prefers-reduced-motion: reduce)').matches
    lastKey.current = key
    if (!ease || !from || !target) { shown.current = target; setView(target); return }
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / FIT_MS), k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
      const v = { scale: from.scale + (target.scale - from.scale) * k, x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k }
      shown.current = v
      setView(v)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, key])
  return view
}

/**
 * A place's point as players see it: the chips of the PCs there, a compact cluster of squares centred on it, each
 * chip a grid square across (scaled with the map like the image, upright on a turned map: `playerChips`), no marker
 * under them; a revealed place on a sketch with no PCs, a plain dot. Nothing else.
 */
function PlayerMarker({ pin, x, y, chips }: { pin: PlayerPin; x: number; y: number; chips: ReturnType<typeof playerChips> }) {
  const { size } = chips
  return (
    <div className={`player-marker${pin.pcs.length ? '' : ' empty'}`} data-id={pin.id} style={{ left: x, top: y }}>
      {pin.pcs.map((pc, i) => <PcChip key={pc.id} pc={pc} title={pc.name} style={{
        position: 'absolute', left: chips.at[i].x - size / 2, top: chips.at[i].y - size / 2, width: size, height: size, margin: 0,
        fontSize: size * 0.45, borderWidth: Math.max(1.5, size * 0.06),
      }} />)}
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
