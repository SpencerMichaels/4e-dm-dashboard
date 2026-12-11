// Locations as places on maps, end to end: the adventure's top level (its map, the top-level places as pins), a town's
// page with its map and pins placed from `mapPos`, the table in the same box, selection and the right pane, opening a
// place, the back arrow, a plain drag moving a pin (a tiny one a click), panning (middle drag; never a left drag, Ctrl+drag or Space+drag), no party state on the page (PC chips, the party line, The party is here: Play's), the sidebar's Locations opening at the page last shown, Play's Map window moving PCs (Move PCs ▸, a chip dragged), NPCs on pins (chips, dragged to move, Move NPCs ▸, history; the Player window showing those at the PCs' place by their known-as names, never a hidden one), hidden pins and what the Player window
// shows, keys edited in place with the duplicate warning, Renumber, the + pickers in the pane, and connections (a right
// drag, the link handle, lines and stubs, labels, Secret and One-way, Connect to…, Connected to, none on the Player window), the map's key letter, "Events here"
// (the story events whose notes link a place, a link each to the Story page), and table rows dragged to renumber. Windows are hidden and
// render offscreen. Run with `npm run test:ui -- locations` (or `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const { popoutHelpers } = require('./popout-helpers.cjs')
const { placeIdsOf, playerPlaceKey } = require('./player-keys.cjs')
const root = mkdtempSync(join(tmpdir(), '4e-locations-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
// Published content: the invented fixture pack (test-content.cjs), never the DM's install.
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
// The build to test: $FOUR_E_OUT_DIR (`npm run test:ui` builds a private one per run), else out/.
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Locations smoke timed out'); finish(1) }, 120000)

const now = new Date().toISOString()
const loc = (id, name, more = {}) => ({ id, name, description: '', tags: [], createdAt: now, updatedAt: now, ...more })
const pc = (id, name, color, more = {}) => ({ id, name, playerName: '', color, active: true, createdAt: now, updatedAt: now, ...more })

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
    // `crop`: a region of the window, enlarged 4x (a close-up).
    const shot = async (w, path, crop) => {
      let f = null
      const on = (_e, _dirty, image) => { f = image }
      w.webContents.on('paint', on)
      w.webContents.invalidate()
      for (let i = 0; i < 50 && !f; i++) await sleep(100)
      w.webContents.off('paint', on)
      if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), (crop ? f.crop(crop).resize({ width: crop.width * 4 }) : f).toPNG())
    }
    const screenshot = path => shot(win, path)
    const until = async (fn, what, ...args) => { for (let i = 0; i < 80; i++) { if (await js(fn, ...args)) return; await sleep(100) } await screenshot('out/locations-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    const key = (k, opts = {}) => js((k, o) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })), k, opts)
    const get = id => js(id => window.api.entity.get('location', id), id)
    const nav = label => js(l => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith(l)).click(), label)

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    await js(async () => { const c = await window.api.adventure.create('Drowned Bell'); await window.api.adventure.open(c.id) })
    await sleep(800)
    // Maps: drawn on a canvas (a 4:3 region, a 3:2 town).
    const image = (w, h, color) => js(async (w, h, color) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')
      g.fillStyle = color; g.fillRect(0, 0, w, h); g.strokeStyle = '#6b5a3c'; g.lineWidth = 6; g.strokeRect(20, 20, w - 40, h - 40)
      return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png')
    }, w, h, color)
    const regionMap = await image(800, 600, '#cdbf9d')
    const townMap = await image(900, 600, '#d9cfb0')
    // A banner that looks like a picture: sky, a hill, and a tower in the middle (what a pin's face zooms into).
    const banner = await js(async () => {
      const c = document.createElement('canvas'); c.width = 600; c.height = 200; const g = c.getContext('2d')
      const sky = g.createLinearGradient(0, 0, 0, 200); sky.addColorStop(0, '#6f93b4'); sky.addColorStop(1, '#d9c79c'); g.fillStyle = sky; g.fillRect(0, 0, 600, 200)
      g.fillStyle = '#4c6b3c'; g.beginPath(); g.ellipse(300, 230, 360, 110, 0, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#5b4a3a'; g.fillRect(280, 60, 40, 80); g.fillStyle = '#8b2e22'; g.beginPath(); g.moveTo(272, 62); g.lineTo(300, 30); g.lineTo(328, 62); g.fill()
      g.fillStyle = '#f2d36b'; g.fillRect(294, 80, 12, 16)
      return window.api.image.saveData(c.toDataURL('image/png').split(',')[1], 'png')
    })
    await js(() => window.api.adventure.update({ startLevel: 4, partySize: 2 }))
    // The top level is the adventure's root, a place like any other: the region's map is its map.
    const rootId = await js(async () => (await window.api.adventure.list()).find(a => a.name === 'Drowned Bell').rootLocationId)
    if (!rootId) fail('The adventure has no root location')
    await js(async (id, map) => { const r = await window.api.entity.get('location', id); await window.api.entity.save('location', { ...r, mapImageId: map, description: 'A drowned coast of fens and wrecks.' }) }, rootId, regionMap)
    // The town is in the adventure's one Part (level 4): the places inside it take it, so the chapel's fight is planned at level 4.
    const partId = (await js(() => window.api.entity.list('part')))[0].id
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('town', 'Harrowmere', { partId, mapImageId: townMap, keyPrefix: 'T', mapPos: { x: 0.4, y: 0.5 }, revealed: true, sceneImageId: banner, description: 'A fishing town on a drowned coast.' }),
      loc('fen', 'Blackfen Marsh', { mapPos: { x: 0.7, y: 0.7 }, revealed: true }),
      loc('abbey', 'Sunken Abbey'),
      loc('market', 'Market Square', { parentId: 'town', key: '1', mapPos: { x: 0.45, y: 0.4 }, revealed: true }),
      loc('inn', 'Tidewatch Inn', { parentId: 'town', key: '2', mapPos: { x: 0.25, y: 0.65 } }),
      loc('chapel', 'Old Chapel', { parentId: 'town', key: '3', mapPos: { x: 0.7, y: 0.3 }, revealed: true, keyPrefix: 'C', mapSketch: true }),
      loc('gallows', 'Gallows Hill', { parentId: 'town', key: '4' }),
      loc('nave', 'Nave', { parentId: 'chapel', key: '1', mapPos: { x: 0.5, y: 0.7 }, revealed: true }),
      loc('vestry', 'Vestry', { parentId: 'chapel', key: '2', mapPos: { x: 0.2, y: 0.5 } }),
    ])
    await js(ps => Promise.all(ps.map(p => window.api.entity.save('player-character', p))), [
      pc('brannoc', 'Brannoc', '#8a3a2e', { locationId: 'nave' }), pc('ilsa', 'Ilsa', '#2e6a8a', { locationId: 'nave' }),
    ])
    await js(e => window.api.entity.save('encounter', e), { id: 'chapel-fight', name: 'Chapel', tags: [], createdAt: now, updatedAt: now, locationId: 'chapel', creatures: [{ compendiumId: 'monster9002', count: 2 }] })
    // A story event happening in the town (its Where): "Events here" on the town's pane and its summary. Another only
    // mentions the town in its notes: never one of its events.
    await js(e => window.api.entity.save('event', e), { id: 'wreckers', partId, number: '1', name: 'Wreckers on the road', where: ['town'], notes: 'On the coast road out of [Harrowmere](location:town).', createdAt: now, updatedAt: now })
    await js(e => window.api.entity.save('event', e), { id: 'gossip', partId, number: '2', name: 'Gossip from the coast', notes: 'Sailors talk of [Harrowmere](location:town).', createdAt: now, updatedAt: now })
    await js(t => window.api.entity.save('treasure', t), { id: 'market-coins', money: { text: 'a purse', gp: 120 }, locationId: 'market', createdAt: now, updatedAt: now })
    await sleep(500)

    const pageName = () => js(() => document.querySelector('.location-banner .location-name')?.textContent)
    const onPage = name => until(n => document.querySelector('.location-banner .location-name')?.textContent === n, 'the page of ' + name, name)
    const pin = id => `.location-map .map-pin[data-id="${id}"]`
    // The map's view (the box's place on screen, its zoom and pan, its turn), and where an image point shows (as
    // toScreen in src/common/location-map.ts), in the box (screenOf) and on the screen (screenAt).
    const mapView = () => js(() => { const m = document.querySelector('.location-map'), r = m.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, scale: +m.dataset.scale, x: +m.dataset.x, y: +m.dataset.y, rotation: +m.dataset.rotation } })
    const screenOf = (p, img, v) => {
      const r = v.rotation === 90 ? { x: 1 - p.y, y: p.x } : v.rotation === 180 ? { x: 1 - p.x, y: 1 - p.y } : v.rotation === 270 ? { x: p.y, y: 1 - p.x } : p
      const s = v.rotation % 180 ? { w: img.h, h: img.w } : img
      return { x: v.x + r.x * s.w * v.scale, y: v.y + r.y * s.h * v.scale }
    }
    const screenAt = async (p, img) => { const v = await mapView(); const s = screenOf(p, img, v); return { x: v.left + s.x, y: v.top + s.y } }
    const center = sel => js(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, sel)
    const mouse = (sel, type, opts = {}) => js((s, t, o) => { const el = document.querySelector(s); const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: t === 'contextmenu' ? 2 : 0, ...o })) }, sel, type, opts)
    // Types into the field being edited in place (all of it selected), then Enter.
    const typeInPlace = text => js(t => { const el = document.activeElement; document.execCommand('insertText', false, t); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) }, text)

    // ── Locations is for reference and editing (2026-12-11): it opens at the top level the first time (never where the
    // party is: both PCs are in the Nave), and shows no party state: no PC chips, party line or The party is here ──
    await nav('Locations')
    await onPage('Drowned Bell')
    await until(p => !!document.querySelector(p), 'the town\'s pin', pin('town'))
    const noParty = () => js(() => [document.querySelectorAll('.location-page .party-chip:not(.npc-chip)').length, !!document.querySelector('.location-party-mark, .location-party-here, .location-fact-pcs, .map-exit, .location-holder-chips')].join())
    if (await noParty() !== '0,false') fail('The Locations page shows where the PCs are: ' + await noParty())
    // The town's page, then the chapel's: the Nave, a room (no map, nothing inside: no page of its own), is selected on
    // the chapel's page (its map a sketch).
    await mouse(pin('town'), 'dblclick')
    await onPage('Harrowmere')
    await until(p => !!document.querySelector(p), 'the chapel\'s pin', pin('chapel'))
    await mouse(pin('chapel'), 'dblclick')
    await onPage('Old Chapel')
    await until(p => !!document.querySelector(p), 'the Nave\'s pin', pin('nave'))
    await mouse(pin('nave'), 'click')
    await until(() => !!document.querySelector('.location-map .location-map-layer.sketch') && document.querySelector('.location-map .map-pin.selected')?.dataset.id === 'nave' && document.querySelector('.location-summary .location-summary-name')?.textContent === 'Nave', 'the Nave selected on the chapel\'s sketch')
    if (await noParty() !== '0,false') fail('The chapel\'s page shows where the PCs are: ' + await noParty())
    if (await js(() => [...document.querySelectorAll('.location-summary .location-fact')].some(f => f.classList.contains('location-fact-pcs')))) fail('The Nave\'s summary has a PCs line')
    // The sidebar's Locations comes back to the page last shown (the chapel's), from another page.
    await nav('Story')
    await until(() => !!document.querySelector('.story-page .story-bar'), 'the Story page')
    await nav('Locations')
    await onPage('Old Chapel')
    await mouse(pin('nave'), 'click')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Nave', 'the Nave selected again')
    // A room's summary has no open icon, but the three ways to give it a page; double click on its pin keeps it selected.
    if (await js(() => !!document.querySelector('.location-summary .location-summary-open'))) fail('A room\'s summary has an open icon')
    if (await js(() => [...document.querySelectorAll('.location-summary-adds button')].map(b => b.textContent).join()) !== '+ Map image,Sketch layout,+ Place inside') fail('A room\'s summary lacks its + buttons: ' + await js(() => [...document.querySelectorAll('.location-summary-adds button')].map(b => b.textContent).join()))
    await sleep(200)
    await screenshot('out/locations-room-selected.png')
    await mouse(pin('nave'), 'dblclick')
    await sleep(300)
    if (await pageName() !== 'Old Chapel' || await js(() => document.querySelector('.location-summary .location-summary-name')?.textContent) !== 'Nave') fail('Double click on a room\'s pin left its container\'s page')
    // The back arrow goes up a level at a time, selecting the place it came from.
    if (await js(() => document.querySelector('.location-map-up').getAttribute('aria-label')) !== 'Back to Harrowmere') fail('The back arrow is not labelled with the place holding it')
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Harrowmere')
    await until(() => document.querySelector('.location-map .map-pin.selected')?.dataset.id === 'chapel', 'the chapel selected on the town\'s map')
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Drowned Bell')

    // ── The top level: the adventure's root, a place like any other (named after the adventure to start with): its map
    // with the top-level places as pins, placed from mapPos; one not placed waits in the tray; its own description ──
    await until(() => !!document.querySelector('.location-map .location-map-image') && document.querySelectorAll('.location-map .map-pin').length === 2, 'the root\'s map and its pins')
    if (await js(() => !!document.querySelector('.location-map-up'))) fail('The top level has a back arrow')
    if (await js(() => !!document.querySelector('.location-banner .location-party-here'))) fail('The top level still has The party is here')
    // What players see is the dashboard's (its tab's place's art, or its map; an event's art): no Player window icons here.
    if (await js(() => !!document.querySelector('.location-show, .location-show-map'))) fail('The Location page still sends a place to the Player window')
    if (await js(() => document.querySelectorAll('.location-banner .location-path-link').length)) fail('The top level shows a path')
    await key('Escape')
    await until(() => document.querySelector('.location-here .location-notes')?.textContent.includes('A drowned coast of fens and wrecks.'), 'the root\'s own description in the pane')
    // Renamed by double click as any place (the setting's name, not the adventure's): the paths under it follow.
    await mouse('.location-banner .location-name', 'dblclick')
    await until(() => document.activeElement?.closest('.location-banner .location-name'), 'the root\'s name being edited')
    await typeInPlace('Drowned Coast')
    await onPage('Drowned Coast')
    if (!await js(async () => (await window.api.adventure.list()).some(a => a.name === 'Drowned Bell'))) fail('Renaming the root renamed the adventure')
    await sleep(300)
    await screenshot('out/locations-root.png')
    await js(() => document.querySelector('.location-map .map-pin[data-id="town"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await onPage('Harrowmere')
    if (await js(() => [...document.querySelectorAll('.location-banner .location-path-link')].map(a => a.textContent).join(' > ')) !== 'Drowned Coast') fail('The town\'s path does not start at the root')
    await js(async id => { const r = await window.api.entity.get('location', id); await window.api.entity.save('location', { ...r, name: 'Drowned Bell', updatedAt: new Date().toISOString() }) }, rootId)
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Drowned Bell')
    // The map box fits the window under the banner (the page never scrolls), the whole map fitted and centred in it.
    const fit = await js(() => {
      const main = document.querySelector('.location-page').parentElement, m = document.querySelector('.location-map').getBoundingClientRect(), l = document.querySelector('.location-map-layer').getBoundingClientRect()
      return { scrolls: main.scrollHeight > main.clientHeight || document.querySelector('.location-main').scrollHeight > document.querySelector('.location-main').clientHeight, inWindow: m.bottom <= innerHeight + 1,
        inside: l.left >= m.left - 1 && l.right <= m.right + 1 && l.top >= m.top - 1 && l.bottom <= m.bottom + 1, touches: Math.abs(l.width - m.width) < 2 || Math.abs(l.height - m.height) < 2,
        centred: Math.abs((l.left + l.right) - (m.left + m.right)) < 2 && Math.abs((l.top + l.bottom) - (m.top + m.bottom)) < 2 }
    })
    if (fit.scrolls || !fit.inWindow || !fit.inside || !fit.touches || !fit.centred) fail('The map does not fit the window, fitted and centred: ' + JSON.stringify(fit))
    // Pins sit at their image coordinates (the 800x600 adventure map).
    const v0 = await mapView()
    const townAt = await js(s => { const p = document.querySelector(s); return { left: parseFloat(p.style.left), top: parseFloat(p.style.top) } }, pin('town'))
    const want = screenOf({ x: 0.4, y: 0.5 }, { w: 800, h: 600 }, v0)
    if (Math.abs(townAt.left - want.x) > 0.5 || Math.abs(townAt.top - want.y) > 0.5) fail('The town pin is not at its mapPos: ' + JSON.stringify({ townAt, want }))
    // The places not on the map wait in a strip along the box's top, right of the back arrow's corner.
    const strip = await js(() => { const t = document.querySelector('.location-map-strip .location-tray'), m = document.querySelector('.location-map').getBoundingClientRect(); return t && { text: t.textContent, top: t.getBoundingClientRect().top - m.top } })
    if (!strip?.text.includes('Sunken Abbey') || strip.top > 12) fail('The unplaced place is not in the strip at the top of the map: ' + JSON.stringify(strip))
    if (await noParty() !== '0,false') fail('The top level shows where the PCs are: ' + await noParty())
    // Click selects: the right pane shows it; Esc deselects, as does a click on the map's background.
    await js(() => document.querySelector('.location-map .map-pin[data-id="fen"]').click())
    // A place with almost nothing (no encounter, treasure, PCs, connections or places): no fact lines, no level.
    if (await js(() => document.querySelectorAll('.location-summary .location-fact').length || document.querySelector('.location-summary .location-encounter-level'))) fail('The marsh\'s summary shows facts it hasn\'t')
    if (await js(() => document.querySelector('.location-summary .location-summary-hidden')?.getAttribute('aria-label')) !== 'Shown to players') fail('The marsh\'s eye toggle is wrong')
    await sleep(200)
    await screenshot('out/locations-summary-empty.png')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Blackfen Marsh' && document.querySelector('.map-pin[data-id="fen"]').classList.contains('selected'), 'the marsh in the right pane')
    await key('Escape')
    await until(() => !document.querySelector('.location-summary') && !!document.querySelector('.location-here .location-notes'), 'nothing selected: the root\'s own pane')
    await js(() => document.querySelector('.location-map .map-pin[data-id="town"]').click())
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Harrowmere', 'the town in the right pane')
    // Its facts, a line each led by an icon: its places (it has a map); no PCs line (where they are is Play's), no
    // encounter, treasure or connections, so no lines for them; the story event there (Events here). Hidden is the eye in its header.
    const townFacts = await js(() => ({
      kinds: [...document.querySelectorAll('.location-summary .location-fact')].map(l => l.className.replace('location-fact location-fact-', '')).join(),
      pcs: document.querySelector('.location-fact-pcs')?.textContent, chips: [...document.querySelectorAll('.location-fact-pcs .party-chip.inside')].map(c => c.dataset.pc).join(),
      inside: document.querySelector('.location-fact-inside')?.textContent, map: !!document.querySelector('.location-fact-inside .location-fact-map'),
      hidden: document.querySelector('.location-summary .location-summary-hidden')?.getAttribute('aria-label'),
    }))
    if (townFacts.kinds !== 'part,events,inside' || townFacts.pcs !== undefined || townFacts.chips !== '' || townFacts.inside !== '4 places' || !townFacts.map || townFacts.hidden !== 'Shown to players')
      fail('The town\'s summary is wrong: ' + JSON.stringify(townFacts))
    // The eye hides it (shown while the PCs are there), and shows it again.
    await js(() => document.querySelector('.location-summary .location-summary-hidden').click())
    await until(() => window.api.entity.get('location', 'town').then(l => !l.revealed) && document.querySelector('.location-summary .location-summary-hidden')?.getAttribute('aria-label') === 'Hidden from players (shown while PCs are there)', 'the town hidden by the eye')
    await js(() => document.querySelector('.location-summary .location-summary-hidden').click())
    await until(() => window.api.entity.get('location', 'town').then(l => l.revealed === true), 'the town shown again')
    await sleep(300)
    await screenshot('out/locations-top.png')
    const townPin = await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left - 30), y: Math.round(r.top - 10), width: Math.round(r.width + 60), height: Math.round(r.height + 20) } }, pin('town'))
    await shot(win, 'out/locations-pin-closeup.png', townPin)
    await mouse('.location-map', 'click', { clientX: (await center('.location-map')).x + 200, clientY: (await center('.location-map')).y + 150 })
    await until(() => !document.querySelector('.location-summary'), 'deselected by the map\'s background')
    // Double click opens its page.
    await mouse(pin('town'), 'dblclick')
    await onPage('Harrowmere')

    // ── The town: pins with keys, the hidden inn faded, the chapel's encounter badge; the table in the same box ──
    await until(() => document.querySelectorAll('.location-map .map-pin').length === 3, 'the town\'s pins')
    const marks = await js(() => [...document.querySelectorAll('.location-map .map-pin')].map(p => `${p.querySelector('.map-pin-label').textContent}${p.classList.contains('hidden-pin') ? ' hidden' : ''}${p.querySelector('.map-pin-hidden') ? ' eye-off' : ''}${p.querySelector('.map-pin-badge') ? ' badge' : ''}`).join('; '))
    // On a map image (2026-12-11) nothing is drawn over the printed key (no ring, no face: an invisible hit box); the
    // pin is its name label, just under the point, centred on it, the key in its tooltip; the hidden mark and the
    // difficulty dot sit in the label, before the name.
    if (marks !== 'Market Square; Tidewatch Inn hidden eye-off; Old Chapel badge') fail('The town\'s pins are wrong: ' + marks)
    if (await js(() => [...document.querySelectorAll('.location-map .map-pin')].some(p => !p.classList.contains('printed') || p.querySelector('.map-pin-marker, .map-pin-face, .map-pin-key') || !p.querySelector('.map-pin-hit')))) fail('A pin on a map image draws a marker, a face or a key')
    if (await js(() => [...document.querySelectorAll('.location-map .map-pin')].some(p => (p.querySelector('.map-pin-badge, .map-pin-hidden') && !p.querySelector('.map-pin-badge, .map-pin-hidden').closest('.map-pin-label .map-pin-marks'))))) fail('A printed pin\'s dot or eye-off is not in its label')
    { const hit = await js(() => { const h = getComputedStyle(document.querySelector('.location-map .map-pin[data-id="market"] .map-pin-hit')); return [h.backgroundColor, h.borderTopStyle, h.boxShadow].join('|') })
      if (hit !== 'rgba(0, 0, 0, 0)|none|none') fail('The hit box over a printed key is drawn: ' + hit) }
    if (await js(() => document.querySelector('.location-map .map-pin[data-id="market"]').title) !== 'Market Square (T1)') fail('A printed pin\'s tooltip is not its reference: ' + await js(() => document.querySelector('.location-map .map-pin[data-id="market"]').title))
    const labelUnder = id => js(s => {
      const p = document.querySelector(s), m = document.querySelector('.location-map').getBoundingClientRect(), l = p.querySelector('.map-pin-label').getBoundingClientRect(), h = p.querySelector('.map-pin-hit').getBoundingClientRect()
      const x = m.left + parseFloat(p.style.left), y = m.top + parseFloat(p.style.top)
      return { dx: l.left + l.width / 2 - x, top: l.top - y, r: h.width / 2, centred: Math.abs(h.left + h.width / 2 - x) < 0.6 && Math.abs(h.top + h.height / 2 - y) < 0.6 }
    }, pin(id))
    { const u = await labelUnder('market'); if (Math.abs(u.dx) > 1 || Math.abs(u.top - u.r - 2) > 1 || !u.centred) fail('A printed pin\'s label is not just under its point (half the key down), centred: ' + JSON.stringify(u)) }
    // The printed key is a handle too (the DM, 2026-12-11: "the key itself should still be clickable in all cases"):
    // what is under the key's centre is the pin's hit box, with the grab cursor; a click there selects the pin.
    {
      const k = await js(s => { const h = document.querySelector(s + ' .map-pin-hit'), r = h.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, el = document.elementFromPoint(x, y); return { x, y, on: el?.closest('.map-pin')?.dataset.id, hit: !!el?.closest('.map-pin-hit'), cursor: getComputedStyle(h).cursor } }, pin('market'))
      if (k.on !== 'market' || !k.hit || k.cursor !== 'grab') fail('The printed key is not the pin\'s handle: ' + JSON.stringify(k))
      await js(k => document.elementFromPoint(k.x, k.y).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: k.x, clientY: k.y })), k)
      await until(s => document.querySelector(s)?.classList.contains('selected'), 'the pin selected by a click on its key', pin('market'))
      await js(() => document.querySelector('.location-map').click())
      await until(() => !document.querySelector('.location-map .map-pin.selected'), 'deselected')
    }
    // A place named nothing, its key printed on the map: no label, only the hit box, its tooltip saying what it is.
    await js(l => window.api.entity.save('location', l), { id: 'nameless', name: '', parentId: 'town', key: '9', mapPos: { x: 0.8, y: 0.2 }, revealed: true, createdAt: now, updatedAt: now })
    await until(s => !!document.querySelector(s), 'the nameless place\'s pin', pin('nameless'))
    { const n = await js(s => { const p = document.querySelector(s); return { label: !!p.querySelector('.map-pin-label'), hit: !!p.querySelector('.map-pin-hit'), title: p.title } }, pin('nameless'))
      if (n.label || !n.hit || n.title !== 'Unnamed location (T9)') fail('A printed pin named nothing is not its hit box alone: ' + JSON.stringify(n)) }
    await js(() => window.api.entity.delete('location', 'nameless'))
    await until(s => !document.querySelector(s), 'the nameless place gone', pin('nameless'))
    // The tray draws each place as its pin would be on this map (on a map image its label alone, no ring: its key, as
    // none is printed under it, then its name).
    { const t = await js(() => { const p = document.querySelector('.location-map-strip .location-tray .location-tray-place[data-id="gallows"] .map-pin'); return p && { printed: p.classList.contains('printed'), marker: !!p.querySelector('.map-pin-marker, .map-pin-hit'), key: p.querySelector('.map-pin-label .map-pin-key')?.textContent, name: p.querySelector('.map-pin-name')?.textContent } })
      if (JSON.stringify(t) !== JSON.stringify({ printed: true, marker: false, key: 'T4', name: 'Gallows Hill' })) fail('The unplaced place is not in the strip as its label with its key: ' + JSON.stringify(t)) }
    // The pane shows the town itself: its description, Events here (the story events there, not those mentioning it), then + for what it has none of.
    if (await js(() => document.querySelector('.location-here .location-notes')?.textContent) !== 'A fishing town on a drowned coast.') fail('The pane does not show the town\'s description')
    if (await js(() => document.querySelector('.location-here-facts .location-fact-events')?.textContent) !== 'Wreckers on the road') fail('The pane does not list the event linking the town: ' + await js(() => document.querySelector('.location-here-facts .location-fact-events')?.textContent))
    if (await js(() => document.querySelector('.location-here-facts .location-fact-events .location-fact-icon')?.title) !== 'Events here') fail('Events here has no icon tooltip')
    if (await js(() => !!document.querySelector('.location-events, .location-add-event'))) fail('The Location page still has events of its own')
    if (await js(() => [...document.querySelectorAll('.location-adds button')].map(b => b.textContent).join()) !== '+ Encounter,+ Skill challenge,+ Trap,+ Treasure') fail('The add buttons are wrong: ' + await js(() => [...document.querySelectorAll('.location-adds button')].map(b => b.textContent).join()))
    await sleep(300)
    await screenshot('out/locations-town.png')
    const layout = () => js(() => { const b = document.querySelector('.location-places-box').getBoundingClientRect(), t = document.querySelector('.location-view-toggle').getBoundingClientRect(), u = document.querySelector('.location-map-up').getBoundingClientRect(), n = document.querySelector('.location-new-place').getBoundingClientRect(); return [b.top, b.height, b.width, t.left, t.top, u.left, u.top, n.left, n.top].map(Math.round).join() })
    const before = await layout()
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => document.querySelectorAll('.location-table .location-row').length === 4, 'the table')
    if (await layout() !== before) fail('The table moved the page: ' + before + ' -> ' + await layout())
    const tableRows = () => js(() => [...document.querySelectorAll('.location-table .location-row')].map(r => [...r.children].map(c => c.textContent.trim()).join('|')).join('\n'))
    // The chapel's encounter shows its level once main has resolved its rows (a moment under load): the number alone, then
    // its difficulty (the column's header says what the number is: labels don't go in table cells).
    for (let i = 0; i < 50 && !/T3\|Old Chapel · 2 inside\|\d+/.test(await tableRows()); i++) await sleep(100)
    const rows = await tableRows()
    // Who: no PC chips (where the PCs are is Play's), NPCs only.
    if (!rows.includes('T1|Market Square|–|120 gp|') || !/T3\|Old Chapel · 2 inside\|\d+[A-Za-z]+\|–\|\|–/m.test(rows)) fail('The table rows are wrong:\n' + rows)
    await sleep(300)
    await screenshot('out/locations-town-table.png')
    // Double click a key to edit it: typed as shown, the map's letter stripped; a key used twice is flagged. The map's
    // letter stays where it was while the number is edited, and the number's field starts where the number was.
    const innKey = () => js(() => { const k = document.querySelector('.location-row[data-id="inn"] .location-key'), n = k.querySelector('.in-place-shown, [contenteditable]'), f = k.querySelector('.in-place-fixed'); return { letter: f?.textContent, letterLeft: f?.getBoundingClientRect().left, numberLeft: n?.getBoundingClientRect().left } })
    const innBefore = await innKey()
    await mouse('.location-row[data-id="inn"] .location-key', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Key', 'the key being edited')
    const innEditing = await innKey()
    if (innBefore.letter !== 'T' || innEditing.letter !== 'T' || Math.abs(innEditing.letterLeft - innBefore.letterLeft) > 0.5 || Math.abs(innEditing.numberLeft - innBefore.numberLeft) > 0.5) fail('Editing a key moved it or lost its letter: ' + JSON.stringify({ innBefore, innEditing }))
    if (await js(() => document.activeElement.textContent) !== '2') fail('The key field does not hold the number alone')
    await typeInPlace('T3')
    await until(() => window.api.entity.get('location', 'inn').then(l => l.key === '3'), 'the key saved without its letter')
    await until(() => document.querySelectorAll('.location-table .location-key .level-warning').length === 2, 'the duplicate key warnings')
    // Every warning says what is wrong and what to do, in its tooltip.
    const warningTitles = await js(() => [...document.querySelectorAll('.level-warning')].map(w => w.title))
    if (!warningTitles.length || !warningTitles.every(t => t === 'Two places on this map are T3: give one of them another key')) fail('A warning without its tooltip: ' + JSON.stringify(warningTitles))
    // The map's key letter, before + Place: double click to change it, one letter upper-cased; the keys follow. A letter
    // another map has is fine (books reuse letters across maps): no warning; anything but one letter puts it back.
    if (await js(() => document.querySelector('.location-key-letter')?.textContent) !== 'T') fail('The key letter is not shown')
    await mouse('.location-key-letter .location-key', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Key letter', 'the key letter being edited')
    await typeInPlace('h')
    await until(() => window.api.entity.get('location', 'town').then(l => l.keyPrefix === 'H'), 'the key letter saved upper-cased')
    await until(() => [...document.querySelectorAll('.location-table .location-row .location-key')].some(k => k.textContent === 'H3'), 'the keys following the letter')
    await sleep(200)
    await shot(win, 'out/locations-key-letter.png', await js(() => { const r = document.querySelector('.location-places-box').getBoundingClientRect(); return { x: Math.round(r.right - 260), y: Math.round(r.top), width: 260, height: 90 } }))
    await mouse('.location-key-letter .location-key', 'dblclick')
    await typeInPlace('C')
    await until(() => window.api.entity.get('location', 'town').then(l => l.keyPrefix === 'C'), "a letter the chapel's map has too, kept")
    await sleep(200)
    if (await js(() => !!document.querySelector('.location-key-letter .level-warning, .location-map-corner .level-warning'))) fail('A key letter another map has is still flagged')
    await mouse('.location-key-letter .location-key', 'dblclick')
    await typeInPlace('TT')
    await sleep(300)
    if ((await get('town')).keyPrefix !== 'C') fail('More than one letter changed the key letter')
    await mouse('.location-key-letter .location-key', 'dblclick')
    await typeInPlace('T')
    await until(() => window.api.entity.get('location', 'town').then(l => l.keyPrefix === 'T'), 'the key letter back')
    // In the table too a click outside its rows deselects.
    await js(() => document.querySelector('.location-row[data-id="market"]').click())
    await until(() => !!document.querySelector('.location-summary'), 'the market selected in the table')
    // Selection is the row's background, never its text: the selected row's cells weigh what the others' do.
    const weights = await js(() => [...document.querySelectorAll('.location-table .location-row')].map(r => ({ on: r.getAttribute('aria-selected') === 'true', w: getComputedStyle(r.querySelector('.location-row-name')).fontWeight, bg: getComputedStyle(r).backgroundColor })))
    const on = weights.find(w => w.on), off = weights.find(w => !w.on)
    if (!on || !off || on.w !== off.w || on.bg === off.bg) fail('The selected place row changes its text or not its background: ' + JSON.stringify(weights))
    await js(() => document.querySelector('.location-table-box').click())
    await until(() => !document.querySelector('.location-summary') && !!document.querySelector('.location-here'), 'deselected by a click on the table\'s background')
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => document.querySelectorAll('.location-map .map-pin .level-warning').length === 2, 'the duplicate key warnings on the pins')
    if (await layout() !== before) fail('The map moved the page coming back: ' + before + ' -> ' + await layout())

    // ── Pins move by a plain drag (past a few pixels of slack: a smaller one stays a click), and get selected; Ctrl+Z
    // puts the move back; the grab cursor on a pin ──
    // A drag of a pin's marker by (dx, dy), its click (if any) dispatched in the same task as the release, as a browser does.
    const drag = async (id, dx, dy, click = false) => {
      const c = await center(pin(id) + ' :is(.map-pin-hit, .map-pin-marker)')
      await js((s, c, dx, dy, click) => {
        const el = document.querySelector(s)
        const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true })
        el.dispatchEvent(ev('pointerdown', c.x, c.y))
        window.dispatchEvent(ev('pointermove', c.x + dx / 2, c.y + dy / 2))
        window.dispatchEvent(ev('pointermove', c.x + dx, c.y + dy))
        window.dispatchEvent(ev('pointerup', c.x + dx, c.y + dy))
        if (click) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: c.x + dx, clientY: c.y + dy }))
      }, pin(id) + ' :is(.map-pin-hit, .map-pin-marker)', c, dx, dy, click)
    }
    if (await js(s => getComputedStyle(document.querySelector(s + ' :is(.map-pin-hit, .map-pin-marker)')).cursor, pin('market')) !== 'grab') fail('A pin does not show the grab cursor')
    await drag('market', 2, 1, true)
    await until(s => document.querySelector(s)?.classList.contains('selected'), 'a tiny drag selecting the pin (a click)', pin('market'))
    await sleep(300)
    if (JSON.stringify((await get('market')).mapPos) !== JSON.stringify({ x: 0.45, y: 0.4 })) fail('A drag under the slack moved a pin')
    await js(() => document.querySelector('.location-map').click())
    await until(() => !document.querySelector('.location-map .map-pin.selected'), 'deselected by a click on the map')
    await drag('market', 120, 60, true)
    await until(() => window.api.entity.get('location', 'market').then(l => l.mapPos.x > 0.5 && l.mapPos.y > 0.45), 'the pin moved by a plain drag')
    await until(s => document.querySelector(s)?.classList.contains('selected'), 'the moved pin selected', pin('market'))
    await key('z', { ctrlKey: true })
    await until(() => window.api.entity.get('location', 'market').then(l => l.mapPos.x === 0.45 && l.mapPos.y === 0.4), 'the move undone')
    // The label is the handle: a plain drag on it moves the pin by the drag (the point keeps its offset from the
    // pointer, no jump), the label staying under it; selected, the label's background is the highlight, its text unchanged.
    {
      const v = await mapView(), before = await labelUnder('market')
      const look = () => js(s => { const cs = getComputedStyle(document.querySelector(s + ' .map-pin-label')); return { bg: cs.backgroundColor, weight: cs.fontWeight, size: cs.fontSize, color: cs.color } }, pin('market'))
      await js(() => document.querySelector('.location-map').click())
      await until(() => !document.querySelector('.location-map .map-pin.selected'), 'nothing selected')
      const off = await look()
      const c = await center(pin('market') + ' .map-pin-label')
      await js((s, c) => {
        const el = document.querySelector(s)
        const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true })
        el.dispatchEvent(ev('pointerdown', c.x, c.y))
        window.dispatchEvent(ev('pointermove', c.x + 30, c.y + 15))
        window.dispatchEvent(ev('pointermove', c.x + 60, c.y + 30))
        window.dispatchEvent(ev('pointerup', c.x + 60, c.y + 30))
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: c.x + 60, clientY: c.y + 30 }))
      }, pin('market') + ' .map-pin-label', c)
      const want = { x: 0.45 + 60 / (v.scale * 900), y: 0.4 + 30 / (v.scale * 600) }
      await until(w => window.api.entity.get('location', 'market').then(l => Math.abs(l.mapPos.x - w.x) < 0.002 && Math.abs(l.mapPos.y - w.y) < 0.002), 'the pin moved by its label\'s drag, by the drag', want)
      await until(s => document.querySelector(s)?.classList.contains('selected'), 'the pin dragged by its label selected', pin('market'))
      await sleep(200)
      const after = await labelUnder('market'), on = await look()
      if (Math.abs(after.dx - before.dx) > 1 || Math.abs(after.top - before.top) > 1) fail('The label did not keep its place under the point: ' + JSON.stringify({ before, after }))
      if (on.bg === off.bg || on.weight !== off.weight || on.size !== off.size || on.color !== off.color) fail('Selecting a printed pin does not highlight its label\'s background alone: ' + JSON.stringify({ off, on }))
      await shot(win, 'out/locations-printed-selected.png', await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left - 30), y: Math.round(r.top - 30), width: Math.round(r.width + 60), height: Math.round(r.height + 60) } }, pin('market') + ' .map-pin-label'))
      await key('z', { ctrlKey: true })
      await until(() => window.api.entity.get('location', 'market').then(l => l.mapPos.x === 0.45 && l.mapPos.y === 0.4), 'the label\'s move undone')
    }

    // ── Zoom and pan: the wheel zooms around the pointer (the image point under it stays put), a middle-button
    // drag pans (a left drag does not), + - 0 and the corner buttons zoom and fit; pins keep their screen size ──
    const townImg = { w: 900, h: 600 }
    const v1 = await mapView()
    const markerW = () => js(s => document.querySelector(s + ' :is(.map-pin-hit, .map-pin-marker)').getBoundingClientRect().width, pin('market'))
    const labelFont = () => js(s => getComputedStyle(document.querySelector(s + ' .map-pin-label')).fontSize, pin('market'))
    const [w1, f1] = [await markerW(), await labelFont()]
    const under = { x: 0.3, y: 0.6 }
    const at = await screenAt(under, townImg)
    await js(p => document.querySelector('.location-map').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -300, clientX: p.x, clientY: p.y })), at)
    await until(s => +document.querySelector('.location-map').dataset.scale > s * 1.2, 'the map zoomed in by the wheel', v1.scale)
    const stays = await screenAt(under, townImg)
    if (Math.hypot(stays.x - at.x, stays.y - at.y) > 1) fail('The wheel did not zoom around the pointer: ' + JSON.stringify({ at, stays }))
    // Markers (a printed pin's hit box over its key) are sized with the map (@common/pin-size), never under 12px; labels
    // stay screen-sized. Fitted, the town's key box may sit at the 12px floor: then zoomed in it is only bigger.
    { const v = await mapView(), w2 = await markerW(), clamped = w1 < 12.5, want = Math.max(12, w1 / v1.scale * v.scale)
      if (w1 < 11.5 || (clamped ? w2 <= w1 + 1 : Math.abs(w2 - want) > 1.5)) fail(`A pin did not scale with the map: ${w1} at ${v1.scale}, ${w2} at ${v.scale}`) }
    if (await labelFont() !== f1) fail('A pin\'s label changed its size with the zoom')
    if (await js(() => { const main = document.querySelector('.location-page').parentElement; return main.scrollHeight > main.clientHeight })) fail('Zooming scrolled the page')
    await sleep(200)
    await screenshot('out/locations-zoomed.png')
    const v2 = await mapView()
    const from = await screenAt({ x: 0.92, y: 0.92 }, townImg)
    // A drag on the empty map with `button` (0 left, 1 middle), from p by (dx, dy), on `on` (default the map); with
    // `click`, the click a release makes, in the same task (as a browser does).
    const dragOn = (p, dx, dy, button, on = '.location-map', ctrlKey = false, click = false) => js((p, dx, dy, button, on, ctrlKey, click) => {
      const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button, buttons: button === 1 ? 4 : 1, pointerId: 1, isPrimary: true, ctrlKey })
      const el = document.elementFromPoint(p.x, p.y)?.closest(on) ? document.elementFromPoint(p.x, p.y) : document.querySelector(on)
      el.dispatchEvent(ev('pointerdown', p.x, p.y))
      window.dispatchEvent(ev('pointermove', p.x + dx / 2, p.y + dy / 2))
      window.dispatchEvent(ev('pointermove', p.x + dx, p.y + dy))
      window.dispatchEvent(ev('pointerup', p.x + dx, p.y + dy))
      if (click) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x + dx, clientY: p.y + dy }))
    }, p, dx, dy, button, on, ctrlKey, click)
    const viewNow = () => js(() => { const m = document.querySelector('.location-map'); return { x: +m.dataset.x, y: +m.dataset.y } })
    // A plain left drag on the empty map neither pans nor selects (nor deselects: the click it ends in does nothing).
    await js(s => document.querySelector(s).click(), pin('market'))
    await until(s => document.querySelector(s)?.classList.contains('selected'), 'the market selected', pin('market'))
    await dragOn(from, 60, 40, 0, '.location-map', false, true)
    await sleep(200)
    { const v = await viewNow(); if (Math.abs(v.x - v2.x) > 0.5 || Math.abs(v.y - v2.y) > 0.5) fail('A plain left drag panned the map') }
    if (!await js(s => document.querySelector(s)?.classList.contains('selected'), pin('market'))) fail('A left drag on the empty map changed the selection')
    // Ctrl no longer pans: a Ctrl+left drag on the empty map does nothing either.
    await dragOn(from, -30, 25, 0, '.location-map', true)
    await sleep(200)
    { const v = await viewNow(); if (Math.abs(v.x - v2.x) > 0.5 || Math.abs(v.y - v2.y) > 0.5) fail('A Ctrl+left drag panned the map') }
    await js(() => document.querySelector('.location-map').click())
    // A middle-button drag pans (anywhere: from a pin too).
    await dragOn(from, 60, 40, 1)
    await until(v => { const m = document.querySelector('.location-map'); return Math.abs(+m.dataset.x - v.x - 60) < 0.5 && Math.abs(+m.dataset.y - v.y - 40) < 0.5 }, 'the map panned by a middle drag', v2)
    {
      const v = await viewNow(), at = await js(s => { const r = document.querySelector(s + ' :is(.map-pin-hit, .map-pin-marker)').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, pin('market'))
      const before = await js(() => window.api.entity.get('location', 'market').then(l => JSON.stringify(l.mapPos)))
      await dragOn(at, -20, -10, 1, '.map-pin')
      await until(v => Math.abs(+document.querySelector('.location-map').dataset.x - v.x + 20) < 0.5, 'a middle drag from a pin panning', v)
      if (await js(() => window.api.entity.get('location', 'market').then(l => JSON.stringify(l.mapPos))) !== before) fail('A middle drag from a pin moved it')
    }
    // Space doesn't pan: a left drag with it held does nothing.
    {
      const v4 = await viewNow()
      await js(() => document.querySelector('.location-map').focus())
      await key(' ')
      await sleep(150)
      await dragOn(from, -30, 25, 0)
      await sleep(200)
      await js(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true })))
      { const v = await viewNow(); if (Math.abs(v.x - v4.x) > 0.5 || Math.abs(v.y - v4.y) > 0.5) fail('Space+drag panned the map') }
    }
    await js(() => document.querySelector('.location-map').focus())
    await key('0')
    await until(s => Math.abs(+document.querySelector('.location-map').dataset.scale - s) < 1e-6, 'the map fitted again by 0', v1.scale)
    await key('+')
    await until(s => Math.abs(+document.querySelector('.location-map').dataset.scale - s * 1.25) < 1e-6, 'the map zoomed by +', v1.scale)
    await js(() => document.querySelector('.location-map-tools [aria-label="Fit"]').click())
    await until(s => Math.abs(+document.querySelector('.location-map').dataset.scale - s) < 1e-6, 'the map fitted by its button', v1.scale)

    // ── Rotate: a quarter turn clockwise, stored on the location; pins keep their image positions; a click (Move pin)
    // lands at the right image point under the turn and the zoom ──
    await js(() => document.querySelector('.location-map-tools [aria-label="Rotate"]').click())
    await until(() => window.api.entity.get('location', 'town').then(l => l.mapRotation === 90) && document.querySelector('.location-map')?.dataset.rotation === '90', 'the map turned a quarter')
    const v3 = await mapView()
    // Turned, the 900x600 map stands 600x900: fitted to the box's height.
    if (Math.abs(v3.scale - Math.min(v3.w / 600, v3.h / 900)) > 1e-6) fail('Fit does not account for the turn: ' + JSON.stringify(v3))
    const marketAt = await js(s => { const p = document.querySelector(s); return { x: parseFloat(p.style.left), y: parseFloat(p.style.top) } }, pin('market'))
    const marketWant = screenOf({ x: 0.45, y: 0.4 }, townImg, v3)
    if (Math.hypot(marketAt.x - marketWant.x, marketAt.y - marketWant.y) > 0.5) fail('A pin does not keep its image position under the turn: ' + JSON.stringify({ marketAt, marketWant }))
    await js(() => document.querySelector('.location-map').focus())
    await key('+')
    await mouse(pin('inn'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the inn\'s menu')
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent.startsWith('Move pin')).click())
    await until(() => document.querySelector('.location-map')?.classList.contains('placing'), 'Move pin')
    const target = await screenAt({ x: 0.6, y: 0.2 }, townImg)
    await js(p => document.querySelector('.location-map').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y })), target)
    await until(() => window.api.entity.get('location', 'inn').then(l => Math.abs(l.mapPos.x - 0.6) < 0.002 && Math.abs(l.mapPos.y - 0.2) < 0.002), 'the inn placed at the image point clicked under the turn')
    await sleep(200)
    await screenshot('out/locations-rotated.png')
    await key('z', { ctrlKey: true })
    await until(() => window.api.entity.get('location', 'inn').then(l => l.mapPos.x === 0.25 && l.mapPos.y === 0.65), 'the move undone')
    await js(() => document.querySelector('.location-map-tools [aria-label="Fit"]').click())

    // ── Renumber: an in-app dialog listing each change, in reading order ──
    await js(() => document.querySelector('.location-more').click())
    await until(() => [...document.querySelectorAll('.location-menu [role="menuitem"]')].some(b => b.textContent === 'Renumber'), 'the page menu')
    await js(() => [...document.querySelectorAll('.location-menu [role="menuitem"]')].find(b => b.textContent === 'Renumber').click())
    await until(() => !!document.querySelector('.dialog-shell .location-renumber'), 'the Renumber dialog')
    const changes = await js(() => [...document.querySelectorAll('.location-renumber li')].map(l => l.textContent).join('; '))
    // Reading order: the chapel (y 0.3), the market (y 0.4), the inn (y 0.65, already 3); Gallows Hill, off the map, keeps 4.
    if (changes !== 'T3 → T1 Old Chapel; T1 → T2 Market Square') fail('The Renumber dialog lists the wrong changes: ' + changes)
    await sleep(200)
    await screenshot('out/locations-renumber.png')
    await js(() => document.querySelector('.location-renumber-apply').click())
    await until(() => Promise.all(['chapel', 'market', 'inn', 'gallows'].map(id => window.api.entity.get('location', id))).then(ls => ls.map(l => l.key).join() === '1,2,3,4'), 'the keys renumbered')
    await until(() => !document.querySelector('.level-warning'), 'no duplicate keys left')

    // ── The table's rows drag by their grip: the dropped row takes the number after the row above it (1 at the top) and
    // the plain numbers after it move up to the gap; a key like "2a" is never renumbered; Ctrl+Z puts them back ──
    const keysOf = () => js(() => Promise.all(['chapel', 'market', 'gallows', 'inn'].map(id => window.api.entity.get('location', id))).then(ls => ls.map(l => l.key).join()))
    await js(() => window.api.entity.get('location', 'gallows').then(l => window.api.entity.save('location', { ...l, key: '2a' })))
    const wasMap = await js(() => document.querySelector('.location-view-toggle').getAttribute('aria-label') === 'Show as a table')
    if (wasMap) await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => [...document.querySelectorAll('.location-table .location-row')].map(r => r.dataset.id).join() === 'chapel,market,gallows,inn', 'the table in key order')
    await js(() => {
      const grip = document.querySelector('.location-row[data-id="inn"] .drag-grip'), g = grip.getBoundingClientRect(), top = document.querySelector('.location-table .location-row').getBoundingClientRect().top
      const ev = (type, y) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: g.left + 3, clientY: y }))
      ev('pointerdown', g.top + 3)
    })
    await sleep(100)
    await js(() => {
      const grip = document.querySelector('.location-row[data-id="inn"] .drag-grip'), g = grip.getBoundingClientRect(), top = document.querySelector('.location-table .location-row').getBoundingClientRect().top
      const ev = (type, y) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: g.left + 3, clientY: y }))
      ev('pointermove', top + 2)
    })
    await sleep(100)
    await shot(win, 'out/locations-table-drag.png', await js(() => { const r = document.querySelector('.location-table').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: 360, height: 130 } }))
    await js(() => { const grip = document.querySelector('.location-row[data-id="inn"] .drag-grip'); grip.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, button: 0 })) })
    await until(() => Promise.all(['chapel', 'market', 'gallows', 'inn'].map(id => window.api.entity.get('location', id))).then(ls => ls.map(l => l.key).join() === '2,3,2a,1'), 'the keys renumbered by the drop')
    await until(() => [...document.querySelectorAll('.location-table .location-row')].map(r => r.dataset.id).join() === 'inn,chapel,gallows,market', 'the rows in their new order')
    await js(() => document.querySelector('.location-row[data-id="inn"]').focus())
    await key('z', { ctrlKey: true })
    await until(() => Promise.all(['chapel', 'market', 'gallows', 'inn'].map(id => window.api.entity.get('location', id))).then(ls => ls.map(l => l.key).join() === '1,2,2a,3'), 'the drop undone')
    if (await keysOf() !== '1,2,2a,3') fail('Ctrl+Z did not put the keys back: ' + await keysOf())
    await js(() => window.api.entity.get('location', 'gallows').then(l => window.api.entity.save('location', { ...l, key: '4' })))
    if (wasMap) await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => !document.querySelector('.level-warning'), 'the keys as they were')

    // ── Connections: a right drag from a pin to another connects them (no menu); Esc drops a drag; a plain right
    // click opens the menu on its release; the selected pin's link handle connects too; lines meet the pins' faces and follow the turn; labels, Secret, One-way; Connect to…
    // and stubs to places off the map; "Connected to" in the pane and the table ──
    const conns = () => js(() => window.api.entity.list('connection'))
    // A plain right click on a pin (a press, the menu event Linux sends with it, a release, no motion): the menu opens
    // on the release, not the press.
    {
      const c = await center(pin('market') + ' :is(.map-pin-hit, .map-pin-marker)')
      await js((s, c) => {
        const el = document.querySelector(s), ev = type => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, button: 2, buttons: 2, pointerId: 1, isPrimary: true })
        el.dispatchEvent(ev('pointerdown'))
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, button: 2 }))
      }, pin('market') + ' :is(.map-pin-hit, .map-pin-marker)', c)
      await sleep(200)
      if (await js(() => !!document.querySelector('.location-menu'))) fail('A right press opened the menu before its release')
      await js(c => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: c.x + 1, clientY: c.y, button: 2, pointerId: 1, isPrimary: true })), c)
      await until(() => !!document.querySelector('.location-menu'), 'the pin\'s menu on a right click\'s release')
      await js(() => window.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
      await until(() => !document.querySelector('.location-menu'), 'the menu closed')
      await sleep(400)
    }
    // A right press on a pin, moves (the menu event Linux sends with the press comes too), and a release.
    const rightDrag = (fromId, to, opts = {}) => js((s, to, opts) => {
      const el = document.querySelector(s), r = el.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2, buttons: 2, pointerId: 1, isPrimary: true })
      el.dispatchEvent(ev('pointerdown', c.x, c.y))
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, button: 2 }))
      window.dispatchEvent(ev('pointermove', (c.x + to.x) / 2, (c.y + to.y) / 2))
      window.dispatchEvent(ev('pointermove', to.x, to.y))
      if (!opts.hold) window.dispatchEvent(ev('pointerup', to.x, to.y))
    }, pin(fromId) + ' :is(.map-pin-hit, .map-pin-marker)', to, opts)
    const releaseRight = to => js(to => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: to.x, clientY: to.y, button: 2, pointerId: 1, isPrimary: true })), to)
    await rightDrag('market', await center(pin('inn') + ' :is(.map-pin-hit, .map-pin-marker)'))
    await until(() => window.api.entity.list('connection').then(cs => cs.length === 1 && cs[0].a === 'market' && cs[0].b === 'inn'), 'the market and the inn connected by a right drag')
    await until(() => !!document.querySelector('.location-map .map-connection[data-a="market"][data-b="inn"]') && !!document.querySelector('.location-connection-pane'), 'the line drawn and the connection in the pane')
    if (await js(() => !!document.querySelector('.location-menu'))) fail('A right drag opened the menu')
    // The line joins the places' points (the markers' centres), drawn from rim to rim, under the turn.
    const lineAt = async () => {
      const v = await mapView()
      const want = [screenOf({ x: 0.45, y: 0.4 }, townImg, v), screenOf({ x: 0.25, y: 0.65 }, townImg, v)]
      const got = await js(() => { const g = document.querySelector('.map-connection[data-a="market"][data-b="inn"]').dataset; return [{ x: +g.x1, y: +g.y1 }, { x: +g.x2, y: +g.y2 }] })
      return got.every((p, i) => Math.hypot(p.x - want[i].x, p.y - want[i].y) < 0.5) ? null : JSON.stringify({ got, want, rotation: v.rotation })
    }
    if (await lineAt()) fail('The line does not meet the pins: ' + await lineAt())
    // The markers are centred on the places' points, and the drawn line starts and ends at their rims (sized with the map).
    const rim = await js(() => {
      const g = document.querySelector('.map-connection[data-a="market"][data-b="inn"]'), d = g.querySelector('.map-connection-line').getAttribute('d').match(/-?[\d.]+/g).map(Number)
      const m = document.querySelector('.location-map').getBoundingClientRect(), mk = document.querySelector('.location-map .map-pin[data-id="market"] :is(.map-pin-hit, .map-pin-marker)').getBoundingClientRect()
      return { r: mk.width / 2, start: Math.hypot(d[0] - +g.dataset.x1, d[1] - +g.dataset.y1), end: Math.hypot(d[4] - +g.dataset.x2, d[5] - +g.dataset.y2),
        centred: Math.hypot(mk.left + mk.width / 2 - m.left - +g.dataset.x1, mk.top + mk.height / 2 - m.top - +g.dataset.y1) }
    })
    if (Math.abs(rim.start - rim.r) > 0.5 || Math.abs(rim.end - rim.r) > 0.5 || rim.centred > 1) fail('The line does not run rim to rim, or a marker is not centred on its point: ' + JSON.stringify(rim))
    // Marker labels draw over the lines (the inn's line leaves it downward, across its name), on solid paper, a hidden
    // place's too (only its text fades).
    const over = await js(() => {
      const l = document.querySelector('.location-map .map-pin[data-id="inn"] .map-pin-label'), r = l.getBoundingClientRect(), cs = getComputedStyle(l)
      return { hit: !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.map-pin-label'), opacity: cs.opacity, background: cs.backgroundColor }
    })
    if (!over.hit || over.opacity !== '1' || !/^rgb\(/.test(over.background)) fail('A marker\'s label does not hide the lines under it: ' + JSON.stringify(over))
    const markersBox = await js(() => {
      const rs = ['market', 'inn', 'chapel'].map(id => document.querySelector(`.location-map .map-pin[data-id="${id}"]`).getBoundingClientRect())
      const l = Math.min(...rs.map(r => r.left)) - 20, t = Math.min(...rs.map(r => r.top)) - 20, rt = Math.max(...rs.map(r => r.right)) + 20, b = Math.max(...rs.map(r => r.bottom)) + 20
      return { x: Math.round(l), y: Math.round(t), width: Math.round(rt - l), height: Math.round(b - t) }
    })
    await sleep(200)
    await shot(win, 'out/locations-markers-closeup.png', { ...markersBox, width: Math.min(markersBox.width, 340), height: Math.min(markersBox.height, 420) })
    // A plain right click still opens the pin's menu (one right after a drag's release is that release's own, ignored).
    await sleep(400)
    await mouse(pin('market'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the menu on a plain right click')
    await js(() => window.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    // Esc drops a drag in progress: the line following the pointer goes, and the release connects nothing.
    const chapelAt = await center(pin('chapel') + ' :is(.map-pin-hit, .map-pin-marker)')
    await rightDrag('market', chapelAt, { hold: true })
    await until(() => !!document.querySelector('.map-connection-draft') && document.querySelector('.map-pin[data-id="chapel"]').classList.contains('droptarget'), 'a connection being drawn')
    await sleep(200)
    await screenshot('out/locations-connecting.png')
    await key('Escape')
    await until(() => !document.querySelector('.map-connection-draft'), 'the drag dropped by Esc')
    await releaseRight(chapelAt)
    await sleep(300)
    if ((await conns()).length !== 1) fail('A drag dropped by Esc connected the places')
    if (await js(() => document.querySelector('.location-summary .location-summary-name')?.textContent) !== 'Market Square') fail('Esc during a drag also stepped back in the page')
    // The selected pin's link handle (at its rim, "Connect"): dragged (left) onto another pin, it connects them. (Then
    // removed again: what follows counts one connection.)
    {
      await until(() => !!document.querySelector('.location-map .map-pin[data-id="market"] .link-handle[aria-label="Connect"]'), 'the selected pin\'s link handle')
      if (await js(() => document.querySelectorAll('.location-map .link-handle').length) !== 1) fail('A link handle on a pin not selected')
      await sleep(150)
      await screenshot('out/locations-link-handle.png')
      const h = await center('.location-map .map-pin[data-id="market"] .link-handle')
      await js((h, to) => {
        const el = document.querySelector('.location-map .map-pin[data-id="market"] .link-handle')
        const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true })
        el.dispatchEvent(ev('pointerdown', h.x, h.y))
        window.dispatchEvent(ev('pointermove', (h.x + to.x) / 2, (h.y + to.y) / 2))
        window.dispatchEvent(ev('pointermove', to.x, to.y))
      }, h, chapelAt)
      await until(() => !!document.querySelector('.map-connection-draft') && document.querySelector('.map-pin[data-id="chapel"]').classList.contains('droptarget'), 'a connection drawn from the link handle')
      await js(to => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: to.x, clientY: to.y, button: 0, pointerId: 1, isPrimary: true })), chapelAt)
      await until(() => window.api.entity.list('connection').then(cs => cs.some(c => c.a === 'market' && c.b === 'chapel')), 'the market and the chapel connected by the link handle')
      const made = (await conns()).find(c => c.a === 'market' && c.b === 'chapel')
      await js(id => window.api.entity.delete('connection', id), made.id)
      await until(() => window.api.entity.list('connection').then(cs => cs.length === 1) && !document.querySelector('.map-connection[data-b="chapel"]'), 'the handle\'s connection removed again')
      await js(s => document.querySelector(s).click(), pin('market'))
    }
    // Lines follow the turn: a quarter turn more, then back round to where it was.
    for (let turn = 0; turn < 4; turn++) {
      const was = await js(() => +document.querySelector('.location-map').dataset.rotation)
      await js(() => document.querySelector('.location-map-tools [aria-label="Rotate"]').click())
      await until(r => +document.querySelector('.location-map').dataset.rotation === (r + 90) % 360, 'the map turned', was)
      await sleep(100)
      if (await lineAt()) fail('The line does not follow the turn: ' + await lineAt())
    }
    // Double click a line without a label: its label typed at once; double click the label to change it.
    await js(() => document.querySelector('.map-connection[data-a="market"] .map-connection-hit').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })))
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Label' && !!document.activeElement.closest('.map-connection-label'), 'the new label being typed on the map')
    await typeInPlace('Harbour road')
    await until(() => window.api.entity.list('connection').then(cs => cs[0].label === 'Harbour road'), 'the label saved')
    await mouse('.location-map .map-connection-label span', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Label', 'the label being edited')
    await typeInPlace('Harbour Road')
    await until(() => window.api.entity.list('connection').then(cs => cs[0].label === 'Harbour Road') && document.querySelector('.location-map .map-connection-label')?.textContent === 'Harbour Road', 'the label changed')
    // Nine places and the root.
    if (await js(() => window.api.entity.list('location').then(ls => ls.length)) !== 10) fail('Double clicks on a line or its label made a place')
    // ── Arcs: a left drag on a line bends it (the arc passes through where it is dropped), a middle drag pans, a tiny one nothing; the label sits at the
    // arc's middle; the shape keeps through a turn and a pin moved; released nearly straight it is straight; Straighten ──
    const arc = () => js(() => {
      const g = document.querySelector('.map-connection[data-a="market"]').dataset, r = document.querySelector('.location-map').getBoundingClientRect()
      const p = { x: +g.x1, y: +g.y1 }, q = { x: +g.x2, y: +g.y2 }, m = { x: +g.mx, y: +g.my }, c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
      const len = Math.hypot(q.x - p.x, q.y - p.y), off = Math.hypot(m.x - c.x, m.y - c.y)
      const n = { x: -(q.y - p.y) / len, y: (q.x - p.x) / len }
      const l = document.querySelector('.location-map .map-connection-label')?.getBoundingClientRect()
      // How far the label is from the arc's middle (0 when it covers it).
      const gap = l && Math.hypot(Math.max(l.left - r.left - m.x, 0, m.x - (l.right - r.left)), Math.max(l.top - r.top - m.y, 0, m.y - (l.bottom - r.top)))
      return { left: r.left, top: r.top, p, q, m, c, n, len, ratio: off / len, label: gap }
    })
    const lineDrag = async (to, button = 0) => js((from, to, button) => {
      const el = document.querySelector('.map-connection[data-a="market"] .map-connection-hit')
      const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button, buttons: button === 1 ? 4 : 1, pointerId: 1, isPrimary: true })
      el.dispatchEvent(ev('pointerdown', from.x, from.y))
      window.dispatchEvent(ev('pointermove', (from.x + to.x) / 2, (from.y + to.y) / 2))
      window.dispatchEvent(ev('pointermove', to.x, to.y))
      window.dispatchEvent(ev('pointerup', to.x, to.y))
    }, ...(a => [{ x: a.left + a.m.x, y: a.top + a.m.y }, to(a), button])(await arc()))
    const arcOf = () => js(() => window.api.entity.list('connection').then(cs => cs.find(c => c.a === 'market')?.arc ?? null))
    // A drag under the slack on the line does nothing; a middle drag on it pans the map.
    const panFrom = await mapView()
    await lineDrag(a => ({ x: a.left + a.m.x + 2, y: a.top + a.m.y + 1 }))
    await sleep(200)
    if (Math.abs(+(await mapView()).x - panFrom.x) > 0.5) fail('A tiny drag on a line panned the map')
    await lineDrag(a => ({ x: a.left + a.m.x + 40, y: a.top + a.m.y + 30 }), 1)
    await until(v => Math.abs(+document.querySelector('.location-map').dataset.x - v.x - 40) < 0.5, 'a middle drag on a line panning', panFrom)
    if (await arcOf() !== null) fail('A tiny or middle drag bent the line')
    await js(() => document.querySelector('.location-map-tools [aria-label="Fit"]').click())
    await sleep(200)
    // A drag 40px to one side of the line's middle.
    await lineDrag(a => ({ x: a.left + a.c.x + a.n.x * 40, y: a.top + a.c.y + a.n.y * 40 }))
    await until(() => window.api.entity.list('connection').then(cs => !!cs.find(c => c.a === 'market')?.arc), 'the arc saved')
    let bent = await arc()
    if (Math.abs(bent.ratio * bent.len - 40) > 2 || !await js(() => document.querySelector('.map-connection[data-a="market"]').classList.contains('bent'))) fail('The arc\'s middle is not where it was dragged: ' + JSON.stringify(bent))
    if (bent.label == null || bent.label > 12) fail('The label does not follow the arc\'s middle: ' + JSON.stringify(bent))
    // Off-centre: dropped a quarter of the way from the market, the curve passes through that point, the label there.
    const quarter = a => ({ x: a.p.x + (a.q.x - a.p.x) * 0.25 + a.n.x * 30, y: a.p.y + (a.q.y - a.p.y) * 0.25 + a.n.y * 30 })
    const dropAt = quarter(await arc())
    await lineDrag(a => ({ x: a.left + quarter(a).x, y: a.top + quarter(a).y }))
    await until(() => window.api.entity.list('connection').then(cs => { const r = cs.find(c => c.a === 'market')?.arc; return !!r && Math.abs(r.along - 0.25) < 0.02 && !('bend' in cs.find(c => c.a === 'market')) }), 'an off-centre arc saved')
    bent = await arc()
    if (Math.hypot(bent.m.x - dropAt.x, bent.m.y - dropAt.y) > 1) fail('The curve does not pass through the point dropped: ' + JSON.stringify({ m: bent.m, dropAt }))
    if (bent.label == null || bent.label > 12) fail('The label is not at the arc\'s point: ' + JSON.stringify(bent))
    // The drawn curve passes through it: its point at t = ½ (of the untrimmed curve, symmetric trimming aside) is near.
    if (await js(p => { const el = document.querySelector('.map-connection[data-a="market"] .map-connection-line'); const len = el.getTotalLength(); let best = 1e9; for (let i = 0; i <= 200; i++) { const q = el.getPointAtLength(len * i / 200); best = Math.min(best, Math.hypot(q.x - p.x, q.y - p.y)) } return best }, dropAt) > 1.5) fail('The drawn curve misses the point dropped')
    // The same shape through a whole turn round, and with a pin moved (then put back).
    for (let turn = 0; turn < 4; turn++) {
      const was = await js(() => +document.querySelector('.location-map').dataset.rotation)
      await js(() => document.querySelector('.location-map-tools [aria-label="Rotate"]').click())
      await until(r => +document.querySelector('.location-map').dataset.rotation === (r + 90) % 360, 'the map turned', was)
      await sleep(100)
      const a = await arc()
      if (Math.abs(a.ratio - bent.ratio) > 0.002) fail('The arc changed its shape with the turn: ' + JSON.stringify({ was: bent.ratio, now: a.ratio }))
    }
    await drag('inn', 60, -40, true)
    await until(() => window.api.entity.get('location', 'inn').then(l => l.mapPos.x !== 0.25), 'the inn moved')
    await sleep(200)
    if (Math.abs((await arc()).ratio - bent.ratio) > 0.002) fail('The arc changed its shape with a pin moved')
    await key('z', { ctrlKey: true })
    await until(() => window.api.entity.get('location', 'inn').then(l => l.mapPos.x === 0.25 && l.mapPos.y === 0.65), 'the inn put back')
    // Released within a few pixels of straight: straight again.
    await lineDrag(a => ({ x: a.left + a.c.x + a.n.x * 3, y: a.top + a.c.y + a.n.y * 3 }))
    await until(() => window.api.entity.list('connection').then(cs => cs.find(c => c.a === 'market')?.arc === undefined), 'the line straight again')
    // Straighten in its menu.
    await lineDrag(a => ({ x: a.left + a.c.x - a.n.x * 30, y: a.top + a.c.y - a.n.y * 30 }))
    await until(() => window.api.entity.list('connection').then(cs => !!cs.find(c => c.a === 'market')?.arc), 'bent the other way')
    await js(() => document.querySelector('.map-connection .map-connection-hit').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300, button: 2 })))
    await until(() => [...document.querySelectorAll('.location-menu button')].some(b => b.textContent === 'Straighten'), 'Straighten in the menu')
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Straighten').click())
    await until(() => window.api.entity.list('connection').then(cs => cs.find(c => c.a === 'market')?.arc === undefined) && !document.querySelector('.map-connection.bent'), 'straightened')
    // Left bent for what follows (and its screenshot).
    await lineDrag(a => ({ x: a.left + a.c.x + a.n.x * 45, y: a.top + a.c.y + a.n.y * 45 }))
    await until(() => window.api.entity.list('connection').then(cs => !!cs.find(c => c.a === 'market')?.arc), 'bent again')
    // Right click the line: Secret dashes it, One-way gives it an arrow, Reverse direction turns it round.
    const lineMenu = async item => {
      await js(() => document.querySelector('.map-connection .map-connection-hit').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300, button: 2 })))
      await until(() => !!document.querySelector('.location-menu[aria-label="Connection"]'), 'the connection\'s menu')
      await js(t => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === t).click(), item)
    }
    await lineMenu('Secret')
    await until(() => document.querySelector('.map-connection')?.classList.contains('secret') && getComputedStyle(document.querySelector('.map-connection .map-connection-line')).strokeDasharray !== 'none', 'the line dashed when secret')
    await lineMenu('One-way')
    await until(() => !!document.querySelector('.map-connection.one-way .map-connection-arrow'), 'the arrow of a one-way line')
    await lineMenu('Reverse direction')
    await until(() => window.api.entity.list('connection').then(cs => cs[0].a === 'inn' && cs[0].b === 'market' && cs[0].oneWay && cs[0].secret), 'the direction reversed')
    // Note… opens it in the pane with its note being written.
    await lineMenu('Note…')
    await until(() => document.querySelector('.location-connection-pane .notes-prose')?.getAttribute('contenteditable') === 'true', 'the note editable in the pane')
    await js(() => { document.querySelector('.location-connection-pane .notes-prose').focus(); document.execCommand('insertText', false, 'Fog most mornings.') })
    await until(() => window.api.entity.list('connection').then(cs => cs[0].note?.includes('Fog most mornings.')), 'the note saved')
    if (await js(() => document.querySelector('.location-connection-ends').textContent) !== 'Tidewatch Inn (T3) → Market Square (T2)') fail('The connection\'s pane shows the wrong ends: ' + await js(() => document.querySelector('.location-connection-ends').textContent))
    await sleep(200)
    await screenshot('out/locations-connection.png')
    // Connect to… from a pin's menu: a picker in the pane, every place with its path; double click connects.
    await mouse(pin('market'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the market\'s menu')
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Connect to…').click())
    await until(() => !!document.querySelector('.location-picker-connect .location-connect-row'), 'the Connect to… picker')
    if (await js(() => document.querySelector('.location-connect-row[data-id="nave"] .record-cell').textContent) !== 'Drowned Bell › Harrowmere › Old Chapel') fail('The picker does not show a place\'s path')
    if (await js(() => !!document.querySelector('.location-connect-row[data-id="market"]'))) fail('The picker offers the place itself')
    await js(() => { const i = document.querySelector('.location-picker-connect input'); i.focus(); document.execCommand('insertText', false, 'abb') })
    await until(() => document.querySelectorAll('.location-connect-row').length === 1, 'the picker searched')
    await sleep(200)
    await screenshot('out/locations-connect-picker.png')
    await mouse('.location-connect-row[data-id="abbey"]', 'dblclick')
    await until(() => window.api.entity.list('connection').then(cs => cs.some(c => c.a === 'market' && c.b === 'abbey')) && !document.querySelector('.location-picker-connect'), 'the market connected to the abbey, the picker closed')
    // The abbey is off this map: a stub from the market, labelled with its name. The pane says what the market is connected to.
    await until(() => document.querySelector('.map-connection-stub-label[data-far="abbey"]')?.textContent === 'Sunken Abbey', 'the stub to the abbey')
    // A stub's direction is the map's, not the view's: a pan moves it, its ring and its label with the map, unturned;
    // a zoom keeps its angle (its length and its label stay screen-sized). Pin labels keep their offsets from their
    // markers through a pan too.
    {
      const stubGeom = () => js(() => {
        const g = [...document.querySelectorAll('.location-map .map-connection-stub')].find(e => document.querySelector(`.map-connection-stub-label[data-id="${e.dataset.id}"]`)?.dataset.far === 'abbey')
        const l = g.querySelector('.map-connection-line'), ring = g.querySelector('.map-connection-stub-end')
        const x1 = +l.getAttribute('x1'), y1 = +l.getAttribute('y1'), x2 = +l.getAttribute('x2'), y2 = +l.getAttribute('y2')
        const label = document.querySelector('.map-connection-stub-label[data-far="abbey"]').getBoundingClientRect(), box = document.querySelector('.location-map').getBoundingClientRect()
        const pins = Object.fromEntries([...document.querySelectorAll('.location-map .map-pin')].map(p => { const m = p.querySelector(':is(.map-pin-hit, .map-pin-marker)').getBoundingClientRect(), t = p.querySelector('.map-pin-label').getBoundingClientRect(); return [p.dataset.id, { dx: t.left - m.left, dy: t.top - m.top, form: p.querySelector('.map-pin-label').dataset.form }] }))
        return { angle: Math.atan2(y2 - y1, x2 - x1), ring: { x: +ring.getAttribute('cx'), y: +ring.getAttribute('cy') }, label: { dx: label.left - box.left - +ring.getAttribute('cx'), dy: label.top - box.top - +ring.getAttribute('cy') }, pins }
      })
      const near = (a, b, eps = 0.5) => Math.abs(a - b) <= eps
      const before = await stubGeom()
      const panFrom = await screenAt({ x: 0.08, y: 0.92 }, { w: 900, h: 600 })
      const v0 = await mapView()
      // Panned in steps, as a drag goes: every step keeps the stub's angle, its label beside its ring, the pins' labels.
      // Each step a drag from where the last left off; dx, dy the pan so far.
      let prev = [0, 0]
      for (const [dx, dy] of [[-40, -25], [-90, -60], [-150, -110]]) {
        const sx = dx - prev[0], sy = dy - prev[1]
        prev = [dx, dy]
        await js((p, dx, dy) => {
          const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 1, buttons: 4, pointerId: 1, isPrimary: true })
          document.querySelector('.location-map').dispatchEvent(ev('pointerdown', p.x, p.y))
          window.dispatchEvent(ev('pointermove', p.x + dx / 2, p.y + dy / 2))
          window.dispatchEvent(ev('pointermove', p.x + dx, p.y + dy))
          window.dispatchEvent(ev('pointerup', p.x + dx, p.y + dy))
        }, panFrom, sx, sy)
        await until((v, dx, dy) => { const m = document.querySelector('.location-map'); return Math.abs(+m.dataset.x - v.x - dx) < 0.5 && Math.abs(+m.dataset.y - v.y - dy) < 0.5 }, 'the map panned', v0, dx, dy)
        await sleep(150)
        const after = await stubGeom()
        if (!near(after.angle, before.angle, 1e-3)) fail(`Panning the map swung a stub: ${before.angle} -> ${after.angle}`)
        if (!near(after.ring.x, before.ring.x + dx) || !near(after.ring.y, before.ring.y + dy)) fail('A stub\'s ring did not move with the pan: ' + JSON.stringify({ before: before.ring, after: after.ring, dx, dy }))
        if (!near(after.label.dx, before.label.dx) || !near(after.label.dy, before.label.dy)) fail('Panning moved a stub\'s label off its ring: ' + JSON.stringify({ before: before.label, after: after.label }))
        for (const [id, p] of Object.entries(before.pins)) {
          const q = after.pins[id]
          if (!q || q.form !== p.form || !near(q.dx, p.dx) || !near(q.dy, p.dy)) fail(`Panning moved ${id}'s label off its pin: ` + JSON.stringify({ before: p, after: q }))
        }
      }
      await screenshot('out/locations-stub-panned.png')
      await js(() => document.querySelector('.location-map-tool[aria-label="Zoom in"]').click())
      await until(s => +document.querySelector('.location-map').dataset.scale > s * 1.2, 'the map zoomed in', v0.scale)
      await sleep(150)
      if (!near((await stubGeom()).angle, before.angle, 1e-3)) fail('Zooming the map swung a stub')
      await js(() => document.querySelector('.location-map-tool[aria-label="Zoom out"]').click())
      await js(() => document.querySelector('.location-map-tool[aria-label="Zoom out"]').click())
      await sleep(150)
      if (!near((await stubGeom()).angle, before.angle, 1e-3)) fail('Zooming the map out swung a stub')
      await screenshot('out/locations-stub-zoomed-out.png')
      // It turns with the map: a quarter turn clockwise each Rotate, round to where it was.
      const turnOf = a => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
      for (let turn = 1; turn <= 4; turn++) {
        const was = await js(() => +document.querySelector('.location-map').dataset.rotation)
        await js(() => document.querySelector('.location-map-tools [aria-label="Rotate"]').click())
        await until(r => +document.querySelector('.location-map').dataset.rotation === (r + 90) % 360, 'the map turned', was)
        await sleep(150)
        const d = Math.abs(turnOf((await stubGeom()).angle - before.angle - turn * Math.PI / 2))
        if (Math.min(d, 2 * Math.PI - d) > 1e-3) fail(`A stub did not turn with the map (turn ${turn}): ${before.angle} -> ${(await stubGeom()).angle}`)
        if (turn === 1) await screenshot('out/locations-stub-turned.png')
      }
      await js(() => document.querySelector('.location-map-tools [aria-label="Fit"]').click())
      await sleep(200)
    }
    await until(() => document.querySelector('.location-summary .location-summary-connected')?.textContent === 'Sunken Abbey, ←Tidewatch Inn (T3) via Harbour Road', 'the market\'s Connected to')
    if (await js(() => !document.querySelector('.location-summary-connected [data-id="inn"] .location-connection-secret'))) fail('A secret connection is not marked in Connected to')
    // A second connect to the inn does nothing: no duplicates.
    await mouse(pin('inn'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the inn\'s menu')
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Connect to…').click())
    await until(() => !!document.querySelector('.location-connect-row[data-id="market"]'), 'the picker from the inn')
    await mouse('.location-connect-row[data-id="market"]', 'dblclick')
    await sleep(300)
    if ((await conns()).length !== 2) fail('Connecting two connected places made another connection')
    await key('Escape')
    await until(() => !document.querySelector('.location-picker-connect'), 'the picker closed by Esc')
    // An entry in Connected to on this map selects it.
    await js(() => document.querySelector('.location-summary-connected [data-id="market"]').click())
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Market Square', 'the market selected from the inn\'s Connected to')
    await sleep(200)
    await screenshot('out/locations-connections.png')
    // The table's Connected column.
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => document.querySelector('.location-row[data-id="market"] .location-row-connected')?.textContent === 'Sunken Abbey, Tidewatch Inn (T3)', 'the table\'s Connected column')
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => !!document.querySelector('.location-map .map-connection-stub-label'), 'the map again')
    // The stub goes to the abbey, shown selected on the map holding it (the adventure's top level), its Connected to back.
    await js(() => document.querySelector('.map-connection-stub-label[data-far="abbey"]').click())
    await onPage('Drowned Bell')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Sunken Abbey' && document.querySelector('.location-summary-connected')?.textContent === 'Market Square (T2)', 'the abbey selected at the top level')
    await js(() => document.querySelector('.location-summary-connected [data-id="market"]').click())
    await onPage('Harrowmere')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Market Square', 'the market selected in the town again')
    await key('Escape')

    // ── Delete removes what is selected: a connection at once; a place after the confirm (its connections with it);
    // nothing while text is being typed. "Del" shows in the menus ──
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [loc('shed', 'Net Shed', { parentId: 'town' })])
    await js(c => window.api.entity.save('connection', c), { id: 'shed-path', a: 'shed', b: 'market', createdAt: now, updatedAt: now })
    await until(() => !!document.querySelector('.location-tray-place[data-id="shed"]'), 'the shed in the strip')
    // The tray's pins (a screenshot), and a plain drag from it onto the map places the shed there; Ctrl+Z puts it back.
    {
      await sleep(150)
      await screenshot('out/locations-tray.png')
      const to = await screenAt({ x: 0.7, y: 0.2 }, townImg)
      await js(to => {
        const item = document.querySelector('.location-tray-place[data-id="shed"]'), map = document.querySelector('.location-map'), dt = new DataTransfer()
        item.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
        map.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: to.x, clientY: to.y }))
        map.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: to.x, clientY: to.y }))
        item.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }))
      }, to)
      await until(() => window.api.entity.get('location', 'shed').then(l => !!l.mapPos && Math.abs(l.mapPos.x - 0.7) < 0.01 && Math.abs(l.mapPos.y - 0.2) < 0.01), 'the shed placed by a drag from the tray')
      await until(() => !!document.querySelector('.location-map .map-pin[data-id="shed"]') && !document.querySelector('.location-tray-place[data-id="shed"]'), 'the shed\'s pin on the map, gone from the tray')
      await js(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })) })
      await until(() => window.api.entity.get('location', 'shed').then(l => !l.mapPos) && !!document.querySelector('.location-tray-place[data-id="shed"]'), 'the shed back in the tray by Ctrl+Z')
    }
    await js(() => document.querySelector('.map-connection[data-a="inn"] .map-connection-hit').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300, button: 2 })))
    await until(() => [...document.querySelectorAll('.location-menu button')].some(b => b.textContent === 'DeleteDel'), 'Del beside Delete in the connection\'s menu')
    await js(() => window.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    // Typing in its note: Delete is the note's.
    await js(() => document.querySelector('.map-connection[data-a="inn"] .map-connection-hit').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    await until(() => !!document.querySelector('.location-connection-pane'), 'the connection selected')
    await mouse('.location-connection-pane .location-description', 'dblclick')
    await until(() => document.querySelector('.location-connection-pane .notes-prose')?.getAttribute('contenteditable') === 'true', 'the note being edited')
    await js(() => document.querySelector('.location-connection-pane .notes-prose').focus())
    await key('Delete')
    await sleep(300)
    if ((await conns()).length !== 3 || await js(() => !document.querySelector('.location-connection-pane'))) fail('Delete while typing removed the connection')
    await js(() => document.querySelector('.location-connection-pane .notes-prose').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await js(() => document.activeElement?.blur())
    await key('Delete')
    await until(() => window.api.entity.list('connection').then(cs => cs.length === 2 && !cs.some(c => c.a === 'inn')) && !document.querySelector('.location-connection-pane') && !document.querySelector('.map-connection[data-a="inn"]'), 'the connection removed by Delete')
    // A place: the menu's Delete, with its confirm.
    await js(() => document.querySelector('.location-tray-place[data-id="shed"]').click())
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Net Shed', 'the shed selected')
    await mouse('.location-tray-place[data-id="shed"]', 'contextmenu')
    await until(() => [...document.querySelectorAll('.location-menu button')].some(b => b.textContent === 'DeleteDel'), 'Del beside Delete in the place\'s menu')
    await js(() => window.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    await js(() => document.activeElement?.blur())
    await key('Delete')
    await until(() => /Delete "Net Shed"\?/.test(document.querySelector('.dialog-shell')?.textContent ?? ''), 'the delete confirm')
    if (await js(() => window.api.entity.get('location', 'shed').then(l => !l))) fail('Delete removed the place before the confirm')
    await js(() => document.querySelector('.dialog-shell .btn-danger, .dialog-shell .btn-primary').click())
    await until(() => Promise.all([window.api.entity.get('location', 'shed'), window.api.entity.list('connection')]).then(([l, cs]) => !l && cs.length === 1 && cs[0].b === 'abbey'), 'the shed and its connection deleted')
    await until(() => !document.querySelector('.location-summary') && !document.querySelector('.location-tray-place[data-id="shed"]'), 'the shed gone from the page')

    // ── The map on the Player window (the dashboard's Show map: the map holding the party's place): a plain marker only
    // where PCs are (on a sketch also the revealed places'), with PC chips and no place text; it follows as PCs move ──
    await js(() => window.api.play.player({ kind: 'view', view: 'map' }))
    let player
    for (let i = 0; i < 50 && !player; i++) { player = BrowserWindow.getAllWindows().find(w => w !== win && !w.webContents.isLoading() && w.webContents.getURL().includes('player')); if (!player) await sleep(100) }
    if (!player) fail('The Player window did not open')
    const pjs = fn => player.webContents.executeJavaScript(`(${fn})()`)
    // Its markers are keyed opaquely (no place id reaches players): mapped back to the fixture's ids here.
    const placeOf = placeIdsOf(['town', 'fen', 'market', 'inn', 'chapel', 'nave', 'vestry', 'abbey', 'shed'])
    // Each place's point there: its PCs' chips (their initials), sorted by place.
    const playerPins = async () => (await pjs(() => [...document.querySelectorAll('.player-map .player-marker')].map(p => [p.dataset.id, p.textContent]))).map(([id, chips]) => `${placeOf(id)}:${chips}`).sort().join(', ')
    const untilPlayer = async (want, what) => { for (let i = 0; i < 60; i++) { if (await playerPins() === want) return; await sleep(100) } fail(`The Player window's map shows ${await playerPins()}, not ${want} (${what})`) }
    // The party is in the Nave: the map holding it is the chapel's.
    // The chapel's map is a sketch: the revealed Nave's marker (the party there) and no other (the vestry is hidden).
    await untilPlayer('nave:BI', 'the chapel\'s map, holding the party\'s place')
    // ── Where the PCs are is play (2026-12-11): moved from Play's Map window, never the Locations page. It shows the map
    // holding the focused tab's place (the chapel's sketch, the Nave selected) with the PCs' chips on their pins; a right
    // click: Move PCs ▸ one PC (Ilsa into the Vestry, a tab of her own); her chip dragged back onto the Nave ──
    const mw = popoutHelpers(BrowserWindow, sleep)
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place'), 'Play\'s dashboard')
    await js(() => document.activeElement?.blur())
    const mapWin = await mw.popped(() => key('m'))
    await mw.puntil(mapWin, () => document.querySelector('.play-map-title .sb-name')?.textContent === 'Old Chapel' && ['brannoc', 'ilsa'].every(id => !!document.querySelector(`.map-pin[data-id="nave"] .party-chip[data-pc="${id}"]`)), 'the Map window: the chapel\'s sketch, the PCs\' chips on the Nave')
    const mapMenu = async id => {
      await mw.pjs(mapWin, id => { const el = document.querySelector(`.location-map .map-pin[data-id="${id}"]`), r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })) }, id)
      await mw.puntil(mapWin, () => !!document.querySelector('.location-menu'), 'the pin\'s menu on the Map window')
      return mw.pjs(mapWin, () => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join('|'))
    }
    const vestryItems = await mapMenu('vestry')
    if (!/^Open\|Move this group here\|Shown to players\|Move PCs/.test(vestryItems)) fail('The Map window\'s pin menu has no Move PCs: ' + vestryItems)
    await mw.pjs(mapWin, () => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Move PCs').click())
    await mw.puntil(mapWin, () => document.querySelectorAll('.location-menu .location-menu-sub .record-menu button').length === 3, 'the Move PCs submenu')
    const moveItems = await mw.pjs(mapWin, () => [...document.querySelectorAll('.location-menu-sub .record-menu button')].map(b => b.textContent).join('|'))
    if (moveItems !== 'All PCs|Brannocin Nave (C1)|Ilsain Nave (C1)') fail('The Map window\'s Move PCs submenu is wrong: ' + moveItems)
    await mw.pshot(mapWin, 'out/locations-map-window-move-pcs.png')
    await mw.pjs(mapWin, () => [...document.querySelectorAll('.location-menu-sub .record-menu button')].find(b => b.textContent.startsWith('Ilsa')).click())
    await until(() => window.api.entity.get('player-character', 'ilsa').then(p => p.locationId === 'vestry'), 'Ilsa moved into the Vestry from the Map window')
    // Her tab (opened by the move, focused): the Map window follows it, her chip on the Vestry.
    await mw.puntil(mapWin, () => !!document.querySelector('.map-pin[data-id="vestry"] .party-chip[data-pc="ilsa"]'), 'Ilsa\'s chip on the Vestry')
    await mw.pjs(mapWin, (from, to) => {
      const chip = document.querySelector(from), target = document.querySelector(to)
      const dt = new DataTransfer()
      chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    }, '.map-pin[data-id="vestry"] .party-chip[data-pc="ilsa"]', '.map-pin[data-id="nave"]')
    await until(() => window.api.entity.get('player-character', 'ilsa').then(p => p.locationId === 'nave'), 'Ilsa\'s chip dragged back onto the Nave')
    await mw.puntil(mapWin, () => ['brannoc', 'ilsa'].every(id => !!document.querySelector(`.map-pin[data-id="nave"] .party-chip[data-pc="${id}"]`)), 'both chips on the Nave again')
    mapWin.close()
    // As it was: the Vestry (revealed by Ilsa's move) hidden again.
    await js(() => window.api.entity.get('location', 'vestry').then(l => window.api.entity.save('location', { ...l, revealed: undefined, updatedAt: new Date().toISOString() })))
    await untilPlayer('nave:BI', 'the party in the Nave again')
    await nav('Locations')
    await onPage('Harrowmere')
    // ── A pin's menu on the Locations page: no Move PCs (moving Brannoc to the hidden inn, from Play's side, reveals it,
    // and the inn shows to players with Brannoc there) ──
    await mouse(pin('inn'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the pin\'s menu')
    const items = await js(() => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join('|'))
    // The inn is a room: no Open, but the three ways to give it a page.
    if (items !== 'Add map image…|Sketch layout|New place inside|Hidden|Connect to…|Part|Level from here…|Move pin|Remove from map|DeleteDel') fail('The pin\'s menu is wrong: ' + items)
    await key('Escape')
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    await js(() => window.api.pc.move(['brannoc'], 'inn'))
    await until(() => window.api.entity.get('player-character', 'brannoc').then(p => p.locationId === 'inn'), 'Brannoc moved to the inn')
    // Brannoc's tab (focused, opened by the move) shows the map holding the inn: the town's, an image. Markers only where
    // PCs are: the chapel (Ilsa inside it) and the inn while Brannoc is there; the revealed market, empty, has none.
    await untilPlayer('chapel:I, inn:B', 'the hidden inn shown with a PC there')
    // No place text on the players' map (labels are the DM's alone): no label, key, face text or tooltip, nor a name anywhere.
    const placeText = await pjs(() => { const m = document.querySelector('.player-map'); return [...m.querySelectorAll('.map-pin, :is(.map-pin-hit, .map-pin-marker), .map-pin-label, .map-pin-key, .map-pin-name')].length + '|' + [...m.querySelectorAll('.player-marker')].map(e => e.title).join('') })
    if (placeText !== '0|') fail('The Player window\'s map shows place text: ' + placeText)
    // On black, so the image's edges never show where the map ends; an unmasked map (no rooms) fits the whole image.
    if (await pjs(() => getComputedStyle(document.querySelector('.player-map').parentElement).backgroundColor) !== 'rgb(0, 0, 0)') fail('The Player window\'s map is not on black')
    if (await pjs(() => { const b = document.querySelector('.player-map').getBoundingClientRect(), l = document.querySelector('.player-map .location-map-layer').getBoundingClientRect(); return l.left >= b.left - 1 && l.top >= b.top - 1 && l.right <= b.right + 1 && l.bottom <= b.bottom + 1 && (Math.abs(l.width - b.width) < 2 || Math.abs(l.height - b.height) < 2) }) !== true) fail('The Player window does not fit the whole unmasked map')
    if (await pjs(() => /Harrowmere|Market Square|Tidewatch|Old Chapel|Nave|"market"|"inn"|"chapel"/.test(document.querySelector('.player-viewport, body').outerHTML))) fail('The Player window\'s map has a place\'s name or id')
    // Connections are the DM's alone.
    if (await pjs(() => !!document.querySelector('.location-connections, .map-connection, .map-connection-label'))) fail('The Player window shows connections')
    // Turned as the DM reads it: a quarter turn puts the chapel (right of the inn, above it) below it.
    const turned = (chapel, inn) => { const m = document.querySelector('.player-map'), p = id => document.querySelector(`.player-map .player-marker[data-id="${id}"]`).getBoundingClientRect(); return m.dataset.rotation === '90' && p(chapel).top > p(inn).top + 20 && !!m.querySelector('.location-map-layer img') }
    if (await player.webContents.executeJavaScript(`(${turned})(${JSON.stringify(playerPlaceKey('chapel'))}, ${JSON.stringify(playerPlaceKey('inn'))})`) !== true) fail("The Player window's map is not turned as the DM's")
    if (await pjs(() => !!document.querySelector('.player-map .map-pin-key, .player-map .map-pin-badge, .player-map .map-pin-hidden'))) fail('The Player window shows keys, badges or hidden marks')
    // The DM's map still shows no party state with the party split.
    if (await noParty() !== '0,false') fail('The town\'s page shows where the PCs are: ' + await noParty())
    // An active PC moved there reveals it (main's revealedByMove): it is no longer faded on the DM's map.
    await until(() => window.api.entity.get('location', 'inn').then(l => l.revealed === true), 'the inn revealed by Brannoc moving there')
    await until(s => !document.querySelector(s).classList.contains('hidden-pin'), 'the inn no longer faded', pin('inn'))
    await shot(player, 'out/locations-player-map.png')
    // Every PC to the market (as Play's Move PCs ▸ All PCs does).
    await js(() => window.api.pc.move(['brannoc', 'ilsa'], 'market'))
    await until(() => Promise.all(['brannoc', 'ilsa'].map(id => window.api.entity.get('player-character', id))).then(ps => ps.every(p => p.locationId === 'market')), 'all PCs moved to the market')
    // On an image a revealed place with no PCs has no marker (the image says the rest): the inn, revealed, has none.
    await untilPlayer('market:BI', 'the PCs at the market, no marker for the empty inn')
    // Ticking Hidden in the menu hides the inn again (a checked item while hidden, with the eye-off's box).
    await mouse(pin('inn'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the inn\'s menu')
    if (await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Hidden')?.getAttribute('aria-checked')) !== 'false') fail('Hidden is checked for the revealed inn')
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Hidden').click())
    await until(() => window.api.entity.get('location', 'inn').then(l => !l.revealed), 'the inn hidden')
    await until(s => document.querySelector(s).classList.contains('hidden-pin'), 'the inn faded as hidden', pin('inn'))
    // Ilsa to the hidden inn, which the move reveals; then on to the chapel.
    await js(() => window.api.pc.move(['ilsa'], 'inn'))
    await until(() => window.api.entity.get('player-character', 'ilsa').then(p => p.locationId === 'inn'), 'Ilsa moved to the inn')
    await until(() => window.api.entity.get('location', 'inn').then(l => l.revealed === true), 'the hidden inn revealed by Ilsa moving there')
    await until(s => !document.querySelector(s).classList.contains('hidden-pin'), 'the inn no longer faded', pin('inn'))
    await js(() => window.api.pc.move(['ilsa'], 'chapel'))
    await until(() => window.api.entity.get('player-character', 'ilsa').then(p => p.locationId === 'chapel'), 'Ilsa moved to the chapel')
    // ── NPCs on the map (2026-12-01): chips on the pin of where they are now (round tokens like the PCs' on Play's map,
    // a thin neutral ring; dashed in a place inside it; dead greyed), dragged onto a pin or moved by Move NPCs ▸, each
    // move kept in their history; never on the Player window's map (players meet them on the stage) ──
    await js(ns => Promise.all(ns.map(n => window.api.entity.save('npc', n))), [
      { id: 'maud', name: 'Maud Callow', knownAs: 'the innkeeper', locationId: 'market', createdAt: now, updatedAt: now },
      { id: 'lurker', name: 'Sefton Vane', locationId: 'market', createdAt: now, updatedAt: now },
      { id: 'ghost', name: 'Old Tobin', locationId: 'nave', dead: true, createdAt: now, updatedAt: now },
    ])
    await until(s => [...document.querySelectorAll(s + ' .map-pin-chips .party-chip')].map(c => c.dataset.pc ?? 'npc:' + c.dataset.npc).join() === 'npc:maud,npc:lurker', 'the market\'s chips: Maud and Sefton (Brannoc, there too, is Play\'s)', pin('market'))
    // Round; an NPC's ring thin and neutral.
    const chipLooks = await js((m, c) => {
      const look = el => { const cs = getComputedStyle(el); return cs.borderRadius + ' ' + cs.borderTopWidth }
      return { maud: look(document.querySelector(m + ' .npc-chip[data-npc="maud"]')),
        ghost: document.querySelector(c + ' .npc-chip[data-npc="ghost"]')?.className }
    }, pin('market'), pin('chapel'))
    if (chipLooks.maud !== '50% 1px' || !/inside/.test(chipLooks.ghost ?? '') || !/dead/.test(chipLooks.ghost ?? ''))
      fail('The NPC chips\' looks: ' + JSON.stringify(chipLooks))
    await sleep(200)
    await screenshot('out/locations-npc-chips.png')
    await shot(win, 'out/locations-npc-chips-crop.png', await js(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left - 30), y: Math.round(r.top - 30), width: 160, height: 90 } }, pin('market')))
    // A pin shows the NPCs at it and one level inside (the Nave's Tobin on the chapel), nothing deeper: one in a crypt
    // under the Nave stays off the chapel's pin; then put back.
    await js(l => window.api.entity.save('location', l), loc('crypt', 'Crypt', { parentId: 'nave', key: '1' }))
    await js(n => window.api.entity.save('npc', n), { id: 'deep', name: 'Crypt Keeper', locationId: 'crypt', createdAt: now, updatedAt: now })
    await until(() => window.api.entity.get('npc', 'deep').then(n => !!n), 'the crypt keeper saved')
    await sleep(300)
    const chapelNpcs = await js(s => [...document.querySelectorAll(s + ' .npc-chip')].map(c => c.dataset.npc).join(), pin('chapel'))
    if (chapelNpcs !== 'ghost') fail('The chapel\'s NPC chips should be Tobin alone (one level in), not ' + chapelNpcs)
    await js(() => Promise.all([window.api.entity.delete('npc', 'deep'), window.api.entity.delete('location', 'crypt')]))
    // The Player window: Maud and Sefton are where Brannoc is (the market), but its map shows the PCs alone (no NPC chip,
    // name or known-as name), there as anywhere.
    const playerNpcs = () => pjs(() => document.querySelectorAll('.player-map .npc-chip').length + '|' + /Maud|Sefton|innkeeper|Tobin|lurker/.test(document.querySelector('.player-map')?.outerHTML ?? ''))
    const playerPcsOnly = async what => { await sleep(300); if (await playerNpcs() !== '0|false') fail(`The Player window's map shows NPCs (${what}): ${await playerNpcs()}`) }
    // The Player window on Brannoc's tab (at the market), its map: the town's.
    await js(async () => {
      const tab = (await window.api.adventure.list()).find(a => a.lastOpenedAt).play.tabs.find(t => t.pcs.includes('brannoc'))
      await window.api.play.focus(tab.id)
      await window.api.play.player({ kind: 'view', view: 'map' }, tab.id)
    })
    await untilPlayer('chapel:I, market:B', 'Brannoc\'s tab: the town\'s map, the PCs\' chips')
    await playerPcsOnly('Maud and Sefton at the PCs\' place')
    if (await pjs(() => { const m = document.querySelector('.player-map .player-marker'); if (!m || m.querySelector(':is(.map-pin-hit, .map-pin-marker)')) return false; const r = m.getBoundingClientRect(), b = m.parentElement.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - b.left - parseFloat(m.style.left)) < 1.5 && Math.abs(r.top + r.height / 2 - b.top - parseFloat(m.style.top)) < 1.5 }) !== true) fail('The Player window\'s PC chips are not a cluster centred on the place')
    // Dragged onto the chapel (where Ilsa is): moved, her history kept; still not on the Player window.
    await js((from, to) => {
      const chip = document.querySelector(from), target = document.querySelector(to)
      const dt = new DataTransfer()
      chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    }, pin('market') + ' .npc-chip[data-npc="maud"]', pin('chapel'))
    await until(() => window.api.entity.get('npc', 'maud').then(n => n.locationId === 'chapel' && n.placeHistory?.[0]?.locationId === 'market'), 'Maud dragged to the chapel, the market in her history')
    await playerPcsOnly('Maud with Ilsa at the chapel')
    // Move NPCs ▸ on a pin's menu (no Move PCs: that is Play's): each NPC not there with where it is; she moves to the inn.
    await mouse(pin('inn'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the inn\'s menu')
    const withNpcs = await js(() => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join('|'))
    if (!withNpcs.includes('New place inside|Move NPCs|Hidden') || withNpcs.includes('Move PCs')) fail('The pin\'s menu should have Move NPCs and no Move PCs: ' + withNpcs)
    await js(() => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Move NPCs').click())
    await until(() => document.querySelectorAll('.location-menu .location-menu-sub .record-menu button').length === 2, 'the Move NPCs submenu')
    const npcItems = await js(() => [...document.querySelectorAll('.location-menu-sub .record-menu button')].map(b => b.textContent).join('|'))
    // The dead Tobin is left out; each with where it is.
    if (!/^Maud Callowin Old Chapel \(T\d+\)\|Sefton Vanein Market Square \(T\d+\)$/.test(npcItems)) fail('The Move NPCs submenu is wrong: ' + npcItems)
    await sleep(200)
    await screenshot('out/locations-move-npcs.png')
    await js(() => [...document.querySelectorAll('.location-menu-sub .record-menu button')].find(b => b.textContent.startsWith('Maud')).click())
    await until(() => window.api.entity.get('npc', 'maud').then(n => n.locationId === 'inn' && n.placeHistory?.map(v => v.locationId).join() === 'chapel,market'), 'Maud moved to the inn, history newest first')
    await until(s => !!document.querySelector(s + ' .npc-chip[data-npc="maud"]'), 'Maud\'s chip on the inn', pin('inn'))
    await playerPcsOnly('Maud at the inn')
    await js(() => Promise.all(['maud', 'lurker', 'ghost'].map(id => window.api.entity.delete('npc', id))))
    await until(() => !document.querySelector('.location-map .npc-chip'), 'the NPCs gone')
    // ── A selected place's summary with everything: the chapel's encounter (its level and difficulty in the header),
    // treasure, a connection (no PCs line: Play's); then put back ──
    await js(t => window.api.entity.save('treasure', t), { id: 'chapel-cup', money: { text: 'a silver cup', gp: 75 }, locationId: 'chapel', createdAt: now, updatedAt: now })
    await js(c => window.api.entity.save('connection', c), { id: 'chapel-lane', a: 'chapel', b: 'market', label: 'Lane', createdAt: now, updatedAt: now })
    await js(() => document.querySelector('.location-map .map-pin[data-id="chapel"]').click())
    // The encounter's line fills in from main (its contents): wait for its creatures too.
    await until(() => ['encounter', 'treasure', 'connected', 'inside'].every(k => document.querySelector('.location-summary .location-fact-' + k)) && document.querySelector('.location-summary .location-fact-encounter .location-fact-text')?.textContent.includes('×'), 'every fact of the chapel')
    const chapelFacts = await js(() => ({
      lines: [...document.querySelectorAll('.location-summary .location-fact')].map(l => `${l.querySelector('.location-fact-icon svg').getAttribute('aria-label')}: ${l.querySelector('.location-fact-text').textContent}`).join(' | '),
      level: document.querySelector('.location-summary .sb-header .location-encounter-level')?.textContent,
      chips: [...document.querySelectorAll('.location-summary .location-fact-pcs .party-chip')].map(c => c.dataset.pc).join(),
      partTitle: document.querySelector('.location-summary .location-part-text')?.title,
    }))
    if (chapelFacts.lines !== 'Part: Part 1 · L4 · start | Encounter: Chapel · 2× Gutter Knifer | Treasure not yet found: 75 gp | Connected to: Market Square (T2) via Lane | Inside: 2 places' || !/^Level \d+\w+$/.test(chapelFacts.level ?? '') || chapelFacts.chips !== '' || chapelFacts.partTitle !== 'Part 1, as Harrowmere')
      fail('The chapel\'s summary is wrong: ' + JSON.stringify(chapelFacts))
    await sleep(200)
    await screenshot('out/locations-summary-full.png')
    // ── Encounter names: its own name leads the line, then what it holds by XP each (the troll, then the rats, the
    // minions last), three creature groups and "+N more" counting the creatures left out, then the trap by name ──
    const original = await js(() => window.api.entity.get('encounter', 'chapel-fight'))
    await js(e => window.api.entity.save('encounter', { ...e, name: 'Gutter Ambush', updatedAt: new Date().toISOString(),
      creatures: [{ compendiumId: 'monster9002', count: 6 }, { compendiumId: 'monster9003', count: 2 }, { compendiumId: 'monster9001', count: 1 }, { compendiumId: 'monster9003', count: 3, overrideName: 'Bog Rat' }],
      traps: [{ compendiumId: 'trap9001', count: 1 }] }), original)
    await until(() => document.querySelector('.location-summary .location-fact-encounter .location-fact-text')?.textContent === 'Gutter Ambush · Moss Troll, 3× Bog Rat, 2× Mire Rat, +6 more · Spark Jets', 'the named encounter\'s line: creatures by XP, +6 more creatures, the trap by name')
    await sleep(200)
    await screenshot('out/locations-summary-named.png')
    // Renamed by double click in its section header on the chapel's page; cleared, it is called after the chapel again.
    await js(() => document.querySelector('.location-summary .location-summary-open').click())
    await onPage('Old Chapel')
    await until(() => document.querySelector('.location-encounter .location-encounter-name')?.textContent === 'Gutter Ambush', 'the encounter\'s name in its section header')
    await mouse('.location-encounter .location-encounter-name', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Encounter name', 'the encounter\'s name being edited')
    await typeInPlace('Knife Alley')
    await until(() => window.api.entity.get('encounter', 'chapel-fight').then(e => e.name === 'Knife Alley') && document.querySelector('.location-encounter .location-encounter-name')?.textContent === 'Knife Alley', 'the encounter renamed')
    await mouse('.location-encounter .location-encounter-name', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Encounter name', 'the encounter\'s name being edited again')
    await js(() => { const el = document.activeElement; document.execCommand('delete'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    await until(() => window.api.entity.get('encounter', 'chapel-fight').then(e => e.name === '') && document.querySelector('.location-encounter .location-encounter-name')?.textContent === 'Encounter', 'the name cleared (the section says Encounter)')
    // The builder's header: unnamed, the chapel's name, muted; named there by double click too.
    await js(() => document.querySelector('.location-encounter-open').click())
    await until(() => document.querySelector('.encounter-name')?.textContent === 'Old Chapel', 'the builder called after the chapel')
    await mouse('.encounter-name', 'dblclick')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Encounter name', 'the builder\'s name being edited')
    await typeInPlace('Gutter Ambush')
    await until(() => window.api.entity.get('encounter', 'chapel-fight').then(e => e.name === 'Gutter Ambush') && document.querySelector('.encounter-name')?.textContent === 'Gutter Ambush', 'named in the builder')
    await js(e => window.api.entity.save('encounter', { ...e, updatedAt: new Date().toISOString() }), original)
    await nav('Locations')
    // The page shown last (the chapel's): up to the town, the chapel selected.
    await onPage('Old Chapel')
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Harrowmere')
    await js(() => Promise.all([window.api.entity.delete('treasure', 'chapel-cup'), window.api.entity.delete('connection', 'chapel-lane')]))
    await until(() => !document.querySelector('.location-summary .location-fact-connected'), 'the chapel\'s extras gone')
    await key('Escape')

    // ── Double click the map's background: a new place there, its name typed at once on its pin ──
    const m = await screenAt({ x: 0.8, y: 0.8 }, { w: 900, h: 600 })
    await js(p => document.querySelector('.location-map').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y })), m)
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Name' && !!document.activeElement.closest('.map-pin'), 'the new pin\'s name being typed')
    await typeInPlace('Docks')
    await until(() => window.api.entity.list('location').then(ls => ls.some(l => l.name === 'Docks' && l.parentId === 'town' && l.key === '5' && Math.abs(l.mapPos.x - 0.8) < 0.01 && Math.abs(l.mapPos.y - 0.8) < 0.01 && !l.revealed)), 'the new place saved with the next key and its position')

    // ── The pane's + pickers: a trap (click previews, double click adds and closes); treasure's + Currency; Esc closes ──
    await key('Escape')
    await until(() => !document.querySelector('.location-summary'), 'nothing selected')
    await js(() => document.querySelector('.location-add-trap').click())
    await until(() => !!document.querySelector('.location-picker-trap .record-row'), 'the trap picker')
    if (await js(() => !!document.querySelector('.location-side .location-back, .location-side button[title^="Back to"]'))) fail('The pane still has a back button')
    await js(() => document.querySelector('.location-picker-trap .record-row').click())
    await until(() => !!document.querySelector('.location-picker .location-detail .sb-name'), 'the picked trap\'s preview')
    await sleep(200)
    await screenshot('out/locations-picker.png')
    const trapName = await js(() => document.querySelector('.location-picker .location-detail .sb-name').textContent)
    await js(() => document.querySelector('.location-picker-trap .record-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => !document.querySelector('.location-picker') && document.querySelectorAll('.location-traps-section .location-trap-row').length === 1, 'the trap added and the picker closed')
    // Its row shows its stat block in the pane, with no back button: Esc goes back.
    await js(() => document.querySelector('.location-trap-row').click())
    await until(n => document.querySelector('.location-detail .sb-name')?.textContent === n, 'the trap\'s stat block', trapName)
    if (await js(() => !!document.querySelector('.location-detail .sb-header button[title^="Back to"]'))) fail('The stat block has a back button')
    await key('Escape')
    await until(() => !!document.querySelector('.location-here'), 'this location again')
    // Delete removes the trap whose stat block the pane shows.
    await js(() => document.querySelector('.location-trap-row').click())
    await until(n => document.querySelector('.location-detail .sb-name')?.textContent === n, 'the trap\'s stat block again', trapName)
    await js(() => document.activeElement?.blur())
    await key('Delete')
    await until(() => window.api.entity.get('location', 'town').then(l => !l.traps) && !!document.querySelector('.location-here') && !document.querySelector('.location-traps-section'), 'the trap removed by Delete')
    await js(() => document.querySelector('.location-add-treasure').click())
    await until(() => !!document.querySelector('.location-picker-treasure .location-add-currency'), 'the treasure picker')
    await key('Escape')
    await until(() => !document.querySelector('.location-picker'), 'the picker closed by Esc')
    // A click on the map's background closes it too.
    await js(() => document.querySelector('.location-add-treasure').click())
    await until(() => !!document.querySelector('.location-picker-treasure'), 'the treasure picker once more')
    const empty = await screenAt({ x: 0.5, y: 0.95 }, townImg)
    await mouse('.location-map', 'click', { clientX: empty.x, clientY: empty.y })
    await until(() => !document.querySelector('.location-picker') && !!document.querySelector('.location-here'), 'the picker closed by a click on the map')
    await js(() => document.querySelector('.location-add-treasure').click())
    await until(() => !!document.querySelector('.location-picker-treasure .location-add-currency'), 'the treasure picker again')
    await js(() => document.querySelector('.location-picker-treasure .location-add-currency').click())
    await until(() => document.querySelectorAll('.location-treasure-list .treasure-row').length === 1 && !document.querySelector('.location-picker'), 'the currency added')

    // ── The description is edited in place by double click; Esc puts it back ──
    await mouse('.location-here .location-description', 'dblclick')
    await until(() => document.querySelector('.location-here .notes-prose')?.getAttribute('contenteditable') === 'true', 'the description editable')
    await js(() => { document.querySelector('.location-here .notes-prose').focus(); document.execCommand('insertText', false, ' Gulls everywhere.') })
    await until(() => window.api.entity.get('location', 'town').then(l => l.description.includes('Gulls everywhere.')), 'the description saved')
    await js(() => document.querySelector('.location-here .notes-prose').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await until(() => window.api.entity.get('location', 'town').then(l => l.description === 'A fishing town on a drowned coast.') && document.querySelector('.location-here .notes-prose')?.getAttribute('contenteditable') === 'false', 'the description put back')

    // No The party is here: moving the party is Play's (here through main, as its Move PCs ▸ All PCs does).
    if (await js(() => !!document.querySelector('.location-party-here'))) fail('The Location page still has The party is here')
    await js(() => window.api.pc.move(['brannoc', 'ilsa'], 'town'))
    await until(() => Promise.all(['brannoc', 'ilsa'].map(id => window.api.entity.get('player-character', id))).then(ps => ps.every(p => p.locationId === 'town')), 'the party moved to the town')
    if (await noParty() !== '0,false') fail('The town\'s page shows where the PCs are: ' + await noParty())
    await sleep(300)
    await screenshot('out/locations-town-after.png')

    // ── Deleting a place deletes its connections ──
    await js(() => window.api.entity.delete('location', 'abbey'))
    await until(() => window.api.entity.list('connection').then(cs => cs.length === 0), 'the abbey\'s connection deleted with it')
    await until(() => !document.querySelector('.map-connection-stub'), 'the stub gone')

    // ── The Party window (Play's dashboard: Party, or p) shows where the party is, the path of places a link each; split,
    // each PC's place ──
    const party = popoutHelpers(BrowserWindow, sleep)
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-list-tab[data-list="party"]'), 'the dashboard'); await js(() => document.querySelector('.play-list-tab[data-list="party"]').click()); await until(() => !!document.querySelector('.play-dashboard .play-party'), 'the Party list')
    const partyWin = await party.popped(() => js(() => document.querySelector('.play-dashboard .play-party .pane-popout').click()))
    await party.puntil(partyWin, () => document.querySelector('.home-party-where .home-party-places')?.textContent === 'Drowned Bell › Harrowmere', 'where the party is (the path from the root)')
    await js(() => window.api.entity.get('player-character', 'ilsa').then(p => window.api.entity.save('player-character', { ...p, locationId: 'nave' })))
    await party.puntil(partyWin, () => { if (!document.querySelector('.play-party')) document.querySelector('.play-list-tab[data-list="party"]')?.click(); return document.querySelector('.home-party-where .home-party-places')?.textContent === 'Brannoc: Harrowmere · Ilsa: Nave' }, 'each PC\'s place when the party is split')
    // The dashboard: a tab for each group.
    await until(() => document.querySelectorAll('.play-tab').length === 2, 'a tab for each group on the dashboard')
    if (await js(() => { const main = document.querySelector('.play-dashboard').parentElement; return main.scrollHeight > main.clientHeight })) fail('The dashboard scrolls with a split party')
    await party.pshot(partyWin, 'out/locations-home.png')
    await party.pjs(partyWin, () => [...document.querySelectorAll('.home-party-where .home-party-place')].find(a => a.textContent === 'Nave').click())
    partyWin.close()
    // The Nave is a room: its link opens the chapel's page with it selected.
    await onPage('Old Chapel')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Nave' && document.querySelector('.location-map .map-pin.selected')?.dataset.id === 'nave', 'the Nave selected on the chapel\'s map')
    // Locations opens at the page last shown (the chapel's, from the Nave's link), not where the party is; up to the town.
    await nav('Locations')
    await onPage('Old Chapel')
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Harrowmere')

    // ── + Place inside on a room: it gets a page (opened), the new place's name typed in its row there ──
    await js(l => window.api.entity.save('location', l), loc('boathouse', 'Boathouse', { parentId: 'town', key: '9', mapPos: { x: 0.15, y: 0.2 } }))
    await until(p => !!document.querySelector(p), 'the boathouse\'s pin', pin('boathouse'))
    await mouse(pin('boathouse'), 'click')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Boathouse' && !!document.querySelector('.location-summary-add-place'), 'the boathouse\'s summary')
    await js(() => document.querySelector('.location-summary-add-place').click())
    await onPage('Boathouse')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Name' && !!document.activeElement.closest('.location-row'), 'the new place\'s name being typed in its row')
    await typeInPlace('Slipway')
    await until(() => window.api.entity.list('location').then(ls => ls.some(l => l.name === 'Slipway' && l.parentId === 'boathouse' && l.key === '1')), 'the new place inside the boathouse')
    await sleep(300)
    await screenshot('out/locations-place-inside.png')
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Harrowmere')
    await until(() => document.querySelector('.location-summary .location-summary-name')?.textContent === 'Boathouse' && !!document.querySelector('.location-summary .location-summary-open') && !document.querySelector('.location-summary-adds'), 'the boathouse selected, a container now (its open icon, no + buttons)')
    await js(async () => { for (const l of (await window.api.entity.list('location')).filter(l => l.parentId === 'boathouse')) await window.api.entity.delete('location', l.id); await window.api.entity.delete('location', 'boathouse') })
    await until(() => !document.querySelector('.location-map .map-pin[data-id="boathouse"]'), 'the boathouse gone')

    // ── Events here on a place's summary (the town, from the top level); a click opens the event on the Story page ──
    await js(() => document.querySelector('.location-map-up').click())
    await onPage('Drowned Bell')
    await js(() => document.querySelector('.location-view-toggle')?.getAttribute('aria-label') === 'Show the map' && document.querySelector('.location-view-toggle').click())
    await until(p => !!document.querySelector(p), 'the town\'s pin', pin('town'))
    await mouse(pin('town'), 'click')
    await until(() => document.querySelector('.location-summary .location-fact-events')?.textContent === 'Wreckers on the road', 'Events here on the town\'s summary')
    await sleep(300)
    await screenshot('out/locations-events-here.png')
    await js(() => document.querySelector('.location-summary .location-fact-events .entity-link').click())
    await until(() => document.querySelector('.story-event-pane .story-event-name')?.textContent === 'Wreckers on the road', 'the event on the Story page')
    await sleep(300)
    await screenshot('out/locations-event-story.png')


    // ── Crowded pins: labels never overlap each other or another pin's marker; with no room, a key alone (its whole
    // label in the tooltip and on hover), and zooming in gives them room again ──
    const dockNames = ['Harbourmaster\'s Office', 'Net Mender\'s Loft', 'Salt Warehouse', 'Fishmonger\'s Row', 'Old Ropewalk', 'Smuggler\'s Cellar',
      'Customs House', 'Chandlery', 'Boatwright\'s Shed', 'Tar Pits', 'Lantern Pier', 'Gull Rock Steps']
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('docks', 'Drowned Docks', { mapPos: { x: 0.2, y: 0.3 }, revealed: true, keyPrefix: 'G', mapSketch: true }),
      ...dockNames.map((name, i) => loc(`dock${i}`, name, { parentId: 'docks', key: String(18 + i), revealed: true, mapPos: { x: 0.4 + (i % 4) * 0.06, y: 0.42 + Math.floor(i / 4) * 0.06 } })),
    ])
    await nav('Locations')
    await onPage('Drowned Bell')
    await until(p => !!document.querySelector(p), 'the docks\' pin', pin('docks'))
    await mouse(pin('docks'), 'dblclick')
    await onPage('Drowned Docks')
    await until(() => document.querySelectorAll('.location-map .map-pin').length === 12 && document.querySelectorAll('.location-map .map-pin-label:not([data-form="full"])').length > 0, 'the crowded docks, some labels short or left out')
    await sleep(300)
    // Every label shown (full or short) against every other one and every other pin's marker.
    const labelClashes = () => js(() => {
      const shown = [...document.querySelectorAll('.location-map .map-pin')].map(p => ({ id: p.dataset.id, form: p.querySelector('.map-pin-label').dataset.form, label: p.querySelector('.map-pin-label').getBoundingClientRect(), marker: p.querySelector(':is(.map-pin-hit, .map-pin-marker)').getBoundingClientRect() }))
      const hit = (a, b) => a.left + 0.5 < b.right && b.left + 0.5 < a.right && a.top + 0.5 < b.bottom && b.top + 0.5 < a.bottom
      const out = []
      for (const a of shown) if (a.form !== 'none') for (const b of shown) if (a !== b) {
        if (b.form !== 'none' && a.id < b.id && hit(a.label, b.label)) out.push(`${a.id} label over ${b.id} label`)
        if (hit(a.label, b.marker)) out.push(`${a.id} label over ${b.id} marker`)
      }
      return { out, forms: shown.map(s => s.form) }
    })
    const crowded = await labelClashes()
    if (crowded.out.length) fail('Labels overlap on the crowded map: ' + crowded.out.join(', '))
    if (!crowded.forms.includes('full')) fail('No label has room for its full form on the crowded map: ' + crowded.forms.join())
    // A label not in full (its key alone, or none: which depends on where labels were, as they keep their places while
    // free) has its whole label in the tooltip; a short one shows its key alone.
    const short = await js(() => { const l = document.querySelector('.location-map .map-pin-label:not([data-form="full"])'), p = l.closest('.map-pin'); return { form: l.dataset.form, text: l.innerText.trim(), key: l.querySelector('.map-pin-key').textContent, title: p.title, name: getComputedStyle(l.querySelector('.map-pin-name')).visibility, label: getComputedStyle(l).visibility } })
    if (!/^G\d+ /.test(short.title) || (short.form === 'short' ? short.text !== short.key || short.name !== 'hidden' : short.label !== 'hidden')) fail('A label not in full is not its key alone (or hidden) with its whole label in the tooltip: ' + JSON.stringify(short))
    await screenshot('out/locations-crowded-labels.png')
    await shot(win, 'out/locations-crowded-closeup.png', await js(() => { const rs = [...document.querySelectorAll('.location-map .map-pin')].map(p => p.getBoundingClientRect()); const x0 = Math.min(...rs.map(r => r.left)) - 90, y0 = Math.min(...rs.map(r => r.top)) - 30; return { x: Math.round(x0), y: Math.round(y0), width: Math.round(Math.max(...rs.map(r => r.right)) - x0 + 90), height: Math.round(Math.max(...rs.map(r => r.bottom)) - y0 + 40) } }))
    // Zoomed in, the pins spread out: more labels take their full form, still none overlapping.
    for (let i = 0; i < 3; i++) await js(() => document.querySelector('.location-map-tool[aria-label="Zoom in"]').click())
    await sleep(400)
    const zoomed = await labelClashes()
    if (zoomed.out.length) fail('Labels overlap zoomed in: ' + zoomed.out.join(', '))
    if (zoomed.forms.filter(f => f === 'full').length <= crowded.forms.filter(f => f === 'full').length) fail('Zooming in gave no label more room: ' + crowded.forms.join() + ' -> ' + zoomed.forms.join())
    await screenshot('out/locations-crowded-zoomed.png')
    clearTimeout(timeout)
    console.log('Locations smoke passed (with NPCs on the map: out/locations-npc-chips.png, out/locations-npc-chips-crop.png, out/locations-move-npcs.png)')
    finish(0)
  } catch (e) {
    console.error(e)
    finish(1)
  }
})
