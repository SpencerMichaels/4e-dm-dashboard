import { describe, expect, it } from 'vitest'
import { placePopup } from './popup-place'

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
