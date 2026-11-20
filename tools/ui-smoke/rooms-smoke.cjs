// Rooms on a battle map, end to end, on an invented dungeon (fixtures/dungeon-map.cjs): Find rooms finds the map's
// grid and gives each pinned room the squares of its floor, and makes a hidden unkeyed place ("Passage") for the hall
// and each corridor; clicking an area selects its place; revealing a room shows exactly its squares on the Player
// window (its pixels light, the rest of the map dark); painting squares onto a room (a drag adds, a right drag takes
// away, Ctrl+Z puts back) marks it the DM's, and Find rooms again leaves it; Clear room; Grid… moves the grid's
// overlay and the saved grid. Windows are hidden and render offscreen. Run with `npm run test:ui -- rooms` (or
// `npm run build` and electron on this file).
process.env.FOUR_E_HIDDEN_WINDOWS = '1'
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, mkdirSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { join, resolve } = require('path')
const dungeon = require('./fixtures/dungeon-map.cjs')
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
    const shot = async (w, path) => { const f = await frame(w); if (f && !f.isEmpty()) writeFileSync(join(process.cwd(), path), f.toPNG()) }
    const until = async (fn, what, ...args) => { for (let i = 0; i < 100; i++) { if (await js(fn, ...args)) return; await sleep(100) } await shot(win, 'out/rooms-smoke-failure.png'); throw new Error('Timed out waiting for ' + what + '\n' + (await js(() => document.body.innerText)).slice(0, 1500)) }
    const fail = message => { throw new Error(message) }
    const get = id => js(id => window.api.entity.get('location', id), id)
    const list = () => js(() => window.api.entity.list('location'))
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
    // The crypt holds the map; the three numbered rooms are pinned on their numbers. The party is in the crypt, so
    // Locations opens it.
    await js(ls => Promise.all(ls.map(l => window.api.entity.save('location', l))), [
      loc('crypt', 'Ash Crypt', { mapImageId: mapId, keyPrefix: 'K', mapPos: { x: 0.5, y: 0.5 }, revealed: true }),
      loc('r1', 'Guard Room', { parentId: 'crypt', key: '1', mapPos: centre('r1') }),
      loc('r2', 'Ossuary', { parentId: 'crypt', key: '2', mapPos: centre('r2') }),
      loc('r3', 'Shrine', { parentId: 'crypt', key: '3', mapPos: centre('r3') }),
    ])
    await js(p => window.api.entity.save('player-character', p), { id: 'vela', name: 'Vela', playerName: '', color: '#2e6a8a', active: true, locationId: 'crypt', createdAt: now, updatedAt: now })
    await sleep(500)
    await nav('Locations')
    await until(() => document.querySelector('.location-banner .location-name')?.textContent === 'Ash Crypt' && !!document.querySelector('.location-map .location-map-image'), 'the crypt\'s page and map')
    await until(() => document.querySelectorAll('.location-map .map-pin').length === 3, 'the three pins')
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

    // ── Find rooms (the page's ⋯): the grid, squares for each pinned room, a passage for the hall and each corridor ──
    await js(() => document.querySelector('.location-more').click())
    await until(() => !!document.querySelector('.location-find-rooms'), 'Find rooms in the menu')
    if (await js(() => document.querySelector('.location-find-rooms').textContent) !== 'Find rooms') fail('The menu item is not "Find rooms"')
    await js(() => document.querySelector('.location-find-rooms').click())
    await until(() => document.querySelectorAll('.location-map .map-area').length >= 7, 'the areas drawn')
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
    const passages = all.filter(l => l.parentId === 'crypt' && !l.key)
    if (passages.length !== 4) fail(`Find rooms made ${passages.length} passages, not 4: ${passages.map(p => JSON.stringify(p.area?.squares)).join(' ')}`)
    if (passages.some(p => p.name !== 'Passage' || p.revealed || !p.area || !has(p, p.mapPos))) fail('A passage is misnamed, revealed, or its point is off its squares')
    const passageAt = pt => passages.find(p => has(p, pt))
    const hall = passageAt(centre('hall'))
    const corridors = [square(8, 3), square(13, 9), square(4, 7)].map(passageAt)
    if (!hall || corridors.some(c => !c) || new Set([hall, ...corridors].map(p => p.id)).size !== 4) fail('The passages are not the hall and the three corridors')
    // No square is two places'.
    const owned = all.flatMap(l => decode(l.area?.squares))
    if (new Set(owned).size !== owned.length) fail('A square belongs to two places')
    // Passages show by their area alone: still three pins.
    if (await js(() => document.querySelectorAll('.location-map .map-pin').length) !== 3) fail('Passages got pins')
    if (await js(() => document.querySelectorAll('.location-map .map-area.hidden-area').length) !== 7) fail('The new areas are not all hidden')
    // No grid drawn while not painting.
    if (await js(() => !!document.querySelector('.location-map .location-grid'))) fail('The grid shows while not painting')
    await shot(win, 'out/rooms-found.png')

    // ── Click an area: its place is selected ──
    if (!/map-area/.test(await mouseAt(square(13, 9), 'click'))) fail('The corridor\'s area is not under the pointer')
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.id === id && /Passage/.test(document.querySelector('.location-summary')?.textContent ?? ''), 'the corridor selected', corridors[1].id)
    await mouseAt(corner('r1'), 'click')
    await until(() => document.querySelector('.location-map .map-area.selected')?.dataset.id === 'r1' && document.querySelector('.location-map .map-pin.selected')?.dataset.id === 'r1', 'the guard room selected by its area')

    // ── Reveal the guard room (Hidden in its area's menu) and show the map: players see exactly its squares ──
    await mouseAt(corner('r1'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the area\'s menu')
    const items = await js(() => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join('|'))
    if (!/Hidden/.test(items) || !/Paint squares/.test(items) || !/Add a room part here…/.test(items) || !/Clear room/.test(items) || /Redo room/.test(items)) fail('The area\'s menu is wrong: ' + items)
    await menuItem('Hidden')
    await until(() => window.api.entity.get('location', 'r1').then(l => l.revealed === true), 'the guard room revealed')
    await until(() => !document.querySelector('.location-map .map-area[data-id="r1"]').classList.contains('hidden-area'), 'the guard room drawn as revealed')
    await js(() => document.querySelector('.location-show-map').click())
    let player
    for (let i = 0; i < 50 && !player; i++) { player = BrowserWindow.getAllWindows().find(w => w !== win && !w.webContents.isLoading() && w.webContents.getURL().includes('player')); if (!player) await sleep(100) }
    if (!player) fail('The Player window did not open')
    const pjs = (fn, ...args) => player.webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
    for (let i = 0; i < 60 && !(await pjs(() => !!document.querySelector('.player-map-mask .player-map-area') && !!document.querySelector('.player-map img')?.complete)); i++) await sleep(100)
    const shownAreas = await pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => `${g.dataset.id}:${g.querySelectorAll('rect').length}`).join())
    if (shownAreas !== `r1:${ROOMS.r1.rect[2] * ROOMS.r1.rect[3]}`) fail('The Player window\'s mask is not the guard room\'s squares: ' + shownAreas)
    // Passages have no pins there; the guard room's pin shows (revealed).
    if (await pjs(() => [...document.querySelectorAll('.player-map .map-pin')].map(p => p.dataset.id).join()) !== 'r1') fail('The Player window\'s pins are wrong')
    await sleep(500)
    // Its pixels: inside the guard room light (the map's floor), on its walls (the squares drawn a little larger) not
    // black; the other rooms, the passages and the rock a square away dark.
    const sample = async points => {
      const f = await frame(player)
      const size = f.getSize(), bmp = f.toBitmap()
      const scale = size.width / await pjs(() => innerWidth)
      const layer = await pjs(() => { const r = document.querySelector('.player-map .location-map-layer').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height } })
      return points.map(p => {
        const x = Math.round((layer.left + p.x * layer.width) * scale), y = Math.round((layer.top + p.y * layer.height) * scale)
        const i = 4 * (y * size.width + x)
        return 0.114 * bmp[i] + 0.587 * bmp[i + 1] + 0.299 * bmp[i + 2] // BGRA
      })
    }
    const lit = [corner('r1'), { x: (1 + 5.4) * SQUARE / W, y: (1 + 4.4) * SQUARE / H }, { x: (1 + 1.5) * SQUARE / W, y: (1 + 3.5) * SQUARE / H }]
    const darkPts = [corner('r2'), centre('r2'), corner('r3'), centre('hall'), square(8, 3), square(13, 9), square(4, 7), { x: 0.02, y: 0.98 }, { x: 0.5, y: 0.5 }]
    const [litLum, darkLum] = [await sample(lit), await sample(darkPts)]
    if (litLum.some(l => l < 120)) fail('The revealed room is not shown: ' + litLum.map(Math.round).join())
    if (darkLum.some(l => l > 12)) fail('Something hidden shows on the Player window: ' + darkLum.map(Math.round).join())
    await shot(player, 'out/rooms-player-one-room.png')

    // ── Paint squares: the ossuary takes two squares of the corridor beside it, then gives one back ──
    await mouseAt(corner('r2'), 'click')
    await until(() => document.querySelector('.location-map .map-area.selected')?.dataset.id === 'r2', 'the ossuary selected')
    if (await js(() => document.querySelector('.location-paint').disabled)) fail('Paint squares is disabled with a place selected')
    await js(() => document.querySelector('.location-paint').click())
    await until(() => document.querySelector('.location-map').classList.contains('painting') && !!document.querySelector('.location-map .location-grid') && /Painting Ossuary/.test(document.querySelector('.location-map-painting')?.textContent ?? ''), 'painting with the grid shown')
    // A drag from the corridor's square (8, 3) to (9, 3), its pointer events as the DM's would land.
    const stroke = async (from, to, button, opts = {}) => {
      const a = await screenAt(from), b = await screenAt(to)
      await js((a, b, button, o) => {
        const map = document.querySelector('.location-map')
        const ev = (type, p, target) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button, buttons: button === 2 ? 2 : 1, pointerId: 1, ...o }))
        ev('pointerdown', a, document.elementFromPoint(a.x, a.y) ?? map)
        for (let i = 1; i <= 4; i++) ev('pointermove', { x: a.x + (b.x - a.x) * i / 4, y: a.y + (b.y - a.y) * i / 4 }, window)
        ev('pointerup', b, window)
      }, a, b, button, opts)
    }
    const corridorAB = corridors[0].id
    await stroke(square(8, 3), square(9, 3), 0)
    await waitFor(async () => { const r = await get('r2'); return r.area?.manual === true && has(r, square(8, 3)) && has(r, square(9, 3)) }, 'the corridor\'s squares painted onto the ossuary')
    let r2 = await get('r2')
    if (!has(r2, square(8, 3)) || !has(r2, square(9, 3)) || !has(r2, corner('r2'))) fail('The painted squares are not the ossuary\'s: ' + r2.area.squares.join(' | '))
    if (has(await get(corridorAB), square(8, 3))) fail('The corridor kept a square painted onto the ossuary')
    await sleep(500)
    await shot(win, 'out/rooms-painting.png')
    // A right drag takes (9, 3) back off it; it is nobody's then.
    await stroke(square(9, 3), square(9, 3), 2)
    await waitFor(async () => !has(await get('r2'), square(9, 3)), 'a square taken off the ossuary')
    r2 = await get('r2')
    if (has(r2, square(9, 3)) || !has(r2, square(8, 3))) fail('The right drag took the wrong squares: ' + r2.area.squares.join(' | '))
    // Ctrl+Z puts it back.
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    await waitFor(async () => has(await get('r2'), square(9, 3)), 'Ctrl+Z giving the square back')
    // Esc ends painting; the grid goes.
    await js(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await until(() => !document.querySelector('.location-map').classList.contains('painting') && !document.querySelector('.location-map .location-grid'), 'painting ended')
    // The player window still shows the guard room alone.
    if (await pjs(() => [...document.querySelectorAll('.player-map-mask .player-map-area')].map(g => g.dataset.id).join()) !== 'r1') fail('Painting a hidden room showed it to players')

    // ── Clear room: the shrine loses its squares, kept cleared; Find rooms again leaves it and the painted ossuary ──
    await mouseAt(corner('r3'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the shrine\'s menu')
    await menuItem('Clear room')
    await until(() => window.api.entity.get('location', 'r3').then(l => l.area?.manual === true && l.area.squares.length === 0), 'the shrine\'s area cleared')
    await until(() => !document.querySelector('.location-map .map-area[data-id="r3"]'), 'the shrine\'s area gone from the map')
    await js(() => document.querySelector('.location-more').click())
    await until(() => document.querySelector('.location-find-rooms')?.textContent === 'Find rooms again', 'Find rooms again in the menu')
    const before = Object.fromEntries((await list()).filter(l => l.parentId === 'crypt').map(l => [l.id, JSON.stringify(l.area)]))
    await js(() => document.querySelector('.location-find-rooms').click())
    await sleep(2500)
    const again = await list()
    for (const id of ['r1', 'r2', 'r3']) if (before[id] !== JSON.stringify(again.find(l => l.id === id).area)) fail(`Find rooms again changed ${id}'s squares`)
    if (again.filter(l => l.parentId === 'crypt' && !l.key).length !== 4) fail('Find rooms again changed the number of passages')
    if (!again.find(l => l.id === 'r1').revealed) fail('Find rooms again hid the guard room')

    // ── Grid…: the panel, the grid's overlay moving with Left +, Cancel putting it back ──
    await js(() => document.querySelector('.location-more').click())
    await until(() => !!document.querySelector('.location-grid-item'), 'Grid… in the menu')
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
    await until(() => !document.querySelector('.grid-panel') && !document.querySelector('.location-map .location-grid'), 'the panel and grid gone')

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
