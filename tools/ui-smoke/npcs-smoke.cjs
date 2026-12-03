// NPCs, end to end: the NPCs page (+ NPC with its name typed in place, the attitude menu, the place picker, a note, Tactics,
// Carries: treasure the NPC carries, added in its pane,
// dead ones greyed), "NPCs here" on the Location page (a place's summary and the location's own pane), a click on an
// NPC's link showing its pane in place of the pane it is in (Esc back) there and in the adventure's description, an @ link to an
// NPC with its hover card, "New NPC: <name>" from @, its creature (a published one picked, its stat block opened, Edit
// making it the NPC's own copy, which the Creatures page does not list, Remove deleting it, New making a blank own one),
// Delete (the key and the trash, after the app's confirm; an NPC's own creature goes with it, what it carries stays where it was), and a
// deleted location's NPCs moving to the place holding it, and NPCs in combat (the builder's NPCs tab adding a row, the
// combatant's name, portrait and background with the creature's token as fallback, the Player window, End Combat's Dead
// or Knocked out, then the grant offering what the defeated NPC carries), the NPC pane's monitor putting it on the focused tab's stage and taking it off (and its Faces ← / →), and the NPC pane popped out into its own window (the
// placeholder, following the list, another NPC in place with Esc back, a place link opening Locations in the main
// window, closing it), and a known-as name (typed in place, shown after the real name, the Player window's name plate saying
// it until the reveal, revealed and hidden again). Invented content only. Windows are hidden and render
// offscreen. Run with `npm run test:ui -- npcs` (or `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const { popoutHelpers } = require('./popout-helpers.cjs')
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
const timeout = setTimeout(() => { console.error('NPCs smoke timed out'); finish(1) }, 240000)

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
    // Selection is a row's background, never its text: a selected row's cells weigh what an unselected one's do (the row itself
    // a plain 400 with no other row), and its background differs.
    const selectionPlain = (rows, cell) => js((rows, cell) => {
      const rs = [...document.querySelectorAll(rows)].map(r => ({ on: r.getAttribute('aria-selected') === 'true', w: [r, ...r.querySelectorAll(cell)].map(c => getComputedStyle(c).fontWeight).join(), bg: getComputedStyle(r).backgroundColor }))
      const on = rs.find(r => r.on), off = rs.find(r => !r.on)
      return on && (off ? on.w === off.w && on.bg !== off.bg : on.w.split(',')[0] === '400') ? '' : JSON.stringify(rs)
    }, rows, cell)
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
      loc('chapel', 'Old Chapel', { parentId: 'town', key: '1', keyPrefix: 'C' }),
      loc('inn', 'Tidewatch Inn', { parentId: 'town', key: '2' }),
      loc('nave', 'Nave', { parentId: 'chapel', key: '1' }),
    ])
    // An NPC made elsewhere: dead, at the chapel.
    await js(n => window.api.entity.save('npc', n), { id: 'ansel', name: 'Brother Ansel', dead: true, locationId: 'chapel', background: 'The bell-ringer, drowned in the flood.', createdAt: now, updatedAt: now })
    await sleep(300)

    // ── The NPCs page: after Locations and Story in the sidebar; + NPC makes one and types its name in place ──
    const items = await js(() => [...document.querySelectorAll('nav[aria-label="Adventure"] button')].map(b => [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()).join())
    if (!items.startsWith('Play,Locations,Story,NPCs,Rewards,PCs')) fail('NPCs is not after Locations and Story in the sidebar: ' + items)
    await nav('NPCs')
    await until(() => !!document.querySelector('.npc-library .npc-row[data-id="ansel"]'), 'the NPCs page')
    if (!(await js(() => document.querySelector('.npc-row[data-id="ansel"]').classList.contains('dead') && Number(getComputedStyle(document.querySelector('.npc-row[data-id="ansel"]')).opacity) < 1))) fail('A dead NPC is not greyed')
    await js(() => document.querySelector('.npc-new').click())
    await until(() => document.activeElement?.classList.contains('npc-pane-name') && document.activeElement.isContentEditable, 'the new NPC\'s name being typed')
    await typeInPlace('Maud Callow')
    const maud = await waitNpc('Maud Callow', () => true, 'the NPC renamed in place')
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && [...document.querySelectorAll('.npc-row .npc-row-name')].map(r => r.textContent).join() === 'Brother Ansel,Maud Callow', 'the renamed NPC in the pane and the list')
    { const bad = await selectionPlain('.npc-library .npc-row', '.npc-row-name'); if (bad) fail('The selected NPC row changes its text or not its background: ' + bad) }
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
    await until(() => document.querySelectorAll('.npc-place-picker .npc-place-row').length === 5, 'the place picker (the root, the setting, among them)')
    await sleep(200)
    await screenshot('out/npcs-place-picker.png')
    await mouse('.npc-place-picker .npc-place-row[data-id="nave"]', 'dblclick')
    await waitNpc('Maud Callow', n => n.locationId === 'nave', 'the place saved')
    await until(id => document.querySelector(`.npc-row[data-id="${id}"] .npc-row-place`)?.textContent === 'Nave (C1)' && document.querySelector('.npc-pane .npc-pane-place')?.textContent === 'Nave (C1)' && !document.querySelector('.npc-place-picker'), 'the place in the row and the pane', maud.id)

    // ── Background: a note edited in place by double click ──
    await mouse('.npc-pane .npc-background .location-description', 'dblclick')
    await until(() => document.querySelector('.npc-background .ProseMirror')?.getAttribute('contenteditable') === 'true', 'the background editable')
    await js(() => document.querySelector('.npc-background .ProseMirror').focus())
    await wc.insertText('The town reeve. She wants the crypt shut before the town panics.')
    await waitNpc('Maud Callow', n => n.background === 'The town reeve. She wants the crypt shut before the town panics.', 'the background saved')
    await js(() => document.querySelector('.npc-library .sb-columns').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(() => document.querySelector('.npc-background .ProseMirror')?.getAttribute('contenteditable') === 'false', 'the background read only again')

    // ── Tactics: the third note, after Background and Developments, edited in place the same way ──
    const notes = await js(() => [...document.querySelectorAll('.npc-pane .npc-note-label')].map(l => l.textContent).join())
    if (notes !== 'Background,Developments,Tactics,Carries') fail('The NPC pane\'s notes are not Background, Developments, Tactics, then Carries: ' + notes)
    await mouse('.npc-pane .npc-tactics .location-description', 'dblclick')
    await until(() => document.querySelector('.npc-tactics .ProseMirror')?.getAttribute('contenteditable') === 'true', 'the tactics editable')
    await js(() => document.querySelector('.npc-tactics .ProseMirror').focus())
    await wc.insertText('Talks first; calls the watch if pressed.')
    await waitNpc('Maud Callow', n => n.tactics === 'Talks first; calls the watch if pressed.', 'the tactics saved')
    await js(() => document.querySelector('.npc-library .sb-columns').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(() => document.querySelector('.npc-tactics .ProseMirror')?.getAttribute('contenteditable') === 'false', 'the tactics read only again')

    // ── Carries: treasure an NPC carries (Treasure.npcId), added as a place's is ──
    await js(() => [...document.querySelectorAll('.npc-pane .npc-carries button')].find(b => b.textContent === '+ Currency').click())
    const carried = async (npcId, test = () => true) => { for (let i = 0; i < 50; i++) { const t = (await js(() => window.api.entity.list('treasure'))).filter(x => x.npcId === npcId); if (t.length && test(t)) return t; await sleep(100) } fail('Timed out waiting for the treasure ' + npcId + ' carries') }
    const purse = (await carried(maud.id))[0]
    if (purse.locationId || purse.eventId || purse.questId || !purse.money) fail('The carried treasure is wrong: ' + JSON.stringify(purse))
    await until(() => document.querySelectorAll('.npc-pane .npc-carries .treasure-row').length === 1, 'the carried treasure in the pane')
    await js(() => { const i = document.querySelector('.npc-pane .npc-carries .treasure-row input[aria-label="Monetary treasure"]'); i.focus(); document.execCommand('insertText', false, 'the reeve\'s seal and 30 gp') })
    await carried(maud.id, t => t[0].money.text === 'the reeve\'s seal and 30 gp')
    await sleep(200)
    await screenshot('out/npcs-tactics-carries.png')
    // Deleting the NPC later leaves it where she was (main's ENTITY_DELETE); checked at the end.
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
    // A place is offered and linked as "Name (Key)", found by its key too; the Markdown keeps the name alone.
    await typeNotes(' Bells in the ')
    await typeNotes('@C1')
    await until(() => [...document.querySelectorAll('.entity-suggest [role="option"]')].some(o => o.textContent === 'Nave (C1)location'), 'the @ picker offering Nave (C1)')
    await screenshot('out/npcs-at-place.png')
    await js(() => [...document.querySelectorAll('.entity-suggest [role="option"]')].find(o => o.textContent === 'Nave (C1)location').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))
    await until(s => document.querySelector(s)?.querySelector('.entity-link[data-entity-kind="location"]')?.textContent === 'Nave (C1)', 'the place link, editing', prose)
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('location', 'chapel'))).description.includes('(location:nave)'); i++) await sleep(100)
    const savedPlace = (await js(() => window.api.entity.get('location', 'chapel'))).description
    if (!savedPlace.includes('[Nave](location:nave)')) fail('The place link was not saved under its name: ' + JSON.stringify(savedPlace))
    await js(() => document.querySelector('.location-banner').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'false', 'the description read only again', prose)
    await until(s => document.querySelector(s)?.querySelector('.entity-link[data-entity-kind="location"]')?.textContent === 'Nave (C1)', 'the place link, read only', prose)
    // Its hover card's title reads the same.
    const placeAt = await js(() => { const r = document.querySelector('.location-notes .entity-link[data-entity-kind="location"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
    wc.sendInputEvent({ type: 'mouseMove', x: placeAt.x, y: placeAt.y })
    await until(() => document.querySelector('.entity-card .sb-name')?.textContent === 'Nave (C1)', 'the place hover card')
    await sleep(200)
    await screenshot('out/npcs-place-card.png')
    wc.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 })
    await until(() => !document.querySelector('.entity-card'), 'the place card gone')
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

    // ── The adventure's description (on the Story page since Play became the play dashboard; a one-shot's in its Part's
    // pane): a link in it shows the NPC's pane in its place ──
    await js(md => window.api.adventure.update({ description: md }), `The reeve, [Maud Callow](npc:${maud.id}), runs the town.`)
    await nav('Story')
    await until(() => !!document.querySelector('.adventure-description .entity-link[data-entity-kind="npc"]'), 'the adventure description\'s link')
    await js(() => document.querySelector('.adventure-description .entity-link[data-entity-kind="npc"]').click())
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Maud Callow' && !document.querySelector('.adventure-description'), 'Maud\'s pane in place of the description')
    await sleep(200)
    await screenshot('out/npcs-home.png')
    await key('Escape')
    await until(() => !!document.querySelector('.adventure-description') && !document.querySelector('.npc-pane'), 'Esc back to the description')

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
    // What Ansel carries stays where he was once he is deleted.
    const ansel = await js(() => window.api.entity.get('npc', 'ansel'))
    await js(n => window.api.entity.save('treasure', { id: 'ansel-key', npcId: 'ansel', money: { text: 'a crypt key', gp: 5 }, createdAt: n, updatedAt: n }), now)
    await js(() => document.querySelector('.npc-row[data-id="ansel"]').click())
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Brother Ansel' && document.querySelectorAll('.npc-pane .npc-carries .treasure-row').length === 1, 'Ansel selected, carrying the key')
    await js(() => document.querySelector('.npc-pane .npc-pane-delete').click())
    await until(() => !!document.querySelector('.dialog-shell'), 'the delete confirm from the trash')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Delete').click())
    await until(() => !document.querySelector('.npc-row[data-id="ansel"]'), 'Ansel deleted')
    for (let i = 0; i < 50; i++) { const k = await js(() => window.api.entity.get('treasure', 'ansel-key')); if (k && !k.npcId) break; await sleep(100) }
    const key0 = await js(() => window.api.entity.get('treasure', 'ansel-key'))
    if (!key0 || key0.npcId || (key0.locationId ?? null) !== (ansel.locationId ?? null)) fail('Ansel\'s key did not stay where he was: ' + JSON.stringify({ key: key0, at: ansel.locationId }))

    // ── A deleted location's NPCs move to the place holding it ──
    await js(() => window.api.entity.delete('location', 'nave'))
    await waitNpc('Maud Callow', n => n.locationId === 'chapel', 'Maud moved up to the chapel')


    // ── NPCs in combat: the builder's NPCs tab adds a row naming an NPC; it fights as its creature under the NPC's name,
    //    portrait and background, the creature's token where it has none; End Combat asks Dead or Knocked out ──
    const pictureOf = color => js(async c => { const cv = document.createElement('canvas'); cv.width = 240; cv.height = 360; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 240, 360); g.fillStyle = '#f4ead2'; g.beginPath(); g.arc(120, 90, 50, 0, 7); g.fill(); g.fillRect(70, 150, 100, 190); return window.api.image.saveData(cv.toDataURL('image/png').split(',')[1], 'png') }, color)
    const portrait = await pictureOf('#4a3a6b'), trollToken = await pictureOf('#3b6b3a')
    await js(t => window.api.annotation.save('monster9001', { tokenImageId: t }), trollToken)
    await js(ns => Promise.all(ns.map(n => window.api.entity.save('npc', n))), [
      { id: 'corvin', name: 'Corvin Hale', attitude: 'hostile', imageId: portrait, creature: { compendiumId: 'monster9001' }, background: 'A **smuggler** who runs the [Old Chapel](location:chapel) crypt.', createdAt: now, updatedAt: now },
      { id: 'pell', name: 'Pell the Lamplighter', attitude: 'friendly', createdAt: now, updatedAt: now },
    ])
    await js(e => window.api.entity.save('encounter', e), { id: 'dock-brawl', name: 'Dock Brawl', creatures: [], tags: [], createdAt: now, updatedAt: now })
    await sleep(300)
    await js(() => document.activeElement?.blur())
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette')
    await js(() => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, 'Dock Brawl') })
    await until(() => [...document.querySelectorAll('[role="option"]')].some(o => o.textContent.endsWith('Dock BrawlEncounter')), 'the encounter in the command palette')
    await js(() => [...document.querySelectorAll('[role="option"]')].find(o => o.textContent.endsWith('Dock BrawlEncounter')).click())
    await until(() => [...document.querySelectorAll('.encounter-selector-tabs button')].map(b => b.textContent).join() === 'Monsters,NPCs,Traps,Skill challenges', 'the builder\'s tabs with NPCs after Monsters')
    await js(() => [...document.querySelectorAll('.encounter-selector-tabs button')].find(b => b.textContent === 'NPCs').click())
    await until(() => document.querySelectorAll('.encounter-selector-npcs .npc-selector-row').length >= 3 && /Moss Troll/.test(document.querySelector('.npc-selector-row[data-id="corvin"]')?.textContent ?? ''), 'the NPCs tab')
    const corvinRow = await js(() => [...document.querySelectorAll('.npc-selector-row[data-id="corvin"] > span')].map(s => s.textContent.trim()))
    if (corvinRow.join('|') !== 'Corvin Hale|Hostile|Moss Troll|Brute|9') fail('The NPCs tab row is wrong: ' + corvinRow.join('|'))
    // Without a creature it can't fight: disabled, "No creature".
    if (await js(() => { const r = document.querySelector('.npc-selector-row[data-id="pell"]'); return r.getAttribute('aria-disabled') === 'true' && r.title === 'No creature' }) !== true) fail('An NPC without a creature is not disabled in the NPCs tab')
    await mouse('.npc-selector-row[data-id="pell"]', 'dblclick')
    // Click previews its creature as it fights: the NPC's name, its background as the description.
    await js(() => document.querySelector('.npc-selector-row[data-id="corvin"]').click())
    await until(() => { const p = document.querySelector('.npc-row-preview .stat-block-4e'); return !!p && p.textContent.includes('Corvin Hale') && p.textContent.includes('A smuggler who runs the Old Chapel crypt.') }, 'the NPC\'s creature previewed')
    await sleep(300)
    await screenshot('out/npcs-builder-tab.png')
    await mouse('.npc-selector-row[data-id="corvin"]', 'dblclick')
    const waitEncounter = async (test, what) => { for (let i = 0; i < 50; i++) { const e = await js(() => window.api.entity.get('encounter', 'dock-brawl')); if (test(e)) return e; await sleep(100) } fail('Timed out waiting for ' + what) }
    await waitEncounter(e => e.creatures.length === 1 && e.creatures[0].npcId === 'corvin' && e.creatures[0].count === 1, 'the NPC row saved')
    await until(() => { const r = document.querySelector('.encounter-npc-row'); return !!r && /Corvin Hale/.test(r.textContent) && /Brute/.test(r.textContent) }, 'the NPC row in the encounter list')
    const npcCols = await js(() => [...document.querySelector('.encounter-npc-row').firstElementChild.children].map(c => c.innerText.trim()))
    if (npcCols[0] !== 'Corvin Hale' || npcCols[1] !== '9' || npcCols[2] !== 'Brute') fail('The NPC row\'s columns are wrong: ' + JSON.stringify(npcCols))
    if ((await js(() => window.api.entity.get('encounter', 'dock-brawl'))).creatures.length !== 1) fail('A disabled NPC was added')
    await sleep(300)
    await screenshot('out/npcs-encounter-row.png')

    // Start combat: the NPC's name, portrait and background; the creature's token, as it has none.
    await js(() => document.querySelector('.encounter-start').click())
    let fight
    for (let i = 0; i < 80 && !(fight && Object.keys(fight.combatants).length === 1); i++) { await sleep(100); fight = await js(() => window.api.combat.setInitiativeFocus(null)).catch(() => null) }
    const corvinC = Object.values(fight?.combatants ?? {})[0]
    if (!corvinC || corvinC.name !== 'Corvin Hale' || corvinC.npcId !== 'corvin' || corvinC.imageId !== portrait || corvinC.tokenImageId !== trollToken || corvinC.content.name !== 'Moss Troll' || corvinC.content.description !== 'A smuggler who runs the Old Chapel crypt.')
      fail('The NPC combatant is wrong: ' + JSON.stringify(corvinC && { name: corvinC.name, npcId: corvinC.npcId, imageId: corvinC.imageId, tokenImageId: corvinC.tokenImageId, description: corvinC.content.description }))
    await js(id => window.api.combat.setInitiative(id, 15), corvinC.id)
    await js(() => window.api.combat.start())
    await until(() => document.body.innerText.includes('Corvin Hale') && [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'End Combat'), 'the combat view with Corvin')
    let player
    for (let i = 0; i < 50 && !player; i++) { player = BrowserWindow.getAllWindows().find(w => w !== win && !w.webContents.isLoading() && w.webContents.getURL().includes('player')); if (!player) await sleep(100) }
    if (!player) fail('The Player window did not open')
    const pjs = fn => player.webContents.executeJavaScript(`(${fn})()`)
    const untilPlayer = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await pjs(fn)) return; await sleep(100) } fail('The Player window never showed ' + what + ': ' + (await pjs(() => document.body.innerText)).slice(0, 500)) }
    await untilPlayer(() => document.body.innerText.includes('Corvin Hale') && !document.body.innerText.includes('Moss Troll'), 'the NPC\'s name in combat')
    await sleep(300)
    await screenshot('out/npcs-combat.png')

    // Defeated: End Combat asks Dead or Knocked out. Cancel keeps the combat going.
    await js(n => window.api.entity.save('treasure', { id: 'corvin-purse', npcId: 'corvin', money: { text: 'a smuggler\'s purse', gp: 60 }, createdAt: n, updatedAt: n }), now)
    await js(id => window.api.combat.damage(id, 999, true), corvinC.id)
    await sleep(300)
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'End Combat').click())
    await until(() => document.querySelector('.dialog-shell')?.textContent.includes('Defeated NPCs') && document.querySelectorAll('.npc-fate-row').length === 1, 'the Dead or Knocked out dialog')
    const fateLabels = await js(() => [...document.querySelectorAll('.npc-fate-row label')].map(l => `${l.textContent}${l.querySelector('input').checked ? '*' : ''}`).join())
    if (fateLabels !== 'Dead*,Knocked out') fail('The fate choices are wrong: ' + fateLabels)
    await sleep(200)
    await screenshot('out/npcs-end-combat.png')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Cancel').click())
    await until(() => !document.querySelector('.dialog-shell'), 'the dialog closed')
    if ((await js(() => window.api.combat.setInitiativeFocus(null)))?.phase !== 'active') fail('Cancel ended the combat')
    if ((await npcNamed('Corvin Hale')).dead) fail('Cancel marked the NPC dead')
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'End Combat').click())
    await until(() => document.querySelectorAll('.npc-fate-row').length === 1, 'the dialog again')
    await js(() => document.querySelector('.dialog-shell .npc-fates-end').click())
    // Then the treasure grant offers what the defeated NPC carries (the encounter has no place of its own).
    await until(() => document.querySelector('.dialog-shell')?.textContent.includes('Grant treasure') && document.querySelectorAll('.grant-treasure-row').length === 1
      && document.querySelector('.grant-treasure-row .grant-treasure-carrier')?.textContent === 'carried by Corvin Hale', 'the grant offering Corvin\'s purse')
    await sleep(200)
    await screenshot('out/npcs-grant-carried.png')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Grant treasure').click())
    for (let i = 0; i < 50 && !(await js(() => window.api.entity.get('treasure', 'corvin-purse')))?.found; i++) await sleep(100)
    if (!(await js(() => window.api.entity.get('treasure', 'corvin-purse')))?.found) fail('Granting did not mark Corvin\'s purse found')
    await waitNpc('Corvin Hale', n => n.dead === true, 'Dead marking the NPC dead')
    await until(() => !document.querySelector('.dialog-shell') &&![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'End Combat'), 'the combat ended')

    // ── The monitor in the NPC's pane puts it on the focused tab's stage (theater inserts) and takes it off ──
    await nav('NPCs')
    await until(() => !!document.querySelector('.npc-row[data-id="corvin"]'), 'Corvin in the list')
    await js(() => document.querySelector('.npc-row[data-id="corvin"]').click())
    await until(() => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Corvin Hale' && !!document.querySelector('.npc-pane .npc-pane-show'), 'Corvin\'s pane with its monitor')
    const monitor = () => js(() => { const b = document.querySelector('.npc-pane .npc-pane-show'); return `${b.title}|${b.getAttribute('aria-label')}|${b.getAttribute('aria-pressed')}` })
    if (await monitor() !== 'Put on stage|Put on stage|false') fail('The monitor is not Put on stage: ' + await monitor())
    // Over the place shown: the party's (a tab's place's art; every tab shows its place's banner).
    await js(n => window.api.entity.save('player-character', { id: 'wren', name: 'Wren', playerName: '', active: true, locationId: 'town', createdAt: n, updatedAt: n }), now)
    await until(async () => ((await window.api.adventure.list()).find(a => a.lastOpenedAt)?.play?.tabs ?? []).some(t => t.placeId === 'town'), 'a dashboard tab at the town')
    const harbour = await js(async () => { const c = document.createElement('canvas'); c.width = 800; c.height = 450; const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 0, 450); grad.addColorStop(0, '#7a9bb5'); grad.addColorStop(1, '#2d4a5e'); g.fillStyle = grad; g.fillRect(0, 0, 800, 450); return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png') })
    await js(b => window.api.entity.get('location', 'town').then(t => window.api.entity.save('location', { ...t, sceneImageId: b, updatedAt: new Date().toISOString() })).then(() => window.api.play.player({ kind: 'view', view: 'banner' })), harbour)
    // Its banner alone: never the place's name (it may give away what is there, or be the DM's alone).
    await untilPlayer(() => !!document.querySelector('.player-banner-scene .player-background') && !document.querySelector('h1') && !document.documentElement.outerHTML.includes('Harrowmere'), 'the town\'s banner without its name')
    await js(() => document.querySelector('.npc-pane .npc-pane-show').click())
    await untilPlayer(() => [...document.querySelectorAll('.stage-insert:not(.leaving) .stage-plate')].map(p => p.textContent).join('|') === 'Corvin Hale' && document.querySelector('.stage-insert img')?.complete === true && !!document.querySelector('.player-background') && !document.documentElement.outerHTML.includes('Harrowmere'), 'the NPC on stage over the town, unnamed')
    await until(() => document.querySelector('.npc-pane .npc-pane-show')?.getAttribute('aria-pressed') === 'true' && document.querySelector('.npc-pane .npc-pane-show').title === 'On stage (click: off)', 'the monitor pressed')
    if (await pjs(() => /Hostile|smuggler|Moss Troll/.test(document.body.innerText))) fail('The Player window shows more than the portrait and name')
    await sleep(600)
    await screenshot('out/npcs-pane-monitor.png')
    let frame = null
    const onPaint = (_e, _dirty, image) => { frame = image }
    player.webContents.on('paint', onPaint)
    player.webContents.invalidate()
    for (let i = 0; i < 50 && !frame; i++) await sleep(100)
    player.webContents.off('paint', onPaint)
    if (frame && !frame.isEmpty()) writeFileSync(join(process.cwd(), 'out/npcs-player-stage.png'), frame.toPNG())
    // Over a map too (a sketch on the top level: a place no map shows shows its banner instead).
    await js(async () => {
      const root = await window.api.entity.get('location', (await window.api.adventure.list()).find(a => a.lastOpenedAt).rootLocationId)
      await window.api.entity.save('location', { ...root, mapSketch: true, updatedAt: new Date().toISOString() })
      return window.api.play.player({ kind: 'view', view: 'map' })
    })
    await untilPlayer(() => !!document.querySelector('.player-map') && !!document.querySelector('.stage-insert'), 'the stage over the map')
    await js(() => window.api.play.player({ kind: 'view', view: 'banner' }))
    // The monitor again takes it off.
    await js(() => document.querySelector('.npc-pane .npc-pane-show').click())
    await untilPlayer(() => !document.querySelector('.stage-insert'), 'the NPC off the stage')
    await until(() => document.querySelector('.npc-pane .npc-pane-show')?.getAttribute('aria-pressed') === 'false', 'the monitor not pressed')
    // Which way the portrait faces is the art's own (Faces ← / → beside the portrait and token); right by default.
    if (await js(() => [...document.querySelectorAll('.npc-pane .image-facing-btn')].map(b => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-pressed')}`).join()) !== 'Faces left:false,Faces right:true') fail('The facing buttons are wrong')
    await js(() => document.querySelector('.npc-pane .image-facing-left').click())
    await waitNpc('Corvin Hale', n => n.facing === 'left', 'Corvin facing left')
    await until(() => document.querySelector('.npc-pane .image-facing-left')?.getAttribute('aria-pressed') === 'true', 'Faces left pressed')
    await js(() => document.querySelector('.npc-pane .image-facing-right').click())
    await waitNpc('Corvin Hale', n => n.facing === undefined, 'Corvin facing right again (stored as none)')

    // ── Known as (@common/known-as): typed in place in the pane; the DM sees the real name, then the known-as name muted
    //    (header and list); the Player window's portrait says the known-as name, never the real one, until the eye-off
    //    reveals it, everywhere at once; clicking it again hides the name ──
    if (await js(() => !!document.querySelector('.npc-pane .npc-pane-reveal'))) fail('An NPC without a known-as name has a reveal toggle')
    // Its fixed slot (2026-12-01: one order in every pane) is kept unseen: the toggle appears there, moving nothing.
    // Measured from the name (typing the known-as name may scroll the pane sideways).
    const fromName = sel => js(s => { const e = document.querySelector(s), n = document.querySelector('.npc-pane .npc-pane-name'); return e && getComputedStyle(e).visibility !== 'visible' === s.endsWith('slot') ? Math.round(e.getBoundingClientRect().left - n.getBoundingClientRect().left) : null }, sel)
    const revealSlot = await fromName('.npc-pane .reveal-name-slot')
    if (revealSlot == null) fail('An NPC without a known-as name keeps no unseen slot for its reveal')
    await mouse('.npc-pane .npc-pane-known-as-text', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Known as' && document.activeElement.isContentEditable, 'the known-as name editable on double click')
    await typeInPlace('the hooded stranger')
    await waitNpc('Corvin Hale', n => n.knownAs === 'the hooded stranger' && !n.nameRevealed, 'the known-as name saved')
    await until(() => document.querySelector('.npc-pane .sb-header .known-as')?.textContent === 'the hooded stranger'
      && document.querySelector('.npc-row[data-id="corvin"] .known-as')?.textContent === 'the hooded stranger'
      && document.querySelector('.npc-pane .npc-pane-reveal')?.getAttribute('aria-label') === 'Name hidden (known as the hooded stranger)' && !document.querySelector('.npc-pane .npc-pane-reveal').hasAttribute('aria-pressed'), 'the known-as name after the real one, and the reveal saying the name is hidden')
    { const look = await js(() => { const s = getComputedStyle(document.querySelector('.npc-row[data-id="corvin"] .known-as')); return s.fontStyle + ' ' + document.querySelector('.npc-row[data-id="corvin"] .known-as').title })
      if (look !== 'italic Players know them as the hooded stranger') fail('The known-as name is not muted italic with its tooltip: ' + look) }
    const revealAt = await js(() => JSON.stringify(document.querySelector('.npc-pane .npc-pane-reveal').getBoundingClientRect()))
    { const at = await fromName('.npc-pane .npc-pane-reveal'); if (at !== revealSlot) fail('The reveal toggle is not where its unseen slot was: ' + revealSlot + ' -> ' + at) }
    await js(() => document.querySelector('.npc-pane .npc-pane-show').click())
    await untilPlayer(() => [...document.querySelectorAll('.stage-insert:not(.leaving) .stage-plate')].map(p => p.textContent).join('|') === 'the hooded stranger', 'the known-as name on its name plate')
    if (await pjs(() => document.documentElement.outerHTML.includes('Corvin'))) fail('The real name reached the Player window before the reveal')
    await sleep(300)
    await screenshot('out/npcs-known-as.png')
    await js(() => document.querySelector('.npc-pane .npc-pane-reveal').click())
    await waitNpc('Corvin Hale', n => n.nameRevealed === true, 'the name revealed')
    await untilPlayer(() => [...document.querySelectorAll('.stage-insert:not(.leaving) .stage-plate')].map(p => p.textContent).join('|') === 'Corvin Hale', 'the real name once revealed')
    await until(() => !document.querySelector('.npc-pane .sb-header .known-as') && !!document.querySelector('.npc-row[data-id="corvin"] .known-as.reserved')
      && document.querySelector('.npc-pane .npc-pane-reveal')?.getAttribute('aria-label') === 'Name shown' && document.querySelector('.npc-pane .npc-pane-reveal').title === 'Name shown'
      && document.querySelector('.npc-pane .npc-pane-known-as-text.revealed')?.textContent === 'the hooded stranger', 'only the real name once revealed, the known-as name kept muted in its line')
    if (await js(() => JSON.stringify(document.querySelector('.npc-pane .npc-pane-reveal').getBoundingClientRect())) !== revealAt) fail('Revealing moved the reveal toggle: ' + revealAt + ' -> ' + await js(() => JSON.stringify(document.querySelector('.npc-pane .npc-pane-reveal').getBoundingClientRect())))
    await sleep(300)
    await screenshot('out/npcs-known-as-revealed.png')
    await js(() => document.querySelector('.npc-pane .npc-pane-reveal').click())
    await waitNpc('Corvin Hale', n => !n.nameRevealed, 'the name hidden again')
    await untilPlayer(() => [...document.querySelectorAll('.stage-insert:not(.leaving) .stage-plate')].map(p => p.textContent).join('|') === 'the hooded stranger', 'the known-as name again')
    // Cleared: no known-as name, no toggle.
    await mouse('.npc-pane .npc-pane-known-as-text', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Known as', 'the known-as name editable again')
    await js(() => { document.execCommand('delete'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    await waitNpc('Corvin Hale', n => n.knownAs === undefined, 'the known-as name cleared')
    await until(() => !document.querySelector('.npc-pane .npc-pane-reveal'), 'no reveal toggle without a known-as name')
    await untilPlayer(() => [...document.querySelectorAll('.stage-insert:not(.leaving) .stage-plate')].map(p => p.textContent).join('|') === 'Corvin Hale', 'the real name without a known-as name')

    // ── The stage's look (screenshots for the DM): the name plate (a long name with descenders, a known-as name) over a
    //    light and a dark scene; portraits at full height while they fit side by side, smaller in a crowd, all at one
    //    scale, the plates in a strip under them; 16:9 and 4:3 ──
    {
      const figure = (body, trim) => js(async ([c, t]) => {
        const cv = document.createElement('canvas'); cv.width = 300; cv.height = 640; const g = cv.getContext('2d')
        g.fillStyle = c; g.beginPath(); g.moveTo(150, 150); g.bezierCurveTo(250, 170, 270, 420, 285, 640); g.lineTo(15, 640); g.bezierCurveTo(30, 420, 50, 170, 150, 150); g.fill()
        g.fillStyle = t; g.fillRect(130, 150, 40, 490); g.fillStyle = '#e8c9a8'; g.beginPath(); g.arc(150, 95, 55, 0, 7); g.fill()
        g.fillStyle = c; g.beginPath(); g.arc(150, 80, 58, Math.PI, 0); g.fill()
        return window.api.image.saveData(cv.toDataURL('image/png').split(',')[1], 'png')
      }, [body, trim])
      const scene = (top, bottom) => js(async ([a, b]) => { const c = document.createElement('canvas'); c.width = 800; c.height = 450; const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 0, 450); grad.addColorStop(0, a); grad.addColorStop(1, b); g.fillStyle = grad; g.fillRect(0, 0, 800, 450); g.fillStyle = 'rgba(0,0,0,0.08)'; for (let x = 0; x < 800; x += 40) g.fillRect(x, 300, 20, 150); return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png') }, [top, bottom])
      const light = await scene('#f4f1e6', '#cfd9de'), dark = await scene('#20242c', '#07080b')
      const colours = ['#3d5a80', '#7a2e2e', '#4b6b3a', '#6b4f8a', '#8a6a2e', '#2e6b6b', '#5a3d2e', '#80603d', '#3a3a5a', '#6b2e4f']
      const names = ['Lucian Groy', 'Maud Callow', 'Sister Ygraine', 'Old Pell', 'Tamsin Rook', 'Gyles Fairweather', 'Hob', 'Yvette Quayle', 'Brother Egg', 'Captain Jory']
      const extras = []
      for (let i = 0; i < 10; i++) extras.push({ id: 'cast-' + i, name: names[i], imageId: await figure(colours[i], i % 2 ? '#c9a35a' : '#d8d2c4'), ...(i === 1 && { knownAs: 'the grey-eyed widow' }), createdAt: now, updatedAt: now })
      await js(ns => Promise.all(ns.map(n => window.api.entity.save('npc', n))), extras)
      const showOn = bg => js(b => window.api.entity.get('location', 'town').then(t => window.api.entity.save('location', { ...t, sceneImageId: b, updatedAt: new Date().toISOString() })).then(() => window.api.play.player({ kind: 'view', view: 'banner' })), bg)
      const stageOf = async (n, sides) => {
        await js(() => window.api.play.player({ kind: 'clear-stage' }))
        for (let i = 0; i < n; i++) await js(([w, side]) => window.api.play.player({ kind: 'stage', who: w, side }), ['npc:cast-' + i, sides?.[i] ?? 'right'])
        await untilPlayer(`() => { const f = [...document.querySelectorAll('.stage-insert')]; return f.length === ${n} && f.every(i => !i.matches('.leaving') && i.querySelector('img')?.complete) }`, n + ' on stage')
        await sleep(600)
      }
      // The whole window; with `zoom`, also its first name plate close up (three times its size), to judge its type.
      const shoot = async (path, zoom) => {
        let f = null
        const onPaint = (_e, _d, image) => { f = image }
        player.webContents.on('paint', onPaint); player.webContents.invalidate()
        for (let i = 0; i < 50 && !f; i++) await sleep(100)
        player.webContents.off('paint', onPaint)
        if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG())
        if (f && !f.isEmpty() && zoom) {
          const r = await pjs(() => { const b = document.querySelector('.stage-nameplate').getBoundingClientRect(); return { x: b.left - 16, y: b.top - 16, width: b.width + 32, height: b.height + 32, w: innerWidth } })
          const k = f.getSize().width / r.w
          const rect = { x: Math.max(0, Math.round(r.x * k)), y: Math.max(0, Math.round(r.y * k)), width: Math.round(r.width * k), height: Math.round(r.height * k) }
          writeFileSync(join(process.cwd(), zoom), f.crop(rect).resize({ width: Math.round(r.width * 3), quality: 'best' }).toPNG())
        }
      }
      const size = async (w, h) => { player.setContentSize(w, h); for (let i = 0; i < 30 && (await pjs(() => innerWidth + 'x' + innerHeight)) !== w + 'x' + h; i++) await sleep(100); await sleep(500) }
      const wasSize = player.getContentSize()
      const boxes = () => pjs(() => JSON.stringify([...document.querySelectorAll('.stage-insert')].map(i => { const r = i.getBoundingClientRect(), p = document.querySelector(`.stage-nameplate[data-key="${i.dataset.key}"]`).getBoundingClientRect(); return { h: r.height, w: r.width, left: r.left, right: r.right, bottom: innerHeight - r.bottom, plateTop: innerHeight - p.top, plate: innerHeight - p.bottom, vh: innerHeight, side: i.dataset.side } }))).then(JSON.parse)
      // The plates stand in the strip under the art: none over any figure's box, none over another, none off the window.
      const platesClear = async what => {
        const bad = await pjs(() => {
          const art = [...document.querySelectorAll('.stage-insert')].map(i => i.getBoundingClientRect())
          const pl = [...document.querySelectorAll('.stage-nameplate')].map(p => p.getBoundingClientRect())
          const meet = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
          return pl.flatMap((p, i) => [...art.filter(a => meet(a, p)).map(() => 'over art'), ...pl.slice(i + 1).filter(q => meet(p, q)).map(() => 'over a plate'), ...(p.bottom > innerHeight || p.left < 0 || p.right > innerWidth ? ['off the window'] : [])])
        })
        if (bad.length) fail(`Name plates (${what}): ${bad.join(', ')}`)
      }
      await size(1600, 900)
      await showOn(light)
      await stageOf(3)
      // A sparse stage: each at the full height (0.88 of the room above the plate strip), standing on the strip, its
      // plate under its feet, a margin above the bottom edge.
      { const b = await boxes()
        if (!b.every(x => Math.abs(x.h - b[0].h) < 1 && x.h > 0.8 * x.vh && x.bottom > 40 && x.bottom < 0.1 * x.vh && x.plateTop <= x.bottom + 0.5 && x.plate >= 10)) fail('The portraits are not at full height on the strip, their plates under them: ' + JSON.stringify(b)) }
      await platesClear('three')
      if (await pjs(() => [...document.querySelectorAll('.stage-plate')].map(p => p.textContent).join('|')) !== 'Lucian Groy|the grey-eyed widow|Sister Ygraine') fail('The plates: ' + await pjs(() => document.body.innerText))
      for (const [bg, url] of [['light', light], ['dark', dark]]) {
        await showOn(url)
        await sleep(500)
        await shoot(`out/stage-plate-on-${bg}-scene.png`, `out/stage-plate-on-${bg}-scene-zoom.png`)
      }
      await showOn(light)
      // Full height while they fit side by side, then smaller, all at one scale; 1, 2, 4, 6 and 10 at 16:9 and 4:3, and two sides.
      for (const [w, h, tag] of [[1600, 900, '16x9'], [1200, 900, '4x3']]) {
        await size(w, h)
        let full = 0
        for (const n of [1, 2, 4, 6, 10]) {
          await stageOf(n); await shoot(`out/stage-${n}-${tag}.png`)
          await platesClear(`${n} at ${tag}`)
          const b = await boxes()
          if (n === 1) full = b[0].h
          if (new Set(b.map(x => Math.round(x.h))).size !== 1) fail(`${n} at ${tag} are not at one size: ` + JSON.stringify(b))
          if (tag === '16x9' && n <= 4 && (Math.abs(b[0].h - full) > 1 || b.some((x, i) => i && x.left < b[i - 1].right + 8))) fail(`${n} at 16:9 are not at full height with space between them: ` + JSON.stringify(b))
          if (n === 10 && !(b[0].h < 0.75 * full)) fail('Ten are not zoomed out: ' + JSON.stringify(b))
        }
        await stageOf(4, ['left', 'left', 'right', 'right']); await shoot(`out/stage-2v2-${tag}.png`)
        await platesClear(`two a side at ${tag}`)
        { const b = await boxes()
          const innerLeft = Math.max(...b.filter(x => x.side === 'left').map(x => x.right)), innerRight = Math.min(...b.filter(x => x.side !== 'left').map(x => x.left))
          if (new Set(b.map(x => Math.round(x.h))).size !== 1 || !(innerRight - innerLeft > 0.08 * w) || (tag === '16x9' && Math.abs(b[0].h - full) > 1)) fail(`Two and two at ${tag} are not at one size, the middle open: ` + JSON.stringify(b)) }
      }
      await size(...wasSize)
      await js(() => window.api.play.player({ kind: 'clear-stage' }))
      await js(ids => Promise.all(ids.map(id => window.api.entity.delete('npc', id))), extras.map(n => n.id))
      await showOn(harbour)
    }

    // ── Pop-out (step 9 of the Story and NPCs plan): the NPC pane into an OS window of its own; the page's pane a
    // placeholder; the window following the list's selection; its links (another NPC in place with Esc back, a place
    // opening Locations in the main window); closing it putting the pane back ──
    const { popped, pjs: wjs, puntil, pshot } = popoutHelpers(BrowserWindow, sleep)
    await js(n => window.api.entity.get('npc', 'corvin').then(c => window.api.entity.save('npc', { ...c, developments: `Owes [Maud](npc:${n}) a favour.`, updatedAt: new Date().toISOString() })), maud.id)
    await until(() => !!document.querySelector('.npc-pane .npc-developments .entity-link'), "Corvin's developments with Maud's link")
    const popWin = await popped(() => js(() => document.querySelector('.npc-pane .pane-popout').click()))
    await puntil(popWin, () => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Corvin Hale' && !document.querySelector('.pane-popout') && !!document.querySelector('.npc-pane .npc-pane-delete'), 'Corvin in its own window, with Delete')
    await until(() => !!document.querySelector('.npc-library .popped-placeholder .popped-back') && !document.querySelector('.npc-library .npc-pane'), 'the placeholder on the NPCs page')
    if (popWin.getTitle() !== 'Corvin Hale') fail('The popped window\'s title is wrong: ' + popWin.getTitle())
    await sleep(200)
    await screenshot('out/npcs-popout-placeholder.png')
    await pshot(popWin, 'out/npcs-popout.png')
    // It follows the list's selection.
    await js(id => document.querySelector(`.npc-row[data-id="${id}"]`).click(), maud.id)
    await puntil(popWin, n => document.querySelector('.npc-pane')?.dataset.id === n, 'the window following the selection', maud.id)
    await js(() => document.querySelector('.npc-row[data-id="corvin"]').click())
    await puntil(popWin, () => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Corvin Hale', 'Corvin again')
    // Another NPC's link shows that NPC in place in the window; Esc goes back.
    await wjs(popWin, () => document.querySelector('.npc-pane .npc-developments .entity-link').click())
    await puntil(popWin, n => document.querySelector('.npc-pane')?.dataset.id === n && !document.querySelector('.npc-pane .npc-pane-delete'), 'Maud in place in the window', maud.id)
    if (await js(() => document.querySelector('.npc-row[aria-selected="true"]')?.dataset.id) !== 'corvin') fail('A link in the window changed the page\'s selection')
    await wjs(popWin, () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await puntil(popWin, () => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Corvin Hale', 'Esc back to Corvin')
    // A place's link opens it on the main window's Locations page; the window keeps its NPC (without Delete, off the page).
    await wjs(popWin, () => document.querySelector('.npc-pane .npc-background .entity-link').click())
    // The chapel is a room now (its Nave deleted): it opens selected on the town's page.
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Harrowmere' && document.querySelector('.location-summary .location-summary-name')?.textContent === 'Old Chapel', 'the Old Chapel selected on the town\'s page in the main window')
    await puntil(popWin, () => document.querySelector('.npc-pane .npc-pane-name')?.textContent === 'Corvin Hale' && !document.querySelector('.npc-pane .npc-pane-delete'), 'Corvin kept, without Delete off the NPCs page')
    // Closing the window brings the pane back into the NPCs page.
    await nav('NPCs')
    await until(() => !!document.querySelector('.npc-library .popped-placeholder'), 'the placeholder again')
    popWin.close()
    await until(() => !document.querySelector('.popped-placeholder') && document.querySelector('.npc-library .npc-pane .npc-pane-name')?.textContent === 'Corvin Hale', 'the pane back on the NPCs page')
    clearTimeout(timeout)
    console.log('NPCs smoke passed')
    finish(0)
  } catch (e) {
    console.error(e)
    finish(1)
  }
})
