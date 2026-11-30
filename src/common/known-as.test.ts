import { describe, expect, it } from 'vitest'
import { combatNameMasks, combatantPlayerName, hiddenAs, maskNames, maskText, playerName } from './known-as'

describe('known-as names', () => {
  it('hide the name until revealed; an empty one hides nothing', () => {
    expect(playerName({ name: 'Mirela Vane', knownAs: 'the hooded stranger' })).toBe('the hooded stranger')
    expect(playerName({ name: 'Mirela Vane', knownAs: 'the hooded stranger', nameRevealed: true })).toBe('Mirela Vane')
    expect(playerName({ name: 'Mirela Vane', knownAs: '  ' })).toBe('Mirela Vane')
    expect(hiddenAs({})).toBeUndefined()
  })

  it('name a combatant by its known-as name and mini number', () => {
    expect(combatantPlayerName({ name: 'Red Orc Raider 2 (bow)', baseName: 'Orc Raider', miniNumber: 2, knownAs: 'a shadowy figure' })).toBe('a shadowy figure 2')
    expect(combatantPlayerName({ name: 'Orc Raider', knownAs: 'a shadowy figure' })).toBe('a shadowy figure')
  })

  it('mask whole words only, longest first', () => {
    const masks = combatNameMasks([{ name: 'Red Al 2', baseName: 'Al', miniNumber: 2, knownAs: 'a figure' }])
    expect(maskText('Red Al 2 hits; Al flees. Also fine.', masks)).toBe('a figure 2 hits; a figure flees. Also fine.')
  })

  it('mask every string deep in a value, leaving the rest', () => {
    const masks = combatNameMasks([{ name: 'Ogre', knownAs: 'a hulking shape' }])
    expect(maskNames({ a: ['Ogre'], b: { c: 'by Ogre', n: 3, t: true } }, masks)).toEqual({ a: ['a hulking shape'], b: { c: 'by a hulking shape', n: 3, t: true } })
    const value = { a: 'Ogre' }
    expect(maskNames(value, [])).toBe(value)
  })
})
