import { describe, expect, it } from 'vitest'
import { contentsLine, encounterName, ownName } from './encounter-name'

const places = [{ id: 'crypt', name: 'Crypt' }]

describe('encounter names', () => {
  it('shows its own name when it has one', () => {
    expect(encounterName({ name: 'Skeletal Legion', locationId: 'crypt' }, places)).toBe('Skeletal Legion')
    expect(ownName({ name: ' Skeletal Legion ', locationId: 'crypt' }, places)).toBe('Skeletal Legion')
  })
  it('falls back to its location\'s name when unnamed, or named after its location', () => {
    expect(encounterName({ name: '', locationId: 'crypt' }, places)).toBe('Crypt')
    expect(encounterName({ name: 'Crypt', locationId: 'crypt' }, places)).toBe('Crypt')
    expect(ownName({ name: 'Crypt', locationId: 'crypt' }, places)).toBeUndefined()
  })
  it('names an unplaced encounter by its own name, or Unnamed encounter', () => {
    expect(encounterName({ name: 'Ambush' }, places)).toBe('Ambush')
    expect(encounterName({ name: '  ' }, places)).toBe('Unnamed encounter')
    // A location that is gone: as unplaced.
    expect(encounterName({ name: '', locationId: 'gone' }, places)).toBe('Unnamed encounter')
  })
})

describe('an encounter\'s contents in a line', () => {
  const c = (name: string, xp: number, count = 1) => ({ name, xp, count })
  it('puts the higher-XP groups first (an elite above a standard of its level, minions last), counts before names', () => {
    expect(contentsLine({ creatures: [c('Decrepit Skeleton', 25, 6), c('Blazing Skeleton', 350), c('Skeleton', 125, 2)], traps: [], challenges: [] }, 'Skeletal Legion'))
      .toBe('Skeletal Legion · Blazing Skeleton, 2× Skeleton, 6× Decrepit Skeleton')
  })
  it('names three creature groups, then how many creatures more; then every trap and skill challenge by name', () => {
    expect(contentsLine({ creatures: [c('Ogre', 500), c('Orc', 200), c('Wolf', 150), c('Goblin', 100, 4), c('Hexer', 125)], traps: [c('Pit', 50, 2), c('Blade', 250)], challenges: ['Escape'] }, 'Den', true))
      .toBe('Den · Ogre, Orc, Wolf, +5 more · Blade, 2× Pit · Escape · done')
    expect(contentsLine({ creatures: [c('A', 100), c('B', 200)], traps: [c('Pit', 500)], challenges: [] })).toBe('B, A · Pit')
    expect(contentsLine({ creatures: [], traps: [], challenges: ['Escape'] })).toBe('Escape')
  })
  it('ties by name, and says when it is empty', () => {
    expect(contentsLine({ creatures: [c('Zombie', 100), c('Ghoul', 100)], traps: [], challenges: [] })).toBe('Ghoul, Zombie')
    expect(contentsLine({ creatures: [], traps: [], challenges: [] })).toBe('Empty')
    expect(contentsLine({ creatures: [], traps: [], challenges: [] }, 'Ambush', false, 6)).toBe('Ambush · Target: level 6')
  })
})
