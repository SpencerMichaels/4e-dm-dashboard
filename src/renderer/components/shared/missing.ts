// What a row says for an entry its reference no longer finds, instead of a name: why it is missing. A campaign or
// Shared entry was deleted; a published one is not in the installed content pack (none installed, or another version).

export function missingName(kind: string, ref: { compendiumId?: string }): string {
  return ref.compendiumId ? `Missing ${kind} (not in the installed content pack)` : `Missing ${kind} (deleted)`
}
