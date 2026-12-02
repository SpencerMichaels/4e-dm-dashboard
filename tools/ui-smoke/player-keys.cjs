// The Player window's opaque keys (@common/location-map `playerPlaceKey`, `playerNpcKey`): the window never gets a
// place's or NPC's id, so the suites map its keys back to their fixtures' ids with these. Keep in step with the source.

const opaqueKey = (prefix, id) => {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return prefix + (h >>> 0).toString(36)
}

const playerPlaceKey = id => opaqueKey('p', id)
const playerNpcKey = id => opaqueKey('n', id)

/** A lookup from the window's place keys back to `ids` (a key of none of them stays as it is). */
const placeIdsOf = ids => { const m = new Map(ids.map(id => [playerPlaceKey(id), id])); return key => m.get(key) ?? key }

module.exports = { playerPlaceKey, playerNpcKey, placeIdsOf }
