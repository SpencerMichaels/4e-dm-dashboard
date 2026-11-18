// Combat on kit content, end to end: an encounter with a templated, level-adjusted campaign creature,
// a published troll, and published minions previews in the encounter editor and starts combat as kit
// combatants; the combat panels render them and recharge powers prompt a roll. Windows are hidden and
// render offscreen. Run with `npm run test:combat:ui` after `npm run build`.
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const root = mkdtempSync(join(tmpdir(), '4e-combat-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
// Published content: the invented fixture pack (test-content.cjs), never the DM's install.
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
// The build to test: $FOUR_E_OUT_DIR (`npm run test:ui` builds a private one per run), else out/.
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Combat smoke timed out'); finish(1) }, 90000)

const now = new Date().toISOString()
const captain = {
  id: 'captain', name: 'Smoke Captain', hp: 64, maxHp: 64, createdAt: now, updatedAt: now,
  statBlock: {
    level: 5, role: 'soldier', size: 'Medium', origin: 'natural', creatureType: 'humanoid', subtypes: ['human'], xp: 200,
    initiative: 6, perception: 4, senses: '', speed: 5, speeds: {}, ac: 21, defenses: { fortitude: 18, reflex: 16, will: 17 },
    savingThrowBonus: 0, actionPoints: 0, immunities: [], resistances: [], weaknesses: [], skills: {},
    abilities: { str: 18, con: 14, dex: 12, int: 10, wis: 14, cha: 12 }, alignment: 'Unaligned', languages: ['Common'], equipment: [],
    actions: [
      { name: 'Longsword', entryType: 'action', actionType: 'standard', usage: 'at-will', basicAttack: 'melee', keywords: ['weapon'], rangeType: 'melee', rangeValue: '1',
        target: 'one creature', attackBonus: 12, defense: 'AC', damage: [{ expr: '1d8+5', type: '', ongoing: false }], hit: 'The target is marked until the end of the captain\'s next turn.', miss: '', effect: '', trigger: '', requirement: '' },
      { name: 'Sweeping Cut', entryType: 'action', actionType: 'standard', usage: 'recharge', rechargeCondition: '5', keywords: ['weapon'], rangeType: 'close-burst', rangeValue: '1',
        target: 'each enemy in the burst', attackBonus: 10, defense: 'Reflex', damage: [{ expr: '2d6+5', type: '', ongoing: false }], hit: 'The target falls prone.', miss: 'Half damage.', effect: '', trigger: '', requirement: '' },
    ],
  },
}
const encounter = {
  id: 'smoke-fight', name: 'Smoke Fight', tags: [], createdAt: now, updatedAt: now,
  creatures: [
    { creatureId: 'captain', count: 1, monsterTemplates: ['Drillmaster'], levelAdjust: 1 },
    { compendiumId: 'monster9001', count: 1 },
    { compendiumId: 'monster9002', count: 2 },
    // Mire Rat: its bite exposes the target to mire fever.
    { compendiumId: 'monster9003', count: 1 },
  ],
  traps: [
    { compendiumId: 'trap9001', count: 1 },
    { compendiumId: 'trap41', count: 1, visible: true },
  ],
  // The location adds Swinging Blade (trap9002); its other traps are already in the encounter.
  locationId: 'vault',
}
// The hero starts with a lasting effect, which joins it in combat.
const hero = { id: 'hero', name: 'Hero', playerName: 'Player', active: true, createdAt: now, updatedAt: now, conditions: [{ kind: 'effect', id: 'curse', name: 'Smoke Curse', description: '-1 to saves', since: now }] }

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
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/combat-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).replace(/^[\s\S]*?Clear filters/, '').slice(0, 2500)) }

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    const campaignId = await js(async () => { const c = await window.api.campaign.create('Combat smoke'); await window.api.campaign.open(c.id); return c.id })
    await sleep(800)
    await js((e, h) => Promise.all([window.api.entity.save('encounter', e), window.api.entity.save('player-character', h)]), encounter, hero)
    // The hero's sheet comes from a Character Builder save.
    const sheetFile = { name: 'brannoc.dnd4e', text: readFileSync(resolve(__dirname, '../../src/common/character/fixtures/brannoc.dnd4e'), 'utf8') }
    const imported = await js(f => window.api.pc.import([f], 'hero'), sheetFile)
    if (JSON.stringify(imported) !== JSON.stringify({ created: [], updated: ['Hero'], errors: [] })) throw new Error('Sheet import failed: ' + JSON.stringify(imported))
    // The captain is a creature file from before creatures became kit records: reopening the campaign converts it.
    writeFileSync(join(root, 'user', 'campaigns', campaignId, 'creatures', 'captain.json'), JSON.stringify(captain))
    await js(id => window.api.campaign.open(id), campaignId)
    await sleep(500)
    const migrated = await js(() => window.api.entity.get('creature', 'captain'))
    if (!migrated?.content || migrated.content.name !== 'Smoke Captain' || migrated.statBlock || migrated.content.powers.length !== 2) throw new Error('The legacy captain was not converted: ' + JSON.stringify(migrated).slice(0, 300))
    if (!existsSync(join(root, 'user', 'campaigns', campaignId, 'creatures', '_legacy-captain.json'))) throw new Error('The legacy captain was not kept')

    // A Library creature (shared by every campaign) resolves live in an encounter row, by libraryId.
    const shade = { id: 'shared-shade', createdAt: now, updatedAt: now, content: { ...migrated.content, id: 'shared-shade', name: 'Shared Shade' } }
    await js(r => window.api.entity.save('creature', r, 'library'), shade)
    const libraryRow = await js(() => window.api.combat.previewRow({ libraryId: 'shared-shade', count: 1, levelAdjust: 1 }))
    if (libraryRow?.monster.name !== 'Shared Shade' || libraryRow.monster.level !== migrated.content.level + 1) throw new Error('A Library creature does not resolve in an encounter row: ' + JSON.stringify(libraryRow?.monster.name))
    await js(r => window.api.entity.save('creature', { ...r, content: { ...r.content, name: 'Shared Shade, renamed' } }, 'library'), shade)
    if ((await js(() => window.api.combat.previewRow({ libraryId: 'shared-shade', count: 1 })))?.monster.name !== 'Shared Shade, renamed') throw new Error('A Library edit does not reach the encounter row')
    await js(() => window.api.entity.delete('creature', 'shared-shade', 'library'))

    // ── A location notes its traps as stat blocks; the search adds another ──
    await js(l => window.api.entity.save('location', l), { id: 'vault', name: 'Smoke Vault', description: '', tags: [], createdAt: now, updatedAt: now, traps: [{ compendiumId: 'trap41' }, { compendiumId: 'trap9002' }] })
    // A second PC without a sheet, two levels below the hero: the party level stays the hero's (the higher on a tie) and both pages flag it.
    await js(p => window.api.entity.save('player-character', p), { id: 'squire', name: 'Squire', playerName: 'Guest', level: 2, createdAt: now, updatedAt: now })
    await sleep(300)
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().endsWith('Home')).click())
    await until(() => document.querySelectorAll('.home-party .level-warning svg').length === 1, "the session board with the squire's level warning")
    if (!await js(() => document.querySelector('.home-party .sb-name').textContent === 'Party (Level 4)')) throw new Error('The party heading does not show the party level')
    if (!await js(() => document.querySelector('.home-party .sb-header').textContent.endsWith('2 Players'))) throw new Error('The party heading does not show the player count')
    await screenshot('out/home.png')
    // The session board is one page: its scroll container (the main area) never scrolls.
    if (await js(() => { const main = document.querySelector('.home-party').parentElement.parentElement; return main.scrollHeight > main.clientHeight })) throw new Error('The session board scrolls')
    // Recently changed fills the rest of the page: its panels reach the bottom of the main area.
    if (await js(() => { const main = document.querySelector('.home-party').parentElement.parentElement; const kind = document.querySelector('.home-recent-kind'); return main.getBoundingClientRect().bottom - kind.getBoundingClientRect().bottom > 48 })) throw new Error('Recently changed does not fill the page')
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('PCs')).click())
    // The PCs page is the character library: no party level or level warnings (those are the Home board's).
    await until(() => document.querySelectorAll('.pc-library .pc-row').length === 2, 'the PCs page rows')
    if (await js(() => !!document.querySelector('.pc-library .level-warning'))) throw new Error('The PCs page shows level warnings')
    // Search matches character and player names; Level sorts.
    const searchPcs = (q) => js((q) => { const i = document.querySelector('.pc-library input[aria-label="Search PCs"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, q); i.dispatchEvent(new Event('input', { bubbles: true })) }, q)
    await searchPcs('guest')
    await until(() => document.querySelectorAll('.pc-library .pc-row').length === 1 && document.querySelector('.pc-row').innerText.includes('Squire'), 'the search by player name')
    await searchPcs('')
    await js(() => [...document.querySelectorAll('.pc-library .sb-columns span')].find(s => s.textContent.trim() === 'Level').click())
    await until(() => document.querySelector('.pc-library .pc-row')?.innerText.includes('Squire'), 'the rows sorted by level')
    // With none clicked, the pane shows the first row; a PC without a sheet picks its mark there and in its row.
    if (!(await js(() => document.querySelector('.pc-detail input[aria-label="Character name"]')?.value === 'Squire' && !!document.querySelector('.pc-detail select[aria-label="Class mark"]') && !!document.querySelector('.pc-row select[aria-label="Class mark"]')))) throw new Error('The detail pane does not show the first row')
    await sleep(500) // let the page paint before the frame is taken
    await screenshot('out/pcs-levels.png')
    await js(() => window.api.entity.delete('player-character', 'squire'))
    await sleep(300)
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Locations')).click())
    await until(() => [...document.querySelectorAll('*')].some(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Vault'), 'the location list')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Vault').click())
    const setInput = (sel, value) => js((s, v) => { const i = document.querySelector(s); i.focus(); const proto = i instanceof HTMLSelectElement ? HTMLSelectElement.prototype : i instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, v); i.dispatchEvent(new Event(i instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })) }, sel, value)
    const treasures = () => js(() => window.api.entity.list('treasure'))
    const locTab = name => js(n => [...document.querySelectorAll('.location-selectors .encounter-selector-tabs button')].find(b => b.textContent === n).click(), name)
    const dbl = sel => js(s => document.querySelector(s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), sel)
    // ── A location reads at the table: its name bar (no image), its description, then its one encounter (no name of
    // its own, its rows read only) and its own traps; no selectors or remove buttons until Edit ──
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Smoke Vault' && document.querySelector('.location-encounter')?.innerText.includes('Smoke Captain') && document.querySelectorAll('.location-trap-row').length === 2, 'the location page')
    if (await js(() => !!document.querySelector('.location-selectors') || !!document.querySelector('.location-trap-row button[aria-label="Remove from this location"]'))) throw new Error('The location page shows editing controls before Edit')
    // Its header has same-size icons after its title (edit it in the builder, Start Combat), no text buttons.
    if (!(await js(() => !!document.querySelector('.location-encounter .sb-header .location-encounter-open.sb-icon-btn') && !!document.querySelector('.location-encounter .sb-header .location-encounter-start.sb-icon-btn')))) throw new Error('The location encounter header has no edit and Start Combat icons')
    if (await js(() => [...document.querySelectorAll('.location-encounter button')].some(b => /Start Combat|Open in builder/.test(b.textContent)))) throw new Error('The location encounter still has text buttons for the builder or combat')
    if (await js(() => document.querySelector('.location-encounter .sb-name').textContent !== 'Encounter')) throw new Error('The location encounter shows a name of its own')
    // Its text is edited only in edit mode: an empty description says so (keeping its column), and the name doesn't rename.
    if (await js(() => document.querySelector('.location-notes-empty')?.textContent) !== 'This location has no description.') throw new Error('An empty description does not say so outside edit mode')
    await js(() => document.querySelector('.location-banner .location-name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await sleep(100)
    if (await js(() => !!document.querySelector('.location-banner input[aria-label="Location name"]'))) throw new Error('The name renames outside edit mode')
    await js(() => document.querySelector('.location-edit').click())
    const prose = '.location-notes .ProseMirror'
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'true', 'the description editor in edit mode', prose)
    // A formatted text editor storing Markdown: no box, no drag handle, no spellcheck (fantasy names aren't misspellings); it grows with its text.
    if (await js(s => document.querySelector(s).getAttribute('spellcheck'), prose) !== 'false') throw new Error('The description is spellchecked')
    if (await js(s => { const st = getComputedStyle(document.querySelector(s)); return [st.borderTopStyle, st.borderBottomStyle, st.outlineStyle, st.resize].some(v => v !== 'none') }, prose))
      throw new Error('The description shows an outline, a line or a drag handle')
    const notesHeight = () => js(s => document.querySelector(s).getBoundingClientRect().height, prose)
    // Typed through Electron's own input (as a keyboard would), one step at a time so the editor takes each in turn.
    const focusNotes = () => js(s => document.querySelector(s).focus(), prose)
    const typeNotes = async text => { await focusNotes(); await wc.insertText(text); await sleep(60) }
    // Key by key, for what turns into formatting as it is typed ("## " a heading, [text](url) a link).
    const keyNotes = async text => { await focusNotes(); for (const ch of text) wc.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(120) }
    const notesKey = async (keyCode, modifiers = []) => { await focusNotes(); wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(60) }
    const savedNotes = () => js(() => window.api.entity.get('location', 'vault')).then(l => l.description)
    const shortHeight = await notesHeight()
    for (let i = 0; i < 20; i++) { await notesKey('Enter'); await typeNotes(`Line ${i + 1}`) }
    await sleep(100)
    if (await notesHeight() <= shortHeight) throw new Error('The description does not grow with its text')
    await notesKey('A', ['control'])
    // Markdown typed as Markdown turns into formatting ("## " a heading), saved as Markdown.
    await keyNotes('## The vault')
    await until(s => document.querySelector(s)?.querySelector('h2')?.textContent === 'The vault', 'the heading typed as Markdown', prose)
    await notesKey('Enter')
    await typeNotes('A vault of soot. The idol sits on a plinth, guarded by ')
    // @ links an entity: the picker lists matches, Enter inserts the link (its Markdown is a plain link to kind:id).
    await typeNotes('@Smoke Fi')
    await until(() => [...document.querySelectorAll('.entity-suggest [role="option"]')].some(o => o.textContent.startsWith('Smoke Fight')), 'the @ picker')
    await notesKey('Enter')
    await until(s => document.querySelector(s)?.querySelector('.entity-link')?.textContent === 'Smoke Fight', 'the entity link', prose)
    await typeNotes('in ')
    await typeNotes('@Smoke Va')
    await until(() => [...document.querySelectorAll('.entity-suggest [role="option"]')].some(o => o.textContent.startsWith('Smoke Vault')), 'the @ picker for a location')
    await notesKey('Enter')
    await until(s => document.querySelectorAll(`${s} .entity-link`).length === 2, 'the location link', prose)
    // A web link, typed as Markdown: it becomes a link (saved as the same Markdown).
    await typeNotes('(see the ')
    await keyNotes('[4e wiki](https://example.org/4e)')
    await until(s => document.querySelector(`${s} a.web-link`)?.textContent === '4e wiki', 'the web link', prose)
    for (let i = 0; i < 30 && !(await savedNotes()).includes('[4e wiki](https://example.org/4e)'); i++) await sleep(100)
    // Ctrl+K links the selection: its box starts with a web address on the clipboard (the clipboard is stubbed in the
    // page, so the desktop's is never touched), and Enter applies it.
    const stubClipboard = text => js(t => { navigator.clipboard.readText = async () => t }, text)
    await stubClipboard('https://example.org/crown')
    await typeNotes(' and the Crown')
    for (let i = 0; i < 5; i++) await notesKey('Left', ['shift'])
    await notesKey('K', ['control'])
    await until(() => document.querySelector('.link-box input')?.value === 'https://example.org/crown', 'the link box with the clipboard\'s address')
    if (await js(() => !!document.querySelector('input[placeholder="Type a command or search..."]'))) throw new Error('Ctrl+K in a note opened the command palette')
    await screenshot('out/location-link-box.png')
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await until(s => [...document.querySelectorAll(`${s} a.web-link`)].some(a => a.textContent === 'Crown' && a.getAttribute('href') === 'https://example.org/crown'), 'the selection linked', prose)
    // With nothing selected, an address is inserted as its own link; a mail address on the clipboard is not offered
    // (web pages only), and a typed address gets https://.
    await notesKey('End')
    await typeNotes(' ')
    await stubClipboard('mailto:dm@example.org')
    await notesKey('K', ['control'])
    await until(() => !!document.querySelector('.link-box input'), 'the link box again')
    await sleep(200)
    if (await js(() => document.querySelector('.link-box input').value) !== '') throw new Error('The link box offered a mail address')
    await wc.insertText('example.org/map')
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await until(s => [...document.querySelectorAll(`${s} a.web-link`)].some(a => a.getAttribute('href') === 'https://example.org/map'), 'the inserted link', prose)
    for (let i = 0; i < 30 && !(await savedNotes()).includes('[https://example.org/map](https://example.org/map)'); i++) await sleep(100)
    if (!(await savedNotes()).includes('the [Crown](https://example.org/crown) [https://example.org/map](https://example.org/map)')) throw new Error('Ctrl+K links were not saved: ' + JSON.stringify(await savedNotes()))
    // Entity links have no tooltip (it would cover their hover card).
    if (await js(() => !!document.querySelector('.entity-link[title]'))) throw new Error('An entity link has a tooltip')
    const notes = await savedNotes()
    if (!/^## The vault\n\nA vault of soot\. The idol sits on a plinth, guarded by \[Smoke Fight\]\(encounter:smoke-fight\) in \[Smoke Vault\]\(location:vault\) \(see the \[4e wiki\]\(https:\/\/example\.org\/4e\)/.test(notes)) throw new Error('The description was not saved as Markdown: ' + JSON.stringify(notes))
    // The encounter's header shows its encounter level at the right, as the builder's does: 1,675 XP for one PC is
    // nearest a level 17 monster's 1,600 (DMG p. 57). After it, a pill names its difficulty for the party it's planned
    // for, level 4: 13 levels above is Deadly (DMG p. 56), in the builder's difficulty bar color for Deadly.
    const levelInfo = await js(() => {
      const pill = document.querySelector('.location-encounter .location-encounter-difficulty')
      const probe = document.createElement('span'); probe.style.background = 'var(--danger)'; document.body.appendChild(probe)
      const deadly = getComputedStyle(probe).backgroundColor; probe.remove()
      return { text: document.querySelector('.location-encounter .location-encounter-level')?.textContent, label: pill?.textContent, colored: !!pill && getComputedStyle(pill).backgroundColor === deadly }
    })
    if (levelInfo.text !== 'Level 17Deadly' || levelInfo.label !== 'Deadly' || !levelInfo.colored) throw new Error('The location encounter does not show its level and difficulty: ' + JSON.stringify(levelInfo))
    // Out of edit mode it reads formatted, and can't be typed in.
    await js(() => document.querySelector('.location-edit').click())
    await until(() => !document.querySelector('.location-selectors'), 'read mode again')
    if (await js(s => document.querySelector(s)?.getAttribute('contenteditable'), prose) !== 'false') throw new Error('The description is editable outside edit mode')
    if (await js(() => document.querySelector('.location-notes h2')?.textContent) !== 'The vault') throw new Error('The description\'s Markdown is not shown formatted')
    // Hovering a location link shows its card: its name and the start of its description.
    const linkAt = await js(() => { const r = [...document.querySelectorAll('.location-notes .entity-link')].find(a => a.dataset.entityKind === 'location').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
    wc.sendInputEvent({ type: 'mouseMove', x: linkAt.x, y: linkAt.y })
    await until(() => { const c = document.querySelector('.entity-card'); return !!c && c.querySelector('.sb-name')?.textContent === 'Smoke Vault' && c.textContent.includes('A vault of soot. The idol sits on a plinth, guarded by Smoke Fight in Smoke Vault') && !c.textContent.includes('The vault') }, 'the location hover card')
    await sleep(200)
    await screenshot('out/location-link-card.png')
    wc.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 })
    await until(() => !document.querySelector('.entity-card'), 'the hover card gone')
    // A trap row opens its stat block under it; click again closes it.
    await js(() => document.querySelector('.location-trap-row').click())
    await until(() => document.querySelector('.location-trap')?.innerText.includes('Countermeasures'), 'the trap stat block')
    await sleep(300)
    await screenshot('out/location-page.png')
    await js(() => document.querySelector('.location-trap-row').click())
    await until(() => !document.querySelector('.location-trap'), 'the trap stat block closed')
    // Edit brings the selector tabs; the Traps tab adds a trap by double click, x removes it.
    // The page scrolls in the main area, not a container of its own, and Edit moves nothing: the selectors are a
    // column at its side, and the main area keeps its width (its scrollbar's room is kept whether it scrolls or not).
    const pageBox = () => js(() => { const main = document.querySelector('.location-page').parentElement; const b = document.querySelector('.location-banner').getBoundingClientRect(); return `${main.clientWidth},${Math.round(b.left)},${Math.round(b.top)}` })
    const pageBefore = await pageBox()
    await js(() => document.querySelector('.location-edit').click())
    await until(() => !!document.querySelector('.location-selectors'), 'edit mode')
    if (await pageBox() !== pageBefore) throw new Error('Edit shifted the page: ' + pageBefore + ' -> ' + await pageBox())
    if (await js(() => [document.querySelector('.location-page'), ...document.querySelectorAll('.location-page > div:first-child, .location-view')].some(el => /auto|scroll/.test(getComputedStyle(el).overflowY))))
      throw new Error('Part of the location page scrolls on its own')
    if (await js(() => Math.round(document.querySelector('.location-selectors').getBoundingClientRect().width)) !== 540) throw new Error('The selectors are not a side column')
    await locTab('Traps')
    await until(() => document.querySelectorAll('.encounter-selector-traps .record-row').length > 0, 'the Traps tab')
    await setInput('.encounter-selector-traps input[aria-label="Search traps"]', 'Spark')
    await until(() => document.querySelectorAll('.encounter-selector-traps .record-row').length === 1, 'the trap search')
    await dbl('.encounter-selector-traps .record-row')
    await until(() => document.querySelectorAll('.location-trap-row').length === 3, 'the added trap')
    await sleep(300)
    const vault = await js(() => window.api.entity.get('location', 'vault'))
    if (JSON.stringify(vault.traps) !== JSON.stringify([{ compendiumId: 'trap41' }, { compendiumId: 'trap9002' }, { compendiumId: 'trap9001' }])) throw new Error('Location traps were not saved: ' + JSON.stringify(vault.traps))
    await js(() => [...document.querySelectorAll('.location-trap-row')][2].querySelector('button[aria-label="Remove from this location"]').click())
    await until(() => document.querySelectorAll('.location-trap-row').length === 2, 'the trap removed')
    await dbl('.encounter-selector-traps .record-row')
    await until(() => document.querySelectorAll('.location-trap-row').length === 3, 'the trap added again')
    await sleep(300)
    await screenshot('out/location-traps.png')

    // ── Treasure: the Items tab adds the location's own treasure, budgeted on the Rewards page (party of one at level 4) ──
    await locTab('Items')
    await setInput('.encounter-selector-items input[aria-label="Search items"]', 'Lantern')
    await until(() => document.querySelectorAll('.encounter-selector-items .record-row').length === 1, 'the item search')
    await dbl('.encounter-selector-items .record-row')
    await until(() => document.querySelectorAll('.location-treasure-list .treasure-row').length === 1, 'the added item treasure')
    await js(() => [...document.querySelectorAll('.encounter-selector-items button')].find(b => b.textContent.trim() === '+ Money').click())
    await until(() => document.querySelectorAll('.location-treasure-list .treasure-row').length === 2, 'the added money treasure')
    await js(() => [...document.querySelectorAll('.location-treasure-list .treasure-row .row-name')].find(n => n.textContent.trim() === 'Money').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.location-treasure-list .row-name input'), 'the money rename field')
    await js(() => { const i = document.querySelector('.location-treasure-list .row-name input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'a silver idol'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && !(await treasures()).some(t => t.money?.text === 'a silver idol'); i++) await sleep(100)
    await js(t => window.api.entity.save('treasure', { ...t, money: { ...t.money, gp: 250 } }), (await treasures()).find(t => t.money?.text === 'a silver idol'))
    // A location's treasure keeps its own level (a location has no level frame) as a stepper, and found as a toggle.
    const header = await js(() => [...document.querySelectorAll('.location-treasure-list .striped-rows')[0].previousElementSibling.querySelectorAll('span')].map(s => s.textContent).filter(Boolean).join())
    if (header !== 'Name,Lvl,Kind,gp,For') throw new Error('The location treasure header is wrong: ' + header)
    if (!(await js(() => !!document.querySelector('.location-treasure-list .treasure-row button[aria-label="Raise level"]')))) throw new Error('A location\'s treasure has no level stepper')
    await js(() => document.querySelector('.location-treasure-list .treasure-row button[aria-label="Not found"]').click())
    for (let i = 0; i < 30 && !(await treasures()).some(t => t.found); i++) await sleep(100)
    if (!(await treasures()).some(t => t.found)) throw new Error('Found was not saved')
    await js(() => document.querySelector('.location-treasure-list .treasure-row button[aria-label="Found"]').click())
    for (let i = 0; i < 30 && (await treasures()).some(t => t.found); i++) await sleep(100)
    await sleep(300)
    await screenshot('out/location-treasure.png')
    let placed = await treasures()
    const lantern = placed.find(t => t.item?.compendiumId === 'wondrous9001')
    if (placed.length !== 2 || !lantern || lantern.level !== 4 || lantern.item.itemLevel !== 4 || placed.some(t => t.locationId !== 'vault' || t.found) || !placed.some(t => t.money?.text === 'a silver idol' && t.money.gp === 250))
      throw new Error('Location treasure was not saved: ' + JSON.stringify(placed))
    await js(() => document.querySelector('.location-edit').click())
    await until(() => !document.querySelector('.location-selectors'), 'edit mode off')
    // In read mode a click on a link opens what it links to.
    await js(() => [...document.querySelectorAll('.location-notes .entity-link')].find(a => a.dataset.entityKind === 'encounter').click())
    await until(() => document.querySelector('select.encounter-variant')?.value === 'smoke-fight', 'the linked encounter, opened from the description')
    // A web link opens in the system browser (main sends window.open there; stubbed here so no browser starts).
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Locations')).click())
    await until(() => [...document.querySelectorAll('*')].some(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Vault'), 'the location list')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Vault').click())
    await until(() => !!document.querySelector('.location-notes a.web-link'), 'the web link in read mode')
    const opened = await js(() => { const urls = []; const open = window.open; window.open = u => { urls.push(String(u)); return null }; document.querySelector('.location-notes a.web-link').click(); window.open = open; return urls })
    if (JSON.stringify(opened) !== JSON.stringify(['https://example.org/4e']) || await js(() => !!document.querySelector('.location-page')) !== true) throw new Error('The web link did not open in the browser: ' + JSON.stringify(opened))
    // The command palette is Ctrl+P (Ctrl+K is a note's link).
    await js(() => document.activeElement?.blur())
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette on Ctrl+P')
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
    await until(() => !document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette closed')

    // ── A location without an encounter: a skill challenge from its Skill challenges tab becomes its encounter (named
    // after the location), run on the page; renaming the location renames it ──
    // It has a background image: its banner (the name over the image's foot, the icons in a corner).
    const bridgeImage = await js(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 200; const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 600, 200); grad.addColorStop(0, '#4a6b8a'); grad.addColorStop(1, '#c9a46b'); g.fillStyle = grad; g.fillRect(0, 0, 600, 200); return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png') })
    await js(l => window.api.entity.save('location', l), { id: 'bridge', name: 'Smoke Bridge', description: '', tags: [], createdAt: now, updatedAt: now, sceneImageId: bridgeImage })
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Locations')).click())
    await until(() => [...document.querySelectorAll('*')].some(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Bridge'), 'the second location')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Bridge').click())
    await until(() => [...document.querySelectorAll('.location-encounter button')].some(b => b.textContent.trim() === 'New encounter'), 'the empty encounter section')
    await until(() => { const b = document.querySelector('.location-banner'); return !!b && getComputedStyle(b).backgroundImage.startsWith('url(') && b.getBoundingClientRect().height === 180 && b.querySelector('.location-name')?.textContent === 'Smoke Bridge' }, 'the image banner')
    await sleep(300)
    await screenshot('out/location-banner.png')
    // The image reaches the main area's edges (left, top, right: no padding around it).
    const flush = await js(() => { const main = document.querySelector('.location-page').parentElement.getBoundingClientRect(); const mainEl = document.querySelector('.location-page').parentElement; const b = document.querySelector('.location-banner').getBoundingClientRect(); return [b.left - main.left, b.top - main.top, main.left + mainEl.clientWidth - b.right].map(Math.round).join() })
    if (flush !== '0,0,0') throw new Error('The banner image has padding around it (left, top, right): ' + flush)
    // Edit shrinks it to a thin bar of the same width, its Edit button where it was.
    const editAt = () => js(() => { const r = document.querySelector('.location-edit').getBoundingClientRect(); const b = document.querySelector('.location-banner').getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(b.width)}` })
    const editBefore = await editAt()
    await js(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })))
    await until(() => !!document.querySelector('.location-selectors') && Math.round(document.querySelector('.location-banner').getBoundingClientRect().height) === 32, 'edit mode by e, the banner a thin bar')
    if (await editAt() !== editBefore) throw new Error('Edit moved the banner or its Edit button: ' + editBefore + ' -> ' + await editAt())
    await locTab('Skill challenges')
    await js(() => [...document.querySelectorAll('.encounter-selector-challenges button')].find(b => b.textContent.trim() === 'New').click())
    await until(() => !!document.querySelector('.location-encounter .location-challenge .challenge-statblock') && document.querySelector('.location-encounter .sb-name')?.textContent === 'Skill challenge', 'the new skill challenge as the encounter')
    await js(() => [...document.querySelectorAll('.location-challenge button')].find(b => b.textContent.trim() === 'Edit').click())
    await until(() => !!document.querySelector('.location-challenge input[aria-label="Skill challenge name"]'), 'the challenge editor')
    await setInput('.location-challenge input[aria-label="Skill challenge name"]', 'Cross the bridge')
    await setInput('.location-challenge select[aria-label="Complexity"]', '3')
    await sleep(300)
    await js(() => [...document.querySelectorAll('.location-challenge button')].find(b => b.textContent.trim() === 'Done editing').click())
    // At the party's level 4 its DCs and XP are level 4's: three standard level 4 monsters, 525 XP (RC p. 293).
    await until(() => document.querySelector('.location-challenge .challenge-statblock')?.textContent.includes('XP 525'), 'the challenge XP (three level 4 monsters)')
    await sleep(300)
    const bridgeChallenge = (await js(() => window.api.entity.list('challenge'))).find(r => r.content.name === 'Cross the bridge')
    const bridge = (await js(() => window.api.entity.list('encounter'))).find(e => e.locationId === 'bridge')
    if (!bridgeChallenge || bridgeChallenge.content.complexity !== 3 || bridgeChallenge.content.level !== null || !bridge || bridge.creatures.length
      || bridge.challenges?.[0]?.challengeId !== bridgeChallenge.id || bridge.name !== 'Smoke Bridge' || bridge.level !== 4)
      throw new Error('The skill challenge was not saved as the location\'s encounter: ' + JSON.stringify({ bridge, bridgeChallenge }))
    // Running it: eight successes end a complexity 3 challenge, which marks it done (XP either way, RC p. 158).
    for (let i = 0; i < 8; i++) await js(() => [...document.querySelectorAll('.location-challenge .challenge-counter button')].find(b => b.textContent.startsWith('Successes')).click())
    await until(() => document.querySelector('.location-challenge .challenge-result')?.textContent === 'Succeeded' && document.querySelector('.location-challenge input[aria-label="Done"]').checked, 'the challenge succeeding and done')
    await until(() => document.querySelector('.location-encounter .sb-subheader')?.textContent.includes('done'), 'done in the encounter\'s subheader')
    await js(() => [...document.querySelectorAll('.location-challenge .challenge-counter button')].find(b => b.textContent.trim() === 'Reset').click())
    await until(() => !document.querySelector('.location-challenge .challenge-result') && !document.querySelector('.location-challenge input[aria-label="Done"]').checked, 'the reset challenge')
    await sleep(300)
    const reset = (await js(id => window.api.entity.get('encounter', id), bridge.id))
    if (reset.challenges[0].successes || reset.challenges[0].failures || reset.done || await js(() => [...document.querySelectorAll('.location-challenge .challenge-counter button')].map(b => b.textContent).join()) !== 'Successes 0/8,Failures 0/3')
      throw new Error('The challenge did not reset: ' + JSON.stringify(reset.challenges))
    await sleep(300) // let the page paint before the frame is taken
    await screenshot('out/location-challenge.png')
    // Renaming the location (double click its name) renames its encounter.
    await js(() => document.querySelector('.location-banner .location-name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.location-banner input[aria-label="Location name"]'), 'the rename field')
    await js(() => { const i = document.querySelector('.location-banner input[aria-label="Location name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Old Bridge'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && (await js(id => window.api.entity.get('encounter', id), bridge.id)).name !== 'Old Bridge'; i++) await sleep(100)
    if ((await js(id => window.api.entity.get('encounter', id), bridge.id)).name !== 'Old Bridge') throw new Error('Renaming the location did not rename its encounter')
    // The Encounters tab: double click makes another encounter the location's (named after it); the one it replaces
    // stays in the campaign, unlinked. Unlink takes it off again.
    await js(e => window.api.entity.save('encounter', e), { id: 'spare-fight', name: 'Spare Fight', creatures: [], tags: [], level: 4, createdAt: now, updatedAt: now })
    await locTab('Encounters')
    await until(() => [...document.querySelectorAll('.encounter-selector-encounters .record-row')].some(r => r.textContent.includes('Spare Fight')), 'the Encounters tab')
    await js(() => [...document.querySelectorAll('.encounter-selector-encounters .record-row')].find(r => r.textContent.includes('Spare Fight')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => document.querySelector('.location-encounter .sb-name')?.textContent === 'Encounter', 'the attached encounter')
    await sleep(300)
    const spare = await js(() => window.api.entity.get('encounter', 'spare-fight'))
    const replaced = await js(id => window.api.entity.get('encounter', id), bridge.id)
    if (spare.locationId !== 'bridge' || spare.name !== 'Old Bridge' || !replaced || replaced.locationId) throw new Error('Attaching did not replace the location\'s encounter: ' + JSON.stringify({ spare, replaced }))
    await js(() => document.querySelector('.location-encounter button[aria-label="Unlink the encounter"]').click())
    await until(() => [...document.querySelectorAll('.location-encounter button')].some(b => b.textContent.trim() === 'New encounter'), 'the unlinked encounter')
    await sleep(300)
    if ((await js(() => window.api.entity.get('encounter', 'spare-fight'))).locationId) throw new Error('Unlink did not clear the encounter\'s location')
    await js(() => window.api.entity.delete('encounter', 'spare-fight'))
    // Removing the image leaves the plain name bar.
    await js(() => document.querySelector('.location-banner button[aria-label="Remove the image"]').click())
    await until(() => !!document.querySelector('.location-banner .sb-header .location-name'), 'the plain name bar')
    await js(() => document.querySelector('.location-edit').click())
    await sleep(300)
    // ── The map's location sidebar reads as the location page does (compact): banner, description, encounter, traps ──
    await js(m => window.api.entity.save('map', m), { id: 'smoke-map', name: 'Smoke Map', imageId: '', createdAt: now, updatedAt: now, pins: [{ id: 'vault-pin', x: 0.5, y: 0.5, label: 'Smoke Vault', linkedEntityType: 'location', linkedEntityId: 'vault' }] })
    await sleep(300)
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Maps')).click())
    await until(() => [...document.querySelectorAll('*')].some(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Map'), 'the map list')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Map').click())
    await until(() => !!document.querySelector('[data-pin-id="vault-pin"]'), 'the map pin')
    const pinAt = await js(() => { const r = document.querySelector('[data-pin-id="vault-pin"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
    wc.sendInputEvent({ type: 'mouseDown', x: pinAt.x, y: pinAt.y, button: 'left', clickCount: 1 })
    wc.sendInputEvent({ type: 'mouseUp', x: pinAt.x, y: pinAt.y, button: 'left', clickCount: 1 })
    await until(() => document.querySelector('.location-sidebar .location-encounter')?.innerText.includes('Smoke Captain') && document.querySelectorAll('.location-sidebar .location-trap-row').length === 3 && document.querySelector('.location-sidebar .location-notes')?.textContent.includes('A vault of soot'), 'the location sidebar')
    if (await js(() => !!document.querySelector('.location-sidebar .location-edit'))) throw new Error('The sidebar has Edit (editing is the page\'s)')
    await sleep(300)
    await screenshot('out/map-location.png')
    await js(() => window.api.entity.delete('map', 'smoke-map'))
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Rewards')).click())
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"]')?.textContent.startsWith('Level 4 (party)'), 'the Rewards page at the party level')
    // DMG parcels for one PC (DMG p. 125): parcel 3 (a level 6 item) and parcels 6-10 (420 + 280 + 280 + 140 + 90 gp).
    if (await js(() => [...document.querySelectorAll('.treasure-slot')].map(s => s.dataset.slot).join()) !== 'dmg:3,dmg:6,dmg:7,dmg:8,dmg:9,dmg:10') throw new Error('The DMG slots for a party of one are wrong')
    const meter = () => js(() => [...document.querySelectorAll('.rewards-bar:not([aria-label="Experience"])')].map(b => `${b.getAttribute('aria-valuenow')}/${b.getAttribute('aria-valuemax')}`).join())
    // The Lantern of Paths (a level 4 item) at level 4 counts toward currency at its 840 gp, not as one of the level's magic
    // items (those are above the party's level, DMG pp. 125-126); with the 250 gp idol, 1,090 gp.
    if (await meter() !== '0/1,1090/1210') throw new Error('The treasure meter is wrong: ' + await meter())
    // The location's treasure shows here, placed in its location.
    if (!await js(() => [...document.querySelectorAll('.treasure-others .treasure-row')].some(r => r.textContent.includes('Lantern of Paths') && r.querySelector('select[aria-label="Placed in"]').selectedOptions[0].textContent === 'Smoke Vault'))) throw new Error('The location treasure is not on the Rewards page')
    // The level's encounters: Smoke Fight has no level of its own, so it counts at the party's level; the XP bar
    // compares its XP per PC (one PC), with the bridge challenge's 525, with the 1,750 XP from level 4 to 5 (PHB p. 29).
    await until(() => [...document.querySelectorAll('.level-encounter-row')].some(r => r.textContent.includes('Smoke Fight (party level)')), "the level's encounters")
    await until(() => Number(document.querySelector('.rewards-bar[aria-label="Experience"]')?.getAttribute('aria-valuenow')) > 0, 'the experience bar')
    const fightXp = (await js(() => window.api.combat.encounterXp()))['smoke-fight'] + 525
    await until(want => { const b = document.querySelector('.rewards-bar[aria-label="Experience"]'); return `${b.getAttribute('aria-valuenow')}/${b.getAttribute('aria-valuemax')}` === want }, 'the encounters\' XP per PC against the next level in the experience bar', `${fightXp}/1750`)
    // A quest on the level: Major gives each PC one standard monster of its level, 175 XP at level 4 (DMG p. 122);
    // its reward treasure is placed on it.
    await js(() => [...document.querySelectorAll('.rewards-level .quest-section button')].find(b => b.textContent.trim() === '+ Quest').click())
    await until(() => !!document.querySelector('.rewards-level .quest-row'), 'the new quest')
    await setInput('.rewards-level .quest-row input[aria-label="Quest name"]', 'Find the idol')
    await setInput('.rewards-level .quest-row select[aria-label="Quest kind"]', 'major')
    await until(xp => document.querySelector('.rewards-bar[aria-label="Experience"]')?.getAttribute('aria-valuenow') === String(xp), 'the quest XP in the experience bar', fightXp + 175)
    await js(() => [...document.querySelectorAll('.rewards-level .quest-row button')].find(b => b.textContent.trim().startsWith('Reward')).click())
    await js(() => [...document.querySelectorAll('.rewards-level .quest-row-wrap .treasure-section button')].find(b => b.textContent.trim() === '+ Money').click())
    await until(() => [...document.querySelectorAll('.rewards-level .quest-row button')].some(b => b.textContent.trim() === 'Reward (1)'), 'the quest reward')
    // A quest's reward takes the quest's level, so its row has no level field.
    if (await js(() => !!document.querySelector('.rewards-level .quest-row-wrap .treasure-row input[aria-label="Planned for party level"]'))) throw new Error('A quest reward has its own level field')
    const quest = (await js(() => window.api.entity.list('quest')))[0]
    if (quest?.name !== 'Find the idol' || quest.kind !== 'major' || quest.level !== 4 || !(await treasures()).some(t => t.questId === quest.id)) throw new Error('The quest or its reward was not saved: ' + JSON.stringify(quest))
    await js(() => [...document.querySelectorAll('.rewards-level .quest-row button')].find(b => b.textContent.trim().startsWith('Reward')).click())
    // Suggest fills the money parcels as printed; the fixture pack has no permanent level 6 item, so parcel 3 stays open.
    await js(() => [...document.querySelectorAll('.rewards-level button')].find(b => b.textContent.trim() === 'Suggest').click())
    try { await until(() => document.querySelectorAll('.treasure-slot .treasure-row').length === 5, 'the suggested money parcels') } catch (e) {
      // Main's records against the page's, to tell a lost save from a stale page.
      const dir = join(root, 'user', 'campaigns', campaignId, 'treasure')
      const files = readdirSync(dir).map(n => n + ' ' + readFileSync(join(dir, n), 'utf8').replace(/\s+/g, ' ').slice(0, 160))
      throw new Error(e.message.split('\n')[0] + '; files ' + JSON.stringify(files) + '; main has ' + JSON.stringify((await treasures()).map(t => t.slot ?? t.money?.text ?? t.item?.compendiumId)) + ', the page ' + JSON.stringify(await js(() => [...document.querySelectorAll('.treasure-slot')].map(s => s.dataset.slot + (s.querySelector('.treasure-row') ? '+' : '')))))
    }
    // The parcels' 1,210 gp, the idol's 250 and the Lantern's 840 (a level 4 item at level 4 counts as currency).
    if (await meter() !== '0/1,2300/1210') throw new Error('The meter does not count the suggested parcels: ' + await meter())
    await js(() => document.querySelector('.treasure-others .treasure-row input[aria-label="Found"]').click())
    await until(() => document.querySelector('.treasure-others .treasure-row input[aria-label="Found"]').checked, 'the found mark')
    await sleep(300)
    await screenshot('out/treasure-dmg.png')
    // More potions at a level than the DMG suggests (about three to five, p. 126) draws a warning after Currency.
    if (await js(() => !!document.querySelector('.rewards-bar[aria-label="Currency"]')?.previousElementSibling?.querySelector('.level-warning'))) throw new Error('A potion warning with no potions')
    const draughts = Array.from({ length: 6 }, (_, i) => ({ id: `draught${i}`, createdAt: now, updatedAt: now, level: 4, item: { compendiumId: 'item9001' } }))
    for (const d of draughts) await js(r => window.api.entity.save('treasure', r), d)
    await until(() => document.querySelector('.rewards-bar[aria-label="Currency"]')?.previousElementSibling?.querySelector('.level-warning')?.title.startsWith('6 potions at this level'), 'the potion warning')
    for (const d of draughts) await js(id => window.api.entity.delete('treasure', id), d.id)
    await until(() => !document.querySelector('.rewards-bar[aria-label="Currency"]')?.previousElementSibling?.querySelector('.level-warning'), 'the potion warning gone')
    // RC rolls: ten rolled treasures become the slots; the DMG-slotted treasure stays at the level, outside them.
    await setInput('.rewards-level select[aria-label="Budget"]', 'rc')
    await until(() => [...document.querySelectorAll('.rewards-level button')].some(b => b.textContent.trim() === 'Roll'), 'the Roll button')
    // A party of one rolls at -8 (RC p. 299), so a level can come up empty (about 1 in 14): every die rolls its highest here,
    // a natural 20 on each line: 5d6 x 10 gp, three 100 gp gems, two 250 gp art objects, and a rare item of level 1d4 + 4 = 8.
    await js(() => { window.__random = Math.random; Math.random = () => 0.999 })
    await js(() => [...document.querySelectorAll('.rewards-level button')].find(b => b.textContent.trim() === 'Roll').click())
    await until(() => document.querySelectorAll('.treasure-slot[data-slot^="rc:"]').length > 0, 'the rolled slots')
    const plan = await js(() => window.api.entity.get('level', '4'))
    await js(() => { Math.random = window.__random })
    if (plan?.treasure?.mode !== 'rc' || plan.treasure.rolled?.length !== 20 || plan.treasure.rolled.some(s => s.kind === 'item' ? s.itemLevel !== 8 || s.rarity !== 'rare' : s.gp !== 5 * 6 * 10 + 3 * 100 + 2 * 250)) throw new Error('The rolled plan was not saved: ' + JSON.stringify(plan))
    // Seven from before the roll and the quest's reward (at this level, outside the slots).
    if (await js(() => document.querySelectorAll('.treasure-others .treasure-row').length) !== 8) throw new Error('The DMG-slotted treasure is not listed outside the rolled slots')
    await sleep(300)
    await screenshot('out/treasure-rc.png')

    // ── Encounter editor: rows preview as adjusted kit monsters ──
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().endsWith('Encounters')).click())
    await until(() => [...document.querySelectorAll('*')].some(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Fight'), 'the encounter list')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Fight').click())
    await until(() => document.body.innerText.includes('Smoke Captain') && document.body.innerText.includes('Moss Troll'), 'the encounter rows')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Captain').click())
    await until(() => document.body.innerText.includes('Level 6 Elite Soldier'), 'the row preview')
    const preview = await js(() => document.body.innerText)
    for (const text of ['Drillmaster', 'Sweeping Cut', 'Level 6']) if (!preview.includes(text)) throw new Error(`Row preview is missing "${text}"`)
    await screenshot('out/combat-encounter-preview.png')
    // Treasure isn't in the encounter's list: the Items tab shows it in the list's place (treasure mode).
    if (await js(() => !!document.querySelector('.encounter-body .treasure-section'))) throw new Error('The encounter body still lists treasure')
    if (await js(() => !!document.querySelector('.encounter-treasure-button'))) throw new Error('The footer still has a Treasure button')
    // A skill challenge in the fight, from the Skill challenges tab: one line like a creature row, its statblock on the
    // right. At complexity 3 mid-combat it draws a warning (DMG2, In-Combat Challenges); at 1 it doesn't.
    const braziers = { id: 'braziers', createdAt: now, updatedAt: now, content: { id: 'braziers', name: 'Douse the braziers', level: null, complexity: 3, setup: 'The braziers feed the captain.', primarySkills: [{ skill: 'athletics', dc: 'moderate', text: 'Tip a brazier over.' }], secondarySkills: [], success: 'The fire dies.', failure: 'The room fills with smoke.', flavor: '', sources: [], provenance: { origin: 'human', at: now } } }
    await js(r => window.api.entity.save('challenge', r), braziers)
    await js(() => [...document.querySelectorAll('.encounter-selector-tabs button')].find(b => b.textContent === 'Skill challenges').click())
    await setInput('.encounter-selector-challenges input[aria-label="Search skill challenges"]', 'Douse')
    await until(() => document.querySelectorAll('.encounter-selector-challenges .record-row').length === 1, 'the skill challenge search')
    await js(() => document.querySelector('.encounter-selector-challenges .record-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => document.querySelector('.encounter-challenge-row')?.textContent.includes('Douse the braziers'), 'the added skill challenge row')
    await until(() => !!document.querySelector('.encounter-challenge-row .level-warning'), 'the complexity warning')
    await js(() => document.querySelector('.encounter-challenge-row').click())
    // The statblock shows its DCs at the encounter's level (the party's 4: moderate DC 14, RC p. 126).
    await until(() => document.querySelector('.challenge-statblock')?.textContent.includes('Athletics (DC 14, moderate)'), 'the skill challenge statblock')
    if (await js(() => document.querySelector('.encounter-challenge-row').textContent.includes('DC'))) throw new Error('The challenge row shows its DCs')
    await js(r => window.api.entity.save('challenge', { ...r, content: { ...r.content, complexity: 1 } }), braziers)
    await until(() => !document.querySelector('.encounter-challenge-row .level-warning'), 'no warning at complexity 1')
    await js(() => [...document.querySelectorAll('.encounter-selector-tabs button')].find(b => b.textContent === 'Monsters').click())
    // The builder only builds: no success/failure counter and no Done box here.
    if (await js(() => !!document.querySelector('.encounter-challenge .challenge-counter') || !!document.querySelector('.encounter-done'))) throw new Error('The encounter builder shows running state')
    // Traps and items come from the selector tabs under the encounter: click previews, double click adds.
    const tab = name => js(n => [...document.querySelectorAll('.encounter-selector-tabs button')].find(b => b.textContent === n).click(), name)
    const dblclick = sel => js(s => document.querySelector(s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), sel)
    await tab('Traps')
    await until(() => document.querySelectorAll('.encounter-selector-traps .record-row').length > 0, 'the Traps tab')
    await setInput('.encounter-selector-traps input[aria-label="Search traps"]', 'Snare')
    await until(() => document.querySelectorAll('.encounter-selector-traps .record-row').length === 1, 'the trap search')
    await js(() => document.querySelector('.encounter-selector-traps .record-row').click())
    await until(() => [...document.querySelectorAll('.stat-block-4e .sb-name')].some(n => n.textContent.includes('Snare Line')), 'the picked trap preview')
    await dblclick('.encounter-selector-traps .record-row')
    // A trap row behaves like a creature row: its name is text, renamed by double click; selected, Delete removes it.
    await until(() => [...document.querySelectorAll('.encounter-trap-row .row-name')].some(n => n.textContent.trim() === 'Snare Line'), 'the added trap row')
    if (await js(() => !!document.querySelector('.encounter-trap-row input:not([type="number"])'))) throw new Error('A trap row has an always-editable name')
    if (!(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).traps.some(t => t.compendiumId === 'trap9005')) throw new Error('The trap from the Traps tab was not saved')
    await js(() => [...document.querySelectorAll('.encounter-trap-row .row-name')].find(n => n.textContent.trim() === 'Snare Line').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.encounter-trap-row .row-name input'), 'the trap rename field')
    await js(() => { const i = document.querySelector('.encounter-trap-row .row-name input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Tripwire'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).traps.some(t => t.overrideName === 'Tripwire'); i++) await sleep(100)
    if (!(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).traps.some(t => t.compendiumId === 'trap9005' && t.overrideName === 'Tripwire')) throw new Error('Renaming the trap row did not save')
    await js(() => [...document.querySelectorAll('.encounter-trap-row')].find(r => r.querySelector('.row-name').textContent.trim() === 'Tripwire').click())
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    await until(() => ![...document.querySelectorAll('.encounter-trap-row .row-name')].some(n => n.textContent.trim() === 'Tripwire'), 'the trap row removed with Delete')
    // Treasure mode is the Items tab: the encounter's treasure in place of its list, the Items table in the tabs' list's place.
    if (!(await js(() => [...document.querySelectorAll('.encounter-selector-tabs button')].some(b => b.textContent === 'Items')))) throw new Error('Items is not a selector tab')
    const cardHeight = () => js(() => Math.round(document.querySelector('.encounter-body').closest('.stat-block-4e').getBoundingClientRect().height))
    const listModeHeight = await cardHeight()
    const listTableTop = await js(() => Math.round(document.querySelector('.encounter-selectors > :last-child').getBoundingClientRect().top))
    await tab('Items')
    // The encounter's treasure takes its list's place; the Items table takes the tabs' place, at their full height.
    const tableTop = () => js(() => Math.round(document.querySelector('.encounter-selectors > :last-child').getBoundingClientRect().top))
    await until(() => !!document.querySelector('.encounter-body .encounter-treasure-list') && !document.querySelector('.encounter-creatures') && !!document.querySelector('.encounter-selector-items') && document.querySelector('.encounter-selector-tabs [aria-selected="true"]')?.textContent === 'Items', 'treasure mode on the Items tab')
    if (await cardHeight() !== listModeHeight) throw new Error('The encounter card resized in treasure mode: ' + listModeHeight + ' -> ' + await cardHeight())
    if (await tableTop() !== listTableTop) throw new Error('The table below moved in treasure mode: ' + listTableTop + ' -> ' + await tableTop())
    await setInput('.encounter-selector-items input[aria-label="Search items"]', 'Lantern')
    await until(() => document.querySelectorAll('.encounter-selector-items .record-row').length === 1, 'the item search')
    await dblclick('.encounter-selector-items .record-row')
    await until(() => document.querySelector('.encounter-treasure-list .treasure-row')?.textContent.includes('Lantern of Paths'), 'the item added as the encounter\'s treasure')
    // The level's treasure meter covers the difficulty bar: magic items and currency, this encounter's part apart (its level 4
    // Lantern counts as currency at level 4), and
    // the even-spread guide explained (not a rule) in the bar's tooltip.
    const treasureMeter = await js(() => {
      const m = document.querySelector('.encounter-treasure-meter')
      return m && { bars: [...m.querySelectorAll('.rewards-bar')].map(b => b.getAttribute('aria-label')), title: m.querySelector('.rewards-bar[aria-label="Currency"]').title, hidden: getComputedStyle(m.previousElementSibling).visibility }
    })
    if (!treasureMeter || JSON.stringify(treasureMeter.bars) !== JSON.stringify(['Magic items', 'Currency']) || treasureMeter.hidden !== 'hidden') throw new Error('Treasure meter wrong: ' + JSON.stringify(treasureMeter))
    if (!/840 gp in this encounter/.test(treasureMeter.title) || !/Even spread/.test(treasureMeter.title) || !/RC p\. 298/.test(treasureMeter.title)) throw new Error('Treasure meter tooltip wrong: ' + treasureMeter.title)
    // Its rows have no found checkbox (it's granted when the encounter ends) and no place picker.
    if (await js(() => !!document.querySelector('.encounter-treasure-list .treasure-row input[aria-label="Found"]'))) throw new Error('The encounter\'s treasure rows have found checkboxes')
    if (await js(() => !!document.querySelector('.encounter-treasure-list select'))) throw new Error('The encounter\'s treasure rows offer a place')
    // The treasure list is the creature list's table: a column header, striped rows, no heading of its own. + Money
    // (beside Done) adds a money row, described by double click like a creature's rename.
    const tlist = await js(() => ({ header: [...document.querySelectorAll('.encounter-treasure-list > div:first-child span')].map(s => s.textContent).filter(Boolean), striped: !!document.querySelector('.encounter-treasure-list .striped-rows .treasure-row'), heading: !!document.querySelector('.encounter-treasure-list .sb-label') }))
    if (JSON.stringify(tlist.header) !== JSON.stringify(['Name', 'Lvl', 'Kind', 'gp']) || !tlist.striped || tlist.heading) throw new Error('Treasure list is not the creature list\'s table: ' + JSON.stringify(tlist))
    await js(() => [...document.querySelectorAll('.encounter-selector-items button')].find(b => b.textContent.trim() === '+ Money').click())
    await until(() => document.querySelectorAll('.encounter-treasure-list .treasure-row').length === 2, 'the money row')
    await js(() => [...document.querySelectorAll('.encounter-treasure-list .treasure-row .row-name')].find(n => n.textContent.trim() === 'Money').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.encounter-treasure-list .row-name input'), 'the money rename field')
    await js(() => { const i = document.querySelector('.encounter-treasure-list .row-name input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'a jade frog'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && !(await treasures()).some(t => t.encounterId === 'smoke-fight' && t.money?.text === 'a jade frog'); i++) await sleep(100)
    const frog = (await treasures()).find(t => t.encounterId === 'smoke-fight' && t.money?.text === 'a jade frog')
    if (!frog) throw new Error('Describing the money row did not save')
    await js(id => window.api.entity.delete('treasure', id), frog.id)
    await until(() => document.querySelectorAll('.encounter-treasure-list .treasure-row').length === 1, 'the money row gone')
    await sleep(300)
    await screenshot('out/combat-encounter-treasure.png')
    const encTreasure = (await treasures()).find(t => t.encounterId === 'smoke-fight' && t.item?.compendiumId === 'wondrous9001')
    if (!encTreasure || encTreasure.level !== 4) throw new Error('The item from treasure mode was not saved as the encounter\'s treasure')
    await js(id => window.api.entity.delete('treasure', id), encTreasure.id)
    // Another tab leaves treasure mode: the encounter's list is back.
    await tab('Traps')
    await until(() => !document.querySelector('.encounter-treasure-list') && !!document.querySelector('.encounter-creatures'), 'the encounter list again')
    await sleep(300)
    await screenshot('out/encounter-selectors.png')
    await tab('Monsters')
    // The encounter template is one of the Monsters search's filters (no row of its own, no "Freeform"); its slots show
    // under the filters, and it's saved on the encounter. The header carries the XP total and its target.
    if (await js(() => [...document.querySelectorAll('.encounter-body ~ * option, .stat-block-4e > .sb-row option')].some(o => o.textContent === 'Freeform'))) throw new Error('The old template row is still there')
    if (!(await js(() => /^[\d,]+ \/ [\d,]+ XP$/.test([...document.querySelectorAll('.sb-subheader span')].map(s => s.textContent.trim()).find(t => / XP$/.test(t)) ?? '')))) throw new Error('The header lacks the XP total and target')
    await js(() => { const s = document.querySelector('select.encounter-template'); s.value = 'Double Line'; s.dispatchEvent(new Event('change', { bubbles: true })) })
    await until(() => [...document.querySelectorAll('.stat-block-4e button')].some(b => /^\d\/3 Brute\/Soldier/.test(b.textContent.trim())), 'the template slots under the filters')
    for (let i = 0; i < 30 && (await js(() => window.api.entity.get('encounter', 'smoke-fight'))).template !== 'Double Line'; i++) await sleep(100)
    if ((await js(() => window.api.entity.get('encounter', 'smoke-fight'))).template !== 'Double Line') throw new Error('The encounter template was not saved')
    await sleep(300)
    await screenshot('out/encounter-template.png')
    // A creature's level warning comes after its name, and renaming a warned creature gives a usable field.
    const warningAfter = await js(() => { const n = [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll')); const w = n?.querySelector('span[title*="levels from party"]'); return n && w && w.getBoundingClientRect().left >= n.firstElementChild.getBoundingClientRect().right - 1 })
    if (!warningAfter) throw new Error('The level warning is not after the name')
    // The count is a stepper like the level (no number field): the knifers go 2 -> 3 -> 2.
    if (await js(() => !!document.querySelector('.encounter-creatures input[type="number"]'))) throw new Error('The encounter list still has a number field')
    const knifers = () => js(() => window.api.entity.get('encounter', 'smoke-fight')).then(e => e.creatures.find(c => c.compendiumId === 'monster9002')?.count)
    const stepKnifers = label => js(l => [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Gutter Knifer')).parentElement.parentElement.querySelector(`button[aria-label="${l}"]`).click(), label)
    await stepKnifers('One more')
    for (let i = 0; i < 30 && (await knifers()) !== 3; i++) await sleep(100)
    if ((await knifers()) !== 3) throw new Error('One more did not raise the count')
    await stepKnifers('One fewer')
    for (let i = 0; i < 30 && (await knifers()) !== 2; i++) await sleep(100)
    if ((await knifers()) !== 2) throw new Error('One fewer did not lower the count')
    await js(() => [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => (document.querySelector('.encounter-creatures .row-name input')?.getBoundingClientRect().width ?? 0) > 60, 'a usable rename field on a warned creature')
    await js(() => document.querySelector('.encounter-creatures .row-name input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.encounter-creatures .row-name input'), 'the rename cancelled')
    await js(() => { const s = document.querySelector('select.encounter-template'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })) })
    for (let i = 0; i < 30 && (await js(() => window.api.entity.get('encounter', 'smoke-fight'))).template; i++) await sleep(100)
    // The party it's planned for is an underlined dropdown of its level variants (no number fields, no variant tabs),
    // ending in Add variant…, which opens the form for another party.
    const variantOptions = () => js(() => [...(document.querySelector('select.encounter-variant')?.options ?? [])].map(o => o.textContent).join())
    if (await variantOptions() !== 'Party of 1 at level 4,Add variant…') throw new Error('The party dropdown is wrong: ' + await variantOptions())
    if (await js(() => !!document.querySelector('input[aria-label="Planned for party level"], input[aria-label="Planned party size"], button[aria-label="New level variant"]'))) throw new Error('The builder still has party fields or the variant button')
    const targetOf = () => js(() => document.querySelector('.encounter-body')?.parentElement.textContent.match(/([\d,]+) \/ ([\d,]+) XP/)?.[2])
    // A level variant: a copy two levels up, each creature row's level adjustment shifted by 2, in one group with the original.
    await setInput('select.encounter-variant', '__add-variant')
    await until(() => !!document.querySelector('.encounter-variants input[aria-label="Variant level"]'), 'the variant form')
    if (await js(() => document.querySelector('select.encounter-variant').value) !== 'smoke-fight') throw new Error('Add variant… stayed picked in the dropdown')
    await setInput('.encounter-variants input[aria-label="Variant level"]', '6')
    await js(() => [...document.querySelectorAll('.encounter-variants button')].find(b => b.textContent.trim() === 'Create').click())
    await until(() => document.querySelector('select.encounter-variant')?.value !== 'smoke-fight' && [...(document.querySelector('select.encounter-variant')?.options ?? [])].map(o => o.textContent).join() === 'Party of 1 at level 4,Party of 1 at level 6,Add variant…', 'the new variant, open, in the dropdown')
    const fights = (await js(() => window.api.entity.list('encounter'))).filter(e => e.variantGroup === 'smoke-fight')
    const original = fights.find(e => e.id === 'smoke-fight'), variant = fights.find(e => e.id !== 'smoke-fight')
    if (fights.length !== 2 || original.level !== 4 || variant.level !== 6 || variant.creatures.some((c, i) => (c.levelAdjust ?? 0) !== (original.creatures[i].levelAdjust ?? 0) + 2))
      throw new Error('The level variant was not made: ' + JSON.stringify(fights.map(e => ({ id: e.id, level: e.level, rows: e.creatures.map(c => c.levelAdjust) }))))
    if (variant.locationId !== 'vault') throw new Error('The variant is not at the location')
    // Its level sets its budget; the party's level shows beside it when they differ.
    await until(() => document.querySelector('.encounter-level-note')?.textContent === '(the party is level 4)', 'the party level note')
    await sleep(300)
    await screenshot('out/encounter-variant.png')
    // The party size is part of the frame too: a variant for six PCs at the same level has six times the budget.
    const targetOne = await targetOf()
    await setInput('select.encounter-variant', '__add-variant')
    await until(() => !!document.querySelector('.encounter-variants input[aria-label="Variant party size"]'), 'the variant form again')
    await setInput('.encounter-variants input[aria-label="Variant party size"]', '6')
    await js(() => [...document.querySelectorAll('.encounter-variants button')].find(b => b.textContent.trim() === 'Create').click())
    await until(() => document.querySelector('.encounter-level-note')?.textContent === '(the party is 1 PC at level 4)', 'the six-PC variant and its note')
    const targetSix = await targetOf()
    if (Number(targetSix.replace(/,/g, '')) !== 6 * Number(targetOne.replace(/,/g, ''))) throw new Error(`The target XP is not for six PCs: ${targetOne} -> ${targetSix}`)
    const six = (await js(() => window.api.entity.list('encounter'))).find(e => e.variantGroup === 'smoke-fight' && e.partySize === 6)
    if (!six || six.level !== 6) throw new Error('The six-PC variant was not made: ' + JSON.stringify(six))
    await js(id => window.api.entity.delete('encounter', id), six.id)
    // Picking a variant in the dropdown opens it.
    await setInput('select.encounter-variant', 'smoke-fight')
    await until(() => document.querySelector('select.encounter-variant')?.value === 'smoke-fight' && !document.querySelector('.encounter-level-note'), 'the original, picked in the dropdown')
    // The location shows the variant for the party's level; the party it's planned for is a dropdown of its variants,
    // and the one picked is what shows and what the pencil (and Start Combat) opens.
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Locations')).click())
    await until(() => [...document.querySelectorAll('*')].some(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Vault'), 'the location list')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Vault').click())
    await until(() => [...(document.querySelector('.location-encounter select.location-encounter-variant')?.options ?? [])].map(o => o.textContent).join() === 'Party of 1 at level 4,Party of 1 at level 6', 'the variant dropdown')
    if (await js(() => document.querySelector('.location-encounter-variant').value) !== 'smoke-fight') throw new Error('The location does not show the variant for the party\'s level')
    if (await js(() => !!document.querySelector('.location-encounter [role="tablist"]'))) throw new Error('The location still shows variant tabs')
    await setInput('.location-encounter-variant', variant.id)
    await until(id => document.querySelector('.location-encounter-variant').value === id && document.querySelector('.location-encounter-difficulty')?.textContent === 'Deadly', 'the level 6 variant shown', variant.id)
    await sleep(300)
    await screenshot('out/location-variant.png')
    await js(() => document.querySelector('.location-encounter-open').click())
    await until(id => document.querySelector('select.encounter-variant')?.value === id, 'the picked variant in the builder', variant.id)
    // The Encounters list shows the group once, with a tab per level.
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Encounters')).click())
    await until(() => [...document.querySelectorAll('.encounter-variant-chips button')].map(b => b.textContent).join() === 'L4,L6', 'the grouped encounter row')
    await js(id => window.api.entity.delete('encounter', id), variant.id)
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Fight').click())
    await until(() => document.querySelector('select.encounter-variant')?.options.length === 2, 'the original without its variant')

    // Traps: rows with XP in the encounter's list, and a trap row previews the trap stat block.
    // The location's Swinging Blade shows as a read-only row; the other two location traps are the encounter's own.
    await until(() => document.querySelectorAll('.encounter-trap-row').length === 3, 'the trap rows')
    // Trap and skill challenge rows sit in the creature list on its columns (no headings of their own).
    const listed = await js(() => [...document.querySelectorAll('.encounter-creatures > *')].map(r => r.className.split(' ')[0] || 'creature'))
    if (listed.filter(c => c === 'encounter-trap-row').length !== 3 || listed[listed.length - 1] !== 'encounter-challenge-row' || listed.indexOf('encounter-trap-row') < 1) throw new Error('The encounter list order is wrong: ' + JSON.stringify(listed))
    if (await js(() => /Traps and hazards|Skill challenges\n/.test(document.querySelector('.encounter-body').innerText))) throw new Error('The encounter body still has trap or skill challenge headings')
    const trapCols = await js(() => [...document.querySelectorAll('.encounter-trap-row')].map(r => [...r.firstElementChild.children].map(c => c.innerText.trim())))
    if (!trapCols.some(c => c[3] === '175' && c[5] === '175') || !trapCols.some(c => c[3] === '200') || !trapCols.some(c => /Swinging Blade[\s\S]*from Smoke Vault/.test(c[0]) && c[5] === '250')) throw new Error('Trap rows wrong: ' + JSON.stringify(trapCols))
    const challengeCols = await js(() => [...document.querySelector('.encounter-challenge-row').firstElementChild.children].map(c => c.innerText.trim()))
    if (challengeCols[2] !== 'Challenge' || challengeCols[4] !== '1' || challengeCols[5] !== '175') throw new Error('Skill challenge row wrong: ' + JSON.stringify(challengeCols))
    // Like a creature row, a skill challenge row renames by double click (for this encounter only).
    await js(() => document.querySelector('.encounter-challenge-row .row-name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.encounter-challenge-row .row-name input'), 'the challenge rename field')
    await js(() => { const i = document.querySelector('.encounter-challenge-row .row-name input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Smother the braziers'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).challenges?.some(r => r.overrideName === 'Smother the braziers'); i++) await sleep(100)
    if (!(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).challenges?.some(r => r.overrideName === 'Smother the braziers')) throw new Error('Renaming the skill challenge row did not save')
    const xpText = await js(() => (document.body.innerText.match(/[\d,]+( \/ [\d,]+)? XP/g) ?? []).join(' '))
    // Creatures 950 + dire rat 100; traps 175 + 200 + Swinging Blade 250; the skill challenge 175 (complexity 1, level 4).
    if (!/\b1,?850( \/ [\d,]+)? XP/.test(xpText)) throw new Error('Encounter XP does not include every trap and its skill challenge: ' + xpText)
    // The encounter lists the diseases its creatures can expose a target to.
    await until(() => document.querySelector('.encounter-diseases')?.innerText.includes('Mire Fever'), 'the encounter diseases')
    if (!(await js(() => document.querySelector('.encounter-diseases').innerText.includes('from Mire Rat')))) throw new Error('Disease source missing')
    await js(() => document.querySelectorAll('.encounter-trap-row')[1].click())
    await until(() => document.body.innerText.includes('Leg Breaker Trap') && document.body.innerText.includes('Countermeasures'), 'the trap preview')

    // ── Start combat: main adds the rows as kit combatants ──
    // Start Combat is an icon after the encounter's name, beside the background's (no footer bar).
    if (!(await js(() => !!document.querySelector('.stat-block-4e .sb-header .sb-header-actions .encounter-start.sb-icon-btn') && !!document.querySelector('.sb-header-actions .encounter-background')))) throw new Error('The builder header has no Start Combat and background icons')
    if (await js(() => [...document.querySelectorAll('button')].some(b => /Start Combat|Add background/.test(b.textContent)))) throw new Error('The builder still has its footer buttons')
    await js(() => document.querySelector('.encounter-start').click())
    let state
    // Eight from the encounter and its location, plus the active PC that initiative entry adds.
    for (let i = 0; i < 80 && !(state && Object.keys(state.combatants).length === 9); i++) { await sleep(100); state = await js(() => window.api.combat.setInitiativeFocus(null)).catch(() => null) }
    const combatants = Object.values(state.combatants)
    if (combatants.length !== 9) throw new Error('Expected 9 combatants, got ' + combatants.map(c => c.name).join(', '))
    const byName = name => combatants.filter(c => c.name === name)
    const cap = byName('Smoke Captain')[0], troll = byName('Moss Troll')[0], goblins = byName('Gutter Knifer')
    if (!cap || !troll || goblins.length !== 2) throw new Error('Missing combatants: ' + combatants.map(c => c.name).join(', '))
    if (combatants.some(c => !c.isPC && (!['creature', 'trap'].includes(c.kind) || !c.content) || 'statBlock' in c)) throw new Error('Combatants are not kit content')
    if (cap.content.rank !== 'elite' || cap.content.level !== 6 || cap.hp !== cap.content.hp) throw new Error('Captain adjustments missing: ' + JSON.stringify([cap.content.rank, cap.content.level, cap.hp]))
    if (troll.content.regeneration?.value !== 5 || JSON.stringify(troll.content.regeneration.suppressedBy) !== '["fire","acid"]') throw new Error('Troll regeneration wrong: ' + JSON.stringify(troll.content.regeneration))
    if (goblins.some(g => g.hp !== 1 || g.content.rank !== 'minion') || goblins[0].initiativeGroupId !== goblins[1].initiativeGroupId) throw new Error('Minions wrong')
    // Initiative in list order, captain first.
    const jets = byName('Spark Jets')[0], legBreaker = byName('Leg Breaker Trap')[0]
    if (jets?.kind !== 'trap' || !jets.hidden || jets.content.initiative !== 6) throw new Error('Spark Jets wrong: ' + JSON.stringify(jets && [jets.kind, jets.hidden, jets.content.initiative]))
    if (legBreaker?.kind !== 'trap' || legBreaker.hidden || legBreaker.content.initiative !== undefined) throw new Error('Leg Breaker Trap wrong')
    if (!(await js(() => document.querySelector('.triggered-trap-note')?.textContent.includes('Leg Breaker Trap')))) throw new Error('Initiative entry does not list the triggered trap')
    const scythe = byName('Swinging Blade')[0], rat = byName('Mire Rat')[0], heroC = combatants.find(c => c.isPC)
    if (scythe?.kind !== 'trap' || !scythe.hidden) throw new Error('The location trap did not join hidden')
    if (!heroC.conditions.some(c => c.carried && c.customName === 'Smoke Curse' && c.duration?.type === 'indefinite')) throw new Error('The hero\'s lasting effect did not join combat: ' + JSON.stringify(heroC.conditions))
    // Initiative: captain first, then the rat (whose bite carries the disease), then the rest.
    const order = [cap, rat, troll, jets, scythe, ...goblins, heroC]
    for (const [i, c] of order.entries()) await js((id, n) => window.api.combat.setInitiative(id, n), c.id, 30 - i)
    await js(() => window.api.combat.start())
    await until(() => document.body.innerText.includes('Sweeping Cut'), 'the current-turn panel')
    await sleep(500)
    await screenshot('out/combat-panel.png')
    // The encounter's skill challenge runs beside the fight: a success counts on the encounter and in the log.
    await until(() => document.querySelector('.combat-challenge')?.textContent.includes('Smother the braziers'), 'the combat skill challenge strip, under its name in this encounter')
    await js(() => [...document.querySelectorAll('.combat-challenge button')].find(b => b.textContent.startsWith('Successes')).click())
    await until(() => [...document.querySelectorAll('.combat-challenge button')].some(b => b.textContent.trim() === 'Successes 1/4'), 'the counted success')
    for (let i = 0; i < 30 && (await js(() => window.api.entity.get('encounter', 'smoke-fight'))).challenges?.[0]?.successes !== 1; i++) await sleep(100)
    if ((await js(() => window.api.entity.get('encounter', 'smoke-fight'))).challenges?.[0]?.successes !== 1) throw new Error('The combat success was not saved on the encounter: ' + JSON.stringify((await js(() => window.api.entity.get('encounter', 'smoke-fight'))).challenges))
    const panel = await js(() => document.body.innerText)
    // The template's traits appear with the creature's own powers.
    for (const text of ['Longsword', 'Sweeping Cut', 'Rally Cry']) if (!panel.includes(text)) throw new Error(`Combat panel is missing "${text}"`)
    // Pin Sweeping Cut before using it: the pinned card is live, so it shows the power as used.
    await js(() => [...document.querySelectorAll('.power-card')].find(c => c.querySelector('.pc-name')?.textContent === 'Sweeping Cut').querySelector('.pc-pin').click())
    await until(() => document.querySelector('.pinned-cards')?.innerText.includes('Sweeping Cut'), 'the pinned card')
    // Pop the pinned cards out into their own window: the same live card, drawn by this renderer.
    const before = new Set(BrowserWindow.getAllWindows())
    await js(() => document.querySelector('.pinned-cards').closest('[style*="position: fixed"]').querySelector('button[aria-label="Open in its own window"]').click())
    let popWin
    for (let i = 0; i < 50 && !popWin; i++) { await sleep(100); popWin = BrowserWindow.getAllWindows().find(w => !before.has(w)) }
    if (!popWin) throw new Error('No popout window opened')
    let popText = ''
    for (let i = 0; i < 50 && !popText.includes('Sweeping Cut'); i++) { await sleep(100); popText = await popWin.webContents.executeJavaScript('document.body.innerText').catch(() => '') }
    if (!popText.includes('Sweeping Cut')) throw new Error('The popout does not show the pinned card: ' + popText.slice(0, 300))
    if (await js(() => !!document.querySelector('.pinned-cards'))) throw new Error('The pinned cards stayed in the DM window')
    // Styles came along: the card has its header background.
    const styled = await popWin.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.power-card .pc-header')).backgroundColor`)
    if (!styled || styled === 'rgba(0, 0, 0, 0)') throw new Error('The popout has no styles')
    { const img = await popWin.webContents.capturePage().catch(() => null); console.error('popout capture', img?.getSize()); if (img && !img.isEmpty()) writeFileSync(join(process.cwd(), 'out/popout-pinned.png'), img.toPNG()) }
    // Closing the window puts the pinned cards back in the app.
    popWin.close()
    await until(() => !!document.querySelector('.pinned-cards'), 'the pinned cards back in the DM window')

    // The rat's turn: the disease named in its Bite applies like a condition: click the name, then the PC.
    await js(() => window.api.combat.endTurn())
    await until(() => !!document.querySelector('.disease-chip') && [...document.querySelectorAll('span[title^="Click, then a PC"]')].some(s => s.textContent.includes('mire fever')), 'the highlighted disease name')
    await js(() => [...document.querySelectorAll('span[title^="Click, then a PC"]')].find(s => s.textContent.includes('mire fever')).click())
    await until(() => document.body.innerText.includes('Click a PC to expose to Mire Fever'), 'the expose banner')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Hero').click())
    let heroRecord
    const heroDiseases = r => (r?.conditions ?? []).filter(c => c.kind === 'disease')
    for (let i = 0; i < 30 && !heroDiseases(heroRecord).length; i++) { await sleep(100); heroRecord = await js(() => window.api.entity.get('player-character', 'hero')) }
    if (heroDiseases(heroRecord).length !== 1 || heroDiseases(heroRecord)[0].stage !== 'exposed' || !heroDiseases(heroRecord)[0].compendiumId) throw new Error('Expose did not track the disease: ' + JSON.stringify(heroRecord?.conditions))
    await screenshot('out/combat-disease.png')

    // The hero's imported sheet: defenses in its initiative row, the sheet in its panel.
    if (!(await js(() => document.body.innerText.includes('AC 20 F 18 R 13 W 14')))) throw new Error('The hero row does not show its defenses')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Hero').click())
    await until(() => document.body.innerText.includes('Level 4 Dwarf Fighter') && document.body.innerText.includes('Passive Perception 13, Insight 11'), 'the hero sheet in its panel')
    await screenshot('out/combat-pc-sheet.png')

    // A used recharge power prompts a roll at the start of the captain's next turn (combat entry order).
    const sweepIndex = cap.content.traits.length + cap.content.auras.length + cap.content.powers.findIndex(p => p.name === 'Sweeping Cut')
    await js((id, i) => window.api.combat.usePower(id, i), cap.id, sweepIndex)
    await until(() => document.querySelector('.pinned-cards')?.innerText.includes('Rch 5+ · USED'), 'the live pinned card showing the use')
    const current = () => js(() => window.api.combat.setInitiativeFocus(null))
    let recharge
    for (let step = 0; step < 12 && !recharge; step++) {
      state = await current()
      recharge = state.turnItems.find(t => t.kind === 'recharge')
      if (recharge) break
      // Resolve any other stepper item (saves, regeneration) as a success; otherwise end the turn.
      const open = state.turnItems.findIndex(t => t.result === undefined)
      if ((state.turnPhase === 'end-of-turn' || state.turnPhase === 'start-of-turn') && open >= 0) await js(n => window.api.combat.resolveItem(n, true), open)
      else await js(() => window.api.combat.endTurn())
      await sleep(100)
    }
    if (!recharge || recharge.dc !== 5 || !recharge.label.includes('Sweeping Cut')) throw new Error('No recharge prompt: ' + JSON.stringify(state.turnItems))

    // The triggered trap sits outside the order: Trigger shows its stat block, Disable stops it.
    if (state.initiativeOrder.includes(legBreaker.id)) throw new Error('A triggered trap is in the initiative order')
    await js(() => [...document.querySelectorAll('.triggered-trap button')].find(b => b.textContent === 'Trigger').click())
    await until(() => document.body.innerText.includes('Countermeasures') && document.body.innerText.includes('Leg Breaker Trap'), 'the triggered trap panel')
    await sleep(300)
    await screenshot('out/combat-trap.png')
    // Click-to-apply from effect clauses: "slowed and weakened (save ends both)" highlights as one group,
    // and one click applies both, ended by one save.
    const groupSpans = () => js(() => [...document.querySelectorAll('.power-card .pc-apply')].filter(s => s.title.startsWith('Click to apply Slowed and Weakened (save ends both)')).map(s => s.textContent))
    if (JSON.stringify(await groupSpans()) !== JSON.stringify(['slowed', 'weakened (save ends both)'])) throw new Error('The save group spans: ' + JSON.stringify(await groupSpans()))
    await js(() => [...document.querySelectorAll('.power-card .pc-apply')].find(s => s.textContent === 'slowed').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
    await until(() => document.querySelectorAll('.power-card .pc-apply-hover').length === 2, 'the save group lit up together')
    await screenshot('out/combat-save-group.png')
    await js(() => [...document.querySelectorAll('.power-card .pc-apply')].find(s => s.textContent === 'slowed').click())
    await until(() => document.body.innerText.includes('Click a target to apply condition'), 'the apply banner')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Hero').click())
    let grouped = []
    for (let i = 0; i < 30 && grouped.length < 2; i++) { await sleep(100); grouped = (await current()).combatants[heroC.id].conditions.filter(c => c.conditionId === 'slowed' || c.conditionId === 'weakened') }
    if (grouped.length !== 2 || !grouped[0].saveGroup || grouped[0].saveGroup !== grouped[1].saveGroup || grouped.some(c => c.duration?.type !== 'save-ends' || c.sourceId !== legBreaker.id))
      throw new Error('The save group did not apply together: ' + JSON.stringify(grouped))
    for (const c of grouped) await js((id, cid) => window.api.combat.removeCondition(id, cid), heroC.id, c.conditionId)
    await js(() => [...document.querySelectorAll('.triggered-trap button')].find(b => b.textContent === 'Disable').click())
    await until(() => [...document.querySelectorAll('.triggered-trap button')].some(b => b.textContent === 'Re-arm'), 'the disabled trap')
    state = await current()
    if (!state.combatants[legBreaker.id].dead) throw new Error('Disable did not mark the trap')

    // Countermeasures (from the content repo's clauses): the panel lists each with its checks, action, and
    // attackable part; the strip has their actions; a skill challenge's last success disables the trap.
    const cmText = await js(() => document.querySelector('.trap-countermeasures')?.innerText ?? '')
    if (!cmText.includes('Thievery DC 17') || !cmText.includes('Standard Action') || !cmText.includes('AC 10, Fort 10, Ref 10, Will 10; HP 20')) throw new Error('Countermeasures panel wrong: ' + cmText)
    if (await js(() => [...document.querySelectorAll('.stat-block-4e, .power-card')].some(e => e.querySelector('.pc-name, .pc-title')?.textContent === 'Countermeasures'))) throw new Error('Countermeasures also drawn as a text card')
    await js(() => [...document.querySelectorAll('.triggered-trap button')].find(b => b.textContent === 'Re-arm').click())
    await until(() => !!document.querySelector('.trap-countermeasures-compact'), 'the strip countermeasure actions')
    const stripActions = await js(() => [...document.querySelectorAll('.trap-countermeasures-compact button')].map(b => b.textContent.trim()))
    const stripRows = await js(() => [...document.querySelectorAll('.trap-countermeasures-compact > div')].map(r => r.innerText.replace(/\s+/g, ' ').trim()))
    if (JSON.stringify(stripRows) !== JSON.stringify(['Thievery DC 17 Disable', 'AC 10, Fort 10, Ref 10, Will 10; HP 20 Destroy', 'Dungeoneering DC 17 Successes 0/3 Failures 0/2'])) throw new Error('Strip countermeasure rows: ' + JSON.stringify(stripRows))
    if (JSON.stringify(stripActions) !== JSON.stringify(['Disable', 'Destroy', 'Successes 0/3', 'Failures 0/2'])) throw new Error('Strip countermeasure actions: ' + JSON.stringify(stripActions))
    await sleep(500)
    await screenshot('out/combat-trap-countermeasures.png')
    for (let n = 1; n <= 3; n++) {
      await js(() => [...document.querySelectorAll('.trap-countermeasures-compact button')].find(b => b.textContent.startsWith('Successes')).click())
      if (n < 3) await until(k => [...document.querySelectorAll('.trap-countermeasures-compact button')].some(b => b.textContent.trim() === `Successes ${k}/3`), 'success ' + n, n)
    }
    await until(() => [...document.querySelectorAll('.triggered-trap button')].some(b => b.textContent === 'Re-arm'), 'the skill challenge disabling the trap')
    state = await current()
    if (!state.combatants[legBreaker.id].dead || state.combatants[legBreaker.id].countermeasures?.['2/0']?.successes !== 3) throw new Error('Skill challenge state: ' + JSON.stringify(state.combatants[legBreaker.id].countermeasures))
    await js(() => document.querySelector('button[aria-label="Combat log"]').click())
    await until(() => document.body.innerText.includes('Leg Breaker Trap is disabled (Dungeoneering DC 17)') && document.body.innerText.includes('Dungeoneering DC 17 succeeded (3/3)'), 'the countermeasure in the combat log')
    await js(() => document.querySelector('button[aria-label="Combat log"]').click())

    // ── Home board: the hero's lasting conditions, with this encounter's on top; the disease opens the conditions dialog,
    // the hero contracts it, then a failed Endurance check worsens it ──
    await js(id => window.api.combat.addCondition(id, { conditionId: 'dazed', duration: { type: 'save-ends' } }), heroC.id)
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().endsWith('Home')).click())
    await until(() => !!document.querySelector('.home-party .home-pc-disease'), 'the disease on the party row')
    if (!(await js(() => [...document.querySelectorAll('.home-party .home-pc-effect')].map(b => b.textContent).join() === 'Smoke Curse'))) throw new Error('The lasting effect is not on the party row once')
    if (!(await js(() => !!document.querySelector('.home-party .home-pc-conditions span[title="Dazed: this encounter only"]')))) throw new Error('The encounter\'s condition is not on the party row')
    await js(() => document.querySelector('.home-party .home-pc-disease').click())
    await until(() => document.querySelector('.pc-disease')?.innerText.includes('Exposed'), 'the exposed disease row')
    await js(() => [...document.querySelectorAll('.pc-disease button')].find(b => b.textContent === 'Contracted').click())
    await until(() => document.querySelector('.pc-disease')?.innerText.includes('Stage 1'), 'stage 1')
    await js(() => { const i = document.querySelector('.pc-disease input[aria-label="Endurance check result"]'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '1'); i.dispatchEvent(new Event('input', { bubbles: true })) })
    await sleep(100)
    await js(() => { const i = document.querySelector('.pc-disease input[aria-label="Endurance check result"]'); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await until(() => document.querySelector('.pc-disease')?.innerText.includes('Stage 2'), 'stage 2 after a failed check')
    heroRecord = await js(() => window.api.entity.get('player-character', 'hero'))
    if (heroDiseases(heroRecord)[0].stage !== 2) throw new Error('Stage not saved: ' + JSON.stringify(heroRecord.conditions))
    // One search adds a standard condition (or a disease, or names an effect).
    await js(() => { const i = document.querySelector('.add-condition input'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'weak'); i.dispatchEvent(new Event('input', { bubbles: true })) })
    await until(() => document.querySelector('.condition-search-results button')?.innerText.startsWith('Weakened'), 'Weakened offered first')
    await js(() => document.querySelector('.condition-search-results button').click())
    await until(() => !!document.querySelector('.pc-status'), 'the weakened row')
    heroRecord = await js(() => window.api.entity.get('player-character', 'hero'))
    if (!heroRecord.conditions.some(c => c.kind === 'condition' && c.conditionId === 'weakened')) throw new Error('Weakened not saved: ' + JSON.stringify(heroRecord.conditions))
    await screenshot('out/pc-diseases.png')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Done').click())
    await until(() => !document.querySelector('.pc-disease') && document.querySelector('.home-pc-disease')?.innerText.includes('stage 2'), 'the dialog closed, the row at stage 2')
    // The PCs page: the sheet's class in the row (no mark dropdown), its class mark in the pane.
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('PCs')).click())
    await until(() => !!document.querySelector('.pc-detail'), 'the PCs page')
    if (!(await js(() => [...document.querySelectorAll('.pc-row')].some(r => r.children[4]?.textContent === 'Dwarf' && r.children[5]?.textContent === 'Fighter' && !r.querySelector('select'))))) throw new Error('The PC table does not show the sheet\'s race and class in their columns')
    if (!(await js(() => document.querySelector('.pc-detail').innerText.includes('Combat Challenge')))) throw new Error('The PC pane does not show the sheet\'s class mark')
    if (!(await js(() => document.querySelector('.pc-detail .sb-header .pc-class-level')?.textContent.trim() === 'Dwarf Fighter 4'))) throw new Error('The PC pane header does not show race, class, and level')
    await sleep(300)
    await screenshot('out/pc-detail.png')
    if (heroRecord.sheet?.markType !== 'combat-challenge' || heroRecord.sheetFile !== 'brannoc.dnd4e') throw new Error('Import did not fill the mark or the file name')

    // Ending the combat marks its encounter done: its XP counts as earned on the Rewards page.
    if ((await js(() => window.api.entity.get('encounter', 'smoke-fight'))).done) throw new Error('The encounter was done before its combat ended')
    // End Combat offers the encounter's treasure: granting the ticked rows marks them found.
    const loot = { id: 'smoke-loot', createdAt: now, updatedAt: now, level: 4, money: { text: 'a pouch of smoky quartz', gp: 120 }, encounterId: 'smoke-fight' }
    const idol = { id: 'smoke-idol', createdAt: now, updatedAt: now, level: 4, money: { text: 'a soot idol', gp: 40 }, encounterId: 'smoke-fight' }
    for (const t of [loot, idol]) await js(r => window.api.entity.save('treasure', r), t)
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Home')).click())
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Resume'), 'the Resume button')
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Resume').click())
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'End Combat'), 'the combat view')
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'End Combat').click())
    await until(() => document.querySelectorAll('.grant-treasure-row').length === 2, 'the grant treasure dialog')
    if (await js(() => [...document.querySelectorAll('.grant-treasure-row input')].some(i => !i.checked))) throw new Error('Grant rows should start ticked')
    // The party missed the idol.
    await js(() => [...document.querySelectorAll('.grant-treasure-row')].find(r => r.textContent.includes('soot idol')).querySelector('input').click())
    await sleep(300)
    await screenshot('out/combat-grant-treasure.png')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent.trim() === 'Grant treasure').click())
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).done; i++) await sleep(100)
    if (!(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).done) throw new Error('Ending the combat did not mark its encounter done')
    const granted = await treasures()
    if (!granted.find(t => t.id === 'smoke-loot')?.found || granted.find(t => t.id === 'smoke-idol')?.found) throw new Error('Granting marked the wrong treasure found: ' + JSON.stringify(granted.filter(t => t.encounterId === 'smoke-fight').map(t => [t.id, t.found])))
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Rewards')).click())
    await until(() => [...document.querySelectorAll('.level-encounter-row')].find(r => r.textContent.includes('Smoke Fight'))?.querySelector('input[aria-label="Done"]').checked, 'the done encounter on the Rewards page')
    await sleep(500) // let the page paint before the frame is taken
    await screenshot('out/rewards-earned.png')

    const confirms = await js(() => window.__confirms)
    clearTimeout(timeout)
    console.log('COMBAT_SMOKE_OK: a Library creature resolving live in an encounter row, legacy creature converted on open, encounter row preview (template, level adjustment), the session board and level warnings, combat start in main with kit combatants (elite captain, troll regeneration, grouped minions), combat panel, recharge prompt, live pinned card, location trap stat blocks and search, rewards (an encounter planned for a level and a party size, a level variant of it (grouped in the list), a major quest with its XP and a reward treasure, ending a combat marking its encounter done (earned XP), a skill challenge on a location (a new campaign challenge following the party, edited in place, its own encounter, counted on Rewards, run to success and reset), a skill challenge in the fight (from the Skill challenges tab, one line, its statblock with DCs at the party level, complexity warning, counted in combat), the builder\'s Traps and Items tabs (preview, double click adds; treasure without a place picker), treasure added on a location, the Rewards page: the level\'s encounters and XP per PC against the next level, DMG slots for a party of one, meter, Suggest, found, RC rolls), location traps joining the encounter, encounter diseases, disease name in a power applied to a PC like a condition, the PCs library (search, sort, detail pane), PC lasting conditions (carried into combat, the encounter\'s on top on the Home board, disease stages, adding a condition), PC sheet import (row defenses, panel, PCs page), pinned cards popped out to an OS window and back, trap rows with XP and preview, hidden trap with initiative, triggered trap (Trigger, Disable), trap countermeasures from content-repo clauses (checks, action, part, strip actions, a skill challenge disabling the trap, logged), click-to-apply from effect clauses (a save ends both group highlighted and applied together); confirms: ' + confirms.length + '; screenshots out/home.png, out/pcs-levels.png, out/combat-encounter-preview.png, out/combat-panel.png, out/combat-trap.png, out/combat-trap-countermeasures.png, out/combat-save-group.png, out/location-traps.png, out/treasure-dmg.png, out/treasure-rc.png, out/combat-disease.png, out/pc-diseases.png, out/combat-pc-sheet.png, out/popout-pinned.png')
    finish(0)
  } catch (err) {
    console.error(err)
    finish(1)
  }
})
