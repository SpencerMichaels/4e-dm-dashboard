// Story data (docs/story-and-npcs-plan.md, step 5), end to end: a new adventure's one Arc and Part; a place's Part as a
// line of its summary (its level chip with its source, no warning without a Part, the chevron's menu of Parts,
// Part ▸ in a place's menu, a place inside one taking its Part "from" it, Inherit); the Rewards page's rows as Parts
// (level, Part link) and the pane's encounters, quest and treasure, + Part, a quest and loose treasure going into the Part from its
// pane on the Story page, the first level and designed party size changed in place; the encounter builder's frame from its Part ("Part 2 · L4 · Part mark · for 4 PCs") with today's PCs beside it; (R4) a Part's plans per level ("shared with Part 2"), a slot of another
// level's plan flagged in the plan and on Rewards, planned XP per level, and a When event's fight following the party (its chip, rated at the party's level); a target encounter level set in place in the builder, an empty encounter counted at its budget on Rewards and its pill the target's, hollow;
// (R5) level marks set from a menu, edited by double click and removed on a Part, an event and a place, a conflicting
// mark's warning, no ≈XP marks, two Parts under way pinned and named on Play, and one Arc's Parts table without headers;
// (R6) a quest on an event (+ Quest in its pane, at the event's level on Rewards, Done granting its reward)
// the main commands that change Parts, never refusing (insert anywhere, move, delete leaving the content in
// no Part, the last Part and Arc too); an adventure from before Parts migrated when it opens (through the first Story
// migration and then Revision 2's, Parts per level becoming level marks); and (step 6) an adventure with a
// Location event migrated when it opens: the story event on the Story page, "Events here" on the place it links, its
// encounter on Rewards, its fight on the event's banner, End Combat granting its treasure; and (step 6b) the Story page: the
// Parts table by Arc with the pin, levels from marks, select, open and back, + Part, New Part before / after anywhere,
// a Part dragged by its grip into another Arc, the delete confirm, + Arc; a Part's storyline with + Event, renames in place, When, Done, the XP
// dividers, Connect to… with Leads to and Comes after, Move to Part, an NPC's link in place with Esc back; the NPCs page
// grouped by Part; the button audit on it; a one-shot (one Part: the Story page is its Part, named by the adventure, no
// way up, ⋯ editing the first level and size and adding a Part; Play naming no Part); and (step 7) where the story is (Locations falling back to a frontier
// event's place, Play's Part, Story opening on it) and the storyline graph (the toggle, cards, labelled links, the
// XP pills, a plain drag and Ctrl+Z, a new event by double click, a right drag and the link handle connecting, a stub to
// another Part), and (step 9) the event pane popped out into its own window (the placeholder, the window following
// the selection, an NPC in place there with Esc back, its menu, an event link selecting on the page, a place link
// opening Locations in the main window, closing it) and a Part's pane brought back. Invented content only. Windows
// are hidden and render offscreen (popped-out ones are hidden too). Run with `npm run test:ui -- story`
// (or `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const root = mkdtempSync(join(tmpdir(), '4e-story-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
// Published content: the invented fixture pack (test-content.cjs), never the DM's install.
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
// The build to test: $FOUR_E_OUT_DIR (`npm run test:ui` builds a private one per run), else out/.
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const { auditButtons } = require('./button-audit.cjs')
const { popoutHelpers } = require('./popout-helpers.cjs')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Story smoke timed out'); finish(1) }, 420000)

const now = new Date().toISOString()
const loc = (id, name, more = {}) => ({ id, name, description: '', tags: [], createdAt: now, updatedAt: now, ...more })

