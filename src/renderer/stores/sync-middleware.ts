import { useAdventureStore } from './adventure-store'
import { useLibraryStore } from './library-store'
import { useCombatStore } from './combat-store'
import { useUiStore } from './ui-store'
import { loadContentState } from './content-store'
import { initThemeSync } from '../theme'

declare global {
  interface Window {
    api: import('../../preload/index').DmApi
  }
}

// Wire up IPC broadcasts to Zustand stores
export function initSyncListeners(): () => void {
  const unsubscribers: (() => void)[] = []

  unsubscribers.push(
    window.api.on.adventureState((state) => {
      useAdventureStore.getState().setAdventureState(state)
    })
  )

  unsubscribers.push(
    window.api.on.adventureEntityUpdate((update) => {
      useAdventureStore.getState().setAdventureState({ [update.key]: update.data })
    })
  )

  // The Library is there with or without an adventure: load it, then follow its changes.
  unsubscribers.push(window.api.on.libraryUpdate(update => useLibraryStore.getState().set({ [update.key]: update.data })))
  void window.api.library.state().then(state => useLibraryStore.getState().set(state as Partial<ReturnType<typeof useLibraryStore.getState>>))

  unsubscribers.push(
    window.api.on.combatState((state) => {
      useCombatStore.getState().setCombatState(state)
    })
  )

  unsubscribers.push(
    window.api.on.annotations((annotations) => {
      useAdventureStore.getState().setAdventureState({ annotations })
    })
  )

  // Theme: main owns the preference; mirror it into the UI store
  unsubscribers.push(
    initThemeSync(
      { get: window.api.settings.get, subscribe: window.api.on.appSettings },
      (themePreference, resolvedTheme) => useUiStore.setState({ themePreference, resolvedTheme }),
    )
  )

  // The AI agent connection setting (Settings): agent comments and markers show only while it is on
  const applyAgent = (s: { agentConnection: boolean }) => useUiStore.setState({ agentConnection: s.agentConnection })
  void window.api.settings.get().then(applyAgent)
  unsubscribers.push(window.api.on.appSettings(applyAgent))

  // The content pack: its version and templates and themes; after an import, the rules too (condition text)
  void window.api.content.state().then(s => loadContentState(s.version))
  unsubscribers.push(window.api.on.contentState(s => {
    void loadContentState(s.version)
    void window.api.system.getRules().then(useUiStore.getState().setSystemPlugin)
  }))

  // Load annotations on init
  window.api.annotation.getAll().then(annotations => {
    useAdventureStore.getState().setAdventureState({ annotations })
  })

  return () => unsubscribers.forEach(unsub => unsub())
}
