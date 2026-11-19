// What a row says for an entry its reference no longer finds, instead of a name: why it is missing. An adventure or
// Shared entry was deleted; a published one is not in the installed content pack (none installed, or another version).
// Without a reference (a note's link, which can't tell the two apart), just what is missing.

export function missingName(kind: string, ref?: { compendiumId?: string }): string {
  if (!ref) return `Missing ${kind}`
  return ref.compendiumId ? `Missing ${kind} (not in the installed content pack)` : `Missing ${kind} (deleted)`
}