app.whenReady().then(async () => {
  try {
    let win
    for (let i = 0; i < 100; i++) { win = BrowserWindow.getAllWindows()[0]; if (win && !win.webContents.isLoading()) break; await sleep(100) }
    const wc = win.webContents
    wc.on('console-message', (_e, level, message) => { if (level >= 2) console.error('renderer:', message) })
    await sleep(1000)
    const js = (fn, ...args) => wc.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
    // `crop`: a region of the window, enlarged 4x (a close-up).
    const screenshot = async (path, crop) => {
      let f = null
      const on = (_e, _dirty, image) => { f = image }
      wc.on('paint', on)
      wc.invalidate()
      for (let i = 0; i < 50 && !f; i++) await sleep(100)
      wc.off('paint', on)
      if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), (crop ? f.crop(crop).resize({ width: crop.width * 4 }) : f).toPNG())
    }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/story-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    const nav = label => js(l => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith(l)).click(), label)
    // Play's Party panel (with where the party and the story are) is a window of its own on the dashboard (Party, or p).
    const partyHelpers = popoutHelpers(BrowserWindow, sleep)
    const partyWindow = async () => {
      await nav('Play')
      await until(() => !!document.querySelector('.play-dashboard .play-list-tab[data-list="party"]'), 'the dashboard'); await js(() => document.querySelector('.play-list-tab[data-list="party"]').click()); await until(() => !!document.querySelector('.play-dashboard .play-party'), 'the Party list')
      const w = await partyHelpers.popped(() => js(() => document.querySelector('.play-dashboard .play-party .pane-popout').click()))
      await partyHelpers.puntil(w, () => !!document.querySelector('.play-party'), 'the Party window')
      return w
    }
    const closeWindow = async w => { w.close(); await sleep(400) }
    const mouse = (sel, type, opts = {}) => js((s, t, o) => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, ...o })) }, sel, type, opts)
    const typeInPlace = text => js(t => { const el = document.activeElement; document.execCommand('insertText', false, t); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) }, text)
    const menuItem = label => js(l => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent.startsWith(l)).click(), label)
    // The Parts in reading order: by their Arc's order (none last), then their own.
    const parts = async () => {
      const [ps, as] = await js(() => Promise.all([window.api.entity.list('part'), window.api.entity.list('arc')]))
      const rank = p => { const a = as.find(x => x.id === p.arcId); return a ? a.order : Infinity }
      return ps.sort((a, b) => rank(a) - rank(b) || a.order - b.order || a.id.localeCompare(b.id))
    }
    const setMark = (id, levelMark) => js((id, m) => window.api.entity.get('part', id).then(p => window.api.entity.save('part', { ...p, levelMark: m })), id, levelMark)
    const partLine = () => js(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent)
    const rows = () => js(() => [...document.querySelectorAll('.rewards-level-row')].map(r => r.querySelector('.rewards-cell-level').textContent + ' ' + (r.querySelector('.rewards-part-link')?.textContent ?? '–')).join(' | '))

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    const adventureId = await js(async () => { const c = await window.api.adventure.create('Bell of Harrowmere'); await window.api.adventure.open(c.id); return c.id })
    await sleep(800)

    // ── A new adventure: one Arc ("Arc 1") and one unnamed Part with no mark, from level 1, designed for five PCs ──
    const arcs = await js(() => window.api.entity.list('arc'))
    const [first] = await parts()
    const adventure = await js(() => window.api.adventure.list().then(l => l[0]))
    if (arcs.length !== 1 || arcs[0].name !== 'Arc 1' || (await parts()).length !== 1 || first.name !== '' || 'levelMark' in first || first.arcId !== arcs[0].id || adventure.startLevel !== 1 || adventure.partySize !== 5 || adventure.storyVersion !== 3)
      fail('A new adventure does not start with Arc 1 and one Part at level 1: ' + JSON.stringify({ arcs, first, adventure }))

    // ── A place's Part: the chapel's fight and no Part is flagged; the chevron sets it; the town's menu sets the town's ──
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('town', 'Harrowmere', { description: 'A fishing town on a drowned coast.' }),
      loc('chapel', 'Old Chapel', { parentId: 'town', key: '1' }),
      loc('inn', 'Tidewatch Inn', { parentId: 'town', key: '2' }),
    ])
    await js(e => window.api.entity.save('encounter', e), { id: 'chapel-fight', name: '', tags: [], createdAt: now, updatedAt: now, locationId: 'chapel', creatures: [{ compendiumId: 'monster9002', count: 2 }] })
    await sleep(300)
    await nav('Locations')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="town"]'), 'the top level')
    await mouse('.location-table .location-row[data-id="town"]', 'dblclick')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="chapel"]'), "the town's page")
    // The inn has nothing: no Part line.
    await js(() => document.querySelector('.location-table .location-row[data-id="inn"]').click())
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Tidewatch Inn', 'the inn selected')
    if (await js(() => !!document.querySelector('.location-summary .location-fact-part'))) fail('A place with no Part and no encounter has a Part line')
    await js(() => document.querySelector('.location-table .location-row[data-id="chapel"]').click())
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Old Chapel', 'the chapel selected')
    // No Part is nothing missing (Revision 2): it derives its level, from the start; no warning.
    await until(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent === 'L1 · start', "the chapel's level line")
    if (await js(() => !!document.querySelector('.location-summary .location-fact-part .level-warning'))) fail('A place with no Part is still flagged')
    if (await js(() => document.querySelector('.location-summary .location-fact-part .level-chip')?.title) !== "Level 1, the adventure's start") fail('The level chip\'s tooltip is wrong: ' + await js(() => document.querySelector('.location-summary .location-fact-part .level-chip')?.title))
    await sleep(200)
    await screenshot('out/story-place-no-part.png')
    await js(() => document.querySelector('.location-summary .location-part-pick').click())
    await until(() => !!document.querySelector('.location-menu .location-part-choice'), 'the menu of Parts')
    const choices = await js(() => [...document.querySelectorAll('.location-menu button')].map(b => b.textContent).join())
    if (choices !== 'Part 1 · L1,None') fail('The menu of Parts is wrong: ' + choices)
    await menuItem('Part 1 · L1')
    await until(id => window.api.entity.get('location', 'chapel').then(l => l.partId === id), "the chapel's Part saved", first.id)
    await until(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent === 'Part 1 · L1 · start' && !document.querySelector('.location-summary .level-warning'), "the chapel's Part line")
    // The town's menu: Part ▸ Part 1; then the chapel inherits it ("from Harrowmere") once it clears its own.
    await nav('Locations')
    // It opens at the page shown last (the town's): its back arrow goes up to the top level.
    await until(() => !!document.querySelector('.location-table .location-row[data-id="chapel"]') && !!document.querySelector('.location-map-up'), 'the town\'s page again')
    await js(() => document.querySelector('.location-map-up').click())
    await until(() => !!document.querySelector('.location-table .location-row[data-id="town"]'), 'the top level again')
    await js(() => { const r = document.querySelector('.location-table .location-row[data-id="town"]'), b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 5 })) })
    await until(() => !!document.querySelector('.location-menu .location-menu-part'), "the town's menu with Part")
    await js(() => document.querySelector('.location-menu .location-menu-part').click())
    await until(() => !!document.querySelector('.location-menu .location-part-choice'), 'the Part submenu')
    await menuItem('Part 1 · L1')
    await until(id => window.api.entity.get('location', 'town').then(l => l.partId === id), "the town's Part saved", first.id)
    await mouse('.location-table .location-row[data-id="town"]', 'dblclick')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="chapel"]'), "the town's page again")
    // The town's own pane shows its Part too.
    await until(() => document.querySelector('.location-here-facts .location-fact-part .location-fact-text')?.textContent === 'Part 1 · L1 · start', "the town's own Part line")
    await js(() => document.querySelector('.location-table .location-row[data-id="chapel"]').click())
    await until(() => !!document.querySelector('.location-summary .location-part-pick'), 'the chapel selected again')
    await js(() => document.querySelector('.location-summary .location-part-pick').click())
    await until(() => !!document.querySelector('.location-menu .location-part-clear'), 'the menu with Inherit')
    if (await js(() => document.querySelector('.location-menu .location-part-clear').textContent) !== 'Inherit (Part 1 · L1)') fail('Inherit is not offered')
    await js(() => document.querySelector('.location-menu .location-part-clear').click())
    await until(() => window.api.entity.get('location', 'chapel').then(l => !('partId' in l)), "the chapel's own Part cleared")
    await until(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent === 'Part 1 · L1 · start' && document.querySelector('.location-summary .location-part-text')?.title === 'Part 1, as Harrowmere', 'the inherited Part')
    await sleep(200)
    await screenshot('out/story-place-part.png')

    // ── Rewards: a row per Part; a Part is built on the Story page (+ Part, a quest and loose treasure in its pane) ──
    await nav('Rewards')
    await until(() => !!document.querySelector('.rewards-level-row'), 'the Rewards page')
    if (await rows() !== '1 Part 1') fail('The Rewards rows are wrong: ' + await rows())
    // The chapel's fight is in Part 1, through the town; its place links to its page.
    await until(() => [...document.querySelectorAll('.level-encounter-row')].some(r => r.textContent.includes('Old Chapel') && r.querySelector('.level-encounter-place')?.textContent === 'Old Chapel (1)'), "Part 1's encounter")
    if (await js(() => [...document.querySelectorAll('.rewards-page button')].some(b => b.textContent.trim().startsWith('+')))) fail('The Rewards page still builds')
    // ── A one-shot (one Part): the Story page is its Part, named by the adventure, with no way up; ⋯ edits the first
    // level and size and adds a Part, which makes it an ordinary adventure. Play's Party line names no Part. ──
    await js((p, n) => window.api.entity.save('event', { id: 'toll', partId: p, number: '1', name: 'The bell tolls', notes: '', createdAt: n, updatedAt: n }), first.id, now)
    await js(p => window.api.entity.save('player-character', p), { id: 'oona', name: 'Oona', playerName: '', level: 1, active: true, locationId: 'chapel', createdAt: now, updatedAt: now })
    { const w = await partyWindow()
      await partyHelpers.puntil(w, () => !!document.querySelector('.home-party-where .home-party-places'), "the Party's where line")
      if (await partyHelpers.pjs(w, () => !!document.querySelector('.home-story-part'))) fail("The Party names a one-shot's Part")
      await closeWindow(w) }
    await nav('Story')
    await until(() => document.querySelector('.story-part-page .story-bar .story-adventure-name')?.textContent === 'Bell of Harrowmere', "the one-shot's Part, named by the adventure")
    if (await js(() => !!document.querySelector('.story-up, .story-path, .story-parts'))) fail('A one-shot shows a way up to the Parts')
    const oneShotBar = () => js(() => document.querySelector('.story-bar-right')?.textContent.replace(/\u00a0/g, ' '))
    if (await oneShotBar() !== 'Level 1For 5 PCs · 1 today') fail("The one-shot's name bar is wrong: " + await oneShotBar())
    if (await js(() => document.querySelector('.story-part-pane .story-part-pane-name')?.textContent) !== 'Bell of Harrowmere') fail("The one-shot's pane is not named by the adventure")
    // Esc with nothing selected stays.
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await sleep(300)
    if (await js(() => !document.querySelector('.story-part-page') || !!document.querySelector('.story-parts'))) fail('Esc left the one-shot\'s Part')
    // ⋯ › First level… and Designed for… PCs edit them in the bar.
    const oneShotMore = async item => {
      await js(() => document.querySelector('.story-one-shot-more').click())
      await until(c => !!document.querySelector('.location-menu .' + c), 'the one-shot menu', item)
      await js(c => document.querySelector('.location-menu .' + c).click(), item)
    }
    await oneShotMore('story-one-shot-level')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'First level', 'the first level being edited from ⋯')
    await typeInPlace('2')
    await until(() => document.querySelector('.story-bar-right .story-bar-level')?.textContent.replace(/\u00a0/g, ' ') === 'Level 2', 'the one-shot at level 2')
    await oneShotMore('story-one-shot-size')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Party size', 'the size being edited from ⋯')
    await typeInPlace('6')
    await until(() => window.api.adventure.list().then(l => l[0].partySize === 6 && l[0].startLevel === 2), 'the size and first level saved')
    await until(() => document.querySelector('.story-bar-right .story-size')?.textContent.replace(/\u00a0/g, ' ') === 'For 6 PCs · 1 today', 'the size in the bar')
    // Double click edits the level too: back to 1.
    await mouse('.story-bar .story-start-level', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'First level', 'the first level being edited by double click')
    await typeInPlace('1')
    await until(() => document.querySelector('.story-bar-right .story-bar-level')?.textContent.replace(/\u00a0/g, ' ') === 'Level 1', 'the one-shot at level 1 again')
    // The adventure's name, renamed in the bar (and back).
    await mouse('.story-bar .story-adventure-name', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Adventure name', 'the adventure name being edited')
    await typeInPlace('Bell of Harrowmere!')
    await until(() => window.api.adventure.list().then(l => l[0].name === 'Bell of Harrowmere!') && document.querySelector('.story-bar .story-adventure-name')?.textContent === 'Bell of Harrowmere!', 'the adventure renamed')
    if ((await parts())[0].name !== '') fail('Renaming a one-shot renamed its Part')
    await js(() => window.api.adventure.update({ name: 'Bell of Harrowmere' }))
    { const bad = await js(auditButtons); if (bad.length) fail(`Buttons that read as plain text on a one-shot's Story page:\n${bad.join('\n')}`) }
    await js(() => document.querySelector('.story-one-shot-more').click())
    await until(() => !!document.querySelector('.location-menu .story-one-shot-add-part'), 'the one-shot menu')
    await sleep(200)
    await screenshot('out/story-one-shot-menu.png')
    // + Part: an ordinary adventure, still on Part 1, with the way up.
    await js(() => document.querySelector('.location-menu .story-one-shot-add-part').click())
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 1' && !!document.querySelector('.story-up') && !!document.querySelector('.story-path'), 'Part 1 of an ordinary adventure')
    await js(() => document.querySelector('.story-up').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 2, 'the Parts table')
    await js(() => document.querySelectorAll('.story-part-row')[1].click())
    await until(() => document.querySelectorAll('.story-part-row').length === 2 && document.querySelector('.story-part-pane .story-part-pane-name')?.textContent === 'Part 2', 'the new Part, selected')
    { const w = await partyWindow()
      await partyHelpers.puntil(w, () => document.querySelector('.home-story-part')?.textContent === 'Part 1', "the Party's Part with two")
      await closeWindow(w) }
    await js(() => window.api.entity.delete('event', 'toll'))
    await js(() => window.api.entity.delete('player-character', 'oona'))
    await nav('Story')
    await until(() => !!document.querySelector('.story-parts'), 'the Parts table again')
    await js(id => document.querySelector(`.story-part-row[data-id="${id}"]`).click(), (await parts())[1].id)
    await until(() => document.querySelector('.story-part-pane .story-part-pane-name')?.textContent === 'Part 2', 'Part 2 selected again')
    const second = (await parts())[1]
    if (second?.name !== '' || second.arcId !== arcs[0].id || 'levelMark' in second) fail('+ Part did not add a Part after the first in the Arc: ' + JSON.stringify(second))
    await js(() => document.querySelector('.story-part-quests .story-add-quest').click())
    await until(() => !!document.querySelector('.story-part-quests .quest-row'), 'the new quest')
    const quest = (await js(() => window.api.entity.list('quest')))[0]
    if (quest?.partId !== second.id || 'level' in quest) fail('The quest is not in the selected Part: ' + JSON.stringify(quest))
    // Its own treasure goes into the Part too.
    await js(() => [...document.querySelectorAll('.story-part-treasure .treasure-others button')].find(b => b.textContent.trim() === '+ Currency').click())
    await until(() => window.api.entity.list('treasure').then(ts => ts.length === 1), 'the treasure')
    const loose = (await js(() => window.api.entity.list('treasure')))[0]
    if (loose.partId !== second.id || 'level' in loose) fail('Loose treasure is not in the selected Part: ' + JSON.stringify(loose))
    // With no mark it is at level 1 too: one row on Rewards, naming both Parts.
    await nav('Rewards')
    await until(() => document.querySelectorAll('.rewards-level-row').length === 1 && document.querySelectorAll('.rewards-part-link').length === 2, 'one level on Rewards, two Parts')
    // A mark on it ("Level 2 from here"): its quest and treasure at level 2, a row of their own.
    await setMark(second.id, 2)
    await until(() => document.querySelectorAll('.rewards-level-row').length === 2, 'two levels on Rewards')
    if (await rows() !== '1 Part 1 | 2 Part 2') fail('The Rewards rows with Part 2 are wrong: ' + await rows())
    await js(() => document.querySelector('.rewards-level-row[data-level="2"]').click())
    await until(() => !!document.querySelector('.rewards-level .level-quest-row') && !!document.querySelector('.rewards-level .level-treasure-row'), "Part 2's quest and treasure on Rewards")
    if (await js(() => document.querySelectorAll('.level-encounter-row').length)) fail('The new Part lists another Part\'s encounter')
    await sleep(300)
    await screenshot('out/story-rewards-parts.png')

    // The first level and the designed size change in place in the adventure's pane: Parts with no mark move with it; a
    // mark stays where the DM put it (below the start: a warning, never a refusal).
    await nav('Story')
    await until(() => !!document.querySelector('.story-parts'), 'the Parts table again')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !!document.querySelector('.story-adventure-pane .story-start-level'), "the adventure's pane")
    await mouse('.story-start-level', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'First level', 'the first level being edited')
    await typeInPlace('3')
    await until(() => document.querySelector('.story-part-row')?.querySelector('.story-part-level-cell').textContent === '3', 'the Parts from level 3')
    if (await js(id => document.querySelector(`.story-part-row[data-id="${id}"]`).querySelector('.story-part-level-cell').textContent, second.id) !== '2') fail('A mark moved with the first level')
    await setMark(second.id, 4)
    await until(id => document.querySelector(`.story-part-row[data-id="${id}"]`)?.querySelector('.story-part-level-cell').textContent === '4', 'Part 2 marked level 4', second.id)
    await mouse('.story-party-size', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Party size', 'the party size being edited')
    await typeInPlace('4')
    await until(() => window.api.adventure.list().then(l => l[0].partySize === 4), 'the designed size saved')
    await nav('Rewards')
    await until(() => document.querySelectorAll('.rewards-level-row').length === 2, 'Rewards again')
    if (await rows() !== '3 Part 1 | 4 Part 2') fail('The rows after the first level changed are wrong: ' + await rows())
    if (await js(() => document.querySelector('.rewards-size')?.textContent) !== 'For 4 PCs') fail('Rewards does not say the designed party size')

    // ── The builder's frame: its Part's level and the designed size; today's PCs beside it when they differ ──
    await js(e => window.api.entity.save('encounter', e), { id: 'vigil', name: 'Chapel Vigil', tags: [], creatures: [], partId: second.id, createdAt: now, updatedAt: now })
    await js(() => document.activeElement?.blur())
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'Chapel Vigil') })
    await until(() => [...document.querySelectorAll('[role="option"]')].some(o => o.textContent.endsWith('Chapel VigilEncounter')), 'the encounter in the command palette')
    await js(() => [...document.querySelectorAll('[role="option"]')].find(o => o.textContent.endsWith('Chapel VigilEncounter')).click())
    await until(() => document.querySelector('.encounter-frame')?.textContent.trim() === 'Part 2 · L4 · Part mark · for 4 PCs', 'the builder\'s frame from its Part')
    if (await js(() => !!document.querySelector('.encounter-level-note'))) fail('The builder shows today\'s party with no PCs')
    const made = await js(() => window.api.entity.get('encounter', 'vigil'))
    if (made?.partId !== second.id || 'level' in made || 'partySize' in made) fail('The new encounter is not in the Part: ' + JSON.stringify(made))
    await js(p => window.api.entity.save('player-character', p), { id: 'brannoc', name: 'Brannoc', playerName: '', level: 3, active: true, createdAt: now, updatedAt: now })
    await until(() => document.querySelector('.encounter-level-note')?.textContent.trim() === '· today 1 PC at level 3', "today's PCs beside the frame")
    await sleep(300)
    await screenshot('out/story-builder-frame.png')

    // ── Revision 2's R4: the treasure plan per level in a Part's pane (shared by the Parts at that level), a slot of
    // another level's plan flagged, planned XP per level, and a When event following the party at run time ──
    // The town marked level 4 (its places with it): Part 1 spans levels 3-4, and level 4 is Part 2's too.
    await js(() => window.api.entity.get('location', 'town').then(l => window.api.entity.save('location', { ...l, levelMark: 4 })))
    // The inn's money filled Parcel 5 of level 3's plan before the mark moved it to level 4.
    await js(t => window.api.entity.save('treasure', t), { id: 'inn-purse', locationId: 'inn', money: { text: 'a fat purse', gp: 120 }, slot: 'dmg:5', slotLevel: 3, createdAt: now, updatedAt: now })
    // A When event in Part 2 with a fight: counted at level 4, fought at the party's level (Brannoc's 3).
    await js((p, n) => window.api.entity.save('event', { id: 'raid', partId: p, number: '1', name: 'Night Raid', when: 'whenever they rest in town', notes: '', createdAt: n, updatedAt: n }), second.id, now)
    await js(e => window.api.entity.save('encounter', e), { id: 'raid-fight', name: 'Raiders', tags: [], eventId: 'raid', creatures: [{ compendiumId: 'monster9002', count: 4 }], createdAt: now, updatedAt: now })
    await nav('Story')
    await until(() => !!document.querySelector('.story-parts'), 'the Parts table for the plans')
    await js(id => document.querySelector(`.story-part-row[data-id="${id}"]`).click(), first.id)
    await until(() => [...document.querySelectorAll('.story-part-treasure')].map(s => s.dataset.level).join() === '3,4', "Part 1's two levels' plans")
    if (await js(() => [...document.querySelectorAll('.story-part-treasure > .location-section-header > .sb-name')].map(n => n.textContent).join()) !== "Level 3's plan,Level 4's plan") fail('The plans are not called by their levels')
    if (await js(() => document.querySelector('.story-part-treasure[data-level="4"] .story-plan-shared')?.textContent) !== 'shared with Part 2') fail("Level 4's plan does not say Part 2 shares it")
    if (await js(() => !!document.querySelector('.story-part-treasure[data-level="3"] .story-plan-shared'))) fail("Level 3's plan says it is shared")
    if (await js(() => document.querySelector('.story-part-pane .story-part-level')?.textContent) !== 'L3-4 · start') fail("Part 1's level chip is wrong: " + await js(() => document.querySelector('.story-part-pane .story-part-level')?.textContent))
    // The inn's purse is at level 4 now: outside level 4's slots, with the warning icon.
    await until(() => document.querySelector('.story-part-treasure[data-level="4"] .treasure-others .level-warning')?.title.startsWith("Fills Parcel 5 of level 3's plan, but is at level 4 now"), 'the slot of another level flagged in the plan')
    await sleep(300)
    await screenshot('out/story-plans-per-level.png')
    { const bad = await js(auditButtons); if (bad.length) fail(`Buttons that read as plain text with two levels' plans:\n${bad.join('\n')}`) }
    // Rewards: the level 4 row flagged; its pane's treasure row flagged; the raid's fight follows the party.
    await nav('Rewards')
    await until(() => document.querySelectorAll('.rewards-level-row').length === 2 && !!document.querySelector('.rewards-level-row[data-level="4"] .rewards-cell-level .level-warning'), 'the level 4 row flagged')
    if (await js(() => !!document.querySelector('.rewards-level-row[data-level="3"] .level-warning'))) fail('Level 3 is flagged')
    await js(() => document.querySelector('.rewards-level-row[data-level="4"]').click())
    await until(() => !!document.querySelector('.rewards-level .level-treasure-row[data-id="inn-purse"] .level-warning'), "the purse's warning on Rewards")
    await until(() => document.querySelector('.rewards-level .level-encounter-row[data-id="raid-fight"] .rewards-follows-party')?.title === "Follows the party (a When event's, with no level mark): fought at the party's level (3 today), counted here at level 4", 'the raid following the party on Rewards')
    // Planned XP per level: the raid's 4 minions (25 XP each, 100 for 4 PCs: 25 each), and Part 2's minor quest at level 4 (175 XP shared: 44 each).
    const xp4 = await js(() => document.querySelector('.rewards-level-row[data-level="4"] .rewards-xp')?.title)
    if (!/^Planned \d+ XP per PC \(encounters \d+, quests 44\), earned 0; level 4 to 5 takes 1,750 \(PHB p\. 29\)$/.test(xp4 ?? '')) fail('The planned XP tooltip is wrong: ' + xp4)
    await sleep(300)
    await screenshot('out/story-rewards-per-level.png')
    { const bad = await js(auditButtons); if (bad.length) fail(`Buttons that read as plain text on Rewards per level:\n${bad.join('\n')}`) }
    // The event pane says it follows the party, and so does its fight's builder; the builder rates it for level 3.
    await js(() => document.querySelector('.rewards-level .level-encounter-row[data-id="raid-fight"] .level-encounter-event').click())
    await until(() => document.querySelector('.story-event-pane .story-event-part')?.textContent === 'Part 2 · L4 · follows the party: L3 today', "the raid's level chip")
    await js(() => document.activeElement?.blur())
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette for the raid')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'Raiders') })
    await until(() => [...document.querySelectorAll('[role="option"]')].some(o => o.textContent.endsWith('RaidersEncounter')), 'the raid in the command palette')
    await js(() => [...document.querySelectorAll('[role="option"]')].find(o => o.textContent.endsWith('RaidersEncounter')).click())
    await until(() => document.querySelector('.encounter-frame')?.textContent.trim() === 'Part 2 · L4 · follows the party: L3 today · for 4 PCs', "the raid's frame following the party")
    // Rated for level 3 (Brannoc's), not its derived 4: the target, a level 3 encounter for 4 PCs, is 4 x 150 XP (a level 4 one: 700).
    await until(() => [...document.querySelectorAll('.sb-subheader span')].some(s => s.textContent.trim() === '100 / 600 XP'), 'the raid rated for level 3')
    await sleep(300)
    await screenshot('out/story-builder-follows-party.png')

    // ── A target encounter level (DMG pp. 56-57): set in place in the builder; while the encounter holds nothing its XP
    //    is the target's budget on Rewards, and its pill is the target's difficulty, hollow ──
    await js((p, n) => window.api.entity.save('event', { id: 'watch', partId: p, number: '2', name: 'Watch Patrol', notes: '', createdAt: n, updatedAt: n }), second.id, now)
    await js(e => window.api.entity.save('encounter', e), { id: 'watch-fight', name: 'Watchmen', tags: [], eventId: 'watch', creatures: [], createdAt: now, updatedAt: now })
    await js(() => document.activeElement?.blur())
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette for the watch')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'Watchmen') })
    await until(() => [...document.querySelectorAll('[role="option"]')].some(o => o.textContent.endsWith('WatchmenEncounter')), 'the watch in the command palette')
    await js(() => [...document.querySelectorAll('[role="option"]')].find(o => o.textContent.endsWith('WatchmenEncounter')).click())
    await until(() => document.querySelector('.encounter-name')?.textContent === 'Watchmen' && document.querySelector('.encounter-target-level')?.textContent === 'Target level none', "the watch's builder, no target")
    await mouse('.encounter-target-level', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Target level', 'the target level being typed')
    await typeInPlace('6')
    for (let i = 0; i < 50 && (await js(() => window.api.entity.get('encounter', 'watch-fight')))?.targetLevel !== 6; i++) await sleep(100)
    if ((await js(() => window.api.entity.get('encounter', 'watch-fight')))?.targetLevel !== 6) fail('The target level was not saved')
    // A level 6 encounter for the 4 PCs it is designed for: 4 x 250 XP.
    await until(() => document.querySelector('.encounter-target-level')?.textContent === 'Target level 6' && document.querySelector('.encounter-target-xp')?.textContent === ' / 1,000', 'the target\'s budget in the builder')
    await sleep(300)
    await screenshot('out/story-builder-target.png')
    // Rewards counts it at its budget at level 4 (its event's Part's), marked as a target.
    await nav('Rewards')
    await until(() => !!document.querySelector('.rewards-level-row[data-level="4"]'), 'Rewards for the target')
    await js(() => document.querySelector('.rewards-level-row[data-level="4"]').click())
    await until(() => { const r = document.querySelector('.rewards-level .level-encounter-row[data-id="watch-fight"]'); return !!r && r.querySelector('.level-encounter-target')?.textContent === 'target L6' && r.children[2].textContent === '250' }, 'the empty encounter counted at its target on Rewards')
    await until(() => /^Planned \d+ XP per PC \(encounters \d+, quests 44\)/.test(document.querySelector('.rewards-level-row[data-level="4"] .rewards-xp')?.title ?? '') && Number(/encounters (\d+)/.exec(document.querySelector('.rewards-level-row[data-level="4"] .rewards-xp').title)[1]) >= 250, "the target's XP in level 4's plan")
    // Its event's pane: the encounter's level is the target, its pill the target's difficulty (6 at level 4: Hard), hollow.
    await js(() => document.querySelector('.rewards-level .level-encounter-row[data-id="watch-fight"] .level-encounter-event').click())
    await until(() => { const p = document.querySelector('.location-encounter .location-encounter-difficulty'); return p?.classList.contains('target') && p.textContent === 'Hard' && p.title === 'Target: level 6 encounter (DMG p. 56)' && /Level 6/.test(document.querySelector('.location-encounter .location-encounter-level')?.textContent ?? '') }, "the watch's target pill")
    await sleep(300)
    await screenshot('out/story-event-target.png')
    await js(() => Promise.all([window.api.entity.delete('encounter', 'watch-fight'), window.api.entity.delete('event', 'watch')]))
    await js(() => Promise.all([window.api.entity.delete('treasure', 'inn-purse'), window.api.entity.delete('encounter', 'raid-fight'), window.api.entity.delete('event', 'raid'),
      window.api.entity.get('location', 'town').then(l => { delete l.levelMark; return window.api.entity.save('location', l) })]))

    // ── The commands that change Parts, in main: nothing is refused, no level shifts ──
    // A new Part first in Arc 1: the start level stays, the others keep their levels.
    const before = await js(a => window.api.story.addPart(a, 0), arcs[0].id)
    let list = await parts()
    let start = (await js(() => window.api.adventure.list().then(l => l[0]))).startLevel
    if (list[0].id !== before.id || start !== 3 || list.length !== 3 || before.name !== '') fail('A Part first in its Arc is wrong: ' + JSON.stringify({ list, start }))
    // Moved to the end of its Arc.
    await js((id, arc) => window.api.story.movePart(id, 2, arc), before.id, arcs[0].id)
    list = await parts()
    if (list.map(p => p.id).join() !== [first.id, second.id, before.id].join()) fail('The move did not reorder the Parts: ' + JSON.stringify(list))
    // Deleting Part 2: its quest, treasure and encounter are left in no Part (no heir, no shifts).
    await js(id => window.api.story.deletePart(id), second.id)
    list = await parts()
    if (list.map(p => p.id).join() !== [first.id, before.id].join()) fail('The delete did not leave the other Parts: ' + JSON.stringify(list))
    await until(() => Promise.all([window.api.entity.list('quest'), window.api.entity.list('treasure'), window.api.entity.get('encounter', 'vigil')]).then(([q, t, e]) => !('partId' in q[0]) && !('partId' in t[0]) && !('partId' in e)), 'the content left in no Part')
    // The last Parts go too; a new one goes into the last Arc; deleting the only Arc leaves it in no Arc.
    await js(id => window.api.story.deletePart(id), before.id)
    await js(id => window.api.story.deletePart(id), first.id)
    if ((await parts()).length) fail('The last Part was not deleted')
    const again = await js(() => window.api.story.addPart())
    if (again.arcId !== arcs[0].id) fail('A new Part did not go into the Arc: ' + JSON.stringify(again))
    await js(id => window.api.story.deleteArc(id), arcs[0].id)
    if ('arcId' in (await js(id => window.api.entity.get('part', id), again.id)) || (await js(() => window.api.entity.list('arc'))).length) fail('Deleting the last Arc did not leave its Part in no Arc')

    // ── An adventure from before Parts: levels on its records become Parts when it opens ──
    const oldId = await js(async () => { const c = await window.api.adventure.create('Old Levels'); return c.id })
    const dir = join(root, 'user', 'adventures', oldId)
    for (const sub of ['arcs', 'parts']) for (const f of readdirSync(join(dir, sub))) rmSync(join(dir, sub, f))
    const meta = JSON.parse(readFileSync(join(dir, 'adventure.json'), 'utf8'))
    delete meta.startLevel; delete meta.partySize; delete meta.storyVersion
    writeFileSync(join(dir, 'adventure.json'), JSON.stringify(meta))
    const put = (sub, id, data) => { mkdirSync(join(dir, sub), { recursive: true }); writeFileSync(join(dir, sub, `${id}.json`), JSON.stringify({ id, createdAt: now, updatedAt: now, ...data })) }
    put('locations', 'keep', { name: 'Keep', description: '', tags: [] })
    put('encounters', 'gate', { name: 'Gate', creatures: [], tags: [], locationId: 'keep', level: 3, partySize: 4 })
    put('quests', 'bell', { name: 'Ring the bell', kind: 'minor', level: 4 })
    put('levels', '4', { id: '4', level: 4, treasure: { mode: 'free' }, updatedAt: now })
    await js(id => window.api.adventure.open(id), oldId)
    await sleep(500)
    list = await parts()
    // The first migration made a Part per level; Revision 2's marked the second and moved its plan back to levels/4.json.
    if (list.map(p => p.name).join() !== 'Level 3,Level 4' || 'levelMark' in list[0] || list[1].levelMark !== 4 || list.some(p => 'treasure' in p)) fail('The old levels did not become marked Parts: ' + JSON.stringify(list))
    if (JSON.parse(readFileSync(join(dir, 'levels', '4.json'), 'utf8')).treasure?.mode !== 'free' || !existsSync(join(dir, 'parts', '_legacy-v2-part-level-4.json'))) fail('The level plan did not move back to levels/4.json')
    if ((await js(() => window.api.adventure.list().then(l => l.find(a => a.name === 'Old Levels')))).storyVersion !== 3) fail('The story version was not written')
    if ((await js(() => window.api.entity.get('location', 'keep'))).partId !== list[0].id) fail('The keep did not take its encounter\'s Part')
    if ((await js(() => window.api.entity.get('quest', 'bell'))).partId !== list[1].id) fail('The quest did not take the Part at its level')
    if (!existsSync(join(dir, 'encounters', '_legacy-gate.json')) || !existsSync(join(dir, 'levels', '_legacy-4.json'))) fail('The originals were not kept')
    await nav('Rewards')
    await until(() => document.querySelectorAll('.rewards-level-row').length === 2, 'the migrated Parts on Rewards')
    if (await rows() !== '3 Part 1 | 4 Part 2') fail('The migrated rows are wrong: ' + await rows())
    if (!(await js(() => document.querySelectorAll('.rewards-level-row')[1].querySelector('.rewards-cell-gold').title)).includes('(Free: the DMG parcels\' numbers for ')) fail('The level plan\'s mode is not its Part\'s')
    // With no event in it, the sidebar's Story opens the Parts table.
    await nav('Story')
    await until(() => !!document.querySelector('.story-parts .story-part-row') && !document.querySelector('.story-part-page'), 'the Parts table (no story yet)')


    // ── Location events become story events when an adventure opens (step 6): the event shows on the Story page with
    // its Part, its encounter and treasure; "Events here" on the place that held it (its Where); its fight's Player window
    // background is the event's banner; End Combat grants the event's treasure ──
    const evId = await js(async () => { const c = await window.api.adventure.create('Old Events'); return c.id })
    const evDir = join(root, 'user', 'adventures', evId)
    const evPart = JSON.parse(readFileSync(join(evDir, 'parts', readdirSync(join(evDir, 'parts')).find(f => !f.startsWith('_'))), 'utf8'))
    const putEv = (sub, id, data) => { mkdirSync(join(evDir, sub), { recursive: true }); writeFileSync(join(evDir, sub, `${id}.json`), JSON.stringify({ id, createdAt: now, updatedAt: now, ...data })) }
    putEv('locations', 'harbor', { name: 'Saltreach Harbor', description: '', tags: [], partId: evPart.id, sceneImageId: 'harbor.png' })
    putEv('locations', 'quay', { name: 'Fish Quay', description: 'Where [the wreckers](location:wreckers) come ashore.', tags: [], parentId: 'harbor' })
    putEv('locations', 'wreckers', { name: 'The Wreckers Strike', description: 'At dusk, from the fog.', tags: [], parentId: 'harbor', event: true, sceneImageId: 'wreck.png', traps: [{ compendiumId: 'trap9001' }] })
    putEv('encounters', 'gutter', { name: 'Gutter Ambush', creatures: [{ compendiumId: 'monster9002', count: 1 }], tags: [], locationId: 'wreckers' })
    putEv('treasure', 'sea-chest', { locationId: 'wreckers', money: { text: 'a sea chest of coins', gp: 75 } })
    putEv('player-characters', 'ash', { name: 'Ash', playerName: '', active: true, locationId: 'wreckers' })
    await js(id => window.api.adventure.open(id), evId)
    await sleep(500)
    const migrated = await js(() => window.api.entity.get('event', 'wreckers'))
    if (!migrated || migrated.partId !== evPart.id || migrated.number !== '1' || migrated.bannerImageId !== 'wreck.png' || migrated.notes !== '[Saltreach Harbor](location:harbor)\n\nAt dusk, from the fog.' || migrated.traps?.length !== 1)
      fail('The event location did not become a story event: ' + JSON.stringify(migrated))
    if (JSON.stringify(migrated.where) !== '["harbor"]') fail('The migrated event does not happen where its place was: ' + JSON.stringify(migrated.where))
    if (await js(() => window.api.entity.get('location', 'wreckers'))) fail('The event location is still a location')
    if ((await js(() => window.api.entity.get('encounter', 'gutter'))).eventId !== 'wreckers' || (await js(() => window.api.entity.get('treasure', 'sea-chest'))).eventId !== 'wreckers') fail('The encounter and treasure did not follow the event')
    if ((await js(() => window.api.entity.get('player-character', 'ash'))).locationId !== 'harbor') fail('The PC at the event did not move to the harbor')
    if ((await js(() => window.api.entity.get('location', 'quay'))).description !== 'Where [the wreckers](event:wreckers) come ashore.') fail('The link to the event was not repointed')
    if (!existsSync(join(evDir, 'locations', '_legacy-wreckers.json'))) fail('The event location was not kept')
    // The Story page (a one-shot: its one Part, named by the adventure): the event's row, its pane with its level,
    // notes, encounter and treasure. The sidebar's Story opens on it as a graph by default; the toggle (first in the
    // top row: no back arrow) shows it as a table (remembered).
    await nav('Story')
    await until(() => document.querySelector('.story-bar .story-adventure-name')?.textContent === 'Old Events' && !!document.querySelector('.story-graph .story-node[data-id="wreckers"]'), 'Story on the one-shot\'s Part, as a graph')
    if (await js(() => document.querySelector('.story-box-top').firstElementChild?.classList.contains('story-view-toggle')) !== true) fail('The graph/table toggle is not first in a one-shot')
    const togglePos = await js(() => { const r = document.querySelector('.story-view-toggle').getBoundingClientRect(); return `${r.left},${r.top}` })
    await js(() => document.querySelector('.story-view-toggle').click())
    await until(() => !!document.querySelector('.story-event-row[data-id="wreckers"]') && !document.querySelector('.story-graph'), 'the storyline as a table')
    if (await js(() => localStorage.getItem('story-storyline-view')) !== 'table') fail('The table view is not remembered')
    if (await js(() => { const r = document.querySelector('.story-view-toggle').getBoundingClientRect(); return `${r.left},${r.top}` }) !== togglePos) fail('The toggle moved when switching')
    await js(() => document.querySelector('.story-event-row[data-id="wreckers"]').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The Wreckers Strike', 'the event\'s pane')
    if (await js(() => document.querySelector('.story-event-pane .story-event-part')?.textContent) !== 'L1 · start') fail('The event pane does not show its level: ' + await js(() => document.querySelector('.story-event-pane .story-event-part')?.textContent))
    await until(() => document.querySelector('.story-page .location-encounter')?.innerText.includes('Gutter Ambush') && [...document.querySelectorAll('.story-event-treasure .treasure-row input[aria-label="Monetary treasure"]')].some(i => i.value.includes('sea chest')), 'the event\'s encounter and treasure')
    await sleep(300)
    await screenshot('out/story-event.png')
    // The harbor's own pane: Events here, a link to it.
    await nav('Locations')
    // It opens at the top level (no page shown yet in this adventure; never where the party is): the harbor from its row.
    await until(() => !!document.querySelector('.location-table .location-row[data-id="harbor"]'), 'the top level')
    await mouse('.location-table .location-row[data-id="harbor"]', 'dblclick')
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Saltreach Harbor', 'the harbor')
    await until(() => document.querySelector('.location-here-facts .location-fact-events')?.textContent === 'The Wreckers Strike', 'Events here on the harbor')
    if (await js(() => !!document.querySelector('.location-events, .location-add-event, .location-row[data-id="wreckers"]'))) fail('The Location page still shows the event')
    await sleep(300)
    await screenshot('out/story-events-here.png')
    // Rewards: its encounter under its Part, with a link to its event.
    await nav('Rewards')
    await until(() => [...document.querySelectorAll('.level-encounter-row')].some(r => r.textContent.includes('Gutter Ambush') && r.querySelector('.level-encounter-event')), "the event's encounter on Rewards")
    // Its fight: the event's banner on the Player window (not the harbor's, where the party is).
    await js(() => { window.__scenes = []; window.api.on.sceneState(s => window.__scenes.push(s)) })
    await js(() => document.querySelector('.level-encounter-event').click())
    await until(() => !!document.querySelector('.story-page .location-encounter-start'), "the event's Start combat")
    await js(() => document.querySelector('.story-page .location-encounter-start').click())
    await until(() => window.__scenes.some(s => s?.mode === 'combat'), 'the combat scene')
    const fightScene = await js(() => window.__scenes.filter(s => s?.mode === 'combat').at(-1))
    if (fightScene.backgroundImageId !== 'wreck.png') fail('The fight\'s background is not the event\'s banner: ' + JSON.stringify(fightScene))
    await until(() => document.querySelector('.combat-title')?.textContent === 'Gutter Ambush · The Wreckers Strike', 'the combat title naming the event')
    let evFight
    for (let i = 0; i < 80 && !(evFight && Object.keys(evFight.combatants).length); i++) { await sleep(100); evFight = await js(() => window.api.combat.setInitiativeFocus(null)).catch(() => null) }
    for (const c of Object.values(evFight.combatants)) await js(id => window.api.combat.setInitiative(id, 12), c.id)
    await js(() => window.api.combat.start())
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'End Combat'), 'the running combat')
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'End Combat').click())
    await until(() => [...document.querySelectorAll('.grant-treasure-row')].some(r => r.textContent.includes('sea chest')), "the event's treasure offered")
    await sleep(300)
    await screenshot('out/story-event-grant.png')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent.trim() === 'Grant treasure').click())
    await until(() => window.api.entity.get('treasure', 'sea-chest').then(t => t.found === true), "the event's treasure granted")
    await until(() => window.api.entity.get('encounter', 'gutter').then(e => e.done === true), 'the encounter done')


    // ── The Story page (step 6b): the Parts table by Arc with the pin, select / open / back, + Part, New Part before,
    // a Part's grip dragged into another Arc, the delete confirm's level changes, + Arc; a Part's storyline: + Event named in place,
    // When, Done, the XP divider, Connect to… with Leads to / Comes after, Move to Part, an NPC's link in
    // place with Esc back; the NPCs page grouped by Part ──
    const bellId = await js(async () => { const c = await window.api.adventure.create('The Drowned Bell'); await window.api.adventure.open(c.id); return c.id })
    await sleep(600)
    const [arc1] = await js(() => window.api.entity.list('arc'))
    const [p1] = await parts()
    const arc2 = await js(() => window.api.story.addArc('Blackfen'))
    const p2 = await js(a => window.api.story.addPart(a), arc1.id)
    const p3 = await js(a => window.api.story.addPart(a), arc1.id)
    const p4 = await js(a => window.api.story.addPart(a), arc2.id)
    const named = { [p1.id]: 'Strangers in Harrowmere', [p2.id]: 'The Old Chapel', [p3.id]: 'Under the Abbey', [p4.id]: 'The Marsh Road' }
    // Marks: Part 2 from level 2, Part 3 from 3, Part 4 from 4.
    const marks = { [p2.id]: 2, [p3.id]: 3, [p4.id]: 4 }
    for (const p of await parts()) await js(x => window.api.entity.save('part', x), { ...p, name: named[p.id], ...(marks[p.id] && { levelMark: marks[p.id] }) })
    // The chapel is A8 in the abbey's map: a reference to it reads "Old Chapel (A8)".
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [loc('abbey', 'Saltmarsh Abbey', { keyPrefix: 'A' }), loc('chapel', 'Old Chapel', { parentId: 'abbey', key: '8' })])
    const npc = (id, name) => ({ id, name, createdAt: now, updatedAt: now })
    for (const n of [npc('maud', 'Maud Callow'), npc('ilse', 'Ilse Varrow'), npc('wenna', 'Old Wenna')]) await js(x => window.api.entity.save('npc', x), n)
    const event = (id, partId, number, name, more = {}) => ({ id, ...(partId && { partId }), number, name, notes: '', createdAt: now, updatedAt: now, ...more })
    for (const e of [
      event('door', p2.id, '1', 'At the chapel door', { done: true, where: ['chapel'], notes: '[Maud Callow](npc:maud) meets the party at the [Old Chapel](location:chapel).' }),
      event('nave', p2.id, '2', 'The flooded nave', { notes: 'Seawater in the [Old Chapel](location:chapel).' }),
      // An old file's `milestone` (dropped 2026-11-19: a Part's end is its level-up) loads, ignored; its next save drops it.
      event('ossuary', p2.id, '3', 'The ossuary', { milestone: true }),
      // It mentions the chapel, but happens elsewhere (no Where): never one of the chapel's events.
      event('wreckers', undefined, '1', 'Wreckers on the road', { notes: '[Old Wenna](npc:wenna) saw them pass the [Old Chapel](location:chapel).' }),
    ]) await js(x => window.api.entity.save('event', x), e)
    await js(l => window.api.entity.save('event-link', l), { id: 'door-nave', a: 'door', b: 'nave', createdAt: now, updatedAt: now })
    // Twenty trolls (400 XP each) for five PCs: 1,600 XP each, a level's worth.
    await js(e => window.api.entity.save('encounter', e), { id: 'nave-fight', name: 'Drowned Acolytes', tags: [], creatures: [{ compendiumId: 'monster9001', count: 20 }], eventId: 'nave', createdAt: now, updatedAt: now })
    await nav('Story')
    // The sidebar opens on the Part where the story is (the nave: its only event before it is done); up to the Parts table.
    await until(id => document.querySelector('.story-bar .story-title')?.textContent === 'Part 2: The Old Chapel', 'Story on Part 2')
    if (await js(() => document.querySelector('.story-box-top').firstElementChild.classList.contains('story-up') && document.querySelector('.story-box-top').firstElementChild.nextElementSibling?.classList.contains('story-view-toggle')) !== true) fail('The graph/table toggle is not after the back arrow')
    await js(() => document.querySelector('.story-up').click())
    await until(() => !!document.querySelector('.story-parts'), 'up to the Parts table')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => document.querySelectorAll('.story-part-row').length === 4 && document.querySelectorAll('.story-arc-row').length === 2, 'the Parts table by Arc')
    const table = () => js(() => [...document.querySelectorAll('.story-parts .story-arc-row, .story-parts .story-part-row')].map(r => r.classList.contains('story-arc-row') ? `[${r.querySelector('.story-arc-name').textContent}]` : `${r.querySelector('.story-part-level-cell').textContent} ${r.querySelector('.story-part-name').textContent}`).join(' | '))
    if (await table() !== '[Arc 1] | 1 Part 1: Strangers in Harrowmere | 2 Part 2: The Old Chapel | 3 Part 3: Under the Abbey | [Blackfen] | 4 Part 4: The Marsh Road') fail('The Parts table is wrong: ' + await table())
    // Where the story is: the nave (its only event before it is done) is in Part 2.
    await until(id => !!document.querySelector(`.story-part-row[data-id="${id}"] .story-part-now`) && document.querySelectorAll('.story-part-now').length === 1, 'the pin on Part 2', p2.id)
    if (await js(id => document.querySelector(`.story-part-row[data-id="${id}"] .story-part-events`).textContent, p2.id) !== '1 / 3') fail('Part 2\'s events are not counted')
    if (await js(id => document.querySelector(`.story-part-row[data-id="${id}"] .story-part-places`).textContent, p2.id) !== 'Old Chapel (A8)') fail('Part 2\'s places are wrong')
    if (await js(() => document.querySelector('.story-no-part')?.children[2].textContent) !== '1') fail('The No part row is missing')
    if (await js(() => document.querySelector('.story-bar-right')?.textContent) !== 'Levels 1-4For 5 PCs · 0 today') fail('The name bar is wrong: ' + await js(() => document.querySelector('.story-bar-right')?.textContent))
    // Nothing selected: the adventure's pane, where the story is.
    await until(() => document.querySelector('.story-adventure-pane .story-fact-now')?.textContent === 'Part 2: The Old Chapel', "the adventure's pane")
    // Click selects (the Part's pane); the button audit on the page.
    await js(id => document.querySelector(`.story-part-row[data-id="${id}"]`).click(), p2.id)
    await until(() => document.querySelector('.story-part-pane .story-part-pane-name')?.textContent === 'Part 2: The Old Chapel' && !!document.querySelector('.story-part-quests .quest-section') && !!document.querySelector('.story-part-treasure .treasure-plan'), "Part 2's pane")
    // Selection is the row's background, never its text: the selected Part's name weighs what the others' do.
    const partWeights = await js(() => [...document.querySelectorAll('.story-part-row')].map(r => ({ on: r.getAttribute('aria-selected') === 'true', w: getComputedStyle(r.querySelector('.story-part-name')).fontWeight, bg: getComputedStyle(r).backgroundColor })))
    if (!partWeights.some(w => w.on) || new Set(partWeights.map(w => w.w)).size !== 1 || partWeights.find(w => w.on).bg === partWeights.find(w => !w.on).bg) fail('The selected Part row changes its text or not its background: ' + JSON.stringify(partWeights))
    // Double click the Part's name: "Part 2: " stays where it was, and the name is edited where it showed.
    const partName = () => js(() => { const n = document.querySelector('.story-part-pane .story-part-pane-name'), f = n.querySelector('.in-place-fixed'), v = n.querySelector('.in-place-shown, [contenteditable]'); return { fixed: f?.textContent, fixedLeft: f?.getBoundingClientRect().left, nameLeft: v?.getBoundingClientRect().left, top: v?.getBoundingClientRect().top, text: v?.textContent } })
    const partBefore = await partName()
    await mouse('.story-part-pane .story-part-pane-name .in-place-shown', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Part name', 'the Part name being edited')
    const partEditing = await partName()
    if (partBefore.fixed !== 'Part 2: ' || partEditing.fixed !== 'Part 2: ' || partEditing.text !== 'The Old Chapel' || Math.abs(partEditing.fixedLeft - partBefore.fixedLeft) > 0.5 || Math.abs(partEditing.nameLeft - partBefore.nameLeft) > 0.5 || Math.abs(partEditing.top - partBefore.top) > 0.5)
      fail('Editing the Part name moved it or lost "Part 2: ": ' + JSON.stringify({ partBefore, partEditing }))
    await sleep(100)
    await screenshot('out/story-part-name-editing.png', await js(() => { const r = document.querySelector('.story-part-pane .sb-header').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(Math.min(r.width, 320)), height: Math.round(r.height) } }))
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => document.querySelector('.story-part-pane .story-part-pane-name')?.textContent === 'Part 2: The Old Chapel' && !document.querySelector('.story-part-pane [contenteditable="plaintext-only"]'), 'the Part name put back')
    await until(() => document.querySelector('.story-part-pane .story-fact-npcs')?.textContent === 'Maud Callow' && document.querySelector('.story-part-pane .story-fact-places')?.textContent === 'Old Chapel (A8)', "Part 2's places and NPCs")
    const audit = async where => { const bad = await js(auditButtons); if (bad.length) fail(`Buttons that read as plain text on ${where}:\n${bad.join('\n')}`) }
    // + Quest in the Part's pane: a quest in that Part.
    await js(() => document.querySelector('.story-part-pane ~ .story-part-quests .story-add-quest').click())
    await until(id => window.api.entity.list('quest').then(qs => qs.some(q => q.partId === id)) && !!document.querySelector('.story-part-quests .quest-row'), 'the quest in Part 2', p2.id)
    await audit('the Parts table')
    await sleep(200)
    await screenshot('out/story-parts.png')

    // The first level, in place in the adventure's pane: 2; Part 1 (no mark) moves with it.
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !!document.querySelector('.story-adventure-pane'), 'the selection cleared')
    await mouse('.story-start-level', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'First level', 'the first level being edited')
    await typeInPlace('2')
    await until(() => document.querySelector('.story-part-row')?.querySelector('.story-part-level-cell').textContent === '2', 'Part 1 from level 2')
    const rightClick = sel => js(s => { const r = document.querySelector(s), b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 5 })) }, sel)
    await rightClick(`.story-part-row[data-id="${p1.id}"]`)
    await until(() => !!document.querySelector('.location-menu .story-menu-before'), 'New Part before in the first Part\'s menu')
    await js(() => document.querySelector('.location-menu .story-menu-before').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 5, 'the Part before the first')
    const beforeFirst = (await parts())[0]
    if ((await js(() => window.api.adventure.list().then(l => l.find(a => a.name === 'The Drowned Bell')))).startLevel !== 2 || beforeFirst.arcId !== arc1.id) fail('New Part before did not go first in Arc 1, the start level kept')
    // Any Part offers New Part before and after: after Part 2 (now Part 3), in its Arc.
    await rightClick(`.story-part-row[data-id="${p2.id}"]`)
    await until(() => !!document.querySelector('.location-menu .story-menu-before') && !!document.querySelector('.location-menu .story-menu-after'), "Part 2's menu with New Part before and after")
    await js(() => document.querySelector('.location-menu .story-menu-after').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 6, 'the Part after Part 2')
    const afterP2 = (await parts())[3]
    if ((await parts()).map(p => p.id).join() !== [beforeFirst.id, p1.id, p2.id, afterP2.id, p3.id, p4.id].join() || afterP2.arcId !== arc1.id) fail('New Part after did not go after Part 2: ' + JSON.stringify(await parts()))
    await js(id => window.api.story.deletePart(id), afterP2.id)
    await until(() => document.querySelectorAll('.story-part-row').length === 5, 'that Part deleted')
    // Delete the first: the confirm says what is left in no Part; nothing is refused, no level shifts.
    await rightClick(`.story-part-row[data-id="${beforeFirst.id}"]`)
    await until(() => !!document.querySelector('.location-menu'), "the new Part's menu")
    await menuItem('Delete')
    await until(() => !!document.querySelector('.story-delete-part-body'), 'the delete confirm')
    const body = await js(() => document.querySelector('.story-delete-part-body').textContent)
    if (body !== 'It has no events.' || await js(() => !!document.querySelector('.story-level-shift'))) fail('The delete confirm is wrong: ' + body)
    await sleep(200)
    await screenshot('out/story-delete-part.png')
    await js(() => document.querySelector('.story-delete-part').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 4 && document.querySelector('.story-part-row').querySelector('.story-part-level-cell').textContent === '2', 'the Part deleted, the rest where they were')

    // A Part's grip dragged onto Blackfen's header: it joins that Arc, first in it, at the level in effect there (3). A
    // drag on the row itself (not its grip) moves nothing (Shift+drag is gone).
    const gripDrag = async (from, to, after) => {
      await js(s => { const el = document.querySelector(s + ' .story-part-grip'), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })) }, from)
      await sleep(150)
      await js((s, a) => { const el = document.querySelector(s), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: b.left + 60, clientY: a ? b.bottom - 3 : b.top + 3 })) }, to, after)
      await sleep(150)
    }
    await js(s => { const el = document.querySelector(s), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, shiftKey: true, button: 0, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })) }, `.story-part-row[data-id="${p1.id}"] .story-part-name`)
    await sleep(150)
    if (await js(() => !!document.querySelector('.story-part-row.dragging'))) fail('A Shift+drag on a Part\'s row started a drag')
    await js(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })))
    await gripDrag(`.story-part-row[data-id="${p1.id}"]`, `.story-arc-row[data-id="${arc2.id}"]`, true)
    await until(id => document.querySelector(`.story-arc-row[data-id="${id}"]`)?.classList.contains('drop-after'), 'the accent line on the Arc', arc2.id)
    await sleep(100)
    await screenshot('out/story-drag-part.png')
    await js(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })))
    await until((id, a) => window.api.entity.get('part', id).then(p => p.arcId === a), 'Part 1 in Blackfen', p1.id, arc2.id)
    if ((await parts()).map(p => p.id).join() !== [p2.id, p3.id, p1.id, p4.id].join()) fail('The drag did not put it first in Blackfen: ' + JSON.stringify(await parts()))
    await until(() => document.querySelectorAll('.story-part-row')[2]?.textContent.startsWith('3Part 3: Strangers in Harrowmere'), 'its row at level 3 in Blackfen')
    // Esc cancels a drag.
    await gripDrag(`.story-part-row[data-id="${p4.id}"]`, `.story-part-row[data-id="${p2.id}"]`, false)
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await js(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })))
    await sleep(300)
    if ((await parts()).map(p => p.id).join() !== [p2.id, p3.id, p1.id, p4.id].join()) fail('A drag cancelled by Esc moved the Part')

    // + Part: after the last, in the last Arc (level 4, from Part 4's mark), selected; + Arc: its name typed at once.
    await js(() => document.querySelector('.story-add-part').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 5 && document.querySelector('.story-part-row[aria-selected="true"]')?.querySelector('.story-part-level-cell').textContent === '4', 'the new Part at level 4, selected')
    await js(() => document.querySelector('.story-add-arc').click())
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Arc name', 'the new Arc being named')
    await typeInPlace('The Sunken Abbey')
    await until(() => window.api.entity.list('arc').then(as => as.some(a => a.name === 'The Sunken Abbey')), 'the new Arc named')

    // Open Part 1 (The Old Chapel, now level 2): its storyline, the XP divider; back with Esc.
    await mouse(`.story-part-row[data-id="${p2.id}"]`, 'dblclick')
    await until(() => document.querySelectorAll('.story-event-row').length === 3, "the Old Chapel's storyline")
    if (await js(() => document.querySelector('.story-bar .story-title')?.textContent) !== 'Part 1: The Old Chapel' || await js(() => document.querySelector('.story-bar .story-path-arc')?.textContent) !== 'Arc 1') fail('The name bar is wrong: ' + await js(() => document.querySelector('.story-bar').textContent))
    // No ≈XP marks (Revision 2: Rewards' planned XP per level replaces them), though the nave's fight is a level's worth.
    await until(() => document.querySelectorAll('.story-event-row').length === 3 && !document.querySelector('.story-milestone, .story-xp-mark, .story-divider'), 'no XP divider')
    // The nave is on the frontier (pin); the door is done.
    if (!(await js(() => !!document.querySelector('.story-event-row[data-id="nave"] .story-event-now') && !document.querySelector('.story-event-row[data-id="door"] .story-event-now') && document.querySelector('.story-event-row[data-id="door"]').classList.contains('done')))) fail('The frontier pins are wrong')
    // Its encounter cell holds the level alone (the header says what it is), then the difficulty pill.
    await until(() => /^\d+$/.test(document.querySelector('.story-event-row[data-id="nave"] .location-tree-encounter .encounter-cell-level')?.textContent ?? '') && !/Level/.test(document.querySelector('.story-event-row[data-id="nave"] .location-tree-encounter').textContent), "the nave's encounter cell")
    // + Event: numbered next, its name typed in its row.
    await js(() => document.querySelector('.story-add-event').click())
    await until(() => document.activeElement?.classList.contains('story-row-name'), 'the new event being named')
    await typeInPlace('The crypt stair')
    await until(() => window.api.entity.list('event').then(es => es.some(e => e.name === 'The crypt stair' && e.number === '4')), 'the new event saved as 4')
    const stair = (await js(() => window.api.entity.list('event'))).find(e => e.name === 'The crypt stair')
    await until(id => document.querySelector(`.story-event-row[data-id="${id}"][aria-selected="true"]`) && document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The crypt stair', 'the new event selected', stair.id)
    // Rename in place in its row.
    await mouse(`.story-event-row[data-id="${stair.id}"] .story-row-name`, 'dblclick')
    await until(() => document.activeElement?.classList.contains('story-row-name'), 'the name being edited')
    await typeInPlace('Down the crypt stair')
    await until(id => window.api.entity.get('event', id).then(e => e.name === 'Down the crypt stair'), 'the event renamed', stair.id)
    // When… from its menu: the When line, typed at once; the row's When.
    await rightClick(`.story-event-row[data-id="${stair.id}"]`)
    await until(() => !!document.querySelector('.location-menu'), "the event's menu")
    const items = await js(() => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join(','))
    if (!items.startsWith('Connect to…,Done,When…,Level from here…,Add banner,Move to Part') || !items.endsWith('DeleteDel')) fail('The event menu is wrong: ' + items)
    await menuItem('When…')
    await until(() => document.activeElement?.classList.contains('story-event-when'), 'the When being typed')
    await typeInPlace('If they linger')
    await until(id => document.querySelector(`.story-event-row[data-id="${id}"] .story-row-when`)?.textContent === 'If they linger', "the row's When", stair.id)
    // Done: the row's checkbox.
    await js(id => document.querySelector(`.story-event-row[data-id="${id}"] .story-row-done`).click(), stair.id)
    await until(id => window.api.entity.get('event', id).then(e => e.done === true), 'the event done', stair.id)
    await until(() => document.querySelector('.story-event-pane .story-event-done')?.getAttribute('aria-checked') === 'true' && document.querySelector('.story-event-pane .story-event-done').title === 'Done', 'Done in the pane')
    // Connect to…: the picker in the pane; the nave leads to the stair; Leads to and Comes after.
    await rightClick('.story-event-row[data-id="nave"]')
    await until(() => !!document.querySelector('.location-menu'), "the nave's menu")
    await menuItem('Connect to…')
    await until(() => document.querySelectorAll('.story-connect-picker .story-connect-row').length === 4, 'the Connect to… picker')
    await audit('the Connect to… picker')
    await sleep(200)
    await screenshot('out/story-connect.png')
    await js(id => document.querySelector(`.story-connect-picker .story-connect-row[data-id="${id}"]`).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), stair.id)
    await until(id => window.api.entity.list('event-link').then(ls => ls.some(l => l.a === 'nave' && l.b === id)), 'the link saved', stair.id)
    await until(() => document.querySelector('.story-event-pane .story-fact-leads')?.textContent === '4 · Down the crypt stair' && document.querySelector('.story-event-pane .story-fact-after')?.textContent === '1 · At the chapel door', "the nave's Leads to and Comes after")
    // ── Where it happens: set by the DM, never read from the notes' links (they are mentions) ──
    const whereLine = () => js(() => document.querySelector('.story-event-pane .story-fact-where .location-fact-text')?.textContent)
    const whereSaved = () => js(() => window.api.entity.get('event', 'nave').then(e => JSON.stringify(e.where ?? null)))
    // The nave's notes link the chapel (by its key too), but nothing says it happens there.
    await until(() => document.querySelector('.story-event-pane .story-event-notes .entity-link[data-entity-kind="location"]')?.textContent === 'Old Chapel (A8)', "the nave's note link")
    // Copying the note keeps its links' words, as they read (they were dropped: an atom node had no plain text).
    const copied = await js(() => {
      const pm = document.querySelector('.story-event-pane .story-event-notes .ProseMirror')
      const range = document.createRange(); range.selectNodeContents(pm)
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
      return new Promise(resolve => setTimeout(() => {
        const data = new DataTransfer()
        pm.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }))
        resolve(data.getData('text/plain'))
      }, 50))
    })
    if (!copied.includes('Old Chapel (A8)')) fail('Copying a note drops its links: ' + JSON.stringify(copied))
    if (await whereLine() !== 'Not set') fail('Where is read from the notes: ' + await whereLine())
    if (await js(() => document.querySelector('.story-event-pane .story-fact-where .location-fact-icon')?.title) !== 'Where it happens') fail('Where has no icon tooltip')
    if (await js(() => document.querySelector('.story-event-row[data-id="nave"] .story-row-places')?.textContent) !== '') fail('The storyline lists a mention as a place')
    // Set Where from its links (its ⋯ menu): the chapel; its row's Places too.
    await js(() => document.querySelector('.story-event-pane .story-event-more').click())
    await until(() => !!document.querySelector('.location-menu .story-menu-where-links'), 'Set Where from its links')
    await js(() => document.querySelector('.location-menu .story-menu-where-links').click())
    await until(() => window.api.entity.get('event', 'nave').then(e => JSON.stringify(e.where) === '["chapel"]'), 'Where from the links')
    await until(() => document.querySelector('.story-event-pane .story-fact-where .location-fact-text')?.textContent === 'Old Chapel (A8)' && document.querySelector('.story-event-row[data-id="nave"] .story-row-places')?.textContent === 'Old Chapel (A8)', 'the Where line and the row')
    await js(() => document.querySelector('.story-event-pane .story-event-more').click())
    await until(() => !!document.querySelector('.location-menu'), 'the menu again')
    if (await js(() => !!document.querySelector('.location-menu .story-menu-where-links'))) fail('Set Where from its links is offered with nothing to add')
    await js(() => document.querySelector('.location-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    // × removes it.
    await js(() => document.querySelector('.story-event-pane .story-where-remove').click())
    await until(() => window.api.entity.get('event', 'nave').then(e => !('where' in e)), 'Where emptied')
    await until(() => document.querySelector('.story-event-pane .story-fact-where .location-fact-text')?.textContent === 'Not set', 'Not set again')
    // + opens the place picker in the pane (its sections hidden meanwhile); double click adds the abbey and closes it.
    await js(() => document.querySelector('.story-event-pane .story-where-add').click())
    await until(() => document.querySelectorAll('.story-where-picker .story-where-row').length >= 2 && !document.querySelector('.story-side .location-encounter'), 'the Where picker')
    await audit('the Where picker')
    await sleep(200)
    await screenshot('out/story-where-picker.png')
    await mouse('.story-where-picker .story-where-row[data-id="abbey"]', 'dblclick')
    await until(() => window.api.entity.get('event', 'nave').then(e => JSON.stringify(e.where) === '["abbey"]'), 'the abbey added')
    await until(() => !document.querySelector('.story-where-picker') && document.querySelector('.story-event-pane .story-fact-where .location-fact-text')?.textContent === 'Saltmarsh Abbey', 'the picker closed, the abbey in Where')
    // Found by its key: "A8", Enter.
    await js(() => document.querySelector('.story-event-pane .story-where-add').click())
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Search places' && !!document.activeElement.closest('.story-where-picker'), 'the picker\'s search')
    await js(() => document.execCommand('insertText', false, 'A8'))
    await until(() => document.querySelectorAll('.story-where-picker .story-where-row').length === 1, 'the chapel found by its key')
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await until(() => window.api.entity.get('event', 'nave').then(e => JSON.stringify(e.where) === '["abbey","chapel"]'), 'the chapel added after the abbey')
    // Esc closes the picker and nothing else (the nave stays selected).
    await js(() => document.querySelector('.story-event-pane .story-where-add').click())
    await until(() => !!document.querySelector('.story-where-picker'), 'the picker again')
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => !document.querySelector('.story-where-picker') && document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The flooded nave', 'Esc closing the picker only')
    await until(() => document.querySelector('.story-event-pane .story-fact-where .location-fact-text')?.textContent === 'Saltmarsh AbbeyOld Chapel (A8)', 'both places in Where')
    await sleep(200)
    await screenshot('out/story-where.png')
    await screenshot('out/story-place-refs.png')
    // Delete with a place focused removes it (not the event).
    await js(() => { const a = document.querySelector('.story-where-place[data-id="abbey"] .entity-link'); a.focus(); a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })) })
    await until(() => window.api.entity.get('event', 'nave').then(e => JSON.stringify(e.where) === '["chapel"]'), 'the abbey removed by Delete')
    await sleep(200)
    if (await js(() => !!document.querySelector('[role="dialog"]'))) fail('Delete on a Where place asked to delete the event')
    if (await whereSaved() !== '["chapel"]') fail('Where is wrong: ' + await whereSaved())

    // ── The @ list stays inside the window: the caret near the narrow pane's right edge ──
    await mouse('.story-event-pane .story-event-notes', 'dblclick')
    const notesProse = '.story-event-pane .story-event-notes .ProseMirror'
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'true', 'the nave\'s notes editable', notesProse)
    await js(s => { const el = document.querySelector(s); el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r) }, notesProse)
    await wc.insertText(' ')
    // Words until the caret is within 60px of the pane's right edge.
    for (let i = 0; i < 80; i++) {
      const room = await js(s => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return document.querySelector(s).getBoundingClientRect().right - r.right }, notesProse)
      if (room < 60) break
      await wc.insertText('x')
    }
    await wc.insertText(' @Ab')
    await until(() => !!document.querySelector('.entity-suggest [role="option"]'), 'the @ list at the pane\'s edge')
    await sleep(150)
    const suggest = await js(() => { const r = document.querySelector('.entity-suggest').getBoundingClientRect(), c = getSelection().getRangeAt(0).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: innerWidth, h: innerHeight, caret: c.right, visible: getComputedStyle(document.querySelector('.entity-suggest')).opacity } })
    if (suggest.left < 0 || suggest.right > suggest.w || suggest.top < 0 || suggest.bottom > suggest.h || suggest.visible !== '1' || suggest.caret + 300 <= suggest.w) fail('The @ list runs past the window (or the caret was not at the edge): ' + JSON.stringify(suggest))
    await screenshot('out/story-at-list-edge.png')
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => !document.querySelector('.entity-suggest'), 'the @ list closed')
    // The notes as they were (the test's letters go).
    await js(() => window.api.entity.get('event', 'nave').then(e => window.api.entity.save('event', { ...e, notes: 'Seawater in the [Old Chapel](location:chapel).' })))
    await js(() => document.querySelector('.story-event-row[data-id="door"]').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'At the chapel door', 'the door selected')
    await js(() => document.querySelector('.story-event-row[data-id="nave"]').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The flooded nave' && !document.querySelector('.story-event-pane [contenteditable="true"]'), 'the nave again')
    // Events here: the chapel lists the events happening there (the door, the nave), not the wreckers who only mention
    // it; the abbey holding it lists them "in Old Chapel (A8)".
    // The chapel is a room (no map, nothing inside): its link opens the abbey holding it, the chapel selected.
    await js(() => document.querySelector('.story-event-pane .story-fact-where .entity-link').click())
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Saltmarsh Abbey' && document.querySelector('.location-summary .location-summary-name')?.textContent === 'Old Chapel', 'the abbey, the chapel selected')
    await until(() => document.querySelector('.location-summary .location-fact-events .location-fact-text')?.textContent === 'At the chapel door,The flooded nave', "the chapel's summary")
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => document.querySelector('.location-here-facts .location-fact-events .event-links-group[data-at="chapel"]')?.textContent === 'At the chapel door,The flooded navein Old Chapel (A8)', "the abbey's Events here, in the chapel")
    if (await js(() => document.querySelector('.location-here-facts .location-fact-events .event-links-in')?.textContent) !== 'in Old Chapel (A8)') fail('The events inside are not grouped "in Old Chapel (A8)"')
    await sleep(200)
    await screenshot('out/story-events-inside.png')
    await nav('Story')
    await until(() => !!document.querySelector('.story-event-row[data-id="nave"]'), 'Part 2 again')
    await js(() => document.querySelector('.story-event-row[data-id="nave"]').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The flooded nave', 'the nave selected again')
    await js(() => document.querySelector('.story-event-pane .story-fact-leads .story-event-go').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'Down the crypt stair' && document.querySelector('.story-event-pane .story-fact-after')?.textContent === '2 · The flooded nave', "the stair's Comes after")
    // An NPC's link in the pane shows the NPC in place; Esc goes back to the event.
    await js(() => document.querySelector('.story-event-row[data-id="door"]').click())
    await until(() => !!document.querySelector('.story-event-pane .story-fact-npcs .entity-link'), "the door's NPC")
    await js(() => document.querySelector('.story-event-pane .story-fact-npcs .entity-link').click())
    await until(() => document.querySelector('.story-side .npc-pane .npc-pane-name')?.textContent === 'Maud Callow', 'Maud in place')
    await sleep(200)
    await screenshot('out/story-npc-in-place.png')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'At the chapel door', 'back to the event')
    await js(() => document.querySelector('.story-event-row[data-id="nave"]').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The flooded nave', 'the nave selected')
    // Double click the event's name: its number and level mark stay where they were, the name is edited where it showed.
    const evName = () => js(() => { const h = document.querySelector('.story-event-pane .sb-header'), n = h.querySelector('.story-event-name'); return { number: h.querySelector('.story-event-number').getBoundingClientRect().left, name: n.getBoundingClientRect().left, top: n.getBoundingClientRect().top } })
    const evBefore = await evName()
    await mouse('.story-event-pane .story-event-name', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Name' && !!document.activeElement.closest('.story-event-pane'), 'the event name being edited')
    const evEditing = await evName()
    if (Math.abs(evEditing.number - evBefore.number) > 0.5 || Math.abs(evEditing.name - evBefore.name) > 0.5 || Math.abs(evEditing.top - evBefore.top) > 0.5) fail('Editing the event name moved it: ' + JSON.stringify({ evBefore, evEditing }))
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => !document.querySelector('.story-event-pane [contenteditable="plaintext-only"]'), 'the event name put back')
    await audit('a Part\'s storyline')
    await sleep(300)
    await screenshot('out/story-storyline.png')
    // Move to Part: the ossuary to Part 2 (Under the Abbey): that Part opens with it selected, numbered there.
    await rightClick('.story-event-row[data-id="ossuary"]')
    await until(() => !!document.querySelector('.location-menu .story-menu-move'), 'Move to Part')
    await js(() => document.querySelector('.location-menu .story-menu-move').click())
    await until(() => document.querySelectorAll('.location-menu .story-move-choice').length === 4, 'the other Parts')
    await js(() => [...document.querySelectorAll('.location-menu .story-move-choice')].find(b => b.textContent.startsWith('Part 2 ')).click())
    await until(id => window.api.entity.get('event', 'ossuary').then(e => e.partId === id && e.number === '1' && !('milestone' in e)), 'the ossuary in Part 2, its old milestone dropped', p3.id)
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 2: Under the Abbey' && document.querySelector('.story-event-row[data-id="ossuary"]')?.getAttribute('aria-selected') === 'true', 'Part 2 open on the ossuary')
    // Esc steps back: the selection (the Part's pane), then up to the Parts table with this Part selected.
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !!document.querySelector('.story-part-page .story-part-pane'), "the Part's pane")
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(id => document.querySelector(`.story-part-row[data-id="${id}"]`)?.getAttribute('aria-selected') === 'true', 'up to the Parts table, the Part selected', p3.id)
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true })))
    await until(id => document.querySelector(`.story-part-row[data-id="${id}"]`)?.getAttribute('aria-selected') === 'true', 'k moving the selection up', p2.id)
    // The No part row lists the events in no Part.
    await mouse('.story-no-part', 'dblclick')
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'No part' && !!document.querySelector('.story-event-row[data-id="wreckers"]') && !document.querySelector('.story-add-event'), 'the events in no Part')
    await js(() => document.querySelector('.story-up').click())
    await until(() => !!document.querySelector('.story-parts'), 'back to the Parts')

    // The NPCs page: Maud under the Old Chapel's Part, Wenna under No part, Ilse not in the story yet.
    await nav('NPCs')
    await until(() => document.querySelectorAll('.npc-group-row').length === 3, 'the NPCs grouped')
    const groups = await js(() => [...document.querySelectorAll('.npc-group-row')].map(g => `${g.textContent}: ${[...g.nextElementSibling.querySelectorAll('.npc-row-name')].map(n => n.textContent).join(', ')}`).join(' | '))
    if (groups !== 'Part 1: The Old Chapel: Maud Callow | No part: Old Wenna | Not in the story yet: Ilse Varrow') fail('The NPCs page groups are wrong: ' + groups)
    await sleep(200)
    await screenshot('out/story-npcs-by-part.png')

    // ── The storyline graph (step 7) and where the story is: the sidebar's Locations opens at the page last shown (never
    // where the party or the story is: 2026-12-11); Play names the current Part; Story opens on it; the graph's cards, a labelled link, the
    // ≈ XP pill, a plain drag moving a card (Ctrl+Z puts it back; a tiny one a click), a new
    // event by double click, a right drag (a right click: the menu on release) and the link handle connecting two cards, a stub to another Part going there ──
    // Locations opens at the page shown last in this adventure (the abbey, from the chapel's link), nothing selected: it
    // is for reference and editing, never where the party or the story is (2026-12-11).
    await nav('Locations')
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Saltmarsh Abbey' && !document.querySelector('.location-summary'), 'Locations at the page shown last')
    // The Party window (Play's dashboard): the current Part in its "where" line, a link to it.
    // Two Parts are under way (the nave in Part 1, the ossuary, with nothing before it, in Part 2): it names both, each a link.
    { const w = await partyWindow()
      await partyHelpers.puntil(w, () => [...document.querySelectorAll('.home-party-where .home-story-part')].map(a => a.textContent).join() === 'Part 1,Part 2', "the Party's two current Parts")
      await partyHelpers.pshot(w, 'out/story-home-part.png')
      await partyHelpers.pjs(w, () => document.querySelector('.home-story-part').click())
      await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 1: The Old Chapel', "the Party's link to the Part")
      await closeWindow(w) }
    // The sidebar's Story: the same Part, still a table (remembered); the toggle shows the graph, remembered too.
    await nav('Story')
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 1: The Old Chapel' && !!document.querySelector('.story-event-row'), 'Story on the current Part, as a table')
    await js(() => document.querySelector('.story-view-toggle').click())
    await until(() => document.querySelectorAll('.story-graph .story-node').length === 3, 'the graph')
    if (await js(() => localStorage.getItem('story-storyline-view')) !== 'graph') fail('The graph view is not remembered')
    // Cards: done faded, the frontier outlined; a label on the door's link.
    await js(l => window.api.entity.save('event-link', l), { id: 'door-nave', a: 'door', b: 'nave', label: 'They push inside', createdAt: now, updatedAt: now })
    await until(() => document.querySelector('.story-link-label[data-id="door-nave"]')?.textContent === 'They push inside' && !!document.querySelector('.story-link[data-id="door-nave"] .map-connection-line'), 'the labelled link')
    if (!(await js(() => document.querySelector('.story-node[data-id="door"]').classList.contains('done') && document.querySelector('.story-node[data-id="nave"]').classList.contains('frontier') && !document.querySelector('.story-node[data-id="door"]').classList.contains('frontier'))))
      fail('The done and frontier cards are not marked')
    if (await js(() => !!document.querySelector('.story-graph .story-graph-xp, .story-graph .story-lvmark'))) fail('The graph still shows ≈XP pills')
    if (await js(() => document.querySelector('.story-node[data-id="nave"] .story-node-encounter')?.textContent ?? '') === '') fail("The nave's card does not show its encounter")
    // A link to another Part's event: a stub with its Part, number and name.
    await js(l => window.api.entity.save('event-link', l), { id: 'nave-ossuary', a: 'nave', b: 'ossuary', createdAt: now, updatedAt: now })
    await until(() => document.querySelector('.story-stub-label[data-far="ossuary"]')?.textContent === 'Part 2 · 1 The ossuary', 'the stub to the ossuary')
    await audit('the storyline graph')
    await sleep(200)
    await screenshot('out/story-graph.png')
    // Zoom scales the whole graph: it opens framing every card at actual size at most; zoomed out, a card is narrower
    // by the same factor and neighbours stay apart; Fit frames them all again.
    const graphView = () => js(() => {
      const g = document.querySelector('.story-graph'), box = g.getBoundingClientRect()
      const cards = [...g.querySelectorAll('.story-node')].map(n => { const r = n.getBoundingClientRect(); return { id: n.dataset.id, l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width } })
      return { scale: +g.dataset.scale, box: { l: box.left, r: box.right, t: box.top, b: box.bottom }, cards }
    })
    const framed = v => v.scale <= 1 && v.cards.every(c => c.l >= v.box.l && c.r <= v.box.r && c.t >= v.box.t && c.b <= v.box.b)
    const fitted = await graphView()
    if (!framed(fitted)) fail('Fit does not frame every card at scale 1 or less: ' + JSON.stringify(fitted))
    // A stub's direction is the graph's, not the view's: a pan moves it with its card, its angle and its label beside
    // its ring unchanged (frame by frame), and a zoom keeps its angle.
    const stubGeom = () => js(() => {
      const g = document.querySelector('.story-stub[data-id="nave-ossuary"]'), l = g.querySelector('.map-connection-line'), ring = g.querySelector('.map-connection-stub-end')
      const box = document.querySelector('.story-graph').getBoundingClientRect(), label = document.querySelector('.story-stub-label[data-far="ossuary"]').getBoundingClientRect()
      const cx = +ring.getAttribute('cx'), cy = +ring.getAttribute('cy')
      return { angle: Math.atan2(+l.getAttribute('y2') - +l.getAttribute('y1'), +l.getAttribute('x2') - +l.getAttribute('x1')), ring: { x: cx, y: cy }, label: { dx: label.left - box.left - cx, dy: label.top - box.top - cy } }
    })
    {
      const before = await stubGeom()
      const g0 = await js(() => { const g = document.querySelector('.story-graph'); return { x: +g.dataset.x, y: +g.dataset.y } })
      let prev = [0, 0]
      for (const [dx, dy] of [[35, 20], [120, -60], [260, 140]]) {
        const sx = dx - prev[0], sy = dy - prev[1]
        prev = [dx, dy]
        await js((dx, dy) => {
          const g = document.querySelector('.story-graph'), r = g.getBoundingClientRect(), x = r.left + 6, y = r.bottom - 6
          const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 1, buttons: 4, pointerId: 1, isPrimary: true })
          g.dispatchEvent(ev('pointerdown', x, y))
          window.dispatchEvent(ev('pointermove', x + dx / 2, y + dy / 2))
          window.dispatchEvent(ev('pointermove', x + dx, y + dy))
          window.dispatchEvent(ev('pointerup', x + dx, y + dy))
        }, sx, sy)
        await until((v, dx, dy) => { const g = document.querySelector('.story-graph'); return Math.abs(+g.dataset.x - v.x - dx) < 0.5 && Math.abs(+g.dataset.y - v.y - dy) < 0.5 }, 'the graph panned', g0, dx, dy)
        await sleep(150)
        const after = await stubGeom()
        if (Math.abs(after.angle - before.angle) > 1e-3) fail(`Panning the graph swung a stub: ${before.angle} -> ${after.angle}`)
        if (Math.abs(after.ring.x - before.ring.x - dx) > 0.5 || Math.abs(after.ring.y - before.ring.y - dy) > 0.5) fail('A stub\'s ring did not move with the pan')
        if (Math.abs(after.label.dx - before.label.dx) > 0.5 || Math.abs(after.label.dy - before.label.dy) > 0.5) fail('Panning moved a stub\'s label off its ring: ' + JSON.stringify({ before: before.label, after: after.label }))
      }
      await screenshot('out/story-graph-stub-panned.png')
      await js(() => document.querySelector('.story-graph [aria-label="Zoom out"]').click())
      await sleep(150)
      if (Math.abs((await stubGeom()).angle - before.angle) > 1e-3) fail('Zooming the graph swung a stub')
      await js(() => document.querySelector('.story-graph [aria-label="Fit"]').click())
      await until(s => Math.abs(+document.querySelector('.story-graph').dataset.scale - s) < 1e-6, 'Fit again', fitted.scale)
      await sleep(150)
    }
    // A left drag on the empty canvas doesn't pan; a middle drag does, from a card too, which stays where it is; Space+drag doesn't.
    {
      const viewNow = () => js(() => { const g = document.querySelector('.story-graph'); return { x: +g.dataset.x, y: +g.dataset.y } })
      const dragFrom = (sel, dx, dy, ctrlKey = false) => js((sel, dx, dy, ctrlKey) => {
        const g = document.querySelector('.story-graph'), el = document.querySelector(sel), r = el.getBoundingClientRect()
        const x = sel === '.story-graph' ? r.left + 6 : r.left + r.width / 2, y = sel === '.story-graph' ? r.bottom - 6 : r.top + r.height / 2
        const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true, ctrlKey })
        ;(sel === '.story-graph' ? g : el).dispatchEvent(ev('pointerdown', x, y))
        window.dispatchEvent(ev('pointermove', x + dx / 2, y + dy / 2))
        window.dispatchEvent(ev('pointermove', x + dx, y + dy))
        window.dispatchEvent(ev('pointerup', x + dx, y + dy))
      }, sel, dx, dy, ctrlKey)
      const v0 = await viewNow()
      await dragFrom('.story-graph', 50, 30)
      await sleep(200)
      { const v = await viewNow(); if (Math.abs(v.x - v0.x) > 0.5 || Math.abs(v.y - v0.y) > 0.5) fail('A plain left drag panned the graph') }
      const card = await js(() => document.querySelector('.story-graph .story-node').dataset.id)
      const posBefore = await js(id => window.api.entity.get('event', id).then(e => JSON.stringify(e.pos ?? null)), card)
      // Cards show the grab cursor (a drag moves one); a middle drag from a card pans, the card staying where it is.
      if (await js(() => getComputedStyle(document.querySelector('.story-graph .story-node')).cursor) !== 'grab') fail('A card does not show the grab cursor')
      await js(sel => {
        const el = document.querySelector(sel), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
        const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 1, buttons: 4, pointerId: 1, isPrimary: true })
        el.dispatchEvent(ev('pointerdown', x, y)); window.dispatchEvent(ev('pointermove', x - 20, y + 10)); window.dispatchEvent(ev('pointermove', x - 40, y + 20)); window.dispatchEvent(ev('pointerup', x - 40, y + 20))
      }, `.story-graph .story-node[data-id="${card}"]`)
      await until(v => { const g = document.querySelector('.story-graph'); return Math.abs(+g.dataset.x - v.x + 40) < 0.5 && Math.abs(+g.dataset.y - v.y - 20) < 0.5 }, 'a middle drag from a card panning the graph', v0)
      await sleep(200)
      if (await js(id => window.api.entity.get('event', id).then(e => JSON.stringify(e.pos ?? null)), card) !== posBefore) fail('A middle drag moved the card')
      // Space no longer pans.
      {
        const v1 = await viewNow()
        await js(() => { const g = document.querySelector('.story-graph'); g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })) })
        await sleep(150)
        await dragFrom('.story-graph', 50, 30)
        await sleep(200)
        await js(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true })))
        const v = await viewNow(); if (Math.abs(v.x - v1.x) > 0.5 || Math.abs(v.y - v1.y) > 0.5) fail('Space+drag panned the graph')
      }
      await js(() => document.querySelector('.story-graph [aria-label="Fit"]').click())
      await sleep(150)
    }
    if (Math.abs(fitted.cards[0].w - 150 * fitted.scale) > 1) fail(`A card is ${fitted.cards[0].w}px wide at scale ${fitted.scale}`)
    const zoomOut = () => js(() => document.querySelector('.story-graph [aria-label="Zoom out"]').click())
    for (let i = 0; i < 3; i++) { await zoomOut(); await sleep(50) }
    await sleep(150)
    const out = await graphView()
    if (!(out.scale < fitted.scale)) fail('Zoom out did not zoom out')
    const doorW = v => v.cards.find(c => c.id === 'door').w
    if (Math.abs(doorW(out) / doorW(fitted) - out.scale / fitted.scale) > 0.02) fail(`A card did not shrink with the zoom: ${doorW(fitted)} -> ${doorW(out)} at ${fitted.scale} -> ${out.scale}`)
    const overlap = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
    for (const a of out.cards) for (const b of out.cards) if (a.id < b.id && overlap(a, b)) fail(`Zoomed out, ${a.id} and ${b.id} overlap`)
    await screenshot('out/story-graph-zoomed-out.png')
    for (let i = 0; i < 6; i++) { await js(() => document.querySelector('.story-graph [aria-label="Zoom in"]').click()); await sleep(50) }
    await sleep(150)
    const zin = await graphView()
    if (!(zin.scale > 1 && zin.scale <= 2)) fail('Zoom in did not go past actual size, up to 2: ' + zin.scale)
    await screenshot('out/story-graph-zoomed-in.png')
    await js(() => document.querySelector('.story-graph [aria-label="Fit"]').click())
    await until(() => +document.querySelector('.story-graph').dataset.scale <= 1, 'Fit')
    await sleep(100)
    if (!framed(await graphView())) fail('Fit does not frame every card again')
    // A drag under the slack is a click: it selects the card and moves nothing.
    {
      await js(() => { const el = document.querySelector('.story-node[data-id="door"]'), b = el.getBoundingClientRect(), x = b.left + 20, y = b.top + 10
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }))
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: x + 2, clientY: y + 1 }))
        window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: x + 2, clientY: y + 1 }))
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x + 2, clientY: y + 1 })) })
      await until(() => document.querySelector('.story-node[data-id="door"]')?.classList.contains('selected'), 'a tiny drag selecting the card')
      await sleep(300)
      if (await js(() => window.api.entity.get('event', 'door').then(e => !!e.pos))) fail('A drag under the slack moved a card')
    }
    // A plain drag moves the door's card to (300, 720) in canvas units, selecting it; Ctrl+Z puts it back in its grid cell.
    const graphPoint = (x, y) => js((x, y) => { const g = document.querySelector('.story-graph'), r = g.getBoundingClientRect(); return { x: r.left + +g.dataset.x + x * +g.dataset.scale, y: r.top + +g.dataset.y + y * +g.dataset.scale } }, x, y)
    const to = await graphPoint(300, 720)
    await js(() => { const el = document.querySelector('.story-node[data-id="door"]'), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: b.left + 20, clientY: b.top + 10 })) })
    await js(p => window.dispatchEvent(new PointerEvent('pointermove', { clientX: p.x, clientY: p.y })), to)
    await sleep(100)
    await js(() => window.dispatchEvent(new PointerEvent('pointerup', { button: 0 })))
    await until(() => window.api.entity.get('event', 'door').then(e => e.pos && Math.abs(e.pos.x - 300) < 1 && Math.abs(e.pos.y - 720) < 1), 'the card moved and saved')
    await until(() => document.querySelector('.story-node[data-id="door"]')?.classList.contains('selected'), 'the moved card selected')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    await until(() => window.api.entity.get('event', 'door').then(e => !e.pos), 'Ctrl+Z putting it back')
    // Double click on the empty canvas: a new event there, its name typed on its card (a mouse event's point is whole
    // pixels, so a few canvas units either way).
    const at = await graphPoint(720, 765)
    await js(p => document.querySelector('.story-graph').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y })), at)
    await until(() => document.activeElement?.classList.contains('story-node-title'), 'the new card being named')
    await typeInPlace('The bell tolls')
    await until(id => window.api.entity.list('event').then(es => es.some(e => e.name === 'The bell tolls' && e.partId === id && e.number === '5' && Math.abs(e.pos.x - 720) < 3 && Math.abs(e.pos.y - 765) < 3)), 'the new event saved where it was made', p2.id)
    const bell = (await js(() => window.api.entity.list('event'))).find(e => e.name === 'The bell tolls')
    // Fit takes in the new card too.
    await js(() => document.querySelector('.story-graph [aria-label="Fit"]').click())
    await until(id => !!document.querySelector(`.story-graph .story-node[data-id="${id}"]`), 'the bell\'s card', bell.id)
    await sleep(150)
    if (!framed(await graphView())) fail('Fit does not frame the new card')
    // The canvas has no edges (2026-11-20): a drag takes the door's card past the old 1200x900 sheet's corner, where
    // it stays after a reload; Fit frames every card and label; panned far beyond the old sheet the sketch grid still
    // fills the box, with no sheet edge; a double click out there makes an event there.
    const farDoor = { x: 1700, y: 1300 }
    const farAt = await graphPoint(farDoor.x, farDoor.y)
    await js(() => { const el = document.querySelector('.story-node[data-id="door"]'), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: b.left + 20, clientY: b.top + 10 })) })
    await js(p => window.dispatchEvent(new PointerEvent('pointermove', { clientX: p.x, clientY: p.y })), farAt)
    await sleep(100)
    await js(() => window.dispatchEvent(new PointerEvent('pointerup', { button: 0 })))
    await until(p => window.api.entity.get('event', 'door').then(e => e.pos && Math.abs(e.pos.x - p.x) < 1 && Math.abs(e.pos.y - p.y) < 1), 'the card moved past the old sheet', farDoor)
    const loaded = new Promise(r => wc.once('did-finish-load', r))
    wc.reload()
    await loaded
    await sleep(1000)
    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    await nav('Story')
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 1: The Old Chapel' && !!document.querySelector('.story-graph .story-node[data-id="door"]'), 'the graph after a reload')
    await sleep(300)
    const doorAt = await js(p => {
      const g = document.querySelector('.story-graph'), r = g.getBoundingClientRect(), c = document.querySelector('.story-node[data-id="door"]').getBoundingClientRect()
      return { dx: c.left + c.width / 2 - (r.left + +g.dataset.x + p.x * +g.dataset.scale), dy: c.top + c.height / 2 - (r.top + +g.dataset.y + p.y * +g.dataset.scale) }
    }, farDoor)
    if ((await js(() => window.api.entity.get('event', 'door'))).pos?.x !== farDoor.x || Math.abs(doorAt.dx) > 2 || Math.abs(doorAt.dy) > 2) fail('The door\'s card did not stay past the old sheet after a reload: ' + JSON.stringify(doorAt))
    // Fit (the view it opened in) frames every card and every label shown.
    const framedAll = () => js(() => {
      const g = document.querySelector('.story-graph'), box = g.getBoundingClientRect()
      const out = [...g.querySelectorAll('.story-node, .map-connection-label:not(.none)')].filter(n => { const r = n.getBoundingClientRect(); return r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 })
      return +g.dataset.scale <= 1 && g.querySelectorAll('.map-connection-label:not(.none)').length >= 2 ? out.map(n => n.dataset.id).join() || 'ok' : 'no labels or scale > 1'
    })
    if (await framedAll() !== 'ok') fail('The graph does not open framing every card and label: ' + await framedAll())
    await js(() => document.querySelector('.story-graph [aria-label="Fit"]').click())
    await sleep(150)
    if (await framedAll() !== 'ok') fail('Fit does not frame every card and label: ' + await framedAll())
    await screenshot('out/story-graph-unbounded-fit.png')
    // Pan by a middle-button drag until (-2400, 3200), far past the old sheet's left and bottom, is in the middle.
    const farEmpty = { x: -2400, y: 3200 }
    await js(p => {
      const g = document.querySelector('.story-graph'), r = g.getBoundingClientRect(), s = +g.dataset.scale
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      const sx = r.left + +g.dataset.x + p.x * s, sy = r.top + +g.dataset.y + p.y * s
      g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 1, buttons: 4, clientX: cx, clientY: cy }))
      window.dispatchEvent(new PointerEvent('pointermove', { buttons: 4, clientX: cx + 10, clientY: cy }))
      window.dispatchEvent(new PointerEvent('pointermove', { buttons: 4, clientX: cx + (cx - sx), clientY: cy + (cy - sy) }))
      window.dispatchEvent(new PointerEvent('pointerup', { button: 1 }))
    }, farEmpty)
    await sleep(200)
    const ground = await js(p => {
      const g = document.querySelector('.story-graph'), r = g.getBoundingClientRect(), s = +g.dataset.scale
      const layers = [...g.querySelectorAll('.location-map-layer')], l = layers[0]?.getBoundingClientRect(), cs = l && getComputedStyle(layers[0])
      const centre = { x: (r.width / 2 - +g.dataset.x) / s, y: (r.height / 2 - +g.dataset.y) / s }
      return {
        layers: layers.length, covers: !!l && Math.abs(l.left - r.left) < 1 && Math.abs(l.top - r.top) < 1 && Math.abs(l.width - r.width) < 1 && Math.abs(l.height - r.height) < 1,
        grid: !!cs && cs.backgroundImage.includes('linear-gradient') && cs.backgroundPosition.split(',')[0].trim().split(' ').map(parseFloat).every((v, i) => Math.abs(v - +(i ? g.dataset.y : g.dataset.x)) < 0.5),
        centred: Math.abs(centre.x - p.x) < 5 && Math.abs(centre.y - p.y) < 5, cards: g.querySelectorAll('.story-node').length,
      }
    }, farEmpty)
    if (ground.layers !== 1 || !ground.covers || !ground.grid || !ground.centred) fail('Panned far past the old sheet, the grid does not fill the box: ' + JSON.stringify(ground))
    await screenshot('out/story-graph-panned.png')
    // A double click there: a new event at that point, its name typed on its card.
    await js(() => { const g = document.querySelector('.story-graph'), r = g.getBoundingClientRect(); g.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })) })
    await until(() => document.activeElement?.classList.contains('story-node-title'), 'the far card being named')
    await typeInPlace('Far afield')
    await until(p => window.api.entity.list('event').then(es => es.some(e => e.name === 'Far afield' && Math.abs(e.pos.x - p.x) < 5 && Math.abs(e.pos.y - p.y) < 5)), 'the far event saved where it was made', farEmpty)
    const farEvent = (await js(() => window.api.entity.list('event'))).find(e => e.name === 'Far afield')
    await until(id => !!document.querySelector(`.story-graph .story-node[data-id="${id}"]`), 'its card', farEvent.id)
    await sleep(150)
    await screenshot('out/story-graph-far-event.png')
    // Back as it was: the far event gone, the door in its grid cell, the view fitted.
    await js(id => window.api.entity.delete('event', id), farEvent.id)
    await js(() => window.api.entity.get('event', 'door').then(e => { delete e.pos; return window.api.entity.save('event', e) }))
    await until(id => !document.querySelector(`.story-node[data-id="${id}"]`), 'the far event gone', farEvent.id)
    await js(() => document.querySelector('.story-graph [aria-label="Fit"]').click())
    await sleep(150)
    // A right drag from the bell's card onto the door's: the bell leads to the door.
    await until(id => !!document.querySelector(`.story-node[data-id="${id}"]`), 'the bell\'s card', bell.id)
    await js(id => { const el = document.querySelector(`.story-node[data-id="${id}"]`), b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })) }, bell.id)
    const door = await js(() => { const b = document.querySelector('.story-node[data-id="door"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })
    await js(p => window.dispatchEvent(new PointerEvent('pointermove', { clientX: p.x, clientY: p.y })), door)
    await until(() => !!document.querySelector('.story-graph .map-connection-draft') && document.querySelector('.story-node[data-id="door"]').classList.contains('droptarget'), 'the link being drawn')
    await sleep(100)
    await screenshot('out/story-graph-connect.png')
    await js(p => window.dispatchEvent(new PointerEvent('pointerup', { button: 2, clientX: p.x, clientY: p.y })), door)
    await until(id => window.api.entity.list('event-link').then(ls => ls.some(l => l.a === id && l.b === 'door')), 'the bell leading to the door', bell.id)
    await until(id => !!document.querySelector(`.story-link[data-a="${id}"][data-b="door"]`), 'its line', bell.id)
    // A right click on a card (a press, the menu event Linux sends with it, a release, no motion): its menu on the release.
    {
      const c = await js(id => { const b = document.querySelector(`.story-node[data-id="${id}"]`).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } }, bell.id)
      await sleep(400)
      await js((id, c) => { const el = document.querySelector(`.story-node[data-id="${id}"]`)
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, clientX: c.x, clientY: c.y }))
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: c.x, clientY: c.y })) }, bell.id, c)
      await sleep(200)
      if (await js(() => !!document.querySelector('[role="menu"]'))) fail('A right press on a card opened its menu before the release')
      await js(c => window.dispatchEvent(new PointerEvent('pointerup', { button: 2, clientX: c.x, clientY: c.y })), c)
      await until(() => !!document.querySelector('[role="menu"]'), 'the card\'s menu on the release')
      await js(() => document.querySelector('[role="menu"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      await until(() => !document.querySelector('[role="menu"]'), 'the menu closed')
    }
    // The selected card's link handle ("Connect", at its rim): dragged onto another card, it links them (then removed).
    {
      await js(id => document.querySelector(`.story-node[data-id="${id}"] .story-node-num`).click(), bell.id)
      await until(id => document.querySelector(`.story-node[data-id="${id}"]`)?.classList.contains('selected') && !!document.querySelector(`.story-node[data-id="${id}"] .link-handle[aria-label="Connect"]`), 'the bell selected, its link handle', bell.id)
      if (await js(() => document.querySelectorAll('.story-graph .link-handle').length) !== 1) fail('A link handle on a card not selected')
      await sleep(150)
      await screenshot('out/story-graph-link-handle.png')
      const h = await js(id => { const b = document.querySelector(`.story-node[data-id="${id}"] .link-handle`).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } }, bell.id)
      const nave = await js(() => { const b = document.querySelector('.story-node[data-id="nave"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })
      await js((id, h, to) => { const el = document.querySelector(`.story-node[data-id="${id}"] .link-handle`)
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: h.x, clientY: h.y }))
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: (h.x + to.x) / 2, clientY: (h.y + to.y) / 2 }))
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: to.x, clientY: to.y })) }, bell.id, h, nave)
      await until(() => !!document.querySelector('.story-graph .map-connection-draft') && document.querySelector('.story-node[data-id="nave"]').classList.contains('droptarget'), 'a link drawn from the handle')
      await js(p => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: p.x, clientY: p.y })), nave)
      await until(id => window.api.entity.list('event-link').then(ls => ls.some(l => l.a === id && l.b === 'nave')), 'the bell leading to the nave by the handle', bell.id)
      const made = (await js(() => window.api.entity.list('event-link'))).find(l => l.a === bell.id && l.b === 'nave')
      await js(id => window.api.entity.delete('event-link', id), made.id)
      await until(id => !document.querySelector(`.story-link[data-a="${id}"][data-b="nave"]`), 'that link removed again', bell.id)
    }
    // The stub goes to the ossuary's Part with it selected; there the stub comes in "from" the nave.
    await js(() => document.querySelector('.story-stub-label[data-far="ossuary"]').click())
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 2: Under the Abbey' && document.querySelector('.story-node[data-id="ossuary"]')?.classList.contains('selected'), "the ossuary's Part, it selected")
    await until(() => document.querySelector('.story-stub-label[data-far="nave"]')?.textContent === 'from Part 1 · 2 The flooded nave', 'the stub coming in')
    await sleep(200)
    await screenshot('out/story-graph-stub.png')

    // ── Pop-outs (step 9): the event pane into an OS window of its own; the page's pane a placeholder; the window
    // following the selection; its links (an NPC in place with Esc back, an event selecting it on the page, a place
    // opening Locations in the main window); its own menu; closing it, or Bring it back, putting the pane back ──
    const { popped, pjs, puntil, pshot } = popoutHelpers(BrowserWindow, sleep)
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The ossuary' && !!document.querySelector('.story-event-pane .pane-popout'), "the ossuary's pane with its pop-out icon")
    if (await js(() => document.querySelector('.story-event-pane .pane-popout').title) !== 'Pop out') fail('The pop-out icon\'s tooltip is wrong')
    const popWin = await popped(() => js(() => document.querySelector('.story-event-pane .pane-popout').click()))
    await puntil(popWin, () => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The ossuary' && !document.querySelector('.pane-popout'), 'the ossuary in its own window')
    await until(() => !!document.querySelector('.story-side .popped-placeholder .popped-back') && !document.querySelector('.story-side .story-event-pane'), 'the placeholder in the page')
    if (popWin.getTitle() !== 'The ossuary') fail('The popped window\'s title is wrong: ' + popWin.getTitle())
    // Styles came along.
    if (await pjs(popWin, () => getComputedStyle(document.querySelector('.story-event-pane .sb-header')).backgroundColor) === 'rgba(0, 0, 0, 0)') fail('The popped pane has no styles')
    await audit('the Story page with its pane popped out')
    await sleep(200)
    await screenshot('out/story-popout-placeholder.png')
    await pshot(popWin, 'out/story-popout-event.png')
    // It follows the page: Part 1's storyline, the door selected on the graph.
    await nav('Story')
    await until(() => !!document.querySelector('.story-node[data-id="door"]'), 'Part 1\'s graph')
    await js(() => document.querySelector('.story-node[data-id="door"]').click())
    await puntil(popWin, () => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'At the chapel door', 'the popped pane following the selection')
    for (let i = 0; i < 30 && popWin.getTitle() !== 'At the chapel door'; i++) await sleep(100)
    if (popWin.getTitle() !== 'At the chapel door') fail('The popped window\'s title does not follow: ' + popWin.getTitle())
    // An NPC's link shows the NPC in place in the window; its Esc goes back (and the page keeps its selection).
    await pjs(popWin, () => document.querySelector('.story-event-pane .story-fact-npcs .entity-link').click())
    await puntil(popWin, () => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && !document.querySelector('.story-event-pane'), 'Maud in place in the window')
    await pjs(popWin, () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await puntil(popWin, () => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'At the chapel door', 'Esc back to the door')
    if (!(await js(() => document.querySelector('.story-node[data-id="door"]')?.classList.contains('selected')))) fail('Esc in the window reached the page')
    // Its ⋯ menu opens in the window.
    await pjs(popWin, () => document.querySelector('.story-event-pane .story-event-more').click())
    await puntil(popWin, () => !!document.querySelector('.location-menu') && [...document.querySelectorAll('.location-menu button')].some(b => b.textContent.startsWith('Connect to')), 'the event menu in the window')
    if (await js(() => !!document.querySelector('.location-menu'))) fail('The popped pane\'s menu opened in the main window')
    await pjs(popWin, () => document.querySelector('.location-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await puntil(popWin, () => !document.querySelector('.location-menu'), 'the menu closed')
    // An event's link (Leads to) selects it on the page; the window follows.
    await pjs(popWin, () => document.querySelector('.story-event-pane .story-fact-leads .story-event-go').click())
    await until(() => document.querySelector('.story-node[data-id="nave"]')?.classList.contains('selected'), 'the nave selected on the page')
    await puntil(popWin, () => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The flooded nave', 'the window on the nave')
    // A place's link opens it on the main window's Locations page; the window keeps its event.
    await pjs(popWin, () => document.querySelector('.story-event-pane .story-fact-where .entity-link').click())
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Saltmarsh Abbey' && document.querySelector('.location-summary .location-summary-name')?.textContent === 'Old Chapel', 'the Old Chapel on the main window')
    await sleep(300)
    if (await pjs(popWin, () => document.querySelector('.story-event-pane .story-event-name')?.textContent) !== 'The flooded nave') fail('The popped pane changed when a place opened')
    // Closing the window brings the pane back into the page.
    await nav('Story')
    await until(() => !!document.querySelector('.story-side .popped-placeholder'), 'the placeholder again')
    popWin.close()
    await until(() => !document.querySelector('.popped-placeholder') && !!document.querySelector('.story-side .stat-block-4e .sb-header'), 'the pane back in the page')
    // A Part's pane pops out from the Parts table; Bring it back closes its window.
    await js(() => document.querySelector('.story-up').click())
    await until(() => !!document.querySelector('.story-part-row'), 'the Parts table')
    await js(() => document.querySelector('.story-part-row').click())
    await until(() => !!document.querySelector('.story-part-pane .pane-popout'), "a Part's pane with its pop-out icon")
    const partWin = await popped(() => js(() => document.querySelector('.story-part-pane .pane-popout').click()))
    await puntil(partWin, () => !!document.querySelector('.story-part-pane .story-part-open'), 'the Part in its own window')
    await js(() => document.querySelector('.popped-placeholder .popped-back').click())
    for (let i = 0; i < 50 && !partWin.isDestroyed(); i++) await sleep(100)
    if (!partWin.isDestroyed()) fail('Bring it back did not close the window')
    await until(() => !!document.querySelector('.story-side .story-part-pane'), "the Part's pane back")

    // ── Revision 2's R5-R6: one Arc and two Parts (the Parts table, no Arc headers), both Parts pinned while both are
    // under way; level marks set from a menu (one above the level in effect, typed in place), edited by double click and
    // removed (Delete, or Remove level mark) on a Part, an event and a place, the derived levels and chips following; a
    // conflicting mark's warning; a quest on an event (+ Quest in its pane, at its level on Rewards, Done granting) ──
    await js(async () => { const c = await window.api.adventure.create('Midnight Glass'); await window.api.adventure.open(c.id) })
    await sleep(600)
    const [g1Part] = await parts()
    const g2Part = await js(a => window.api.story.addPart(a), g1Part.arcId)
    for (const e of [event('arrive', g1Part.id, '1', 'Arrival'), event('ball', g1Part.id, '2', 'The masked ball'), event('hall', g2Part.id, '1', 'The mirror hall')])
      await js(x => window.api.entity.save('event', x), e)
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [loc('manor', 'Glasswick Manor', { partId: g1Part.id }), loc('cellar', 'Wine Cellar', { parentId: 'manor', key: '1' })])
    await nav('Story')
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 1', 'Story on Part 1')
    if (await js(() => !!document.querySelector('.story-path-arc'))) fail('One Arc shows in the path')
    await js(() => document.querySelector('.story-up').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 2, 'the Parts table of two Parts')
    if (await js(() => document.querySelectorAll('.story-arc-row').length)) fail('One Arc has a header row')
    // Every Part holding a frontier event is pinned.
    if (await js(() => document.querySelectorAll('.story-part-now').length) !== 2) fail('Both Parts under way are not pinned')
    { const w = await partyWindow()
      await partyHelpers.puntil(w, () => [...document.querySelectorAll('.home-party-where .home-story-part')].map(a => a.textContent).join() === 'Part 1,Part 2', "the Party naming both Parts")
      await closeWindow(w) }
    await nav('Story')
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Part 1', 'Story on the first of them')
    await js(() => document.querySelector('.story-up').click())
    await until(() => document.querySelectorAll('.story-part-row').length === 2, 'the Parts table again')
    await sleep(200)
    await screenshot('out/story-one-arc.png')
    const levelCell = id => js(id => document.querySelector(`.story-part-row[data-id="${id}"] .story-part-level-cell`)?.textContent, id)
    const markOf = sel => js(s => document.querySelector(s)?.dataset.mark, sel)
    // A Part's mark from its row's menu: typed in place from one above the level in effect (2), kept as 3.
    await rightClick(`.story-part-row[data-id="${g2Part.id}"]`)
    await until(() => !!document.querySelector('.location-menu .menu-level-mark'), "the Part's menu with Level from here…")
    if (await js(() => !!document.querySelector('.location-menu .menu-level-mark-remove'))) fail('Remove level mark offered with no mark')
    await js(() => document.querySelector('.location-menu .menu-level-mark').click())
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Level from here' && document.activeElement.textContent === '2', 'the new mark being typed, from 2')
    await typeInPlace('3')
    await until(id => window.api.entity.get('part', id).then(p => p.levelMark === 3), "the Part's mark saved", g2Part.id)
    await until(id => document.querySelector(`.story-part-row[data-id="${id}"] .story-part-level-cell`)?.textContent === '3', 'Part 2 at level 3', g2Part.id)
    if (await markOf(`.story-part-row[data-id="${g2Part.id}"] .level-mark`) !== '3') fail("Part 2's row has no mark chip")
    if (await markOf(`.story-part-row[data-id="${g1Part.id}"] .level-mark`)) fail('Part 1 shows a mark it has not')
    // Double click edits it (Esc puts it back); Delete with the chip focused removes it, and the Part stays.
    await mouse(`.story-part-row[data-id="${g2Part.id}"] .level-mark-level`, 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Level from here', 'the mark being edited')
    await js(() => { document.execCommand('insertText', false, '9'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    await sleep(300)
    if ((await js(id => window.api.entity.get('part', id), g2Part.id)).levelMark !== 3) fail('Esc did not put the mark back')
    await js(id => { const c = document.querySelector(`.story-part-row[data-id="${id}"] .level-mark`); c.focus(); c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true })) }, g2Part.id)
    await until(id => window.api.entity.get('part', id).then(p => p && !('levelMark' in p)), 'the mark removed by Delete', g2Part.id)
    await until(id => document.querySelector(`.story-part-row[data-id="${id}"] .story-part-level-cell`)?.textContent === '1' && !document.querySelector('.level-mark'), 'Part 2 back at level 1', g2Part.id)
    if (await js(() => !!document.querySelector('.story-delete-part-body')) || (await parts()).length !== 2) fail('Delete on the chip asked to delete the Part')
    // Set again from the Part's pane (⋯), shown there and in its chip.
    await js(id => document.querySelector(`.story-part-row[data-id="${id}"]`).click(), g2Part.id)
    await until(() => !!document.querySelector('.story-part-pane .story-part-more'), "Part 2's pane with ⋯")
    await js(() => document.querySelector('.story-part-pane .story-part-more').click())
    await until(() => !!document.querySelector('.location-menu .menu-level-mark'), "the pane's menu")
    await js(() => document.querySelector('.location-menu .menu-level-mark').click())
    await until(() => document.activeElement?.closest('.story-part-pane') && document.activeElement.getAttribute('aria-label') === 'Level from here', 'the mark typed in the pane')
    await typeInPlace('3')
    await until(() => document.querySelector('.story-part-pane .level-mark')?.dataset.mark === '3' && document.querySelector('.story-part-pane .story-part-level')?.textContent === 'L3 · Part mark', "the pane's mark and chip")
    await audit('the Parts table with a mark')
    await sleep(200)
    await screenshot('out/story-mark-part.png')

    // An event's mark from its card's menu (the graph): the ball from level 2; what follows it in Part 1 too, Part 2 keeps its own.
    await mouse(`.story-part-row[data-id="${g1Part.id}"]`, 'dblclick')
    await until(() => !!document.querySelector('.story-graph .story-node[data-id="ball"]'), "Part 1's graph")
    await rightClick('.story-node[data-id="ball"]')
    await until(() => !!document.querySelector('.location-menu .menu-level-mark'), "the ball's menu")
    await js(() => document.querySelector('.location-menu .menu-level-mark').click())
    await until(() => document.activeElement?.closest('.story-node[data-id="ball"]') && document.activeElement.textContent === '2', "the ball's mark typed on its card")
    await typeInPlace('2')
    await until(() => window.api.entity.get('event', 'ball').then(e => e.levelMark === 2), "the ball's mark saved")
    await until(() => document.querySelector('.story-node[data-id="ball"] .level-mark')?.dataset.mark === '2' && !document.querySelector('.story-node[data-id="arrive"] .level-mark'), "the ball's card chip")
    await js(() => document.querySelector('.story-node[data-id="ball"]').click())
    await until(() => document.querySelector('.story-event-pane .story-event-part')?.textContent === 'Part 1 · L2 · from The masked ball' && document.querySelector('.story-event-pane .level-mark')?.dataset.mark === '2', "the ball's pane: its level from its mark")
    if (await js(() => document.querySelector('.story-bar .story-bar-level')?.textContent) !== 'L1-2 · start') fail("Part 1's span is wrong: " + await js(() => document.querySelector('.story-bar .story-bar-level')?.textContent))
    await sleep(200)
    await screenshot('out/story-mark-event.png')
    // The table shows it beside the number.
    await js(() => document.querySelector('.story-view-toggle').click())
    await until(() => document.querySelector('.story-event-row[data-id="ball"] .story-row-num-cell .level-mark')?.dataset.mark === '2', "the ball's row chip")
    await js(() => document.querySelector('.story-view-toggle').click())
    // A conflicting mark (Part 2's hall at 2, below Part 2's 3): the warning icon, kept; then edited to 4 in the pane, no warning.
    await js(id => window.api.entity.get('event', 'hall').then(e => window.api.entity.save('event', { ...e, levelMark: 2 })))
    await js(() => document.querySelector('.story-up').click())
    await until(() => !!document.querySelector('.story-parts'), 'the Parts table for Part 2')
    await mouse(`.story-part-row[data-id="${g2Part.id}"]`, 'dblclick')
    await until(() => !!document.querySelector('.story-node[data-id="hall"]'), "Part 2's graph")
    await js(() => document.querySelector('.story-node[data-id="hall"]').click())
    await until(() => document.querySelector('.story-event-pane .level-mark .level-warning')?.title === 'Level 2 is below level 3, already in effect here (from Part 2): raise it, or remove the mark', "the hall's warning")
    if (await js(() => !document.querySelector('.story-node[data-id="hall"] .level-mark .level-warning'))) fail('The conflicting card shows no warning')
    await sleep(200)
    await screenshot('out/story-mark-conflict.png')
    await mouse('.story-event-pane .level-mark .level-mark-level', 'dblclick')
    await until(() => document.activeElement?.closest('.story-event-pane') && document.activeElement.getAttribute('aria-label') === 'Level from here', "the hall's mark being edited")
    await typeInPlace('4')
    await until(() => window.api.entity.get('event', 'hall').then(e => e.levelMark === 4) && document.querySelector('.story-event-pane .level-mark')?.dataset.mark === '4' && !document.querySelector('.story-event-pane .level-warning'), 'the hall at 4, no warning')
    // Remove level mark from the pane's ⋯.
    await js(() => document.querySelector('.story-event-pane .story-event-more').click())
    await until(() => !!document.querySelector('.location-menu .menu-level-mark-remove'), 'Remove level mark in the menu')
    await js(() => document.querySelector('.location-menu .menu-level-mark-remove').click())
    await until(() => window.api.entity.get('event', 'hall').then(e => !('levelMark' in e)) && !document.querySelector('.story-event-pane .level-mark'), "the hall's mark removed")
    await until(() => document.querySelector('.story-event-pane .story-event-part')?.textContent === 'Part 2 · L3 · Part mark', 'the hall at its Part\'s level again')

    // A place's mark from its row's menu (the top level's table): the manor from level 4, its cellar with it; the cellar
    // marked 2, below the manor holding it (the warning), then Remove level mark.
    await nav('Locations')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="manor"]'), 'the top level with the manor')
    await rightClick('.location-table .location-row[data-id="manor"]')
    await until(() => !!document.querySelector('.location-menu .menu-level-mark'), "the manor's menu")
    await js(() => document.querySelector('.location-menu .menu-level-mark').click())
    await until(() => document.activeElement?.closest('.location-summary .location-fact-part') && document.activeElement.textContent === '2', "the manor's mark typed on its level line, from 2")
    await typeInPlace('4')
    await until(() => window.api.entity.get('location', 'manor').then(l => l.levelMark === 4), "the manor's mark saved")
    await until(() => document.querySelector('.location-summary .location-fact-part .level-mark')?.dataset.mark === '4' && document.querySelector('.location-summary .location-fact-part .level-chip')?.textContent === 'L4 · from Glasswick Manor', "the manor's level line")
    await mouse('.location-table .location-row[data-id="manor"]', 'dblclick')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="cellar"]'), "the manor's page")
    await until(() => document.querySelector('.location-here-facts .location-fact-part .level-mark')?.dataset.mark === '4', "the manor's own pane with its mark")
    await rightClick('.location-table .location-row[data-id="cellar"]')
    await until(() => !!document.querySelector('.location-menu .menu-level-mark'), "the cellar's menu")
    await js(() => document.querySelector('.location-menu .menu-level-mark').click())
    await until(() => document.activeElement?.closest('.location-summary') && document.activeElement.textContent === '5', "the cellar's mark, from 5")
    await typeInPlace('2')
    await until(() => document.querySelector('.location-summary .location-fact-part .level-warning')?.title === 'Level 2 is below level 4 of Glasswick Manor, which holds it: raise it, or remove the mark', "the cellar's warning")
    await sleep(200)
    await screenshot('out/story-mark-place.png')
    await rightClick('.location-table .location-row[data-id="cellar"]')
    await until(() => !!document.querySelector('.location-menu .menu-level-mark-remove'), "the cellar's Remove level mark")
    await js(() => document.querySelector('.location-menu .menu-level-mark-remove').click())
    await until(() => window.api.entity.get('location', 'cellar').then(l => !('levelMark' in l)) && document.querySelector('.location-summary .location-fact-part .level-chip')?.textContent === 'L4 · from Glasswick Manor', 'the cellar at the manor\'s level')
    if (await js(() => !!document.querySelector('.location-pin .level-mark, .location-map .level-mark'))) fail('A mark shows on a map pin')

    // A quest on an event: + Quest in the ball's pane (Minor, its name typed at once), at the ball's level 2 (Part 1
    // enters at 1); in Part 1's pane with its event; on Rewards at level 2; Done grants its reward.
    await nav('Story')
    await until(() => !!document.querySelector('.story-node[data-id="ball"]'), "Part 1's graph again")
    await js(() => document.querySelector('.story-node[data-id="ball"]').click())
    await until(() => !!document.querySelector('.story-event-quests .story-add-quest'), "the ball's Quests")
    await js(() => document.querySelector('.story-event-quests .story-add-quest').click())
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Quest name' && !!document.activeElement.closest('.story-event-quests'), 'the new quest being named')
    await js(() => { document.execCommand('insertText', false, 'Unmask the Countess'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    await until(() => window.api.entity.list('quest').then(qs => qs.length === 1 && qs[0].name === 'Unmask the Countess' && qs[0].eventId === 'ball' && qs[0].kind === 'minor' && !('partId' in qs[0])), 'the quest on the ball')
    const countess = (await js(() => window.api.entity.list('quest')))[0]
    await js((n, q) => window.api.entity.save('treasure', { id: 'mask', questId: q, money: { text: 'a jeweled mask', gp: 90 }, createdAt: n, updatedAt: n }), now, countess.id)
    // Level 2's Minor quest: 125 XP shared (DMG p. 122), 25 each for five.
    await until(() => document.querySelector('.story-event-quests .quest-row select')?.selectedOptions[0]?.textContent === 'Minor' && document.querySelector('.story-event-quests .quest-row .quest-xp')?.textContent === '25' && document.querySelector('.story-event-quests .quest-columns')?.textContent.includes('XP each'), 'the quest priced at level 2, its XP in its own column under a header')
    await audit('an event pane with a quest')
    await sleep(200)
    await screenshot('out/story-event-quest.png')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => document.querySelector('.story-part-quests .quest-row .quest-event-link')?.textContent.trim() === '2 · The masked ball', "the quest in Part 1's pane with its event")
    await nav('Rewards')
    await until(() => !!document.querySelector('.rewards-level-row[data-level="2"]'), 'Rewards with level 2')
    await js(() => document.querySelector('.rewards-level-row[data-level="2"]').click())
    await until(q => !!document.querySelector(`.rewards-level .level-quest-row[data-id="${q}"] .quest-event-link`), 'the quest on Rewards at level 2', countess.id)
    await js(() => document.querySelector('.rewards-level .level-quest-row .quest-event-link').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'The masked ball', "the quest's event link")
    await js(() => document.querySelector('.story-event-quests .quest-row input[type="checkbox"]').click())
    await until(() => [...document.querySelectorAll('.grant-treasure-row')].some(r => r.textContent.includes('jeweled mask')), "the quest's reward offered")
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent.trim() === 'Grant treasure').click())
    await until(q => Promise.all([window.api.entity.get('treasure', 'mask'), window.api.entity.get('quest', q)]).then(([t, x]) => t.found === true && x.done === true), 'the quest done, its reward granted', countess.id)
    await nav('Rewards')
    await until(() => !!document.querySelector('.rewards-level-row[data-level="2"]'), 'Rewards again')
    await js(() => document.querySelector('.rewards-level-row[data-level="2"]').click())
    await until(q => document.querySelector(`.rewards-level .level-quest-row[data-id="${q}"] input[type="checkbox"]`)?.checked === true, 'the quest done on Rewards', countess.id)
    await sleep(200)
    await screenshot('out/story-rewards-event-quest.png')
    if (!bellId) fail('No adventure')
    if ((await js(() => window.__confirms)).length) fail('A native confirm opened: ' + JSON.stringify(await js(() => window.__confirms)))
    if (!adventureId) fail('No adventure')
    clearTimeout(timeout)
    console.log('Story smoke passed')
    finish(0)
  } catch (e) {
    console.error(e)
    finish(1)
  }
})
