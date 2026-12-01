// Quests: an XP (and treasure) reward for reaching a goal, at their derived level (@common/story-levels). Their XP comes from their kind
// and level (`questXp`: Minor shares one monster's XP, Moderate gives each PC half a monster's, Major a whole
// one's). Listed in their Part's pane on the Story page (not on locations: a quest is rarely tied to one place), and a
// story award, a quest on an event (`Quest.eventId`, at the event's level), in its event's pane too; the Part's list
// has its events' quests, each with its event as a link. Each row's reward treasure opens under it (the same treasure
// records, placed on the quest).

import { useEffect, useRef, useState } from 'react'
import type { Quest, QuestKind } from '@common/types'
import { QUEST_KIND_LABELS, questXp } from '@common/rules/rewards'
import { questPart } from '@common/story'
import { eventLabel } from '@common/story-events'
import { useAdventureStore } from '../../stores/adventure-store'
import { useUiStore } from '../../stores/ui-store'
import { Icon } from '../shared/Icon'
import { TreasureSection } from '../treasure/TreasureSection'
import { createQuest, useLiveRecord } from '../treasure/treasure-data'
import { useFrames } from '../../hooks/use-story'
import { askGrant } from '../treasure/grant'
import { useViewOnly } from '../shared/view-only'

const small = { fontSize: 'var(--font-size-xs)' }
const KINDS = Object.keys(QUEST_KIND_LABELS) as QuestKind[]
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const pcs = (n: number) => `${n} ${n === 1 ? 'PC' : 'PCs'}`
// A table: a header names each column once (done, Quest, Kind, XP each, its reward, remove), the rows hold only values,
// in fixed widths so the rows line up with the header (each row is its own grid, its reward treasure opening under it).
const questColumns = (remove: boolean) => ['16px', 'minmax(0, 1fr)', '78px', '52px', '84px', remove && '16px'].filter(Boolean).join(' ')
const questGrid = (remove: boolean) => ({ display: 'grid', gridTemplateColumns: questColumns(remove), columnGap: 'var(--space-2)', alignItems: 'center' })
const figures = { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' as const }

/**
 * The quests of a Part (its own and its events') or of an event (the Story page's panes); adding one puts it there
 * (on an event: attached to it, at its level). `header`: under a section header of its own, with + Quest in it.
 */
export function QuestSection({ partId, eventId, header }: { partId?: string; eventId?: string; header?: (add: () => void) => React.ReactNode }) {
  const quests = useAdventureStore(s => s.quests)
  const events = useAdventureStore(s => s.events)
  const { partySize, questFrame } = useFrames()
  const [made, setMade] = useState<string | null>(null)
  const viewOnly = useViewOnly()
  const shown = quests
    .filter(q => eventId ? q.eventId === eventId : questPart(q, events) === partId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const add = () => void createQuest(eventId ? { eventId } : { partId }).then(q => setMade(q.id))
  return (
    <div className="quest-section" style={header ? undefined : { borderTop: '1px solid var(--sb-separator)' }}>
      {header?.(add)}
      {!header && <div className="sb-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <b className="sb-label">Quests</b>
        <button className="btn btn-sm" onClick={add} title="A quest: XP and treasure for reaching its goal (DMG p. 122)">+ Quest</button>
      </div>}
      {shown.length > 0 && <div className="sb-columns quest-columns" role="row" style={questGrid(!viewOnly)}>
        <span title="Done" /><span>Quest</span><span title="Minor, Moderate or Major (DMG p. 122, RC pp. 294-295)">Kind</span>
        <span title={`XP per PC, for the ${pcs(partySize)} the adventure is designed for`} style={{ textAlign: 'right' }}>XP each</span>
        <span />{!viewOnly && <span />}
      </div>}
      {shown.map(q => <QuestRow key={q.id} quest={q} level={questFrame(q)} partySize={partySize} showEvent={!eventId} naming={made === q.id} />)}
      {shown.length === 0 && <div style={{ ...small, color: 'var(--muted)', padding: '2px var(--space-2)' }}>No quests</div>}
    </div>
  )
}

/** A quest's event, as a link opening it on the Story page ("2 · The flooded nave"). */
export function QuestEvent({ eventId }: { eventId: string | undefined }) {
  const ev = useAdventureStore(s => eventId ? s.events.find(e => e.id === eventId) : undefined)
  const setView = useUiStore(s => s.setView)
  if (!ev) return null
  return (
    <a href="#" className="quest-event-link" title={`On ${eventLabel(ev)}: it takes the event's level`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap', overflow: 'hidden', minWidth: 0, flexShrink: 1 }}
      onClick={e => { e.preventDefault(); setView({ type: 'story', eventId: ev.id }) }}>
      <Icon name="zap" style={{ flexShrink: 0 }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{eventLabel(ev)}</span>
    </a>
  )
}

function QuestRow({ quest, level, partySize, showEvent, naming }: { quest: Quest; level: number; partySize: number; showEvent?: boolean; naming?: boolean }) {
  const [q, update] = useLiveRecord(quest, 'quest')
  const treasures = useAdventureStore(s => s.treasures)
  const [open, setOpen] = useState(false)
  const name = useRef<HTMLInputElement>(null)
  // A new quest's name is typed at once.
  useEffect(() => { if (naming) { name.current?.focus(); name.current?.select() } }, [naming])
  const rewards = treasures.filter(t => t.questId === q.id).length
  const xp = questXp(q.kind, level, partySize)
  // On Home: Done (play) and what it is; no inputs or remove.
  const viewOnly = useViewOnly()
  const kindTitle: Record<QuestKind, string> = {
    minor: 'One monster of its level, shared by the party (DMG p. 122, RC p. 294)',
    moderate: 'Half a monster of its level to each PC: the RC\'s weightier minor quest (RC p. 295)',
    major: 'One monster of its level to each PC, a whole encounter\'s worth (DMG p. 122, RC p. 294)',
  }
  return (
    <div className="quest-row-wrap">
      <div className="quest-row sb-row" data-id={q.id} style={{ ...questGrid(!viewOnly), ...small }}>
        <input type="checkbox" style={{ margin: 0 }} checked={!!q.done} title="The party has completed this quest (offers its reward treasure)" aria-label="Done"
          onChange={async e => {
            const done = e.target.checked
            if (done && await askGrant({ questId: q.id }, `Grant the reward: ${q.name || 'the quest'}`) === 'cancel') return
            update({ done: done || undefined })
          }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {viewOnly
            ? <span className="quest-name" style={{ ...small, flex: 1, minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.name || 'Quest'}</span>
            : <input ref={name} className="ghost quest-name" value={q.name} onChange={e => update({ name: e.target.value })} placeholder="Quest" aria-label="Quest name" style={{ ...small, flex: 1, minWidth: 0, fontWeight: 600 }}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur() } }} />}
          {showEvent && <QuestEvent eventId={q.eventId} />}
        </span>
        {viewOnly
          ? <span className="quest-kind" style={{ ...small, color: 'var(--muted)', whiteSpace: 'nowrap' }} title={kindTitle[q.kind]}>{QUEST_KIND_LABELS[q.kind]}</span>
          : <select className="ghost quest-kind" value={q.kind} onChange={e => update({ kind: e.target.value as QuestKind })} aria-label="Quest kind" title={kindTitle[q.kind]} style={{ ...small, width: '100%', minWidth: 0 }}>
          {KINDS.map(k => <option key={k} value={k} title={kindTitle[k]}>{QUEST_KIND_LABELS[k]}</option>)}
        </select>}
        <span className="quest-xp" style={{ ...small, ...figures, color: 'var(--muted)' }}
          title={`${num(xp)} XP for the party, ${num(xp / partySize)} each for ${pcs(partySize)}`}>{num(xp / partySize)}</span>
        <button className="btn btn-sm" onClick={() => setOpen(o => !o)} aria-expanded={open} title="The treasure this quest rewards" style={{ justifySelf: 'end' }}>
          Reward{rewards ? ` (${rewards})` : ''}
        </button>
        {!viewOnly && <button onClick={() => void window.api.entity.delete('quest', q.id)} title="Remove this quest" aria-label="Remove this quest"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', display: 'inline-flex', padding: 0 }}><Icon name="x" /></button>}
      </div>
      {open && <div style={{ paddingLeft: 'var(--space-4)' }}><TreasureSection place={{ questId: q.id }} level={level} encounterStyle /></div>}
    </div>
  )
}
