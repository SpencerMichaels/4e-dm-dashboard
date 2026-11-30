// The combat page's floating panels (the pinned cards, the log, combatants' stat blocks) and their windows. What is
// open and which are in their own windows is kept in the combat store, for the rest of the combat. The combat page
// draws the panels in it (`CombatPanels`); AppShell draws the popped ones (`CombatPopouts`), so a window stays open,
// live, while the DM visits other pages, until it is closed or the combat ends. Closing a window puts the pinned cards
// back into the combat page and closes the log or a stat block, as their close does. A popped card applies its
// effects only while the combat page is open: targets are picked there (`applyHandlers`).

import { useEffect } from 'react'
import { useCombatStore, type CombatPanelKey } from '../../stores/combat-store'
import type { ApplyHandlers } from './card-actions'
import { PinnedCardsPanel } from './PinnedCardsPanel'
import { CombatLogPanel } from './CombatLogPanel'
import { PopoutStatblockPanel } from './PopoutStatblockPanel'

const STATBLOCK = 'statblock:'

function Panels({ inWindows, handlers }: { inWindows: boolean; handlers: ApplyHandlers | null }) {
  const combat = useCombatStore(s => s.combat)
  const pins = useCombatStore(s => s.pins)
  const log = useCombatStore(s => s.log)
  const open = useCombatStore(s => s.open)
  const windows = useCombatStore(s => s.windows)
  const { unpin, closePanel, popOut, popIn } = useCombatStore.getState()
  if (!combat) return null
  const here = (key: CombatPanelKey) => windows.includes(key) === inWindows
  const toWindow = (key: CombatPanelKey) => (v: boolean) => v ? popOut(key) : popIn(key)
  const statblocks = open.filter(k => k.startsWith(STATBLOCK))

  return <>
    {here('pins') && <PinnedCardsPanel cards={pins} onUnpin={unpin} combat={combat} handlers={handlers ?? undefined}
      inWindow={inWindows} onInWindow={toWindow('pins')} />}
    {open.includes('log') && here('log') && <CombatLogPanel events={log} onClose={() => closePanel('log')}
      inWindow={inWindows} onInWindow={toWindow('log')} />}
    {statblocks.map((key, i) => {
      const c = combat.combatants[key.slice(STATBLOCK.length)]
      if (!c || !here(key)) return null
      return <PopoutStatblockPanel key={key} combatant={c} offsetIndex={i} onClose={() => closePanel(key)}
        inWindow={inWindows} onInWindow={toWindow(key)} />
    })}
  </>
}

/** The panels on the combat page (those not in their own windows); its targeting goes to popped cards too. */
export function CombatPanels({ handlers }: { handlers: ApplyHandlers }) {
  const { onApplyConditionToTargets, onApplyDiseaseToTargets } = handlers
  useEffect(() => {
    useCombatStore.getState().setApplyHandlers({ onApplyConditionToTargets, onApplyDiseaseToTargets })
    return () => useCombatStore.getState().setApplyHandlers(null)
  }, [onApplyConditionToTargets, onApplyDiseaseToTargets])
  return <Panels inWindows={false} handlers={handlers} />
}

/** The panels in their own windows, mounted by AppShell so they outlive the combat page. */
export function CombatPopouts() {
  const handlers = useCombatStore(s => s.applyHandlers)
  return <Panels inWindows handlers={handlers} />
}
