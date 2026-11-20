// An invented battle map for the rooms suite (rooms-smoke.cjs), drawn in code, never a book's: dark rock, parchment
// floors under a 50px grid, black walls 8px thick with doorways a square wide (three with doors: white bars, as the
// books draw them), room numbers
// in bold type, three keyed rooms, an unkeyed hall and three corridors a square wide (one L-shaped). 1200 x 900.
//
// `drawDungeon` runs in a renderer (a canvas) and returns the PNG as base64; the suite reads the layout from here.

const SQUARE = 50
const W = 1200, H = 900
// [x, y, w, h] in squares.
const ROOMS = {
  r1: { rect: [1, 1, 6, 5], label: '1' },
  r2: { rect: [10, 1, 6, 5], label: '2' },
  r3: { rect: [17, 9, 6, 7], label: '3' },
  hall: { rect: [2, 10, 6, 6] },
}
const CORRIDORS = [
  [7, 3, 3, 1], // r1 to r2
  [13, 6, 1, 6], [13, 12, 4, 1], // r2 down, then right to r3
  [4, 6, 1, 4], // r1 down to the hall
]
// Where a corridor meets a room's wall: [x, y] of the square in the corridor next to the wall, and the wall's side.
const DOORS = [
  { at: [7, 3], side: 'w', symbol: true }, { at: [9, 3], side: 'e' },
  { at: [13, 6], side: 'n', symbol: true }, { at: [16, 12], side: 'e' },
  { at: [4, 6], side: 'n' }, { at: [4, 9], side: 's', symbol: true },
]

/** In a renderer: draws the map and returns it as PNG, base64. */
async function drawDungeon(SQUARE, W, H, ROOMS, CORRIDORS, DOORS) {
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  const px = r => r.map(n => n * SQUARE)
  // Rock, with a little texture.
  g.fillStyle = '#2e2924'; g.fillRect(0, 0, W, H)
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 2500; i++) { g.fillStyle = rand() < 0.5 ? '#3a342d' : '#25211d'; g.fillRect(rand() * W, rand() * H, 3 + rand() * 6, 3 + rand() * 6) }
  const floor = '#e4d9bf'
  g.fillStyle = floor
  for (const r of Object.values(ROOMS)) { const [x, y, w, h] = px(r.rect); g.fillRect(x, y, w, h) }
  for (const r of CORRIDORS) { const [x, y, w, h] = px(r); g.fillRect(x, y, w, h) }
  // The grid on the floor (thin, a little lighter than ink).
  g.strokeStyle = 'rgba(70, 60, 45, 0.55)'; g.lineWidth = 1
  for (let x = 0; x <= W; x += SQUARE) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke() }
  for (let y = 0; y <= H; y += SQUARE) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke() }
  // Walls: each room's and corridor's outline, 8px, black; then the doorways cut through them.
  g.strokeStyle = '#111'; g.lineWidth = 8; g.lineJoin = 'miter'
  for (const r of [...Object.values(ROOMS).map(r => r.rect), ...CORRIDORS]) { const [x, y, w, h] = px(r); g.strokeRect(x, y, w, h) }
  // Corridor segments meeting end to end (the L's corner) are one passage: no wall between them.
  g.fillStyle = floor
  g.fillRect(13 * SQUARE + 4, 12 * SQUARE - 4, SQUARE - 8, 8)
  for (const d of DOORS) {
    const [sx, sy] = d.at.map(n => n * SQUARE)
    // The doorway: the wall across the corridor's end, a square wide less the jambs.
    const across = d.side === 'n' || d.side === 's'
    const wx = d.side === 'w' ? sx : d.side === 'e' ? sx + SQUARE : sx
    const wy = d.side === 'n' ? sy : d.side === 's' ? sy + SQUARE : sy
    if (across) g.fillRect(wx + 4, wy - 5, SQUARE - 8, 10); else g.fillRect(wx - 5, wy + 4, 10, SQUARE - 8)
    if (d.symbol) {
      // A door: a white bar with a thin dark outline.
      g.fillStyle = '#ffffff'; g.strokeStyle = '#2a1e10'; g.lineWidth = 2
      if (across) { g.fillRect(wx + 8, wy - 3, SQUARE - 16, 6); g.strokeRect(wx + 8, wy - 3, SQUARE - 16, 6) } else { g.fillRect(wx - 3, wy + 8, 6, SQUARE - 16); g.strokeRect(wx - 3, wy + 8, 6, SQUARE - 16) }
      g.fillStyle = floor
    }
  }
  // Room numbers, where their pins go.
  g.fillStyle = '#1b1b1b'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  for (const r of Object.values(ROOMS)) if (r.label) { const [x, y, w, h] = px(r.rect); g.fillText(r.label, x + w / 2, y + h / 2) }
  return c.toDataURL('image/png').split(',')[1]
}

/** A room's centre (its label, where its pin goes) and a point inside it away from the label, 0-1 of the map. */
const centre = id => { const [x, y, w, h] = ROOMS[id].rect; return { x: (x + w / 2) * SQUARE / W, y: (y + h / 2) * SQUARE / H } }
const corner = id => { const [x, y] = ROOMS[id].rect; return { x: (x + 0.6) * SQUARE / W, y: (y + 0.6) * SQUARE / H } }
/** A corridor square's centre, 0-1 of the map. */
const square = (x, y) => ({ x: (x + 0.5) * SQUARE / W, y: (y + 0.5) * SQUARE / H })

module.exports = { SQUARE, W, H, ROOMS, CORRIDORS, DOORS, drawDungeon, centre, corner, square }
