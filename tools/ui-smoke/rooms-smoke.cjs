// Rooms on a battle map, end to end, on an invented dungeon (fixtures/dungeon-map.cjs): Find rooms outlines each
// pinned room and makes a hidden unkeyed place ("Passage") for the hall and each corridor; clicking an area selects its
// place; revealing a room shows exactly it on the Player window (its pixels light, the rest of the map dark); Clear
// room, Find rooms again (which leaves a cleared room alone) and Redo room from here. Windows are hidden and render
// offscreen. Run with `npm run test:ui -- rooms` (or `npm run build` and electron on this file).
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
const inPolygon = (p, poly) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside
  }
  return inside
}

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

    // ── Find rooms (the page's ⋯): an area for each pinned room, a passage for the hall and each corridor ──
    await js(() => document.querySelector('.location-more').click())
    await until(() => !!document.querySelector('.location-find-rooms'), 'Find rooms in the menu')
    if (await js(() => document.querySelector('.location-find-rooms').textContent) !== 'Find rooms') fail('The menu item is not "Find rooms"')
    await js(() => document.querySelector('.location-find-rooms').click())
    await until(() => document.querySelectorAll('.location-map .map-area').length >= 7, 'the areas drawn')
    const all = await list()
    const byId = Object.fromEntries(all.map(l => [l.id, l]))
    for (const id of ['r1', 'r2', 'r3']) {
      const a = byId[id].area?.points
      if (!a || a.length < 4) fail(`${id} has no area`)
      if (byId[id].area.manual) fail(`${id}'s found area is marked as the DM's`)
      if (!inPolygon(corner(id), a)) fail(`${id}'s area misses its own corner`)
      for (const other of ['r1', 'r2', 'r3', 'hall'].filter(o => o !== id)) if (inPolygon(centre(other), a)) fail(`${id}'s area takes in ${other}`)
    }
    const passages = all.filter(l => l.parentId === 'crypt' && !l.key)
    if (passages.length !== 4) fail(`Find rooms made ${passages.length} passages, not 4: ${passages.map(p => JSON.stringify(p.mapPos)).join(' ')}`)
    if (passages.some(p => p.name !== 'Passage' || p.revealed || !p.area || !inPolygon(p.mapPos, p.area.points))) fail('A passage is misnamed, revealed, or its point is outside its area')
    const passageAt = pt => passages.find(p => inPolygon(pt, p.area.points))
    const hall = passageAt(centre('hall'))
    const corridors = [square(8, 3), square(13, 9), square(4, 7)].map(passageAt)
    if (!hall || corridors.some(c => !c) || new Set([hall, ...corridors].map(p => p.id)).size !== 4) fail('The passages are not the hall and the three corridors')
    // Passages show by their area alone: still three pins.
    if (await js(() => document.querySelectorAll('.location-map .map-pin').length) !== 3) fail('Passages got pins')
    if (await js(() => document.querySelectorAll('.location-map .map-area.hidden-area').length) !== 7) fail('The new areas are not all hidden')
    await shot(win, 'out/rooms-found.png')

    // ── Click an area: its place is selected (the pane shows it); double click edits its name there ──
    if (!/map-area/.test(await mouseAt(square(13, 9), 'click'))) fail('The corridor\'s area is not under the pointer')
    await until(id => document.querySelector('.location-map .map-area.selected')?.dataset.id === id && /Passage/.test(document.querySelector('.location-summary')?.textContent ?? ''), 'the corridor selected', corridors[1].id)
    await mouseAt(corner('r1'), 'click')
    await until(() => document.querySelector('.location-map .map-area.selected')?.dataset.id === 'r1' && document.querySelector('.location-map .map-pin.selected')?.dataset.id === 'r1', 'the guard room selected by its area')

    // ── Reveal the guard room (Hidden in its area's menu) and show the map: players see exactly that room ──
    await mouseAt(corner('r1'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the area\'s menu')
    const items = await js(() => [...document.querySelectorAll('.location-menu > button, .location-menu > .location-menu-sub > button')].map(b => b.textContent).join('|'))
    if (!/Hidden/.test(items) || !/Redo room from here…/.test(items) || !/Clear room/.test(items)) fail('The area\'s menu is wrong: ' + items)
    await menuItem('Hidden')
    await until(() => window.api.entity.get('location', 'r1').then(l => l.revealed === true), 'the guard room revealed')
    await until(() => !document.querySelector('.location-map .map-area[data-id="r1"]').classList.contains('hidden-area'), 'the guard room drawn as revealed')
    await js(() => document.querySelector('.location-show-map').click())
    let player
    for (let i = 0; i < 50 && !player; i++) { player = BrowserWindow.getAllWindows().find(w => w !== win && !w.webContents.isLoading() && w.webContents.getURL().includes('player')); if (!player) await sleep(100) }
    if (!player) fail('The Player window did not open')
    const pjs = (fn, ...args) => player.webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
    for (let i = 0; i < 60 && !(await pjs(() => !!document.querySelector('.player-map-mask polygon') && !!document.querySelector('.player-map img')?.complete)); i++) await sleep(100)
    if (await pjs(() => document.querySelectorAll('.player-map-mask polygon').length) !== 1) fail('The Player window\'s mask does not hold exactly one area')
    // Passages have no pins there; the guard room's pin shows (revealed).
    if (await pjs(() => [...document.querySelectorAll('.player-map .map-pin')].map(p => p.dataset.id).join()) !== 'r1') fail('The Player window\'s pins are wrong')
    await sleep(500)
    // Its pixels: inside the guard room light (the map's floor), the other rooms, the passages and the rock dark.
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

    // ── Clear room: the shrine loses its area, kept cleared; Find rooms again leaves it so and makes no new passages ──
    await mouseAt(corner('r3'), 'contextmenu')
    await until(() => !!document.querySelector('.location-menu'), 'the shrine\'s menu')
    await menuItem('Clear room')
    await until(() => window.api.entity.get('location', 'r3').then(l => l.area?.manual === true && l.area.points.length === 0), 'the shrine\'s area cleared')
    await until(() => !document.querySelector('.location-map .map-area[data-id="r3"]'), 'the shrine\'s area gone from the map')
    await js(() => document.querySelector('.location-more').click())
    await until(() => document.querySelector('.location-find-rooms')?.textContent === 'Find rooms again', 'Find rooms again in the menu')
    const areasBefore = Object.fromEntries((await list()).filter(l => l.parentId === 'crypt' && l.id !== 'r3').map(l => [l.id, JSON.stringify(l.area)]))
    await js(() => document.querySelector('.location-find-rooms').click())
    await sleep(2500)
    const again = await list()
    const changed = again.filter(l => l.parentId === 'crypt' && l.id !== 'r3' && areasBefore[l.id] !== JSON.stringify(l.area)).map(l => l.id)
    if (changed.length) fail('Find rooms again changed or added areas: ' + changed.join())
    const r3After = again.find(l => l.id === 'r3')
    if (!r3After.area?.manual || r3After.area.points.length) fail('Find rooms again brought back the cleared shrine')
    if (!again.find(l => l.id === 'r1').revealed) fail('Find rooms again hid the guard room')

    // ── Redo room from here: the shrine filled again from a click inside it, kept as the DM's ──
    await js(() => document.querySelector('.location-map .map-pin[data-id="r3"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 })))
    await until(() => !!document.querySelector('.location-menu'), 'the shrine\'s pin menu')
    if (!await menuItem('Redo room from here')) fail('No Redo room from here in the shrine\'s menu')
    await until(() => /click inside its room/.test(document.querySelector('.location-map-placing')?.textContent ?? ''), 'the click-inside hint')
    const seed = { x: (17 + 5.5) * SQUARE / W, y: (9 + 6.5) * SQUARE / H }
    await mouseAt(seed, 'click')
    await until(() => window.api.entity.get('location', 'r3').then(l => l.area?.manual === true && l.area.points.length > 3), 'the shrine redone')
    const r3 = (await get('r3')).area.points
    if (!inPolygon(corner('r3'), r3) || !inPolygon(seed, r3) || inPolygon(square(13, 12), r3)) fail('The redone shrine is the wrong shape')
    await until(() => !!document.querySelector('.location-map .map-area[data-id="r3"]'), 'the shrine drawn again')
    // The Player window still shows the guard room alone.
    if (await pjs(() => document.querySelectorAll('.player-map-mask polygon').length) !== 1) fail('Redoing a hidden room showed it to players')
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
