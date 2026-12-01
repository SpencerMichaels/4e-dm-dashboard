// The active party, a list of the dashboard's lists panel (Cast, Party, Events, Nearby; lists.tsx), as Home's Party
// panel was. The right column is narrow, so the numbers have a heading row (AC, F, R, W, Perc, Ins; full names in their
// tooltips) and each PC row shows them alone, in fixed columns: its token, its name (truncating first; its player,
// level, race and class in the row's tooltip) with the level warning, the six numbers; under them, on every row (so
// none jumps), its lasting conditions as chips with their + (state: play, allowed on Home), and in combat the
// encounter's own conditions on it. Over them, where the party is and where the story is (PartyWhere). Click selects,
// double click or Enter opens the PC's sheet in Notes, j/k move while it has focus; a chip or the + opens the PC's
// conditions dialog.

import { useRef, useState } from 'react'
import type { PcCondition, PcDisease, PlayerCharacter } from '@common/types'
import type { PlayTabRecord } from '@common/play'
import { isActivePc, partyLevel, pcLevel } from '@common/rules/party'
import { conditionName, pcConditionKey } from '@common/rules/pc-conditions'
import { partyPlaces } from '@common/location-map'
import { ancestorsOf } from '@common/location-tree'
import { shortList, storyParts } from '@common/story-events'
import { isOneShot, partLabel, partTitle } from '@common/story'
import dnd4e from '@common/rules/dnd4e'
import { useAdventureStore } from '../../stores/adventure-store'
import { useCombatStore } from '../../stores/combat-store'
import { useUiStore } from '../../stores/ui-store'
import { usePlayStore, useTabView } from '../../stores/play-store'
import { useStory } from '../../hooks/use-story'
import { openPlace } from '../adventure/open-place'
import { Icon } from '../shared/Icon'
import { useDisease } from '../disease/disease-refs'
import { ConditionPill, buildConditionLabel } from '../combat/ConditionPill'
import { formatConditionName } from '../../utils/combat-utils'
import { CombatToken } from '../combat/CombatToken'
import { PcLevelWarning } from '../adventure/level-warnings'
import { PcConditionsDialog } from '../adventure/PcConditions'
import { Panel, listKeys, useScrollToSelected } from './panels'

/** The number columns, after the token and the name: their headings, and their full names in the tooltips. */
const NUMBERS: { label: string; title: string; of: (pc: PlayerCharacter) => number | undefined }[] = [
  { label: 'AC', title: 'Armor Class', of: pc => pc.sheet?.defenses.ac },
  { label: 'F', title: 'Fortitude', of: pc => pc.sheet?.defenses.fortitude },
  { label: 'R', title: 'Reflex', of: pc => pc.sheet?.defenses.reflex },
  { label: 'W', title: 'Will', of: pc => pc.sheet?.defenses.will },
  { label: 'Perc', title: 'Passive Perception', of: pc => pc.sheet?.passivePerception },
  { label: 'Ins', title: 'Passive Insight', of: pc => pc.sheet?.passiveInsight },
]

