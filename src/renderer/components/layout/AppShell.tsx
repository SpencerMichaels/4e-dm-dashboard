import { useEffect, useState } from 'react'
import { useIpcSync } from '../../hooks/use-ipc'
import { useHotkeys } from '../../hooks/use-hotkeys'
import { overlayOpen } from '../../hooks/hotkey-guards'
import { useUiStore } from '../../stores/ui-store'
import { useCombatStore } from '../../stores/combat-store'
import { Sidebar } from './Sidebar'
import { ContentArea } from './ContentArea'
import { CommandPalette } from './CommandPalette'
import { HotkeysModal, GLOBAL_HOTKEYS, pageHotkeys } from '../combat/HotkeysModal'
import { SettingsModal } from './SettingsModal'
import { GrantTreasureHost } from '../treasure/grant'
import { NpcFatesHost } from '../npc/npc-fates'
import { NpcPopout } from '../npc/NpcPopout'
import { StoryPopout } from '../story/StoryPopout'
import { CombatPopouts } from '../combat/CombatPanels'
import { PlayPopouts } from '../play/PlayPopouts'
import { usePlaySync } from '../play/play-sync'
import { usePlayStore } from '../../stores/play-store'
import { usePopoutStore } from '../../stores/popout-store'
import { useAdventureStore } from '../../stores/adventure-store'
import styles from './AppShell.module.css'
import { useAuthoringStore } from '../../stores/authoring-store'
import { recordTypeFor } from '@common/adventure-records'
import type { Draft } from '@common/authoring/types'

export function AppShell() {
  useIpcSync()
  // The dashboard's tabs follow where the PCs are, whatever page moves them.
  usePlaySync()
  const [showHotkeys, setShowHotkeys] = useState(false)
  const [showSettings, setShowSettings] = useState(false)

  const { view, sidebarCollapsed, toggleSidebar, setCommandPaletteOpen, commandPaletteOpen, setView } = useUiStore()
  const combat = useCombatStore((s) => s.combat)
  // The Story and NPC panes popped out into their own windows; they close with the adventure.
  const adventureId = useAdventureStore(s => s.adventureId)
  const storyPopped = usePopoutStore(s => s.storyPopped)
  const npcPopped = usePopoutStore(s => s.npcPopped)
  useEffect(() => { usePopoutStore.getState().closeAll(); usePlayStore.setState({ popped: {} }) }, [adventureId])
  // Workshop drafts: keep the list current (compendium rows, sidebar counts); an agent's open_review
  // opens the draft on its kind's compendium page (no id: the creatures page).
  useEffect(() => {
    const store = useAuthoringStore.getState()
    void store.refreshList()
    return window.api.authoring.onChange(event => {
      if (event.draft) { store.receive(event.draft); void store.refreshList() }
      if (event.open === undefined) return
      if (!event.open) return setView({ type: 'compendium', kind: 'creature' })
      void window.api.authoring.call('get_draft', { id: event.open }).then((d: Draft) => {
        store.receive(d)
        setView({ type: 'compendium', kind: recordTypeFor(d.kind), draftId: d.id })
      })
    })
  }, [])

  useHotkeys([
    // Escape reaches every handler, in text fields and dialogs too.
    { key: 'Escape', handler: () => setCommandPaletteOpen(false) },
    // Ctrl+P works in text fields too (the palette's own field: it toggles closed). Ctrl+B doesn't: in a note it is bold.
    { key: 'p', ctrl: true, inText: true, handler: () => setCommandPaletteOpen(!commandPaletteOpen) },
    { key: 'b', ctrl: true, handler: () => toggleSidebar() },

    // Vim-style keys: not while typing, nor behind a dialog or menu (useHotkeys filters these), nor when the page's
    // own listener took the key first.
    { key: '/', handler: () => setCommandPaletteOpen(true) },

    // Navigation
    { key: 'g', handler: () => setView({ type: 'play' }) },             // go to Play
    { key: 'c', handler: () => { if (combat) setView({ type: 'combat' }) } },

    // Help: toggles; over a dialog only to close itself.
    { key: '?', shift: true, overDialog: true, handler: () => setShowHotkeys(v => v ? false : !overlayOpen()) },
  ])

  return (
    <div className={styles.shell}>
      <div className={`${styles.sidebar} ${sidebarCollapsed ? styles.collapsed : ''}`}>
        <Sidebar
          onShowHotkeys={() => setShowHotkeys(true)}
          onShowSettings={() => setShowSettings(true)} />
      </div>
      <div className={styles.content}>
        <div className={styles.main}>
          <ContentArea />
        </div>
      </div>
      {commandPaletteOpen && <CommandPalette />}
      {showHotkeys && (
        <HotkeysModal
          sections={[
            ...GLOBAL_HOTKEYS,
            ...pageHotkeys(view),
          ]}
          onClose={() => setShowHotkeys(false)}
        />
      )}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      <GrantTreasureHost />
      <NpcFatesHost />
      {adventureId && storyPopped && <StoryPopout />}
      {adventureId && npcPopped && <NpcPopout />}
      <CombatPopouts />
      {adventureId && <PlayPopouts />}
    </div>
  )
}
