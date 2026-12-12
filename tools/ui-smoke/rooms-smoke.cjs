// Rooms on a battle map, end to end, on an invented dungeon (fixtures/dungeon-map.cjs): the rooms view (the brush,
// shown on a map image without a grid; Find rooms and Grid… only there, not in the ⋯); Find rooms finds the map's
// grid and gives each pinned room the squares of its floor, and makes a hidden block on the map (no place) for the
// hall and each corridor, shown neither in the Locations table nor on Play; clicking an area selects its place, and a
// block the block (the pane stays the location's; its size in its tooltip); revealing a room shows exactly its squares
// on the Player window (its pixels light, the rest of the map dark), and revealing a block its squares; painting
// (every area filled in a colour, touching ones never alike; the hint naming the square's owner, or Empty, else what
// is selected): a drag from inside a room extends it, taking a block's squares, and marks it the DM's, a right drag
// erases (the squares empty), Ctrl+Z puts back, a click selects, a middle drag pans and paints nothing, a drag from an
// empty square makes a new block with nothing selected and adds to the selected block otherwise, Esc ends; Find rooms
// again starts from scratch: it asks before replacing the painted room and block (Cancel changes nothing), then finds
// every room as the first time, the painted block gone, a revealed block kept revealed; Make a place of the hall's
// block (its menu), its connections moving to the new place; a right drag from a pin onto a block connects them (drawn
// from the block's middle square; the shrine's exit arrow then leads onto the block); deleting a block (Del, Ctrl+Z); Grid… moves the grid's overlay and the saved grid, and its Measure sets
// the grid from a drag across 3 x 2 squares of the drawn grid; Hide all on this map (the ⋯) hides its rooms and blocks
// (not a sub-map's place), the Player window then showing nothing of it, and Ctrl+Z puts them back. Windows are hidden and render offscreen. Run with `npm run test:ui -- rooms` (or
// `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const dungeon = require('./fixtures/dungeon-map.cjs')
const { playerPlaceKey } = require('./player-keys.cjs')
const { popoutHelpers } = require('./popout-helpers.cjs')
const root = mkdtempSync(join(tmpdir(), '4e-rooms-ui-'))
app.setPath('appData', root)
mkdirSync(join(root, 'user'))
app.setPath('userData', join(root, 'user'))
process.env.FOUR_E_CONTENT_DIR = require('./test-content.cjs').testContentDir()
require(join(process.env.FOUR_E_OUT_DIR || resolve(__dirname, '../../out'), 'main/index.js'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const finish = code => app.exit(code)
const timeout = setTimeout(() => { console.error('Rooms smoke timed out'); finish(1) }, 180000)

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
    const { popped, pjs: wjs, puntil, pshot } = popoutHelpers(BrowserWindow, sleep)
    // The window's current frame (the `paint` event of an offscreen window).
    const frame = async w => {
      let f = null
      const on = (_e, _dirty, image) => { f = image }
      w.webContents.on('paint', on)
      w.webContents.invalidate()
      for (let i = 0; i < 50 && !f; i++) await sleep(100)
      w.webContents.off('paint', on)
      return f
    }
    const shot = async (w, path, rect) => { let f = await frame(w); if (f && !f.isEmpty() && rect) { const k = f.getSize().width / await w.webContents.executeJavaScript('innerWidth'); f = f.crop({ x: Math.max(0, Math.round(rect.x * k)), y: Math.max(0, Math.round(rect.y * k)), width: Math.round(rect.width * k), height: Math.round(rect.height * k) }) } if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG()) }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 100; i++) { if (await js(fn, ...args)) return; await sleep(100) } await shot(win, 'out/rooms-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    const get = id => js(id => window.api.entity.get('location', id), id)
    // The places, without the adventure's root (its top level, holding the crypt).
    const list = () => js(() => window.api.entity.list('location').then(ls => ls.filter(l => l.parentId)))
    const nav = label => js(l => [...document.querySelectorAll('nav button')].find(b => b.textContent.trim().endsWith(l)).click(), label)
    const menuItem = label => js(l => { const b = [...document.querySelectorAll('.location-menu button')].find(b => b.textContent.startsWith(l)); if (b) b.click(); return !!b }, label)
    // Where an image point (0-1) is on the screen: the map image's layer is the image's box (no turn here).
    const screenAt = p => js(p => { const r = document.querySelector('.location-map .location-map-layer').getBoundingClientRect(); return { x: r.left + p.x * r.width, y: r.top + p.y * r.height } }, p)
    // A mouse event on whatever is under an image point, as the DM's click would land.
    const mouseAt = async (p, type, opts = {}) => {
      const s = await screenAt(p)
      return js((s, type, o) => { const el = document.elementFromPoint(s.x, s.y); el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: s.x, clientY: s.y, button: type === 'contextmenu' ? 2 : 0, ...o })); return el.getAttribute('class') ?? el.tagName }, s, type, opts)
    }

    await js(() => { window.__confirms = []; window.confirm = m => { window.__confirms.push(m); return true } })
    await js(async () => { const c = await window.api.adventure.create('Crypt of Ash'); await window.api.adventure.open(c.id) })
    await sleep(800)
    const { SQUARE, W, H, ROOMS, CORRIDORS, DOORS, centre, corner, square } = dungeon
    const mapId = await js(async (src, ...args) => {
      // eslint-disable-next-line no-new-func
      const draw = new Function(`return (${src})`)()
      return window.api.image.saveData(await draw(...args), 'png')
    }, dungeon.drawDungeon.toString(), SQUARE, W, H, ROOMS, CORRIDORS, DOORS)
    // The crypt holds the map; the three numbered rooms are pinned on their numbers. The party is in the crypt itself
    // (in none of its rooms); Locations opens at the top level (never where the party is), the crypt from its row.
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('crypt', 'Ash Crypt', { mapImageId: mapId, keyPrefix: 'K', mapPos: { x: 0.5, y: 0.5 }, revealed: true }),
      loc('r1', 'Guard Room', { parentId: 'crypt', key: '1', mapPos: centre('r1') }),
      loc('r2', 'Ossuary', { parentId: 'crypt', key: '2', mapPos: centre('r2') }),
      loc('r3', 'Shrine', { parentId: 'crypt', key: '3', mapPos: centre('r3') }),
    ])
    await js(p => window.api.entity.save('player-character', p), { id: 'vela', name: 'Vela', playerName: '', color: '#2e6a8a', active: true, locationId: 'crypt', createdAt: now, updatedAt: now })
    await sleep(500)
    await nav('Locations')
    await until(() => !!document.querySelector('.location-table .location-row[data-id="crypt"]'), 'the top level')
    await js(() => document.querySelector('.location-table .location-row[data-id="crypt"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Ash Crypt' && !!document.querySelector('.location-map .location-map-image'), 'the crypt\'s page and map')
    await until(() => document.querySelectorAll('.location-map .map-pin').length === 3, 'the three pins')
    if (await js(() => !!document.querySelector('.location-page .party-chip[data-pc], .location-holder-chips, .map-exit'))) fail('The Locations page shows where the PCs are')
    if (await js(() => !!document.querySelector('.location-map .map-area'))) fail('Areas before Find rooms')

    // Squares as stored ("4: 3..9, 12") and the square under an image point (0-1), on the crypt's grid.
    const decode = rows => (rows ?? []).flatMap(row => {
      const m = /^(?:(\d+)\/)?(-?\d+):(.*)$/.exec(row)
      return m[3].split(',').flatMap(part => { const [a, b] = part.trim().split('..').map(Number); return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => `${m[1] ?? 0}:${a + i},${m[2]}`) })
    })
    let grid
    // Polls a condition in this process (the DM's data through the window's API).
    const waitFor = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await sleep(100) } await shot(win, 'out/rooms-smoke-failure.png'); throw new Error('Timed out waiting for ' + what) }
    const cellOf = p => `0:${Math.floor((p.x * W - grid.x) / grid.size)},${Math.floor((p.y * H - grid.y) / grid.size)}`
    const has = (l, p) => decode(l.area?.squares).includes(cellOf(p))

    // ── Find rooms (the rooms view's, opened by the brush; not in the ⋯): the grid, squares for each pinned room, a
    // block for the hall and each corridor ──
    await js(() => document.querySelector('.location-more').click())
    await until(() => !!document.querySelector('.location-menu'), 'the page\'s menu')
    if (await js(() => /Find rooms|Grid/.test(document.querySelector('.location-menu').textContent))) fail('Find rooms or Grid… is still in the ⋯ menu')
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    if (await js(() => document.querySelector('.location-paint')?.getAttribute('aria-label')) !== 'Rooms') fail('No Rooms brush on a map with an image and no grid')
    if (await js(() => !!document.querySelector('.location-find-rooms'))) fail('Find rooms shows outside the rooms view')
    const brushAt = () => js(() => { const r = document.querySelector('.location-paint').getBoundingClientRect(); return `${r.left},${r.top}` })
    const brushBefore = await brushAt()
    await js(() => document.querySelector('.location-paint').click())
    await until(() => !!document.querySelector('.location-find-rooms') && !!document.querySelector('.location-grid-item') && /^No grid/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'the rooms view, its tools and its hint without a grid')
    if (await js(() => document.querySelector('.location-find-rooms').getAttribute('aria-label')) !== 'Find rooms') fail('The tool is not "Find rooms"')
    if (await brushAt() !== brushBefore) fail('The brush moved when the rooms view opened')
    await sleep(200)
    await shot(win, 'out/rooms-view-no-grid.png')
    await js(() => document.querySelector('.location-find-rooms').click())
    await until(() => document.querySelectorAll('.location-map .map-area').length >= 7, 'the areas drawn')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-map').classList.contains('painting') && !document.querySelector('.location-find-rooms'), 'the rooms view closed')
    grid = (await get('crypt')).mapGrid
    if (!grid || Math.abs(grid.size - SQUARE) > 0.5 || Math.min(grid.x % SQUARE, SQUARE - grid.x % SQUARE) > 1.5 || Math.min(grid.y % SQUARE, SQUARE - grid.y % SQUARE) > 1.5) fail('The crypt\'s grid is wrong: ' + JSON.stringify(grid))
    const all = await list()
    const byId = Object.fromEntries(all.map(l => [l.id, l]))
    for (const id of ['r1', 'r2', 'r3']) {
      const a = byId[id].area
      const [, , w, h] = ROOMS[id].rect
      if (!a || decode(a.squares).length !== w * h) fail(`${id} has ${decode(a?.squares).length} squares, not ${w * h}`)
      if (a.manual) fail(`${id}'s found area is marked as the DM's`)
      if (!has(byId[id], corner(id))) fail(`${id}'s squares miss its own corner`)
      for (const other of ['r1', 'r2', 'r3', 'hall'].filter(o => o !== id)) if (has(byId[id], centre(other))) fail(`${id}'s squares take in ${other}`)
    }
    // The floor no pin reached is blocks on the crypt's map, not places.
    if (all.length !== 4) fail(`Find rooms made places: ${all.map(l => l.name).join(', ')}`)
    const blocksNow = async () => (await get('crypt')).mapBlocks ?? []
    let blocks = await blocksNow()
    if (blocks.length !== 4) fail(`Find rooms made ${blocks.length} blocks, not 4: ${blocks.map(b => JSON.stringify(b.squares)).join(' ')}`)
    if (blocks.some(b => b.revealed || b.manual || b.name)) fail('A block is revealed, the DM\'s, or named')
    const blockAt = (pt, bs = blocks) => bs.find(b => decode(b.squares).includes(cellOf(pt)))
    const hall = blockAt(centre('hall'))
    const corridors = [square(8, 3), square(13, 9), square(4, 7)].map(p => blockAt(p))
    if (!hall || corridors.some(c => !c) || new Set([hall, ...corridors].map(b => b.id)).size !== 4) fail('The blocks are not the hall and the three corridors')
    // No square is two rooms' or blocks'.
    const owned = [...all.flatMap(l => decode(l.area?.squares)), ...blocks.flatMap(b => decode(b.squares))]
    if (new Set(owned).size !== owned.length) fail('A square belongs to two areas')
    // Blocks have no pins: still three.
    if (await js(() => document.querySelectorAll('.location-map .map-pin').length) !== 3) fail('Blocks got pins')
    if (await js(() => document.querySelectorAll('.location-map .map-area.map-block.hidden-area').length) !== 4) fail('The blocks are not drawn, hidden')
    if (await js(() => document.querySelectorAll('.location-map .map-area.hidden-area').length) !== 7) fail('The new areas are not all hidden')
    // No grid drawn while not painting.
    if (await js(() => !!document.querySelector('.location-map .location-grid'))) fail('The grid shows while not painting')
    await shot(win, 'out/rooms-found.png')

    // ── Blocks are nowhere but on the map: not in the Locations table, nor on Play's dashboard ──
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => document.querySelectorAll('.location-table .location-row').length === 3, 'the table of the three rooms')
    if (await js(() => /Passage|Block/.test(document.querySelector('.location-table').textContent))) fail('A block shows in the Locations table')
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => !!document.querySelector('.location-map .location-map-image'), 'the map again')
    await nav('Play')
    await until(() => { document.querySelector('.play-dashboard .play-list-tab[data-list="nearby"]')?.click(); return !!document.querySelector('.play-dashboard .play-nearby-row') }, 'Play\'s dashboard, its Nearby listing the places')
    if (await js(() => /Passage|Block/.test(document.querySelector('.play-dashboard').textContent))) fail('A block shows on Play\'s dashboard: ' + await js(() => document.querySelector('.play-nearby').textContent))
    await nav('Locations')
    await until(() => document.querySelectorAll('.location-map .map-area').length >= 7, 'the crypt\'s map again')

    // ── Click an area: its place is selected; click a block: the block is, the pane staying the crypt's own (a block
    // has no pane: its size is in its tooltip) ──
    if (!/map-block/.test(await mouseAt(square(13, 9), 'click'))) fail('The corridor\'s block is not under the pointer')
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.block === id, 'the corridor block selected', corridors[1].id)
    if (await js(() => !!document.querySelector('.location-block-pane') || !!document.querySelector('.location-summary') || !document.querySelector('.location-side .location-here'))) fail('Selecting a block changed the pane')
    const blockTitle = await js(id => document.querySelector(`.location-map .map-area[data-block="${id}"] title`)?.textContent, corridors[1].id)
    if (blockTitle !== `Block · ${decode(corridors[1].squares).length} squares (hidden from players)`) fail('The block\'s tooltip is wrong: ' + blockTitle)
    await mouseAt(corner('r1'), 'click')
    await until(() => document.querySelector('.location-map .map-area.selected')?.dataset.id === 'r1' && document.querySelector('.location-map .map-pin.selected')?.dataset.id === 'r1', 'the guard room selected by its area')

    // ── A connection may end on a block (2026-12-11: stairs often start or end in a hallway): a right drag from the
    // shrine's pin onto the hall's block connects them, drawn from the block's middle square; the pane names it ──
    const hallEnd = `block:crypt:${hall.id}`
    const hallAt = await screenAt(centre('hall'))
    await js((s, to) => {
      const el = document.querySelector(s), r = el.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2, buttons: 2, pointerId: 1, isPrimary: true })
      el.dispatchEvent(ev('pointerdown', c.x, c.y))
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, button: 2 }))
      window.dispatchEvent(ev('pointermove', (c.x + to.x) / 2, (c.y + to.y) / 2))
      window.dispatchEvent(ev('pointermove', to.x, to.y))
    }, '.location-map .map-pin[data-id="r3"] :is(.map-pin-hit, .map-pin-marker)', hallAt)
    let stairs
    await sleep(100)
    await js(to => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: to.x, clientY: to.y, button: 2, pointerId: 1, isPrimary: true })), hallAt)
    await waitFor(async () => { stairs = (await js(() => window.api.entity.list('connection')))[0]; return !!stairs }, 'the shrine connected to the hall by a right drag')
    if (stairs.a !== 'r3' || stairs.b !== 'crypt' || stairs.bBlock !== hall.id || stairs.aBlock) fail('The connection does not end on the hall\'s block: ' + JSON.stringify(stairs))
    await until(e => !!document.querySelector(`.location-map .map-connection[data-a="r3"][data-b="${e}"]`) && /Passage \(on Ash Crypt\)/.test(document.querySelector('.location-connection-pane')?.textContent ?? ''), 'the line drawn and the pane naming the passage', hallEnd)
    const blockPoint = await js(e => {
      const g = document.querySelector(`.location-map .map-connection[data-b="${e}"]`), box = document.querySelector('.location-map').getBoundingClientRect(), l = document.querySelector('.location-map .location-map-layer').getBoundingClientRect()
      return { x: (box.left + Number(g.dataset.x2) - l.left) / l.width, y: (box.top + Number(g.dataset.y2) - l.top) / l.height, dot: !!g.querySelector('.map-connection-block-end') }
    }, hallEnd)
    const hallMid = centre('hall')
    if (!blockPoint.dot || !decode(hall.squares).includes(cellOf(blockPoint)) || Math.hypot((blockPoint.x - hallMid.x) * W, (blockPoint.y - hallMid.y) * H) > grid.size) fail('The line is not drawn from the hall\'s middle square: ' + JSON.stringify({ blockPoint, hallMid }))
    await shot(win, 'out/rooms-connection-block.png')

    // ── Reveal the guard room (Hidden in its area's menu) and show the map (the dashboard's Show map: Vela is in the
    // crypt, which holds it): players see exactly its squares ──
    // (A right click so soon after a right drag's release is taken for its menu event: useMapView ignores it.)
    await sleep(400)
    await mouseAt(corner('r1'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the area\'s menu')
    const items = await js(() => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join('|'))
    if (!/Hidden/.test(items) || !/Paint squares/.test(items) || !/Add a room part here…/.test(items) || /Clear room|Redo room/.test(items)) fail('The area\'s menu is wrong: ' + items)
    await menuItem('Hidden')
    await until(() => window.api.entity.get('location', 'r1').then(l => l.revealed === true), 'the guard room revealed')
    await until(() => !document.querySelector('.location-map .map-area[data-id="r1"]').classList.contains('hidden-area'), 'the guard room drawn as revealed')
    await js(() => window.api.play.player({ kind: 'view', view: 'map' }))
    let player
    for (let i = 0; i < 50 && !player; i++) { player = BrowserWindow.getAllWindows().find(w => w !== win && !w.webContents.isLoading() && w.webContents.getURL().includes('player')); if (!player) await sleep(100) }
    if (!player) fail('The Player window did not open')
    const pjs = (fn, ...args) => player.webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
    for (let i = 0; i < 60 && !(await pjs(() => !!document.querySelector('.player-map-mask .player-map-area') && !!document.querySelector('.player-map img')?.complete)); i++) await sleep(100)
    const shownAreas = await pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => `${g.dataset.id}:${g.querySelectorAll('rect').length}`).join())
    // Keyed opaquely: no place id reaches players.
    if (shownAreas !== `${playerPlaceKey('r1')}:${ROOMS.r1.rect[2] * ROOMS.r1.rect[3]}`) fail('The Player window\'s mask is not the guard room\'s squares: ' + shownAreas)
    // No markers: no PC is in a room on it (the revealed rooms show themselves; no place text ever), and blocks have none.
    if (await pjs(() => document.querySelectorAll('.player-map .map-pin').length) !== 0) fail('The Player window\'s map has markers with no PCs there')
    if (await pjs(() => /Guard Room|Ossuary|Shrine|Ash Crypt|"r1"/.test(document.body.outerHTML))) fail('The Player window\'s map has a place\'s name or id')
    await sleep(500)
    // Its pixels: inside the guard room light (the map's floor), on its walls (the squares drawn a little larger) not
    // black; the other rooms, the blocks and the rock a square away dark.
    const sample = async points => {
      const f = await frame(player)
      const size = f.getSize(), bmp = f.toBitmap()
      const scale = size.width / await pjs(() => innerWidth)
      const layer = await pjs(() => { const r = document.querySelector('.player-map .location-map-layer').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } })
      return points.map(p => {
        const x = Math.round((layer.left + p.x * layer.width) * scale), y = Math.round((layer.top + p.y * layer.height) * scale)
        // Off the window (the view fits what is revealed, so the rest of the image may lie past its edges): nothing.
        if (x < 0 || y < 0 || x >= size.width || y >= size.height) return null
        const i = 4 * (y * size.width + x)
        return 0.114 * bmp[i] + 0.587 * bmp[i + 1] + 0.299 * bmp[i + 2] // BGRA
      })
    }
    // The view fits what players have discovered: the guard room with a square's margin (its zoom capped at a square an
    // eighth of the window's shorter side), its centre at the window's; it eases to a new fit as more is revealed.
    const playerFits = async (squares, what) => {
      const g = (await get('crypt')).mapGrid
      const cells = squares.map(k => k.split(/[:,]/).map(Number))
      const x0 = Math.min(...cells.map(c => c[1])) * g.size + g.x - g.size, x1 = (Math.max(...cells.map(c => c[1])) + 1) * g.size + g.x + g.size
      const y0 = Math.min(...cells.map(c => c[2])) * g.size + g.y - g.size, y1 = (Math.max(...cells.map(c => c[2])) + 1) * g.size + g.y + g.size
      let got
      for (let i = 0; i < 60; i++) {
        got = await pjs(() => { const b = document.querySelector('.player-map').getBoundingClientRect(), l = document.querySelector('.player-map .location-map-layer').getBoundingClientRect(); return { b: { left: b.left, top: b.top, width: b.width, height: b.height }, l: { left: l.left, top: l.top, width: l.width } } })
        const k = got.l.width / W, want = Math.min(got.b.width / (x1 - x0), got.b.height / (y1 - y0), Math.min(got.b.width, got.b.height) / (8 * g.size))
        const cx = got.l.left + (x0 + x1) / 2 * k, cy = got.l.top + (y0 + y1) / 2 * k
        if (Math.abs(k - want) / want < 0.02 && Math.abs(cx - (got.b.left + got.b.width / 2)) < 4 && Math.abs(cy - (got.b.top + got.b.height / 2)) < 4) return
        await sleep(100)
      }
      fail('The Player window\'s view does not fit ' + what + ': ' + JSON.stringify({ got, want: { x0, y0, x1, y1 } }))
    }
    await playerFits(decode((await get('r1')).area.squares), 'the guard room')
    // Black around the map, so its edges never show: the window's margin, past the image, is black.
    if (await pjs(() => getComputedStyle(document.querySelector('.player-map').parentElement).backgroundColor) !== 'rgb(0, 0, 0)') fail('The Player window\'s map is not on black')
    const lit = [corner('r1'), { x: (1 + 5.4) * SQUARE / W, y: (1 + 4.4) * SQUARE / H }, { x: (1 + 1.5) * SQUARE / W, y: (1 + 3.5) * SQUARE / H }]
    const darkPts = [corner('r2'), centre('r2'), corner('r3'), centre('hall'), square(8, 3), square(13, 9), square(4, 7), { x: 0.02, y: 0.98 }, { x: 0.5, y: 0.5 }]
    const [litLum, darkLum] = [await sample(lit), await sample(darkPts)]
    if (litLum.some(l => l == null || l < 120)) fail('The revealed room is not shown: ' + litLum.map(Math.round).join())
    if (darkLum.some(l => l != null && l > 12)) fail('Something hidden shows on the Player window: ' + darkLum.map(Math.round).join())
    await shot(player, 'out/rooms-player-one-room.png')
    // ── A PC in the guard room: its chip on the Player window is one grid square across at the view's scale (the
    // fit is the revealed squares', so the PC moves nothing) ──
    const vela = await js(() => window.api.entity.get('player-character', 'vela'))
    await js(p => window.api.entity.save('player-character', p), { ...vela, locationId: 'r1' })
    const chipIsSquare = async what => {
      const g = (await get('crypt')).mapGrid
      let got
      for (let i = 0; i < 60; i++) {
        got = await pjs(() => { const c = document.querySelector('.player-map .player-marker .party-chip[data-pc="vela"]'), l = document.querySelector('.player-map .location-map-layer'); return c && l ? { chip: c.getBoundingClientRect().width, layer: l.getBoundingClientRect().width } : null })
        if (got && Math.abs(got.chip - g.size * got.layer / W) <= 1.5) { console.log(`Vela's chip on the Player window: ${got.chip.toFixed(1)}px, a ${g.size.toFixed(1)}px square at ${(got.layer / W).toFixed(3)} (${what})`); return }
        await sleep(100)
      }
      fail(`The Player window's PC chip is not a grid square across (${what}): ${JSON.stringify({ got, square: g.size, W })}`)
    }
    await chipIsSquare('the guard room fitted')

    // ── Reveal a block (Hidden in its menu): players see its squares too, no pin, no name ──
    await mouseAt(square(13, 9), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the block\'s menu')
    const blockItems = await js(() => [...document.querySelectorAll('.location-menu > button')].map(b => b.textContent).join('|'))
    if (!/Hidden/.test(blockItems) || !/Make a place/.test(blockItems) || !/Delete/.test(blockItems) || !/Connect to…/.test(blockItems) || /Open|Move PCs/.test(blockItems)) fail('The block\'s menu is wrong: ' + blockItems)
    await menuItem('Hidden')
    await waitFor(async () => blockAt(square(13, 9), await blocksNow())?.revealed === true, 'the corridor block revealed')
    await until(id => !document.querySelector(`.location-map .map-area[data-block="${id}"]`).classList.contains('hidden-area'), 'the block drawn as revealed', corridors[1].id)
    await waitFor(async () => (await pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => g.dataset.id).sort().join())) === ['block:' + corridors[1].id, playerPlaceKey('r1')].sort().join(), 'the block on the Player window')
    if (await pjs(() => document.querySelectorAll('.player-map .map-pin').length) !== 0) fail('A revealed block got a marker on the Player window')
    await sleep(500)
    // The view eases out to fit both.
    await playerFits([...decode((await get('r1')).area.squares), ...decode(blockAt(square(13, 9), await blocksNow()).squares)], 'the guard room and the corridor block')
    // The window's corner (its margin) is black, as is every pixel past the image.
    const [cornerLum] = await (async () => { const f = await frame(player); const bmp = f.toBitmap(); return [0.114 * bmp[0] + 0.587 * bmp[1] + 0.299 * bmp[2]] })()
    if (cornerLum > 3) fail('The Player window\'s margin is not black: ' + cornerLum)
    await shot(player, 'out/rooms-player-fit-two.png')
    const corridorLit = await sample([square(13, 8), square(13, 9), square(13, 10)])
    if (corridorLit.some(l => l == null || l < 120)) fail('The revealed block is not shown: ' + corridorLit.map(Math.round).join())
    const stillDark = await sample([corner('r2'), corner('r3'), centre('hall'), square(8, 3), square(4, 7), { x: 0.02, y: 0.98 }])
    if (stillDark.some(l => l > 12)) fail('Revealing a block showed something else: ' + stillDark.map(Math.round).join())
    await shot(player, 'out/rooms-player-block.png')
    // Re-fitted (zoomed out to both): the chip scaled with the map; then Vela back where she was.
    await chipIsSquare('re-fitted to the guard room and the corridor block')

    // ── Exits (2026-12-02): Vela in the guard room has an arrow at each of its openings (Find rooms recorded them: the
    // door bar into the corridor to the ossuary, the doorway into the corridor down to the hall), none through a wall;
    // a click puts her on that corridor's block: it is revealed, her chip stands on it (DM side and Player window), and
    // the tab is named by the crypt then "Passage" ──
    const openings = (await get('crypt')).mapOpenings
    if (!openings || !openings.right.length || !openings.down.length) fail('Find rooms recorded no openings: ' + JSON.stringify(openings))
    // Where the PCs are is play (2026-12-11): the Locations page draws no PC chips or exits; Play's Map window does.
    if (await js(() => !!document.querySelector('.location-page .map-exit, .location-page .party-chip[data-pc], .location-holder-chips'))) fail('The Locations page shows where the PCs are (chips or exits)')
    // Moving PCs to a map with rooms (2026-12-11, the DM): one already on it (Vela in the guard room) stays where she
    // is; one coming from off it lands in its first room by key (the guard room, K1), not the crypt itself.
    const historyBefore = JSON.stringify((await js(() => window.api.entity.get('player-character', 'vela'))).placeHistory ?? [])
    if ((await js(() => window.api.entity.get('player-character', 'vela'))).locationId !== 'r1') fail('Vela is not in the guard room before the move')
    await js(() => window.api.pc.move(['vela'], 'crypt'))
    await sleep(300)
    const stayed = await js(() => window.api.entity.get('player-character', 'vela'))
    if (stayed.locationId !== 'r1' || JSON.stringify(stayed.placeHistory ?? []) !== historyBefore) fail('Vela, already on the crypt\'s map, was moved: ' + JSON.stringify(stayed))
    const outside = (await get('crypt')).parentId
    await js(id => window.api.pc.move(['vela'], id), outside)
    await waitFor(async () => (await js(() => window.api.entity.get('player-character', 'vela'))).locationId === outside, 'Vela off the crypt\'s map')
    await js(() => window.api.pc.move(['vela'], 'crypt'))
    await waitFor(async () => { const v = await js(() => window.api.entity.get('player-character', 'vela')); return v.locationId === 'r1' && v.placeHistory?.[0]?.locationId === outside }, 'Vela moved to the crypt landing in its first room, the guard room')
    await nav('Play')
    await until(() => !!document.querySelector('.play-dashboard .play-place'), 'Play\'s dashboard')
    const mapWin = await popped(() => js(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true })) }))
    await puntil(mapWin, () => !document.querySelector('.location-holder-chips') && !!document.querySelector('.location-map .map-pin[data-id="r1"] .party-chip[data-pc="vela"]') && document.querySelectorAll('.location-map .map-exit').length > 0, 'Vela arrived in the guard room, its exit arrows shown')
    // Vela at the crypt itself (in none of its rooms: an older file, or a save naming the place): the Map window shows
    // her chip in its bottom left corner, "Not in a room", never on a room's pin, and no exits; dragged onto the guard
    // room's floor (away from its pin) she is in it.
    await js(p => window.api.entity.save('player-character', p), { ...(await js(() => window.api.entity.get('player-character', 'vela'))), locationId: 'crypt' })
    await waitFor(async () => (await js(() => window.api.entity.get('player-character', 'vela'))).locationId === 'crypt', 'Vela at the crypt itself')
    await puntil(mapWin, () => document.querySelector('.location-holder-chips .party-chip[data-pc="vela"]') && document.querySelectorAll('.location-map .map-area').length >= 7, 'Vela\'s chip in the Map window\'s corner')
    const holderNow = await wjs(mapWin, () => ({ text: document.querySelector('.location-holder-chips')?.textContent, onPins: document.querySelectorAll('.location-map .map-pin .party-chip[data-pc]').length, exits: document.querySelectorAll('.location-map .map-exit').length }))
    if (!holderNow.text?.endsWith('Not in a room') || holderNow.onPins || holderNow.exits) fail('A PC at the map\'s own place is not shown apart, in no room: ' + JSON.stringify(holderNow))
    await Promise.race([pshot(mapWin, 'out/rooms-map-window-not-in-a-room.png'), sleep(3000)])
    await wjs(mapWin, p => {
      const layer = document.querySelector('.location-map .location-map-layer').getBoundingClientRect(), x = layer.left + p.x * layer.width, y = layer.top + p.y * layer.height
      const chip = document.querySelector('.location-holder-chips .party-chip[data-pc="vela"]'), target = document.elementFromPoint(x, y)
      const dt = new DataTransfer()
      chip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }))
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }))
    }, corner('r1'))
    await waitFor(async () => { const v = await js(() => window.api.entity.get('player-character', 'vela')); return v.locationId === 'r1' && !v.blockId }, 'Vela dragged onto the guard room\'s floor')
    await puntil(mapWin, () => !document.querySelector('.location-holder-chips') && !!document.querySelector('.location-map .map-pin[data-id="r1"] .party-chip[data-pc="vela"]'), 'Vela\'s chip on the guard room')
    await puntil(mapWin, () => document.querySelectorAll('.location-map .map-exit').length > 0, 'the guard room\'s exit arrows')
    const exitsTo = () => wjs(mapWin, () => [...document.querySelectorAll('.location-map .map-exit')].map(b => b.dataset.to).sort().join())
    const want = ids => ids.sort().join()
    if (await exitsTo() !== want(['block:' + corridors[0].id, 'block:' + corridors[2].id])) fail('The guard room\'s exits are not its two corridors: ' + await exitsTo())
    if (await wjs(mapWin, () => document.querySelector('.location-map .map-exit').title) !== 'Passage') fail('An exit\'s tooltip is not its destination')
    await Promise.race([pshot(mapWin, 'out/rooms-exits.png'), sleep(3000)])
    // A move within the map keeps both maps mounted (2026-12-11, the DM: an exit's click reloaded the Player window's
    // map, losing its framing): the Player window's map stays the same element, its view never jumping to a default
    // (watched every frame), and the Map window keeps the DM's own zoom and pan.
    await pjs(() => {
      window.__mapNode = document.querySelector('.player-map'); window.__imgNode = document.querySelector('.player-map img')
      const rect = () => { const l = document.querySelector('.player-map .location-map-layer'); if (!l) return null; const r = l.getBoundingClientRect(); return [r.left, r.top, r.width] }
      window.__frames = [rect()]
      const step = () => { window.__frames.push(rect()); if (window.__frames.length < 600) requestAnimationFrame(step) }
      requestAnimationFrame(step)
    })
    await wjs(mapWin, () => { document.querySelector('.location-map').dispatchEvent(new WheelEvent('wheel', { deltaY: -300, bubbles: true, cancelable: true, clientX: 200, clientY: 200 })) })
    await sleep(200)
    const dmLayer = () => wjs(mapWin, () => { window.__dmMap ??= document.querySelector('.location-map'); const r = document.querySelector('.location-map .location-map-layer').getBoundingClientRect(); return { same: window.__dmMap === document.querySelector('.location-map'), at: [r.left, r.top, r.width].map(Math.round).join() } })
    const dmBefore = await dmLayer()
    await wjs(mapWin, id => document.querySelector(`.location-map .map-exit[data-to="block:${id}"]`).click(), corridors[2].id)
    await waitFor(async () => { const v = await js(() => window.api.entity.get('player-character', 'vela')); return v.locationId === 'crypt' && v.blockId === corridors[2].id }, 'Vela on the corridor\'s block')
    await waitFor(async () => blockAt(square(4, 7), await blocksNow())?.revealed === true, 'the corridor block revealed by her stepping onto it')
    await puntil(mapWin, id => !!document.querySelector(`.location-map .map-block-chips[data-block="${id}"] .party-chip[data-pc="vela"]`) && !document.querySelector('.location-holder-chips'), 'Vela\'s chip on the block', corridors[2].id)
    const dmAfter = await dmLayer()
    if (!dmAfter.same || dmAfter.at !== dmBefore.at) fail(`The Map window's view was reset by a move within the map: ${JSON.stringify(dmBefore)} -> ${JSON.stringify(dmAfter)}`)
    await sleep(1200)
    const kept = await pjs(() => {
      const frames = window.__frames
      // A jump: a frame's scale more than 15% off its neighbour's (easing moves a few percent a frame at most).
      const jumps = frames.slice(1).filter((f, i) => !f || !frames[i] || Math.abs(f[2] / frames[i][2] - 1) > 0.15 || Math.abs(f[0] - frames[i][0]) > 80)
      return { node: window.__mapNode === document.querySelector('.player-map') && window.__imgNode === document.querySelector('.player-map img'), jumps: jumps.length, frames: frames.length, first: frames[0], last: frames.at(-1) }
    })
    console.log('player map across an exit move:', JSON.stringify(kept))
    if (!kept.node || kept.jumps) fail('An exit move reloaded or jumped the Player window\'s map: ' + JSON.stringify(kept))
    // From the corridor: back into the guard room, on into the hall (its door bar).
    await puntil(mapWin, (a, b) => [...document.querySelectorAll('.location-map .map-exit')].map(x => x.dataset.to).sort().join() === [a, b].sort().join(), 'the corridor\'s exits: the guard room and the hall', 'place:r1', 'block:' + hall.id)
    await waitFor(async () => (await pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => g.dataset.id))).includes('block:' + corridors[2].id), 'the corridor on the Player window')
    await waitFor(async () => !!(await pjs(() => document.querySelector('.player-map .player-marker .party-chip[data-pc="vela"]'))), 'Vela\'s token on the Player window\'s map')
    // On the block's middle square: inside the corridor's squares.
    const velaAt = await pjs(() => { const c = document.querySelector('.player-map .player-marker .party-chip[data-pc="vela"]').getBoundingClientRect(), l = document.querySelector('.player-map .location-map-layer').getBoundingClientRect(); return { x: (c.left + c.width / 2 - l.left) / l.width, y: (c.top + c.height / 2 - l.top) / l.height } })
    if (!decode(corridors[2].squares).includes(cellOf(velaAt))) fail('Vela\'s token is not on the corridor: ' + JSON.stringify(velaAt))
    await Promise.race([pshot(mapWin, 'out/rooms-exits-block.png'), sleep(3000)])
    await shot(player, 'out/rooms-player-exit-block.png')
    await nav('Play')
    await until(() => /Ash Crypt · Passage/.test(document.querySelector('.play-dashboard .play-tab-name')?.textContent ?? ''), 'the tab named by the crypt and "Passage"')
    // ── The map framed around the party (Place's locate toggle, f; 2026-12-02): the corridor Vela stands in and the
    // revealed areas it opens into (the guard room; the hall is hidden); all again shows everything revealed; Ctrl+Z ──
    const sq = l => decode(l.squares ?? l.area?.squares)
    const corridorNow = blockAt(square(4, 7), await blocksNow())
    await until(() => document.querySelector('.play-dashboard .play-place-fit')?.getAttribute('aria-pressed') === 'false', 'the framing toggle, all')
    await js(() => document.querySelector('.play-dashboard .play-place-fit').click())
    await until(() => document.querySelector('.play-dashboard .play-place-fit').getAttribute('aria-pressed') === 'true', 'framed around the party')
    await playerFits([...sq(corridorNow), ...sq(await get('r1'))], 'the corridor and the guard room (around the party)')
    await shot(player, 'out/rooms-player-around-party.png')
    await js(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true })) })
    await until(() => document.querySelector('.play-dashboard .play-place-fit').getAttribute('aria-pressed') === 'false', 'f: all again')
    await playerFits([...sq(corridorNow), ...sq(await get('r1')), ...sq(blockAt(square(13, 9), await blocksNow()))], 'everything revealed (all)')
    await js(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })) })
    await until(() => document.querySelector('.play-dashboard .play-place-fit').getAttribute('aria-pressed') === 'true', 'Ctrl+Z: around the party again')
    await js(() => window.api.play.player({ kind: 'fit', fit: 'all' }))
    // Nearby: Came from the guard room, then Exits: the hall's block ("Passage", selected by a click, nothing in Notes).
    await until(() => { document.querySelector('.play-dashboard .play-list-tab[data-list="nearby"]')?.click(); return !!document.querySelector('.play-dashboard .play-nearby-exit') }, 'Nearby\'s Exits')
    const nearby = await js(() => [...document.querySelectorAll('.play-dashboard .play-nearby-row')].map(r => `${r.className.match(/play-nearby-(came-from|exit|connection|inside|linked|npc|map)/)[1]}:${r.querySelector('.play-nearby-name').textContent}`).join('|'))
    if (!nearby.startsWith('came-from:Came from: Guard Room (K1)|exit:Passage')) fail('Nearby is not Came from, then the Exits: ' + nearby)
    if (await js(() => [...document.querySelectorAll('.play-dashboard .play-nearby .play-band')].map(b => b.textContent).join()) .then(t => !t.startsWith('Exits'))) fail('The Exits band is not first after Came from')
    const notesBefore = await js(() => document.querySelector('.play-dashboard .play-notes-body')?.dataset.notes)
    await js(() => document.querySelector('.play-dashboard .play-nearby-exit.play-nearby-block').click())
    await until(() => document.querySelector('.play-dashboard .play-nearby-exit.play-nearby-block')?.getAttribute('aria-selected') === 'true', 'the block selected')
    await sleep(200)
    if (await js(() => document.querySelector('.play-dashboard .play-notes-body')?.dataset.notes) !== notesBefore) fail('A block showed in Notes')
    await js(() => document.querySelector('.play-dashboard .play-nearby-exit.play-nearby-block .play-move').click())
    await waitFor(async () => (await js(() => window.api.entity.get('player-character', 'vela'))).blockId === hall.id, 'Vela moved onto the hall\'s block by its map pin')
    await waitFor(async () => blockAt(centre('hall'), await blocksNow())?.revealed === true, 'the hall revealed')
    // The Map window (open since the exits): a right click on a block shows or hides it from players (state: Play may), and moves the group.
    await puntil(mapWin, id => !!document.querySelector(`.location-map .map-area[data-block="${id}"]`) && document.querySelectorAll('.location-map .map-exit').length > 0, 'the Map window with the hall\'s exits', hall.id)
    await Promise.race([pshot(mapWin, 'out/rooms-map-window-exits.png'), sleep(3000)])
    const blockMenu = async id => {
      await wjs(mapWin, id => { const el = document.querySelector(`.location-map .map-area[data-block="${id}"]`), r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })) }, id)
      await puntil(mapWin, () => !!document.querySelector('.location-menu'), 'the block\'s menu on the Map window')
      return wjs(mapWin, () => [...document.querySelectorAll('.location-menu button')].map(b => `${b.textContent}${b.getAttribute('aria-checked') === 'true' ? '+' : ''}`).join('|'))
    }
    const items2 = await blockMenu(corridors[0].id)
    if (items2 !== 'Move this group here|Shown to players') fail('The Map window\'s block menu is wrong: ' + items2)
    await wjs(mapWin, () => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Shown to players').click())
    await waitFor(async () => blockAt(square(8, 3), await blocksNow())?.revealed === true, 'the ossuary corridor shown from the Map window')
    await puntil(mapWin, id => !document.querySelector(`.location-map .map-area[data-block="${id}"]`).classList.contains('hidden-area'), 'the corridor drawn as shown on the Map window', corridors[0].id)
    if (await blockMenu(corridors[0].id) !== 'Move this group here|Shown to players+') fail('Shown to players is not checked once shown')
    await wjs(mapWin, () => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent === 'Shown to players').click())
    await waitFor(async () => !blockAt(square(8, 3), await blocksNow())?.revealed, 'the ossuary corridor hidden again')
    // The shrine's connection to the hall's block is an exit: Vela in the shrine has an arrow onto the block, and a
    // click puts her on it.
    await js(() => window.api.pc.move(['vela'], 'r3'))
    await waitFor(async () => (await js(() => window.api.entity.get('player-character', 'vela'))).locationId === 'r3', 'Vela in the shrine')
    await puntil(mapWin, e => !!document.querySelector(`.location-map .map-exit[data-to="block:${e}"]`), 'the shrine\'s exit onto the hall\'s block (its connection)', hall.id)
    await Promise.race([pshot(mapWin, 'out/rooms-exit-connection-block.png'), sleep(3000)])
    await wjs(mapWin, e => document.querySelector(`.location-map .map-exit[data-to="block:${e}"]`).click(), hall.id)
    await waitFor(async () => { const v = await js(() => window.api.entity.get('player-character', 'vela')); return v.locationId === 'crypt' && v.blockId === hall.id }, 'Vela through the connection onto the hall\'s block')
    await js(() => window.api.entity.get('location', 'r3').then(l => window.api.entity.save('location', (({ revealed, ...r }) => ({ ...r, updatedAt: new Date().toISOString() }))(l))))
    mapWin.close()
    await nav('Locations')
    await until(() => document.querySelectorAll('.location-map .map-area').length >= 7, 'the crypt\'s map again')
    // As they were for what follows: the corridor and the hall hidden.
    await js((a, b) => window.api.entity.get('location', 'crypt').then(c => window.api.entity.save('location', { ...c, updatedAt: new Date().toISOString(), mapBlocks: c.mapBlocks.map(x => x.id === a || x.id === b ? (({ revealed, ...r }) => r)(x) : x) })), corridors[2].id, hall.id)
    await until((a, b) => [a, b].every(id => document.querySelector(`.location-map .map-area[data-block="${id}"]`)?.classList.contains('hidden-area')), 'the corridor and the hall hidden again', corridors[2].id, hall.id)
    await js(p => window.api.entity.save('player-character', p), vela)
    await waitFor(async () => (await pjs(() => document.querySelectorAll('.player-map .player-marker').length)) === 0, 'Vela back in the crypt, no marker')

    // ── Paint squares (the brush): every room and block filled in a colour, touching ones never alike ──
    await js(() => document.querySelector('.location-paint').click())
    await until(() => document.querySelector('.location-map').classList.contains('painting') && !!document.querySelector('.location-map .location-grid') && document.querySelectorAll('.location-map .map-area[data-color]').length === 7, 'painting: the grid and the areas in colours')
    // The openings Find rooms recorded show as door marks in the rooms view (2026-12-11), one bar per open side.
    const sides = await js(() => (document.querySelector('.location-map .map-opening')?.getAttribute('d')?.match(/M/g) ?? []).length)
    const recorded = (await get('crypt')).mapOpenings
    // Squares in rows as stored ("4: 3..9, 12"): one side each.
    const count = rows => rows.reduce((n, row) => n + row.split(':')[1].split(',').reduce((m, r) => { const [a, b = a] = r.trim().split('..').map(Number); return m + b - a + 1 }, 0), 0)
    if (!sides || sides !== count(recorded.right) + count(recorded.down)) fail(`The rooms view shows ${sides} door marks, not the openings recorded: ${JSON.stringify(recorded)}`)
    const fills = await js(() => Object.fromEntries([...document.querySelectorAll('.location-map .map-area')].map(el => [el.dataset.id ?? 'block:' + el.dataset.block, getComputedStyle(el).fill])))
    const keyOf = b => 'block:' + b.id
    const touching = [['r1', keyOf(corridors[0])], ['r2', keyOf(corridors[0])], ['r2', keyOf(corridors[1])], ['r3', keyOf(corridors[1])], ['r1', keyOf(corridors[2])], [keyOf(hall), keyOf(corridors[2])]]
    for (const [a, b] of touching) if (!fills[a] || fills[a] === fills[b] || fills[a] === 'none') fail(`${a} and ${b} touch but share a fill: ${JSON.stringify(fills)}`)
    if (new Set(Object.values(fills)).size < 2) fail('The areas are not coloured: ' + JSON.stringify(fills))
    // The hint names whose the square under the pointer is.
    const hoverAt = async p => { const s = await screenAt(p); await js(s => (document.elementFromPoint(s.x, s.y) ?? document.querySelector('.location-map')).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: s.x, clientY: s.y, pointerId: 1 })), s) }
    await hoverAt(corner('r2'))
    await until(() => /^K2 Ossuary/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'the hint naming the ossuary')
    await hoverAt(square(8, 3))
    await until(() => /^Block · 3 squares/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'the hint naming the corridor block')
    await hoverAt(square(0, 17))
    await until(() => /^Empty/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'the hint on an empty square')
    await sleep(300)
    await shot(win, 'out/rooms-painting.png')

    // A drag from the corridor's square (8, 3) to (9, 3), its pointer events as the DM's would land.
    const stroke = async (from, to, button, opts = {}) => {
      const a = await screenAt(from), b = await screenAt(to)
      await js((a, b, button, o) => {
        const map = document.querySelector('.location-map')
        const ev = (type, p, target) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button, buttons: button === 2 ? 2 : 1, pointerId: 1, ...o }))
        ev('pointerdown', a, document.elementFromPoint(a.x, a.y) ?? map)
        for (let i = 1; i <= 4; i++) ev('pointermove', { x: a.x + (b.x - a.x) * i / 4, y: a.y + (b.y - a.y) * i / 4 }, window)
        ev('pointerup', b, window)
        if (button === 2) (document.elementFromPoint(b.x, b.y) ?? map).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.x, clientY: b.y, button: 2 }))
      }, a, b, button, opts)
    }
    // ── A left drag from inside the ossuary out over the corridor: it takes the corridor's two squares (the DM's now) ──
    const corridorAB = corridors[0].id
    await stroke(square(10, 3), square(8, 3), 0)
    await waitFor(async () => { const r = await get('r2'); return r.area?.manual === true && has(r, square(8, 3)) && has(r, square(9, 3)) }, 'the drag extending the ossuary over the corridor')
    let r2 = await get('r2')
    if (!has(r2, corner('r2')) || has(r2, square(7, 3))) fail('The ossuary\'s squares are wrong: ' + r2.area.squares.join(' | '))
    await waitFor(async () => { const b = (await blocksNow()).find(x => x.id === corridorAB); return !!b && decode(b.squares).length === 1 }, 'the corridor block giving up the painted squares')
    await until(() => document.querySelector('.location-map .map-area.selected')?.dataset.id === 'r2' && document.querySelector('.location-map').classList.contains('painting'), 'the ossuary selected, still painting')
    await sleep(300)
    await shot(win, 'out/rooms-painting-extended.png')
    // ── A right drag erases: (9, 3) and (8, 3) are empty then; no menu opens ──
    await stroke(square(9, 3), square(8, 3), 2)
    await waitFor(async () => { const r = await get('r2'); return !has(r, square(9, 3)) && !has(r, square(8, 3)) }, 'the squares erased off the ossuary')
    if ((await blocksNow()).some(b => decode(b.squares).includes(cellOf(square(8, 3))))) fail('An erased square is a block\'s')
    if (await js(() => !!document.querySelector('.location-menu'))) fail('A right click while painting opened a menu')
    await hoverAt(square(9, 3))
    await until(() => /^Empty/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'the hint on an erased square')
    // Ctrl+Z puts them back.
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    await waitFor(async () => { const r = await get('r2'); return has(r, square(9, 3)) && has(r, square(8, 3)) }, 'Ctrl+Z giving the squares back')
    // A click (no drag) on the guard room selects it, still painting, changing nothing.
    const r1Before = JSON.stringify((await get('r1')).area)
    await stroke(corner('r1'), corner('r1'), 0)
    await until(() => document.querySelector('.location-map .map-area.selected')?.dataset.id === 'r1' && document.querySelector('.location-map').classList.contains('painting'), 'a click selecting the guard room while painting')
    await sleep(200)
    if (JSON.stringify((await get('r1')).area) !== r1Before) fail('A click while painting changed the guard room')

    // ── A middle-button drag pans while painting, painting nothing ──
    {
      const areasBefore = JSON.stringify([(await list()).map(l => l.area), await blocksNow()])
      const v = await js(() => { const m = document.querySelector('.location-map'); return { x: +m.dataset.x, y: +m.dataset.y } })
      await stroke(square(1, 16), square(3, 16), 1, { buttons: 4 })
      await until((v, d) => Math.abs(+document.querySelector('.location-map').dataset.x - v.x - d) < 0.5, 'a middle drag panning the map', v, (await screenAt(square(3, 16))).x - (await screenAt(square(1, 16))).x)
      await sleep(300)
      if (JSON.stringify([(await list()).map(l => l.area), await blocksNow()]) !== areasBefore) fail('A middle drag painted')
      await js(() => document.querySelector('.location-map-tools [aria-label="Fit"]').click())
      await sleep(200)
    }

    // ── With nothing selected (a click on an empty square deselects), a left drag from an empty square (the rock)
    // makes a new block, the DM's, selected; a right click erases one ──
    await stroke(square(0, 17), square(0, 17), 0)
    await until(() => !document.querySelector('.location-map .map-area.selected'), 'nothing selected')
    await stroke(square(0, 17), square(2, 17), 0)
    let painted
    await waitFor(async () => { painted = (await blocksNow()).find(b => b.manual); return !!painted && decode(painted.squares).length === 3 }, 'a new block of three squares, the DM\'s')
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.block === id && document.querySelector(`.location-map .map-area[data-block="${id}"][data-color]`), 'the new block selected and coloured', painted.id)
    await js(() => document.querySelector('.location-map').dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerId: 1, relatedTarget: document.body })))
    await until(() => /^Painting Block · 3 squares/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'the hint naming the selected block')
    await stroke(square(2, 17), square(2, 17), 2)
    await waitFor(async () => decode((await blocksNow()).find(b => b.id === painted.id)?.squares).length === 2, 'a right click erasing a square of the new block')
    // With the block selected, a drag from an empty square away from it paints into it, not into a new block.
    const blockCount = (await blocksNow()).length
    await stroke(square(0, 15), square(1, 15), 0)
    await waitFor(async () => decode((await blocksNow()).find(b => b.id === painted.id)?.squares).length === 4, 'a drag from an empty square adding to the selected block')
    if ((await blocksNow()).length !== blockCount) fail('A drag from an empty square made a new block with a block selected')
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.block === id, 'the block still selected', painted.id)
    await sleep(300)
    await shot(win, 'out/rooms-new-block.png')
    // Esc leaves the view: no colours, no grid; the Player window still shows the guard room and the corridor block alone.
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-map').classList.contains('painting') && !document.querySelector('.location-map .location-grid') && !document.querySelector('.location-map .map-area[data-color]') && !document.querySelector('.location-map .map-opening'), 'painting ended')
    if (await pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => g.dataset.id).sort().join()) !== ['block:' + corridors[1].id, playerPlaceKey('r1')].sort().join()) fail('Painting a hidden room showed it to players')
    painted = (await blocksNow()).find(b => b.id === painted.id)

    // ── Find rooms again, from scratch: with the ossuary and a block painted, it asks first; Cancel changes nothing;
    // then it replaces them: every room as found, the painted block gone, the corridor block found again still revealed ──
    await js(() => document.querySelector('.location-paint').click())
    await until(() => document.querySelector('.location-find-rooms')?.getAttribute('aria-label') === 'Find rooms', 'Find rooms in the rooms view')
    const before = JSON.stringify([(await list()).map(l => l.area), await blocksNow()])
    await js(() => document.querySelector('.location-find-rooms').click())
    await until(() => /replaces the squares you painted on 1 room and 1 block/.test(document.querySelector('.dialog-shell')?.textContent ?? ''), 'Find rooms asking before it replaces the painting')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Cancel').click())
    await until(() => !document.querySelector('.dialog-shell'), 'the question closed')
    await sleep(1500)
    if (JSON.stringify([(await list()).map(l => l.area), await blocksNow()]) !== before) fail('Find rooms changed something after Cancel')
    await js(() => document.querySelector('.location-find-rooms').click())
    await until(() => !!document.querySelector('.dialog-shell'), 'Find rooms asking again')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Find rooms').click())
    await waitFor(async () => !(await get('r2')).area?.manual && !(await blocksNow()).some(b => b.manual), 'Find rooms replacing the painted room and block')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-map').classList.contains('painting'), 'the rooms view closed')
    const again = await list()
    for (const id of ['r1', 'r2', 'r3']) if (JSON.stringify(again.find(l => l.id === id).area) !== JSON.stringify(byId[id].area)) fail(`Find rooms again did not find ${id} as the first time: ${JSON.stringify(again.find(l => l.id === id).area)}`)
    if (again.length !== 4) fail('Find rooms again made places')
    if (!again.find(l => l.id === 'r1').revealed) fail('Find rooms again hid the guard room')
    blocks = await blocksNow()
    if (blocks.length !== 4 || blocks.some(b => b.id === painted.id)) fail('Find rooms again kept the painted block, or lost one: ' + JSON.stringify(blocks))
    if (blockAt(square(13, 9))?.id !== corridors[1].id || !blockAt(square(13, 9)).revealed) fail('Find rooms again lost the revealed corridor block')
    if (blocks.filter(b => b.revealed).length !== 1) fail('Find rooms again revealed another block')
    if (blockAt(centre('hall'))?.id !== hall.id) fail('Find rooms again gave the hall another block')
    if (blockAt(square(8, 3))?.id !== corridorAB) fail('Find rooms again did not give the corridor its block back')

    // ── Make a place of the hall's block (its menu): an unkeyed place with its squares, named on its pin ──
    await mouseAt(centre('hall'), 'contextmenu')
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.block === id && !!document.querySelector('.location-menu'), 'the hall block selected, its menu open', hall.id)
    if (!await menuItem('Make a place')) fail('No Make a place in the block\'s menu')
    let made
    await waitFor(async () => { made = (await list()).find(l => l.parentId === 'crypt' && !['r1', 'r2', 'r3'].includes(l.id)); return !!made }, 'a place made of the block')
    if (made.key || made.revealed || !made.mapPos || decode(made.area?.squares).length !== decode(hall.squares).length || !has(made, made.mapPos)) fail('The place made of the hall is wrong: ' + JSON.stringify(made))
    await waitFor(async () => !(await blocksNow()).some(b => b.id === hall.id), 'the hall block gone')
    // The shrine's connection to the hall's block now ends on the place made of it.
    await waitFor(async () => { const c = await js(id => window.api.entity.get('connection', id), stairs.id); return c.a === 'r3' && c.b === made.id && !c.bBlock && !c.aBlock }, 'the connection moved to the place made of the block')
    await until(() => document.activeElement?.getAttribute('aria-label') === 'Name', 'its name being typed on its pin')
    await js(t => { const el = document.activeElement; document.execCommand('selectAll'); document.execCommand('insertText', false, t); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) }, 'Great Hall')
    await waitFor(async () => (await get(made.id)).name === 'Great Hall', 'the place named')
    await until(id => document.querySelectorAll('.location-map .map-pin').length === 4 && document.querySelector('.location-map .map-area.selected')?.dataset.id === id && /Great Hall/.test(document.querySelector('.location-summary')?.textContent ?? ''), 'its pin, its area and its summary', made.id)
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => document.querySelectorAll('.location-table .location-row').length === 4 && /Great Hall/.test(document.querySelector('.location-table').textContent), 'the place in the table')
    await js(() => document.querySelector('.location-view-toggle').click())
    await until(() => !!document.querySelector('.location-map .location-map-image'), 'the map again')
    await sleep(300)
    await shot(win, 'out/rooms-made-place.png')

    // ── Delete a block (Del): it goes; Ctrl+Z puts it back ──
    await mouseAt(square(4, 7), 'click')
    const lastId = corridors[2].id
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.block === id, 'the corridor to the hall selected', lastId)
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    await waitFor(async () => !(await blocksNow()).some(b => b.id === lastId), 'the block deleted')
    await until(() => !document.querySelector('.location-map .map-area.selected'), 'nothing selected')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    await waitFor(async () => (await blocksNow()).some(b => b.id === lastId), 'Ctrl+Z putting the block back')

    // ── Grid… (the rooms view's): the panel, the grid's overlay moving with Left +, Cancel putting it back ──
    await js(() => document.querySelector('.location-paint').click())
    await until(() => !!document.querySelector('.location-grid-item'), 'Grid… in the rooms view')
    await js(() => document.querySelector('.location-grid-item').click())
    await until(() => !!document.querySelector('.grid-panel') && !!document.querySelector('.location-map .location-grid-lines'), 'the grid panel and the grid')
    const gridBefore = (await get('crypt')).mapGrid
    const linesBefore = await js(() => document.querySelector('.location-map .location-grid-lines').getAttribute('d'))
    await js(() => document.querySelector('.grid-panel [aria-label="Left +"]').click())
    await until(x => window.api.entity.get('location', 'crypt').then(l => Math.abs(l.mapGrid.x - x - 1) < 0.01), 'the grid moved a pixel right', gridBefore.x)
    await until(d => document.querySelector('.location-map .location-grid-lines').getAttribute('d') !== d, 'the overlay moved', linesBefore)
    await sleep(500)
    await shot(win, 'out/rooms-grid.png')
    await js(() => [...document.querySelectorAll('.grid-panel button')].find(b => b.textContent === 'Cancel').click())
    await until(x => window.api.entity.get('location', 'crypt').then(l => l.mapGrid.x === x), 'Cancel putting the grid back', gridBefore.x)
    await until(() => !document.querySelector('.grid-panel') && document.querySelector('.location-map').classList.contains('painting'), 'the panel gone, the rooms view still open')

    // ── Grid… › Measure: the grid put off (Size + twice), then a drag across 3 x 2 squares of the shrine's drawn grid,
    // a few pixels off its corners, sets it back on the drawn lines (50px squares, lines at 0.5 + 50k), the count asked
    // nothing; Esc steps back Measure, then the panel ──
    await js(() => document.querySelector('.location-grid-item').click())
    await until(() => !!document.querySelector('.grid-panel-measure'), 'the grid panel and its Measure')
    for (let i = 0; i < 2; i++) await js(() => document.querySelector('.grid-panel [aria-label="Size +"]').click())
    await until(s => window.api.entity.get('location', 'crypt').then(l => Math.abs(l.mapGrid.size - s - 2) < 0.01), 'the grid put off', gridBefore.size)
    await js(() => document.querySelector('.grid-panel-measure').click())
    await until(() => document.querySelector('.grid-panel-measure').getAttribute('aria-pressed') === 'true' && document.querySelector('.location-map').classList.contains('measuring') && /^Measure/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'Measure on, its hint')
    const areasBefore = JSON.stringify((await list()).map(l => l.area))
    await stroke({ x: 903 / W, y: 497 / H }, { x: 1046 / W, y: 604 / H }, 0)
    await waitFor(async () => { const g = (await get('crypt')).mapGrid; return Math.abs(g.size - SQUARE) < 0.5 }, 'the measure setting the square')
    const measuredGrid = (await get('crypt')).mapGrid
    const offBy = o => { const r = ((o - 0.5) % SQUARE + SQUARE) % SQUARE; return Math.min(r, SQUARE - r) }
    if (offBy(measuredGrid.x) > 1 || offBy(measuredGrid.y) > 1) fail('The measured grid is off the drawn lines: ' + JSON.stringify(measuredGrid))
    await until(() => document.querySelector('.grid-measure-label')?.textContent === '3 × 2' && !!document.querySelector('.location-measure .grid-measure-box') && !document.querySelector('.grid-measure-count') && document.querySelector('.grid-panel-measure').getAttribute('aria-pressed') === 'false', 'the box measured, 3 × 2, Measure ended')
    if (JSON.stringify((await list()).map(l => l.area)) !== areasBefore) fail('Measuring changed an area')
    await sleep(300)
    await shot(win, 'out/rooms-measure.png')
    // A drag across one square tells no count (any two lines fit it): the field under the box asks it; 1 and Enter.
    await js(() => document.querySelector('.grid-panel [aria-label="Size +"]').click())
    await js(() => document.querySelector('.grid-panel-measure').click())
    await until(() => document.querySelector('.location-map').classList.contains('measuring'), 'Measure on again')
    await stroke({ x: 954 / W, y: 546 / H }, { x: 997 / W, y: 603 / H }, 0)
    await until(() => document.activeElement?.classList.contains('grid-measure-count'), 'the count asked, typed in place')
    await sleep(200)
    await shot(win, 'out/rooms-measure-ask.png')
    await js(() => { const el = document.activeElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '1'); el.dispatchEvent(new Event('input', { bubbles: true })) })
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await waitFor(async () => { const g = (await get('crypt')).mapGrid; return Math.abs(g.size - SQUARE) < 1 && offBy(g.x) <= 1 && offBy(g.y) <= 1 }, 'the typed count setting the grid')
    await until(() => document.querySelector('.grid-measure-label')?.textContent === '1 × 1', 'the box measured, 1 × 1')
    // Measure again, then Esc: Measure ends, the panel stays; Esc again: the grid as it was before Grid… opened.
    await js(() => document.querySelector('.grid-panel-measure').click())
    await until(() => document.querySelector('.location-map').classList.contains('measuring'), 'Measure on again')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-map').classList.contains('measuring') && !!document.querySelector('.grid-panel'), 'Esc ending Measure, the panel open')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.grid-panel'), 'Esc closing the panel')
    await waitFor(async () => JSON.stringify((await get('crypt')).mapGrid) === JSON.stringify(gridBefore), 'Esc putting the grid back')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-map').classList.contains('painting') && !document.querySelector('.location-map .location-grid'), 'the rooms view and grid gone')


    // ── Hide all on this map (the page's ⋯, resetting the fog of war): asks with the counts shown, hides every room and
    // block on the crypt's map (not the crypt, not a sub-map's place), the Player window's masked map then showing
    // nothing of it; Hide all is then disabled; Ctrl+Z puts the shown ones back ──
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [loc('nook', 'Bone Nook', { parentId: 'r2', revealed: true })])
    await js(() => window.api.entity.get('location', 'r3').then(l => window.api.entity.save('location', { ...l, revealed: true, updatedAt: new Date().toISOString() })))
    await until(() => !document.querySelector('.location-map .map-area[data-id="r3"]')?.classList.contains('hidden-area'), 'the shrine shown')
    const shownKeys = ['block:' + corridors[1].id, playerPlaceKey('r1'), playerPlaceKey('r3')].sort().join()
    const playerAreas = () => pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => g.dataset.id).sort().join())
    await waitFor(async () => await playerAreas() === shownKeys, 'the guard room, the shrine and the corridor on the Player window')
    const openMore = async () => {
      await js(() => document.querySelector('.location-more').click())
      await until(() => !!document.querySelector('.location-menu'), 'the page\'s menu')
    }
    const itemDisabled = label => js(l => [...document.querySelectorAll('.location-menu button')].find(b => b.textContent.startsWith(l))?.disabled, label)
    await openMore()
    if (await itemDisabled('Hide all on this map') !== false || await itemDisabled('Show all on this map') !== false) fail('Hide all or Show all missing or disabled with some shown and some hidden')
    await menuItem('Hide all on this map')
    await until(() => document.querySelector('.dialog-shell')?.textContent.includes('Hide 2 rooms and 1 passage from players?'), 'Hide all asking with the counts')
    await js(() => [...document.querySelectorAll('.dialog-shell button')].find(b => b.textContent === 'Hide').click())
    await waitFor(async () => (await list()).filter(l => l.parentId === 'crypt').every(l => !l.revealed) && (await blocksNow()).every(b => !b.revealed), 'every room and block on the crypt\'s map hidden')
    if (!(await get('nook')).revealed) fail('Hide all hid a place on a sub-map')
    if (!(await get('crypt')).revealed) fail('Hide all hid the map\'s holder')
    await waitFor(async () => await playerAreas() === '', 'the Player window\'s map showing nothing of it')
    await sleep(300)
    await shot(player, 'out/rooms-hide-all-player.png')
    await openMore()
    if (await itemDisabled('Hide all on this map') !== true || await itemDisabled('Show all on this map') !== false) fail('Hide all is not disabled with nothing shown')
    await js(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-menu'), 'the menu closed')
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    await waitFor(async () => await playerAreas() === shownKeys, 'Ctrl+Z showing the guard room, the shrine and the corridor again')
    const after = await list()
    if (after.filter(l => l.parentId === 'crypt' && l.revealed).map(l => l.id).sort().join() !== 'r1,r3' || (await blocksNow()).filter(b => b.revealed).map(b => b.id).join() !== corridors[1].id) fail('Ctrl+Z did not put back exactly what was shown')
    // As they were for what follows.
    await js(() => window.api.entity.delete('location', 'nook'))
    await js(() => window.api.entity.get('location', 'r3').then(l => window.api.entity.save('location', (({ revealed, ...r }) => ({ ...r, updatedAt: new Date().toISOString() }))(l))))
    await waitFor(async () => !(await get('r3')).revealed && !(await list()).some(l => l.id === 'nook'), 'the shrine hidden again, the nook gone')

    // ── Pins on a map image (2026-12-11): nothing drawn over the printed key (an invisible hit box), its name label just
    // under it, the chips under the label in rows as wide as it (at least three a row; NPCs only: PCs are Play's); the key
    // offset and the chips sized with the map (a chip 0.6 of a grid square here), the label screen-sized ──
    await js(() => window.api.entity.get('location', 'r2').then(l => window.api.entity.save('location', { ...l, name: 'Ossuary of the Nameless Dead', updatedAt: new Date().toISOString() })))
    await js(ns => Promise.all(ns.map(n => window.api.entity.save('npc', n))), [
      ...['Ashen Monk', 'Bone Warden', 'Cinder Nun', 'Dust Reeve', 'Ember Hound', 'Faded Squire', 'Grey Sexton'].map((name, i) => ({ id: `o${i}`, name, locationId: 'r2', createdAt: now, updatedAt: now })),
      ...['Hollow Priest', 'Iron Acolyte', 'Jade Keeper', 'Kiln Warden', 'Lamp Sister'].map((name, i) => ({ id: `s${i}`, name, locationId: 'r3', createdAt: now, updatedAt: now })),
    ])
    await js(ps => Promise.all(ps.map(p => window.api.entity.save('player-character', p))), [
      { id: 'vela', name: 'Vela', playerName: '', color: '#2e6a8a', active: true, locationId: 'r3', createdAt: now, updatedAt: now },
      { id: 'brannoc', name: 'Brannoc', playerName: '', color: '#8a4a2e', active: true, locationId: 'r3', createdAt: now, updatedAt: now },
    ])
    const pinLook = id => js(id => {
      const p = document.querySelector(`.location-map .map-pin[data-id="${id}"]`), m = p.querySelector('.map-pin-hit').getBoundingClientRect(), l = p.querySelector('.map-pin-label'), lr = l.getBoundingClientRect(), box = document.querySelector('.location-map').getBoundingClientRect(), py = box.top + parseFloat(p.style.top), px = box.left + parseFloat(p.style.left)
      const chips = [...p.querySelectorAll('.map-pin-chips .party-chip')].map(c => { const r = c.getBoundingClientRect(); return { top: Math.round(r.top), w: r.width, pc: !!c.dataset.pc } })
      const block = p.querySelector(".map-pin-chips")?.getBoundingClientRect()
      return { printed: p.classList.contains('printed'), drawn: !!p.querySelector('.map-pin-marker, .map-pin-face'), label: l.textContent, labelGap: lr.top - py - m.height / 2, labelDx: lr.left + lr.width / 2 - px, title: p.title, marker: m.width, font: getComputedStyle(l).fontSize, form: l.dataset.form,
        labelBottom: lr.bottom, labelW: lr.width, markerBottom: m.bottom, rows: new Set(chips.map(c => c.top)).size, chipTop: Math.min(...chips.map(c => c.top)), chip: chips[0]?.w, order: chips.map(c => c.pc ? "pc" : "npc").join(), blockW: block?.width ?? 0 }
    }, id)
    await until(() => document.querySelectorAll('.location-map .map-pin[data-id="r2"] .map-pin-chips .party-chip').length === 7 && document.querySelectorAll('.location-map .map-pin[data-id="r3"] .map-pin-chips .party-chip').length === 5, 'the chips on the ossuary and the shrine')
    await sleep(300)
    const g = (await get('crypt')).mapGrid
    const scale0 = +await js(() => document.querySelector('.location-map').dataset.scale)
    const oss = await pinLook('r2'), shrine = await pinLook('r3')
    if (!oss.printed || oss.drawn || oss.label !== 'Ossuary of the Nameless Dead' || !oss.title.startsWith('Ossuary of the Nameless Dead (K2)')) fail('A pin on a map image draws something over its key, or its label is not its name alone: ' + JSON.stringify(oss))
    // The label just under the printed key (half its size down, the hit box's half, sized with the map), centred on the point.
    if (Math.abs(oss.labelGap - 2) > 1 || Math.abs(oss.labelDx) > 1) fail('The ossuary\'s label is not just under its key, centred: ' + JSON.stringify(oss))
    if (Math.abs(oss.chip - 0.6 * g.size * scale0) > 1.5) fail(`A chip is not 0.6 of a square: ${oss.chip}`)
    if (oss.chipTop < oss.labelBottom - 0.5 || oss.blockW > oss.labelW + 1) fail('The ossuary\'s seven chips are not under its label, as wide as it at most: ' + JSON.stringify(oss))
    // The PCs there (Vela, Brannoc) are Play's: no PC chips on the Locations page, only the five NPCs'.
    if (shrine.order !== 'npc,npc,npc,npc,npc' || shrine.chipTop < shrine.labelBottom - 0.5 || shrine.rows < 2) fail('The shrine\'s chips are not its NPCs alone under its label: ' + JSON.stringify(shrine))
    await shot(win, 'out/rooms-pin-chips.png')
    const crop = async (id, path) => shot(win, path, await js(id => { const p = document.querySelector(`.location-map .map-pin[data-id="${id}"]`), rs = [...p.querySelectorAll('*')].map(e => e.getBoundingClientRect()).filter(r => r.width); const x0 = Math.min(...rs.map(r => r.left)) - 20, y0 = Math.min(...rs.map(r => r.top)) - 20; return { x: Math.round(x0), y: Math.round(y0), width: Math.round(Math.max(...rs.map(r => r.right)) - x0 + 20), height: Math.round(Math.max(...rs.map(r => r.bottom)) - y0 + 20) } }, id))
    await crop('r2', 'out/rooms-pin-long-name-7-npcs.png')
    await crop('r3', 'out/rooms-pin-short-name-5-npcs.png')
    // Zoomed in: the hit box over the key (and where the label sits under it) scaling with the map, the label's text the same size.
    await js(() => document.querySelector('.location-map-tool[aria-label="Zoom in"]').click())
    await until(s => +document.querySelector('.location-map').dataset.scale > s * 1.05, 'zoomed in', scale0)
    await sleep(300)
    const scale1 = +await js(() => document.querySelector('.location-map').dataset.scale)
    const oss2 = await pinLook('r2')
    if (Math.abs(oss2.marker / oss.marker - scale1 / scale0) > 0.03) fail(`The hit box over the key did not scale with the map: ${oss.marker} to ${oss2.marker}, the scale ${scale0} to ${scale1}`)
    if (oss2.font !== oss.font) fail('The label\'s text changed its size with the zoom')
    await shot(win, 'out/rooms-pins-zoomed-in.png')
    await js(() => document.querySelector('.location-map-tool[aria-label="Fit"]').click())
    for (let i = 0; i < 3; i++) await js(() => document.querySelector('.location-map-tool[aria-label="Zoom out"]').click())
    await sleep(400)
    await shot(win, 'out/rooms-pins-zoomed-out.png')
    await js(() => document.querySelector('.location-map-tool[aria-label="Fit"]').click())
    await js(() => document.querySelector('.location-map').click())
    await sleep(300)
    await shot(win, 'out/rooms-dm.png')
    clearTimeout(timeout)
    console.log('Rooms smoke passed')
    finish(0)
  } catch (e) {
    console.error(e)
    finish(1)
  }
})
