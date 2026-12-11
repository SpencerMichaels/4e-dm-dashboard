# Sub-skill: terrain, hazards, contests and other rules in text

The book's text carries PF rules beyond DCs: terrain, hazard damage, saves, an object's AC and hit points, grapple and other contests, locks, skill bonuses and penalties, HP thresholds. **The base build converts every one of them to 4e terms** (the DM, 2026-12-11), keeping the sentence around it as printed. Each has one objective answer from a 4e table; cite the page you used. The 4e books with text are in `4eBooks/` (the DMG and PHB extract with `pdftotext`; the Rules Compendium PDF has no text layer, so cite it only through the app's `src/common/rules/`, which quotes it).

| PF | 4e | Where (verify the page before citing) |
|----|----|----|
| A skill DC | a DC tier at the level (`dcs.md`) | RC p. 126, the app's `challengeDc` |
| A lock's Disable Device DC | the PHB's Open Lock DCs by lock quality, not the relative method (the DM) | PHB "Open Lock", p. 189 |
| A save against a hazard, poison, drug or trap | an attack: the level's attack bonus vs Fortitude, Reflex or Will (the defense the save names) | DMG, traps and hazards; the app's `benchmarks` (attack vs non-AC defenses) |
| Hazard or improvised damage (a fall, fire, a collapse) | the level's damage expression, low, medium or high by how the book treats it | DMG "Difficulty Class and Damage by Level" |
| Terrain (undergrowth, mud, ice, darkness) | the 4e terrain terms: difficult terrain, obscured (lightly, heavily, totally), concealment, cover, hindering or challenging terrain | DMG, terrain; PHB, concealment and cover |
| An object's AC, hardness, hit points | the object's defenses and hit points by size and material | DMG, objects |
| Grapple, bull rush, trip and other contests | grab, escape, bull rush (PHB), or an opposed check of the matching 4e skills | PHB, actions in combat |
| HP thresholds ("fewer than 15 hp", "negative hit points") | bloodied, 0 hit points, dying | the DM (Q8) |
| A skill bonus or penalty with no table (a circumstance –5, a disguise +10) | about two-thirds of it, rounded (–5 → –3, +10 → +5): judgment the DM accepted on Feast of Ravenmoor | none: say so in plan.md |

When a mechanic has no 4e equivalent at all, keep the book's sentence, propose a ruling in `plan.md`, and ask.
