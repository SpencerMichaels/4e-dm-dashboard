// The player-screen background of an encounter or a location: a button that picks the image (or replaces it),
// its thumbnail, and clear. The encounter builder and the location page have it in their footer.

import { useCallback } from 'react'
import { useImage } from '@renderer/hooks/use-image'
import { Icon } from './Icon'

export function BackgroundImagePicker({ imageId, onChange }: { imageId?: string; onChange: (id: string | undefined) => void }) {
  const imageUrl = useImage(imageId)
  const handleUpload = useCallback(async () => {
    const newId = await window.api.image.importDialog()
    if (newId) onChange(newId)
  }, [onChange])

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button
        onClick={handleUpload}
        title={imageId
          ? `Player-screen background set${imageUrl ? ' — click to replace' : ''}`
          : 'Set a background image for the player display'}
        className="btn btn-sm"
      >
        <Icon name="image" /> {imageId ? 'Background' : 'Add background'}
      </button>
      {imageUrl && (
        <span style={{ position: 'relative', display: 'inline-flex' }}>
          <img src={imageUrl} alt=""
            title="Player-screen background preview"
            style={{ width: 28, height: 18, objectFit: 'cover', borderRadius: 2, border: '1px solid var(--border)', display: 'block' }} />
        </span>
      )}
      {imageId && (
        <button onClick={() => onChange(undefined)}
          title="Clear background image" aria-label="Clear background image"
          style={{
            background: 'transparent', border: 'none', color: 'var(--muted)',
            cursor: 'pointer', fontSize: 'var(--font-size-xs)', padding: 0, lineHeight: 1, display: 'inline-flex',
          }}><Icon name="x" /></button>
      )}
    </span>
  )
}
