import { useLayoutEffect, useRef } from 'react'
import { THEME_PREFERENCE_LABELS } from '@kit/theme'
import { useUiStore, type ViewMode } from '../../stores/ui-store'
import { useAdventureStore } from '../../stores/adventure-store'
import { useCombatStore } from '../../stores/combat-store'
import { locationsStart, storyPart } from '@common/story-events'
import { storyOf } from '@common/story'
import { placeView } from '../adventure/open-place'
import { Icon } from '../shared/Icon'
import styles from './Sidebar.module.css'

interface NavItem {
  icon: string
  label: string
  view: ViewMode
}

/**
 * Where an entry opens: Locations at the party's place, else the first place a frontier event links, else the root
 * (locationsStart), on the page holding it with it selected when it is a room (placeView: never a room's page); Story
 * on the Part where the story is (storyPart), else the Parts table.
 */
function entryView(view: ViewMode): ViewMode {
  const s = useAdventureStore.getState()
  if (view.type === 'location') {
    const start = locationsStart(s.locations, s.playerCharacters, s.events, s.eventLinks, s.parts, s.arcs)
    return start ? placeView(start) : view
  }
  if (view.type === 'story') {
    const now = storyPart(storyOf(s.adventure, s.parts, { arcs: s.arcs, events: s.events, locations: s.locations }), s.events, s.eventLinks)
    return now ? { type: 'story', partId: now.part.id } : view
  }
  return view
}

// With no adventure open, the Adventure section holds only browseItem.
const navSections: { title: string; adventure?: true; items: NavItem[] }[] = [
  {
    title: 'Adventure',
    adventure: true,
    items: [
      { icon: '🎲', label: 'Play', view: { type: 'play' } },
      // Where the party is, else where the story is, else the adventure's root (entryView).
      { icon: '📍', label: 'Locations', view: { type: 'location' } },
      // The Part where the story is, else the Parts table (entryView).
      { icon: '📜', label: 'Story', view: { type: 'story' } },
      { icon: '👤', label: 'NPCs', view: { type: 'npcs' } },
      { icon: '🏆', label: 'Rewards', view: { type: 'rewards' } },
      { icon: '🧑', label: 'PCs', view: { type: 'entity-list', entityType: 'player-character' } },
    ],
  },
  {
    title: 'Compendium',
    items: [
      { icon: '👹', label: 'Creatures', view: { type: 'compendium', kind: 'creature' } },
      { icon: '🎒', label: 'Items', view: { type: 'compendium', kind: 'item' } },
      { icon: '🪤', label: 'Traps', view: { type: 'compendium', kind: 'trap' } },
      { icon: '🧗', label: 'Skill Challenges', view: { type: 'compendium', kind: 'challenge' } },
      { icon: '🦠', label: 'Diseases', view: { type: 'compendium', kind: 'disease' } },
      { icon: '🧬', label: 'Templates', view: { type: 'compendium', kind: 'template' } },
      { icon: '🎭', label: 'Themes', view: { type: 'compendium', kind: 'theme' } },
    ],
  },
]

const browseItem: NavItem = { icon: '📂', label: 'Browse...', view: { type: 'play' } }

// Smallest header font, as a fraction of its CSS size, before a long name is ellipsized.
const MIN_HEADER_SCALE = 0.7

/** Shrinks a one-line element's font until its text fits its width, down to minScale of the CSS size; `shown` refits when it is drawn again (the rail has no header). */
function useFitText<T extends HTMLElement>(text: string, minScale: number, shown = true) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.fontSize = ''
      const full = el.scrollWidth
      if (full <= el.clientWidth) return
      // Text width scales with font size, so one measurement gives the size that fits
      // (less 2%, since scrollWidth is rounded to whole pixels).
      const scale = Math.max(minScale, (el.clientWidth / full) * 0.98)
      el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * scale}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    void document.fonts.ready.then(fit) // the display font may load after the first measurement
    return () => observer.disconnect()
  }, [text, minScale, shown])
  return ref
}

interface SidebarProps {
  onShowHotkeys: () => void
  onShowSettings: () => void
}