export function PartyList({ tab }: { tab: PlayTabRecord }) {
  const pcs = useAdventureStore(s => s.playerCharacters)
  const combat = useCombatStore(s => s.combat)
  const view = useTabView(tab.id)
  const [conditionsOf, setConditionsOf] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useScrollToSelected(box, view.party)
  const active = pcs.filter(isActivePc)
  const level = partyLevel(pcs)
  const conditionsPc = active.find(pc => pc.id === conditionsOf)
  const ids = active.map(pc => pc.id)
  const select = (id: string) => usePlayStore.getState().setView(tab.id, { party: id })
  const open = (id: string) => { select(id); usePlayStore.getState().openNotes(tab.id, { kind: 'pc', id }) }
  return (
    <Panel id="party" bodyRef={box} onKeyDown={listKeys(ids, view.party, select, open)}>
      <PartyWhere />
      {!active.length && <div className="play-empty" title="Add or import them on the PCs page">No active PCs</div>}
      {active.length > 0 && <div className="sb-columns play-party-columns">
        <span className="play-party-character" title="The party level: the most common level among the active PCs">Party{level != null && ` (Level ${level})`}</span>
        {NUMBERS.map(n => <span key={n.label} title={n.title}>{n.label}</span>)}
      </div>}
      <div className="striped-rows" role="list">{active.map(pc => {
        const sheet = pc.sheet
        // In combat, the encounter's own conditions on this PC, on top of its lasting ones (those were carried in).
        const combatant = combat && Object.values(combat.combatants).find(c => c.entityId === pc.id)
        const encounterOnly = (combatant?.conditions ?? []).filter(c => !c.carried && c.conditionId !== 'reacted')
        const about = [pcLevel(pc) != null ? `Level ${pcLevel(pc)}` : 'No level', sheet?.race, sheet?.class].filter(Boolean).join(' ') + (sheet ? '' : ' (no sheet)')
        const name = pc.name || 'Unnamed Character'
        return (
          <div key={pc.id} role="listitem" data-row={pc.id} className="sb-list-row play-row play-party-row" aria-selected={view.party === pc.id}
            title={`${name}${pc.playerName ? ` (${pc.playerName})` : ''}: ${about}`} onClick={() => select(pc.id)} onDoubleClick={() => open(pc.id)}>
            <span className="play-party-token">
              <CombatToken name={pc.name || '?'} imageId={pc.imageId} tokenImageId={pc.tokenImageId} hp={1} maxHp={1} size={28} hideHpRing={!!pc.color} solidRingColor={pc.color} />
            </span>
            <span className="play-party-name"><span className="play-party-name-text">{name}</span><PcLevelWarning pc={pc} partyLevel={level} /></span>
            {NUMBERS.map(n => { const v = n.of(pc); return <span key={n.label} className="play-party-number" title={`${n.title} ${v ?? '(no sheet)'}`}>{v ?? '–'}</span> })}
            {/* Lasting conditions open the PC's conditions dialog; the + adds one. */}
            <span className="home-pc-conditions play-party-conditions">
              {(pc.conditions ?? []).map(c => <LastingCondition key={pcConditionKey(c)} condition={c} onOpen={() => setConditionsOf(pc.id)} />)}
              {encounterOnly.map((c, i) => {
                const cname = formatConditionName(c.conditionId, dnd4e.conditions, c.customName)
                return <ConditionPill key={c.conditionId + i} conditionId={c.conditionId} customColor={c.customColor} customIcon={c.customIcon} damageType={c.customDescription} title={`${cname}: this encounter only`}
                  label={buildConditionLabel({ conditionId: c.conditionId, name: cname, value: c.value, customDescription: c.customDescription, damageType: c.customDescription })} />
              })}
              <button className="btn btn-icon btn-sm play-party-add" aria-label="Add a condition" title="Add a lasting condition, disease, or effect for this PC"
                onClick={e => { e.stopPropagation(); setConditionsOf(pc.id) }} onDoubleClick={e => e.stopPropagation()}><Icon name="plus" /></button>
            </span>
          </div>
        )
      })}</div>
      {conditionsPc && <PcConditionsDialog pc={conditionsPc} onClose={() => setConditionsOf(null)} />}
    </Panel>
  )
}

/**
 * Where the party is, over the Party list: the path of places to the active PCs' place, or each PC's place
 * when they are split; each place a link to its page. At the right, the Parts where the story is (storyParts: "Part 2:
 * The Old Chapel" for one, "Part 2, Part 3" for two, "Part 2 +2" for more, the rest in the tooltip), each a link to it on
 * the Story page (not in a one-shot, isOneShot). Nothing while there is neither.
 */
