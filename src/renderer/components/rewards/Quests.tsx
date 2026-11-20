// Quests: an XP (and treasure) reward for reaching a goal, at their derived level (@common/story-levels). Their XP comes from their kind
// and level (`questXp`: Minor shares one monster's XP, Moderate gives each PC half a monster's, Major a whole
// one's). Listed in their Part's pane on the Story page (not on locations: a quest is rarely tied to one place); each row's
// reward treasure opens under it (the same treasure records, placed on the quest).

import { useState } from 'react'
import type { Quest, QuestKind } from '@common/types'
import { QUEST_KIND_LABELS, questXp } from '@common/rules/rewards'
import { useAdventureStore } from '../../stores/adventure-store'
import { Icon } from '../shared/Icon'
import { TreasureSection } from '../treasure/TreasureSection'
import { createQuest, useLiveRecord } from '../treasure/treasure-data'
import { useFrames } from '../../hooks/use-story'
import { askGrant } from '../treasure/grant'

const small = { fontSize: 'var(--font-size-xs)' }
const KINDS = Object.keys(QUEST_KIND_LABELS) as QuestKind[]
const xpEach = (kind: QuestKind, level: number, size: number) => Math.round(questXp(kind, level, size) / size).toLocaleString('en-US')

/**
 * The quests of a Part at its level (the Story page's Part pane); adding one puts it in that Part. `header`:
 * under a section header of its own, with + Quest in it (the Part pane).
 */
export function QuestSection({ partId, level, header }: { partId: string; level: number; header?: (add: () => void) => React.ReactNode }) {
  const quests = useAdventureStore(s => s.quests)
  const { partySize, questFrame } = useFrames()
  const shown = quests
    .filter(q => q.partId === partId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const add = () => void createQuest({ partId })
  return (
    <div className="quest-section" style={header ? undefined : { borderTop: '1px solid var(--sb-separator)' }}>
      {header?.(add)}
      {!header && <div className="sb-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <b className="sb-label">Quests</b>
        <button className="btn btn-sm" onClick={add} title="A quest: XP and treasure for reaching its goal (DMG p. 122)">+ Quest</button>
      </div>}
      {shown.map(q => <QuestRow key={q.id} quest={q} level={questFrame(q)} partySize={partySize} />)}
      {shown.length === 0 && <div style={{ ...small, color: 'var(--muted)', padding: '2px var(--space-2)' }}>No quests in this Part.</div>}
    </div>
  )
}

function QuestRow({ quest, level, partySize }: { quest: Quest; level: number; partySize: number }) {
  const [q, update] = useLiveRecord(quest, 'quest')
  const treasures = useAdventureStore(s => s.treasures)
  const [open, setOpen] = useState(false)
  const rewards = treasures.filter(t => t.questId === q.id).length
  const kindTitle: Record<QuestKind, string> = {
    minor: 'One monster of its level, shared by the party (DMG p. 122, RC p. 294)',
    moderate: 'Half a monster of its level to each PC: the RC\'s weightier minor quest (RC p. 295)',
    major: 'One monster of its level to each PC, a whole encounter\'s worth (DMG p. 122, RC p. 294)',
  }
  return (
    <div className="quest-row-wrap">
      <div className="quest-row sb-row" style={{ display: 'flex', gap: 6, alignItems: 'center', ...small }}>
        <input type="checkbox" checked={!!q.done} title="The party has completed this quest (offers its reward treasure)" aria-label="Done"
          onChange={async e => {
            const done = e.target.checked
            if (done && await askGrant({ questId: q.id }, `Grant the reward: ${q.name || 'the quest'}`) === 'cancel') return
            update({ done: done || undefined })
          }} />
        <input className="ghost" value={q.name} onChange={e => update({ name: e.target.value })} placeholder="Quest" aria-label="Quest name" style={{ ...small, flex: 1, minWidth: 0, fontWeight: 600 }} />
        <select className="ghost" value={q.kind} onChange={e => update({ kind: e.target.value as QuestKind })} aria-label="Quest kind" title={kindTitle[q.kind]} style={small}>
          {KINDS.map(k => <option key={k} value={k} title={kindTitle[k]}>{QUEST_KIND_LABELS[k]} ({xpEach(k, level, partySize)} XP each)</option>)}
        </select>
        <button className="btn btn-sm" onClick={() => setOpen(o => !o)} aria-expanded={open} title="The treasure this quest rewards">
          Reward{rewards ? ` (${rewards})` : ''}
        </button>
        <button onClick={() => void window.api.entity.delete('quest', q.id)} title="Remove this quest" aria-label="Remove this quest"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', display: 'inline-flex' }}><Icon name="x" /></button>
      </div>
      {open && <div style={{ paddingLeft: 'var(--space-4)' }}><TreasureSection place={{ questId: q.id }} level={level} encounterStyle /></div>}
    </div>
  )
}
