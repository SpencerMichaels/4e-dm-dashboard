// Combat on kit content, end to end: an encounter with a templated, level-adjusted adventure creature,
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
  id: 'smoke-fight', name: '', tags: [], createdAt: now, updatedAt: now,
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
    // A key pressed with nothing focused (the window's listeners see it, as the app's and pages' keys).
    const press = (key, mods = {}) => js((k, m) => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...m })) }, key, mods)
    let frame = null
    wc.on('paint', (_e, _dirty, image) => { frame = image })
    const screenshot = async path => { frame = null; wc.invalidate(); for (let i = 0; i < 50 && !frame; i++) await sleep(100); if (frame && !frame.isEmpty()) writeFileSync(join(process.cwd(), path), frame.toPNG()) }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/combat-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).replace(/^[\s\S]*?Clear filters/, '').slice(0, 2500)) }
    // Selection is a row's background, never its text: a selected row's cells weigh what an unselected one's do (the row itself
    // a plain 400 with no other row), and its background differs.
    const selectionPlain = (rows, cell) => js((rows, cell) => {
      const rs = [...document.querySelectorAll(rows)].map(r => ({ on: r.getAttribute('aria-selected') === 'true', w: [r, ...r.querySelectorAll(cell)].map(c => getComputedStyle(c).fontWeight).join(), bg: getComputedStyle(r).backgroundColor }))
      const on = rs.find(r => r.on), off = rs.find(r => !r.on)
      return on && (off ? on.w === off.w && on.bg !== off.bg : on.w.split(',')[0] === '400') ? '' : JSON.stringify(rs)
    }, rows, cell)

    // Opens an encounter in the builder from the command palette (encounters have no list of their own).
    const openEncounter = async name => {
      await js(() => document.activeElement?.blur())
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
      await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette')
      await js(n => { const i = document.querySelector('input[placeholder="Type a command or search..."]'); i.focus(); document.execCommand('insertText', false, n) }, name)
      await until(n => [...document.querySelectorAll('[role="option"]')].some(o => o.textContent.endsWith(n + 'Encounter')), 'the encounter in the command palette', name)
      await js(n => [...document.querySelectorAll('[role="option"]')].find(o => o.textContent.endsWith(n + 'Encounter')).click(), name)
    }

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    const adventureId = await js(async () => { const c = await window.api.adventure.create('Combat smoke'); await window.api.adventure.open(c.id); return c.id })
    await sleep(800)
    // A new adventure starts with one Part at level 1, designed for five PCs: this one is for the hero alone, from level 4.
    const partId = await js(async () => { await window.api.adventure.update({ startLevel: 4, partySize: 1 }); const parts = await window.api.entity.list('part'); return parts.length === 1 && parts[0].name === '' ? parts[0].id : null })
    if (!partId) throw new Error('A new adventure does not start with one Part')
    await js((e, h) => Promise.all([window.api.entity.save('encounter', e), window.api.entity.save('player-character', h)]), encounter, hero)
    // The hero's sheet comes from a Character Builder save.
    const sheetFile = { name: 'brannoc.dnd4e', text: readFileSync(resolve(__dirname, '../../src/common/character/fixtures/brannoc.dnd4e'), 'utf8') }
    const imported = await js(f => window.api.pc.import([f], 'hero'), sheetFile)
    if (JSON.stringify(imported) !== JSON.stringify({ created: [], updated: ['Hero'], errors: [] })) throw new Error('Sheet import failed: ' + JSON.stringify(imported))
    // The captain is a creature file from before creatures became kit records: reopening the adventure converts it.
    writeFileSync(join(root, 'user', 'adventures', adventureId, 'creatures', 'captain.json'), JSON.stringify(captain))
    await js(id => window.api.adventure.open(id), adventureId)
    await sleep(500)
    const migrated = await js(() => window.api.entity.get('creature', 'captain'))
    if (!migrated?.content || migrated.content.name !== 'Smoke Captain' || migrated.statBlock || migrated.content.powers.length !== 2) throw new Error('The legacy captain was not converted: ' + JSON.stringify(migrated).slice(0, 300))
    if (!existsSync(join(root, 'user', 'adventures', adventureId, 'creatures', '_legacy-captain.json'))) throw new Error('The legacy captain was not kept')

    // A Library creature (shared by every adventure) resolves live in an encounter row, by libraryId.
    const shade = { id: 'shared-shade', createdAt: now, updatedAt: now, content: { ...migrated.content, id: 'shared-shade', name: 'Shared Shade' } }
    await js(r => window.api.entity.save('creature', r, 'library'), shade)
    const libraryRow = await js(() => window.api.combat.previewRow({ libraryId: 'shared-shade', count: 1, levelAdjust: 1 }))
    if (libraryRow?.monster.name !== 'Shared Shade' || libraryRow.monster.level !== migrated.content.level + 1) throw new Error('A Library creature does not resolve in an encounter row: ' + JSON.stringify(libraryRow?.monster.name))
    await js(r => window.api.entity.save('creature', { ...r, content: { ...r.content, name: 'Shared Shade, renamed' } }, 'library'), shade)
    if ((await js(() => window.api.combat.previewRow({ libraryId: 'shared-shade', count: 1 })))?.monster.name !== 'Shared Shade, renamed') throw new Error('A Library edit does not reach the encounter row')
    await js(() => window.api.entity.delete('creature', 'shared-shade', 'library'))

    // ── A location notes its traps as stat blocks; the search adds another ──
    // The vault is in Part 1 (level 4), so its encounter and treasure are planned at level 4.
    await js(l => window.api.entity.save('location', l), { id: 'vault', name: 'Smoke Vault', description: '', tags: [], createdAt: now, updatedAt: now, partId, traps: [{ compendiumId: 'trap41' }, { compendiumId: 'trap9002' }] })
    // A second PC without a sheet, two levels below the hero: the party level stays the hero's (the higher on a tie) and both pages flag it.
    await js(p => window.api.entity.save('player-character', p), { id: 'squire', name: 'Squire', playerName: 'Guest', level: 2, createdAt: now, updatedAt: now })
    await sleep(300)
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().endsWith('Home')).click())
    await until(() => document.querySelectorAll('.home-party .level-warning svg').length === 1, "the session board with the squire's level warning")
    if (!/levels? (below|above) the party: see Making Things Level \(DMG2 p\. 34\)$/.test(await js(() => document.querySelector('.home-party .level-warning').title))) throw new Error('The level warning does not say what to do: ' + await js(() => document.querySelector('.home-party .level-warning').title))
    if (!await js(() => document.querySelector('.home-party .sb-name').textContent === 'Party (Level 4)')) throw new Error('The party heading does not show the party level')
    if (!await js(() => document.querySelector('.home-party .sb-header').textContent.endsWith('2 Players'))) throw new Error('The party heading does not show the player count')
    await screenshot('out/home.png')
    // The session board is one page: its scroll container (the main area) never scrolls.
    if (await js(() => { const main = document.querySelector('.home-board').parentElement; return main.scrollHeight > main.clientHeight })) throw new Error('The session board scrolls')
    // Recently changed shows at most five rows per kind, and the description takes the height it leaves: Recently changed
    // still sits at the bottom of the main area.
    await js(async now => { for (let i = 0; i < 8; i++) await window.api.entity.save('location', { id: `extra-${i}`, name: `Extra ${i}`, description: '', createdAt: now, updatedAt: now }) }, new Date().toISOString())
    await until(() => [...document.querySelectorAll('.home-recent-kind')].some(k => k.textContent.includes('Extra 4')), 'the extra locations in Recently changed')
    if (await js(() => [...document.querySelectorAll('.home-recent-kind')].some(k => k.querySelectorAll('.sb-list-row').length > 5))) throw new Error('Recently changed shows more than five rows of a kind')
    if (await js(() => { const main = document.querySelector('.home-board').parentElement; const kind = document.querySelector('.home-recent-kind'); return main.getBoundingClientRect().bottom - kind.getBoundingClientRect().bottom > 48 })) throw new Error('Recently changed is not at the bottom of the page')
    if (await js(() => { const desc = document.querySelector('.home-description'), recent = document.querySelector('.home-recent'); return recent.getBoundingClientRect().top - desc.getBoundingClientRect().bottom > 48 })) throw new Error('The description does not take the height Recently changed leaves')
    for (let i = 0; i < 8; i++) await js(id => window.api.entity.delete('location', id), `extra-${i}`)
    // An adventure banner image: flush with the main area's edges, at most 180px, giving up its height before the board scrolls.
    const bannerImage = await js(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#6b4a8a'; g.fillRect(0, 0, 600, 200); return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png') })
    await js(id => window.api.adventure.update({ bannerImageId: id }), bannerImage)
    await until(() => { const b = document.querySelector('.home-banner'); return !!b && getComputedStyle(b).backgroundImage.startsWith('url(') }, 'the adventure banner')
    await sleep(200)
    await screenshot('out/home-banner.png')
    const banner = await js(() => { const main = document.querySelector('.home-board').parentElement; const m = main.getBoundingClientRect(), b = document.querySelector('.home-banner').getBoundingClientRect(); return { height: b.height, flush: [b.left - m.left, b.top - m.top, m.left + main.clientWidth - b.right].map(Math.round).join(','), scrolls: main.scrollHeight > main.clientHeight, name: document.querySelector('.home-banner h1').textContent } })
    if (banner.flush !== '0,0,0') throw new Error('The adventure banner has padding around it (left, top, right): ' + banner.flush)
    if (banner.height < 32 || banner.height > 180) throw new Error('The adventure banner is not between 32 and 180px tall: ' + banner.height)
    if (banner.scrolls) throw new Error('The session board scrolls with a banner')
    if (!banner.name) throw new Error('The adventure banner does not show the adventure name')
    // ⋯ sits right after the name; Home has no edit mode.
    if (await js(() => { const h = document.querySelector('.home-banner h1').getBoundingClientRect(), e = document.querySelector('.home-banner button[aria-label="More"]').getBoundingClientRect(); return e.left - h.right < 0 || e.left - h.right > 16 })) throw new Error('The adventure banner\'s ⋯ is not right after the name')
    if (await js(() => !!document.querySelector('.home-board button[aria-label="Edit"]'))) throw new Error('The session board still has Edit')
    // A short window: the banner shrinks (to a bar at most) rather than the board scrolling.
    const [winW, winH] = win.getContentSize()
    win.setContentSize(winW, 300)
    await until(h => document.querySelector('.home-banner').getBoundingClientRect().height < h, 'the banner shrunk', banner.height)
    await sleep(500)
    await screenshot('out/home-banner-short.png')
    if (await js(() => { const main = document.querySelector('.home-board').parentElement; return main.scrollHeight > main.clientHeight || document.querySelector('.home-banner').getBoundingClientRect().height < 32 })) throw new Error('The session board scrolls in a short window, or the banner is under 32px')
    win.setContentSize(winW, winH)
    await until(h => document.querySelector('.home-banner').getBoundingClientRect().height === h, 'the banner back at full height', banner.height)
    // The adventure's description, left of the party (which sits at the right): double click edits it in place, which
    // moves nothing (the banner, ⋯ and the party stay where they were).
    if (await js(() => document.querySelector('.home-description .location-description-empty')?.textContent) !== 'No description') throw new Error('An empty adventure description does not say so')
    if (await js(() => { const main = document.querySelector('.home-board').parentElement, party = document.querySelector('.home-party'), d = document.querySelector('.home-description'); return Math.abs(main.getBoundingClientRect().left + main.clientWidth - party.getBoundingClientRect().right) > 30 || d.getBoundingClientRect().right > party.getBoundingClientRect().left })) throw new Error('The party is not at the right with the description beside it')
    const homeLayout = () => js(() => [document.querySelector('.home-banner'), document.querySelector('.home-banner button[aria-label="More"]'), document.querySelector('.home-description'), document.querySelector('.home-party'), document.querySelector('.home-recent')]
      .map(el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(',') }).join(' '))
    const homeBefore = await homeLayout()
    const dblclickAt = sel => js(s => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 10 })) }, sel)
    await dblclickAt('.home-description')
    await until(() => document.querySelector('.home-description .notes-prose')?.getAttribute('contenteditable') === 'true', 'the description editor')
    await sleep(200)
    if (await homeLayout() !== homeBefore) throw new Error('Editing the description moved the board: ' + homeBefore + ' -> ' + await homeLayout())
    await screenshot('out/home-description-edit.png')
    await js(() => { const p = document.querySelector('.home-description .notes-prose'); p.focus(); document.execCommand('insertText', false, 'The smoke over the city. ') })
    await until(() => window.api.adventure.list().then(cs => cs.some(c => (c.description ?? '').includes('The smoke over the city.'))), 'the description saved after a pause')
    // A click elsewhere keeps it, read only again.
    await js(() => document.querySelector('.home-party').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(() => document.querySelector('.home-description .notes-prose')?.getAttribute('contenteditable') === 'false' && document.querySelector('.home-description').textContent.includes('The smoke over the city.'), 'the description read only')
    await sleep(300)
    await screenshot('out/home-description.png')
    // A long description scrolls inside its box: the board still fits.
    await js(() => window.api.adventure.update({ description: Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}.`).join('\n\n') }))
    await until(() => document.querySelector('.home-description').textContent.includes('Paragraph 60.'), 'the long description')
    if (await js(() => { const main = document.querySelector('.home-board').parentElement, d = document.querySelector('.home-description'); return main.scrollHeight > main.clientHeight || d.scrollHeight <= d.clientHeight })) throw new Error('A long adventure description makes the board taller, or does not scroll inside its box')
    await js(() => window.api.adventure.update({ description: '' }))
    // Double click the name to rename the adventure.
    await dblclickAt('.home-banner h1 span')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Adventure name', 'the adventure name being edited')
    const adventureName = await js(() => document.activeElement.textContent)
    await js(() => { const el = document.activeElement; document.execCommand('insertText', false, 'Renamed Adventure'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    await until(() => window.api.adventure.list().then(cs => cs.some(c => c.name === 'Renamed Adventure')), 'the adventure renamed')
    await until(() => document.querySelector('.home-banner h1').textContent === 'Renamed Adventure', 'the new name shown')
    await js(n => window.api.adventure.update({ name: n }), adventureName)
    // ⋯ (or a right click on the banner): Replace banner, Remove banner.
    await js(() => { const b = document.querySelector('.home-banner'); const r = b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 20, button: 2 })) })
    await until(() => [...document.querySelectorAll('.location-menu [role="menuitem"]')].map(b => b.textContent).join() === 'Replace banner,Remove banner', 'the banner menu')
    await js(() => [...document.querySelectorAll('.location-menu [role="menuitem"]')].find(b => b.textContent === 'Remove banner').click())
    await until(() => !document.querySelector('.home-banner') && !!document.querySelector('.home-heading button[aria-label="More"]'), 'the name heading again')
    await js(() => document.querySelector('.home-heading button[aria-label="More"]').click())
    await until(() => [...document.querySelectorAll('.location-menu [role="menuitem"]')].map(b => b.textContent).join() === 'Add banner', 'the heading\'s menu')
    await js(() => window.dispatchEvent(new MouseEvent('mousedown')))
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    await js(() => [...document.querySelectorAll('nav button')].find(b => /(^|[^A-Za-z])PCs$/.test(b.textContent.trim())).click())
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
    { const bad = await selectionPlain('.pc-library .pc-row', 'span'); if (bad) throw new Error('The selected PC row changes its text or not its background: ' + bad) }
    await sleep(500) // let the page paint before the frame is taken
    await screenshot('out/pcs-levels.png')
    // n makes exactly one PC (only the PCs page's n).
    await press('n')
    await until(() => document.querySelectorAll('.pc-library .pc-row').length === 3, 'the new PC')
    await sleep(300)
    { const pcs = await js(() => window.api.entity.list('player-character')); if (pcs.length !== 3) throw new Error('n made ' + (pcs.length - 2) + ' PCs') }
    // Behind a dialog the global keys do nothing: g (Home) with the delete confirm open stays here.
    await js(() => document.querySelector('.pc-detail button[aria-label="Delete character"]').click())
    await until(() => !!document.querySelector('[role="dialog"]'), 'the delete confirm')
    await press('g')
    await sleep(300)
    if (!await js(() => !!document.querySelector('.pc-library') && !!document.querySelector('[role="dialog"]'))) throw new Error('g went home behind the confirm dialog')
    await press('Escape')
    await until(() => !document.querySelector('[role="dialog"]'), 'the confirm closed')
    { const extra = (await js(() => window.api.entity.list('player-character'))).filter(pc => pc.id !== 'hero' && pc.id !== 'squire'); for (const pc of extra) await js(id => window.api.entity.delete('player-character', id), pc.id) }
    await js(() => window.api.entity.delete('player-character', 'squire'))
    await sleep(300)
    // ── Locations, one level at a time: the top level lists the adventure's places (no PC has a place, so Locations
    // opens there); a place's page shows the path of places holding it and the places in it; deleting a place moves the
    // places inside it up ──
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      { id: 'smoke-hall', name: 'Smoke Hall', parentId: 'vault', description: '', tags: [], createdAt: now, updatedAt: now },
      { id: 'smoke-cell', name: 'Smoke Cell', parentId: 'smoke-hall', description: '', tags: [], createdAt: now, updatedAt: now },
    ])
    const setInput = (sel, value) => js((s, v) => { const i = document.querySelector(s); i.focus(); const proto = i instanceof HTMLSelectElement ? HTMLSelectElement.prototype : i instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, v); i.dispatchEvent(new Event(i instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })) }, sel, value)
    const treasures = () => js(() => window.api.entity.list('treasure'))
    const dbl = sel => js(s => document.querySelector(s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), sel)
    const toLocations = () => js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Locations')).click())
    const pageName = n => until(n => document.querySelector('.location-page .location-banner .location-name')?.textContent === n, 'the page of ' + n, n)
    await toLocations()
    await pageName('Combat smoke')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="vault"]'), 'the top level\'s table')
    // The top level is the adventure's root, a place like any other (named after the adventure to start with): its own
    // description in the pane, Show on Player window and The party is here, no back arrow, and a Sketch layout.
    if (await js(() => document.querySelector('.location-here .location-description-empty')?.textContent) !== 'No description') throw new Error('The top level has no description of its own')
    if (!await js(() => !!document.querySelector('.location-banner .location-show') && !!document.querySelector('.location-banner .location-party-here'))) throw new Error('The top level has no Show on Player window or The party is here')
    if (await js(() => !!document.querySelector('.location-map-up'))) throw new Error('The top level has a back arrow')
    if (await js(() => document.querySelectorAll('.location-page .location-path-link').length)) throw new Error('The top level shows a path')
    await js(() => document.querySelector('.location-map-sketch').click())
    await until(() => !!document.querySelector('.location-map .location-map-layer.sketch') && !!document.querySelector('.location-tray-place[data-id="vault"]'), 'the top level sketched, the vault waiting to be placed on it')
    await sleep(300)
    await screenshot('out/location-root-sketch.png')
    const rootPlace = await js(async () => { const a = (await window.api.adventure.list()).find(a => a.name === 'Combat smoke'); return window.api.entity.get('location', a.rootLocationId) })
    if (!rootPlace?.mapSketch || rootPlace.parentId) throw new Error('The sketch is not on the root: ' + JSON.stringify(rootPlace))
    // The root can't be deleted.
    if (!await js(id => window.api.entity.delete('location', id).then(() => false, () => true), rootPlace.id)) throw new Error('The root was deleted')
    await js(r => window.api.entity.save('location', { ...r, mapSketch: undefined, keyPrefix: undefined, updatedAt: new Date().toISOString() }), rootPlace)
    await until(() => !!document.querySelector('.location-table .location-row[data-id="vault"]'), 'the top level\'s table again')
    await dbl('.location-table .location-row[data-id="vault"]')
    await pageName('Smoke Vault')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="smoke-hall"]'), 'the vault\'s places')
    await dbl('.location-table .location-row[data-id="smoke-hall"]')
    await pageName('Smoke Hall')
    // ? lists Global and this page's keys, and toggles.
    await press('?', { shiftKey: true })
    await until(() => { const d = document.querySelector('[role="dialog"]'); return !!d && d.textContent.includes('Location page') && d.textContent.includes('Shift+right drag') && d.textContent.includes('Painting rooms') && d.textContent.includes('Global') }, 'the Location page keys in the help')
    await press('?', { shiftKey: true })
    await until(() => !document.querySelector('[role="dialog"]'), 'the help closed by ?')
    const path = await js(() => [...document.querySelectorAll('.location-page .location-path-link')].map(a => a.textContent).join(' > '))
    if (path !== 'Combat smoke > Smoke Vault') throw new Error('The location path is wrong: ' + path)
    await until(() => !!document.querySelector('.location-table .location-row[data-id="smoke-cell"]'), 'the cell in the table')
    await sleep(300)
    await screenshot('out/location-places.png')
    await js(() => window.api.entity.delete('location', 'smoke-hall'))
    const moved = await js(() => window.api.entity.get('location', 'smoke-cell'))
    if (moved?.parentId !== 'vault') throw new Error('Deleting a place did not move the places inside it up: ' + JSON.stringify(moved))
    // The cell stays in the vault: a place with places inside it has a page (a room has none: it opens selected on the page holding it).
    await toLocations()
    await pageName('Combat smoke')
    await dbl('.location-table .location-row[data-id="vault"]')
    await pageName('Smoke Vault')

    // ── A location reads at the table: in the right pane its name, its description, then its one encounter (no name
    // of its own, its rows read only) and its own traps ──
    await until(() => document.querySelector('.location-encounter')?.innerText.includes('Smoke Captain') && document.querySelectorAll('.location-trap-row').length === 2, 'the location page')
    // Its header has same-size icons after its title (edit it in the builder, Start Combat), no text buttons.
    if (!(await js(() => !!document.querySelector('.location-encounter .sb-header .location-encounter-open.sb-icon-btn') && !!document.querySelector('.location-encounter .sb-header .location-encounter-start.sb-icon-btn')))) throw new Error('The location encounter header has no edit and Start Combat icons')
    if (await js(() => [...document.querySelectorAll('.location-encounter button')].some(b => /Start Combat|Open in builder/.test(b.textContent)))) throw new Error('The location encounter still has text buttons for the builder or combat')
    if (await js(() => document.querySelector('.location-encounter .sb-name').textContent !== 'Encounter')) throw new Error('The location encounter shows a name of its own')
    // No edit mode: no pencil, and the text is edited in place by double click. An empty description says so.
    if (await js(() => !!document.querySelector('.location-banner button[aria-label="Edit"]'))) throw new Error('The location page still has Edit')
    if (await js(() => document.querySelector('.location-here .location-description-empty')?.textContent) !== 'No description') throw new Error('An empty description does not say so')
    // The banner's icons follow the name.
    if (await js(() => { const n = document.querySelector('.location-banner .location-name').getBoundingClientRect(), e = document.querySelector('.location-banner .location-show').getBoundingClientRect(); return e.left - n.right < 0 || e.left - n.right > 16 })) throw new Error('The banner\'s icons are not right after the name')
    await dbl('.location-here .location-description')
    const prose = '.location-notes .ProseMirror'
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'true', 'the description editable on double click', prose)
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
    // @ links an entity: the picker lists matches, a click (or Enter) inserts the link (its Markdown is a plain link to kind:id).
    await typeNotes('@Smoke Va')
    // The vault's encounter is shown with the vault's name: the picker lists both, each with its kind.
    const pickKind = label => js(l => [...document.querySelectorAll('.entity-suggest [role="option"]')].find(o => o.textContent.startsWith('Smoke Vault') && o.querySelector('.entity-suggest-kind').textContent.startsWith(l)).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })), label)
    await until(() => [...document.querySelectorAll('.entity-suggest [role="option"] .entity-suggest-kind')].some(k => k.textContent.startsWith('encounter')), 'the @ picker')
    await pickKind('encounter')
    await until(s => document.querySelector(s)?.querySelector('.entity-link')?.textContent === 'Smoke Vault', 'the entity link', prose)
    await typeNotes('in ')
    await typeNotes('@Smoke Va')
    await until(() => [...document.querySelectorAll('.entity-suggest [role="option"] .entity-suggest-kind')].some(k => k.textContent.startsWith('location')), 'the @ picker for a location')
    await pickKind('location')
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
    if (!/^## The vault\n\nA vault of soot\. The idol sits on a plinth, guarded by \[Smoke Vault\]\(encounter:smoke-fight\) in \[Smoke Vault\]\(location:vault\) \(see the \[4e wiki\]\(https:\/\/example\.org\/4e\)/.test(notes)) throw new Error('The description was not saved as Markdown: ' + JSON.stringify(notes))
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
    // A click anywhere else ends editing: it reads formatted, and can't be typed in.
    await js(() => document.querySelector('.location-banner').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await until(s => document.querySelector(s)?.getAttribute('contenteditable') === 'false', 'the description read only again', prose)
    if (await js(() => document.querySelector('.location-notes h2')?.textContent) !== 'The vault') throw new Error('The description\'s Markdown is not shown formatted')
    // Hovering a location link shows its card: its name and the start of its description.
    const linkAt = await js(() => { const r = [...document.querySelectorAll('.location-notes .entity-link')].find(a => a.dataset.entityKind === 'location').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
    wc.sendInputEvent({ type: 'mouseMove', x: linkAt.x, y: linkAt.y })
    await until(() => { const c = document.querySelector('.entity-card'); return !!c && c.querySelector('.sb-name')?.textContent === 'Smoke Vault' && c.textContent.includes('A vault of soot. The idol sits on a plinth, guarded by Smoke Vault in Smoke Vault') && !c.textContent.includes('The vault') }, 'the location hover card')
    await sleep(200)
    await screenshot('out/location-link-card.png')
    wc.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 })
    await until(() => !document.querySelector('.entity-card'), 'the hover card gone')
    // A trap row shows its stat block in the pane; Esc goes back to the location.
    await js(() => document.querySelector('.location-trap-row').click())
    await until(() => document.querySelector('.location-detail')?.innerText.includes('Countermeasures'), 'the trap stat block in the pane')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => !!document.querySelector('.location-here'), 'the location again')
    // So does a creature row of its encounter; Esc goes back.
    // (Its rows load their previews again when the location's pane comes back; a row still loading selects nothing.)
    await until(() => document.querySelector('.location-encounter-row')?.textContent.includes('Smoke Captain'), 'the encounter rows loaded')
    await js(() => document.querySelector('.location-encounter-row').click())
    await until(() => document.querySelector('.location-detail .sb-name')?.textContent.includes('Smoke Captain'), 'the creature in the pane')
    await sleep(300)
    await screenshot('out/location-page.png')
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => !!document.querySelector('.location-here'), 'Esc back to the location')
    // The Traps header's + opens the traps in the pane: click previews under the list, double click adds and closes; x removes.
    const addTrap = async () => {
      await js(() => document.querySelector('.location-traps-section .location-section-add').click())
      await until(() => document.querySelectorAll('.location-picker-trap .record-row').length > 0, 'the trap picker')
      await setInput('.location-picker-trap input[aria-label="Search traps"]', 'Spark')
      await until(() => document.querySelectorAll('.location-picker-trap .record-row').length === 1, 'the trap search')
    }
    await addTrap()
    await js(() => document.querySelector('.location-picker-trap .record-row').click())
    await until(() => document.querySelector('.location-picker .location-detail .sb-name')?.textContent.includes('Spark'), 'the picked trap previewed')
    await sleep(300)
    await screenshot('out/location-picker.png')
    await dbl('.location-picker-trap .record-row')
    await until(() => document.querySelectorAll('.location-trap-row').length === 3 && !document.querySelector('.location-picker'), 'the added trap, the picker closed')
    await sleep(300)
    const vault = await js(() => window.api.entity.get('location', 'vault'))
    if (JSON.stringify(vault.traps) !== JSON.stringify([{ compendiumId: 'trap41' }, { compendiumId: 'trap9002' }, { compendiumId: 'trap9001' }])) throw new Error('Location traps were not saved: ' + JSON.stringify(vault.traps))
    await js(() => [...document.querySelectorAll('.location-trap-row')][2].querySelector('button[aria-label="Remove from this location"]').click())
    await until(() => document.querySelectorAll('.location-trap-row').length === 2, 'the trap removed')
    await addTrap()
    await dbl('.location-picker-trap .record-row')
    await until(() => document.querySelectorAll('.location-trap-row').length === 3, 'the trap added again')
    await sleep(300)
    await screenshot('out/location-traps.png')

    // ── Treasure: + Treasure opens the items in the pane, with + Currency in its header; budgeted on the Rewards page (party of one at level 4) ──
    await js(() => document.querySelector('.location-add-treasure').click())
    await until(() => document.querySelectorAll('.location-picker-treasure .record-row').length > 0, 'the item picker')
    await setInput('.location-picker-treasure input[aria-label="Search items"]', 'Lantern')
    await until(() => document.querySelectorAll('.location-picker-treasure .record-row').length === 1, 'the item search')
    await dbl('.location-picker-treasure .record-row')
    await until(() => document.querySelectorAll('.location-treasure-list .treasure-row').length === 1, 'the added item treasure')
    await js(() => document.querySelector('.location-treasure-list .location-section-add').click())
    await until(() => !!document.querySelector('.location-picker-treasure .location-add-currency'), 'the item picker from the Treasure header')
    await js(() => document.querySelector('.location-picker-treasure .location-add-currency').click())
    await until(() => document.querySelectorAll('.location-treasure-list .treasure-row').length === 2, 'the added money treasure')
    await js(() => [...document.querySelectorAll('.location-treasure-list .treasure-row .row-name')].find(n => n.textContent.trim() === 'Currency').querySelector('.row-name-text').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.location-treasure-list .row-name [contenteditable]'), 'the money rename field')
    await js(() => { const i = document.querySelector('.location-treasure-list .row-name [contenteditable]'); i.textContent = 'a silver idol'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && !(await treasures()).some(t => t.money?.text === 'a silver idol'); i++) await sleep(100)
    await js(t => window.api.entity.save('treasure', { ...t, money: { ...t.money, gp: 250 } }), (await treasures()).find(t => t.money?.text === 'a silver idol'))
    // A location's treasure has no For column (its level frame is set on the Rewards page), and found as a toggle.
    const header = await js(() => [...document.querySelectorAll('.location-treasure-list .striped-rows')[0].previousElementSibling.querySelectorAll('span')].map(s => s.textContent).filter(Boolean).join())
    if (header !== 'Name,Lvl,Kind,gp') throw new Error('The location treasure header is wrong: ' + header)
    if (await js(() => !!document.querySelector('.location-treasure-list .treasure-row button[aria-label="Raise level"]'))) throw new Error('A location\'s treasure still has a level stepper')
    await js(() => document.querySelector('.location-treasure-list .treasure-row button[aria-label="Not found"]').click())
    for (let i = 0; i < 30 && !(await treasures()).some(t => t.found); i++) await sleep(100)
    if (!(await treasures()).some(t => t.found)) throw new Error('Found was not saved')
    await js(() => document.querySelector('.location-treasure-list .treasure-row button[aria-label="Found"]').click())
    for (let i = 0; i < 30 && (await treasures()).some(t => t.found); i++) await sleep(100)
    await sleep(300)
    // The Treasure subheader: the party level's budget, and this location's part of it. The level 4 Lantern is at the
    // party's level, so it counts as currency at its price (840 gp), with the idol's 250 gp.
    await until(() => /^Level 4: \d+ magic items?, [\d,]+ gp$/.test(document.querySelector('.location-treasure-summary span')?.textContent ?? '') && /^Here: 0 magic items( \(0%\))?, 1,090 gp( \(\d+%\))?$/.test(document.querySelector('.location-treasure-summary span:last-child')?.textContent ?? ''), 'the treasure summary')
    await screenshot('out/location-treasure.png')
    let placed = await treasures()
    const lantern = placed.find(t => t.item?.compendiumId === 'wondrous9001')
    if (placed.length !== 2 || !lantern || 'level' in lantern || lantern.item.itemLevel !== 4 || placed.some(t => t.locationId !== 'vault' || t.found) || !placed.some(t => t.money?.text === 'a silver idol' && t.money.gp === 250))
      throw new Error('Location treasure was not saved: ' + JSON.stringify(placed))
    // A click on a link opens what it links to.
    await js(() => [...document.querySelectorAll('.location-notes .entity-link')].find(a => a.dataset.entityKind === 'encounter').click())
    await until(() => document.querySelector('.encounter-name')?.textContent === 'Smoke Vault' && !!document.querySelector('.encounter-frame'), 'the linked encounter, opened from the description')
    await toLocations()
    await pageName('Combat smoke')
    // The Treasure column: what the vault's treasure not yet found is worth, as the Rewards page counts it (the level 4
    // Lantern at level 4 is currency at its 840 gp, with the idol's 250 gp).
    await until(() => document.querySelector('.location-table .location-row[data-id="vault"] .location-row-treasure')?.textContent === '1,090 gp', 'the vault\'s treasure worth in the table')
    await dbl('.location-table .location-row[data-id="vault"]')
    await pageName('Smoke Vault')
    // A web link opens in the system browser (main sends window.open there; stubbed here so no browser starts).
    await until(() => !!document.querySelector('.location-notes a.web-link'), 'the web link')
    const opened = await js(() => { const urls = []; const open = window.open; window.open = u => { urls.push(String(u)); return null }; document.querySelector('.location-notes a.web-link').click(); window.open = open; return urls })
    if (JSON.stringify(opened) !== JSON.stringify(['https://example.org/4e']) || await js(() => !!document.querySelector('.location-page')) !== true) throw new Error('The web link did not open in the browser: ' + JSON.stringify(opened))
    // The command palette is Ctrl+P (Ctrl+K is a note's link).
    await js(() => document.activeElement?.blur())
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] })
    await until(() => !!document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette on Ctrl+P')
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
    await until(() => !document.querySelector('input[placeholder="Type a command or search..."]'), 'the command palette closed')

    // ── A location without an encounter: + Skill challenge, New: the challenge becomes its encounter (named after the
    // location), run on the page; renaming the location renames it ──
    // It has a banner image (the name over the image's foot, the icons after the name).
    const bridgeImage = await js(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 200; const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 600, 200); grad.addColorStop(0, '#4a6b8a'); grad.addColorStop(1, '#c9a46b'); g.fillStyle = grad; g.fillRect(0, 0, 600, 200); return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png') })
    // A sketch gives it a page of its own (a room, with no map and nothing inside, has none).
    await js(l => window.api.entity.save('location', l), { id: 'bridge', name: 'Smoke Bridge', description: '', tags: [], createdAt: now, updatedAt: now, partId, sceneImageId: bridgeImage, mapSketch: true })
    await toLocations()
    await until(() => !!document.querySelector('.location-table .location-row[data-id="bridge"]'), 'the second location')
    await dbl('.location-table .location-row[data-id="bridge"]')
    await until(() => !!document.querySelector('.location-page .location-add-encounter') && !document.querySelector('.location-page .location-encounter .sb-header'), 'no encounter section, only + Encounter')
    await until(() => { const b = document.querySelector('.location-banner'); return !!b && getComputedStyle(b).backgroundImage.startsWith('url(') && b.getBoundingClientRect().height === 180 && b.querySelector('.location-name')?.textContent === 'Smoke Bridge' }, 'the image banner')
    await sleep(300)
    await screenshot('out/location-banner.png')
    // The image reaches the main area's edges (left, top, right: no padding around it).
    const flush = await js(() => { const main = document.querySelector('.location-page').parentElement.getBoundingClientRect(); const mainEl = document.querySelector('.location-page').parentElement; const b = document.querySelector('.location-banner').getBoundingClientRect(); return [b.left - main.left, b.top - main.top, main.left + mainEl.clientWidth - b.right].map(Math.round).join() })
    if (flush !== '0,0,0') throw new Error('The banner image has padding around it (left, top, right): ' + flush)
    // Its icons follow the name, on its line.
    if (await js(() => { const n = document.querySelector('.location-banner .location-name').getBoundingClientRect(), e = document.querySelector('.location-banner .location-show').getBoundingClientRect(); return e.left - n.right < 0 || e.left - n.right > 16 || Math.abs((e.top + e.bottom) / 2 - (n.top + n.bottom) / 2) > 12 })) throw new Error('The location banner\'s icons are not right after the name')
    await js(() => document.querySelector('.location-add-challenge').click())
    await until(() => !!document.querySelector('.location-picker-challenge'), 'the skill challenge picker')
    await js(() => [...document.querySelectorAll('.location-picker-challenge button')].find(b => b.textContent.trim() === 'New').click())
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
      || bridge.challenges?.[0]?.challengeId !== bridgeChallenge.id || bridge.name !== '' || 'level' in bridge)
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
    // Renaming the location (double click its name, in place) renames its unnamed encounter as shown, never in its file.
    await dbl('.location-banner .location-name')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Location name', 'the name being edited in place')
    await js(() => { const el = document.activeElement; document.execCommand('insertText', false, 'Old Bridge'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    for (let i = 0; i < 30 && (await js(() => window.api.entity.get('location', 'bridge'))).name !== 'Old Bridge'; i++) await sleep(100)
    if ((await js(() => window.api.entity.get('location', 'bridge'))).name !== 'Old Bridge') throw new Error('The location was not renamed in place')
    if ((await js(id => window.api.entity.get('encounter', id), bridge.id)).name !== '') throw new Error('Renaming the location overwrote its encounter\'s own name')
    // Unlink takes the encounter off (it stays in the adventure, called what it was: unnamed, it takes the location's
    // name); + Encounter then offers the encounters no location has, by their own names, and double click makes one
    // this location's (its own name in the section header).
    await js(e => window.api.entity.save('encounter', e), { id: 'spare-fight', name: 'Spare Fight', creatures: [], tags: [], partId, createdAt: now, updatedAt: now })
    await js(() => document.querySelector('.location-encounter button[aria-label="Unlink the encounter"]').click())
    await until(() => !!document.querySelector('.location-page .location-add-encounter'), 'the unlinked encounter')
    await js(() => document.querySelector('.location-add-encounter').click())
    await until(() => [...document.querySelectorAll('.encounter-selector-encounters .record-row')].some(r => r.textContent.includes('Spare Fight')) && [...document.querySelectorAll('.encounter-selector-encounters .record-row')].some(r => r.textContent.includes('Old Bridge')), 'the Encounters picker')
    if (await js(() => [...document.querySelectorAll('.encounter-selector-encounters .record-row')].some(r => /Smoke (Fight|Vault)/.test(r.textContent)))) throw new Error('The Encounters picker lists another location\'s encounter')
    if (!/^\d+ of \d+$/.test(await js(() => document.querySelector('.encounter-selector-encounters .record-count').textContent))) throw new Error('The Encounters picker is not counted "N of M"')
    await js(() => [...document.querySelectorAll('.encounter-selector-encounters .record-row')].find(r => r.textContent.includes('Spare Fight')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => document.querySelector('.location-encounter .sb-name')?.textContent === 'Spare Fight' && !document.querySelector('.location-picker'), 'the attached encounter')
    await sleep(300)
    const spare = await js(() => window.api.entity.get('encounter', 'spare-fight'))
    const unlinked = await js(id => window.api.entity.get('encounter', id), bridge.id)
    if (spare.locationId !== 'bridge' || spare.name !== 'Spare Fight' || !unlinked || unlinked.locationId || unlinked.name !== 'Old Bridge' || unlinked.partId !== partId) throw new Error('Attaching did not make it the location\'s encounter, keeping both names (and the unlinked one its Part): ' + JSON.stringify({ spare, unlinked }))
    await js(() => document.querySelector('.location-encounter button[aria-label="Unlink the encounter"]').click())
    await until(() => !!document.querySelector('.location-page .location-add-encounter'), 'the spare fight unlinked')
    await sleep(300)
    if ((await js(() => window.api.entity.get('encounter', 'spare-fight'))).locationId) throw new Error('Unlink did not clear the encounter\'s location')
    await js(() => window.api.entity.delete('encounter', 'spare-fight'))
    // ⋯ Remove banner leaves the plain name bar.
    await js(() => document.querySelector('.location-banner .location-more').click())
    await until(() => [...document.querySelectorAll('.location-menu button')].some(b => b.textContent === 'Remove banner'), 'the page menu')
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Remove banner').click())
    await until(() => !!document.querySelector('.location-banner .sb-header .location-name'), 'the plain name bar')
    await sleep(300)
    // ── Rewards: an overview, a row per Part; the Part is built in its pane on the Story page ──
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Rewards')).click())
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-level')?.textContent === '4', 'the Rewards page on Part 1 (level 4)')
    const cell = sel => js(s => { const c = document.querySelector(`.rewards-level-row[aria-selected="true"] ${s}`); return c ? { text: c.textContent, title: c.title, ...c.dataset } : null }, sel)
    const designed = '(DMG parcels for 1 PC, the party size the adventure is designed for)'
    // The Lantern of Paths (a level 4 item) at level 4 counts toward gold at its 840 gp, not as one of the level's magic
    // items (those are above the party's level, DMG pp. 125-126); with the 250 gp idol, 1,090 gp placed. DMG parcels for
    // one PC (DMG p. 125): parcel 3 (a level 6 item) and parcels 6-10 (420 + 280 + 280 + 140 + 90 gp).
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-gold')?.textContent === '0 / 1,090 / 1,210 gp', 'the gold counts')
    const items = await cell('.rewards-cell-items')
    if (items.text !== '0 / 0 / 1' || items.title !== `0 magic items found by the party, 0 placed in the plan, 1 budgeted for level 4 ${designed}`) throw new Error('The magic items cell is wrong: ' + JSON.stringify(items))
    const gold = await cell('.rewards-cell-gold')
    if (gold.title !== `0 gp found by the party, 1,090 gp placed in the plan, 1,210 gp budgeted for level 4 ${designed}`) throw new Error('The gold cell\'s tooltip is wrong: ' + gold.title)
    if (await js(() => [...document.querySelectorAll('.rewards-overview .sb-columns span')].filter(s => s.title === 'Found / placed / budget').map(s => s.textContent).join()) !== 'Magic items,Gold') throw new Error('The count columns do not say what their numbers are')
    if (await js(() => document.querySelector('.rewards-overview .sb-columns span:nth-child(6)').title) !== 'Done / planned') throw new Error('The Encounters column does not say what its numbers are')
    // The Part's encounters: the vault's encounter (unnamed: called Smoke Vault) takes the vault's Part, its place linked.
    await until(() => [...document.querySelectorAll('.level-encounter-row')].some(r => r.textContent.includes('Smoke Vault') && r.querySelector('.level-encounter-place')?.textContent === 'Smoke Vault'), "the Part's encounters with their places")
    const fights = await js(() => document.querySelectorAll('.level-encounter-row').length)
    const encCell = await cell('.rewards-cell-encounters')
    if (encCell.text !== `0 / ${fights}` || encCell.title !== `0 of the ${fights} ${fights === 1 ? 'encounter' : 'encounters'} planned at level 4 done`) throw new Error('The encounters cell is wrong: ' + JSON.stringify(encCell))
    // XP per PC (one PC): the vault's fight with the bridge challenge's 525, against the 1,750 XP from level 4 to 5 (PHB p. 29).
    const fightXp = (await js(() => window.api.combat.encounterXp()))['smoke-fight'] + 525
    const xpOf = want => until((w) => { const b = document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-xp'); return b && `${b.dataset.earned}/${b.dataset.planned}/${b.dataset.need}` === w }, 'XP per PC ' + want, want)
    await xpOf(`0/${fightXp}/1750`)
    if ((await cell('.rewards-xp')).title !== `Planned ${fightXp.toLocaleString('en-US')} XP per PC (encounters ${fightXp.toLocaleString('en-US')}, quests 0), earned 0; level 4 to 5 takes 1,750 (PHB p. 29)`) throw new Error('The XP bar\'s tooltip is wrong: ' + (await cell('.rewards-xp')).title)
    // Nothing here builds: no + buttons, mode picker, Suggest or Roll.
    if (await js(() => [...document.querySelectorAll('.rewards-page button, .rewards-page select')].some(b => /^\+|Suggest|Roll/.test(b.textContent.trim()) || b.tagName === 'SELECT'))) throw new Error('The Rewards page still has building controls')

    // "Open Part 1" builds it on the Story page: its quests and treasure plan in the Part's pane.
    await js(() => document.querySelector('.rewards-open-part').click())
    await until(() => document.querySelector('.story-part-pane .story-part-pane-name')?.textContent === 'Combat smoke' && !!document.querySelector('.story-part-treasure .treasure-slot'), "the one Part's pane on the Story page (a one-shot: named by the adventure)")
    if (await js(() => [...document.querySelectorAll('.story-part-treasure .treasure-slot')].map(s => s.dataset.slot).join()) !== 'dmg:3,dmg:6,dmg:7,dmg:8,dmg:9,dmg:10') throw new Error('The DMG slots for a party of one are wrong')
    // The location's treasure shows here, placed in its location.
    if (!await js(() => [...document.querySelectorAll('.story-part-treasure .treasure-others .treasure-row')].some(r => r.textContent.includes('Lantern of Paths') && r.querySelector('select[aria-label="Placed in"]').selectedOptions[0].textContent === 'Smoke Vault'))) throw new Error('The location treasure is not in the Part\'s treasure')
    // A quest in the Part: Major gives each PC one standard monster of its level, 175 XP at level 4 (DMG p. 122); its
    // reward treasure is placed on it.
    await js(() => document.querySelector('.story-part-quests .story-add-quest').click())
    await until(() => !!document.querySelector('.story-part-quests .quest-row'), 'the new quest')
    await setInput('.story-part-quests .quest-row input[aria-label="Quest name"]', 'Find the idol')
    await setInput('.story-part-quests .quest-row select[aria-label="Quest kind"]', 'major')
    await js(() => [...document.querySelectorAll('.story-part-quests .quest-row button')].find(b => b.textContent.trim().startsWith('Reward')).click())
    await js(() => [...document.querySelectorAll('.story-part-quests .quest-row-wrap .treasure-section button')].find(b => b.textContent.trim() === '+ Currency').click())
    await until(() => [...document.querySelectorAll('.story-part-quests .quest-row button')].some(b => b.textContent.trim() === 'Reward (1)'), 'the quest reward')
    await sleep(300)
    const quest = (await js(() => window.api.entity.list('quest')))[0]
    if (quest?.name !== 'Find the idol' || quest.kind !== 'major' || quest.partId !== partId || 'level' in quest || !(await treasures()).some(t => t.questId === quest.id)) throw new Error('The quest or its reward was not saved: ' + JSON.stringify(quest))
    await js(() => [...document.querySelectorAll('.story-part-quests .quest-row button')].find(b => b.textContent.trim().startsWith('Reward')).click())
    // Suggest fills the money parcels as printed; the fixture pack has no permanent level 6 item, so parcel 3 stays open.
    await js(() => [...document.querySelectorAll('.story-part-treasure button')].find(b => b.textContent.trim() === 'Suggest').click())
    try { await until(() => document.querySelectorAll('.story-part-treasure .treasure-slot .treasure-row').length === 5, 'the suggested money parcels') } catch (e) {
      // Main's records against the page's, to tell a lost save from a stale page.
      const dir = join(root, 'user', 'adventures', adventureId, 'treasure')
      const files = readdirSync(dir).map(n => n + ' ' + readFileSync(join(dir, n), 'utf8').replace(/\s+/g, ' ').slice(0, 160))
      throw new Error(e.message.split('\n')[0] + '; files ' + JSON.stringify(files) + '; main has ' + JSON.stringify((await treasures()).map(t => t.slot ?? t.money?.text ?? t.item?.compendiumId)) + ', the page ' + JSON.stringify(await js(() => [...document.querySelectorAll('.treasure-slot')].map(s => s.dataset.slot + (s.querySelector('.treasure-row') ? '+' : '')))))
    }
    await sleep(300)
    await screenshot('out/treasure-dmg.png')

    // Back on Rewards: the quest's XP planned; the parcels' 1,210 gp, the idol's 250 and the Lantern's 840 placed.
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Rewards')).click())
    await xpOf(`0/${fightXp + 175}/1750`)
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-gold')?.textContent === '0 / 2,300 / 1,210 gp', 'the suggested parcels counted')
    // The pane corrects outcomes: the idol found, the quest done (offering its reward, as ending a combat does).
    await until(() => [...document.querySelectorAll('.level-treasure-row')].some(r => r.textContent.includes('a silver idol')) && !!document.querySelector('.level-quest-row'), "the level's treasure and quests")
    await js(() => [...document.querySelectorAll('.level-treasure-row')].find(r => r.textContent.includes('a silver idol')).querySelector('input[aria-label="Found"]').click())
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-gold')?.textContent === '250 / 2,300 / 1,210 gp', 'the idol found')
    if (!(await treasures()).find(t => t.money?.text === 'a silver idol')?.found) throw new Error('Found was not saved from the Rewards pane')
    await js(() => document.querySelector('.level-quest-row input[aria-label="Done"]').click())
    await until(() => [...document.querySelectorAll('.grant-treasure-row')].length === 1, "the quest's reward offered")
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent.trim() === 'Grant treasure').click())
    await xpOf(`175/${fightXp + 175}/1750`)
    if (!(await js(id => window.api.entity.get('quest', id), quest.id)).done || !(await treasures()).find(t => t.questId === quest.id)?.found) throw new Error('Done on the Rewards pane did not mark the quest done and grant its reward')
    if (await js(() => !document.querySelector('.level-quest-row input[aria-label="Done"]').checked)) throw new Error('The quest\'s Done box is not ticked')
    await sleep(300)
    await screenshot('out/rewards-overview.png')
    await js(() => document.querySelector('.level-quest-row input[aria-label="Done"]').click())
    await xpOf(`0/${fightXp + 175}/1750`)
    // More potions at a level than the DMG suggests (about three to five, p. 126) draws a warning in its Gold cell.
    if (await js(() => !!document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-gold .level-warning'))) throw new Error('A potion warning with no potions')
    const draughts = Array.from({ length: 6 }, (_, i) => ({ id: `draught${i}`, createdAt: now, updatedAt: now, partId, item: { compendiumId: 'item9001' } }))
    for (const d of draughts) await js(r => window.api.entity.save('treasure', r), d)
    await until(() => document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-gold .level-warning')?.title.startsWith('6 potions at level 4'), 'the potion warning')
    for (const d of draughts) await js(id => window.api.entity.delete('treasure', id), d.id)
    await until(() => !document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-cell-gold .level-warning'), 'the potion warning gone')
    { const bad = await selectionPlain('.rewards-level-row', 'span'); if (bad) throw new Error('The selected Rewards row changes its text: ' + bad) }
    // The Part's link opens its storyline (a one-shot's: named by the adventure).
    await js(() => document.querySelector('.rewards-level-row[aria-selected="true"] .rewards-part-link').click())
    await until(() => document.querySelector('.story-bar .story-title')?.textContent === 'Combat smoke' && !!document.querySelector('.story-part-pane'), "Part 1's storyline from its link")

    // RC rolls, in the Part's pane: ten rolled treasures become the slots; the DMG-slotted treasure stays at the level, outside them.
    await setInput('.story-part-treasure select[aria-label="Budget"]', 'rc')
    await until(() => [...document.querySelectorAll('.story-part-treasure button')].some(b => b.textContent.trim() === 'Roll'), 'the Roll button')
    // A party of one rolls at -8 (RC p. 299), so a level can come up empty (about 1 in 14): every die rolls its highest here,
    // a natural 20 on each line: 5d6 x 10 gp, three 100 gp gems, two 250 gp art objects, and a rare item of level 1d4 + 4 = 8.
    await js(() => { window.__random = Math.random; Math.random = () => 0.999 })
    await js(() => [...document.querySelectorAll('.story-part-treasure button')].find(b => b.textContent.trim() === 'Roll').click())
    await until(() => document.querySelectorAll('.story-part-treasure .treasure-slot[data-slot^="rc:"]').length > 0, 'the rolled slots')
    // The plan is level 4's (levels/4.json), shared by the Parts at that level.
    const plan = await js(() => window.api.entity.get('level', '4'))
    await js(() => { Math.random = window.__random })
    if (plan?.treasure?.mode !== 'rc' || plan.treasure.rolled?.length !== 20 || plan.treasure.rolled.some(s => s.kind === 'item' ? s.itemLevel !== 8 || s.rarity !== 'rare' : s.gp !== 5 * 6 * 10 + 3 * 100 + 2 * 250)) throw new Error('The rolled plan was not saved: ' + JSON.stringify(plan))
    // Seven from before the roll and the quest's reward (at this level, outside the slots).
    if (await js(() => document.querySelectorAll('.story-part-treasure .treasure-others .treasure-row').length) !== 8) throw new Error('The DMG-slotted treasure is not listed outside the rolled slots')
    await sleep(300)
    await screenshot('out/treasure-rc.png')

    // ── Encounter editor: rows preview as adjusted kit monsters ──
    await openEncounter('Smoke Vault')
    await until(() => document.body.innerText.includes('Smoke Captain') && document.body.innerText.includes('Moss Troll'), 'the encounter rows')
    await js(() => [...document.querySelectorAll('*')].find(el => el.children.length === 0 && el.textContent.trim() === 'Smoke Captain').click())
    await until(() => document.body.innerText.includes('Level 6 Elite Soldier'), 'the row preview')
    const preview = await js(() => document.body.innerText)
    for (const text of ['Drillmaster', 'Sweeping Cut', 'Level 6']) if (!preview.includes(text)) throw new Error(`Row preview is missing "${text}"`)
    await screenshot('out/combat-encounter-preview.png')
    // An encounter holds no treasure (its place does): no treasure in its list, and no Items tab.
    if (await js(() => !!document.querySelector('.encounter-body .treasure-section') || !!document.querySelector('.encounter-body .treasure-row'))) throw new Error('The encounter body lists treasure')
    if (await js(() => [...document.querySelectorAll('.encounter-selector-tabs button')].some(b => b.textContent === 'Items'))) throw new Error('The builder still has an Items tab')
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
    // Traps come from the selector tabs under the encounter: click previews, double click adds.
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
    await js(() => [...document.querySelectorAll('.encounter-trap-row .row-name')].find(n => n.textContent.trim() === 'Snare Line').querySelector('.row-name-text').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.encounter-trap-row .row-name [contenteditable]'), 'the trap rename field')
    await js(() => { const i = document.querySelector('.encounter-trap-row .row-name [contenteditable]'); i.textContent = 'Tripwire'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).traps.some(t => t.overrideName === 'Tripwire'); i++) await sleep(100)
    if (!(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).traps.some(t => t.compendiumId === 'trap9005' && t.overrideName === 'Tripwire')) throw new Error('Renaming the trap row did not save')
    await js(() => [...document.querySelectorAll('.encounter-trap-row')].find(r => r.querySelector('.row-name').textContent.trim() === 'Tripwire').click())
    await js(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    await until(() => ![...document.querySelectorAll('.encounter-trap-row .row-name')].some(n => n.textContent.trim() === 'Tripwire'), 'the trap row removed with Delete')
    await tab('Traps')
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
    const warningAfter = await js(() => { const n = [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll')); const w = n?.querySelector('.level-warning[title*="the party: the DMG recommends monsters within 4 levels"]'); return n && w && w.getBoundingClientRect().left >= n.firstElementChild.getBoundingClientRect().right - 1 })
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
    // Renaming edits the name where it is: its left edge stays put, and its warning stays beside it.
    const trollLeft = () => js(() => { const n = [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll')); return n?.querySelector('.row-name-text, [contenteditable]')?.getBoundingClientRect().left })
    const trollLeftBefore = await trollLeft()
    await js(() => [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll')).querySelector('.row-name-text').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => (document.querySelector('.encounter-creatures .row-name [contenteditable]')?.getBoundingClientRect().width ?? 0) > 20, 'a usable rename field on a warned creature')
    if (Math.abs((await trollLeft()) - trollLeftBefore) > 0.5) throw new Error('Renaming a creature row moved its name')
    if (await js(() => !document.querySelector('.encounter-creatures .row-name [contenteditable]').parentElement.querySelector('.level-warning'))) throw new Error('The level warning went away while renaming')
    await js(() => document.querySelector('.encounter-creatures .row-name [contenteditable]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.encounter-creatures .row-name [contenteditable]'), 'the rename cancelled')
    await js(() => { const s = document.querySelector('select.encounter-template'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })) })
    for (let i = 0; i < 30 && (await js(() => window.api.entity.get('encounter', 'smoke-fight'))).template; i++) await sleep(100)
    // What it's planned for is plain text, from its Part and the adventure's size: no level variants, no fields.
    await until(() => document.querySelector('.encounter-frame')?.textContent.trim() === 'L4 · start · for 1 PC', 'the planned party')
    if (await js(() => !!document.querySelector('select.encounter-variant, .encounter-variants, input[aria-label="Planned for party level"], input[aria-label="Planned party size"]'))) throw new Error('The builder still has variants or party fields')
    const targetOf = () => js(() => document.querySelector('.encounter-body')?.parentElement.textContent.match(/([\d,]+) \/ ([\d,]+) XP/)?.[2])
    // Its frame sets its budget: designed for six PCs, the target is six times one PC's, and today's party shows beside it.
    const targetOne = await targetOf()
    const fight = await js(() => window.api.entity.get('encounter', 'smoke-fight'))
    // The builder reads the encounter when it opens: reopen it (from Home, then the command palette) after each change.
    const reopenFight = async () => {
      await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Home')).click())
      await until(() => !document.querySelector('.encounter-frame'), 'the builder closed')
      await openEncounter('Smoke Vault')
    }
    await js(() => window.api.adventure.update({ partySize: 6 }))
    await reopenFight()
    await until(() => /^· today 1 PC at level 4: \w+$/.test(document.querySelector('.encounter-level-note')?.textContent.trim() ?? '') && document.querySelector('.encounter-frame')?.textContent.trim() === 'L4 · start · for 6 PCs', 'the six-PC frame and its note')
    const targetSix = await targetOf()
    if (Number(targetSix.replace(/,/g, '')) !== 6 * Number(targetOne.replace(/,/g, ''))) throw new Error(`The target XP is not for six PCs: ${targetOne} -> ${targetSix}`)
    await sleep(300)
    await screenshot('out/encounter-frame.png')
    if (JSON.stringify(await js(() => window.api.entity.get('encounter', 'smoke-fight'))) !== JSON.stringify(fight)) throw new Error('The designed size changed the encounter')
    await js(() => window.api.adventure.update({ partySize: 1 }))
    await reopenFight()
    await until(() => document.querySelector('.encounter-frame')?.textContent.trim() === 'L4 · start · for 1 PC' && !document.querySelector('.encounter-level-note'), 'the frame back to one PC')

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
    await js(() => document.querySelector('.encounter-challenge-row .row-name-text').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !!document.querySelector('.encounter-challenge-row .row-name [contenteditable]'), 'the challenge rename field')
    await js(() => { const i = document.querySelector('.encounter-challenge-row .row-name [contenteditable]'); i.textContent = 'Smother the braziers'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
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
    // j on the Story page moves its selection, never the combat's turn; c goes back, and j there ends the turn.
    const turnBefore = await js(() => window.api.combat.setInitiativeFocus(null))
    if (turnBefore.turnPhase !== 'active') throw new Error('Expected an active turn: ' + turnBefore.turnPhase)
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Story')).click())
    await until(() => !!document.querySelector('.story-page'), 'the Story page')
    // The popped-out pins outlive the combat page too: the window stays open, live, on the Story page.
    await sleep(300)
    if (popWin.isDestroyed()) throw new Error('The pinned cards window closed when leaving the combat page')
    if (!(await popWin.webContents.executeJavaScript('document.body.innerText')).includes('Sweeping Cut')) throw new Error('The pinned cards window lost its card on the Story page')
    await press('j')
    await sleep(400)
    { const t = await js(() => window.api.combat.setInitiativeFocus(null)); if (t.turnIndex !== turnBefore.turnIndex || t.round !== turnBefore.round) throw new Error('j on the Story page ended the combat turn') }
    await press('c')
    // Pinned cards outlive the combat page: Sweeping Cut is still pinned on coming back.
    await until(() => [...document.querySelectorAll('.power-card')].some(c => c.querySelector('.pc-name')?.textContent === 'Sweeping Cut'), 'the combat page again')
    // Still in its own window, not back in the page.
    if (popWin.isDestroyed() || await js(() => !!document.querySelector('.pinned-cards'))) throw new Error('The pinned cards left their window on coming back to the combat page')
    // Closing the window puts the pinned cards back in the app.
    popWin.close()
    await until(() => document.querySelector('.pinned-cards')?.innerText.includes('Sweeping Cut'), 'the pinned cards back in the DM window, kept after the Story page')
    await press('j')
    await until(i => window.api.combat.setInitiativeFocus(null).then(t => t.turnIndex !== i), 'j ending the turn on the combat page', turnBefore.turnIndex)
    // The rat's turn: the disease named in its Bite applies like a condition: click the name, then the PC.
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
    await js(() => [...document.querySelectorAll('nav button')].find(b => /(^|[^A-Za-z])PCs$/.test(b.textContent.trim())).click())
    await until(() => !!document.querySelector('.pc-detail'), 'the PCs page')
    if (!(await js(() => [...document.querySelectorAll('.pc-row')].some(r => r.children[4]?.textContent === 'Dwarf' && r.children[5]?.textContent === 'Fighter' && !r.querySelector('select'))))) throw new Error('The PC table does not show the sheet\'s race and class in their columns')
    if (!(await js(() => document.querySelector('.pc-detail').innerText.includes('Combat Challenge')))) throw new Error('The PC pane does not show the sheet\'s class mark')
    if (!(await js(() => document.querySelector('.pc-detail .sb-header .pc-class-level')?.textContent.trim() === 'Dwarf Fighter 4'))) throw new Error('The PC pane header does not show race, class, and level')
    await sleep(300)
    await screenshot('out/pc-detail.png')
    if (heroRecord.sheet?.markType !== 'combat-challenge' || heroRecord.sheetFile !== 'brannoc.dnd4e') throw new Error('Import did not fill the mark or the file name')

    // Ending the combat marks its encounter done: its XP counts as earned on the Rewards page.
    if ((await js(() => window.api.entity.get('encounter', 'smoke-fight'))).done) throw new Error('The encounter was done before its combat ended')
    // End Combat offers the treasure of the encounter's place (the vault) not yet found: granting the ticked rows marks them found.
    const loot = { id: 'smoke-loot', createdAt: now, updatedAt: now, money: { text: 'a pouch of smoky quartz', gp: 120 }, locationId: 'vault' }
    const idol = { id: 'smoke-idol', createdAt: now, updatedAt: now, money: { text: 'a soot idol', gp: 40 }, locationId: 'vault' }
    for (const t of [loot, idol]) await js(r => window.api.entity.save('treasure', r), t)
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Home')).click())
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Resume'), 'the Resume button')
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Resume').click())
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'End Combat'), 'the combat view')
    if (!(await js(() => document.querySelector('.pinned-cards')?.innerText.includes('Sweeping Cut')))) throw new Error('The pinned card was lost on the way to Home and back')
    // Popped out again: ending the combat closes its window.
    const beforeEnd = new Set(BrowserWindow.getAllWindows())
    await js(() => document.querySelector('.pinned-cards').closest('[style*="position: fixed"]').querySelector('button[aria-label="Open in its own window"]').click())
    let endWin
    for (let i = 0; i < 50 && !endWin; i++) { await sleep(100); endWin = BrowserWindow.getAllWindows().find(w => !beforeEnd.has(w)) }
    if (!endWin) throw new Error('No popout window opened before End Combat')
    await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'End Combat').click())
    await until(() => ['smoky quartz', 'soot idol'].every(n => [...document.querySelectorAll('.grant-treasure-row')].some(r => r.textContent.includes(n))), 'the grant treasure dialog')
    if (await js(() => [...document.querySelectorAll('.grant-treasure-row input')].some(i => !i.checked))) throw new Error('Grant rows should start ticked')
    // The party missed the idol.
    await js(() => [...document.querySelectorAll('.grant-treasure-row')].find(r => r.textContent.includes('soot idol')).querySelector('input').click())
    await sleep(300)
    await screenshot('out/combat-grant-treasure.png')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent.trim() === 'Grant treasure').click())
    for (let i = 0; i < 30 && !(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).done; i++) await sleep(100)
    if (!(await js(() => window.api.entity.get('encounter', 'smoke-fight'))).done) throw new Error('Ending the combat did not mark its encounter done')
    for (let i = 0; i < 30 && !endWin.isDestroyed(); i++) await sleep(100)
    if (!endWin.isDestroyed()) throw new Error('The pinned cards window outlived its combat')
    const granted = await treasures()
    if (!granted.find(t => t.id === 'smoke-loot')?.found || granted.find(t => t.id === 'smoke-idol')?.found) throw new Error('Granting marked the wrong treasure found: ' + JSON.stringify(granted.filter(t => t.locationId === 'vault').map(t => [t.id, t.found])))
    // Pins last for one combat: the next combat starts with none.
    await js(() => window.api.combat.init('smoke-fight').then(() => window.api.combat.start()))
    await press('c')
    await until(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'End Combat'), 'the next combat')
    await sleep(300)
    if (await js(() => !!document.querySelector('.pinned-cards'))) throw new Error('Pinned cards outlived their combat')
    await js(() => window.api.combat.end())
    await js(() => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith('Rewards')).click())
    await until(() => [...document.querySelectorAll('.level-encounter-row')].find(r => r.textContent.includes('Smoke Vault'))?.querySelector('input[aria-label="Done"]').checked, 'the done encounter on the Rewards page')
    await sleep(500) // let the page paint before the frame is taken
    await screenshot('out/rewards-earned.png')

    // ── Known as (@common/known-as): a creature row's known-as name, typed from its row's menu in the builder, is what the
    //    Player window's initiative says until the eye-off in its combat panel reveals it; clicking it again hides it ──
    await js(e => window.api.entity.save('encounter', e), { id: 'shade-fight', name: 'Shade Fight', creatures: [{ compendiumId: 'monster9001', count: 1 }], tags: [], createdAt: now, updatedAt: now })
    await openEncounter('Shade Fight')
    await until(() => [...document.querySelectorAll('.encounter-creatures .row-name')].some(n => n.textContent.includes('Moss Troll')), 'the Shade Fight builder')
    await js(() => { const r = [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll')); const b = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 10, clientY: b.top + 5 })) })
    await until(() => [...document.querySelectorAll('.record-menu[aria-label="Creature"] button')].some(b => b.textContent.includes('Known as')), 'the creature row\'s menu')
    await js(() => [...document.querySelectorAll('.record-menu[aria-label="Creature"] button')].find(b => b.textContent.includes('Known as')).click())
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Known as' && document.activeElement.isContentEditable, 'the known-as name being typed in its row')
    await js(() => { const el = document.activeElement; document.execCommand('insertText', false, 'a shadowy figure'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    for (let i = 0; i < 30 && (await js(() => window.api.entity.get('encounter', 'shade-fight'))).creatures[0].knownAs !== 'a shadowy figure'; i++) await sleep(100)
    if ((await js(() => window.api.entity.get('encounter', 'shade-fight'))).creatures[0].knownAs !== 'a shadowy figure') throw new Error('The row\'s known-as name was not saved')
    await until(() => [...document.querySelectorAll('.encounter-creatures .row-name')].find(n => n.textContent.includes('Moss Troll'))?.querySelector('.known-as')?.textContent === 'a shadowy figure', 'the known-as name after the row\'s name')
    await sleep(300)
    await screenshot('out/combat-known-as-builder.png')
    await js(() => window.api.combat.init('shade-fight'))
    const shadeC = Object.values((await js(() => window.api.combat.setInitiativeFocus(null))).combatants).find(c => c.content?.name === 'Moss Troll')
    if (shadeC?.knownAs !== 'a shadowy figure' || shadeC.nameRevealed) throw new Error('The combatant does not carry the row\'s known-as name: ' + JSON.stringify(shadeC && { knownAs: shadeC.knownAs, nameRevealed: shadeC.nameRevealed }))
    await js(id => window.api.combat.setInitiative(id, 12).then(() => window.api.combat.start()), shadeC.id)
    await press('c')
    await until(() => !!document.querySelector('.combat-reveal-name') && [...document.querySelectorAll('[data-flip-key] .known-as')].some(k => k.textContent === 'a shadowy figure'), 'the combat with the known-as name and its reveal')
    let playerWin
    for (let i = 0; i < 50 && !playerWin; i++) { playerWin = BrowserWindow.getAllWindows().find(w => w !== win && !w.webContents.isLoading() && w.webContents.getURL().includes('player')); if (!playerWin) await sleep(100) }
    if (!playerWin) throw new Error('The Player window did not open')
    const pjs = fn => playerWin.webContents.executeJavaScript(`(${fn})()`)
    const untilPlayer = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await pjs(fn)) return; await sleep(100) } throw new Error('The Player window never showed ' + what + ': ' + (await pjs(() => document.body.innerText)).slice(0, 500)) }
    await untilPlayer(() => document.body.innerText.includes('a shadowy figure'), 'the known-as name in its initiative')
    if (await pjs(() => document.documentElement.outerHTML.includes('Moss Troll'))) throw new Error('The real name reached the Player window before the reveal')
    if (await js(() => document.querySelector('.combat-reveal-name').getAttribute('aria-pressed')) !== 'true') throw new Error('The reveal is not pressed while the name is hidden')
    await sleep(300)
    await screenshot('out/combat-known-as.png')
    const playerShot = async path => { let f = null; const on = (_e, _d, image) => { f = image }; playerWin.webContents.on('paint', on); playerWin.webContents.invalidate(); for (let i = 0; i < 50 && !f; i++) await sleep(100); playerWin.webContents.off('paint', on); if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG()) }
    await playerShot('out/combat-known-as-player.png')
    await js(() => document.querySelector('.combat-reveal-name').click())
    await untilPlayer(() => document.body.innerText.includes('Moss Troll') && !document.body.innerText.includes('a shadowy figure'), 'the real name once revealed')
    await until(() => document.querySelector('.combat-reveal-name')?.getAttribute('aria-pressed') === 'false' && !document.querySelector('[data-flip-key] .known-as'), 'only the real name on the DM side once revealed')
    await js(() => document.querySelector('.combat-reveal-name').click())
    await untilPlayer(() => document.body.innerText.includes('a shadowy figure') && !document.body.innerText.includes('Moss Troll'), 'the known-as name again')
    // Per combat: the encounter's row is not revealed.
    if ((await js(() => window.api.entity.get('encounter', 'shade-fight'))).creatures[0].nameRevealed !== undefined) throw new Error('A combat reveal was written to the encounter')
    await js(() => window.api.combat.end())

    const confirms = await js(() => window.__confirms)
    clearTimeout(timeout)
    console.log('COMBAT_SMOKE_OK: a Library creature resolving live in an encounter row, legacy creature converted on open, encounter row preview (template, level adjustment), the session board and level warnings, combat start in main with kit combatants (elite captain, troll regeneration, grouped minions), combat panel, recharge prompt, live pinned card (kept across pages, cleared with its combat), location trap stat blocks and search, rewards (an encounter planned for a level and a party size, a major quest with its XP and a reward treasure, ending a combat marking its encounter done (earned XP), a skill challenge on a location (a new adventure challenge following the party, edited in place, its own encounter, counted on Rewards, run to success and reset), a skill challenge in the fight (from the Skill challenges tab, one line, its statblock with DCs at the party level, complexity warning, counted in combat), the builder\'s Traps and Items tabs (preview, double click adds; treasure without a place picker), treasure added on a location, the Rewards overview: a row per Part with XP per PC, found / placed / budget and encounters done / planned, each cell\'s tooltip, the potion warning, the Part link, the pane\'s Found and Done (granting the reward); the Part\'s pane on the Story page: DMG slots for a party of one, a quest, Suggest, RC rolls), location traps joining the encounter, encounter diseases, disease name in a power applied to a PC like a condition, the PCs library (search, sort, detail pane), PC lasting conditions (carried into combat, the encounter\'s on top on the Home board, disease stages, adding a condition), PC sheet import (row defenses, panel, PCs page), pinned cards popped out to an OS window (kept across pages, back on closing it, closed by End Combat), trap rows with XP and preview, hidden trap with initiative, triggered trap (Trigger, Disable), trap countermeasures from content-repo clauses (checks, action, part, strip actions, a skill challenge disabling the trap, logged), click-to-apply from effect clauses (a save ends both group highlighted and applied together), a known-as name (typed from a builder row\'s menu, the Player window\'s initiative saying it until the reveal, revealed and hidden again); confirms: ' + confirms.length + '; screenshots out/home.png, out/pcs-levels.png, out/combat-encounter-preview.png, out/combat-panel.png, out/combat-trap.png, out/combat-trap-countermeasures.png, out/combat-save-group.png, out/location-traps.png, out/treasure-dmg.png, out/rewards-overview.png, out/treasure-rc.png, out/combat-disease.png, out/pc-diseases.png, out/combat-pc-sheet.png, out/popout-pinned.png, out/combat-known-as-builder.png, out/combat-known-as.png, out/combat-known-as-player.png')
    finish(0)
  } catch (err) {
    console.error(err)
    finish(1)
  }
})