export function Sidebar({ onShowHotkeys, onShowSettings }: SidebarProps) {
  const { view, setView, toggleTheme, themePreference, setCommandPaletteOpen, sidebarCollapsed: collapsed, toggleSidebar } = useUiStore()
  const combat = useCombatStore((s) => s.combat)

  const isActive = (navView: ViewMode) => {
    if (navView.type === view.type) {
      if (navView.type === 'entity-list' && view.type === 'entity-list') {
        return navView.entityType === view.entityType
      }
      if (navView.type === 'compendium' && view.type === 'compendium') return navView.kind === view.kind
      return true
    }
    return false
  }

  const adventureId = useAdventureStore((s) => s.adventureId)
  const adventureName = useAdventureStore((s) => s.adventure?.name)
  const resetAdventure = useAdventureStore((s) => s.reset)
  const setSkipAutoOpen = useUiStore((s) => s.setSkipAutoOpen)
  const headerText = adventureId ? adventureName ?? '' : 'DM Dashboard'
  const headerRef = useFitText<HTMLSpanElement>(headerText, MIN_HEADER_SCALE, !collapsed)

  const closeAdventure = () => {
    resetAdventure()
    setSkipAutoOpen(true)
    setView({ type: 'play' })
  }

  // First in the icon row, in the same place expanded and as the rail's foot (AppShell keeps the row's left edge).
  const toggle = (
    <button
      className={`${styles.iconBtn} ${styles.toggle}`}
      onClick={toggleSidebar}
      aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
    >
      <Icon name={collapsed ? 'panel-left-open' : 'panel-left-close'} />
    </button>
  )
  const pages = (section: (typeof navSections)[number]) => section.adventure && !adventureId ? [browseItem] : section.items

  // Collapsed: a rail of the same pages as icons, their names in tooltips; it scrolls as the sidebar does.
  if (collapsed) {
    return (
      <div className={`${styles.sidebar} ${styles.rail}`}>
        <div className={styles.scroller} data-sidebar-scroll>
          {navSections.map((section) => (
            <nav key={section.title} className={styles.railSection} aria-label={section.title}>
              {pages(section).map((item) => (
                <button
                  key={item.label}
                  className={`${styles.item} ${styles.railItem} ${isActive(item.view) ? styles.active : ''}`}
                  onClick={() => setView(entryView(item.view))}
                  aria-label={item.label}
                  title={item.label}
                >
                  <span className={styles.itemIcon}>{item.icon}</span>
                </button>
              ))}
            </nav>
          ))}
          {combat && (
            <nav className={styles.railSection} aria-label="Active combat">
              <button
                className={`${styles.item} ${styles.railItem} ${view.type === 'combat' ? styles.active : ''}`}
                onClick={() => setView({ type: 'combat' })}
                aria-label="Active combat"
                title={`Active combat: Round ${combat.round}, Turn ${combat.turnIndex + 1}`}
              >
                <span className={styles.itemIcon}>⚔️</span>
              </button>
            </nav>
          )}
        </div>
        <div className={styles.actionRow} data-sidebar-actions>{toggle}</div>
      </div>
    )
  }

  return (
    <div className={styles.sidebar}>
      <div className={styles.header} title={adventureId ? `Open adventure: ${adventureName}` : undefined}>
        <span ref={headerRef} className={styles.headerText}>{headerText}</span>
      </div>

      {/* The pages and Close Adventure scroll when they don't fit (a small window, a large zoom); the name and the icon row stay. */}
      <div className={styles.scroller} data-sidebar-scroll>
      {navSections.map((section) => (
        <nav key={section.title} className={styles.section} aria-label={section.title}>
          <div className={styles.sectionTitle}>{section.title}</div>
          {pages(section).map((item) => (
            <button
              key={item.label}
              className={`${styles.item} ${isActive(item.view) ? styles.active : ''}`}
              onClick={() => setView(entryView(item.view))}
            >
              <span className={styles.itemIcon}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
      ))}

      {combat && (
        <nav className={styles.section} aria-label="Active combat">
          <div className={styles.sectionTitle}>Active Combat</div>
          <button
            className={`${styles.item} ${view.type === 'combat' ? styles.active : ''}`}
            onClick={() => setView({ type: 'combat' })}
          >
            <span className={styles.itemIcon}>⚔️</span>
            Round {combat.round} — Turn {combat.turnIndex + 1}
          </button>
        </nav>
      )}

      <nav className={styles.footer} aria-label="Adventure actions">
        {adventureId && (
          <button className={styles.item} onClick={closeAdventure}>
            <span className={styles.itemIcon}>📕</span>
            Close Adventure
          </button>
        )}
      </nav>
      </div>

      <div className={styles.actionRow} data-sidebar-actions>
        {toggle}
        <button className={styles.iconBtn} onClick={() => window.api.playerWindow.show()} title="Show player window">👁</button>
        <button className={styles.iconBtn} onClick={() => setCommandPaletteOpen(true)} title="Command palette (Ctrl+P)">/</button>
        <button className={styles.iconBtn} onClick={toggleTheme} title={`Theme: ${THEME_PREFERENCE_LABELS[themePreference]} (click to cycle)`}>◐</button>
        <button className={styles.iconBtn} onClick={onShowSettings} title="Settings">⚙</button>
        <button className={styles.iconBtn} onClick={onShowHotkeys} title="Keyboard shortcuts (?)">?</button>
      </div>
    </div>
  )
}
