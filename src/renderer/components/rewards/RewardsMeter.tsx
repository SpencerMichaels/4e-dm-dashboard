// A level's rewards against its budget, like the encounter difficulty bar: experience per PC against
// what the next level needs, magic items, and currency (money, and consumables at their price).
// Treasure bars split into found, placed, and only planned; each bar has a mark at its budget. In the encounter
// builder's treasure mode, one encounter's part leads each bar in its own color, with a tick at its even share.

import type { ReactNode } from 'react'
import type { StageTally, TreasureTally } from '@common/rules/treasure'
import { gp } from '../treasure/treasure-data'
import { WarningIcon } from '../campaign/level-warnings'

/** DMG p. 126: "Don't give out more than about three to five potions over the course of a level." */
const POTION_GUIDE = 5

const STAGES: { key: keyof StageTally; label: string; opacity: number }[] = [
  { key: 'found', label: 'found', opacity: 1 },
  { key: 'placed', label: 'placed', opacity: 0.6 },
  { key: 'planned', label: 'not placed', opacity: 0.3 },
]

const num = (n: number) => Math.round(n).toLocaleString('en-US')
const xpText = (n: number) => `${num(n)} XP`

/** One encounter's part of a level's treasure: its own items and gp (left out of the stage segments), and its even share. */
export interface EncounterPart {
  items: number
  gp: number
  /** Its potions (the DMG's potion guideline counts the whole level's). */
  potions: number
  /** The fraction of the level its XP is (undefined at level 30, with no next level). */
  share: number | undefined
}

export function RewardsMeter({ xp, tally, budget, budgetLabel, encounter }: {
  /** XP per PC from the level's encounters and quests, and what reaching the next level takes (none at 30). */
  xp?: { perPc: number; earnedPerPc: number; need: number }
  tally: TreasureTally
  budget: { items: number; gp: number }
  budgetLabel: string
  encounter?: EncounterPart
}) {
  const tick = (budgetOf: number, format: (n: number) => string) => encounter?.share !== undefined
    ? { value: budgetOf * encounter.share, title: `Even spread: this encounter is ${Math.round(encounter.share * 100)}% of the XP the level takes, so ${format(budgetOf * encounter.share)} of the level's ${format(budgetOf)}. Not a rule: the books budget treasure by level and suggest hoards and encounters with none (DMG pp. 125-126, RC p. 298).` }
    : undefined
  return (
    <div className="rewards-meter" style={{ padding: '4px var(--space-2)', display: 'grid', gridTemplateColumns: 'max-content 1fr max-content', gap: '4px var(--space-2)', alignItems: 'center', fontSize: 'var(--font-size-xs)' }}>
      {xp && <Bar label="Experience" segments={[{ value: xp.earnedPerPc, opacity: 1, label: 'earned' }, { value: xp.perPc - xp.earnedPerPc, opacity: 0.3, label: 'planned' }]} target={xp.need} format={xpText} plain={num}
        title={`${xpText(xp.perPc)} per PC from this level's encounters and quests (${xpText(xp.earnedPerPc)} earned, from those done); the next level takes ${xpText(xp.need)} (PHB p. 29)`} />}
      <Bar label="Magic items" segments={withEncounter(stages(tally.items, String), encounter?.items, String)} target={budget.items} format={String} budgetLabel={budgetLabel} tick={tick(budget.items, n => `${Math.round(n * 10) / 10} items`)} />
      <Bar label="Currency" note={potionNote(tally.potions + (encounter?.potions ?? 0))} segments={withEncounter(stages(tally.gp, gp), encounter?.gp, gp)} target={budget.gp} format={gp} plain={num} budgetLabel={budgetLabel} tick={tick(budget.gp, gp)} />
    </div>
  )
}

interface Segment { value: number; opacity: number; label: string; color?: string }

const stages = (s: StageTally, format: (n: number) => string): Segment[] =>
  STAGES.map(st => ({ value: s[st.key], opacity: st.opacity, label: `${format(s[st.key])} ${st.label}` }))

/** The encounter's part first, in its own color; the stage segments are the rest of the level (the caller leaves it out of them). */
const withEncounter = (segments: Segment[], value: number | undefined, format: (n: number) => string): Segment[] =>
  value === undefined ? segments : [{ value, opacity: 1, color: 'var(--success)', label: `${format(value)} in this encounter` }, ...segments.map(s => ({ ...s, label: `${s.label} elsewhere` }))]

/** A warning after the Currency label when the level holds more potions than the DMG suggests. */
const potionNote = (n: number) => n > POTION_GUIDE
  ? <WarningIcon icon="triangle-exclamation-point" text={`${n} potions at this level: the DMG suggests about three to five a level (p. 126)`} />
  : undefined

function Bar({ label, note, segments, target, format, plain = format, budgetLabel = 'budget', title, tick }: {
  label: string; segments: Segment[]; target: number; format: (n: number) => string; budgetLabel?: string; title?: string
  /** After the label (a warning). */
  note?: ReactNode
  /** The total without its unit, which the budget after it carries ("1,460 / 11,000 gp"). */
  plain?: (n: number) => string
  /** A guide mark (the encounter's even share), drawn apart from the budget mark. */
  tick?: { value: number; title: string }
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0)
  const scale = Math.max(target, total) || 1
  const pct = (n: number) => `${(n / scale) * 100}%`
  const color = total > target ? 'var(--danger)' : 'var(--accent)'
  const summary = segments.filter(s => s.value > 0).map(s => s.label).join(', ')
  return <>
    <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>{label}{note}</span>
    <div className="rewards-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={target} aria-valuenow={total}
      title={title ?? `${summary || 'None yet'}; ${budgetLabel} ${format(target)}${tick ? '\n' + tick.title : ''}`}
      style={{ position: 'relative', height: 14, background: 'var(--hover)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflow: 'hidden', display: 'flex' }}>
      {segments.map((s, i) => s.value > 0 && <div key={i} style={{ width: pct(s.value), background: s.color ?? color, opacity: s.opacity }} />)}
      {target > 0 && <div style={{ position: 'absolute', left: pct(target), top: 0, bottom: 0, width: 2, background: 'var(--text)', transform: 'translateX(-1px)' }} />}
      {tick && tick.value > 0 && <div className="rewards-share-tick" style={{ position: 'absolute', left: pct(tick.value), top: 0, bottom: 0, borderLeft: '2px dashed var(--text)', transform: 'translateX(-1px)', opacity: 0.7 }} />}
    </div>
    <span style={{ whiteSpace: 'nowrap' }}>{plain(total)} / {format(target)}</span>
  </>
}
