// The play dashboard (Play), end to end: one tab while the party is together (no tab bar), moving some PCs (Nearby's
// Move PCs menu) opening a focused tab for them, Ctrl+Tab switching, each tab showing players its own place (switching tabs
// switches the Player window; saved with the tab, back after combat, gone with a closed tab), "Came from" moving them back and the tabs merging,
// the events at a place (and inside it) listed and opened in Notes, Done and Ctrl+Z, an event pulled in from the quick
// search, the cast's reveal toggle (and Ctrl+Z), theater inserts (double click and Shift+Enter in Cast, Shift+click a plain click, 1-9 speaking,
// Shift+digit and x, two sides facing each other (Stage left / right from a row's menu, a drag across the middle),
// six fanning out per side, entering already facing the way they walk, turning to leave, a known-as name plate then revealed, a drag reordering in the
// Player window panel, a click on its portraits making one speak, a double click taking one off, Open in its menu showing it in Notes,
// combat hiding the stage, Ctrl+Z), a click on a row of Events, Cast, Nearby or Party showing it in Notes (clicking through rows leaving one preview entry, Esc back past them; the Done checkbox opening nothing), a double click on a Cast row staging them (again: off), Start combat from a tab joining only its group with its place's banner
// behind the fight, the tabs unchanged after it, the page never scrolling at 1366×768 (and 1920×1080, light and dark),
// pinned notes shared by the tabs (Alt+1-9) and notes popped out into windows of their own, the lists panel (Cast, Party, Events, Nearby as tabs, [ and ], p; a condition added from Party) popped out whole, Place over Notes in one reading column (Place sized to its content up to 40%, taking the column with nothing in Notes, folded by a click on its title bar or z, each tab its own) beside a right column growing with the width, the Dead toggle on Play, the Map window for viewing (no Rotate, no pin moved), and the Player window following the group as it moves (The party is
// here, Nearby pins; its banner, or the map holding its place), tabs with no PCs (the search's place elsewhere; ×; PCs joining one; merging), and arriving opening the one open event there, NPCs moved from Cast (Move to…) and companions (With the party: following their PC, in the Companions band, on the Player window's map with the NPCs at the PCs' place, joining combat as allies). Invented content only. Windows are hidden and render offscreen.
// Run with `npm run test:ui -- dashboard` (or `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const { popoutHelpers } = require('./popout-helpers.cjs')
const { placeIdsOf } = require('./player-keys.cjs')
const root = mkdtempSync(join(tmpdir(), '4e-dashboard-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
// Published content: the invented fixture pack (test-content.cjs), never the DM's install.
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
// The build to test: $FOUR_E_OUT_DIR (`npm run test:ui` builds a private one per run), else out/.
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Dashboard smoke timed out'); finish(1) }, 360000)

const now = new Date().toISOString()
const loc = (id, name, more = {}) => ({ id, name, description: '', tags: [], createdAt: now, updatedAt: now, ...more })
const pc = (id, name, color, locationId) => ({ id, name, playerName: name + "'s player", color, active: true, locationId, createdAt: now, updatedAt: now })
const event = (id, number, name, more = {}) => ({ id, number, name, notes: '', createdAt: now, updatedAt: now, ...more })

app.whenReady().then(async () => {
  try {
    let win
    for (let i = 0; i < 100; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100) }
    const wc = win.webContents
    wc.on('console-message', (_e, level, message) => { if (level >= 2) console.error('renderer:', message) })
    await sleep(1000)
    const js = (fn, ...args) => wc.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
    const { popped, pjs, puntil, pshot } = popoutHelpers(BrowserWindow, sleep)
    const screenshot = async path => {
      let f = null
      const on = (_e, _dirty, image) => { f = image }
      wc.on('paint', on)
      await sleep(250)
      wc.invalidate()
      for (let i = 0; i < 50 && !f; i++) await sleep(100)
      wc.off('paint', on)
      if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG())
    }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/dashboard-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    // A key pressed with nothing focused (the window's listeners see it), or on the focused element.
    const press = (key, mods = {}) => js((k, m) => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...m })) }, key, mods)
    const keyOn0 = (sel, key, mods = {}) => js((s, k, m) => { const el = document.querySelector(s); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...m })) }, sel, key, mods)
    const nav = label => js(l => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith(l)).click(), label)
    const mouse0 = (sel, type, opts = {}) => js((s, t, o) => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, ...o })) }, sel, type, opts)
    // A row or a list of the lists panel (Cast, Party, Events, Nearby): its list is shown first.
    const ensure = async sel => { const m = /\.play-(cast|events?|nearby|party)\b/.exec(sel); const l = m && { cast: 'cast', event: 'events', events: 'events', nearby: 'nearby', party: 'party' }[m[1]]; if (l && await shownList() !== l) await list(l) }
    const keyOn = async (sel, ...a) => { await ensure(sel); return keyOn0(sel, ...a) }
    const mouse = async (sel, ...a) => { await ensure(sel); return mouse0(sel, ...a) }
    const click = async sel => { await ensure(sel); return js(s => document.querySelector(s).click(), sel) }
    // A title bar's order (2026-12-01: one fixed order in every pane), left to right: each icon button or fixed slot by
    // its own class, "name" for the name (a number and a name are one), "level" for a level chip; joined by commas.
    const titleOrder = sel => js(s => {
      const h = document.querySelector(s)
      if (!h) return null
      const skip = new Set(['sb-icon-btn', 'open-page', 'reveal-name', 'play-place-step', 'play-place-step-slot'])
      // By where each is drawn (a stat block's name may hold Back before its text).
      const items = [...h.querySelectorAll('button, .sb-name, .reveal-name-slot, .play-place-step-slot, .level-chip')].flatMap(el => {
        if (el.tagName === 'BUTTON' && el.closest('.sb-name') && !el.closest('.sb-header-actions')) return []
        const t = el.classList.contains('sb-name') ? 'name' : el.classList.contains('level-chip') ? 'level' : [...el.classList].find(c => !skip.has(c))
        const lead = el.classList.contains('sb-name') && el.querySelector('.play-notes-lead')
        return t ? [{ t, x: lead ? lead.getBoundingClientRect().right + 0.5 : el.getBoundingClientRect().left }] : []
      }).sort((a, b) => a.x - b.x)
      const out = []
      for (const { t } of items) if (out[out.length - 1] !== t) out.push(t)
      return out.join()
    }, sel)
    // The lists panel (Cast, Party, Events, Nearby as its tabs): shows one, by a click on its tab.
    const shownList = () => js(() => document.querySelector('.play-lists-box')?.dataset.list)
    const list = async l => {
      await js(l => document.querySelector(`.play-list-tab[data-list="${l}"]`).click(), l)
      await until(l => document.querySelector('.play-lists-box')?.dataset.list === l && !!document.querySelector(`.play-${l}`), 'the ' + l + ' list', l)
    }
    const tabs = () => js(() => [...document.querySelectorAll('.play-tab')].map(t => (t.getAttribute('aria-selected') === 'true' ? '*' : '') + t.querySelector('.play-tab-name').textContent))
    const pcAt = id => js(async i => (await window.api.entity.get('player-character', i))?.locationId, id)
    const noScroll = () => js(() => {
      const main = document.querySelector('.play-dashboard').parentElement, d = document.querySelector('.play-dashboard')
      const se = document.scrollingElement
      return [main.scrollHeight > main.clientHeight, main.scrollWidth > main.clientWidth, d.scrollHeight > d.clientHeight, se.scrollHeight > se.clientHeight, se.scrollWidth > se.clientWidth]
        .some(Boolean) ? JSON.stringify({ main: [main.scrollHeight, main.clientHeight], d: [d.scrollHeight, d.clientHeight], se: [se.scrollHeight, se.clientHeight, se.scrollWidth, se.clientWidth] }) : ''
    })
    const theme = t => js(t => window.api.settings.setTheme(t), t)

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    await js(async () => { const c = await window.api.adventure.create('The Drowned Bell'); await window.api.adventure.open(c.id) })
    await sleep(800)
    const rootId = await js(() => window.api.entity.list('location').then(ls => ls[0].id))
    // Banners: the inn's amber, the chapel's blue (the fight's background, later), the ambush event's red.
    const picture = (top, bottom) => js(async (a, b) => { const c = document.createElement('canvas'); c.width = 800; c.height = 300; const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 0, 300); grad.addColorStop(0, a); grad.addColorStop(1, b); g.fillStyle = grad; g.fillRect(0, 0, 800, 300); return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png') }, top, bottom)
    const innArt = await picture('#d9a45a', '#4a3020')
    const chapelArt = await picture('#7a9bb5', '#1f2d3b')
    const ambushArt = await picture('#b5523a', '#2b120c')
    await js(p => window.api.entity.save('location', p), { ...(await js(id => window.api.entity.get('location', id), rootId)), name: 'Harrowmere', mapSketch: true, keyPrefix: 'H' })
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('inn', 'Tidewatch Inn', { parentId: rootId, key: '1', sceneImageId: innArt, revealed: true, mapPos: { x: 0.3, y: 0.4 }, keyPrefix: 'T',
        description: 'A warm common room over the harbour. The [Hooded Stranger](npc:spy) sits by the fire; the [Old Chapel](location:chapel) bell can be heard.' }),
      loc('docks', 'The Docks', { parentId: rootId, key: '2', mapPos: { x: 0.7, y: 0.6 } }),
      loc('chapel', 'Old Chapel', { parentId: rootId, key: '3', sceneImageId: chapelArt, mapPos: { x: 0.5, y: 0.2 } }),
      loc('cellar', 'Cellar', { parentId: 'inn', key: '1' }),
      // Two levels inside the inn: its event is not the inn's.
      loc('vault', 'Smugglers\' Vault', { parentId: 'cellar', key: '1' }),
    ])
    await js(c => window.api.entity.save('connection', c), { id: 'lane', a: 'inn', b: 'chapel', label: 'Bell Lane', createdAt: now, updatedAt: now })
    await js(ps => Promise.all(ps.map(p => window.api.entity.save('player-character', p))), [
      pc('brannoc', 'Brannoc', '#3b82f6', 'inn'), pc('ilsa', 'Ilsa', '#2f9e44', 'inn'), pc('vela', 'Vela', '#9c36b5', 'inn'),
    ])
    await js(ns => Promise.all(ns.map(n => window.api.entity.save('npc', n))), [
      { id: 'host', name: 'Maud Callow', attitude: 'friendly', locationId: 'inn', createdAt: now, updatedAt: now },
      { id: 'spy', name: 'Sefton Vane', knownAs: 'the hooded stranger', attitude: 'unfriendly', createdAt: now, updatedAt: now },
      { id: 'priest', name: 'Brother Ansel', locationId: 'chapel', createdAt: now, updatedAt: now },
      // Nowhere in particular: added to a tab's cast from the search. A long name, which a Cast row shows whole.
      { id: 'clerk', name: 'Wilhelmina Ashcombe-Throckmorton', attitude: 'indifferent', createdAt: now, updatedAt: now },
    ])
    const partId = await js(() => window.api.entity.list('part').then(ps => ps[0].id))
    await js(es => Promise.all(es.map(e => window.api.entity.save('event', e))), [
      event('meet', '1', 'A stranger by the fire', { partId, where: ['inn'], notes: 'The [Hooded Stranger](npc:spy) asks about the bell.' }),
      event('rats', '2', 'Rats in the cellar', { partId, where: ['cellar'], when: 'at night' }),
      event('ambush', '3', 'Bandit ambush', { partId, bannerImageId: ambushArt, notes: 'Knifers jump the party wherever it is, paid by the [Hooded Stranger](npc:spy).' }),
      event('bell', '4', 'The bell tolls', { partId, where: ['chapel'] }),
      event('deep', '6', 'Contraband in the vault', { partId, where: ['vault'] }),
      event('after', '7', 'Following the stranger', { partId }),
    ])
    // The stranger's meeting leads to following him: Next from the inn.
    await js(l => window.api.entity.save('event-link', l), { id: 'meet-after', a: 'meet', b: 'after', createdAt: now, updatedAt: now })
    await js(es => Promise.all(es.map(e => window.api.entity.save('encounter', e))), [
      { id: 'rat-fight', name: 'Cellar rats', tags: [], creatures: [{ compendiumId: 'monster9003', count: 2 }], eventId: 'rats', createdAt: now, updatedAt: now },
      { id: 'ambush-fight', name: 'Knifers', tags: [], creatures: [{ compendiumId: 'monster9002', count: 4 }], eventId: 'ambush', createdAt: now, updatedAt: now },
      { id: 'chapel-fight', name: 'Bell guardians', tags: [], creatures: [{ compendiumId: 'monster9001', count: 1 }, { npcId: 'priest', count: 1 }], locationId: 'chapel', createdAt: now, updatedAt: now },
    ])
    win.setContentSize(1366, 768)
    await theme('light')
    await sleep(300)

    // ── One tab while the party is together: no tab bar, the group and its place named ──
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place') && document.querySelector('.play-solo')?.textContent.includes('Tidewatch Inn (H1)'), 'the dashboard with the party together')
    if (await js(() => !!document.querySelector('.play-tabs'))) fail('A tab bar with the party together')
    if (!(await js(() => document.querySelector('.play-solo .play-tab-name').textContent)).startsWith('Brannoc, Ilsa, Vela')) fail('The one tab does not name the group: ' + await js(() => document.querySelector('.play-solo').textContent))
    if (await js(() => ['place', 'notes', 'player'].map(p => document.querySelector(`.play-${p} .sb-name`)?.textContent).join()) !== 'Tidewatch Inn (H1),Notes,Player window') fail('The panels\' titles: ' + await js(() => [...document.querySelectorAll('.play-panel > .sb-header > .sb-name')].map(n => n.textContent).join()))
    // The lists are the tabs of one panel, Cast first and shown; each tab with its count; the selected one a background
    // highlight, its text unchanged; the pop-out icon right after the tabs.
    const listTabs = () => js(() => [...document.querySelectorAll('.play-list-tab')].map(t => (t.getAttribute('aria-selected') === 'true' ? '*' : '') + t.textContent).join('|'))
    if (await listTabs() !== '*Cast4|Party3|Events4|Nearby3') fail('The list tabs: ' + await listTabs())
    const tabLook = await js(() => [...document.querySelectorAll('.play-list-tab')].slice(0, 2).map(t => { const c = getComputedStyle(t); return { bg: c.backgroundColor, weight: c.fontWeight, size: c.fontSize, color: c.color } }))
    if (tabLook[0].bg === tabLook[1].bg || tabLook[0].weight !== tabLook[1].weight || tabLook[0].size !== tabLook[1].size || tabLook[0].color !== tabLook[1].color) fail('The selected list tab is not a background highlight alone: ' + JSON.stringify(tabLook))
    const listGap = await js(() => { const h = document.querySelector('.play-cast > .sb-header'); return Math.round(h.querySelector('.pane-popout').getBoundingClientRect().left - h.querySelector('.play-list-tabs').getBoundingClientRect().right) })
    if (listGap > 12 || listGap < 0) fail('The pop-out icon is not right after the list tabs: ' + listGap + 'px apart')
    // Switching lists moves nothing else: the panel keeps its box, and its tabs stay put.
    const listBox = () => js(() => { const p = document.querySelector('.play-slot-lists').getBoundingClientRect(), t = document.querySelector('.play-list-tabs').getBoundingClientRect(); return [p.left, p.top, p.width, p.height, t.left, t.width].map(Math.round).join() })
    const listBoxBefore = await listBox()
    // ] and [ cycle the lists (focus anywhere on Play), p shows Party.
    for (const [key, want] of [[']', 'party'], [']', 'events'], [']', 'nearby'], [']', 'cast'], ['[', 'nearby'], ['p', 'party']]) {
      await press(key)
      await until(w => document.querySelector('.play-lists-box')?.dataset.list === w, key + ' showing ' + want, want)
      if (await listBox() !== listBoxBefore) fail('Switching lists moved the panel or its tabs: ' + listBoxBefore + ' → ' + await listBox())
    }
    // The Party list: a heading row names the numbers once, the rows hold values only; every PC, its conditions line.
    if (await js(() => [...document.querySelectorAll('.play-party-columns > span')].map(s => s.textContent).join('|')) !== 'Party|AC|F|R|W|Perc|Ins') fail('The Party heading row: ' + await js(() => document.querySelector('.play-party-columns')?.textContent))
    if (await js(() => document.querySelectorAll('.play-party-row').length) !== 3) fail('The Party list does not show three PCs')
    if (await js(() => [...document.querySelectorAll('.play-party-row')].some(r => /AC|Perc|Ins/.test(r.textContent)))) fail('A Party row repeats the column labels')
    // A lasting condition added from the Party list (state: play on Play).
    await js(() => document.querySelector('.play-party-row[data-row="ilsa"] .play-party-add').click())
    await until(() => !!document.querySelector('[role="dialog"]'), 'the PC conditions dialog')
    await js(() => { const i = document.querySelector('[role="dialog"] .add-condition input'); i.focus(); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'Weakened'); i.dispatchEvent(new Event('input', { bubbles: true })) })
    await until(() => [...document.querySelectorAll('[role="dialog"] [role="option"]')].some(b => b.textContent.trim().startsWith('Weakened')), 'Weakened among the results')
    await js(() => [...document.querySelectorAll('[role="dialog"] [role="option"]')].find(b => b.textContent.trim().startsWith('Weakened')).click())
    await until(async () => ((await window.api.entity.get('player-character', 'ilsa')).conditions ?? []).some(c => c.kind === 'condition' && c.conditionId === 'weakened'), 'Weakened saved on Ilsa')
    await js(() => [...document.querySelectorAll('[role="dialog"] .btn-primary')].find(b => b.textContent === 'Done').click())
    await until(() => !document.querySelector('[role="dialog"]') && !!document.querySelector('.play-party-row[data-row="ilsa"] .home-pc-status'), 'the condition chip on Ilsa\'s row')
    await screenshot('out/dashboard-party-1366.png')
    // The chosen list is the dashboard tab's: back to Events for what follows.
    await list('events')
    // Play lost Recently changed, the banner and the description (now on the Story page).
    if (await js(() => !!document.querySelector('.home-recent, .home-banner, .home-description'))) fail('Play still has Recently changed, the banner or the description')
    // The place: its banner, its notes, its encounter's absence; the events near it, in bands: Here (its Where is the inn),
    // Next (linked to one here), Nearby (at a Nearby place: the cellar inside it, the chapel connected; the place muted
    // at the right, a place inside by its name alone), never the vault's (two levels inside).
    if (!(await js(() => !document.querySelector('.play-place .play-place-art') && !document.querySelector('.play-place .location-summary-art') && document.querySelector('.play-place .play-place-notes').textContent.includes('warm common room')))) fail('The place panel shows a banner (none on Play: the Player window shows the art) or lacks its notes')
    const eventRows = () => js(() => [...document.querySelectorAll('.play-event')].map(r => r.querySelector('.play-event-name').textContent))
    const eventBands = () => js(() => [...document.querySelectorAll('.play-events .play-event-band')].map(b => b.querySelector('.play-band').textContent + ':' + [...b.querySelectorAll('.play-event')].map(r => r.dataset.row + (r.querySelector('.play-event-at').textContent ? '@' + r.querySelector('.play-event-at').textContent : '')).join(',')).join('|'))
    if (await eventBands() !== 'Here:meet|Next:after|Nearby:rats@Cellar,bell@Old Chapel (H3)') fail('The events near the inn: ' + await eventBands())
    if ((await eventRows()).join('|') !== 'A stranger by the fire|Following the stranger|Rats in the cellar · at night|The bell tolls') fail('The event rows: ' + (await eventRows()).join('|'))
    // A Nearby event's place is shown whole beside its name (it once got a letter, "C…"): the name gives way first.
    const nearbyPlacesWhole = async layout => {
      await list('events')
      const cut = await js(() => [...document.querySelectorAll('.play-event-band-nearby .play-event')].map(r => { const at = r.querySelector('.play-event-at'); return { id: r.dataset.row, text: at.textContent, whole: !!at.textContent && at.scrollWidth <= at.clientWidth + 1 } }))
      if (!cut.length || cut.some(c => !c.whole)) fail(`A Nearby event's place is cut at ${layout}: ` + JSON.stringify(cut))
    }
    await nearbyPlacesWhole('1366')
    // The columns named once in a header row (labels stay out of the cells): the Lvl cell is the bare level and the difficulty dot.
    if (await js(() => [...document.querySelectorAll('.play-events .play-event-columns > span')].map(s => s.textContent).join('|')) !== '#|Event||Lvl||') fail('The Events header row: ' + await js(() => document.querySelector('.play-event-columns')?.textContent))
    await until(() => /^\d+$/.test(document.querySelector('.play-event[data-row="rats"] .play-encounter')?.textContent ?? ''), 'the rats\' encounter level')
    const ratsLevel = await js(() => { const c = document.querySelector('.play-event[data-row="rats"] .play-encounter'); return { text: c?.textContent, dot: !!c?.querySelector('.play-dot'), x: Math.round(c?.getBoundingClientRect().right ?? 0), head: Math.round(document.querySelector('.play-encounter-head').getBoundingClientRect().right) } })
    if (!/^\d+$/.test(ratsLevel.text) || !ratsLevel.dot || Math.abs(ratsLevel.x - ratsLevel.head) > 2) fail('The rats\' Lvl cell is not a bare level with its dot under the header: ' + JSON.stringify(ratsLevel))
    // Cast: the NPCs usually here, then the PCs; those the event open in Notes names join it (not every listed event's, nor
    // the place's notes'); why at the right, muted (its strongest reason only); the known-as name after the real one.
    const castRows = () => js(() => [...document.querySelectorAll('.play-cast-row .play-cast-name')].map(n => n.textContent.trim()))
    await list('cast')
    if ((await castRows()).join('|') !== 'Maud Callow|Brannoc (Brannoc\'s player)|Ilsa (Ilsa\'s player)|Vela (Vela\'s player)') fail('The cast before an event is open: ' + (await castRows()).join('|'))
    await list('events')
    await mouse('.play-event[data-row="' + await js(() => document.querySelector('.play-event').dataset.row) + '"]', 'click')
    await list('cast')
    await until(() => !!document.querySelector('.play-cast-npc[data-row="npc:spy"]'), 'the open event\'s stranger in the cast')
    if ((await castRows()).join('|') !== 'Maud Callow|Sefton Vane the hooded stranger|Brannoc (Brannoc\'s player)|Ilsa (Ilsa\'s player)|Vela (Vela\'s player)') fail('The cast: ' + (await castRows()).join('|'))
    if (await js(() => document.querySelector('.play-cast-npc[data-row="npc:spy"] .play-cast-why').textContent) !== 'Mentioned' || await js(() => document.querySelector('.play-cast-npc[data-row="npc:host"] .play-cast-why').textContent) !== '') fail('Why the stranger is in the cast: ' + await js(() => document.querySelector('.play-cast-npc[data-row="npc:spy"] .play-cast-why').textContent))
    // Closing the event: the stranger leaves the cast (opened again below).
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(() => !document.querySelector('.play-cast-npc[data-row="npc:spy"]'), 'the stranger gone with the event closed')
    // Nearby: the connection, the place inside, the linked place, the neighbours.
    await list('nearby')
    const nearby = () => js(() => [...document.querySelectorAll('.play-nearby-row')].map(r => r.dataset.row + ':' + [...r.classList].find(c => c.startsWith('play-nearby-') && c !== 'play-nearby-row')))
    if ((await nearby()).join() !== 'chapel:play-nearby-connection,cellar:play-nearby-inside,docks:play-nearby-map') fail('Nearby: ' + (await nearby()).join())
    // Row controls in fixed columns: every Nearby row's map pin at the same x.
    if (await js(() => new Set([...document.querySelectorAll('.play-nearby-row .play-move')].map(b => Math.round(b.getBoundingClientRect().left))).size) !== 1) fail('Nearby\'s map pins are not in one column')
    if (await noScroll()) fail('The dashboard scrolls at 1366×768: ' + await noScroll())
    await screenshot('out/dashboard-1366.png')
    await theme('dark')
    await sleep(300)
    await screenshot('out/dashboard-1366-dark.png')
    await theme('light')

    // ── Events: a click shows one in Notes (a preview: the next replaces it); Done, and Ctrl+Z puts it back ──
    await list('events')
    await mouse('.play-event[data-row="meet"]', 'click')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'A stranger by the fire', 'a click on an Events row showing it in Notes')
    // No pane in pane: the event shows as Notes itself, one title bar, in the one order every note has (2026-12-01): Back
    // at its left edge, the name, pop-out, its page, pin and Pinned (▾), then the event's own (its monitor, Done), its
    // level chip at the right (then its Where places, if any).
    const bars = await js(() => {
      const notes = document.querySelector('.play-notes')
      const headers = [...notes.querySelectorAll('.sb-header')].filter(h => !h.closest('.location-section-header') && !h.classList.contains('location-section-header'))
      const top = headers[0]
      const back = top?.querySelector('.play-notes-back')
      return { titleBars: headers.length, name: top?.querySelector('.story-event-name')?.textContent, top: top ? Math.round(top.getBoundingClientRect().top - notes.getBoundingClientRect().top) : -1,
        backAtLeft: !!back && back.getBoundingClientRect().left - top.getBoundingClientRect().left < 12 }
    })
    const eventOrder = await titleOrder('.play-notes .sb-header')
    if (bars.titleBars !== 1 || bars.name !== 'A stranger by the fire' || !/^play-notes-back,name,pane-popout,story-event-page,play-notes-pin,play-notes-pinned,story-event-show,story-event-done,level(,play-event-place)*$/.test(eventOrder) || bars.top > 2 || !bars.backAtLeft)
      fail('Notes showing an event is not one title bar in the notes\' order, Back at its left edge: ' + JSON.stringify(bars) + ' ' + eventOrder)
    await screenshot('out/dashboard-notes-event.png')
    // The Done checkbox is the row's own: it opens nothing.
    await click('.play-event[data-row="rats"] .play-done')
    await until(async () => (await window.api.entity.get('event', 'rats')).done === true, 'the rats done')
    await until(() => document.querySelector('.play-event[data-row="rats"]').classList.contains('done'), 'the rats row done')
    if (await js(() => document.querySelector('.play-notes-body')?.dataset.notes) !== 'event:meet') fail('The Done checkbox opened its event: ' + await js(() => document.querySelector('.play-notes-body')?.dataset.notes))
    await press('z', { ctrlKey: true })
    await until(async () => !(await window.api.entity.get('event', 'rats')).done, 'Ctrl+Z undoing Done')
    // A double click adds nothing to the click: still one entry (Esc: nothing open).
    await mouse0('.play-event[data-row="meet"]', 'dblclick')
    await sleep(200)
    if (await js(() => document.querySelector('.play-notes-body')?.dataset.notes) !== 'event:meet') fail('A double click on an Events row changed Notes')
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === '', 'Esc from the one preview: nothing open')
    // A link pushes (not a preview): the stranger's meeting, then Leads to, then Comes after back to it, so the meeting is
    // open twice, the second time by a link.
    await mouse('.play-event[data-row="meet"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:meet', 'the meeting in Notes again')
    await js(() => document.querySelector('.play-notes .story-event-link[data-id="after"] .story-event-go').click())
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'Following the stranger', 'Leads to showing the next event')
    await js(() => document.querySelector('.play-notes .story-event-link[data-id="meet"] .story-event-go').click())
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:meet', 'Comes after back to the meeting')
    // j/k with Events focused show the selected row in Notes (Enter too).
    await ensure('.play-events .play-panel-body'); await js(s => document.querySelector(s).focus(), '.play-events .play-panel-body')
    await keyOn('.play-events .play-panel-body', 'j')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'Following the stranger', 'j showing the next event (Next, after Here)')
    await keyOn('.play-events .play-panel-body', 'Enter')
    // Clicking through rows of every list (Events, Cast, Nearby, Party) replaces that preview each time: one entry.
    await mouse('.play-event[data-row="rats"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:rats', 'a click on another Events row')
    await mouse('.play-cast-npc[data-row="npc:host"]', 'click')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow', 'a click on a Cast row showing Maud in Notes')
    await mouse('.play-nearby-row[data-row="chapel"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'place:chapel', 'a click on a Nearby row showing the chapel in Notes')
    await mouse('.play-party-row[data-row="ilsa"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'pc:ilsa', 'a click on a Party row showing Ilsa in Notes')
    // Esc steps back past them all, to the meeting opened by its link.
    await press('Escape')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'A stranger by the fire', 'Esc back past the previews to the meeting')

    // ── Cast: rows are token, name and why (muted, at the right), no attitude, no icons (the reveal and speaking are the stage portraits') ──
    await list('cast')
    if (await js(() => document.querySelectorAll('.play-cast-row button').length)) fail('Cast rows have icon buttons: ' + await js(() => [...document.querySelectorAll('.play-cast-row button')].map(b => b.className).join()))
    if (await js(() => document.querySelectorAll('.play-cast-row .play-attitude').length)) fail('Cast rows still show attitudes')
    // A click shows the NPC's pane in Notes; the Cast list stays, the row selected; Esc in Notes goes back.
    await mouse('.play-cast-npc[data-row="npc:host"]', 'click')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow', "Maud's pane in Notes")
    if (!(await js(() => document.querySelector('.play-cast-npc[data-row="npc:host"]')?.getAttribute('aria-selected') === 'true' && !document.querySelector('.play-cast .npc-pane')))) fail('The Cast list is not shown with Maud selected')
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'A stranger by the fire', 'Esc in Notes back to the event')
    // A PC's row: its sheet in Notes (no sheet imported here), replacing Maud's preview (Enter on her selected row); Esc back to the event.
    await keyOn('.play-cast .play-panel-body', 'Enter')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow', 'Enter on the selected row showing Maud')
    await mouse('.play-cast-pc[data-row="pc:brannoc"]', 'click')
    await until(() => document.querySelector('.play-notes-body .play-pc .sb-name')?.textContent === 'Brannoc', "Brannoc's sheet in Notes")
    if (await js(() => document.querySelectorAll('.play-notes .sb-header').length) !== 1) fail('Notes showing a PC has more than one title bar')
    await screenshot('out/dashboard-notes-pc.png')
    await press('Escape')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'A stranger by the fire', 'Esc back past Brannoc\'s preview (it replaced Maud\'s) to the event')

    // ── Moving some PCs opens a tab for them, focused ──
    await list('nearby')
    await mouse('.play-nearby-row[data-row="chapel"]', 'contextmenu', { button: 2 })
    await until(() => !!document.querySelector('[role="menu"] button[aria-haspopup="menu"]'), 'the Move PCs menu')
    await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith('Move PCs')).click())
    await until(() => [...document.querySelectorAll('[role="menu"] button')].some(b => b.textContent.startsWith('Vela')), 'each PC in the submenu')
    await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith('Vela')).click())
    await until(() => document.querySelectorAll('.play-tab').length === 2, 'two tabs')
    if ((await tabs()).join('|') !== 'Brannoc, Ilsa · Tidewatch Inn (H1)|*Vela · Old Chapel (H3)') fail('The new tab is not focused, or names: ' + (await tabs()).join('|'))
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Old Chapel (H3)', 'the chapel in the focused tab')
    // Arriving at the chapel, where one event happens and is not done, opened it in the tab's Notes; Esc steps back from it.
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:bell', 'arriving at the chapel opening its one open event')
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === '', 'Esc back from the bell')
    // Its own lists (Cast by default: the list shown is each tab's own), its Nearby: Came from first.
    if (await shownList() !== 'cast') fail('The new tab does not show Cast first: ' + await shownList())
    await list('nearby')
    await until(() => document.querySelector('.play-nearby-row')?.dataset.row === 'inn' && document.querySelector('.play-nearby-row').classList.contains('play-nearby-came-from'), 'Came from first')
    if (!(await js(() => document.querySelector('.play-nearby-came-from').textContent.startsWith('Came from: Tidewatch Inn (H1)')))) fail('Came from: ' + await js(() => document.querySelector('.play-nearby-came-from').textContent))
    await screenshot('out/dashboard-split.png')
    // Ctrl+Tab and Ctrl+1 switch tabs.
    await press('Tab', { ctrlKey: true })
    await until(() => document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Brannoc'), 'Ctrl+Tab to the inn')
    await press('2', { ctrlKey: true })
    await until(() => document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Vela'), 'Ctrl+2 to the chapel')
    // Place folded is each tab's: z folds the chapel's; the inn's tab keeps its own; back on the chapel's, still folded.
    const placeFolded = () => js(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'false')
    await press('z')
    await until(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'false', 'z folding the chapel\'s Place')
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Tidewatch Inn (H1)', 'Ctrl+1 to the inn')
    if (await placeFolded()) fail('Folding the chapel\'s Place folded the inn\'s tab\'s too')
    await press('2', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Old Chapel (H3)', 'Ctrl+2 to the chapel again')
    if (!(await placeFolded())) fail('The chapel\'s tab forgot its Place folded')
    await press('z')
    await until(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'true', 'z unfolding it')

    // ── Pinned notes, shared by every tab; Alt+1-9; notes popped out into windows that stay on them ──
    const pinsSaved = () => js(async () => JSON.stringify(((await window.api.adventure.list())[0].play.pins ?? []).map(p => p.kind + ':' + p.id)))
    const notesShow = () => js(() => document.querySelector('.play-notes-body')?.dataset.notes)
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:meet', 'the stranger\'s event in the inn tab\'s Notes')
    await js(() => document.querySelector('.play-notes .play-notes-pin').click())
    await until(() => document.querySelector('.play-notes .play-notes-pin')?.getAttribute('aria-pressed') === 'true', 'the pin pressed')
    await mouse('.play-cast-npc[data-row="npc:host"]', 'click')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow' && document.querySelector('.play-notes .play-notes-pin')?.getAttribute('aria-pressed') === 'false', "Maud in Notes, not pinned")
    await js(() => document.querySelector('.play-notes .play-notes-pin').click())
    for (let i = 0; i < 50 && await pinsSaved() !== '["event:meet","npc:host"]'; i++) await sleep(100)
    if (await pinsSaved() !== '["event:meet","npc:host"]') fail('The pins are not saved with the adventure: ' + await pinsSaved())
    // The other tab: nothing open, the same pins in its Pinned menu; choosing one shows it.
    await press('2', { ctrlKey: true })
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === '' && document.querySelector('.play-notes .play-notes-pin')?.disabled, 'the chapel tab\'s Notes empty, the pin disabled')
    const pinMenu = () => js(() => [...document.querySelectorAll('[role="menu"][aria-label="Pinned"] .play-pin-item')].map(b => b.textContent))
    await js(() => document.querySelector('.play-notes .play-notes-pinned').click())
    await until(() => document.querySelectorAll('[role="menu"][aria-label="Pinned"] .play-pin-item').length === 2, 'the Pinned menu with two pins')
    if ((await pinMenu()).join('|') !== '1 · A stranger by the fireAlt+1|Maud CallowAlt+2') fail('The Pinned menu: ' + (await pinMenu()).join('|'))
    // Arriving opened the bell in its Notes: it is recently viewed there.
    if ((await js(() => [...document.querySelectorAll('[role="menu"] .play-recent-item')].map(b => b.textContent))).join('|') !== '4 · The bell tolls') fail('Recently viewed in the chapel tab: ' + await js(() => [...document.querySelectorAll('[role="menu"] .play-recent-item')].map(b => b.textContent).join('|')))
    await js(() => document.querySelectorAll('[role="menu"][aria-label="Pinned"] .play-pin-item')[1].click())
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow' && !document.querySelector('[role="menu"]'), 'Maud shown from the Pinned menu')
    // Alt+1: the first pin.
    await press('1', { altKey: true, code: 'Digit1' })
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:meet', 'Alt+1 showing the first pin')
    // The inn tab's menu: the same pins, then what it viewed recently (not the pinned, not the one shown).
    await press('1', { ctrlKey: true })
    await js(() => document.querySelector('.play-notes .play-notes-pinned').click())
    await until(() => document.querySelectorAll('[role="menu"][aria-label="Pinned"] .play-pin-item').length === 2, 'the inn tab\'s Pinned menu')
    const recentRows = await js(() => [...document.querySelectorAll('[role="menu"] .play-recent-item')].map(b => b.textContent))
    if (recentRows.join('|') !== 'Brannoc|Ilsa|Old Chapel (H3)|2 · Rats in the cellar|7 · Following the stranger') fail('Recently viewed in the inn tab: ' + recentRows.join('|'))
    // Delete in the menu unpins (the menu stays); pin it again.
    await keyOn('[role="menu"][aria-label="Pinned"] .play-pin-item', 'Delete')
    await until(() => document.querySelectorAll('[role="menu"][aria-label="Pinned"] .play-pin-item').length === 1, 'Delete unpinning in the menu')
    if (await pinsSaved() !== '["npc:host"]') fail('Unpinned, the pins: ' + await pinsSaved())
    await keyOn('[role="menu"][aria-label="Pinned"] .play-pin-item', 'Escape')
    await until(() => !document.querySelector('[role="menu"]'), 'the Pinned menu closed')
    await press('Escape')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:meet' && document.querySelector('.play-notes .play-notes-pin')?.getAttribute('aria-pressed') === 'false', 'Esc back to the event, unpinned')
    await js(() => document.querySelector('.play-notes .play-notes-pin').click())
    for (let i = 0; i < 50 && await pinsSaved() !== '["npc:host","event:meet"]'; i++) await sleep(100)
    if (await pinsSaved() !== '["npc:host","event:meet"]') fail('Pinned again: ' + await pinsSaved())
    await press('2', { ctrlKey: true })
    await until(() => document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Vela'), 'back to the chapel tab')
    // Two notes popped out (each its own window, staying on its note) while Notes shows a third.
    await press('2', { altKey: true, code: 'Digit2' })
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:meet', 'Alt+2 showing the second pin')
    const eventWin = await popped(() => js(() => document.querySelector('.play-notes .pane-popout').click()))
    await puntil(eventWin, () => document.querySelector('.play-note-window')?.dataset.note === 'event:meet' && document.querySelector('.story-event-name')?.textContent === 'A stranger by the fire', 'the event in its own window')
    await press('1', { altKey: true, code: 'Digit1' })
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'npc:host', 'Alt+1 showing Maud')
    const maudWin = await popped(() => js(() => document.querySelector('.play-notes .pane-popout').click()))
    await puntil(maudWin, () => document.querySelector('.play-note-window .npc-pane-name')?.textContent === 'Maud Callow', 'Maud in her own window')
    await mouse('.play-cast-npc[data-row="npc:priest"]', 'click')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Brother Ansel' && !document.querySelector('.play-notes.play-placeholder'), 'Brother Ansel in Notes, the panel still there')
    await sleep(300)
    if (!(await pjs(eventWin, () => document.querySelector('.play-note-window')?.dataset.note === 'event:meet'))) fail('The event\'s window followed Notes')
    if (!(await pjs(maudWin, () => document.querySelector('.play-note-window .npc-pane-name')?.textContent === 'Maud Callow'))) fail('Maud\'s window followed Notes')
    if (eventWin.getTitle() !== '1 · A stranger by the fire' || maudWin.getTitle() !== 'Maud Callow') fail('The note windows\' titles: ' + eventWin.getTitle() + ' | ' + maudWin.getTitle())
    await pshot(maudWin, 'out/dashboard-note-window.png')
    await screenshot('out/dashboard-pins.png')
    // Another page: the windows stay, on their notes.
    await nav('Locations')
    await until(() => !document.querySelector('.play-dashboard'), 'the Locations page')
    await sleep(400)
    if (eventWin.isDestroyed() || maudWin.isDestroyed()) fail('A note window closed on visiting another page')
    await puntil(maudWin, () => document.querySelector('.play-note-window .npc-pane-name')?.textContent === 'Maud Callow', 'Maud\'s window on another page')
    await puntil(eventWin, () => document.querySelector('.story-event-name')?.textContent === 'A stranger by the fire', 'the event\'s window on another page')
    await nav('Play')
    await until(() => !!document.querySelector('.play-notes'), 'Play again')
    eventWin.close()
    maudWin.close()
    await sleep(300)
    await press('2', { ctrlKey: true })
    await until(() => document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Vela'), 'the chapel tab, as before the pins')

    // ── The Player window per tab: each tab shows players its own place; switching tabs switches it ──
    const playerWindow = async () => {
      for (let i = 0; i < 50; i++) { const w = BrowserWindow.getAllWindows().find(x => x !== win && x.webContents.getURL().includes('player') && !x.webContents.isLoading()); if (w) return w; await sleep(100) }
      fail('No Player window')
    }
    // The Player window panel is a live miniature of it: its own components on the same player-safe state, at its size,
    // scaled down. What each shows, as structure and text (never pixels): the background, the scene, the stage's
    // inserts and plates, the map's pins and revealed areas, the fight's names.
    const viewOf = root => {
      if (!root) return null
      const bg = [...root.querySelectorAll('*')].map(e => getComputedStyle(e).backgroundImage).find(b => b.startsWith('url(')) ?? ''
      const scene = root.querySelector('.player-map-scene') ? 'map:' + root.querySelector('.player-map-scene').dataset.map : root.querySelector('.player-banner-scene') ? 'banner' : 'fight'
      return JSON.stringify({ bg: bg.length + ':' + bg.slice(0, 200), scene,
        inserts: [...root.querySelectorAll('.stage-insert:not(.leaving)')].map(i => [i.querySelector('.stage-plate').textContent, i.dataset.side, i.dataset.facing, !!i.dataset.flipped, i.classList.contains('speaking')].join()),
        plates: [...root.querySelectorAll('.stage-nameplate:not(.leaving)')].map(p => p.textContent + '@' + p.dataset.row),
        pins: [...root.querySelectorAll('.map-pin')].map(p => p.dataset.id + ':' + p.textContent),
        areas: root.querySelectorAll('.player-map-area').length,
        fight: scene === 'fight' ? root.textContent.slice(0, 400) : '' })
    }
    const playerView = async () => (await playerWindow()).webContents.executeJavaScript(`(${viewOf})(document.querySelector('.player-viewport'))`).catch(() => null)
    const miniView = () => wc.executeJavaScript(`(${viewOf})(document.querySelector('.play-player .play-mini'))`)
    const miniMatches = async what => {
      let a, b
      for (let i = 0; i < 60; i++) { [a, b] = [await playerView(), await miniView()]; if (a && a === b) return a; await sleep(100) }
      await screenshot('out/dashboard-smoke-failure.png')
      fail('The Player window panel\'s miniature does not show what the Player window does (' + what + '):\n  window: ' + a + '\n  miniature: ' + b)
    }
    // Where the dashboard shows (Play): its Player window panel too.
    const miniMatchesHere = async what => { if (await js(() => !!document.querySelector('.play-player .play-mini'))) await miniMatches(what) }
    // No pictures of the window are taken: the miniature draws it.
    let captures = 0
    const watchCaptures = w => { if (w.__counted) return; w.__counted = true; const take = w.webContents.capturePage.bind(w.webContents); w.webContents.capturePage = (...a) => { captures++; return take(...a) } }
    if (await js(() => typeof window.api.playerWindow.thumbnail !== 'undefined')) fail('The Player window still has a thumbnail call')
    const imageUrl = id => js(i => window.api.image.get(i), id)
    const [innUrl, chapelUrlBg] = [await imageUrl(innArt), await imageUrl(chapelArt)]
    // Its banner, never its name (a place's name may give away what is there, or be the DM's alone).
    const playerShows = async (url, name, what) => {
      const pw = await playerWindow()
      for (let i = 0; i < 60; i++) {
        const seen = await pw.webContents.executeJavaScript(`[[...document.querySelectorAll('*')].map(e => getComputedStyle(e).backgroundImage).find(b => b.startsWith('url(')) ?? '', !document.querySelector('h1') && !document.documentElement.outerHTML.includes(${JSON.stringify(name)})]`).catch(() => ['', false])
        if (seen[0].includes(url.slice(30, 90)) && seen[1]) { watchCaptures(pw); await miniMatchesHere(what); return }
        await sleep(100)
      }
      fail('The Player window does not show ' + what + ': ' + (await pw.webContents.executeJavaScript('document.body.innerText')).slice(0, 200))
    }
    // Every tab always shows its place's art: a fresh tab shows its banner without a click (the Player window opened
    // from its panel, which chooses nothing), and there is no control to turn it off.
    await js(() => document.querySelector('.play-player .play-player-show').click())
    await playerShows(chapelUrlBg, 'Old Chapel', 'the chapel for its tab, without a click')
    await until(() => document.querySelector('.play-player .play-player-what')?.textContent === 'Old Chapel (H3)', 'the Player window panel naming what the tab shows')
    if (await js(() => !!document.querySelector('.play-place-show, .location-show, .location-show-map'))) fail('A control still shows a place\'s banner on purpose (or turns it off)')
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Tidewatch Inn (H1)' && document.querySelector('.play-player .play-player-what')?.textContent === 'Tidewatch Inn (H1)', 'the inn tab, showing players its banner')
    await playerShows(innUrl, 'Tidewatch Inn', 'the inn for its tab, without a click')
    await press('2', { ctrlKey: true })
    await playerShows(chapelUrlBg, 'Old Chapel', 'the chapel again on switching to its tab')
    await press('1', { ctrlKey: true })
    await playerShows(innUrl, 'Tidewatch Inn', 'the inn again on switching back')
    // Each tab's state is saved with it.
    const tabStates = () => js(async () => JSON.stringify((await window.api.adventure.list())[0].play.tabs.map(t => [t.pcs.join('+'), t.player ?? null])))
    if (await tabStates() !== JSON.stringify([['brannoc+ilsa', null], ['vela', null]])) fail('The tabs\' Player window states are not saved with them: ' + await tabStates())
    await press('2', { ctrlKey: true })
    await until(() => document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Vela'), 'Ctrl+2 to the chapel again')

    // ── Start combat from a tab: only its group joins, with its place's banner behind the fight ──
    if (!(await js(() => document.querySelector('.play-place .location-encounter-name')?.textContent.includes('Bell guardians')))) fail('The chapel\'s encounter is not in its Place panel')
    await js(() => document.querySelector('.play-place .location-encounter-start').click())
    await until(() => !!document.querySelector('input') && document.body.innerText.includes('Roll Initiative'), 'the combat page')
    // A tab with PCs starts with its group without asking.
    if (await js(() => !!document.querySelector('.play-combat-pcs'))) fail('A tab with PCs asked which PCs join')
    await sleep(800)
    const player = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('player'))
    if (!player) fail('No Player window for the fight')
    // The combatants the DM window lists: Vela alone of the PCs (the troll and the priest besides).
    const mainText = () => js(() => document.querySelector('[class*="_main_"]').innerText)
    await until(() => /Vela/.test(document.querySelector('[class*="_main_"]').innerText) && /Moss Troll/.test(document.querySelector('[class*="_main_"]').innerText), 'Vela and the troll rolling initiative')
    await sleep(500)
    if (/Brannoc|Ilsa/.test(await mainText())) fail('Another group\'s PC joined the fight: ' + (await mainText()).slice(0, 300))
    const chapelUrl = await js(id => window.api.image.get(id), chapelArt)
    for (let i = 0; i < 50; i++) {
      const bg = await player.webContents.executeJavaScript(`[...document.querySelectorAll('*')].map(e => getComputedStyle(e).backgroundImage).find(b => b.startsWith('url('))`).catch(() => null)
      if (bg && bg.includes(chapelUrl.slice(30, 90))) break
      if (i === 49) fail('The fight\'s background is not the chapel\'s banner')
      await sleep(100)
    }
    const joined = await player.webContents.executeJavaScript(`document.body.innerText`)
    if (!joined.includes('Vela') || joined.includes('Brannoc') || joined.includes('Ilsa')) fail('Not only the chapel\'s group joined the fight: ' + joined.slice(0, 400))
    // Play during the fight: the Player window panel's miniature shows the fight as players see it, with no stage slots.
    await nav('Play')
    await until(() => !!document.querySelector('.play-player .play-mini'), 'the Player window panel during the fight')
    if (!JSON.parse(await miniMatches('the fight')).fight.includes('Vela')) fail('The miniature does not show the fight')
    if (await js(() => !!document.querySelector('.play-player .play-stage-preview'))) fail('Stage slots over the fight in the miniature')
    await screenshot('out/dashboard-miniature-combat.png')
    await js(() => window.api.combat.end())
    // The focused tab's state comes back (its title over its banner, not the fight's display).
    await playerShows(chapelUrlBg, 'Old Chapel', 'the chapel\'s tab again after the fight')
    await nav('Play')
    await until(() => document.querySelectorAll('.play-tab').length === 2 && document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Vela'), 'the tabs unchanged after the fight')

    // ── "Came from" moves them back: the tabs merge ──
    await click('.play-nearby-came-from .play-move')
    await until(() => document.querySelectorAll('.play-tab').length === 0 && document.querySelector('.play-solo')?.textContent.includes('Tidewatch Inn'), 'one tab again')
    if (await pcAt('vela') !== 'inn') fail('Vela is not back at the inn')
    // The chapel's tab closed: its Player window state went with it; the inn's stays, and the Player window shows it.
    await until(async () => JSON.stringify((await window.api.adventure.list())[0].play.tabs.map(t => t.player ?? null)) === JSON.stringify([null]), 'the closed tab\'s state gone')
    await playerShows(innUrl, 'Tidewatch Inn', 'the inn once the tabs merged')

    // ── The quick search pulls an event into the tab, and opens it ──
    await press('/')
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the quick search')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'ambush') })
    await until(() => document.querySelector('[role="option"]')?.dataset.id === 'play-event-ambush', 'the event first among the results')
    await js(() => document.querySelector('input[placeholder="Type a command or search..."]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await list('events')
    await until(() => !!document.querySelector('.play-event[data-row="ambush"] .play-pulled') && document.querySelector('.play-notes-body .story-event-name')?.textContent === 'Bandit ambush', 'the pulled event, open in Notes')
    // Its encounter's creatures join the cast.
    await list('cast')
    await until(() => [...document.querySelectorAll('.play-cast-creature')].some(r => r.textContent.includes('Gutter Knifer')), 'the ambush\'s creatures in the cast')
    // The NPCs its notes name join it too, as Mentioned, and stay while Notes shows something else (it is pulled in).
    await mouse('.play-cast-npc[data-row="npc:host"]', 'click')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow', 'Maud in Notes over the pulled event')
    if (await js(() => document.querySelector('.play-cast-npc[data-row="npc:spy"] .play-cast-why')?.textContent) !== 'Mentioned') fail('The pulled event\'s stranger is not in the cast as Mentioned: ' + await js(() => document.querySelector('.play-cast').innerText))
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'Bandit ambush', 'Esc back to the pulled event')

    // ── Theater inserts: the stage of the focused tab, from Cast (Shift+click, Shift+Enter), its keys, the Player window ──
    // Full-body art: a figure facing right (its nose on the right), each in its own colour; Vela's drawn facing left.
    const figure = (color, facesLeft) => js(async (c, left) => {
      const cv = document.createElement('canvas'); cv.width = 300; cv.height = 600; const g = cv.getContext('2d')
      g.fillStyle = c; g.beginPath(); g.arc(150, 110, 70, 0, 7); g.fill(); g.fillRect(85, 190, 130, 330); g.fillRect(95, 520, 40, 80); g.fillRect(165, 520, 40, 80)
      g.beginPath(); const s = left ? -1 : 1; g.moveTo(150 + s * 60, 95); g.lineTo(150 + s * 110, 120); g.lineTo(150 + s * 60, 135); g.fill()
      return window.api.image.saveData(cv.toDataURL('image/png').split(',')[1], 'png')
    }, color, facesLeft)
    const art = { host: await figure('#c9822e'), spy: await figure('#3a3f6b'), brannoc: await figure('#3b82f6'), ilsa: await figure('#2f9e44'), vela: await figure('#9c36b5', true), knifer: await figure('#8a2c1c') }
    await js(a => Promise.all([
      ...['host', 'spy'].map(id => window.api.entity.get('npc', id).then(n => window.api.entity.save('npc', { ...n, imageId: a[id], updatedAt: new Date().toISOString() }))),
      ...['brannoc', 'ilsa', 'vela'].map(id => window.api.entity.get('player-character', id).then(p => window.api.entity.save('player-character', { ...p, imageId: a[id], ...(id === 'vela' ? { facing: 'left' } : {}), updatedAt: new Date().toISOString() }))),
      window.api.annotation.save('monster9002', { imageId: a.knifer }),
    ]), art)
    const pw = await playerWindow()
    pw.setContentSize(1600, 900)
    await until(() => { const m = document.querySelector('.play-player .play-mini'); return m?.style.width === '1600px' && m.style.height === '900px' }, 'the miniature at the Player window\'s new size')
    const stageOf = () => js(async () => JSON.stringify((await window.api.adventure.list())[0].play.tabs[0].player?.stage ?? []))
    const onStage = () => pw.webContents.executeJavaScript(`JSON.stringify([...document.querySelectorAll('.stage-insert:not(.leaving)')].map(i => [i.querySelector('.stage-plate').textContent, i.dataset.facing, !!i.dataset.flipped, i.classList.contains('speaking')]))`).then(JSON.parse)
    const untilStage = async (want, what) => {
      for (let i = 0; i < 60; i++) { const now = (await onStage()).map(x => x[0]).join('|'); if (now === want) return; await sleep(100) }
      fail('The Player window\'s stage is not ' + want + ' (' + what + '): ' + JSON.stringify(await onStage()))
    }
    const waitNode = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await sleep(100) } fail('Timed out waiting for ' + what + ': ' + JSON.stringify(await onStage())) }
    const shiftClick = async sel => { await ensure(sel); return shiftClick0(sel) }
    const shiftClick0 = sel => js(s => { const el = document.querySelector(s); el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, shiftKey: true })); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true })) }, sel)
    // An insert's state on the Player window: entering, its slide's edge, its facing, its art's transform, turned (a flip class).
    const insertState = name => pw.webContents.executeJavaScript(`(() => { const i = [...document.querySelectorAll('.stage-insert')].find(x => x.querySelector('.stage-plate')?.textContent === ${JSON.stringify(name)}); const img = i?.querySelector('img'); return i && img ? [i.classList.contains('entering'), i.style.getPropertyValue('--from'), i.dataset.side, i.dataset.facing, getComputedStyle(img).transform, /turn/.test(i.className)].join() : '' })()`)
    const untilInsert = async name => { for (let i = 0; i < 60 && !(await insertState(name)); i++) await sleep(25); return insertState(name) }
    const flips = () => pw.webContents.executeJavaScript(`[...document.querySelectorAll('.stage-insert')].filter(i => /turn/.test(i.className)).map(i => i.querySelector('.stage-plate').textContent).join('|')`)
    // A double click on a Cast row puts them on stage (its first click showing them in Notes); again takes them off.
    const dblclick = async sel => { await ensure(sel); return js(s => { const el = document.querySelector(s); for (const d of [1, 2]) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: d })); el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 })) }, sel) }
    await dblclick('.play-cast-pc[data-row="pc:brannoc"]')
    await untilStage('Brannoc', 'a double click on his Cast row')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'pc:brannoc', 'the double click\'s first click showing Brannoc in Notes')
    await dblclick('.play-cast-pc[data-row="pc:brannoc"]')
    await untilStage('', 'a second double click on his Cast row')
    // Shift+click on Maud's row is a plain click (no modifier gestures): it shows her in Notes and stages no one.
    await shiftClick('.play-cast-npc[data-row="npc:host"]')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'npc:host', 'Shift+click showing Maud in Notes as a click does')
    await sleep(300)
    if ((await onStage()).length || await stageOf() !== '[]') fail('Shift+click on a Cast row staged someone: ' + await stageOf())
    // A double click puts her on stage (alone: the right side, in the middle); her token gets slot 1, the row no tint.
    await dblclick('.play-cast-npc[data-row="npc:host"]')
    // Mid-entry she already faces the way she walks in from the right: left, her art mirrored, no flip.
    if (await untilInsert('Maud Callow') !== 'true,110cqw,right,left,matrix(-1, 0, 0, 1, 0, 0),false') fail('Entering from the right, Maud does not already face left: ' + await insertState('Maud Callow'))
    await untilStage('Maud Callow', 'a double click on her Cast row')
    await until(() => document.querySelector('.play-cast-npc[data-row="npc:host"] .play-slot-no')?.textContent === '1', 'slot 1 on Maud\'s token')
    // Shift+Enter on the selected row (j/k in Cast): the stranger, on the side with fewer people (the left), his name
    // plate the known-as name; he walks in from the left facing right, as drawn.
    await click('.play-cast-npc[data-row="npc:spy"]')
    await keyOn('.play-cast .play-panel-body', 'Enter', { shiftKey: true })
    if (await untilInsert('the hooded stranger') !== 'true,-110cqw,left,right,none,false') fail('Entering from the left, he does not already face right: ' + await insertState('the hooded stranger'))
    await untilStage('the hooded stranger|Maud Callow', 'Shift+Enter')
    // No row tint: Maud's row (on stage) has the background Brannoc's (off stage, the same stripe) has.
    const bg = sel => js(s => getComputedStyle(document.querySelector(s)).backgroundColor, sel)
    if (await bg('.play-cast-npc[data-row="npc:host"]') !== await bg('.play-cast-pc[data-row="pc:brannoc"]')) fail('A row on stage is tinted')
    if (await pw.webContents.executeJavaScript('document.documentElement.outerHTML.includes("Sefton")')) fail('The real name reached the Player window before the reveal')
    // A creature with art, then the three PCs, each on the side with fewer people (a tie: the right), at its edge: six.
    const six = 'Vela|Brannoc|the hooded stranger|Maud Callow|Gutter Knifer|Ilsa'
    for (const [sel, now] of [['.play-cast-creature', 'the hooded stranger|Maud Callow|Gutter Knifer'], ['.play-cast-pc[data-row="pc:brannoc"]', 'Brannoc|the hooded stranger|Maud Callow|Gutter Knifer'],
      ['.play-cast-pc[data-row="pc:ilsa"]', 'Brannoc|the hooded stranger|Maud Callow|Gutter Knifer|Ilsa'], ['.play-cast-pc[data-row="pc:vela"]', six]]) {
      await dblclick(sel)
      await untilStage(now, sel + ' on stage')
    }
    if (await stageOf() !== JSON.stringify(['pc:vela', 'pc:brannoc', 'npc:spy', 'npc:host', 'creature:ambush-fight:0', 'pc:ilsa'])) fail('The tab\'s stage is not saved with it: ' + await stageOf())
    if (await js(() => document.querySelectorAll('.play-cast-row button').length)) fail('Cast rows on stage have icon buttons')
    // Three a side: each side fans out (neighbours overlap, the inner one over the outer), the middle stays open.
    await sleep(800)
    const boxes = await pw.webContents.executeJavaScript(`JSON.stringify([...document.querySelectorAll('.stage-insert:not(.leaving)')].map(i => { const r = i.getBoundingClientRect(); return [r.left, r.right, +i.style.zIndex] }))`).then(JSON.parse)
    if (!(boxes[1][0] < boxes[0][1] && boxes[5][0] < boxes[4][1] && boxes[1][2] > boxes[0][2] && boxes[4][2] > boxes[5][2] && boxes[2][1] < boxes[3][0])) fail('The two sides don\'t fan out with the middle open: ' + JSON.stringify(boxes))
    // The two groups face each other: the left side right, the right side left; mirrored (*) where that is not the art's
    // own way (Vela's is left). Nobody turned: each came in facing its way, and Maud kept hers moving to the right side.
    const facing = (await onStage()).map(([n, f, flipped]) => `${n}:${f}${flipped ? '*' : ''}`).join(' ')
    if (facing !== 'Vela:right* Brannoc:right the hooded stranger:right Maud Callow:left* Gutter Knifer:left* Ilsa:left*') fail('The two sides don\'t face each other: ' + facing)
    if (await flips()) fail('Someone turned on the way in: ' + await flips())
    await sleep(700)
    const playerShot = async path => {
      let f = null
      const on = (_e, _d, image) => { f = image }
      pw.webContents.on('paint', on); pw.webContents.invalidate()
      for (let i = 0; i < 50 && !f; i++) await sleep(100)
      pw.webContents.off('paint', on)
      if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG())
    }
    await playerShot('out/dashboard-stage-player-6.png')
    // The miniature shows the same six, plates and facing; each numbered slot stands on its portrait there.
    await miniMatches('six on stage')
    const misaligned = await js(() => {
      const minis = [...document.querySelectorAll('.play-player .play-mini .stage-insert:not(.leaving)')]
      return [...document.querySelectorAll('.play-player .play-insert')].map((slot, i) => {
        const a = slot.getBoundingClientRect(), b = minis[i]?.getBoundingClientRect()
        if (!b) return slot.dataset.who + ' has no portrait'
        const off = Math.max(Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2), Math.abs(a.bottom - b.bottom), Math.abs(a.width - b.width), Math.abs(a.height - b.height))
        return off > 1.5 ? `${slot.dataset.who} off by ${off.toFixed(1)}px` : ''
      }).filter(Boolean).join('; ')
    })
    if (misaligned) fail('The stage\'s slots don\'t line up with the miniature\'s portraits: ' + misaligned)
    await screenshot('out/dashboard-miniature-stage.png')
    // 3 makes the stranger speak (he comes forward, the others dim); 3 again: nobody.
    await press('3')
    await waitNode(async () => (await onStage()).map(x => x[3]).join() === 'false,false,true,false,false,false', 'the stranger speaking')
    await until(() => document.querySelector('.play-insert[data-who="npc:spy"]')?.classList.contains('speaking'), 'his portrait speaking in the preview')
    await miniMatches('the stranger speaking')
    await sleep(500)
    await playerShot('out/dashboard-stage-player-speaking.png')
    await screenshot('out/dashboard-stage.png')
    await press('3')
    await waitNode(async () => !(await onStage()).some(x => x[3]), 'nobody speaking')
    // Shift+4 (the physical key: "$") takes Maud off: she turns to the right edge she leaves by, then slides out; the
    // others on her side keep facing left.
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '$', code: 'Digit4', shiftKey: true, bubbles: true, cancelable: true })))
    const leaving = () => pw.webContents.executeJavaScript(`(() => { const i = document.querySelector('.stage-insert.leaving'); return i ? [i.querySelector('.stage-plate').textContent, i.dataset.facing, i.classList.contains('turning'), i.style.getPropertyValue('--from')].join() : '' })()`)
    for (let i = 0; i < 40 && !(await leaving()); i++) await sleep(25)
    if (await leaving() !== 'Maud Callow,right,true,110cqw') fail('Leaving by the right, Maud does not turn to face right: ' + await leaving())
    await untilStage('Vela|Brannoc|the hooded stranger|Gutter Knifer|Ilsa', 'Shift+4')
    if ((await onStage()).slice(3).map(x => x[1]).join() !== 'left,left') fail('Her side turned as she left: ' + JSON.stringify(await onStage()))
    // Ctrl+Z puts her back, on her side.
    await press('z', { ctrlKey: true })
    await untilStage(six, 'Ctrl+Z after Shift+4')
    // Dragging a portrait in the Player window panel across the middle moves it to the other side: Vela to the right
    // end; she turns to face left (her art's own way).
    const drag = await js(() => { const p = document.querySelector('.play-stage-preview').getBoundingClientRect(), a = document.querySelector('.play-insert[data-slot="1"]').getBoundingClientRect(); return { x: a.left + a.width / 2, y: a.top + a.height / 2, to: p.right - 2 } })
    await js(d => document.querySelector('.play-insert[data-slot="1"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: d.x, clientY: d.y, pointerId: 1 })), drag)
    await sleep(150)
    await js(d => window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: d.to, clientY: d.y, pointerId: 1 })), drag)
    await sleep(150)
    if (!(await js(() => !!document.querySelector('.play-stage-drop')))) fail('No drop line while dragging a portrait')
    await js(d => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: d.to, clientY: d.y, pointerId: 1 })), drag)
    const moved6 = 'Brannoc|the hooded stranger|Maud Callow|Gutter Knifer|Ilsa|Vela'
    await untilStage(moved6, 'dragging Vela across the middle to the right end')
    await until(() => document.querySelector('.play-cast-pc[data-row="pc:vela"] .play-slot-no')?.textContent === '6' && document.querySelector('.play-insert[data-who="pc:vela"]')?.dataset.side === 'right', 'Vela\'s badge now 6, on the right in the preview')
    // Once the turn (through edge-on) is over, she stands as drawn.
    await waitNode(async () => await insertState('Vela') === 'false,110cqw,right,left,none,true', 'Vela turned to face left on the right side: ' + await insertState('Vela'))
    // The click that follows a drag's release is the drag's: nobody speaks.
    await js(() => document.querySelector('.play-insert[data-who="pc:vela"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))
    await sleep(700)
    if ((await onStage()).some(x => x[3])) fail('A drag counted as a click: ' + JSON.stringify(await onStage()))
    // A click on a portrait in the preview makes it speak (on the Player window); again: nobody.
    const preview = (who, type, opts = {}) => js(async (w, t, o) => {
      const el = document.querySelector(`.play-insert[data-who="${w}"]`), r = el.getBoundingClientRect(), at = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, ...o }
      el.dispatchEvent(new PointerEvent('pointerdown', { ...at, button: 0, pointerId: 1 }))
      // The release once the press has taken (its listeners are on the window from then on).
      await new Promise(r => setTimeout(r, 50))
      window.dispatchEvent(new PointerEvent('pointerup', { ...at, button: 0, pointerId: 1 }))
      if (t === 'dblclick') { el.dispatchEvent(new MouseEvent('click', { ...at, detail: 1 })); el.dispatchEvent(new MouseEvent('click', { ...at, detail: 2 })); el.dispatchEvent(new MouseEvent('dblclick', { ...at, detail: 2 })) }
      else el.dispatchEvent(new MouseEvent('click', { ...at, detail: 1 }))
    }, who, type, opts)
    await preview('npc:host', 'click')
    await waitNode(async () => (await onStage()).map(x => x[3]).join() === 'false,false,true,false,false,false', 'Maud speaking after a click on her portrait')
    await until(() => document.querySelector('.play-insert[data-who="npc:host"]')?.classList.contains('speaking'), 'her portrait speaking in the preview')
    await preview('npc:host', 'click')
    await waitNode(async () => !(await onStage()).some(x => x[3]), 'nobody speaking after a second click')
    // Shift+click is nothing special: a click (she speaks; again: nobody).
    await preview('npc:host', 'click', { shiftKey: true })
    await waitNode(async () => (await onStage()).map(x => x[3]).join() === 'false,false,true,false,false,false', 'Maud speaking after a Shift+click on her portrait')
    await preview('npc:host', 'click', { shiftKey: true })
    await waitNode(async () => !(await onStage()).some(x => x[3]), 'nobody speaking after a second Shift+click')
    // A double click takes her off (as in Cast), nobody speaking; Ctrl+Z puts her back.
    await preview('npc:host', 'dblclick')
    await untilStage('Brannoc|the hooded stranger|Gutter Knifer|Ilsa|Vela', 'a double click on a portrait')
    await sleep(500)
    if ((await onStage()).some(x => x[3])) fail('A double click on a portrait made someone speak: ' + JSON.stringify(await onStage()))
    await press('z', { ctrlKey: true })
    await untilStage(moved6, 'Ctrl+Z after a double click on a portrait')
    // Open in a portrait's menu shows her pane in Notes; the creature's its stat block. Esc steps back.
    const openFromMenu = async who => {
      await js(w => { const el = document.querySelector(`.play-insert[data-who="${w}"]`), r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })) }, who)
      await until(() => !!document.querySelector('[role="menu"]'), 'the portrait menu')
      await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.trim().startsWith('Open')).click())
      await until(() => !document.querySelector('[role="menu"]'), 'the portrait menu closed')
    }
    await openFromMenu('npc:host')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow', "Maud's pane in Notes from the preview")
    await openFromMenu('creature:ambush-fight:0')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'creature:ambush-fight:0' && document.querySelector('.play-notes-body .play-creature')?.textContent.includes('Gutter Knifer'), "the knifer's stat block in Notes")
    if (await js(() => document.querySelector('.play-notes .play-notes-stage')?.getAttribute('aria-pressed')) !== 'true') fail('The creature in Notes has no pressed stage toggle')
    if (await js(() => [...document.querySelectorAll('.play-notes .sb-header')].length !== 1 || !document.querySelector('.play-notes .sb-header .play-notes-pin'))) fail('Notes showing a creature is not one title bar with the Notes icons')
    { const order = await titleOrder('.play-notes .sb-header'); if (order !== 'play-notes-back,name,pane-popout,play-creature-page,play-notes-pin,play-notes-pinned,play-notes-stage') fail('The creature note\'s title bar is not in the notes\' order: ' + order) }
    if (await js(() => document.querySelector('.play-notes .play-notes-stage').title) !== 'On stage (click: off)') fail('The creature\'s stage toggle tooltip is wrong')
    await screenshot('out/dashboard-notes-creature.png')
    await sleep(500)
    if ((await onStage()).some(x => x[3])) fail('A double click made someone speak: ' + JSON.stringify(await onStage()))
    await press('Escape')
    await until(() => document.querySelector('.play-notes-body .npc-pane-name')?.textContent === 'Maud Callow', 'Esc back to Maud in Notes')
    // The reveal is the stage's: his portrait's menu (Speaking, the sides, Name hidden checked, Open, Off stage); Name
    // hidden reveals it, his plate then says his name; again hides it; Ctrl+Z undoes a reveal.
    const portraitMenu = async who => {
      await js(w => { const el = document.querySelector(`.play-insert[data-who="${w}"]`), r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })) }, who)
      await until(() => !!document.querySelector('[role="menu"]'), 'the portrait menu')
      return js(() => [...document.querySelectorAll('[role="menu"] button')].map(b => b.textContent.trim() + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join('|'))
    }
    const pickItem = label => js(l => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.trim().startsWith(l)).click(), label)
    const spyMenu = await portraitMenu('npc:spy')
    if (!/^Speaking[^|]*\|Stage left\*?\|Stage right\*?\|Name hidden\*\|Open[^|]*\|Off stage/.test(spyMenu)) fail('His portrait\'s menu: ' + spyMenu)
    await screenshot('out/dashboard-portrait-menu.png')
    await pickItem('Name hidden')
    await untilStage('Brannoc|Sefton Vane|Maud Callow|Gutter Knifer|Ilsa|Vela', 'the revealed name on his plate')
    if (!/Name hidden(\||$)/.test(await portraitMenu('npc:spy'))) fail('Name hidden still checked once revealed')
    await pickItem('Name hidden')
    await untilStage(moved6, 'Name hidden again from his portrait\'s menu')
    if (/Name hidden/.test(await portraitMenu('pc:brannoc'))) fail('A PC\'s portrait offers Name hidden')
    await keyOn('[role="menu"]', 'Escape'); await until(() => !document.querySelector('[role="menu"]'), 'the menu closed')
    await portraitMenu('npc:spy')
    await pickItem('Name hidden')
    await untilStage('Brannoc|Sefton Vane|Maud Callow|Gutter Knifer|Ilsa|Vela', 'revealed again')
    await press('z', { ctrlKey: true })
    await untilStage(moved6, 'Ctrl+Z hiding his name again')
    // Combat hides the stage; End combat brings it back.
    await js(() => window.api.combat.init('ambush-fight', { pcIds: ['brannoc', 'ilsa', 'vela'], placeId: 'inn' }))
    await waitNode(async () => !(await onStage()).length && await pw.webContents.executeJavaScript('!document.querySelector(".stage")'), 'the stage gone in combat')
    await js(() => window.api.combat.end())
    await untilStage(moved6, 'the stage back after the fight')
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place'), 'Play again')
    // x clears it (Clear stage is the title bar's icon); Ctrl+Z puts it back; Clear stage clears it.
    await press('x')
    await untilStage('', 'x clearing the stage')
    await until(() => document.querySelector('.play-clear-stage')?.disabled === true && !document.querySelector('.play-stage-foot'), 'Clear stage disabled (an icon in the title bar, no footer)')
    await press('z', { ctrlKey: true })
    await untilStage(moved6, 'Ctrl+Z after x')
    await js(() => document.querySelector('.play-clear-stage').click())
    await untilStage('', 'Clear stage')
    // Four stand side by side, two a side: boxes overlapping by at most STAGE_OVERLAP (0.18) of the narrower (the art is mostly
    // transparent round the figure).
    for (const [row, now] of [['.play-cast-npc[data-row="npc:host"]', 'Maud Callow'], ['.play-cast-npc[data-row="npc:spy"]', 'the hooded stranger|Maud Callow'],
      ['.play-cast-pc[data-row="pc:brannoc"]', 'the hooded stranger|Maud Callow|Brannoc'], ['.play-cast-pc[data-row="pc:vela"]', 'Vela|the hooded stranger|Maud Callow|Brannoc']]) {
      await dblclick(row)
      await untilStage(now, row + ' on stage')
    }
    await sleep(800)
    const four = await pw.webContents.executeJavaScript(`JSON.stringify([...document.querySelectorAll('.stage-insert:not(.leaving)')].map(i => { const r = i.getBoundingClientRect(); return [r.left, r.right] }))`).then(JSON.parse)
    if (four.some((b, i) => i && four[i - 1][1] - b[0] > 0.18 * Math.min(b[1] - b[0], four[i - 1][1] - four[i - 1][0]) + 0.5)) fail('Four on stage overlap: ' + JSON.stringify(four))
    await sleep(700)
    await playerShot('out/dashboard-stage-player-4.png')
    // A Cast row's menu: Stage left / Stage right (the side it stands on checked), Off stage while on it.
    const rowMenu = async sel => { await mouse(sel, 'contextmenu', { button: 2 }); await until(() => !!document.querySelector('[role="menu"]'), 'the stage menu'); return js(() => [...document.querySelectorAll('[role="menu"] button')].map(b => b.textContent.trim() + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join('|')) }
    const pick = label => js(l => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.trim().startsWith(l)).click(), label)
    const maudMenu = await rowMenu('.play-cast-npc[data-row="npc:host"]')
    // Then her state (play): Move to…, With the party.
    if (!/^Open[^|]*\|Stage left\|Stage right\*\|Off stage[^|]*\|Move to…\|With the party$/.test(maudMenu)) fail('Maud\'s stage menu: ' + maudMenu)
    await pick('Stage left')
    await untilStage('Maud Callow|Vela|the hooded stranger|Brannoc', 'Stage left moving Maud to the left edge')
    await waitNode(async () => (await onStage())[0][1] === 'right', 'Maud facing right on the left side')
    if (!/^Open[^|]*\|Stage left\|Stage right$/.test(await rowMenu('.play-cast-pc[data-row="pc:ilsa"]'))) fail('Ilsa\'s stage menu (off stage)')
    await pick('Stage right')
    await untilStage('Maud Callow|Vela|the hooded stranger|Brannoc|Ilsa', 'Stage right putting Ilsa at the right edge')
    if (await insertState('Ilsa') !== 'true,110cqw,right,left,matrix(-1, 0, 0, 1, 0, 0),false') fail('Ilsa did not walk in from the right facing left: ' + await insertState('Ilsa'))
    await rowMenu('.play-cast-npc[data-row="npc:host"]')
    await pick('Off stage')
    await untilStage('Vela|the hooded stranger|Brannoc|Ilsa', 'Off stage')
    await js(() => document.querySelector('.play-clear-stage').click())
    await untilStage('', 'Clear stage again')
    // The search's place inside this tab's (the cellar, in the inn): Enter opens it for reference; nobody moves, no tab opens.
    await press('/')
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the quick search again')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'cellar') })
    await until(() => document.querySelector('[role="option"]')?.dataset.id === 'play-place-cellar', 'the place first')
    await js(() => document.querySelector('input[placeholder="Type a command or search..."]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await until(() => document.querySelector('.play-notes-body .location-summary-name')?.textContent === 'Cellar', 'the cellar in Notes')
    if (await js(() => document.querySelectorAll('.play-tab').length)) fail('A place inside this tab\'s opened a tab of its own')
    if (await pcAt('brannoc') !== 'inn') fail('Opening a place for reference moved the PCs')
    // × lets the pulled event go.
    await click('.play-event[data-row="ambush"] .play-let-go')
    await until(() => !document.querySelector('.play-event[data-row="ambush"]'), 'the pulled event let go')
    // Let go, with Notes on the docks: the stranger it named leaves the cast.
    await list('cast')
    await until(() => !document.querySelector('.play-cast-npc[data-row="npc:spy"]'), 'the stranger gone with the pulled event')
    await screenshot('out/dashboard-notes-place.png')
    // An NPC added from the search: in the cast, its long name whole at 1366×768; its row's menu removes it, as Del does.
    const addClerk = async () => {
      await press('/')
      await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the quick search for the clerk')
      await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'Wilhelmina') })
      await until(() => document.querySelector('[role="option"]')?.dataset.id === 'play-npc-clerk', 'the clerk first in the search: ' + await js(() => document.querySelector('[role="option"]')?.dataset.id))
      await js(() => document.querySelector('input[placeholder="Type a command or search..."]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
      await until(() => !!document.querySelector('.play-cast-npc[data-row="npc:clerk"]'), 'the clerk in the cast')
    }
    await addClerk()
    const clerkName = await js(() => { const n = document.querySelector('.play-cast-npc[data-row="npc:clerk"] .play-cast-name'); return { text: n.textContent.trim(), cut: n.scrollWidth > n.clientWidth + 1 } })
    if (clerkName.cut || clerkName.text !== 'Wilhelmina Ashcombe-Throckmorton') fail('The long name is cut short in Cast: ' + JSON.stringify(clerkName))
    await screenshot('out/dashboard-cast-long-name.png')
    const clerkMenu = await rowMenu('.play-cast-npc[data-row="npc:clerk"]')
    if (!/^Open[^|]*\|Stage left\|Stage right\|Move to…\|With the party\|Remove from cast/.test(clerkMenu)) fail('The added NPC\'s menu: ' + clerkMenu)
    await pick('Remove from cast')
    await until(() => !document.querySelector('.play-cast-npc[data-row="npc:clerk"]'), 'the clerk removed from the cast')
    if (/Remove from cast/.test(await rowMenu('.play-cast-npc[data-row="npc:host"]'))) fail('Maud (here, not added) can be removed from the cast')
    await keyOn('[role="menu"]', 'Escape'); await until(() => !document.querySelector('[role="menu"]'), 'the menu closed')
    await addClerk()
    await click('.play-cast-npc[data-row="npc:clerk"]')
    await ensure('.play-cast .play-panel-body'); await js(s => document.querySelector(s).focus(), '.play-cast .play-panel-body')
    await keyOn('.play-cast .play-panel-body', 'Delete')
    await until(() => !document.querySelector('.play-cast-npc[data-row="npc:clerk"]'), 'Del removing the clerk from the cast')

    // ── One reading column: Place on top sized to its content (at most 40%), Notes under it filling the rest; with
    // nothing in Notes, Place takes the column; Place folded by a click on its title bar or z, only the boundary moving;
    // the right column wider with the width (a third at 1366, two fifths at 1920); never a page scroll ──
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Tidewatch Inn (H1)', 'the inn\'s tab for the layout')
    const geo = () => js(() => {
      const r = sel => { const b = document.querySelector(sel)?.getBoundingClientRect(); return b && { top: b.top, bottom: b.bottom, left: b.left, width: b.width, height: b.height } }
      const body = document.querySelector('.play-place .play-panel-body')
      return { main: r('.play-main'), place: r('.play-slot-place'), notes: r('.play-slot-notes'), placeBar: r('.play-place > .sb-header'),
        notesBar: r('.play-slot-notes .sb-header'), side: r('.play-side'), grid: r('.play-grid'), gap: parseFloat(getComputedStyle(document.querySelector('.play-main')).rowGap),
        scrolls: !!body && body.offsetParent !== null && body.scrollHeight > body.clientHeight + 1 }
    })
    const near = (a, b, d = 3) => Math.abs(a - b) <= d
    const oneColumn = g => near(g.place.left, g.main.left, 1) && near(g.notes.left, g.main.left, 1) && near(g.place.width, g.main.width, 1) && near(g.notes.width, g.main.width, 1) && g.notes.top >= g.place.bottom - 1
    const notesShows = async note => {
      if (note) { await list('events'); await mouse(`.play-event[data-row="${note}"]`, 'click'); await until(n => document.querySelector('.play-notes-body')?.dataset.notes === 'event:' + n, 'the ' + note + ' event in Notes', note); return }
      for (let i = 0; i < 30 && await js(() => !!document.querySelector('.play-notes-body')?.dataset.notes); i++) await keyOn('.play-notes .play-panel-body', 'Escape')
      await until(() => document.querySelector('.play-notes-body')?.dataset.notes === '', 'nothing in Notes')
    }
    const innSaved = await js(() => window.api.entity.get('location', 'inn'))
    const describe = text => js(async t => { const l = await window.api.entity.get('location', 'inn'); await window.api.entity.save('location', { ...l, description: t, updatedAt: new Date().toISOString() }) }, text)
    const LONG = Array.from({ length: 24 }, (_, i) => `Paragraph ${i + 1}: the common room smells of brine and pipe smoke; fishermen argue over the price of eels while the fire spits.`).join('\n\n')
    // Each size: one column; the Place sizes (short, none, long), nothing in Notes, folding by click and by z.
    const sizes = [['1366', 1366, 768, false], ['1366-rail', 1366, 768, true], ['1920', 1920, 1080, false]]
    for (const [name, w, h, rail] of sizes) {
      win.setContentSize(w, h)
      if (rail) await press('b', { ctrlKey: true })
      await sleep(400)
      await notesShows('meet')
      let g = await geo()
      if (!oneColumn(g)) fail(`Place and Notes are not one column at ${name}: ` + JSON.stringify(g))
      if (await noScroll()) fail(`The dashboard scrolls at ${name}: ` + await noScroll())
      // The right column: about a third of the dashboard at 1366, two fifths at 1920.
      const share = g.side.width / g.grid.width
      const [lo, hi] = w === 1920 ? [0.35, 0.42] : rail ? [0.31, 0.38] : [0.30, 0.36]
      if (share < lo || share > hi) fail(`The right column is ${Math.round(share * 100)}% of the dashboard at ${name} (want ${lo * 100}-${hi * 100}%): ${Math.round(g.side.width)}px of ${Math.round(g.grid.width)}px`)
      // Party: its heading and every row's numbers on one line, the heading whole.
      await list('party')
      const party = await js(() => {
        const tops = el => new Set([...el.children].filter(c => !c.classList.contains('play-party-conditions') && !c.classList.contains('play-party-token')).map(c => Math.round(c.getBoundingClientRect().top))).size
        const head = document.querySelector('.play-party-columns'), ch = head.querySelector('.play-party-character')
        return { head: tops(head), whole: ch.scrollWidth <= ch.clientWidth + 1, rows: [...document.querySelectorAll('.play-party-row')].map(tops), names: [...document.querySelectorAll('.play-party-name-text')].every(n => n.scrollWidth <= n.clientWidth + 1) }
      })
      if (party.head !== 1 || !party.whole || party.rows.some(n => n !== 1) || !party.names) fail(`The Party list does not fit on one line at ${name}: ` + JSON.stringify(party))
      await nearbyPlacesWhole(name)
      await list('cast')
      // A short description: Place as tall as its content, under 40%, not scrolling.
      if (g.scrolls || g.place.height > g.main.height * 0.4 - 4) fail(`Place with a short description is not sized to its content at ${name}: ` + JSON.stringify(g))
      const short = g.place.height
      await screenshot(`out/dashboard-column-${name}.png`)
      // No description: it shrinks to its title bar and its facts (the empty description not shown on Play).
      await describe('')
      await until(() => !!document.querySelector('.play-place') && !document.querySelector('.play-place .play-place-notes'), 'the inn without a description')
      g = await geo()
      if (!(g.place.height < short) || g.place.height > 66 || g.scrolls) fail(`Place without a description did not shrink to its minimum (title bar and facts) at ${name}: ${short} → ` + JSON.stringify(g))
      await screenshot(`out/dashboard-no-description-${name}.png`)
      if (name !== '1366-rail') { await theme('dark'); await sleep(300); await screenshot(`out/dashboard-no-description-${name}-dark.png`); await theme('light') }
      // A long description: capped at 40% of the column, scrolling inside.
      await describe(LONG)
      await until(() => document.querySelector('.play-place .play-place-notes')?.textContent.includes('Paragraph 24'), 'the inn\'s long description')
      g = await geo()
      if (!near(g.place.height, g.main.height * 0.4, 3) || !g.scrolls) fail(`Place with a long description is not capped at 40% at ${name}: ` + JSON.stringify(g))
      if (await noScroll()) fail(`The dashboard scrolls with a long description at ${name}: ` + await noScroll())
      await screenshot(`out/dashboard-long-description-${name}.png`)
      if (name !== '1366-rail') { await theme('dark'); await sleep(300); await screenshot(`out/dashboard-long-description-${name}-dark.png`); await theme('light') }
      // Folded by a click on its title bar (not on its icons): its title bar alone, where it was; Notes takes the rest.
      const barTop = g.placeBar.top
      // (twice: its map, then its art again)
      await js(() => document.querySelector('.play-place .play-place-show-map').click())
      await sleep(150)
      await js(() => document.querySelector('.play-place .play-place-show-map').click())
      await sleep(150)
      if (await placeFolded()) fail('A click on a Place icon folded it')
      await js(() => document.querySelector('.play-place > .sb-header .play-panel-title').click())
      await until(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'false', 'a click on its title bar folding Place')
      g = await geo()
      if (!near(g.place.height, g.placeBar.height, 2) || !near(g.placeBar.top, barTop, 1) || !near(g.notes.bottom, g.main.bottom, 1) || !near(g.notes.top, g.place.bottom + g.gap, 2)) fail(`Folded Place is not its title bar alone, Notes the rest, at ${name}: ` + JSON.stringify(g))
      await screenshot(`out/dashboard-folded-${name}.png`)
      if (name !== '1366-rail') { await theme('dark'); await sleep(300); await screenshot(`out/dashboard-folded-${name}-dark.png`); await theme('light') }
      // z unfolds it, the title bar staying put.
      await press('z')
      await until(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'true', 'z unfolding Place')
      g = await geo()
      if (!near(g.placeBar.top, barTop, 1) || !near(g.place.height, g.main.height * 0.4, 3)) fail(`Unfolding moved Place's title bar or lost its size at ${name}: ` + JSON.stringify(g))
      // Nothing in Notes: Place keeps its content's size, Notes fills the rest and says Nothing open in its body.
      await describe(innSaved.description)
      await until(() => document.querySelector('.play-place .play-place-notes')?.textContent.includes('warm common room'), 'the inn\'s description back')
      await notesShows(null)
      g = await geo()
      if (!near(g.notes.bottom, g.main.bottom, 1) || !near(g.place.bottom + g.gap, g.notes.top, 2) || g.place.height > g.main.height * 0.4 + 2 || g.notes.height < g.main.height * 0.5) fail(`With nothing in Notes, Notes does not fill the rest at ${name}: ` + JSON.stringify(g))
      if (!(await js(() => document.querySelector('.play-notes .play-empty')?.offsetParent !== null && document.querySelector('.play-notes .play-empty').textContent === 'Nothing open'))) fail('The empty Notes body does not say Nothing open')
      await screenshot(`out/dashboard-notes-empty-${name}.png`)
      // Folded with nothing in Notes: Notes takes the rest and says so in its body.
      await press('z')
      await until(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'false', 'z folding Place with nothing in Notes')
      g = await geo()
      if (!near(g.notes.bottom, g.main.bottom, 1) || !near(g.place.height, g.placeBar.height, 2) || !(await js(() => document.querySelector('.play-notes .play-empty')?.offsetParent !== null))) fail(`Folded with nothing in Notes at ${name}: ` + JSON.stringify(g))
      await press('z')
      await until(() => document.querySelector('.play-place')?.getAttribute('aria-expanded') === 'true', 'z unfolding Place again')
      if (rail) { await press('b', { ctrlKey: true }); await sleep(300) }
    }
    await theme('dark')
    await sleep(300)
    await screenshot('out/dashboard-1920-dark.png')
    await theme('light')
    win.setContentSize(1366, 768)
    await sleep(300)

    // ── Place exactly as tall as its content whatever it ends in (a list, a heading; an encounter section after it), also
    // when it only just fits under 40% after being capped: its scrollbar, staying on, narrowed the text by a line's worth
    // of wrapping, so Place, sized to the text as it wraps without one, scrolled by about a line (2026-12-01) ──
    {
      await notesShows('meet')
      await js(e => window.api.entity.save('encounter', e), { id: 'inn-sizing', name: 'Dockhands', tags: [], creatures: [{ compendiumId: 'monster9003', count: 1 }], locationId: 'inn', createdAt: now, updatedAt: now })
      const para = i => `Paragraph ${i}: tar barrels line the wall, a ship's bell hangs over the bar, and the landlord counts coins under a lamp that swings with every gust off the water.`
      // Wrapped lines of every length, so a few pixels less width wraps some line a line longer.
      const items = '- a rope ladder down to the jetty, slick with weed and creaking under anyone heavier than a child\n- a locked sea chest under the stairs, its brass corners green with age and its lid scored by knives\n- the cellar trapdoor, chained shut since the last flood, though the chain is new and the padlock oiled\n- a gull nesting in the rafters, which screams at anyone who goes near the strongbox behind the bar\n- a notice board of ships wanted and crews needed, half its notices torn down by a careful hand'
      const endings = {
        list: [para(1), items].join('\n\n'),
        heading: [para(1), items, '### Development'].join('\n\n'),
      }
      const measure = () => js(() => {
        const sec = document.querySelector('.play-place'), body = sec.querySelector('.play-panel-body'), bar = sec.querySelector('.sb-header')
        return { main: document.querySelector('.play-main').getBoundingClientRect().height, sec: sec.getBoundingClientRect().height, bar: bar.getBoundingClientRect().height, sh: body.scrollHeight, ch: body.clientHeight, cw: body.clientWidth, ow: body.offsetWidth }
      })
      wc.setZoomLevel(1) // fractional CSS pixels, as at the DM's zoom
      for (const [ending, text] of Object.entries(endings)) {
        await describe(text)
        await until(t => document.querySelector('.play-place .play-place-notes')?.textContent.includes(t), 'the inn described ending in a ' + ending, ending === 'list' ? 'chained shut' : 'Development')
        await until(() => !!document.querySelector('.play-place .play-sections .location-section-header'), 'the inn\'s encounter section')
        for (let w = 1250; w <= 1460; w += 7) {
          // Its height with room to spare, then a window where 40% of the column only just holds it: first capped, then that.
          win.setContentSize(w, 2400); await sleep(150)
          const free = await measure()
          const content = free.bar + free.sh + 2
          const zf = wc.getZoomFactor(), h = Math.ceil(((content + 1) / 0.4 + 2400 / zf - free.main) * zf)
          for (const hh of [1080, h - 120]) { win.setContentSize(w, hh); await sleep(150) }
          win.setContentSize(w, h); await sleep(200)
          const s = await measure()
          if (s.sec < content - 1 || s.sh > s.ch + 1 || Math.abs(s.sec - (s.bar + s.sh + 2)) > 2) fail(`Place does not size to its content (ending in a ${ending}, an encounter after it) at ${w}×${h}, after being capped: ` + JSON.stringify({ content, ...s }))
        }
      }
      win.setContentSize(1366, 768)
      wc.setZoomLevel(0)
      await js(() => window.api.entity.delete('encounter', 'inn-sizing'))
      await describe(innSaved.description)
      await until(() => document.querySelector('.play-place .play-place-notes')?.textContent.includes('warm common room') && !document.querySelector('.play-place .play-sections .location-section-header'), 'the inn as it was')
    }

    // ── The lists panel pops out whole (a placeholder stays), its tabs working there; the Map window ──
    await list('cast')
    const castWin = await popped(() => js(() => document.querySelector('.play-cast .pane-popout').click()))
    await until(() => !!document.querySelector('.play-lists.play-placeholder'), 'the lists placeholder')
    await puntil(castWin, () => !!document.querySelector('.play-cast-npc[data-row="npc:host"]'), 'the Cast list in its window')
    await pshot(castWin, 'out/dashboard-cast-window.png')
    await press('p')
    await puntil(castWin, () => document.querySelectorAll('.play-party-row').length === 3, 'the Party list in the window, by p')
    castWin.close()
    await until(() => !!document.querySelector('.play-party .play-party-row'), 'the lists back on the dashboard (Party)')
    await list('cast')
    const mapWin = await popped(() => press('m'))
    await puntil(mapWin, () => document.querySelector('.play-map-title .sb-name')?.textContent === 'Harrowmere' && !!document.querySelector('.map-pin[data-id="inn"]'), 'the map holding the inn')
    if (!(await pjs(mapWin, () => document.querySelector('.map-pin[data-id="inn"]').classList.contains('selected')))) fail('The inn is not selected on the map')
    const mapTools = await pjs(mapWin, () => [...document.querySelectorAll('.location-map-tools button')].map(b => b.getAttribute('aria-label')).join())
    if (mapTools !== 'Zoom in,Zoom out,Fit') fail('The Map window\'s tools are not zoom and fit alone: ' + mapTools)
    // For viewing: a left drag on a pin moves nothing (nor pans), and the selected pin has no link handle.
    if (await pjs(mapWin, () => !!document.querySelector('.link-handle'))) fail('A link handle in the Map window')
    const mapViewBefore = await pjs(mapWin, () => { const m = document.querySelector('.location-map'); return m.dataset.x + ',' + m.dataset.y })
    const innPos = JSON.stringify((await js(() => window.api.entity.get('location', 'inn'))).mapPos)
    await pjs(mapWin, () => {
      const pin = document.querySelector('.map-pin[data-id="inn"]'), r = pin.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      const o = { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, isPrimary: true }
      pin.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: x, clientY: y }))
      window.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: x + 80, clientY: y + 60 }))
      window.dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: x + 80, clientY: y + 60 }))
    })
    await sleep(400)
    if (JSON.stringify((await js(() => window.api.entity.get('location', 'inn'))).mapPos) !== innPos) fail('A drag moved a pin in the Map window')
    if (await pjs(mapWin, () => { const m = document.querySelector('.location-map'); return m.dataset.x + ',' + m.dataset.y }) !== mapViewBefore) fail('A left drag panned the Map window')
    await pshot(mapWin, 'out/dashboard-map.png')
    mapWin.close()
    if (await noScroll()) fail('The dashboard scrolls after the pop-outs: ' + await noScroll())

    // ── The Player window follows the group: a move anywhere shows its new place, in the same view ──
    const cellarArt = await picture('#5b6b3a', '#141a0c')
    const cellarUrl = await imageUrl(cellarArt)
    await js(async a => { const l = await window.api.entity.get('location', 'cellar'); await window.api.entity.save('location', { ...l, sceneImageId: a, mapSketch: true, keyPrefix: 'C', updatedAt: new Date().toISOString() }) }, cellarArt)
    await playerShows(innUrl, 'Tidewatch Inn', 'the inn before the moves')
    // The Location page's The party is here (the cellar's page, opened from the inn's): its banner follows.
    await js(() => document.querySelector('.play-place .play-place-page').click())
    await until(() => !!document.querySelector('.location-row[data-id="cellar"]'), 'the inn\'s page with the cellar\'s row')
    await mouse('.location-row[data-id="cellar"]', 'dblclick')
    await until(() => !!document.querySelector('.location-party-here') && document.querySelector('.location-banner')?.textContent.includes('Cellar'), 'the cellar\'s page')
    await js(() => document.querySelector('.location-party-here').click())
    await until(async () => (await Promise.all(['brannoc', 'ilsa', 'vela'].map(id => window.api.entity.get('player-character', id)))).every(p => p.locationId === 'cellar'), 'the party in the cellar')
    await playerShows(cellarUrl, 'Cellar', 'the cellar\'s banner after The party is here')
    await nav('Play')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent.startsWith('Cellar'), 'the cellar on the dashboard')
    if (await js(() => document.querySelector('.play-player .play-player-what')?.textContent) !== 'Cellar (T1)') fail('The Player window panel: ' + await js(() => document.querySelector('.play-player .play-player-what')?.textContent))
    // Its map shown; then a Nearby pin (Came from: the inn) moves the group, and the map holding the inn shows.
    // The map of that place, untitled: no place's name anywhere (its markers carry no text).
    const playerMapOf = async (id, name, what) => {
      for (let i = 0; i < 60; i++) { if (await pw.webContents.executeJavaScript(`!!document.querySelector('.player-map') && document.querySelector('.player-map-scene')?.dataset.map === ${JSON.stringify(id)} && !document.querySelector('h1') && !document.documentElement.outerHTML.includes(${JSON.stringify(name)})`).catch(() => false)) { await miniMatchesHere(what); return }; await sleep(100) }
      fail('The Player window does not show ' + what + ': ' + (await pw.webContents.executeJavaScript('document.body.innerText')).slice(0, 200))
    }
    await js(() => document.querySelector('.play-place .play-place-show-map').click())
    await playerMapOf('cellar', 'Cellar', 'the cellar\'s map')
    await until(() => document.querySelector('.play-place .play-place-show-map')?.getAttribute('aria-pressed') === 'true' && document.querySelector('.play-player .play-player-what')?.textContent === 'Map: Cellar (T1)', 'Show map pressed, the panel saying the map')
    await list('nearby')
    await until(() => document.querySelector('.play-nearby-row')?.dataset.row === 'inn', 'Came from: the inn')
    await click('.play-nearby-row[data-row="inn"] .play-move')
    await until(async () => (await window.api.entity.get('player-character', 'vela')).locationId === 'inn', 'the party back at the inn')
    await playerMapOf(rootId, 'Harrowmere', 'the map holding the inn after a Nearby move')
    await until(() => document.querySelector('.play-player .play-player-what')?.textContent === 'Map: Harrowmere', 'the panel saying the map holding the inn')
    await playerShot('out/dashboard-follow-map.png')
    await screenshot('out/dashboard-miniature-map.png')
    // Over a map the stage keeps the middle clear (2026-12-01, the DM: the first insert stood over the PCs): inserts
    // stand only in the outer bands (a single one at its side, never in the centre), and the map fits its focus (here
    // the PCs' chips) into what they leave clear, above the plates. The miniature shows the same.
    {
      const tabId = await js(() => document.querySelector('.play-tab[aria-selected="true"]')?.dataset.tab)
      const prior = JSON.parse(await js(async id => JSON.stringify((await window.api.adventure.list())[0].play.tabs.find(t => t.id === id)?.player ?? {}), tabId))
      const setStage = (stage, sides) => js(a => window.api.play.player({ kind: 'set-stage', stage: a[1], sides: a[2] }, a[0]), [tabId, stage, sides])
      const geometry = () => pw.webContents.executeJavaScript(`JSON.stringify({ w: innerWidth,
        inserts: [...document.querySelectorAll('.stage-insert:not(.leaving)')].map(i => { const r = i.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom, i.dataset.side] }),
        chips: [...document.querySelectorAll('.player-map .party-chip')].map(c => { const r = c.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom] }),
        plateTop: Math.min(...[...document.querySelectorAll('.stage-nameplate:not(.leaving)')].map(p => p.getBoundingClientRect().top)) })`).then(JSON.parse)
      const cases = [
        [['npc:host'], { 'npc:host': 'right' }],
        [['npc:host', 'npc:spy'], { 'npc:host': 'left', 'npc:spy': 'right' }],
        [['npc:host', 'pc:vela', 'npc:spy', 'pc:brannoc'], { 'npc:host': 'left', 'pc:vela': 'left', 'npc:spy': 'right', 'pc:brannoc': 'right' }],
      ]
      for (const [stage, sides] of cases) {
        await setStage(stage, sides)
        await waitNode(async () => (await onStage()).length === stage.length, stage.length + ' on stage over the map')
        await sleep(1300) // the entrances (0.45 s) and the map's re-fit (0.7 s)
        const g = await geometry()
        if (!g.chips.length) fail('No PC chips on the Player window\'s map')
        const lefts = Object.values(sides).includes('left'), rights = Object.values(sides).includes('right')
        const clear = [lefts ? 0.3 * g.w : 0, rights ? 0.7 * g.w : g.w]
        const off = g.inserts.filter(([l, r, , , side]) => side === 'left' ? r > 0.3 * g.w + 1 : l < 0.7 * g.w - 1)
        if (off.length) fail(`Over a map, an insert stands in the middle (${stage.length} on stage): ` + JSON.stringify(g))
        const covered = g.chips.filter(c => g.inserts.some(i => c[0] < i[1] && c[1] > i[0] && c[2] < i[3] && c[3] > i[2]))
        if (covered.length) fail(`The stage covers the PCs' chips on the map (${stage.length} on stage): ` + JSON.stringify(g))
        if (g.chips.some(c => c[0] < clear[0] - 1 || c[1] > clear[1] + 1 || c[3] > g.plateTop + 1)) fail(`The map's focus is not in the clear middle (${stage.length} on stage): ` + JSON.stringify(g))
        await miniMatchesHere(stage.length + ' on stage over the map')
        await playerShot(`out/dashboard-map-stage-${stage.length}.png`)
      }
      await screenshot('out/dashboard-miniature-map-stage.png')
      await js(a => window.api.play.player({ kind: 'set-stage', stage: a[1].stage ?? [], sides: a[1].sides, speaking: a[1].speaking }, a[0]), [tabId, prior])
    }
    // The Nearby pin to the chapel: the same map holds it.
    await click('.play-nearby-row[data-row="chapel"] .play-move')
    await until(async () => (await window.api.entity.get('player-character', 'vela')).locationId === 'chapel', 'the party at the chapel')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent.startsWith('Old Chapel'), 'the chapel on the dashboard')
    await playerMapOf(rootId, 'Harrowmere', 'the map holding the chapel')
    // Show map again (pressed): its art again, which follows the next move too.
    await js(() => document.querySelector('.play-place .play-place-show-map').click())
    await playerShows(chapelUrlBg, 'Old Chapel', 'the chapel\'s banner')
    if (await js(() => document.querySelector('.play-place .play-place-show-map').getAttribute('aria-pressed')) !== 'false') fail('Show map still pressed after going back to the art')
    await click('.play-nearby-row[data-row="inn"] .play-move')
    await playerShows(innUrl, 'Tidewatch Inn', 'the inn\'s banner after moving back')

    // ── An event's banner on the Player window: its monitor in Notes, until the group moves ──
    const ambushUrl = await imageUrl(ambushArt)
    // The quick search opens it in Notes (pulled into the tab).
    await press('/')
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the quick search')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'ambush') })
    await until(() => document.querySelector('[role="option"]')?.dataset.id === 'play-event-ambush', 'the ambush first among the results')
    await js(() => document.querySelector('input[placeholder="Type a command or search..."]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'Bandit ambush' && !!document.querySelector('.play-notes .story-event-show'), 'the ambush in Notes, with Show on Player window')
    if (await js(() => document.querySelector('.play-notes .story-event-show').getAttribute('aria-pressed')) !== 'false') fail('The ambush\'s monitor is pressed before it is shown')
    await js(() => document.querySelector('.play-notes .story-event-show').click())
    await playerShows(ambushUrl, 'Bandit ambush', 'the ambush\'s banner')
    await until(() => document.querySelector('.play-notes .story-event-show')?.getAttribute('aria-pressed') === 'true'
      && document.querySelector('.play-player .play-player-what')?.textContent === 'Event: Bandit ambush', 'the event\'s monitor pressed, the caption naming the event')
    if (!(await js(() => document.querySelector('.play-player .play-player-what').title.includes('until the group moves')))) fail('The caption\'s tooltip does not say the event lasts until the group moves')
    // Player-safe: the event's image alone.
    const shownScene = await js(() => window.api.playerWindow.view().then(v => JSON.stringify(v.scene)))
    if (/ambush|Bandit|Knifers/.test(shownScene)) fail('The Player window\'s scene gives the event away: ' + shownScene)
    await screenshot('out/dashboard-event-banner.png')
    // The monitor is a toggle (2026-12-01): pressed, a click puts the place's art back; again shows the banner.
    if (await js(() => document.querySelector('.play-notes .story-event-show').title) !== 'Banner on Player window (click: place art)') fail('The pressed event monitor\'s tooltip is wrong: ' + await js(() => document.querySelector('.play-notes .story-event-show').title))
    await js(() => document.querySelector('.play-notes .story-event-show').click())
    await until(() => document.querySelector('.play-notes .story-event-show')?.getAttribute('aria-pressed') === 'false' && document.querySelector('.play-notes .story-event-show').title === 'Banner on Player window'
      && !document.querySelector('.play-player .play-player-what')?.textContent.startsWith('Event:'), 'the event\'s monitor toggled back to the place\'s art')
    await js(() => document.querySelector('.play-notes .story-event-show').click())
    await until(() => document.querySelector('.play-notes .story-event-show')?.getAttribute('aria-pressed') === 'true' && document.querySelector('.play-player .play-player-what')?.textContent === 'Event: Bandit ambush', 'the event\'s banner shown again')
    // An event without a banner keeps its monitor's slot, disabled.
    await list('events')
    await mouse('.play-event[data-row="meet"]', 'click')
    await until(() => document.querySelector('.play-notes-body .story-event-name')?.textContent === 'A stranger by the fire', 'the meeting in Notes')
    if (await js(() => { const b = document.querySelector('.play-notes .story-event-show'); return !b || !b.disabled || b.title !== 'No banner' })) fail('An event without a banner does not show its monitor disabled, "No banner"')
    // The group moves: the tab follows it again.
    await list('nearby')
    await click('.play-nearby-row[data-row="chapel"] .play-move')
    await playerShows(chapelUrlBg, 'Old Chapel', 'the chapel\'s banner once the group moved from the event')
    await until(() => document.querySelector('.play-player .play-player-what')?.textContent === 'Old Chapel (H3)', 'the caption following the group again')
    await click('.play-nearby-row[data-row="inn"] .play-move')
    await playerShows(innUrl, 'Tidewatch Inn', 'the inn\'s banner after moving back again')

    // ── Play is for viewing: a note shows no editing controls (no ⋯, pickers, adds, image editors, builder pencil,
    // attitude or place pickers), one arrow opening its page; text stays editable by double click; state stays (Dead) ──
    await js(e => window.api.entity.save('event', e), event('mill', '5', 'A miscarriage of justice at the Old Mill', { partId: await js(() => window.api.entity.list('part').then(ps => ps[0].id)), notes: 'The miller hangs at dawn.' }))
    const homePins = ['event:mill', 'npc:host', 'place:chapel', 'creature:ambush-fight:0', 'pc:vela', 'event:rats']
    await until(() => !!document.querySelector('.play-notes .play-notes-pinned'), 'the Pinned icon')
    await js(p => window.api.adventure.update({ play: { pins: p.map(x => { const i = x.indexOf(':'); return { kind: x.slice(0, i), id: x.slice(i + 1) } }) } }), homePins)
    // Every pin live (the new event reached the renderer) before Alt+N shows them.
    await js(() => document.querySelector('.play-notes .play-notes-pinned').click())
    await until(() => document.querySelectorAll('[role="menu"][aria-label="Pinned"] .play-pin-item').length === 6, 'six pins in the Pinned menu')
    await keyOn('[role="menu"][aria-label="Pinned"] .play-pin-item', 'Escape')
    await until(() => !document.querySelector('[role="menu"]'), 'the Pinned menu closed')
    const EDITING = ['.story-event-more', '.story-where-add', '.story-where-remove', '.story-add-quest', '.location-encounter-open', '.level-mark', '.location-part-pick',
      '.npc-attitude-btn', '.image-facing', '.npc-creature-more', '.npc-creature-edit', '.npc-creature-add', '.location-summary-adds',
      '[title="Click to upload creature image"]', '[title="Click to crop token"]', '[aria-label="More"]', '[aria-label="Remove this quest"]', '[aria-label="Remove this treasure"]', '.treasure-section .btn']
    const showPin = async (n, note) => {
      await press(String(n), { altKey: true, code: 'Digit' + n })
      await until(n => document.querySelector('.play-notes-body')?.dataset.notes === n, 'pin ' + note, note)
      await sleep(300)
    }
    const backHome = async () => { await nav('Play'); await until(() => !!document.querySelector('.play-dashboard .play-notes'), 'Play again') }
    const NOTE_HEAD = 'play-notes-back,name,pane-popout,'
    const NOTE_ORDERS = {
      event: new RegExp(`^${NOTE_HEAD}story-event-page,play-notes-pin,play-notes-pinned,story-event-show,story-event-done,level(,play-event-place)*(,play-event-places-more)?$`),
      npc: new RegExp(`^${NOTE_HEAD}npc-pane-page,play-notes-pin,play-notes-pinned,npc-pane-show,(npc-pane-reveal|reveal-name-slot),npc-pane-dead$`),
      place: new RegExp(`^${NOTE_HEAD}location-summary-open,play-notes-pin,play-notes-pinned,location-summary-hidden(,play-move-here)?$`),
      creature: new RegExp(`^${NOTE_HEAD}play-creature-page,play-notes-pin,play-notes-pinned,play-notes-stage$`),
      pc: new RegExp(`^${NOTE_HEAD}play-pc-page,play-notes-pin,play-notes-pinned,play-notes-stage$`),
    }
    for (const [i, note] of homePins.entries()) {
      await showPin(i + 1, note)
      const found = await js(sels => sels.filter(s => document.querySelector('.play-notes ' + s)), EDITING)
      if (found.length) fail(note + ' in Notes shows editing controls: ' + found.join(', '))
      const arrows = await js(() => document.querySelectorAll('.play-notes .open-page').length)
      if (arrows !== 1) fail(note + ' in Notes has ' + arrows + ' "Open its page" arrows, not one')
      // One fixed order in every note (2026-12-01): Back at the title bar's left edge, the name, pop-out, its page, pin
      // and Pinned (▾), then the kind's own; fixed slots (an NPC without a known-as name keeps its reveal's, unseen).
      const order = await titleOrder('.play-notes .sb-header')
      if (!NOTE_ORDERS[note.split(':')[0]].test(order)) fail(note + '\'s title bar in Notes is not in the notes\' order: ' + order)
      if (!(await js(() => { const h = document.querySelector('.play-notes .sb-header'), b = h.querySelector('.play-notes-back'); return !!b && b.getBoundingClientRect().left - h.getBoundingClientRect().left < 12 }))) fail(note + ': Back is not at the title bar\'s left edge')
      // Seen whole, not clipped by its title bar.
      if (!(await js(() => { const b = document.querySelector('.play-notes .open-page'), r = b.getBoundingClientRect(); return [[r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2]].every(([x, y]) => b.contains(document.elementFromPoint(x, y))) }))) fail(note + '\'s arrow is clipped in its title bar')
      if (await js(() => Math.round(document.querySelector('.play-notes .sb-header').getBoundingClientRect().height)) > 30) fail(note + '\'s title bar in Notes is more than one line high')
      await screenshot(`out/dashboard-view-${i + 1}-${note.split(':')[0]}.png`)
      // A right click on its title bar opens no menu.
      await mouse('.play-notes .sb-header', 'contextmenu', { button: 2 })
      await sleep(150)
      if (await js(() => !!document.querySelector('[role="menu"]'))) fail(note + ': a right click on its title bar opened a menu')
    }
    // Dead is state, not detail: Maud's pane in Notes toggles it (and back).
    await showPin(2, 'npc:host')
    if (!(await js(() => !!document.querySelector('.play-notes .npc-pane-dead')))) fail('No Dead toggle on an NPC in Notes')
    if (await js(() => document.querySelector('.play-notes .npc-pane-dead').title) !== 'Mark dead') fail('The Dead toggle\'s tooltip is not "Mark dead"')
    await js(() => document.querySelector('.play-notes .npc-pane-dead').click())
    await until(async () => (await window.api.entity.get('npc', 'host')).dead === true, 'Maud dead from Play')
    await until(() => document.querySelector('.play-notes .npc-pane-dead')?.getAttribute('aria-pressed') === 'true' && document.querySelector('.play-notes .npc-pane-dead').title === 'Dead (click: alive)', 'the Dead toggle pressed')
    await js(() => document.querySelector('.play-notes .npc-pane-dead').click())
    await until(async () => !(await window.api.entity.get('npc', 'host')).dead, 'Maud alive again')
    // The rats' encounter: Start combat (play), no builder pencil; the place panel has none either.
    await showPin(6, 'event:rats')
    if (!(await js(() => !!document.querySelector('.play-notes .location-encounter-start')))) fail('The rats\' encounter in Notes lacks Start combat')
    if (await js(() => !!document.querySelector('.play-dashboard .location-encounter-open'))) fail('A builder pencil on Play')
    // A long name keeps the Notes title bar one line high (truncated, whole in its tooltip), its level chip at the right, at both sizes.
    for (const [w, h] of [[1366, 768], [1920, 1080]]) {
      win.setContentSize(w, h)
      await sleep(400)
      await showPin(1, 'event:mill')
      const bar = await js(() => {
        const h = document.querySelector('.play-notes .sb-header'), name = h.querySelector('.story-event-name')
        const c = h.querySelector('.level-chip'), p = h.querySelector('.story-event-part')
        return { height: Math.round(h.getBoundingClientRect().height), name: name.textContent, title: name.title, chip: c?.textContent, chipCut: !c || c.scrollWidth > c.clientWidth + 1 || p.scrollWidth > p.clientWidth + 1, nameCut: name.scrollWidth > name.clientWidth + 1, part: h.querySelector('.story-event-part')?.textContent,
          icons: [...h.querySelectorAll('.sb-header-actions > button')].every(b => b.getBoundingClientRect().width >= 18) }
      })
      if (bar.height > 30 || bar.chipCut || !bar.title.includes('A miscarriage of justice at the Old Mill') || bar.chip !== 'L1' || bar.part !== 'L1' || !bar.icons) fail(`The Notes title bar at ${w}×${h} is not one line with its name and level chip: ` + JSON.stringify(bar))
      await screenshot(`out/dashboard-notes-long-name-${w}.png`)
      if (await noScroll()) fail(`The dashboard scrolls at ${w}×${h} with a long event open: ` + await noScroll())
    }
    win.setContentSize(1366, 768)
    await sleep(300)
    // Each arrow opens its page in the main window.
    const arrowOpens = async (n, note, check, what) => {
      await showPin(n, note)
      await js(() => document.querySelector('.play-notes .open-page').click())
      await until(check, what)
      if (await js(() => !!document.querySelector('.play-dashboard'))) fail(note + '\'s arrow left Play showing')
      await backHome()
    }
    await arrowOpens(1, 'event:mill', () => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'A miscarriage of justice at the Old Mill' && !!document.querySelector('.story-event-pane .story-event-more'), 'the Story page on the mill event, with its menu')
    await arrowOpens(2, 'npc:host', () => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && !!document.querySelector('.npc-pane .npc-pane-dead'), "the NPCs page on Maud, with Dead")
    await arrowOpens(3, 'place:chapel', () => document.querySelector('.location-summary-name')?.textContent === 'Old Chapel' && !document.querySelector('.play-dashboard'), 'the Locations page with the chapel selected')
    await arrowOpens(4, 'creature:ambush-fight:0', () => document.querySelector('.encounter-name')?.textContent.includes('Knifers'), 'the encounter builder on the knifers')
    await arrowOpens(5, 'pc:vela', () => document.querySelector('.pc-row[aria-selected="true"]')?.textContent.includes('Vela'), 'the PCs page with Vela selected')
    // Double click still edits text on Play (the DM's quick correction): the place's notes become editable; Esc puts them back.
    await mouse('.play-place .play-place-notes', 'dblclick')
    await until(() => !!document.querySelector('.play-place .play-place-notes.editing .ProseMirror[contenteditable="true"]'), 'the place\'s notes editable by double click on Play')
    await keyOn('.play-place .play-place-notes .ProseMirror', 'Escape')
    await until(() => !document.querySelector('.play-place .play-place-notes.editing'), 'the notes editor closed')
    await js(() => window.api.adventure.update({ play: { pins: [] } }))

    // ── An event set elsewhere opens in this tab's Notes (no tab switch), its title bar naming its place; the quick
    // search's place elsewhere opens a tab with no PCs on it, the PCs' tab left alone ──
    await js(l => window.api.entity.save('location', l), loc('oldmill', 'The Old Mill', { parentId: rootId, key: '4', mapPos: { x: 0.2, y: 0.8 } }))
    await js(async () => { const e = await window.api.entity.get('event', 'mill'); await window.api.entity.save('event', { ...e, where: ['oldmill'], updatedAt: new Date().toISOString() }) })
    const tabIds = () => js(() => [...document.querySelectorAll('.play-tab')].map(t => t.dataset.tab))
    const focusedTabId = () => js(() => document.querySelector('.play-tab[aria-selected="true"]')?.dataset.tab)
    const search = async (text, id) => {
      await press('/')
      await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the quick search for ' + text)
      await js(t => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, t) }, text)
      await until(id => document.querySelector('[role="option"]')?.dataset.id === id, id + ' first in the search', id)
      const hint = await js(() => document.querySelector('[role="option"]').textContent)
      await js(() => document.querySelector('input[placeholder="Type a command or search..."]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
      return hint
    }
    const movePc = async (row, name) => {
      await mouse(`.play-nearby-row[data-row="${row}"]`, 'contextmenu', { button: 2 })
      await until(() => !!document.querySelector('[role="menu"] button[aria-haspopup="menu"]'), 'the Move PCs menu')
      await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith('Move PCs')).click())
      await until(n => [...document.querySelectorAll('[role="menu"] button')].some(b => b.textContent.startsWith(n)), name + ' in the submenu', name)
      await js(n => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith(n)).click(), name)
    }
    await list('events')
    await until(() => !!document.querySelector('.play-event-band-nearby .play-event[data-row="mill"]'), 'the mill\'s event among the inn\'s Nearby events')
    const innNotes = await notesShow()
    await mouse('.play-event[data-row="mill"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:mill', 'the mill\'s event in the inn tab\'s Notes')
    await sleep(300)
    if (await js(() => document.querySelectorAll('.play-tab').length) || await js(() => document.querySelector('.play-place .sb-name')?.textContent) !== 'Tidewatch Inn (H1)') fail('Opening an event set elsewhere switched tabs: ' + (await tabs()).join('|'))
    {
      const btns = await js(() => [...document.querySelectorAll('.play-notes .story-event-pane .sb-header .play-event-place')].map(b => b.textContent + '|' + b.title))
      if (btns.join(',') !== 'The Old Mill (H4)|The Old Mill (H4)') fail('The event\'s title bar place buttons: ' + btns.join(','))
      if (!(await js(() => [...document.querySelectorAll('.play-notes .story-event-pane .sb-header .play-event-place')].every(b => b.firstElementChild?.tagName.toLowerCase() === 'svg' && b.firstElementChild.nextElementSibling?.classList.contains('play-place-step-name'))))) fail('The event\'s place buttons do not carry the map pin before the place')
      // At the right end of its title bar, after its level chip, the title bar one line.
      const geo = await js(() => { const h = document.querySelector('.play-notes .story-event-pane .sb-header'), b = h.querySelector('.play-event-places'), c = h.querySelector('.story-event-part'); return { end: h.getBoundingClientRect().right - b.getBoundingClientRect().right, after: b.getBoundingClientRect().left >= c.getBoundingClientRect().right - 1, h: h.getBoundingClientRect().height } })
      if (geo.end > 16 || !geo.after || geo.h > 40) fail('The place buttons are not at the right end of the event\'s one-line title bar: ' + JSON.stringify(geo))
    }
    await screenshot('out/dashboard-event-place.png')
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(n => document.querySelector('.play-notes-body')?.dataset.notes === n, 'the inn tab\'s Notes back', innNotes)
    await search('Old Mill', 'play-place-oldmill')
    await until(() => document.querySelectorAll('.play-tab').length === 2, 'a tab on the mill')
    if ((await tabs()).join('|') !== 'Brannoc, Ilsa, Vela · Tidewatch Inn (H1)|*The Old Mill (H4)') fail('The tab with no PCs is not focused, or names: ' + (await tabs()).join('|'))
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Old Mill (H4)' && document.querySelector('.play-notes-body')?.dataset.notes === 'event:mill', 'the mill tab focused, the event in its Notes')
    if (await js(() => document.querySelectorAll('.play-tab-close').length) !== 1 || !(await js(() => !!document.querySelector('.play-tab-free .play-tab[aria-selected="true"]')))) fail('Not only the tab with no PCs has a ×')
    await list('cast')
    if (await js(() => document.querySelectorAll('.play-cast-pc').length)) fail('Cast lists PCs in a tab with none')
    // It shows players its place's banner, and the mill has none: the Player window follows the focused tab, no banner
    // left from the inn's tab (the hidden window's own page), and the panel's miniature shows none either.
    if (await js(() => document.querySelector('.play-player .play-player-what')?.textContent) !== 'The Old Mill (H4)') fail('The mill tab does not follow its place: ' + await js(() => document.querySelector('.play-player .play-player-what')?.textContent))
    {
      const pw = await playerWindow()
      const banner = () => pw.webContents.executeJavaScript(`[...document.querySelectorAll('*')].map(e => getComputedStyle(e).backgroundImage).find(b => b.startsWith('url(')) ?? ''`)
      for (let i = 0; i < 60 && await banner(); i++) await sleep(100)
      if (await banner()) fail('The Player window still shows a banner for a place without one')
      // The miniature too: no banner, the same as the window.
      if (JSON.parse(await miniMatches('a place without a banner')).bg !== '0:') fail('The Player window panel\'s miniature still shows a banner for a place without one')
    }
    await screenshot('out/dashboard-no-pc-tab.png')
    const millTab = await focusedTabId()

    // ── Start combat from a tab with no PCs asks which PCs join: all active ticked, each where it is now ──
    await js(e => window.api.entity.save('encounter', e), { id: 'mill-fight', name: 'Mill rats', tags: [], creatures: [{ compendiumId: 'monster9003', count: 1 }], locationId: 'oldmill', createdAt: now, updatedAt: now })
    await until(() => !!document.querySelector('.play-place .location-encounter-start'), 'the mill\'s encounter in its Place panel')
    await click('.play-place .location-encounter-start')
    await until(() => document.querySelectorAll('.play-combat-pcs .play-combat-pc').length === 3, 'the dialog asking which PCs join')
    const askRows = () => js(() => [...document.querySelectorAll('.play-combat-pc')].map(r => (r.querySelector('input').checked ? '+' : '-') + r.querySelector('.play-combat-pc-name').textContent + ' @ ' + r.querySelector('.play-combat-pc-where').textContent).join('|'))
    if (await askRows() !== '+Brannoc @ Tidewatch Inn (H1)|+Ilsa @ Tidewatch Inn (H1)|+Vela @ Tidewatch Inn (H1)') fail('The PCs the dialog lists: ' + await askRows())
    await screenshot('out/dashboard-combat-pcs.png')
    // Cancel (Esc) starts nothing.
    await press('Escape')
    await until(() => !document.querySelector('.play-combat-pcs'), 'the dialog closed by Esc')
    await sleep(300)
    if (!(await js(() => !!document.querySelector('.play-dashboard') && !document.body.innerText.includes('Roll Initiative')))) fail('Cancel started the combat')
    // Untick Vela; Enter starts with the others.
    await click('.play-place .location-encounter-start')
    await until(() => document.querySelectorAll('.play-combat-pc').length === 3, 'the dialog again')
    await js(() => document.querySelector('.play-combat-pc[data-pc="vela"] input').click())
    await until(() => !document.querySelector('.play-combat-pc[data-pc="vela"] input').checked, 'Vela unticked')
    await press('Enter')
    await until(() => !document.querySelector('.play-combat-pcs') && document.body.innerText.includes('Roll Initiative'), 'the combat page')
    await until(() => { const t = document.querySelector('[class*="_main_"]')?.innerText ?? ''; return /Brannoc/.test(t) && /Ilsa/.test(t) && /Mire Rat/.test(t) }, 'Brannoc, Ilsa and the rat rolling initiative')
    await sleep(500)
    if (await js(() => /Vela/.test(document.querySelector('[class*="_main_"]').innerText))) fail('Vela, unticked, joined the fight')
    await js(() => window.api.combat.end())
    await js(() => window.api.entity.delete('encounter', 'mill-fight'))
    await nav('Play')
    await until(id => document.querySelector('.play-tab[aria-selected="true"]')?.dataset.tab === id && !document.querySelector('.play-place .location-encounter'), 'the mill tab again after the fight, its encounter gone', millTab)

    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Tidewatch Inn (H1)', 'the inn tab again')
    if (await notesShow() !== innNotes) fail('Opening a tab elsewhere changed the PCs\' tab\'s Notes: ' + innNotes + ' → ' + await notesShow())
    // Opening the event again, with the mill's tab open, keeps this tab. The tab with no PCs is saved with the adventure.
    await mouse('.play-event[data-row="mill"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:mill', 'the mill\'s event in the inn tab again')
    await sleep(300)
    if (await focusedTabId() === millTab || (await tabIds()).length !== 2) fail('Opening the event again changed tabs: ' + (await tabs()).join('|'))
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(n => document.querySelector('.play-notes-body')?.dataset.notes === n, 'the inn tab\'s Notes back again', innNotes)
    await until(async id => (await window.api.adventure.list())[0].play.tabs.some(t => t.id === id && t.noPcs && t.placeId === 'oldmill' && !t.pcs.length), 'the tab with no PCs saved', millTab)
    // × closes it: one tab, no tab bar, gone from the adventure.
    await js(() => document.querySelector('.play-tab-close').click())
    await until(() => !document.querySelector('.play-tabs') && document.querySelector('.play-solo')?.textContent.includes('Tidewatch Inn'), 'the mill tab closed')
    await until(async () => (await window.api.adventure.list())[0].play.tabs.length === 1, 'the closed tab gone from the adventure')

    // ── The quick search's place elsewhere opens a tab with no PCs on it; the party moving there merges the two ──
    if (!(await search('docks', 'play-place-docks')).includes('New tab')) fail('The docks in the search do not say they open a new tab')
    await until(() => (document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'The Docks (H2)') && document.querySelector('.play-notes-body')?.dataset.notes === '', 'a tab on the docks, focused, nothing open (no event there)')
    const partyTab = (await tabIds())[0]
    // Something open in its Notes: it shows in the merged tab.
    await list('nearby')
    await mouse('.play-nearby-row[data-row="inn"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'place:inn', 'the inn in the docks tab\'s Notes')
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Tidewatch Inn (H1)', 'the inn tab before the move')
    await click('.play-nearby-row[data-row="docks"] .play-move')
    await until(() => !document.querySelector('.play-tabs') && document.querySelector('.play-solo')?.textContent.includes('The Docks (H2)'), 'one tab at the docks')
    if (!(await js(() => document.querySelector('.play-solo .play-tab-name').textContent)).startsWith('Brannoc, Ilsa, Vela')) fail('The merged tab does not name the party')
    await until(async id => { const ts = (await window.api.adventure.list())[0].play.tabs; return ts.length === 1 && ts[0].id === id && !ts[0].noPcs }, 'merged, the PCs\' tab id kept', partyTab)
    if (await notesShow() !== 'place:inn') fail('The merged tab\'s Notes do not show what the docks tab had open: ' + await notesShow())
    await screenshot('out/dashboard-merged.png')

    // ── PCs moving to a tab with no PCs join it (its id kept); arriving where one event is open opens it, with two nothing ──
    await search('Old Mill', 'play-place-oldmill')
    // Opened on a place where one event happens, not done: it opens in its Notes.
    await until(() => document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'The Old Mill (H4)' && document.querySelector('.play-notes-body')?.dataset.notes === 'event:mill', 'the mill tab, its one event open')
    const millTab2 = await focusedTabId()
    await keyOn('.play-notes .play-panel-body', 'Escape')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === '', 'the mill tab\'s Notes empty')
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Docks (H2)', 'the party tab at the docks')
    await list('nearby')
    await movePc('oldmill', 'Vela')
    await until(() => document.querySelectorAll('.play-tab').length === 2 && document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'Vela · The Old Mill (H4)', 'Vela joining the mill tab, focused')
    if ((await tabIds())[1] !== millTab2) fail('Joining changed the tab\'s id')
    if (await js(() => document.querySelectorAll('.play-tab-close').length)) fail('A tab with PCs has a ×')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:mill', 'arriving at the mill opening its one open event')
    // Two events not done at the chapel: arriving opens neither, Notes keeps what it had.
    await js(e => window.api.entity.save('event', e), event('vigil', '8', 'A vigil for the drowned', { partId: await js(() => window.api.entity.list('part').then(ps => ps[0].id)), where: ['chapel'] }))
    await list('nearby')
    await click('.play-nearby-row[data-row="chapel"] .play-move')
    await until(() => document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'Vela · Old Chapel (H3)', 'Vela at the chapel')
    await sleep(600)
    if (await notesShow() !== 'event:mill') fail('Arriving where two events are open changed Notes: ' + await notesShow())

    // ── NPCs where they are now, and companions (2026-12-01): Cast's Move to… (a place picker), With the party (the
    // companion follows its PC's moves with history, shows after the group's chips and in Cast's Companions band, and
    // joins combat on the party's side as an ally); the Player window's map showing the PCs alone, never an NPC (players
    // meet them on the stage) ──
    await js(ns => Promise.all(ns.map(n => window.api.entity.save('npc', n))), [
      { id: 'orryn', name: 'Orryn Vale', knownAs: 'the sellsword', creature: { compendiumId: 'monster9003' }, locationId: 'docks', createdAt: now, updatedAt: now },
      { id: 'dockhand', name: 'Nell Tarrow', locationId: 'docks', createdAt: now, updatedAt: now },
      { id: 'lurker', name: 'Corvin Ash', locationId: 'docks', createdAt: now, updatedAt: now },
    ])
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Docks (H2)', 'the party\'s tab at the docks')
    await list('cast')
    await until(() => ['orryn', 'dockhand', 'lurker'].every(id => document.querySelector(`.play-cast-npc[data-row="npc:${id}"]`)), 'the docks\' NPCs in Cast')
    const castMenuOf = async (id, item) => {
      await mouse(`.play-cast-npc[data-row="npc:${id}"]`, 'contextmenu', { button: 2 })
      await until(i => [...document.querySelectorAll('[role="menu"] button')].some(b => b.textContent.startsWith(i)), item + ' in the Cast menu', item)
      return js(() => [...document.querySelectorAll('[role="menu"] button')].map(b => b.textContent).join('|'))
    }
    // Move to… and With the party; no Hidden (the map never shows NPCs, so there is nothing to hide them from).
    const lurkerMenu = await castMenuOf('lurker', 'With the party')
    if (!/Move to…\|With the party/.test(lurkerMenu) || /Hidden/.test(lurkerMenu)) fail('Cast\'s menu for an NPC: ' + lurkerMenu)
    await js(() => document.querySelector('[role="menu"] button')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('[role="menu"]'), 'the menu closed')
    // Move to…: Nell to the inn, her history kept; she leaves the docks' Cast.
    await castMenuOf('dockhand', 'Move to…')
    await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith('Move to…')).click())
    await until(() => !!document.querySelector('.dialog-shell .play-move-npc-picker .play-move-npc-row[data-id="inn"]'), 'the place picker in a dialog')
    await sleep(200)
    await screenshot('out/dashboard-move-npc.png')
    await mouse('.play-move-npc-row[data-id="inn"]', 'dblclick')
    await until(async () => { const n = await window.api.entity.get('npc', 'dockhand'); return n.locationId === 'inn' && n.placeHistory?.[0]?.locationId === 'docks' }, 'Nell moved to the inn, the docks in her history')
    await until(() => !document.querySelector('.dialog-shell') && !document.querySelector('.play-cast-npc[data-row="npc:dockhand"]'), 'Nell gone from the docks\' Cast')
    // With the party: Orryn goes with the tab's first PC, in the Companions band after the PCs and beside the group's chips.
    await castMenuOf('orryn', 'With the party')
    await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith('With the party')).click())
    await until(async () => (await window.api.entity.get('npc', 'orryn')).with === 'brannoc', 'Orryn with Brannoc')
    await until(() => !!document.querySelector('.play-cast-companion[data-row="npc:orryn"]') && [...document.querySelectorAll('.play-cast .play-band')].map(b => b.textContent).join('|').endsWith('PCs|Companions')
      && !!document.querySelector('.play-toolbar .npc-chip[data-npc="orryn"]'), 'Orryn in the Companions band and beside the group\'s chips')
    if (await js(() => document.querySelector('.play-cast-companion[data-row="npc:orryn"] .play-cast-why')?.textContent) !== 'With Brannoc') fail('The companion\'s reason: ' + await js(() => document.querySelector('.play-cast-companion .play-cast-why')?.textContent))
    await sleep(200)
    await screenshot('out/dashboard-companion.png')
    // The Player window's map: the PCs alone, at the docks with Orryn, Nell and Corvin, and at the chapel with Brother
    // Ansel: no NPC chip or name of any (known-as or real).
    const pw2 = await playerWindow()
    // Its points are keyed opaquely (no place id reaches players): mapped back to the fixture's ids here.
    const placeOf = placeIdsOf(['docks', 'chapel', 'inn', 'cellar', 'market', 'oldmill'])
    const playerMapNow = async () => (await pw2.webContents.executeJavaScript(`[[...document.querySelectorAll('.player-map .player-marker')].map(p => [p.dataset.id, [...p.querySelectorAll('.party-chip')].map(c => c.dataset.pc ?? 'npc').join('+')]), document.querySelectorAll('.player-map .npc-chip').length, /Orryn|sellsword|Nell|Corvin|Ansel|Maud/.test(document.querySelector('.player-map')?.outerHTML ?? '')]`))
    const untilPlayerPcs = async (want, what) => {
      let got
      for (let i = 0; i < 60; i++) {
        got = await playerMapNow().catch(() => null)
        if (got && got[0].map(([id, pcs]) => placeOf(id) + ':' + pcs).sort().join(', ') === want && got[1] === 0 && !got[2]) return
        await sleep(100)
      }
      fail(`The Player window's map: ${JSON.stringify(got)}, not ${want} and no NPCs (${what})`)
    }
    await js(() => document.querySelector('.play-place .play-place-show-map').click())
    // (The town's map is a sketch: the revealed inn is a plain dot, and so is the mill, revealed when Vela went there.)
    await untilPlayerPcs('chapel:vela, docks:brannoc+ilsa, inn:, oldmill:', 'the PCs at the docks and the chapel, no NPCs')
    // The party moves to the inn: Orryn follows (his history kept); still no NPC there for players.
    await list('nearby')
    await click('.play-nearby-row[data-row="inn"] .play-move')
    await until(async () => { const n = await window.api.entity.get('npc', 'orryn'); return n.locationId === 'inn' && n.placeHistory?.[0]?.locationId === 'docks' }, 'Orryn following Brannoc to the inn')
    await untilPlayerPcs('chapel:vela, docks:, inn:brannoc+ilsa, oldmill:', 'the PCs at the inn with Orryn, Nell and Maud, no NPCs; the docks they left revealed')
    await playerShot('out/dashboard-player-npcs.png')
    // Start combat from the tab: Orryn joins as an ally, with the PCs (his creature, his known-as name to players).
    await js(e => window.api.entity.save('encounter', e), { id: 'inn-brawl', name: 'Brawl', tags: [], creatures: [{ compendiumId: 'monster9003', count: 2 }], locationId: 'inn', createdAt: now, updatedAt: now })
    await until(() => !!document.querySelector('.play-place .location-encounter-start'), 'the inn\'s encounter in its Place panel')
    await click('.play-place .location-encounter-start')
    await until(() => document.body.innerText.includes('Roll Initiative') && !!document.querySelector('.initiative-ally'), 'the combat page with an ally')
    if (!(await js(() => /Orryn Vale/.test(document.querySelector('.initiative-ally').textContent) && /Allies/i.test(document.body.innerText)))) fail('Orryn is not in the Allies section: ' + (await js(() => document.body.innerText)).slice(0, 400))
    for (let i = 0; i < 60; i++) { if (await pw2.webContents.executeJavaScript(`!!document.querySelector('.player-ally')`).catch(() => false)) break; await sleep(100) }
    if (!(await pw2.webContents.executeJavaScript(`!!document.querySelector('.player-ally') && /the sellsword/.test(document.body.innerText) && !/Orryn/.test(document.documentElement.outerHTML)`))) fail('The Player window does not show Orryn as an ally by his known-as name')
    await screenshot('out/dashboard-companion-combat.png')
    await playerShot('out/dashboard-companion-combat-player.png')
    await js(() => window.api.combat.end())
    await js(() => window.api.entity.delete('encounter', 'inn-brawl'))
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place'), 'Play after the fight')
    // Leave the party: the companion stays put when the party moves on.
    await list('cast')
    await castMenuOf('orryn', 'Leave the party')
    await js(() => [...document.querySelectorAll('[role="menu"] button')].find(b => b.textContent.startsWith('Leave the party')).click())
    await until(async () => !(await window.api.entity.get('npc', 'orryn')).with, 'Orryn left the party')
    await until(() => !document.querySelector('.play-cast-companion'), 'no Companions band')

    // ── Nearby says where a link is (this place's notes, or the event here); moving to a place open in Notes for
    // reference moves it from Notes to Place: Notes shows what was under it ──
    await press('1', { ctrlKey: true })
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Tidewatch Inn (H1)', 'the party\'s tab at the inn')
    await list('nearby')
    const nearbyWhy = id => js(i => document.querySelector(`.play-nearby-row[data-row="${i}"]`)?.title ?? '', id)
    if (!(await nearbyWhy('chapel')).includes('In this place\'s notes')) fail('The chapel, linked from the inn\'s notes, does not say so: ' + await nearbyWhy('chapel'))
    await js(async () => { const e = await window.api.entity.get('event', 'meet'); await window.api.entity.save('event', { ...e, notes: e.notes + ' He was seen at the [Old Mill](location:oldmill).', updatedAt: new Date().toISOString() }) })
    await until(() => document.querySelector('.play-nearby-row[data-row="oldmill"]')?.classList.contains('play-nearby-linked'), 'the mill linked from the event here')
    if (await nearbyWhy('oldmill') !== 'In A stranger by the fire · Same map') fail('The mill\'s reasons: ' + await nearbyWhy('oldmill'))
    if (!(await js(() => document.querySelector('.play-nearby-row[data-row="oldmill"] .play-nearby-name').textContent)).endsWith(' · In A stranger by the fire')) fail('The mill\'s row: ' + await js(() => document.querySelector('.play-nearby-row[data-row="oldmill"] .play-nearby-name').textContent))
    const underMill = await notesShow()
    await mouse('.play-nearby-row[data-row="oldmill"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'place:oldmill', 'the mill in Notes for reference')
    await click('.play-nearby-row[data-row="oldmill"] .play-move')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Old Mill (H4)', 'the group at the mill')
    await sleep(300)
    // Arriving opened the mill's one open event on top; under it, what was under the mill.
    if (await notesShow() === 'event:mill') { await keyOn('.play-notes .play-panel-body', 'Escape'); await until(() => document.querySelector('.play-notes-body')?.dataset.notes !== 'event:mill', 'Esc from the mill\'s event') }
    if (await notesShow() !== underMill) fail('The mill stayed in Notes after the group moved there: ' + await notesShow() + ', not ' + underMill)

    // ── Previous / next place by key (Place's chevrons at the right end of its title bar, `,` and `.`): the group moves
    // to the neighbour in key order on its map (H1-H4 here), history kept; disabled at an end; a tab with no PCs goes
    // there itself, or to the tab already there ──
    const placeName = () => js(() => document.querySelector('.play-place .sb-name')?.textContent)
    const stepBtn = d => js(d => { const b = document.querySelector(`.play-place .play-place-${d}`); return b ? { disabled: false, title: b.title, text: b.textContent } : { disabled: true, title: '', text: '' } }, d)
    await until(() => !document.querySelector('.play-place .play-place-next'), 'no next at the mill (H4), the last key')
    // Place's one order (2026-12-01): name, pop-out, its page, the Map window, the map on the Player window, the eye, then
    // the steps in fixed slots: at the last key the next one's slot stays (unseen), so the previous keeps the left half.
    { const order = await titleOrder('.play-place .sb-header'); if (order !== 'name,pane-popout,play-place-page,play-map-open,play-place-show-map,play-place-fit,play-place-hidden,play-place-prev,play-place-next-slot') fail('Place\'s title bar is not in its order: ' + order) }
    const halves = () => js(() => { const s = document.querySelector('.play-place .play-place-steps').getBoundingClientRect(), p = document.querySelector('.play-place .play-place-prev')?.getBoundingClientRect(), n = document.querySelector('.play-place .play-place-next')?.getBoundingClientRect(), mid = s.left + s.width / 2
      return { prevLeftHalf: !p || p.right <= mid + 1, nextRightHalf: !n || n.left >= mid - 1, slot: !!document.querySelector(p ? '.play-place .play-place-next-slot' : '.play-place .play-place-prev-slot') || (!!p && !!n) } })
    { const h = await halves(); if (!h.prevLeftHalf || !h.slot) fail('At the last key the previous place moved into the next one\'s slot: ' + JSON.stringify(h)) }
    for (const [t, want] of [['.play-place .play-place-page', 'Locations page'], ['.play-place .play-map-open', 'Map window (m)'], ['.play-place .pane-popout', 'Pop out']])
      if (await js(s => document.querySelector(s)?.title, t) !== want) fail(`${t}'s tooltip is not "${want}": ` + await js(s => document.querySelector(s)?.title, t))
    if (!['Fold (z)', 'Unfold (z)'].includes(await js(() => document.querySelector('.play-place > .sb-header').title))) fail('Place\'s fold tooltip is wrong: ' + await js(() => document.querySelector('.play-place > .sb-header').title))
    if ((await stepBtn('prev')).text !== 'Old Chapel (H3)') fail('The previous place button names its place: ' + (await stepBtn('prev')).text)
    if (!(await js(() => { const h = document.querySelector('.play-place .sb-header'), s = document.querySelector('.play-place .play-place-steps'); return h.getBoundingClientRect().right - s.getBoundingClientRect().right < 12 }))) fail('The previous / next places are not at the right end of Place\'s title bar')
    await click('.play-place .play-place-prev')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Old Chapel (H3)', 'previous: the group at the chapel (H3)')
    if (await pcAt('brannoc') !== 'chapel') fail('Previous did not move Brannoc to the chapel: ' + await pcAt('brannoc'))
    await press(',')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Docks (H2)', ', : the group at the docks (H2)')
    await until(async () => { const p = await window.api.entity.get('player-character', 'brannoc'); return p.locationId === 'docks' && p.placeHistory?.[0]?.locationId === 'chapel' }, 'Brannoc at the docks, the chapel in his history')
    await press('.')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'Old Chapel (H3)', '. : the group back at the chapel')
    await click('.play-place .play-place-next')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Old Mill (H4)', 'next: the group at the mill (H4)')
    await press('.')
    await sleep(300)
    if (await placeName() !== 'The Old Mill (H4)' || await pcAt('brannoc') !== 'oldmill') fail('. at the last key moved the group: ' + await placeName())
    // A tab with no PCs: it goes there itself (no PC moves); onto a place with a tab, that tab is focused.
    await search('Tidewatch Inn', 'play-place-inn')
    await until(() => document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'Tidewatch Inn (H1)', 'a tab with no PCs at the inn')
    const innTab = await focusedTabId()
    if ((await stepBtn('next')).text !== 'The Docks (H2)') fail('A tab with no PCs\' next place button: ' + (await stepBtn('next')).text)
    if (!(await stepBtn('prev')).disabled) fail('A previous place shows at the first key (H1)')
    { const h = await halves(); if (!h.nextRightHalf || !h.slot) fail('At the first key the next place moved into the previous one\'s slot: ' + JSON.stringify(h)) }
    await press('.')
    await until(() => document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'The Docks (H2)', 'the tab with no PCs gone to the docks')
    if (await focusedTabId() !== innTab) fail('The tab with no PCs changed its id')
    if (await pcAt('brannoc') !== 'oldmill') fail('A tab with no PCs moved a PC')
    await press('.'); await press('.')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Old Mill (H4)' && !!document.querySelector('.play-tab[aria-selected="true"]')?.textContent.includes('Brannoc'), 'onto the mill: the party\'s tab focused')
    if (!(await tabIds()).includes(innTab)) fail('The tab with no PCs closed when it reached a tab')
    if (await js(t => document.querySelector(`.play-tab[data-tab="${t}"] .play-tab-name`)?.textContent, innTab) !== 'Old Chapel (H3)') fail('The tab with no PCs is not at the chapel')
    await screenshot('out/dashboard-place-steps.png')
    await js(t => document.querySelector(`.play-tab[data-tab="${t}"]`).parentElement.querySelector('.play-tab-close').click(), innTab)
    await until(t => !document.querySelector(`.play-tab[data-tab="${t}"]`), 'the tab with no PCs closed', innTab)

    // ── An event with several Where places opens in this tab's Notes, wherever its places are (no tab on the first) ──
    await js(async () => { const e = await window.api.entity.get('event', 'bell'); await window.api.entity.save('event', { ...e, where: ['chapel', 'docks'], updatedAt: new Date().toISOString() }) })
    await list('events')
    await until(() => !!document.querySelector('.play-event[data-row="bell"]'), 'the bell among the mill\'s events')
    await mouse('.play-event[data-row="bell"]', 'click')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:bell', 'the bell in the mill tab\'s Notes')
    await sleep(300)
    if (await js(() => document.querySelectorAll('.play-tab').length) || await placeName() !== 'The Old Mill (H4)') fail('An event with several Where places opened a tab: ' + (await tabs()).join('|'))
    // A button per Where place in its title bar; a click moves the group there, as the step buttons do.
    const eventPlaces = () => js(() => [...document.querySelectorAll('.play-notes .story-event-pane .play-event-place')].map(b => b.textContent).join(','))
    if (await eventPlaces() !== 'Old Chapel (H3),The Docks (H2)') fail('The bell\'s place buttons: ' + await eventPlaces())
    // A tab with no PCs: the button moves the tab itself (no PC moves).
    await search('Tidewatch Inn', 'play-place-inn')
    await until(() => document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'Tidewatch Inn (H1)', 'a tab with no PCs at the inn, for the bell')
    const freeTab = await focusedTabId()
    await search('bell tolls', 'play-event-bell')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:bell', 'the bell in the inn tab with no PCs')
    await js(() => [...document.querySelectorAll('.play-notes .play-event-place')].find(b => b.textContent === 'The Docks (H2)').click())
    await until(() => document.querySelector('.play-tab[aria-selected="true"] .play-tab-name')?.textContent === 'The Docks (H2)', 'the tab with no PCs gone to the docks by the bell\'s button')
    if (await focusedTabId() !== freeTab || await pcAt('brannoc') !== 'oldmill') fail('The bell\'s button in a tab with no PCs moved a PC or changed tabs')
    await js(t => document.querySelector(`.play-tab[data-tab="${t}"]`).parentElement.querySelector('.play-tab-close').click(), freeTab)
    await until(() => !document.querySelector('.play-tabs') && document.querySelector('.play-place .sb-name')?.textContent === 'The Old Mill (H4)', 'back to the party\'s tab at the mill')
    await until(() => document.querySelector('.play-notes-body')?.dataset.notes === 'event:bell', 'the bell still in the party\'s Notes')
    await js(() => [...document.querySelectorAll('.play-notes .play-event-place')].find(b => b.textContent === 'The Docks (H2)').click())
    await until(() => document.querySelector('.play-place .sb-name')?.textContent === 'The Docks (H2)', 'the group at the docks by the bell\'s button')
    await until(async () => { const p = await window.api.entity.get('player-character', 'brannoc'); return p.locationId === 'docks' && p.placeHistory?.[0]?.locationId === 'oldmill' }, 'Brannoc at the docks, the mill in his history')
    // The group's place has no button of its own now.
    await until(() => [...document.querySelectorAll('.play-notes .story-event-pane .play-event-place')].map(b => b.textContent).join(',') === 'Old Chapel (H3)', 'the bell\'s buttons without the docks')
    // On the Story page, none.
    await nav('Story')
    await until(() => !!document.querySelector('.story-page, .story-event-pane, [class*="story"]'), 'the Story page')
    if (await js(() => !!document.querySelector('.play-event-place'))) fail('The Story page shows place buttons')
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place'), 'Play again')

    // ── Around: an event anywhere in a place holding this one, up to (not) the top level, shown with that place ──
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [loc('loft', 'Mill Loft', { parentId: 'oldmill', key: '1' }), loc('bin', 'Grain Bin', { parentId: 'loft', key: '1' })])
    await js(e => window.api.entity.save('event', e), event('everywhere', '9', 'Rumours all over town', { partId: await js(() => window.api.entity.list('part').then(ps => ps[0].id)), where: [rootId] }))
    await js(() => Promise.all(['brannoc', 'ilsa', 'vela'].map(async id => { const p = await window.api.entity.get('player-character', id); await window.api.entity.save('player-character', { ...p, locationId: 'bin', updatedAt: new Date().toISOString() }) })))
    await until(() => document.querySelector('.play-place .sb-name')?.textContent.startsWith('Grain Bin'), 'the group in the grain bin')
    await list('events')
    await until(() => !!document.querySelector('.play-event-band-around'), 'the Around band in the grain bin')
    const around = await eventBands()
    if (!around.includes('Around:mill@The Old Mill (H4)') || around.includes('everywhere')) fail('The grain bin\'s events (the mill\'s event Around, two levels up; never the top level\'s): ' + around)
    {
      const order = around.split('|').map(b => b.split(':')[0]), i = order.indexOf('Around')
      if (order.slice(0, i).some(b => b !== 'Here' && b !== 'Pulled in') || order.slice(i + 1).some(b => b !== 'Next' && b !== 'Nearby')) fail('Around is not after Here and Pulled in, before Next and Nearby: ' + around)
    }
    await screenshot('out/dashboard-around.png')

    // ── Moving the group reveals where it goes: a hidden shed in a hidden yard, both revealed (never the top level);
    // the Place panel's eye hides and shows it again ──
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [loc('yard', 'Brine Yard', { parentId: rootId, key: '5', mapPos: { x: 0.85, y: 0.15 } }), loc('shed', 'Net Shed', { parentId: 'yard', key: '1' })])
    await js(c => window.api.entity.save('connection', c), { id: 'bin-shed', a: 'bin', b: 'shed', createdAt: now, updatedAt: now })
    await list('nearby')
    await click('.play-nearby-row[data-row="shed"] .play-move')
    await until(() => document.querySelector('.play-place .sb-name')?.textContent.startsWith('Net Shed'), 'the group in the shed')
    await until(async () => (await window.api.entity.get('location', 'shed')).revealed === true && (await window.api.entity.get('location', 'yard')).revealed === true, 'the shed and the yard holding it revealed by the move')
    if (await js(id => window.api.entity.get('location', id).then(l => !!l.revealed), rootId)) fail('A move revealed the top level')
    // One reveal pattern (2026-12-01): the icon is the state (eye shown, eye-off hidden), no pressed tint, the state in its label.
    const placeEye = () => js(() => { const b = document.querySelector('.play-place .play-place-hidden'); return b && [b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), b.title].join('|') })
    const placeEyeIcon = () => js(() => document.querySelector('.play-place .play-place-hidden svg')?.innerHTML)
    if (await placeEye() !== '|Shown to players|Shown to players') fail('The Place panel\'s eye for the revealed shed: ' + await placeEye())
    const shownIcon = await placeEyeIcon()
    await click('.play-place .play-place-hidden')
    await until(async () => !(await window.api.entity.get('location', 'shed')).revealed && document.querySelector('.play-place .play-place-hidden')?.title.startsWith('Hidden from players'), 'the shed hidden by the eye')
    if (await placeEye() !== '|Hidden from players (shown while PCs are there)|Hidden from players (shown while PCs are there)') fail('The Place panel\'s eye for the hidden shed: ' + await placeEye())
    if (await placeEyeIcon() === shownIcon) fail('The Place panel\'s eye did not change its icon when hidden')
    await click('.play-place .play-place-hidden')
    await until(async () => (await window.api.entity.get('location', 'shed')).revealed === true, 'the shed shown again by the eye')
    // On the hidden Player window (the top level's sketch, the map holding the shed): the yard's marker with the group,
    // and after the group goes back to the grain bin, the revealed yard as a plain dot.
    {
      const pw = await playerWindow()
      if (await js(() => document.querySelector('.play-place .play-place-show-map')?.getAttribute('aria-pressed')) !== 'true') await click('.play-place .play-place-show-map')
      const yardOf = placeIdsOf(['yard', 'oldmill'])
      const markers = () => pw.webContents.executeJavaScript(`[...document.querySelectorAll('.player-map .player-marker')].map(p => p.dataset.id + ':' + p.querySelectorAll('.party-chip').length)`).then(ms => ms.map(m => { const [id, n] = m.split(':'); return yardOf(id) + ':' + n }).filter(m => /^(yard|oldmill):/.test(m)).sort().join(', ')).catch(() => null)
      const untilMarkers = async (want, what) => { let got; for (let i = 0; i < 60; i++) { got = await markers(); if (got === want) return; await sleep(100) } fail(`The Player window's markers: ${got}, not ${want} (${what})`) }
      await untilMarkers('oldmill:0, yard:3', 'the group in the shed, inside the yard (the mill revealed before)')
      await list('nearby')
      await click('.play-nearby-row[data-row="bin"] .play-move')
      await until(() => document.querySelector('.play-place .sb-name')?.textContent.startsWith('Grain Bin'), 'the group back in the grain bin')
      await untilMarkers('oldmill:3, yard:0', 'the revealed yard a plain dot once the group has left')
    }

    // Closed, the miniature still shows what the Player window would (16:9, the size it opens at), and says so.
    {
      const before = await miniView()
      const pw = await playerWindow()
      pw.close()
      await until(() => document.querySelector('.play-player .play-player-what')?.title.startsWith('Closed: what it would show') && document.querySelector('.play-mini-frame')?.hasAttribute('data-closed'), 'the panel saying the Player window is closed')
      if (await miniView() !== before) fail('Closing the Player window changed the miniature: ' + await miniView())
      const shape = await js(() => { const r = document.querySelector('.play-mini-frame').getBoundingClientRect(); return r.width / r.height })
      if (Math.abs(shape - 16 / 9) > 0.02) fail('The closed miniature is not 16:9: ' + shape)
    }
    if (captures) fail(`The Player window was captured ${captures} times`)
    const confirms = await js(() => window.__confirms)
    if (confirms.length) fail('Unexpected confirms: ' + confirms.join(' | '))
    console.log('DASHBOARD_SMOKE_OK: moving the group revealing where it goes and the places holding it (the Place panel\'s eye hiding and showing it), an event set elsewhere opening in this tab\'s Notes with a button per Where place in its title bar (out/dashboard-event-place.png; a click moving the group with history, or a tab with no PCs itself; several places, several buttons; none on the Story page), an event with several Where places opening in this tab, the Around band (an event of the place two levels up, never the top level\'s: out/dashboard-around.png), previous / next place by key (Place\'s chevrons and , / ., the group moved with history, disabled at the ends, a tab with no PCs going there itself or to the tab there: out/dashboard-place-steps.png), Nearby saying where a link is (this place\'s notes, an event here), a place open in Notes leaving it when the group moves there, NPCs and companions (Cast\'s Move to…: out/dashboard-move-npc.png; With the party, the Companions band and the group\'s chips: out/dashboard-companion.png; the companion following its PC with history; the Player window\'s map with the PCs alone, never an NPC: out/dashboard-player-npcs.png; the companion joining combat as an ally, by its known-as name to players: out/dashboard-companion-combat.png, out/dashboard-companion-combat-player.png; Leave the party), tabs with no PCs (the search\'s place elsewhere opening a focused one, the PCs\' tab untouched, × closing it, the party moving there merging into its tab, a PC joining one, out/dashboard-no-pc-tab.png, out/dashboard-merged.png), arriving opening the one open event there (none with two), pinned notes shared by the tabs (the pin, the Pinned menu with recently viewed, Delete unpinning, Alt+1-9), two notes popped out into windows staying on them while Notes shows a third, surviving another page (out/dashboard-pins.png, out/dashboard-note-window.png), the Player window following the group (The party is here, Nearby pins; banner and map; out/dashboard-follow-map.png), an event\'s banner shown from Notes until the group moves (out/dashboard-event-banner.png), the stage (double click and Shift+Enter in Cast, 1-9, Shift+1, x, Clear stage, two sides facing each other, Stage left / right, a drag across the middle, six fanning out, entering already facing their way, turning to leave, a hidden name plate then revealed, a drag reordering, clicks on its portraits (speak, Shift+click a plain click, double click off, Open in the menu showing it in Notes, a drag never a click), combat hiding it, Ctrl+Z; out/dashboard-stage.png, out/dashboard-stage-player-4.png, out/dashboard-stage-player-6.png, out/dashboard-stage-player-speaking.png), the Player window per tab, one tab together, moving some PCs opening a focused tab, Ctrl+Tab and Ctrl+N, combat from a tab (its group only, its place\'s banner; from a tab with no PCs a dialog asking which join, Esc starting nothing, an unticked PC left out: out/dashboard-combat-pcs.png), tabs unchanged after combat, Came from merging the tabs, events listed and shown in Notes by a click (j/k, Enter, Esc; clicking through rows of every list one preview entry; a double click in Cast staging; each note shown as Notes itself, one title bar with the Notes icons first: out/dashboard-notes-event.png, out/dashboard-notes-pc.png, out/dashboard-notes-creature.png), Done and reveal undone by Ctrl+Z, Cast rows opening in Notes (no icons on them, why at the right, Mentioned only from the event open in Notes or a pulled event, a long name whole; an added NPC removed by its menu and by Del; the reveal from a stage portrait\'s menu: out/dashboard-portrait-menu.png, out/dashboard-cast-long-name.png), a pulled event from the quick search, a place opened for reference, Play for viewing (no editing controls in Notes for an event, an NPC, a place, a creature or a PC; one arrow each opening its page; a long event name keeping the Notes title bar one line: out/dashboard-notes-long-name-1366.png, out/dashboard-notes-long-name-1920.png; double click still editing the place\'s notes), no scrolling at 1366×768 and 1920×1080, the lists panel as tabs ([ and ], p, a condition added from Party) popped out whole, Place over Notes in one column (sized to content, capped at 40%, taking the column with nothing in Notes, folded by click and z per tab: out/dashboard-no-description-*.png, out/dashboard-long-description-*.png, out/dashboard-folded-*.png, out/dashboard-notes-empty-*.png), the right column\'s width and Party on one line, the Dead toggle on Play, the Map window for viewing; screenshots out/dashboard-1366.png, out/dashboard-1366-dark.png, out/dashboard-split.png, out/dashboard-notes-place.png, out/dashboard-1920.png, out/dashboard-1920-dark.png, out/dashboard-cast-window.png, out/dashboard-party.png, out/dashboard-map.png')
    clearTimeout(timeout)
    finish(0)
  } catch (e) {
    console.error(e)
    finish(1)
  }
})
