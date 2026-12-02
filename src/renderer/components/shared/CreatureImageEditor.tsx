import { useCallback, useState } from 'react'
import { useImage } from '../../hooks/use-image'
import { TokenCropOverlay, type CropRegion } from './TokenCropOverlay'
import { useRecordHome } from './record-home'
import { Icon } from './Icon'
import type { Facing } from '@common/types'
import { useViewOnly } from './view-only'

interface Props {
  imageId?: string
  tokenImageId?: string
  tokenCrop?: CropRegion
  onImageChange: (imageId: string) => void
  onTokenChange?: (tokenImageId: string, crop: CropRegion) => void
  /** Which way the art faces (default right), and its change (right is stored as none). */
  facing?: Facing
  onFacingChange?: (facing: Facing | undefined) => void
}

export function CreatureImageEditor({ imageId, tokenImageId, tokenCrop, onImageChange, onTokenChange, facing, onFacingChange }: Props) {
  const imageUrl = useImage(imageId)
  const tokenUrl = useImage(tokenImageId)
  const [cropping, setCropping] = useState(false)
  const home = useRecordHome()
  // On Play (view-only.tsx): the portrait and its token as they are, nothing to click.
  const viewOnly = useViewOnly()

  const handleUpload = useCallback(async () => {
    const newImageId = await window.api.image.importDialog(home)
    if (newImageId) onImageChange(newImageId)
  }, [onImageChange, home])

  const handleCropDone = useCallback(async (crop: CropRegion, tokenDataUrl: string) => {
    if (!onTokenChange) return
    // Extract base64 data from data URL
    const base64 = tokenDataUrl.split(',')[1]
    const newTokenId = await window.api.image.saveData(base64, 'png', home)
    onTokenChange(newTokenId, crop)
  }, [onTokenChange, home])

  if (viewOnly) return (
    <div className="image-view-only" style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {imageUrl
        ? <img src={imageUrl} alt="Portrait" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }} />
        : <div style={{ color: 'var(--muted)', fontSize: 11, fontStyle: 'italic' }}>No image</div>}
      {imageUrl && tokenUrl && (
        <div title="Token" style={{ position: 'absolute', bottom: 6, right: 6, width: 48, height: 48, borderRadius: '50%', border: '2px solid var(--border)', overflow: 'hidden', background: 'var(--surface-raised)', boxShadow: 'var(--shadow-sm)' }}>
          <img src={tokenUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="Token" />
        </div>
      )}
    </div>
  )
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex' }}>
      {cropping && imageUrl ? (
        <div style={{ width: '100%' }}>
          <TokenCropOverlay imageUrl={imageUrl} initialCrop={tokenCrop}
            onCropChange={handleCropDone}
            onConfirm={() => setCropping(false)} />
        </div>
      ) : (
        <div
          onClick={handleUpload}
          style={{
            width: '100%', height: '100%', minHeight: 100,
            background: 'transparent', border: '2px dashed var(--border)',
            borderRadius: 'var(--radius-md)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            overflow: 'hidden', position: 'relative',
          }}
          title="Click to upload creature image"
        >
          {imageUrl ? (
            <img src={imageUrl} alt="Creature" style={{
              maxWidth: '100%', maxHeight: '100%',
              width: 'auto', height: 'auto',
              objectFit: 'contain',
              display: 'block',
            }} />
          ) : (
            <div style={{ textAlign: 'center', padding: 'var(--space-3)', color: 'var(--muted)', fontSize: 11 }}>
              Click to upload image
            </div>
          )}


          {/* Which way the art faces (Faces ← / →), at the corner opposite the token: the stage turns it toward the middle. */}
          {imageUrl && onFacingChange && (
            <span role="group" aria-label="Faces" className="image-facing" onClick={e => e.stopPropagation()}
              title="Which way the portrait faces as drawn; on the Player window's stage it is turned toward the middle"
              style={{ position: 'absolute', bottom: 6, left: 6, display: 'inline-flex', gap: 2 }}>
              {(['left', 'right'] as const).map(f => {
                const on = (facing ?? 'right') === f
                return (
                  <button key={f} className={`image-facing-btn image-facing-${f}`} aria-pressed={on} aria-label={f === 'left' ? 'Faces left' : 'Faces right'}
                    title={f === 'left' ? 'Faces left' : 'Faces right'} onClick={() => onFacingChange(f === 'left' ? 'left' : undefined)}
                    style={{
                      width: 24, height: 24, padding: 0, display: 'inline-grid', placeItems: 'center', cursor: 'pointer',
                      border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 'var(--radius-sm)',
                      background: on ? 'color-mix(in srgb, var(--accent) 22%, var(--surface))' : 'var(--surface)', color: on ? 'var(--text)' : 'var(--muted)',
                      boxShadow: 'var(--shadow-sm)',
                    }}>
                    <Icon name={f === 'left' ? 'arrow-left' : 'arrow-right'} />
                  </button>
                )
              })}
            </span>
          )}
          {/* Token: overlaps the bottom-right corner of the image */}
          {imageUrl && (
            <div
              onClick={(e) => { e.stopPropagation(); if (onTokenChange) setCropping(true) }}
              title={onTokenChange ? 'Click to crop token' : 'Token'}
              style={{
                position: 'absolute', bottom: 6, right: 6,
                width: 48, height: 48, borderRadius: '50%',
                border: '2px solid var(--border)',
                overflow: 'hidden', cursor: onTokenChange ? 'pointer' : 'default',
                background: 'var(--surface-raised)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <img
                src={tokenUrl ?? imageUrl}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                alt="Token"
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
