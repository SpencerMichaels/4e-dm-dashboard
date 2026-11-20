// A reference to a place shows its key after its name, "Sitting Room (A8)" (`placeLabel` in @common/location-map), so
// it reads in a book's sentence; the key in the keys' color, as plain text (it copies as "Sitting Room (A8)"). Used by
// entity links, their hover cards and the @ picker, and every line that names a place as a link to it. A place's own
// header shows its key apart, not through this.

import type { Location } from '@common/types'
import { placeKey } from '@common/location-map'
import { useAdventureStore } from '../../stores/adventure-store'
import './notes.css'

/** A name and, when it has one, its key after it: "Sitting Room (A8)". */
export function RefName({ name, refKey }: { name: string; refKey?: string }) {
  return <>{name}{refKey && <> <span className="ref-key">({refKey})</span></>}</>
}

/** A place's key as shown ("A8"), live: its parent's letter may change. */
export function usePlaceKey(place: Pick<Location, 'parentId' | 'key'> | undefined): string {
  return useAdventureStore(s => place ? placeKey(place, s.locations) : '')
}

/** A place named as a reference: "Sitting Room (A8)". */
export function PlaceName({ place, unnamed = 'Unnamed location' }: { place: Pick<Location, 'name' | 'parentId' | 'key'>; unnamed?: string }) {
  return <RefName name={place.name || unnamed} refKey={usePlaceKey(place) || undefined} />
}
