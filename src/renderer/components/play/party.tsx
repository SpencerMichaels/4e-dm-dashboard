// The active party: Home's Party panel (portraits, player names, defenses, passive Perception and Insight, lasting
// conditions with +, the level warning, where the party is), shown in a window of its own from the dashboard (its
// Party button, or p). Its rows open the PCs page; a condition chip or the + opens the PC's conditions dialog.

import { useState } from 'react'
import { useAdventureStore } from '../../stores/adventure-store'
import { useCombatStore } from '../../stores/combat-store'
import { useUiStore } from '../../stores/ui-store'
import { openPlace } from '../adventure/open-place'
import { Icon } from '../shared/Icon'
import { useDisease } from '../disease/disease-refs'
import { ConditionPill, buildConditionLabel } from '../combat/ConditionPill'
import { formatConditionName } from '../../utils/combat-utils'
import dnd4e from '@common/rules/dnd4e'
import { conditionName, pcConditionKey } from '@common/rules/pc-conditions'
import { CombatToken } from '../combat/CombatToken'
import { isActivePc, partyLevel, pcLevel } from '@common/rules/party'
import { partyPlaces } from '@common/location-map'
import { ancestorsOf } from '@common/location-tree'
import { shortList, storyParts } from '@common/story-events'
import { isOneShot, partLabel, partTitle } from '@common/story'
import { useStory } from '../../hooks/use-story'
import { PcLevelWarning } from '../adventure/level-warnings'
import { PcConditionsDialog } from '../adventure/PcConditions'
import type { PcCondition, PcDisease } from '@common/types'
// Party columns: character, AC, Fort, Ref, Will, passive Perception, passive Insight, conditions.
const PARTY_COLUMNS = 'minmax(200px, 1fr) repeat(6, 36px) minmax(120px, auto)'

/** The active PCs' numbers the DM asks about at the table, from their imported sheets. A row opens the PCs page. */
export function Party() {
  const pcs = useAdventureStore((s) => s.playerCharacters)
  const setView = useUiStore((s) => s.setView)
  const combat = useCombatStore((s) => s.combat)
  const [conditionsOf, setConditionsOf] = useState<string | null>(null)
  const active = pcs.filter(isActivePc)
  const level = partyLevel(pcs)
  const conditionsPc = pcs.find(pc => pc.id === conditionsOf)
  const toPcs = () => setView({ type: 'entity-list', entityType: 'player-character' })
  const num = (n: number | undefined) => <span>{n ?? <span style={{ color: 'var(--muted)' }}>–</span>}</span>

  return (
    <div className="stat-block-4e home-party" style={{ flexShrink: 0 }}>
      <div className="sb-header" style={{ alignItems: 'center', gap: 'var(--space-2)' }}>
        <span className="sb-name" style={{ flex: 1 }}>Party{level != null && ` (Level ${level})`}</span>
        <span>{active.length} {active.length === 1 ? 'Player' : 'Players'}</span>
      </div>
      <PartyWhere />
      {active.length === 0 ? (
        <div style={{ padding: 'var(--space-2)', color: 'var(--muted)', fontSize: 'var(--font-size-xs)' }}>
          No active PCs. Add or import them on the <button className="btn btn-sm" onClick={toPcs}>PCs</button> page.
        </div>
      ) : <>
        <div className="sb-columns" style={{ gridTemplateColumns: PARTY_COLUMNS }}>
          <span>Character</span>
          <span title="Armor Class">AC</span><span title="Fortitude">Fort</span><span title="Reflex">Ref</span><span title="Will">Will</span>
          <span title="Passive Perception">Perc</span><span title="Passive Insight">Ins</span>
          <span>Conditions</span>
        </div>
        <div className="striped-rows" role="list">
          {active.map(pc => {
            const sheet = pc.sheet
            const open = () => setConditionsOf(pc.id)
            // In combat, the encounter's own conditions on this PC, on top of its lasting ones (those were carried in).
            const combatant = combat && Object.values(combat.combatants).find(c => c.entityId === pc.id)
            const encounterOnly = (combatant?.conditions ?? []).filter(c => !c.carried && c.conditionId !== 'reacted')
            return (
              <div key={pc.id} role="listitem" className="sb-list-row" onClick={toPcs} title="Open the PCs page" style={{ gridTemplateColumns: PARTY_COLUMNS, cursor: 'pointer', padding: '3px var(--space-2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                  <CombatToken name={pc.name || '?'} imageId={pc.imageId} tokenImageId={pc.tokenImageId} hp={1} maxHp={1} size={36} hideHpRing={!!pc.color} solidRingColor={pc.color} />
                  <div style={{ minWidth: 0 }}>
                    <b>{pc.name || 'Unnamed Character'}</b>
                    {pc.playerName && <span style={{ color: 'var(--muted)' }}> ({pc.playerName})</span>}
                    <div style={{ color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {[pcLevel(pc) != null ? `Level ${pcLevel(pc)}` : 'No level', sheet?.race, sheet?.class].filter(Boolean).join(' ')}{sheet ? '' : ' (no sheet)'}
                      <PcLevelWarning pc={pc} partyLevel={level} />
                    </div>
                  </div>
                </div>
                {num(sheet?.defenses.ac)}
                {num(sheet?.defenses.fortitude)}
                {num(sheet?.defenses.reflex)}
                {num(sheet?.defenses.will)}
                {num(sheet?.passivePerception)}
                {num(sheet?.passiveInsight)}
                {/* Lasting conditions open the PC's conditions dialog; the + adds one. */}
                <div className="home-pc-conditions" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, whiteSpace: 'normal' }}>
                  {(pc.conditions ?? []).map(c => <LastingCondition key={pcConditionKey(c)} condition={c} onOpen={open} />)}
                  {encounterOnly.map((c, i) => {
                    const name = formatConditionName(c.conditionId, dnd4e.conditions, c.customName)
                    return <ConditionPill key={c.conditionId + i} conditionId={c.conditionId} customColor={c.customColor} customIcon={c.customIcon} damageType={c.customDescription} title={`${name}: this encounter only`}
                      label={buildConditionLabel({ conditionId: c.conditionId, name, value: c.value, customDescription: c.customDescription, damageType: c.customDescription })} />
                  })}
                  <button className="btn btn-icon btn-sm" aria-label="Add a condition" title="Add a lasting condition, disease, or effect for this PC"
                    onClick={(e) => { e.stopPropagation(); open() }}><Icon name="plus" /></button>
                </div>
              </div>
            )
          })}
        </div>
      </>}
      {conditionsPc && <PcConditionsDialog pc={conditionsPc} onClose={() => setConditionsOf(null)} />}
    </div>
  )
}

/**
 * Where the party is, under the Party panel's title: the path of places to the active PCs' place, or each PC's place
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
    <button className={`btn btn-sm home-pc-condition ${className}`} onClick={(e) => { e.stopPropagation(); onOpen() }} title={title}>{label}</button>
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

