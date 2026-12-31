# Nature element cutouts

Transparent PNG cutouts sliced out of `public/assets/elements.png` and
`public/assets/elements-2.png`. Each file holds one element, alpha-matted from the
source sheet's own alpha channel, tightly cropped, and palette-compressed.

- 65 files, ~1.3 MB total, longest side 60–500 px.
- Filenames describe the subject, so pick by name.
- `manifest.json` lists every file with a description, tags, and pixel size.

## Tag vocabulary

| Tag | Meaning |
| --- | --- |
| `leaf`, `frond`, `branch`, `vine` | single botanical part |
| `flower` | bloom, with or without foliage |
| `plant`, `potted-plant`, `shrub`, `tree` | whole plant |
| `ground`, `rock`, `soil` | base / floor elements — anchor to the bottom edge |
| `fauna` | butterfly |
| `hero-accent`, `corner-accent`, `sprinkle`, `divider`, `base`, `shelf`, `feature` | placement hint |

## Placement guide

- `hero-accent` / `corner-accent` — large leaves, fronds and vines. Bleed them off a
  corner of a hero or section band, low opacity or full, behind the text.
- `sprinkle` — small single leaves. Scatter sparsely, rotate, keep them out of
  tap targets.
- `base` — grass, moss, rocks, soil. Sit them on the bottom edge of a section so
  the section looks like it grows out of the ground.
- `feature` / `product` — potted plants and blooms. Use in cards, empty states,
  and category tiles.
- `divider` — olive/eucalyptus branches read well as a thin horizontal separator.

Decorative only: render with `aria-hidden="true"` and `pointer-events: none`.

## Format notes

Lossless RGBA PNG at native sheet resolution (60–500 px longest side), ~5.4 MB total.

Edge handling: alpha is taken straight from the source sheet's own anti-aliased matte
— never binarised — then levelled (14/243) to trim the loose halo without flattening
the gradient. Rim pixels get the interior colour pushed outward (colour extension), so
compositing over any background shows no green fringe.

Served through `next/image` these are re-encoded to WebP/AVIF automatically. For raw
CSS `background-image` use, converting to WebP q92 / alphaQuality 100 drops the set to
~1.1 MB with no visible difference.

## Regenerating

This directory is generated. Do not hand-edit the PNGs or `manifest.json`:

    npx tsx scripts/slice-element-sheet.ts --survey e1   # inspect a sheet
    npx tsx scripts/slice-element-sheet.ts --write       # rewrite this directory

The slicing recipe — which sheet, which regions to merge or split, and every
name, description and tag — lives in `scripts/element-sheets.json`. Adding a new
sheet is documented at the top of `scripts/slice-element-sheet.ts`.

`peace-lily-potted-v2` and `pothos-potted-v2` were re-cut by hand: their leaves
overlap on the sheet, so the slicer clips both. `peace-lily-potted.png` stays
only for home page settings already saved with that path.
