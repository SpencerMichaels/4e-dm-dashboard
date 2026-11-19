// Story data (docs/story-and-npcs-plan.md, step 5), end to end: a new adventure's one Arc and Part; a place's Part as a
// line of its summary ("No Part" and the warning for a place with an encounter and none, the chevron's menu of Parts,
// Part ▸ in a place's menu, a place inside one taking its Part "from" it, Inherit); the Rewards page's rows as Parts
// ("Level N · …"), + Part, a quest and a new encounter going into the selected Part, the first level and designed party
// size changed in place; the encounter builder's frame from its Part ("Part 2 · level 2, for 5 PCs") with today's PCs
// beside it; the main commands that reorder Parts (add before the first, move, delete with the content going to the
// Part taking its level); and an adventure from before Parts migrated when it opens. Invented content only. Windows are
// hidden and render offscreen. Run with `npm run test:ui -- story` (or `npm run build` and electron on this file).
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
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Story smoke timed out'); finish(1) }, 240000)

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
    const screenshot = async path => {
      let f = null
      const on = (_e, _dirty, image) => { f = image }
      wc.on('paint', on)
      wc.invalidate()
      for (let i = 0; i < 50 && !f; i++) await sleep(100)
      wc.off('paint', on)
      if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG())
    }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/story-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    const nav = label => js(l => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith(l)).click(), label)
    const mouse = (sel, type, opts = {}) => js((s, t, o) => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, ...o })) }, sel, type, opts)
    const typeInPlace = text => js(t => { const el = document.activeElement; document.execCommand('insertText', false, t); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) }, text)
    const menuItem = label => js(l => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent.startsWith(l)).click(), label)
    const parts = async () => (await js(() => window.api.entity.list('part'))).sort((a, b) => a.order - b.order)
    const partLine = () => js(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent)
    const rows = () => js(() => [...document.querySelectorAll('.rewards-level-row')].map(r => r.firstElementChild.textContent).join(' | '))

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    const adventureId = await js(async () => { const c = await window.api.adventure.create('Bell of Harrowmere'); await window.api.adventure.open(c.id); return c.id })
    await sleep(800)

    // ── A new adventure: one Arc ("Arc 1") and one Part at level 1, designed for five PCs ──
    const arcs = await js(() => window.api.entity.list('arc'))
    const [first] = await parts()
    const adventure = await js(() => window.api.adventure.list().then(l => l[0]))
    if (arcs.length !== 1 || arcs[0].name !== 'Arc 1' || (await parts()).length !== 1 || first.name !== 'Level 1' || first.arcId !== arcs[0].id || adventure.startLevel !== 1 || adventure.partySize !== 5)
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
    await until(() => document.querySelector('.location-summary .location-fact-part .level-warning')?.title === 'No Part: its encounter has no level', "the chapel's No Part warning")
    if (await partLine() !== 'No Part') fail('The chapel\'s Part line is wrong: ' + await partLine())
    await sleep(200)
    await screenshot('out/story-place-no-part.png')
    await js(() => document.querySelector('.location-summary .location-part-pick').click())
    await until(() => !!document.querySelector('.location-menu .location-part-choice'), 'the menu of Parts')
    const choices = await js(() => [...document.querySelectorAll('.location-menu button')].map(b => b.textContent).join())
    if (choices !== 'Part 1 · L1,None') fail('The menu of Parts is wrong: ' + choices)
    await menuItem('Part 1 · L1')
    await until(id => window.api.entity.get('location', 'chapel').then(l => l.partId === id), "the chapel's Part saved", first.id)
    await until(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent === 'Part 1 · L1' && !document.querySelector('.location-summary .level-warning'), "the chapel's Part line")
    // The town's menu: Part ▸ Part 1; then the chapel inherits it ("from Harrowmere") once it clears its own.
    await nav('Locations')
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
    await until(() => document.querySelector('.location-here-facts .location-fact-part .location-fact-text')?.textContent === 'Part 1 · L1', "the town's own Part line")
    await js(() => document.querySelector('.location-table .location-row[data-id="chapel"]').click())
    await until(() => !!document.querySelector('.location-summary .location-part-pick'), 'the chapel selected again')
    await js(() => document.querySelector('.location-summary .location-part-pick').click())
    await until(() => !!document.querySelector('.location-menu .location-part-clear'), 'the menu with Inherit')
    if (await js(() => document.querySelector('.location-menu .location-part-clear').textContent) !== 'Inherit (Part 1 · L1)') fail('Inherit is not offered')
    await js(() => document.querySelector('.location-menu .location-part-clear').click())
    await until(() => window.api.entity.get('location', 'chapel').then(l => !('partId' in l)), "the chapel's own Part cleared")
    await until(() => document.querySelector('.location-summary .location-fact-part .location-fact-text')?.textContent === 'Part 1 · L1 · from Harrowmere', 'the inherited Part')
    await sleep(200)
    await screenshot('out/story-place-part.png')

    // ── Rewards: a row per Part; + Part adds the next level; a quest and a new encounter go into the selected Part ──
    await nav('Rewards')
    await until(() => !!document.querySelector('.rewards-level-row'), 'the Rewards page')
    if (await rows() !== 'Level 1 · Part 1') fail('The Rewards rows are wrong: ' + await rows())
    // The chapel's fight is in Part 1, through the town.
    await until(() => [...document.querySelectorAll('.level-encounter-row')].some(r => r.textContent.includes('Old Chapel')), "Part 1's encounter")
    await js(() => document.querySelector('.rewards-add-part').click())
    await until(() => document.querySelectorAll('.rewards-level-row').length === 2 && document.querySelector('.rewards-level-row[aria-selected="true"]')?.textContent.startsWith('Level 2 · Part 2'), 'the new Part, selected')
    const second = (await parts())[1]
    if (second?.name !== 'Level 2' || second.arcId !== arcs[0].id) fail('+ Part did not add the next level in the Arc: ' + JSON.stringify(second))
    if (await js(() => [...document.querySelectorAll('.level-encounter-row')].length)) fail('The new Part lists another Part\'s encounter')
    await js(() => [...document.querySelectorAll('.rewards-level .quest-section button')].find(b => b.textContent.trim() === '+ Quest').click())
    await until(() => !!document.querySelector('.rewards-level .quest-row'), 'the new quest')
    const quest = (await js(() => window.api.entity.list('quest')))[0]
    if (quest?.partId !== second.id || 'level' in quest) fail('The quest is not in the selected Part: ' + JSON.stringify(quest))
    // Its own treasure goes into the Part too.
    await js(() => [...document.querySelectorAll('.rewards-level .treasure-others button')].find(b => b.textContent.trim() === '+ Currency').click())
    await until(() => window.api.entity.list('treasure').then(ts => ts.length === 1), 'the treasure')
    const loose = (await js(() => window.api.entity.list('treasure')))[0]
    if (loose.partId !== second.id || 'level' in loose) fail('Loose treasure is not in the selected Part: ' + JSON.stringify(loose))
    await sleep(300)
    await screenshot('out/story-rewards-parts.png')

    // The first level and the designed size change in place: every Part moves with the first.
    await mouse('.rewards-start-level', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'First level', 'the first level being edited')
    await typeInPlace('3')
    await until(() => document.querySelector('.rewards-level-row')?.firstElementChild.textContent === 'Level 3 · Part 1', 'the Parts at levels 3 and 4')
    if (await rows() !== 'Level 3 · Part 1 | Level 4 · Part 2') fail('The rows after the first level changed are wrong: ' + await rows())
    await mouse('.rewards-party-size', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Party size', 'the party size being edited')
    await typeInPlace('4')
    await until(() => window.api.adventure.list().then(l => l[0].partySize === 4), 'the designed size saved')

    // ── The builder's frame: its Part's level and the designed size; today's PCs beside it when they differ ──
    await js(() => [...document.querySelectorAll('.rewards-level-row')].find(r => r.textContent.startsWith('Level 4')).click())
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"]')?.textContent.startsWith('Level 4'), 'Part 2 selected')
    await js(() => [...document.querySelectorAll('.level-encounters button')].find(b => b.textContent.trim() === '+ New encounter').click())
    await until(() => document.querySelector('.encounter-frame')?.textContent.trim() === 'Part 2 · level 4, for 4 PCs', 'the builder\'s frame from its Part')
    if (await js(() => !!document.querySelector('.encounter-level-note'))) fail('The builder shows today\'s party with no PCs')
    const made = (await js(() => window.api.entity.list('encounter'))).find(e => e.id !== 'chapel-fight')
    if (made?.partId !== second.id || 'level' in made || 'partySize' in made) fail('The new encounter is not in the Part: ' + JSON.stringify(made))
    await js(p => window.api.entity.save('player-character', p), { id: 'brannoc', name: 'Brannoc', playerName: '', level: 3, active: true, createdAt: now, updatedAt: now })
    await until(() => document.querySelector('.encounter-level-note')?.textContent.trim() === '· today 1 PC at level 3', "today's PCs beside the frame")
    await sleep(300)
    await screenshot('out/story-builder-frame.png')

    // ── The commands that reorder Parts, in main ──
    // Before the first (level 3, so level 2): every other Part keeps its level.
    const before = await js(() => window.api.story.addPart('start'))
    let list = await parts()
    let start = (await js(() => window.api.adventure.list().then(l => l[0]))).startLevel
    if (list[0].id !== before.id || start !== 2 || list.length !== 3) fail('A Part before the first did not lower the start level: ' + JSON.stringify({ list, start }))
    // Moving the new first Part to the end: it takes level 4, the others step down.
    await js((id, arc) => window.api.story.movePart(id, 2, arc), before.id, list[0].arcId)
    list = await parts()
    if (list.map(p => p.id).join() !== [first.id, second.id, before.id].join()) fail('The move did not reorder the Parts: ' + JSON.stringify(list))
    // Deleting Part 2 (level 3): its quest, treasure and encounter go to the Part now at its level.
    await js(id => window.api.story.deletePart(id), second.id)
    list = await parts()
    if (list.map(p => p.id).join() !== [first.id, before.id].join()) fail('The delete did not leave the other Parts: ' + JSON.stringify(list))
    await until(id => Promise.all([window.api.entity.list('quest'), window.api.entity.list('treasure'), window.api.entity.list('encounter')]).then(([q, t, e]) => q[0].partId === id && t[0].partId === id && e.find(x => x.id !== 'chapel-fight').partId === id), 'the content moved to the heir', before.id)
    // The only Part can't be deleted.
    await js(id => window.api.story.deletePart(id), before.id)
    if (await js(id => window.api.story.deletePart(id).then(() => 'deleted', () => 'refused'), first.id) !== 'refused') fail('The last Part was deleted')
    // Level 1 has no level before it.
    await js(() => window.api.adventure.update({ startLevel: 1 }))
    if (await js(() => window.api.story.addPart('start').then(() => 'added', () => 'refused')) !== 'refused') fail('A Part was added before level 1')

    // ── An adventure from before Parts: levels on its records become Parts when it opens ──
    const oldId = await js(async () => { const c = await window.api.adventure.create('Old Levels'); return c.id })
    const dir = join(root, 'user', 'adventures', oldId)
    for (const sub of ['arcs', 'parts']) for (const f of readdirSync(join(dir, sub))) rmSync(join(dir, sub, f))
    const meta = JSON.parse(readFileSync(join(dir, 'adventure.json'), 'utf8'))
    delete meta.startLevel; delete meta.partySize
    writeFileSync(join(dir, 'adventure.json'), JSON.stringify(meta))
    const put = (sub, id, data) => { mkdirSync(join(dir, sub), { recursive: true }); writeFileSync(join(dir, sub, `${id}.json`), JSON.stringify({ id, createdAt: now, updatedAt: now, ...data })) }
    put('locations', 'keep', { name: 'Keep', description: '', tags: [] })
    put('encounters', 'gate', { name: 'Gate', creatures: [], tags: [], locationId: 'keep', level: 3, partySize: 4 })
    put('quests', 'bell', { name: 'Ring the bell', kind: 'minor', level: 4 })
    put('levels', '4', { id: '4', level: 4, treasure: { mode: 'free' }, updatedAt: now })
    await js(id => window.api.adventure.open(id), oldId)
    await sleep(500)
    list = await parts()
    if (list.map(p => p.name).join() !== 'Level 3,Level 4' || list[1].treasure?.mode !== 'free') fail('The old levels did not become Parts: ' + JSON.stringify(list))
    if ((await js(() => window.api.entity.get('location', 'keep'))).partId !== list[0].id) fail('The keep did not take its encounter\'s Part')
    if ((await js(() => window.api.entity.get('quest', 'bell'))).partId !== list[1].id) fail('The quest did not take the Part at its level')
    if (!existsSync(join(dir, 'encounters', '_legacy-gate.json')) || !existsSync(join(dir, 'levels', '_legacy-4.json'))) fail('The originals were not kept')
    await nav('Rewards')
    await until(() => document.querySelectorAll('.rewards-level-row').length === 2, 'the migrated Parts on Rewards')
    if (await rows() !== 'Level 3 · Part 1 | Level 4 · Part 2') fail('The migrated rows are wrong: ' + await rows())
    if (await js(() => document.querySelectorAll('.rewards-level-row')[1].lastElementChild.textContent) !== 'Free') fail('The level plan\'s mode is not its Part\'s')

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
