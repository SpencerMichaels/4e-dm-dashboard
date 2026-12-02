// Button affordance smoke test: tours the DM window (home, settings, encounters, combat, rewards, PCs, NPCs, Story,
// locations, every compendium page in preview and edit) and fails if any button with text reads as
// plain text before it is hovered (see button-audit.cjs). Windows are hidden and render offscreen.
// Run with `npm run test:buttons:ui` after `npm run build`.
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const { auditButtons } = require('./button-audit.cjs')
const root = mkdtempSync(join(tmpdir(), '4e-button-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
// Published content: the invented fixture pack (test-content.cjs), never the DM's install.
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
// The build to test: $FOUR_E_OUT_DIR (`npm run test:ui` builds a private one per run), else out/.
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Button smoke timed out'); finish(1) }, 120000)

const now = new Date().toISOString()
const encounter = {
  id: 'smoke-fight', name: '', tags: [], createdAt: now, updatedAt: now, locationId: 'vault',
  creatures: [{ compendiumId: 'monster9001', count: 1 }, { compendiumId: 'monster9002', count: 2 }, { compendiumId: 'monster9003', count: 1 }],
  traps: [{ compendiumId: 'trap9001', count: 1 }, { compendiumId: 'trap41', count: 1, visible: true }],
}
const hero = { id: 'hero', name: 'Hero', playerName: 'Player', active: true, createdAt: now, updatedAt: now, conditions: [{ kind: 'disease', diseaseId: 'disease9001', stage: 'exposed', since: now }] }
const vault = { id: 'vault', name: 'Smoke Vault', description: '', tags: [], createdAt: now, updatedAt: now, traps: [{ compendiumId: 'trap41' }] }

app.whenReady().then(async () => {
  try {
    let win
    for (let i = 0; i < 100; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100) }
    const wc = win.webContents
    wc.on('console-message', (_e, level, message) => { if (level >= 2) console.error('renderer:', message) })
    await sleep(1000)
    const js = (fn, ...args) => wc.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
    let frame = null
    wc.on('paint', (_e, _dirty, image) => { frame = image })
    const screenshot = async path => { frame = null; wc.invalidate(); for (let i = 0; i < 50 && !frame; i++) await sleep(100); if (frame && !frame.isEmpty()) writeFileSync(join(process.cwd(), path), frame.toPNG()) }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } throw new Error('Timed out waiting for ' + what) }

    // Opens an encounter in the builder from the command palette (encounters have no list of their own).
    const openEncounter = async name => {
      await js(() => document.activeElement?.blur())
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
      await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette')
      await js(n => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, n) }, name)
      await until(n => [...document.querySelectorAll('[role="option"]')].some(o => o.textContent.endsWith(n + 'Encounter')), 'the encounter in the command palette', name)
      await js(n => [...document.querySelectorAll('[role="option"]')].find(o => o.textContent.endsWith(n + 'Encounter')).click(), name)
    }
    // "text at path" -> the views it was seen on
    const found = new Map()
    const audit = async where => {
      await sleep(300)
      for (const line of await js(auditButtons)) found.set(line, [...(found.get(line) ?? []), where])
      await screenshot(`out/buttons-${where.replace(/\W+/g, '-')}.png`)
    }
    // A button whose text ends with `text` as a word ("PCs" is not "NPCs").
    const clickButton = async text => {
      await until(t => [...document.querySelectorAll('button')].some(b => { const s = b.textContent.trim(); return s.endsWith(t) && !/[A-Za-z]/.test(s.slice(-t.length - 1, -t.length)) }), 'the ' + text + ' button', text)
      await js(t => [...document.querySelectorAll('button')].find(b => { const s = b.textContent.trim(); return s.endsWith(t) && !/[A-Za-z]/.test(s.slice(-t.length - 1, -t.length)) }).click(), text)
    }
    const clickText = text => js(t => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === t).click(), text)
    const escape = () => js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    const openDialog = async (title, where) => {
      await js(t => document.querySelector(`button[title^="${t}"]`).click(), title)
      await sleep(300)
      await audit(where)
      await escape()
      await sleep(200)
    }

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    await audit('home without an adventure')
    await js(async () => { const c = await window.api.adventure.create('Button smoke'); await window.api.adventure.open(c.id) })
    await sleep(800)
    await js((e, h, l) => Promise.all([window.api.entity.save('encounter', e), window.api.entity.save('player-character', h), window.api.entity.save('location', l)]), encounter, hero, vault)
    await sleep(300)

    await clickButton('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place'), 'home')
    await audit('home')
    // Settings, then again with the agent connection on (it shows Copy connection path).
    await openDialog('Settings', 'settings')
    await js(() => document.querySelector('button[title^="Settings"]').click())
    await until(() => !!document.querySelector('.dialog-shell input[type="checkbox"]'), 'the settings dialog')
    await js(() => document.querySelector('.dialog-shell input[type="checkbox"]').click())
    await until(() => document.body.innerText.includes('Copy connection path'), 'the connection path button')
    await audit('settings with the agent on')
    await js(() => document.querySelector('.dialog-shell input[type="checkbox"]').click())
    await escape()
    await sleep(200)
    await openDialog('Keyboard shortcuts', 'keyboard shortcuts')
    await openDialog('Command palette', 'command palette')

    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Locations')).click())
    await until(() => !!document.querySelector('.location-table .location-row[data-id="vault"]'), 'the top level')
    await js(() => document.querySelector('.location-table .location-row[data-id="vault"]').click())
    await until(() => !!document.querySelector('.location-summary'), 'the vault selected')
    await audit('locations (top level, a place selected)')
    await js(() => { const r = document.querySelector('.location-table .location-row[data-id="vault"]'), b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 5 })) })
    await until(() => !!document.querySelector('.location-menu'), "a place's menu")
    await audit("locations (a place's menu)")
    await escape()
    // The vault is a room (no map, nothing inside: no page of its own); Sketch layout gives it one and opens it.
    await js(() => document.querySelector('.location-table .location-row[data-id="vault"]').click())
    await until(() => !!document.querySelector('.location-summary-adds .location-summary-sketch'), "the room's Sketch layout")
    await js(() => document.querySelector('.location-summary-adds .location-summary-sketch').click())
    await until(() => !!document.querySelector('.location-trap-row'), 'the location page')
    await audit('location page')
    await js(() => document.querySelector('.location-traps-section .location-section-add').click())
    await until(() => !!document.querySelector('.location-picker .record-row'), "the location page's trap picker")
    await audit('location page (picker)')

    await clickButton('Rewards')
    await until(() => !!document.querySelector('.rewards-level') && !!document.querySelector('.rewards-level-row .rewards-part-link'), 'the Rewards page')
    await audit('rewards page')

    await clickButton('PCs')
    await until(() => !!document.querySelector('.pc-library'), 'the PCs page')
    await audit('PCs')

    await js(n => window.api.entity.save('npc', n), { id: 'smoke-npc', name: 'Smoke Warden', attitude: 'unfriendly', locationId: 'vault', createdAt: now, updatedAt: now })
    await clickButton('NPCs')
    await until(() => !!document.querySelector('.npc-library .npc-pane'), 'the NPCs page')
    await audit('NPCs')

    const partId = (await js(() => window.api.entity.list('part')))[0].id
    await js((e, p) => window.api.entity.save('event', { id: 'smoke-event', partId: p, number: '1', name: 'Smoke Rises', notes: 'Over [the vault](location:vault).', createdAt: e, updatedAt: e }), now, partId)
    await js(e => window.api.entity.save('encounter', { id: 'smoke-event-fight', name: 'Smoke Ambush', tags: [], creatures: [{ compendiumId: 'monster9002', count: 1 }], eventId: 'smoke-event', createdAt: e, updatedAt: e }), now)
    await js(e => window.api.entity.save('treasure', { id: 'smoke-event-loot', money: { text: 'ash-stained coins', gp: 20 }, eventId: 'smoke-event', createdAt: e, updatedAt: e }), now)
    // The Story page: the sidebar opens on the Part where the story is (the event is on the frontier) as a graph, its
    // card selected; a one-shot's ⋯ adding a second Part; up to the Parts table, a Part selected; back into its storyline as a table, the event in its pane.
    await clickButton('Story')
    await until(() => !!document.querySelector('.story-graph .story-node[data-id="smoke-event"]'), 'the Story page on its Part, as a graph')
    await audit('Story (the graph)')
    await js(() => document.querySelector('.story-node[data-id="smoke-event"]').click())
    await until(() => !!document.querySelector('.story-page .story-event-pane'), 'the card selected')
    await audit('Story (the graph, a card selected)')
    // A one-shot (one Part): its ⋯ in the name bar; + Part there makes it an ordinary adventure, with the way up.
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !!document.querySelector('.story-part-pane .story-part-pane-name') && !document.querySelector('.story-up'), "the one-shot's pane")
    await audit('Story (a one-shot)')
    await js(() => document.querySelector('.story-one-shot-more').click())
    await until(() => !!document.querySelector('.location-menu .story-one-shot-add-part'), "the one-shot's menu")
    await audit("Story (a one-shot's menu)")
    await js(() => document.querySelector('.location-menu .story-one-shot-add-part').click())
    await until(() => !!document.querySelector('.story-up'), 'two Parts: the way up')
    await js(() => document.querySelector('.story-up').click())
    await until(() => !!document.querySelector('.story-parts .story-part-row'), 'the Parts table')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !!document.querySelector('.story-adventure-pane'), 'the Story page')
    await audit('Story (Parts)')
    await js(() => document.querySelector('.story-part-row').click())
    await until(() => !!document.querySelector('.story-part-pane'), 'a Part selected')
    await audit('Story (a Part selected)')
    await js(() => [...document.querySelectorAll('.story-part-treasure button')].find(b => b.textContent.trim() === 'Suggest').click())
    await until(() => !!document.querySelector('.story-part-treasure .treasure-slot .treasure-row'), 'the suggested treasure')
    await audit('Story (a Part with treasure)')
    await clickButton('Rewards')
    await until(() => !!document.querySelector('.rewards-level .level-treasure-row'), 'the Rewards page with treasure')
    await audit('rewards page with treasure')
    await clickButton('Story')
    await until(() => !!document.querySelector('.story-page'), 'the Story page again')
    if (await js(() => !document.querySelector('.story-part-row'))) {
      await js(() => document.querySelector('.story-up').click())
      await until(() => !!document.querySelector('.story-parts .story-part-row'), 'the Parts table again')
    }
    await js(() => document.querySelector('.story-part-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.story-view-toggle'), 'a Part\'s storyline')
    await js(() => document.querySelector('.story-view-toggle').click())
    await until(() => !!document.querySelector('.story-event-row[data-id="smoke-event"]'), 'a Part\'s storyline as a table')
    await js(() => document.querySelector('.story-event-row[data-id="smoke-event"]').click())
    await until(() => !!document.querySelector('.story-page .story-event-pane') && !!document.querySelector('.story-page .location-encounter'), 'the event\'s pane')
    await audit('Story (an event)')

    // The vault's encounter (unnamed: called after the vault), from the command palette.
    await openEncounter('Smoke Vault')
    await until(() => document.body.innerText.includes('Moss Troll'), 'the encounter editor')
    await audit('encounter editor')
    await clickText('Moss Troll')
    await sleep(300)
    await audit('encounter editor with a preview')
    await js(() => document.querySelector('.encounter-start').click())
    await sleep(800)
    await audit('initiative entry')
    let state
    for (let i = 0; i < 80 && !(state && Object.keys(state.combatants).length); i++) { await sleep(100); state = await js(() => window.api.combat.setInitiativeFocus(null)).catch(() => null) }
    for (const [i, c] of Object.values(state.combatants).entries()) await js((id, n) => window.api.combat.setInitiative(id, n), c.id, 30 - i)
    await js(() => window.api.combat.start())
    await until(() => !!document.querySelector('.power-card'), 'the combat view')
    await audit('combat')
    await openDialog('Combat log', 'combat log')
    await openDialog('Combat settings', 'combat settings')

    for (const kind of ['Creatures', 'Items', 'Traps', 'Diseases', 'Templates', 'Themes']) {
      await clickButton(kind)
      await until(() => document.querySelectorAll('.record-row').length > 0, `the ${kind} list`)
      await js(() => document.querySelector('.record-row').click())
      await sleep(400)
      await audit(`${kind} preview`)
      await js(() => document.querySelector('.record-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
      await sleep(600)
      await audit(`${kind} editor`)
      if (kind !== 'Traps') continue
      // A first edit adds the adventure copy; its right-click menu holds plain menu items.
      await js(() => { const el = document.querySelector('.compendium-preview input.sb-name'); el.focus(); el.select() })
      await wc.insertText('Button Smoke Trap')
      await until(async () => (await window.api.entity.list('trap')).length > 0, 'the adventure trap')
      await js(() => document.querySelector('.compendium-preview button[aria-label="Done"]').click())
      await until(() => [...document.querySelectorAll('.record-row')].some(r => r.textContent.includes('Button Smoke Trap')), 'the adventure trap row')
      await js(() => { const r = [...document.querySelectorAll('.record-row')].find(r => r.textContent.includes('Button Smoke Trap')); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 300 })) })
      await until(() => !!document.querySelector('.record-menu'), 'the right-click menu')
      await audit('compendium right-click menu')
      await escape()
      await js(() => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    }

    // The sidebar at 1366x768, zoomed 125% and 150%: its icon row stays in the window, and the pages between scroll
    // inside, down to Close Adventure.
    const [w0, h0] = win.getContentSize()
    win.setContentSize(1366, 768)
    for (const zoom of [1.25, 1.5]) {
      wc.setZoomFactor(zoom)
      await sleep(500)
      const s = await js(() => {
        const row = document.querySelector('[data-sidebar-actions]'), box = document.querySelector('[data-sidebar-scroll]')
        const r = row.getBoundingClientRect()
        box.scrollTop = box.scrollHeight
        const close = [...box.querySelectorAll('button')].find(b => b.textContent.includes('Close Adventure')).getBoundingClientRect()
        const b = box.getBoundingClientRect()
        return { rowTop: r.top, rowBottom: r.bottom, height: innerHeight, overflow: box.scrollHeight > box.clientHeight, closeIn: close.top >= b.top - 1 && close.bottom <= b.bottom + 1 }
      })
      await screenshot(`out/buttons-sidebar-zoom-${Math.round(zoom * 100)}.png`)
      if (s.rowTop < 0 || s.rowBottom > s.height + 1) throw new Error(`Sidebar icon row out of the window at ${zoom * 100}%: ${JSON.stringify(s)}`)
      if (!s.closeIn) throw new Error(`Close Adventure not reachable by scrolling the sidebar at ${zoom * 100}%: ${JSON.stringify(s)}`)
      if (zoom === 1.5 && !s.overflow) throw new Error(`The sidebar should overflow and scroll at 150% in 1366x768: ${JSON.stringify(s)}`)
    }
    wc.setZoomFactor(1)
    win.setContentSize(w0, h0)
    console.log('Sidebar: the icon row stays and the pages scroll at 125% and 150%')

    // Collapsing: the footer's first button makes the sidebar a rail of page icons, its expand button in the same
    // place; the rail's icons navigate; Ctrl+B toggles; the choice is remembered; the audit passes in both states.
    const toggleAt = () => js(() => { const b = document.querySelector('[data-sidebar-actions] button'), r = b.getBoundingClientRect(); return { label: b.getAttribute('aria-label'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), side: Math.round(b.closest('[data-sidebar-actions]').parentElement.parentElement.getBoundingClientRect().width) } })
    const sidebarShots = async state => {
      for (const theme of ['light', 'dark']) {
        await js(t => window.api.settings.setTheme(t), theme)
        await until(t => document.documentElement.dataset.theme === t, 'the ' + theme + ' theme', theme)
        await sleep(300)
        await screenshot(`out/buttons-sidebar-${state}-${theme}.png`)
      }
      await js(() => window.api.settings.setTheme('system'))
    }
    await clickButton('Play')
    await sleep(300)
    const open = await toggleAt()
    if (open.label !== 'Collapse sidebar') throw new Error('No collapse button first in the sidebar footer: ' + JSON.stringify(open))
    await sidebarShots('expanded')
    await js(() => document.querySelector('[data-sidebar-actions] button[aria-label="Collapse sidebar"]').click())
    await until(() => !!document.querySelector('[data-sidebar-actions] button[aria-label="Expand sidebar"]'), 'the rail')
    await sleep(400) // the width's transition
    const rail = await toggleAt()
    if (rail.side > 50) throw new Error(`The rail is ${rail.side}px wide`)
    if (rail.x !== open.x || rail.y !== open.y || rail.w !== open.w || rail.h !== open.h) throw new Error(`The expand button is not where the collapse button was: ${JSON.stringify({ open, rail })}`)
    if (await js(() => localStorage.getItem('sidebar-collapsed')) !== '1') throw new Error('The collapsed sidebar was not remembered')
    const railPages = await js(() => [...document.querySelectorAll('[data-sidebar-scroll] nav button')].map(b => b.getAttribute('aria-label') + '|' + b.title + '|' + b.textContent.trim()))
    for (const page of ['Play', 'Locations', 'Story', 'NPCs', 'Rewards', 'PCs', 'Creatures', 'Themes', 'Active combat']) {
      if (!railPages.some(p => p.startsWith(page + '|'))) throw new Error(`The rail has no ${page}: ${railPages.join(', ')}`)
    }
    if (railPages.some(p => /[A-Za-z]/.test(p.split('|')[2]))) throw new Error('The rail shows labels: ' + railPages.join(', '))
    await js(() => document.querySelector('[data-sidebar-scroll] button[aria-label="Rewards"]').click())
    await until(() => !!document.querySelector('.rewards-level') && !!document.querySelector('[data-sidebar-scroll] button[aria-label="Rewards"][class*="active"]'), 'Rewards from the rail, highlighted')
    await js(() => document.querySelector('[data-sidebar-scroll] button[aria-label="Locations"]').click())
    await until(() => !!document.querySelector('.location-page'), 'Locations from the rail')
    await audit('sidebar rail (locations)')
    await js(() => document.querySelector('[data-sidebar-scroll] button[aria-label="Play"]').click())
    await until(() => !!document.querySelector('[data-sidebar-scroll] button[aria-label="Play"][class*="active"]'), 'Play from the rail')
    await audit('sidebar rail (home)')
    await sidebarShots('rail')
    // The rail at 150% in 1366x768: its icons scroll, the expand button stays in the window.
    win.setContentSize(1366, 768)
    wc.setZoomFactor(1.5)
    await sleep(500)
    const zoomed = await js(() => { const b = document.querySelector('[data-sidebar-actions] button').getBoundingClientRect(), box = document.querySelector('[data-sidebar-scroll]'); return { bottom: b.bottom, height: innerHeight, overflow: box.scrollHeight > box.clientHeight } })
    await screenshot('out/buttons-sidebar-rail-zoom-150.png')
    if (zoomed.bottom > zoomed.height + 1) throw new Error('The expand button is out of the window at 150%: ' + JSON.stringify(zoomed))
    if (!zoomed.overflow) throw new Error('The rail should overflow and scroll at 150% in 1366x768: ' + JSON.stringify(zoomed))
    wc.setZoomFactor(1)
    win.setContentSize(w0, h0)
    await sleep(300)
    await js(() => document.querySelector('[data-sidebar-actions] button[aria-label="Expand sidebar"]').click())
    await until(() => !!document.querySelector('[data-sidebar-actions] button[aria-label="Collapse sidebar"]') && document.body.innerText.includes('Close Adventure'), 'the sidebar expanded again')
    await sleep(400)
    const again = await toggleAt()
    if (again.x !== open.x || again.side !== open.side) throw new Error(`Expanding did not restore the sidebar: ${JSON.stringify({ open, again })}`)
    // Ctrl+B: to the rail and back.
    const ctrlB = () => { wc.sendInputEvent({ type: 'keyDown', keyCode: 'B', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'B', modifiers: ['control'] }) }
    await js(() => document.activeElement?.blur())
    ctrlB()
    await until(() => !!document.querySelector('[data-sidebar-actions] button[aria-label="Expand sidebar"]'), 'Ctrl+B collapsing the sidebar')
    ctrlB()
    await until(() => !!document.querySelector('[data-sidebar-actions] button[aria-label="Collapse sidebar"]'), 'Ctrl+B expanding the sidebar')
    if (await js(() => localStorage.getItem('sidebar-collapsed')) !== '0') throw new Error('The expanded sidebar was not remembered')
    console.log('Sidebar: collapses to a rail and back, by its button and Ctrl+B, the button in one place')

    clearTimeout(timeout)
    if (found.size) {
      console.error(`Buttons that read as plain text (${found.size}):\n` + [...found].map(([line, views]) => `${line} (${views.join(', ')})`).join('\n'))
      finish(1)
      return
    }
    console.log('BUTTON_SMOKE_OK: every text button on the toured views has a border or a fill')
    finish(0)
  } catch (err) {
    console.error(err)
    finish(1)
  }
})
