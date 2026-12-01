import { describe, expect, it } from 'vitest'
import { placeBeside, placePopup } from './popup-place'

describe('a popup at the caret', () => {
  const view = { width: 800, height: 600 }
  const size = { width: 300, height: 200 }

  it('opens under the anchor, from its left', () => {
    expect(placePopup({ left: 100, top: 100, bottom: 116 }, size, view)).toEqual({ left: 100, top: 120 })
  })

  it('moves left to stay inside the window\'s right edge, never past its left', () => {
    expect(placePopup({ left: 700, top: 100, bottom: 116 }, size, view).left).toBe(800 - 8 - 300)
    expect(placePopup({ left: 700, top: 100, bottom: 116 }, { width: 900, height: 100 }, view).left).toBe(8)
  })

  it('opens above when there is no room below', () => {
    expect(placePopup({ left: 100, top: 500, bottom: 516 }, size, view).top).toBe(500 - 4 - 200)
  })

  it('with room on neither side, sits as low as it fits', () => {
    expect(placePopup({ left: 100, top: 150, bottom: 166 }, { width: 300, height: 500 }, view).top).toBe(600 - 8 - 500)
  })
})

describe('a card beside a row', () => {
  const view = { width: 1000, height: 600 }
  const row = { left: 600, right: 900, top: 200, bottom: 224 }
  it('goes left of the row, its top level with it', () => {
    expect(placeBeside(row, { width: 260, height: 180 }, view)).toEqual({ left: 600 - 8 - 260, top: 200 })
  })
  it('goes right of it without room on the left', () => {
    expect(placeBeside({ left: 100, right: 300, top: 200, bottom: 224 }, { width: 260, height: 180 }, view)).toEqual({ left: 308, top: 200 })
  })
  it('stays inside the window at the bottom', () => {
    expect(placeBeside({ ...row, top: 550, bottom: 574 }, { width: 260, height: 180 }, view).top).toBe(600 - 8 - 180)
  })
})
