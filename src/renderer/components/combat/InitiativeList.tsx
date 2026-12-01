import { useRef, useState, useLayoutEffect, useEffect, useCallback } from 'react'
import type { CombatState, CombatNotification } from '@common/types'
import { CombatToken } from './CombatToken'
import type { ConditionDef } from '@common/types/system-plugin'
import { defenses, isDefeated } from '@common/combat/facts'
import type { AttackMode } from './CombatView'
import { getConditionStyle } from './condition-styles'
import { ConditionPill, buildConditionLabel } from './ConditionPill'
import { usageTone } from '../creature/dnd4e-utils'
import { withAlpha } from '../../utils/color'
import { PowerCardView } from '../creature/PowerCardView'
import { Icon } from '../shared/Icon'
import { getCreatureReactions, triggerMatchesNotification, toggleReaction, type CreatureReaction } from './reaction-utils'
import { hpColor, hpPercentage, formatConditionName } from '../../utils/combat-utils'
import { useAdventureStore } from '../../stores/adventure-store'
import { DefenseCells, DefenseHeader } from '../adventure/PcSheet'
import { KnownAsName } from '../shared/known-as'
import { hiddenAs } from '@common/known-as'

interface Props {
  combat: CombatState
  currentId: string
  selectedIds: string[]
  onSelect: (id: string, event: React.MouseEvent) => void
  onContextMenu?: (combatantId: string, event: React.MouseEvent) => void
  attackMode?: AttackMode
  conditionDefs?: ConditionDef[]
  notifications?: CombatNotification[]
  onUndelay?: (id: string) => void
  onResolveReady?: (id: string) => void
  onCancelReady?: (id: string) => void
  reorderMode?: boolean
  onReorder?: (combatantId: string, newIndex: number) => void
}

