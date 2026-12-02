import { useState, useEffect } from 'react'
// Play: the play dashboard once an adventure is open (renamed from Home, 2026-12-01); with none, the adventure browser.

import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { Icon } from '../shared/Icon'
import { Dashboard } from './Dashboard'
import type { Adventure } from '@common/types'

export function PlayView() {
  const adventureId = useAdventureStore((s) => s.adventureId)
  const [adventures, setAdventures] = useState<Adventure[]>([])
  const [creating, setCreating] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const setSystemPlugin = useUiStore((s) => s.setSystemPlugin)
  const skipAutoOpen = useUiStore((s) => s.skipAutoOpen)

  useEffect(() => {
    window.api.adventure.list().then((list: Adventure[]) => {
      setAdventures(list)
      // Auto-open most recent adventure if none active (unless user explicitly closed)
      if (!adventureId && !skipAutoOpen && list.length > 0) {
        handleOpen(list[0].id)
      }
    })
  }, [])

  if (adventureId) {
    return <Dashboard />
  }

  const handleCreate = async () => {
    if (!name.trim()) return
    await window.api.adventure.create(name.trim())
    const plugin = await window.api.system.getRules()
    setSystemPlugin(plugin)
    setCreating(false)
    setName('')
  }

  const handleOpen = async (id: string) => {
    const adventure = await window.api.adventure.open(id)
    if (adventure) {
      const plugin = await window.api.system.getRules()
      setSystemPlugin(plugin)
    }
  }

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <h1 style={{ fontSize: 'var(--font-size-2xl)', marginBottom: 'var(--space-6)' }}>
        4e DM Dashboard
      </h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 'var(--space-4)' }}>
        No adventure is open. {adventures.length > 0 ? 'Open one below or create a new one' : 'Create one to start'}: encounters, locations and PCs belong to an adventure. The compendium pages and shared entries work without one.
      </p>

      {creating ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <input
            autoFocus
            placeholder="Adventure name"
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreate()}
          />
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button
              onClick={handleCreate}
              className="btn btn-primary"
            >
              Create
            </button>
            <button
              onClick={() => setCreating(false)}
              className="btn"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setCreating(true)}
          className="btn btn-primary" style={{ padding: 'var(--space-2) var(--space-6)', marginBottom: 'var(--space-6)' }}
        >
          + New Adventure
        </button>
      )}

      {adventures.length > 0 && (
        <div role="list" style={{ marginTop: 'var(--space-6)' }}>
          <h2 style={{ fontSize: 'var(--font-size-lg)', marginBottom: 'var(--space-3)', color: 'var(--text-secondary)' }}>
            Recent Adventures
          </h2>
          {adventures.map(c => (
            <div
              key={c.id}
              role="listitem"
              style={{
                display: 'flex', alignItems: 'center',
                background: 'var(--surface-raised)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                marginBottom: 'var(--space-2)',
              }}
            >
              <button
                onClick={() => handleOpen(c.id)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'left',
                  padding: 'var(--space-3) var(--space-4)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--muted)' }}>
                  Last opened {c.lastOpenedAt ? new Date(c.lastOpenedAt).toLocaleDateString() : 'Never'}
                </div>
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(c.id) }}
                title="Delete adventure"
                aria-label="Delete adventure"
                style={{
                  padding: 'var(--space-2) var(--space-3)',
                  background: 'transparent', border: 'none',
                  cursor: 'pointer', color: 'var(--muted)',
                  fontSize: 'var(--font-size-sm)',
                  display: 'inline-flex',
                }}
              >
                <Icon name="trash" />
              </button>
            </div>
          ))}
        </div>
      )}

      {confirmDeleteId && (() => {
        const adventure = adventures.find(c => c.id === confirmDeleteId)
        return (
          <ConfirmDialog
            message={`Delete adventure "${adventure?.name ?? 'Unknown'}"? This cannot be undone.`}
            onConfirm={async () => {
              await window.api.adventure.delete(confirmDeleteId)
              setAdventures(prev => prev.filter(p => p.id !== confirmDeleteId))
              setConfirmDeleteId(null)
            }}
            onCancel={() => setConfirmDeleteId(null)}
          />
        )
      })()}
    </div>
  )
}
