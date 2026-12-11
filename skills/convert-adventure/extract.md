# Step 1: extract the PDF

Everything goes into the working folder beside the PDF (`~/Downloads/Feast of Ravenmoor.pdf` → `~/Downloads/Feast of Ravenmoor/`). The tool refuses a folder inside a git repository. Run it from the dashboard repository, in the Nix shell (it has poppler):

```sh
nix develop -c npm run --silent convert:pdf -- <command> "<book.pdf>" [outDir] [options]
```

## Text

1. `styles` writes `styles.json` (every text style: size, font family, colour, how much text, on which pages, samples) and a starting `roles.json`.
2. Name each style's role in `roles.json`: `body`, `h1`/`h2`/`h3` (part, section and stat-block-name headings), `readaloud` (the boxed text read to players), `sidebar`, `sidebar-head`, `stat` (stat blocks, their title bars and section heads, XP lines), `caption` (also the name labels under portraits: as headings they cut paragraphs in two), `folio` (running page numbers), `ignore` (covers, credits fine print, map labels, running titles). Look at a page render (`render`) where samples don't tell. A Paizo module typically has a serif body, a coloured sans read-aloud box, a grey sans sidebar, black sans stat blocks with white title bars, decorative small-caps headings and drop caps.
3. `text` writes `text.md`: page by page (`<!-- page 9 (printed 7) -->`), headings as `#`, read-aloud as `>` quotes, stat blocks in ` ```stat ` fences, sidebars and captions in `::: sidebar` / `::: caption` blocks, bold and italics as Markdown. Styles left out of `roles.json` are listed. `hyphens.txt` lists every line-end hyphen kept or joined: check them against the PDF.

What it can't know, and you must check while reading:
- **Headings** in small-caps or drop-cap fonts come out in odd case ("raVenmoor"): write them properly.
- **Reading order**: a sidebar or a paragraph split by a page or column break may sit apart from where it belongs; rejoin it. A sidebar spanning two pages comes as two blocks. Text wrapped round art stays one paragraph (a paragraph ends where a line ends a sentence short of the next line), but check pages with art in mid-column.
- **Run-in heads** ("**Creatures**:", "**Development**:") are bold inside the paragraph, as printed.
- Cite **printed** page numbers (the folio), not PDF pages.

## Art

`images` writes `img/*.png` and `images.json` (page, size, whether a soft mask was composited into transparency). `contact` then draws them 20 to a sheet (`contact-N.png`, numbered in `contact.txt`) so you see them all in a few looks: portraits, scenes, items, the cover. Ignore page furniture (parchment backgrounds, title lettering, black-and-white masks); look at a full image only to decide its use. Portraits come out transparent around the figure, as the stage needs.

## Maps

Maps carry printed labels (keys, names), so take them from page renders, not the embedded images:

1. `render --pages N --dpi 60` to see a page whole.
2. Maps print their titles and compass inside the art; their labels land in `labels.json` too: use only the keys. `map --page N --name <name> --crop l,t,r,b [--dpi 200]` cuts one map out (l, t, r, b as fractions of the page: a spread may hold two maps; leave out the frame and title) and writes `maps/<name>.png` and `maps/<name>.labels.json`: every text printed on it with its centre as `x`, `y` in 0-1 of the map. A key's label is its place's `mapPos`. A key printed twice (one room on two floors, a room in two parts) is one place with `mapSeeds` at the other labels.
3. Look at the map: an inset (a basement, a crawl space) drawn on the same image is part of the same map; a map on its own page is its own image. Note the scale ("1 square = 5 feet") and whether it is a battle map (a grid) or an overview.

## The working folder

Write `README.md` in it: the book, the date, which pages are printed as what, the judgment calls you made extracting (reading order, a rejoined sidebar, a map crop), and what each file is. Keep the tool's files (`pdf.xml`, `styles.json`, `roles.json`, `text.md`, `img/`, `maps/`), and add yours: `content.json`, `plan.md`, `audit.md`.