export function InitiativeList({ combat, currentId, selectedIds, onSelect, onContextMenu, attackMode, conditionDefs = [], notifications = [], onUndelay, onResolveReady, onCancelReady, reorderMode, onReorder }: Props) {
  // PCs have no kit content: their defenses come from the imported sheet.
  const playerCharacters = useAdventureStore(s => s.playerCharacters)
  const sheetOf = (c: { isPC: boolean; entityId?: string }) => c.isPC ? playerCharacters.find(p => p.id === c.entityId)?.sheet : undefined
  const defensesOf = (c: Parameters<typeof defenses>[0] & { isPC: boolean; entityId?: string }) => sheetOf(c)?.defenses ?? defenses(c)
  const containerRef = useRef<HTMLDivElement>(null)
  const posCache = useRef<Map<string, number>>(new Map())

  // ─── Drag-to-reorder state ───
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragY, setDragY] = useState(0)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const dragStartY = useRef(0)
  const dragItemRect = useRef<DOMRect | null>(null)
  const itemRects = useRef<{ id: string; top: number; bottom: number; midY: number }[]>([])

  // Capture item rects at drag start for hit testing
  const captureItemRects = useCallback(() => {
    if (!containerRef.current) return
    const rects: typeof itemRects.current = []
    for (let i = 0; i < containerRef.current.children.length; i++) {
      const el = containerRef.current.children[i] as HTMLElement
      const key = el.dataset.flipKey
      if (!key || key === '__next_round__') continue
      const rect = el.getBoundingClientRect()
      rects.push({ id: key, top: rect.top, bottom: rect.bottom, midY: rect.top + rect.height / 2 })
    }
    itemRects.current = rects
  }, [])

  const handleDragStart = useCallback((id: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const el = (e.target as HTMLElement).closest('[data-flip-key]') as HTMLElement | null
    if (el) dragItemRect.current = el.getBoundingClientRect()
    dragStartY.current = e.clientY
    setDragId(id)
    setDragY(0)
    captureItemRects()
  }, [captureItemRects])

  // Use a ref for dropIndex so the mouseup handler always sees the latest value
  // without needing dropIndex in the effect dependency array (which would churn listeners).
  const dropIndexRef = useRef<number | null>(null)

  useEffect(() => {
    if (!dragId) return
    const onMove = (e: MouseEvent) => {
      const dy = e.clientY - dragStartY.current
      setDragY(dy)
      const cursorY = e.clientY
      const rects = itemRects.current
      // Build a list of drop slots in visual (DOM) order, mapped to initiativeOrder indices.
      // Only include items that are in the active initiative order (not delayed/readied).
      const orderSet = new Set(combat.initiativeOrder)
      const orderRects = rects.filter(r =>
        r.id !== dragId && orderSet.has(r.id) &&
        !combat.delayedIds.includes(r.id) &&
        !(combat.readiedIds ?? []).includes(r.id)
      )
      let newDropIdx: number | null = null
      if (orderRects.length > 0 && cursorY < orderRects[0].top) {
        // Cursor is above the first item entirely — insert before it
        newDropIdx = combat.initiativeOrder.indexOf(orderRects[0].id)
      } else {
        for (let i = 0; i < orderRects.length; i++) {
          if (cursorY < orderRects[i].midY) {
            newDropIdx = combat.initiativeOrder.indexOf(orderRects[i].id)
            break
          }
        }
        if (newDropIdx === null && orderRects.length > 0) {
          // Past the last item — drop at end
          const lastId = orderRects[orderRects.length - 1].id
          newDropIdx = combat.initiativeOrder.indexOf(lastId) + 1
        }
      }
      setDropIndex(newDropIdx)
      dropIndexRef.current = newDropIdx
    }
    const onUp = () => {
      const currentDropIndex = dropIndexRef.current
      if (dragId && currentDropIndex !== null) {
        const oldIdx = combat.initiativeOrder.indexOf(dragId)
        // Adjust target: if dragging downward, account for removal shifting indices
        let targetIdx = currentDropIndex
        if (oldIdx < targetIdx) targetIdx--
        if (oldIdx !== targetIdx && targetIdx >= 0) {
          onReorder?.(dragId, targetIdx)
        }
      }
      setDragId(null)
      setDragY(0)
      setDropIndex(null)
      dropIndexRef.current = null
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [dragId, combat.initiativeOrder, combat.delayedIds, combat.readiedIds, onReorder])

  const snapshotPositions = () => {
    if (!containerRef.current) return
    const map = new Map<string, number>()
    for (let i = 0; i < containerRef.current.children.length; i++) {
      const el = containerRef.current.children[i] as HTMLElement
      const key = el.dataset.flipKey
      if (key) map.set(key, el.getBoundingClientRect().top)
    }
    posCache.current = map
  }

  // FLIP: slide cards smoothly from old to new position
  useLayoutEffect(() => {
    if (!containerRef.current) return
    const old = posCache.current
    if (old.size === 0) { snapshotPositions(); return }
    for (let i = 0; i < containerRef.current.children.length; i++) {
      const el = containerRef.current.children[i] as HTMLElement
      const key = el.dataset.flipKey
      if (!key || !old.has(key)) continue
      const delta = old.get(key)! - el.getBoundingClientRect().top
      if (Math.abs(delta) < 1) continue
      // Skip animation for cards that moved downward (wrapped from top to bottom)
      if (delta < 0) continue
      el.style.transform = `translateY(${delta}px)`
      el.style.transition = 'none'
      requestAnimationFrame(() => {
        el.style.transition = 'transform 0.25s ease-out'
        el.style.transform = ''
        el.addEventListener('transitionend', () => { el.style.transition = '' }, { once: true })
      })
    }
    snapshotPositions()
  })
  snapshotPositions()

  // Build display order: categorize each creature as waiting/delayed/acted
  const turnIdx = combat.turnIndex
  const order = combat.initiativeOrder
  const delayedSet = new Set(combat.delayedIds)

  type DisplayItem = { id: string; section: 'waiting' | 'delayed' | 'readied' | 'header' | 'acted' }

  // Categorize: creatures at or after turnIndex that aren't delayed = waiting (haven't acted)
  // Creatures before turnIndex that aren't delayed = acted (already went this round)
  const waiting: string[] = []   // will act this round (includes current)
  const acted: string[] = []     // already acted this round

  for (let i = 0; i < order.length; i++) {
    const id = order[i]
    if (delayedSet.has(id)) continue  // delayed shown separately
    if (combat.combatants[id]?.hiddenDead) continue  // auto-hidden dead creatures
    if (i >= turnIdx) waiting.push(id)
    else acted.push(id)
  }

  // Sort delayed by initiative (highest first) for display
  const delayedSorted = [...combat.delayedIds]
    .filter(id => combat.combatants[id])
    .sort((a, b) => (combat.combatants[b]?.initiative ?? 0) - (combat.combatants[a]?.initiative ?? 0))

  // Sort readied by initiative (highest first) for display
  const readiedSorted = [...(combat.readiedIds ?? [])]
    .filter(id => combat.combatants[id])
    .sort((a, b) => (combat.combatants[b]?.initiative ?? 0) - (combat.combatants[a]?.initiative ?? 0))

  const displayOrder: DisplayItem[] = [
    // Readied creatures before current (can interrupt)
    ...readiedSorted.map(id => ({ id, section: 'readied' as const })),
    // Current creature
    ...(waiting.length > 0 ? [{ id: waiting[0], section: 'waiting' as const }] : []),
    // Delayed creatures float right after the current creature
    ...delayedSorted.map(id => ({ id, section: 'delayed' as const })),
    // Remaining waiting creatures
    ...waiting.slice(1).map(id => ({ id, section: 'waiting' as const })),
    // Next round header + creatures that already acted
    ...(acted.length > 0 ? [
      { id: '__next_round__', section: 'header' as const },
      ...acted.map(id => ({ id, section: 'acted' as const })),
    ] : []),
  ]

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: 2, overflow: 'auto', position: 'relative' }}>
      {/* Floating ghost for the dragged item */}
      {dragId && dragItemRect.current && (
        <div style={{
          position: 'fixed',
          top: dragItemRect.current.top + dragY,
          left: dragItemRect.current.left,
          width: dragItemRect.current.width,
          height: dragItemRect.current.height,
          pointerEvents: 'none',
          zIndex: 9999,
          opacity: 0.85,
          boxShadow: 'var(--shadow-md)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--surface-raised)',
          border: '2px solid var(--accent)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 var(--space-2)',
          fontSize: 'var(--font-size-sm)',
          color: 'var(--text)',
          overflow: 'hidden',
        }}>
          {combat.combatants[dragId]?.name ?? dragId}
        </div>
      )}
      {/* The PC rows' defense columns, labelled once: laid out as a card's name block (border, token, gap) so they line up. */}
      {displayOrder.some(({ id }) => { const c = combat.combatants[id]; return !!c && !!sheetOf(c) }) && (
        <div className="initiative-header" style={{ display: 'flex', gap: 'var(--space-2)', border: '1px solid transparent', paddingRight: 'var(--space-3)', color: 'var(--muted)', fontWeight: 600 }}>
          <span style={{ width: 32, marginLeft: 2, marginRight: 4, flexShrink: 0 }} />
          <DefenseHeader />
        </div>
      )}
      {displayOrder.map(({ id, section }) => {
        if (section === 'header') {
          return (
            <div key="__next_round__" data-flip-key="__next_round__" style={{
              fontSize: 10, fontWeight: 600, color: 'var(--muted)',
              textTransform: 'uppercase', letterSpacing: '0.05em',
              padding: '4px var(--space-3) 2px', marginTop: 4,
              borderTop: '1px solid var(--border)',
            }}>
              {combat.round === 0 ? 'Round 1' : `Round ${combat.round + 1}`}
            </div>
          )
        }
        const c = combat.combatants[id]
        if (!c) return null
        const isCurrent = id === currentId
        const isSelected = selectedIds.includes(id)
        const isDelayed = section === 'delayed'
        const isReadied = section === 'readied'
        const isActed = section === 'acted'
        const isDead = isDefeated(c)
        const isSurprised = combat.round === 0 && c.conditions?.some(co => co.conditionId === 'surprised')
        const isHidden = !!c.hidden
        const isDragging = dragId === id
        const canDrag = reorderMode && !isDelayed && !isReadied

        const hpPct = hpPercentage(c.hp, c.maxHp)

        // Attack mode state for this creature
        const isAttackTarget = attackMode?.targetIds.includes(id) ?? false
        const isAttackCurrent = attackMode?.phase === 'resolve' && attackMode.targetIds[attackMode.currentIndex] === id
        const attackResult = attackMode?.results[id] ?? null
        const attackFaded = attackMode && (attackMode.phase === 'resolve' || attackMode.phase === 'apply') && !isAttackTarget

        // Defense value for resolve phase
        const defenseValue = isAttackCurrent && attackMode?.defense
          ? defensesOf(c)[attackMode.defense.toLowerCase() as 'ac'] ?? null
          : null

        return (
          <div key={id} data-flip-key={id}
            onMouseDown={canDrag ? (e) => handleDragStart(id, e) : undefined}
            style={{
              display: 'flex', flexDirection: 'column', position: 'relative',
              ...(isDelayed || isReadied) ? { marginLeft: 16 } : {},
              ...(isDragging ? { opacity: 0.4, zIndex: 0 } : {}),
              ...(canDrag ? { border: '1px dashed var(--border)', borderRadius: 'var(--radius-sm)', margin: '1px 0', cursor: 'grab', userSelect: 'none' } : {}),
          }}>
          {/* Row: card button + action buttons (for delayed/readied the action buttons sit beside the card) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: (isDelayed || isReadied) ? 4 : 0 }}>
          <button
            onClick={(e) => { if (canDrag) return; onSelect(id, e) }}
            onContextMenu={onContextMenu ? (e) => { e.preventDefault(); onContextMenu(id, e) } : undefined}
            style={{
              display: 'flex', flex: (isDelayed || isReadied) ? 1 : undefined,
              alignItems: 'center',
              gap: 'var(--space-2)',
              padding: '3px var(--space-3) 3px 0',
              minHeight: 38,
              background: isAttackCurrent
                ? withAlpha('var(--selected)', 0.25)
                : attackMode?.phase === 'select' && isAttackTarget
                  ? withAlpha('var(--selected)', 0.15)
                  : isSelected
                    ? 'var(--hover)'
                    : isCurrent
                      ? 'var(--accent)'
                      : 'var(--surface-raised)',
              color: isCurrent && !isSelected && !isAttackCurrent ? 'var(--on-fill)' : 'var(--text)',
              border: isAttackCurrent ? `2px solid ${withAlpha('var(--selected)', 0.6)}`
                : attackMode?.phase === 'select' && isAttackTarget ? `1px solid ${withAlpha('var(--selected)', 0.4)}`
                : isSelected ? '1px solid var(--accent)' : '1px solid var(--border)',
              borderRadius: '19px var(--radius-sm) var(--radius-sm) 19px',
              textAlign: 'left',
              cursor: 'pointer',
              opacity: attackFaded ? 0.3 : isHidden ? 0.4 : isDelayed || isReadied || isDead || isSurprised ? 0.5 : 1,
              width: '100%',
              transition: 'opacity 0.15s, background 0.15s',
            }}
          >
            <div style={{ marginLeft: 2, marginRight: 4, flexShrink: 0 }}>
              <CombatToken name={c.name} baseName={c.baseName} imageId={c.imageId} tokenImageId={c.tokenImageId}
                hp={c.hp} maxHp={c.maxHp} isDead={isDead} size={32}
                hideHpRing={!!c.color}
                solidRingColor={c.color}
                miniNumber={c.miniNumber} />
            </div>

            {/* Name + condition pills */}
            <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: isDead ? 'line-through' : 'none' }}>
                  {c.name}
                  {/* What players see while its name is hidden from them (the reveal is in its panel's title bar). */}
                  {hiddenAs(c) && <> <KnownAsName of={c} style={{ color: 'inherit', opacity: 0.75 }} /></>}
                  {c.ally && <span className="initiative-ally-mark" style={{ fontSize: 'var(--font-size-xs)', marginLeft: 'var(--space-1)', opacity: 0.75 }} title="A companion on the party's side">(ally)</span>}
                  {isDelayed && <span style={{ fontSize: 'var(--font-size-xs)', marginLeft: 'var(--space-1)' }}>[D]</span>}
                  {isReadied && <span style={{ fontSize: 'var(--font-size-xs)', marginLeft: 'var(--space-1)', color: 'var(--readied)' }}>[R]</span>}
                  {isHidden && <span style={{ fontSize: 'var(--font-size-xs)', marginLeft: 'var(--space-1)', opacity: 0.6, display: 'inline-flex', verticalAlign: 'middle' }} title="Hidden from players"><Icon name="eye-off" label="Hidden from players" /></span>}
                </span>
                {c.isPC && (c.deathSaveFailures != null && c.deathSaveFailures > 0 || c.conditions.some(cd => cd.conditionId === 'dying')) && (
                  <span style={{ display: 'inline-flex', gap: 1, fontSize: 11, lineHeight: 1, flexShrink: 0 }}>
                    {[0, 1, 2].map(i => {
                      const filled = (c.deathSaveFailures ?? 0) > i
                      return <span key={i} style={{ opacity: filled ? 1 : 0.3, display: 'inline-flex' }}><Icon name="skull" label={filled ? 'Failed death save' : undefined} /></span>
                    })}
                  </span>
                )}
              </div>
              {c.isPC && sheetOf(c) && <DefenseCells sheet={sheetOf(c)!} style={{ marginTop: 2, opacity: 0.75 }} />}
              {c.color && !(c.isPC && sheetOf(c)) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                  <div
                    role="meter"
                    aria-label={`${c.name} hit points`}
                    aria-valuemin={0}
                    aria-valuemax={c.maxHp}
                    aria-valuenow={Math.max(0, c.hp)}
                    style={{
                      flex: 1, height: 5, minWidth: 24,
                      overflow: 'hidden', borderRadius: 3,
                      background: 'color-mix(in srgb, var(--muted) 25%, transparent)',
                    }}
                  >
                    <div style={{
                      width: `${Math.max(0, Math.min(100, hpPct))}%`, height: '100%',
                      background: hpColor(hpPct), transition: 'width 0.2s ease',
                    }} />
                  </div>
                  <span style={{ fontSize: 9, lineHeight: 1, fontWeight: 700, flexShrink: 0 }}>
                    {c.hp}/{c.maxHp} HP
                  </span>
                </div>
              )}
              {isReadied && c.readiedAction && (
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--readied)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={c.readiedAction}>
                  {c.readiedAction}
                </div>
              )}
              {c.conditions.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginTop: 1 }}>
                  {c.conditions.map(cond => {
                    const def = conditionDefs.find(d => d.id === cond.conditionId) ?? (cond.conditionId.startsWith('ongoing-damage') ? conditionDefs.find(d => d.id === 'ongoing-damage') : undefined)
                    const name = formatConditionName(cond.conditionId, conditionDefs, cond.customName)
                    const expiresOnName = cond.duration?.expiresOnId ? combat.combatants[cond.duration.expiresOnId]?.name : undefined
                    const pillLabel = buildConditionLabel({
                      conditionId: cond.conditionId, name, value: cond.value,
                      customDescription: cond.customDescription, damageType: cond.customDescription,
                      durationType: cond.duration?.type, expiresOnName,
                    })
                    const tooltipParts = [name, cond.customDescription ?? def?.description].filter(Boolean)
                    return (
                      <ConditionPill
                        key={cond.conditionId}
                        conditionId={cond.conditionId}
                        label={pillLabel}
                        damageType={cond.customDescription}
                        customColor={cond.customColor}
                        customIcon={cond.customIcon}
                        title={tooltipParts.join(' — ')}
                      />
                    )
                  })}
                </div>
              )}
            </div>

            {/* Attack mode: hit/miss indicator */}
            {attackResult === 'hit' && <span style={{ fontSize: 14, color: 'var(--success)', display: 'inline-flex' }} title="Hit"><Icon name="swords" label="Hit" /></span>}
            {attackResult === 'miss' && <span style={{ fontSize: 14, color: 'var(--danger)', display: 'inline-flex' }} title="Miss"><Icon name="x" label="Miss" /></span>}

            {/* Attack mode: selection checkmark */}
            {attackMode?.phase === 'select' && isAttackTarget && <span style={{ fontSize: 12, color: 'var(--selected)', display: 'inline-flex' }}><Icon name="check" label="Selected" /></span>}
          </button>
          {/* Undelay button for delayed creatures */}
          {isDelayed && onUndelay && (
            <button onClick={() => onUndelay(id)} title="Undelay"
              style={{ padding: '2px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 11, whiteSpace: 'nowrap' }}>
              <Icon name="play" style={{ verticalAlign: '-0.125em' }} /> Undelay
            </button>
          )}
          {/* Resolve/Cancel buttons for readied creatures */}
          {isReadied && (
            <div style={{ display: 'flex', gap: 2 }}>
              {onResolveReady && (
                <button onClick={() => onResolveReady(id)} title="Resolve readied action"
                  style={{ padding: '2px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: 'var(--readied)', border: '1px solid var(--readied-border)', color: 'var(--on-fill)', fontSize: 11, whiteSpace: 'nowrap' }}>
                  <Icon name="play" style={{ verticalAlign: '-0.125em' }} /> Resolve
                </button>
              )}
              {onCancelReady && (
                <button onClick={() => onCancelReady(id)} title="Cancel readied action"
                  style={{ padding: '2px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 11, whiteSpace: 'nowrap' }}>
                  <Icon name="x" label="Cancel readied action" />
                </button>
              )}
            </div>
          )}
          </div>{/* end card row */}
          {/* Hidden toggle — not for PCs */}
          {!c.isPC && (
            <button
              onClick={(e) => { e.stopPropagation(); window.api.combat.updateCombatant(id, { hidden: !isHidden }) }}
              title={isHidden ? 'Hidden from players — click to reveal' : 'Visible to players — click to hide'}
              style={{
                position: 'absolute', top: 2, right: 2,
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 10, padding: '0 2px', opacity: isHidden ? 0.6 : 0.3,
                lineHeight: 1,
              }}
            >
              <Icon name={isHidden ? 'eye-off' : 'eye'} label={isHidden ? 'Hidden' : 'Visible'} />
            </button>
          )}
          {/* Attack mode: expanded defense row for current target */}
          {isAttackCurrent && (
            <div style={{
              display: 'flex', gap: 'var(--space-3)', padding: '2px var(--space-3) 4px',
              marginTop: -1, marginBottom: 2,
              background: withAlpha('var(--selected)', 0.1), borderRadius: '0 0 var(--radius-sm) var(--radius-sm)',
              border: `1px solid ${withAlpha('var(--selected)', 0.3)}`, borderTop: 'none',
              fontSize: 11, fontWeight: 600,
            }}>
              <span><b style={{ color: 'var(--muted)' }}>AC</b> {defensesOf(c).ac ?? '—'}</span>
              <span><b style={{ color: 'var(--muted)' }}>Fort</b> {defensesOf(c).fortitude ?? '—'}</span>
              <span><b style={{ color: 'var(--muted)' }}>Ref</b> {defensesOf(c).reflex ?? '—'}</span>
              <span><b style={{ color: 'var(--muted)' }}>Will</b> {defensesOf(c).will ?? '—'}</span>
            </div>
          )}

          {/* Triggered reactions row — directly under the creature card */}
          <CreatureReactions combatantId={id} combatant={c} isCurrent={isCurrent}
            notifications={notifications}
            turnSig={`${combat.round}:${combat.turnIndex}`} />
          </div>
        )
      })}

    </div>
  )
}

