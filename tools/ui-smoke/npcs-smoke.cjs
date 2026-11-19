// NPCs, end to end: the NPCs page (+ NPC with its name typed in place, the attitude menu, the place picker, a note,
// dead ones greyed), "NPCs here" on the Location page (a place's summary and the location's own pane), a click on an
// NPC's link showing its pane in place of the pane it is in (Esc back) there and on the Home board, an @ link to an
// NPC with its hover card, "New NPC: <name>" from @, its creature (a published one picked, its stat block opened, Edit
// making it the NPC's own copy, which the Creatures page does not list, Remove deleting it, New making a blank own one),
// Delete (the key and the trash, after the app's confirm; an NPC's own creature goes with it), and a
// deleted location's NPCs moving to the place holding it. Invented content only. Windows are hidden and render
// offscreen. Run with `npm run test:ui -- npcs` (or `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const root = mkdtempSync(join(tmpdir(), '4e-npcs-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
// Published content: the invented fixture pack (test-content.cjs), never the DM's install.
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
// The build to test: $FOUR_E_OUT_DIR (`npm run test:ui` builds a private one per run), else out/.
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('NPCs smoke timed out'); finish(1) }, 120000)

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
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/npcs-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    const key = (k, opts = {}) => js((k, o) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })), k, opts)
    const nav = label => js(l => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith(l)).click(), label)
    const mouse = (sel, type, opts = {}) => js((s, t, o) => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, ...o })) }, sel, type, opts)
    // Types into the field being edited in place (all of it selected), then Enter.
    const typeInPlace = text => js(t => { const el = document.activeElement; document.execCommand('insertText', false, t); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) }, text)
    const npcs = () => js(() => window.api.entity.list('npc'))
    const npcNamed = async name => (await npcs()).find(n => n.name === name)
    const waitNpc = async (name, test, what) => { for (let i = 0; i < 50; i++) { const n = await npcNamed(name); if (n && test(n)) return n; await sleep(100) } fail('Timed out waiting for ' + what + ': ' + JSON.stringify(await npcNamed(name))) }

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    await js(async () => { const c = await window.api.adventure.create('Bell of Harrowmere'); await window.api.adventure.open(c.id) })
    await sleep(800)
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('town', 'Harrowmere', { description: 'A fishing town on a drowned coast.' }),
      loc('chapel', 'Old Chapel', { parentId: 'town', key: '1' }),
      loc('inn', 'Tidewatch Inn', { parentId: 'town', key: '2' }),
      loc('nave', 'Nave', { parentId: 'chapel', key: '1' }),
    ])
    // An NPC made elsewhere: dead, at the chapel.
    await js(n => window.api.entity.save('npc', n), { id: 'ansel', name: 'Brother Ansel', dead: true, locationId: 'chapel', background: 'The bell-ringer, drowned in the flood.', createdAt: now, updatedAt: now })
    await sleep(300)

    // ── The NPCs page: after Locations in the sidebar; + NPC makes one and types its name in place ──
    const items = await js(() => [...document.querySelectorAll('nav[aria-label="Adventure"] button')].map(b => [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()).join())
    if (!items.startsWith('Home,Locations,NPCs,')) fail('NPCs is not after Locations in the sidebar: ' + items)
    await nav('NPCs')
    await until(() => !!document.querySelector('.npc-library .npc-row[data-id="ansel"]'), 'the NPCs page')
    if (!(await js(() => document.querySelector('.npc-row[data-id="ansel"]').classList.contains('dead') && Number(getComputedStyle(document.querySelector('.npc-row[data-id="ansel"]')).opacity) < 1))) fail('A dead NPC is not greyed')
    await js(() => document.querySelector('.npc-new').click())
    await until(() => document.activeElement?.classList.contains('npc-pane-name') && document.activeElement.isContentEditable, 'the new NPC\'s name being typed')
    await typeInPlace('Maud Callow')
    const maud = await waitNpc('Maud Callow', () => true, 'the NPC renamed in place')
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && [...document.querySelectorAll('.npc-row .npc-row-name')].map(r => r.textContent).join() === 'Brother Ansel,Maud Callow', 'the renamed NPC in the pane and the list')
    // Renamed again by double click.
    await mouse('.npc-pane .npc-pane-name', 'dblclick')
    await until(() => document.activeElement?.classList.contains('npc-pane-name'), 'the name editable on double click')
    await typeInPlace('Reeve Maud Callow')
    await waitNpc('Reeve Maud Callow', () => true, 'the second rename')
    await mouse('.npc-pane .npc-pane-name', 'dblclick')
    await until(() => document.activeElement?.classList.contains('npc-pane-name'), 'the name editable again')
    await typeInPlace('Maud Callow')
    await waitNpc('Maud Callow', () => true, 'the name back')

    // ── Attitude: a menu of the five and Not set ──
    if (await js(() => document.querySelector('.npc-pane .npc-attitude-btn')?.textContent) !== 'Not set') fail('A new NPC\'s attitude is not "Not set"')
    await js(() => document.querySelector('.npc-pane .npc-attitude-btn').click())
    await until(() => document.querySelectorAll('.record-menu[aria-label="Attitude"] button').length === 6, 'the attitude menu')
    const menuItems = await js(() => [...document.querySelectorAll('.record-menu[aria-label="Attitude"] button')].map(b => b.textContent).join())
    if (menuItems !== 'Helpful,Friendly,Indifferent,Unfriendly,Hostile,Not set') fail('The attitude menu is wrong: ' + menuItems)
    await screenshot('out/npcs-attitude-menu.png')
    await js(() => [...document.querySelectorAll('.record-menu[aria-label="Attitude"] button')].find(b => b.textContent === 'Friendly').click())
    await waitNpc('Maud Callow', n => n.attitude === 'friendly', 'the attitude saved')
    await until(id => document.querySelector(`.npc-row[data-id="${id}"] .npc-attitude-pill`)?.textContent === 'Friendly', 'the attitude pill in the row', maud.id)
    // The pill is in its token's color.
    const pillColor = await js(() => {
      const pill = document.querySelector('.npc-pane .npc-attitude-pill'), probe = document.createElement('span'); probe.style.background = 'var(--att-friendly)'; document.body.appendChild(probe)
      const want = getComputedStyle(probe).backgroundColor; probe.remove(); return getComputedStyle(pill).backgroundColor === want
    })
    if (!pillColor) fail('The attitude pill is not in its color')

    // ── Place: a picker of places with their paths; double click picks ──
    await js(() => document.querySelector('.npc-pane .npc-pane-place-pick').click())
    await until(() => document.querySelectorAll('.npc-place-picker .npc-place-row').length === 4, 'the place picker')
    await sleep(200)
    await screenshot('out/npcs-place-picker.png')
    await mouse('.npc-place-picker .npc-place-row[data-id="nave"]', 'dblclick')
    await waitNpc('Maud Callow', n => n.locationId === 'nave', 'the place saved')
    await until(id => document.querySelector(`.npc-row[data-id="${id}"] .npc-row-place`)?.textContent === 'Nave' && document.querySelector('.npc-pane .npc-pane-place')?.textContent === 'Nave' && !document.querySelector('.npc-place-picker'), 'the place in the row and the pane', maud.id)

    // ── Background: a note edited in place by double click ──
    await mouse('.npc-pane .npc-background .location-description', 'dblclick')
    await until(() => document.querySelector('.npc-background .ProseMirror')?.getAttribute('contenteditable') === 'true', 'the background editable')
    await js(() => document.querySelector('.npc-background .ProseMirror').focus())
    await wc.insertText('The town reeve. She wants the crypt shut before the town panics.')
    await waitNpc('Maud Callow', n => n.background === 'The town reeve. She wants the crypt shut before the town panics.', 'the background saved')
    await js(() => document.querySelector('.npc-library .sb-columns').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(() => document.querySelector('.npc-background .ProseMirror')?.getAttribute('contenteditable') === 'false', 'the background read only again')
    // Dead is the skull in the header (a toggle that moves nothing).
    const skullAt = () => js(() => { const r = document.querySelector('.npc-pane .npc-pane-dead').getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}` })
    const before = await skullAt()
    await js(() => document.querySelector('.npc-pane .npc-pane-dead').click())
    await waitNpc('Maud Callow', n => n.dead === true, 'dead')
    if (await skullAt() !== before) fail('The Dead toggle moved')
    await js(() => document.querySelector('.npc-pane .npc-pane-dead').click())
    await waitNpc('Maud Callow', n => !n.dead, 'alive again')
    await sleep(300)
    await screenshot('out/npcs-page.png')

    // ── NPCs here on the Location page: in a place's summary and the location's own pane, each a link opening the NPC's pane in place ──
    await nav('Locations')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="town"]'), 'the top level')
    await mouse('.location-table .location-row[data-id="town"]', 'dblclick')
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Harrowmere' && !!document.querySelector('.location-table .location-row[data-id="chapel"]'), 'the town\'s page')
    await js(() => document.querySelector('.location-table .location-row[data-id="chapel"]').click())
    await until(() => document.querySelector('.location-summary .location-fact-npcs')?.textContent === 'Brother Ansel', 'NPCs here in the chapel\'s summary')
    if (await js(() => document.querySelector('.location-summary .location-fact-npcs .location-fact-icon')?.title) !== 'NPCs here') fail('The NPCs here line has no tooltip')
    if (await js(() => !!document.querySelector('.location-summary .location-fact-npcs .npc-link-dead'))) { /* dead ones read struck through */ } else fail('A dead NPC here is not marked')
    await js(() => document.querySelector('.location-summary .location-fact-npcs .entity-link').click())
    await until(() => document.querySelector('.location-side .npc-pane .npc-pane-name')?.textContent === 'Brother Ansel' && !document.querySelector('.location-summary'), 'Ansel\'s pane in place of the summary')
    if (await js(() => !!document.querySelector('.location-side .npc-pane .npc-pane-delete'))) fail('The NPC\'s pane offers Delete outside the NPCs page')
    await sleep(200)
    await screenshot('out/npcs-pane-in-place.png')
    await key('Escape')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Old Chapel' && !document.querySelector('.npc-pane'), 'Esc back to the chapel\'s summary')
    // A click on the table outside its rows goes back too.
    await js(() => document.querySelector('.location-summary .location-fact-npcs .entity-link').click())
    await until(() => !!document.querySelector('.location-side .npc-pane'), 'Ansel\'s pane again')
    await js(() => document.querySelector('.location-table-box').click())
    await until(() => !document.querySelector('.npc-pane'), 'a click outside back')
    // The chapel's own page: its pane says who is here; the Nave's summary lists Maud.
    await mouse('.location-table .location-row[data-id="chapel"]', 'dblclick')
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Old Chapel', 'the chapel\'s page')
    await until(() => document.querySelector('.location-here .location-fact-npcs')?.textContent === 'Brother Ansel', 'NPCs here in the chapel\'s own pane')
    await js(() => document.querySelector('.location-table .location-row[data-id="nave"]').click())
    await until(() => document.querySelector('.location-summary .location-fact-npcs')?.textContent === 'Maud Callow', 'Maud in the Nave\'s summary')
    await key('Escape')
    await until(() => !document.querySelector('.location-summary'), 'nothing selected')

    // ── An @ link to an NPC in the chapel's description: its hover card, and a click showing the NPC in place ──
    await mouse('.location-here .location-description', 'dblclick')
    const prose = '.location-notes .ProseMirror'
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'true', 'the description editable', prose)
    const typeNotes = async text => { await js(s => document.querySelector(s).focus(), prose); await wc.insertText(text); await sleep(60) }
    await typeNotes('Ask ')
    await typeNotes('@Maud')
    await until(() => [...document.querySelectorAll('.entity-suggest [role="option"]')].some(o => o.textContent === 'Maud CallowNPC'), 'the @ picker offering Maud')
    await js(() => [...document.querySelectorAll('.entity-suggest [role="option"]')].find(o => o.textContent === 'Maud CallowNPC').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))
    await until(s => document.querySelector(s)?.querySelector('.entity-link[data-entity-kind="npc"]')?.textContent === 'Maud Callow', 'the NPC link', prose)
    // A name matching nothing: "New NPC: <name>" makes the NPC and links it.
    await typeNotes('about the ferry. ')
    await typeNotes('@Wren the Ferryman')
    await until(() => document.querySelector('.entity-suggest [role="option"]')?.textContent === 'New NPC: Wren the Ferryman', 'New NPC in the @ picker')
    await screenshot('out/npcs-new-from-at.png')
    await js(() => document.querySelector('.entity-suggest [role="option"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))
    const wren = await waitNpc('Wren the Ferryman', () => true, 'the NPC made from @')
    await until(s => [...document.querySelectorAll(`${s} .entity-link[data-entity-kind="npc"]`)].map(a => a.textContent).join() === 'Maud Callow,Wren the Ferryman', 'both NPC links', prose)
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('location', 'chapel'))).description.includes(`(npc:${wren.id})`); i++) await sleep(100)
    const saved = (await js(() => window.api.entity.get('location', 'chapel'))).description
    if (!saved.includes(`[Maud Callow](npc:${maud.id})`) || !saved.includes(`[Wren the Ferryman](npc:${wren.id})`)) fail('The NPC links were not saved as Markdown: ' + JSON.stringify(saved))
    await js(() => document.querySelector('.location-banner').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'false', 'the description read only again', prose)
    // Hovering Maud's link shows her card: her name, her attitude, the start of her background.
    const linkAt = await js(() => { const r = document.querySelector('.location-notes .entity-link[data-entity-kind="npc"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
    wc.sendInputEvent({ type: 'mouseMove', x: linkAt.x, y: linkAt.y })
    await until(() => { const c = document.querySelector('.entity-card'); return !!c && c.querySelector('.sb-name')?.textContent === 'Maud Callow' && c.querySelector('.npc-attitude-pill')?.textContent === 'Friendly' && c.textContent.includes('The town reeve.') }, 'the NPC hover card')
    await sleep(200)
    await screenshot('out/npcs-link-card.png')
    wc.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 })
    await until(() => !document.querySelector('.entity-card'), 'the hover card gone')
    // A click on it shows her pane in place of the location's; Esc goes back.
    await js(() => document.querySelector('.location-notes .entity-link[data-entity-kind="npc"]').click())
    await until(() => document.querySelector('.location-side .npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && !document.querySelector('.location-here'), 'Maud\'s pane in place of the location\'s')
    await key('Escape')
    await until(() => !!document.querySelector('.location-here') && !document.querySelector('.npc-pane'), 'Esc back to the location')

    // ── The Home board: a link in its description shows the NPC's pane in its place ──
    await js(md => window.api.adventure.update({ description: md }), `The reeve, [Maud Callow](npc:${maud.id}), runs the town.`)
    await nav('Home')
    await until(() => !!document.querySelector('.home-description .entity-link[data-entity-kind="npc"]'), 'the Home description\'s link')
    await js(() => document.querySelector('.home-description .entity-link[data-entity-kind="npc"]').click())
    await until(() => document.querySelector('.home-npc .npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && !document.querySelector('.home-description'), 'Maud\'s pane in place of the description')
    await sleep(200)
    await screenshot('out/npcs-home.png')
    await key('Escape')
    await until(() => !!document.querySelector('.home-description') && !document.querySelector('.npc-pane'), 'Esc back to the description')

    // ── Its creature: + Creature picks a published one (click previews, double click picks), the line opens its stat
    // block, Edit makes it the NPC's own copy (listed nowhere else), Remove deletes its own one after the confirm ──
    const setInput = (sel, value) => js((s, v) => { const el = document.querySelector(s); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, sel, value)
    const creatures = () => js(() => window.api.entity.list('creature'))
    const waitCreatures = async (test, what) => { for (let i = 0; i < 50; i++) { const all = await creatures(); if (test(all)) return all; await sleep(100) } fail('Timed out waiting for ' + what + ': ' + JSON.stringify((await creatures()).map(c => ({ id: c.id, npcId: c.npcId, name: c.content.name })))) }
    await nav('NPCs')
    await until(id => !!document.querySelector(`.npc-row[data-id="${id}"]`), 'Maud in the list', maud.id)
    await js(id => document.querySelector(`.npc-row[data-id="${id}"]`).click(), maud.id)
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && !!document.querySelector('.npc-pane .npc-creature-add'), 'Maud without a creature: + Creature')
    if (await js(() => document.querySelector('.npc-pane-creature .npc-pane-fact-icon')?.title) !== 'Creature') fail('The creature line has no tooltip')
    await js(() => document.querySelector('.npc-pane .npc-creature-add').click())
    await until(() => !!document.querySelector('.npc-creature-picker .record-row') && !document.querySelector('.npc-background'), 'the creature picker in place of the notes')
    await setInput('.npc-creature-picker input[aria-label="Search creatures"]', 'Moss')
    await until(() => [...document.querySelectorAll('.npc-creature-picker .record-row .record-name')].map(r => r.textContent).join() === 'Moss Troll', 'the picker searched')
    await js(() => document.querySelector('.npc-creature-picker .record-row').click())
    await until(() => document.querySelector('.npc-creature-preview .stat-block-4e')?.textContent.includes('Moss Troll'), 'the picked creature previewed')
    await sleep(200)
    await screenshot('out/npcs-creature-picker.png')
    // Esc closes it; + Creature opens it again.
    await key('Escape')
    await until(() => !document.querySelector('.npc-creature-picker') && !!document.querySelector('.npc-background'), 'Esc closing the picker')
    await js(() => document.querySelector('.npc-pane .npc-creature-add').click())
    await until(() => !!document.querySelector('.npc-creature-picker .record-row'), 'the picker again')
    await setInput('.npc-creature-picker input[aria-label="Search creatures"]', 'Moss')
    await until(() => document.querySelectorAll('.npc-creature-picker .record-row').length === 1, 'the picker searched again')
    await mouse('.npc-creature-picker .record-row', 'dblclick')
    await waitNpc('Maud Callow', n => n.creature?.compendiumId === 'monster9001', 'the published creature linked')
    await until(() => !document.querySelector('.npc-creature-picker') && /^Moss Troll · Level 9 Brute \(linked\)$/.test(document.querySelector('.npc-creature-line')?.textContent ?? ''), 'the linked creature\'s line')
    // Collapsed to its line until opened; the chevron (or the line) opens its stat block under the facts.
    if (await js(() => !!document.querySelector('.npc-creature-block'))) fail('The stat block shows before it was opened')
    await js(() => document.querySelector('.npc-creature-line').click())
    await until(() => document.querySelector('.npc-creature-block .stat-block-4e')?.textContent.includes('Moss Troll') && !!document.querySelector('.npc-creature-block .npc-creature-edit'), 'its stat block opened')
    const editTitle = await js(() => document.querySelector('.npc-creature-edit').title)
    if (!editTitle.includes('own copy')) fail('The Edit icon does not say a linked creature becomes its own copy: ' + editTitle)
    await sleep(200)
    await screenshot('out/npcs-creature-linked.png')
    // Edit: it becomes Maud's own copy (its source kept), edited in place.
    await js(() => document.querySelector('.npc-creature-edit').click())
    const own = await waitNpc('Maud Callow', n => !!n.creature?.ownId, 'its own copy')
    const record = (await waitCreatures(all => all.some(c => c.id === own.creature.ownId), 'its own creature record')).find(c => c.id === own.creature.ownId)
    if (record.npcId !== maud.id || record.basedOn !== 'published/creature/monster9001' || record.content.name !== 'Moss Troll') fail('Its own creature is not a marked copy: ' + JSON.stringify({ npcId: record.npcId, basedOn: record.basedOn }))
    await until(() => !!document.querySelector('.npc-creature-block .record-entry-editor') && document.querySelector('.npc-creature-edit')?.getAttribute('aria-pressed') === 'true', 'its editor in the pane')
    await until(() => /\(own\)$/.test(document.querySelector('.npc-creature-line')?.textContent ?? ''), 'the line saying its own')
    await sleep(300)
    await screenshot('out/npcs-creature-editing.png')
    // e: done.
    await js(() => document.activeElement?.blur())
    await key('e')
    await until(() => !document.querySelector('.npc-creature-block .record-entry-editor') && !!document.querySelector('.npc-creature-block .stat-block-4e'), 'done editing (e)')
    // Its own creature is listed nowhere: not on the Creatures page, not in the encounter builder's creature index.
    const index = await js(() => window.api.compendium.index())
    if (index.some(e => e.id === own.creature.ownId)) fail('The creature index lists an NPC\'s own creature')
    await nav('Creatures')
    await until(() => !!document.querySelector('.record-compendium input[aria-label="Search creatures"]'), 'the Creatures page')
    await setInput('.record-compendium input[aria-label="Search creatures"]', 'Moss')
    await until(() => [...document.querySelectorAll('.record-compendium .record-row .record-name')].map(r => r.textContent).join() === 'Moss Troll', 'only the published Moss Troll listed')
    await sleep(300)
    if (await js(() => document.querySelectorAll('.record-compendium .record-row').length) !== 1) fail('The Creatures page lists an NPC\'s own creature')
    // Remove: its own creature is deleted after the confirm.
    await nav('NPCs')
    await until(id => !!document.querySelector(`.npc-row[data-id="${id}"]`), 'the NPCs page again', maud.id)
    await js(id => document.querySelector(`.npc-row[data-id="${id}"]`).click(), maud.id)
    await until(() => /\(own\)$/.test(document.querySelector('.npc-creature-line')?.textContent ?? ''), 'Maud\'s own creature')
    await js(() => document.querySelector('.npc-creature-more').click())
    await until(() => [...document.querySelectorAll('.record-menu[aria-label="Creature"] button')].map(b => b.textContent).join() === 'Change creature…,Remove creature', 'the creature menu')
    await sleep(300)
    await screenshot('out/npcs-creature-menu.png')
    await js(() => [...document.querySelectorAll('.record-menu[aria-label="Creature"] button')].find(b => b.textContent === 'Remove creature').click())
    await until(() => document.querySelector('.dialog-shell')?.textContent.includes('will be deleted'), 'the remove confirm')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Remove').click())
    await waitNpc('Maud Callow', n => !n.creature, 'the creature removed')
    await waitCreatures(all => !all.some(c => c.id === own.creature.ownId), 'its own creature deleted')
    await until(() => !!document.querySelector('.npc-pane .npc-creature-add') && !document.querySelector('.npc-creature-block'), '+ Creature again')

    // ── Delete: the key on the NPCs page, after the app's confirm; then the trash ──
    await nav('NPCs')
    await until(id => !!document.querySelector(`.npc-row[data-id="${id}"]`), 'Wren in the list', wren.id)
    await js(id => document.querySelector(`.npc-row[data-id="${id}"]`).click(), wren.id)
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Wren the Ferryman', 'Wren selected')
    // New: a blank creature of its own, made at once and edited in place; deleting Wren deletes it too.
    await js(() => document.querySelector('.npc-pane .npc-creature-add').click())
    await until(() => !!document.querySelector('.npc-creature-picker .npc-creature-new'), 'the picker\'s New')
    await js(() => document.querySelector('.npc-creature-picker .npc-creature-new').click())
    const wrenOwn = await waitNpc('Wren the Ferryman', n => !!n.creature?.ownId, 'Wren\'s new creature')
    const blank = (await waitCreatures(all => all.some(c => c.id === wrenOwn.creature.ownId), 'Wren\'s creature record')).find(c => c.id === wrenOwn.creature.ownId)
    if (blank.npcId !== wren.id || blank.content.name !== 'Wren the Ferryman' || blank.content.level !== 1) fail('The new creature is not Wren\'s own blank one: ' + JSON.stringify({ npcId: blank.npcId, name: blank.content.name }))
    await until(() => !!document.querySelector('.npc-creature-block .record-entry-editor'), 'the new creature\'s editor')
    await js(() => document.activeElement?.blur())
    await key('e')
    await until(() => !document.querySelector('.npc-creature-block .record-entry-editor'), 'done editing')
    await js(() => document.activeElement?.blur())
    await key('Delete')
    await until(() => document.querySelector('.dialog-shell')?.textContent.includes('Delete NPC "Wren the Ferryman" and its own creature "Wren the Ferryman"'), 'the delete confirm naming its own creature')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Delete').click())
    await until(id => !document.querySelector(`.npc-row[data-id="${id}"]`) && !document.querySelector('.dialog-shell'), 'Wren deleted', wren.id)
    if (await npcNamed('Wren the Ferryman')) fail('Wren was not deleted')
    await waitCreatures(all => !all.some(c => c.id === wrenOwn.creature.ownId), 'Wren\'s own creature deleted with Wren')
    await js(() => document.querySelector('.npc-row[data-id="ansel"]').click())
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Brother Ansel', 'Ansel selected')
    await js(() => document.querySelector('.npc-pane .npc-pane-delete').click())
    await until(() => !!document.querySelector('.dialog-shell'), 'the delete confirm from the trash')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Delete').click())
    await until(() => !document.querySelector('.npc-row[data-id="ansel"]'), 'Ansel deleted')

    // ── A deleted location's NPCs move to the place holding it ──
    await js(() => window.api.entity.delete('location', 'nave'))
    await waitNpc('Maud Callow', n => n.locationId === 'chapel', 'Maud moved up to the chapel')

    clearTimeout(timeout)
    console.log('NPCs smoke passed')
    finish(0)
  } catch (e) {
    console.error(e)
    finish(1)
  }
})