function PartyWhere() {
  const locations = useAdventureStore((s) => s.locations)
  const pcs = useAdventureStore((s) => s.playerCharacters)
  const events = useAdventureStore((s) => s.events)
  const links = useAdventureStore((s) => s.eventLinks)
  const story = useStory()
  const setView = useUiStore((s) => s.setView)
  const at = partyPlaces(locations, pcs)
  // A one-shot's Part is the whole story: not named here.
  const now = isOneShot(story) ? [] : storyParts(story, events, links)
  const { shown, more } = shortList(now)
  if (!at.length && !now.length) return null
  const link = (id: string, key?: string) => (
    <a key={key ?? id} href="#" className="home-party-place" onClick={e => { e.preventDefault(); openPlace(id) }}
      style={{ color: 'inherit' }}>{locations.find(l => l.id === id)?.name || 'Unnamed location'}</a>
  )
  const parts = at.length === 1
    ? [...ancestorsOf(locations, at[0]).map(l => l.id), at[0]].map((id, i) => <span key={id}>{i > 0 && ' › '}{link(id)}</span>)
    : at.map((id, i) => <span key={id}>{i > 0 && ' · '}{pcs.filter(isActivePc).filter(pc => pc.locationId === id).map(pc => pc.name || '?').join(', ')}: {link(id)}</span>)
  return (
    <div className="sb-subheader home-party-where" style={{ justifyContent: 'flex-start', gap: 4, whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {at.length > 0 && <>
        <Icon name="map-pin" style={{ verticalAlign: '-0.125em', flexShrink: 0 }} />
        <span className="home-party-places" style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }} title={at.length === 1 ? 'Where the party is' : 'Where the PCs are (the party is split)'}>{parts}</span>
      </>}
      {now.length > 0 && (
        <span className="home-story-parts" title={now.length === 1 ? 'Where the story is: its next event is in this Part' : `Where the story is: its next events are in ${now.map(p => partTitle(p)).join(', ')}`}
          style={{ marginLeft: 'auto', paddingLeft: 'var(--space-3)', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, maxWidth: '50%', overflow: 'hidden' }}>
          <Icon name="scroll-text" style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {shown.map((p, i) => <span key={p.part.id}>{i > 0 && ', '}<a href="#" className="home-story-part" onClick={e => { e.preventDefault(); setView({ type: 'story', partId: p.part.id }) }}
              style={{ color: 'inherit' }}>{now.length === 1 ? partTitle(p) : partLabel(p)}</a></span>)}
            {more > 0 && <span className="home-story-more"> +{more}</span>}
          </span>
        </span>
      )}
    </div>
  )
}

/** A chip for one of a PC's lasting conditions; it opens the PC's conditions dialog. */
function LastingCondition({ condition, onOpen }: { condition: PcCondition; onOpen: () => void }) {
  const chip = (className: string, title: string, label: React.ReactNode) => (
    <button className={`btn btn-sm home-pc-condition ${className}`} onClick={e => { e.stopPropagation(); onOpen() }} onDoubleClick={e => e.stopPropagation()} title={title}>{label}</button>
  )
  switch (condition.kind) {
    case 'disease': return <LastingDisease carried={condition} chip={chip} />
    case 'condition': return chip('home-pc-status', condition.note ? `Until ${condition.note}` : 'Lasting condition', conditionName(condition.conditionId))
    case 'effect': return chip('home-pc-effect', condition.description ?? 'Effect', condition.name)
  }
}

function LastingDisease({ carried, chip }: { carried: PcDisease; chip: (className: string, title: string, label: React.ReactNode) => React.ReactNode }) {
  const disease = useDisease(carried)
  if (disease === undefined) return null
  return chip('home-pc-disease', 'Stages and Endurance checks',
    <>{disease?.name ?? 'Unknown disease'} <span style={{ color: 'var(--muted)' }}>{carried.stage === 'exposed' ? 'exposed' : `stage ${carried.stage}`}</span></>)
}