// ─── Per-creature triggered-actions strip ───

interface CreatureReactionsProps {
  combatantId: string
  combatant: import('@common/types').CombatantState
  isCurrent: boolean
  notifications: CombatNotification[]
  /** Round + turnIndex signature; used to fade out reactions consumed during a previous turn */
  turnSig: string
}

function CreatureReactions({ combatantId, combatant, isCurrent, notifications, turnSig }: CreatureReactionsProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const allReactions = getCreatureReactions(combatant, isCurrent)

  // Track which reactions transitioned from unused → used during the *current* turn.
  // Reactions used in previous turns disappear.
  const turnTracking = useRef<{ turnSig: string; seenUnused: Set<number>; usedThisTurn: Set<number> }>({
    turnSig, seenUnused: new Set(), usedThisTurn: new Set(),
  })
  if (turnTracking.current.turnSig !== turnSig) {
    turnTracking.current = { turnSig, seenUnused: new Set(), usedThisTurn: new Set() }
  }
  for (const r of allReactions) {
    if (!r.used) {
      turnTracking.current.seenUnused.add(r.powerIndex)
      // If a reaction was marked used and then undone, drop it from the "fresh use" set
      // so we don't show stale entries on re-use.
      turnTracking.current.usedThisTurn.delete(r.powerIndex)
    } else if (turnTracking.current.seenUnused.has(r.powerIndex)) {
      turnTracking.current.usedThisTurn.add(r.powerIndex)
    }
  }
  // Visible: anything not used, OR a reaction whose use was observed during this turn
  const reactions = allReactions.filter(r =>
    !r.used || turnTracking.current.usedThisTurn.has(r.powerIndex)
  )
  if (reactions.length === 0) return null

  return (
    <div style={{ marginLeft: 24, marginTop: 1, marginBottom: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
      {reactions.map((r, idx) => {
        const key = `${r.power.name}-${idx}`
        const triggered = triggerMatchesNotification(r.parsedTrigger, notifications, combatantId)
        const isExpanded = expandedKey === key
        const { text: usageText } = usageTone(r.card.usage)
        return (
          <div key={key} style={{
            borderLeft: triggered ? '3px solid var(--action-point)' : '3px solid transparent',
            paddingLeft: 1,
            animation: triggered ? 'reaction-pulse 1.5s ease-in-out 2' : 'none',
            position: 'relative',
          }}>
            {isExpanded ? (
              // Expanded: full PowerCardView. Its header line sits in the same place as the collapsed tile.
              <div onClick={(e) => e.stopPropagation()}>
                <PowerCardView entry={r.card} />
              </div>
            ) : (
              // Collapsed: the same card, header only; clicking uses (or undoes) the reaction.
              <div className="reaction-tile" style={{ paddingRight: 30 }}>
                <PowerCardView entry={r.card} collapsed uses={{ used: r.used ? 1 : 0, max: 1 }}
                  onUse={() => toggleReaction(combatantId, r)}
                  marker={triggered ? <span title="Triggered" style={{ color: 'var(--turn-active)', display: 'inline-flex' }}><Icon name="zap" label="Triggered" /></span> : undefined} />
              </div>
            )}
            {/* Toggle button — absolutely positioned so it sits in the same spot in both states */}
            <button onClick={(e) => { e.stopPropagation(); setExpandedKey(isExpanded ? null : key) }}
              title={isExpanded ? 'Collapse' : 'Show power card'}
              style={{
                position: 'absolute', top: 0, right: 0, height: 22,
                background: withAlpha('var(--overlay)', 0.33),
                border: 'none',
                color: withAlpha(usageText, 0.9),
                cursor: 'pointer', fontSize: 11, lineHeight: 1, padding: '0 8px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                zIndex: 1,
              }}><Icon name={isExpanded ? 'chevron-down' : 'chevron-right'} /></button>
            {/* Trigger text — only when collapsed; the card carries it when expanded */}
            {r.power.trigger && !isExpanded && (
              <div style={{ padding: '0 4px 0 11px', fontSize: 10, color: 'var(--text-secondary)', lineHeight: 1.3 }}>
                {r.power.trigger}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
