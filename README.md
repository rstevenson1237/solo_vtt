# Solo VTT

Draw a dungeon in the browser, then play it alone. One page, no account, no server: everything is kept in your browser.

- **App:** https://rstevenson1237.github.io/solo_vtt/
- **Design tour, with pictures:** https://rstevenson1237.github.io/solo_vtt/tour.html

This is a working prototype of the interface. Expect it to change, and keep backups of anything you care about (campaign menu, "Download a backup").

## What it does

- Rooms, corridors, caves, walls, nine kinds of door, dungeon symbols, text and freehand, on squares
- Terrain, roads, rivers and sites, on hexes
- Room keys with notes, which can lead from one map to another
- Unexplored ground that opens up as the party walks, with walls and shut doors blocking the view and the way
- Party, foes and initiative by side or one by one, with sheet fields you choose
- Two sets of rules: D&D, or the Action Dice rules of setting_builder, with characters brought in from its Party page
- Maps from Dungeondraft, Dungeon Alchemist and others (`.dd2vtt`, `.df2vtt`, `.uvtt`), with their walls and doors
- A setting's regions, opened from its setting_builder site with every location keyed and its write-up in the notes; keys lead on to the regions next door
- The region's own time, under Action Dice: its Difficulty die, the Danger die, and its Events, Weather and Encounter tables, in days, watches or turns
- The setting's Bestiary and Named Creatures, picked from a list or stood on the map from the key that speaks of them
- Pictures on tokens
- 3D dice for everything the app rolls, thrown together when several people roll at once; random tables, a clock, torches and repeating checks, and a journal that collects all of it
- Random dungeons and regions, hidden until explored
- PNG pictures of a map, PDFs to print at a true scale such as one inch to a square, and backup files

## Run it

Needs Node 22.

```bash
npm ci
```
```bash
npm run dev
```

`npm test` runs the unit tests, `npm run build` then `npm run e2e` runs the browser tests, and `npm run check` checks types. Every push to `main` does all of that and publishes to GitHub Pages.

## Where things are

| Path | What |
| --- | --- |
| `docs/ui.kdl` | The interface as a spec: regions, what each shows and when, and what was kept or cut from OSR VTT |
| `content/rules.kdl` | The rules a campaign can use, and their sheets. Action Dice follow setting_builder's `campaign/Designer_Notes.md`. |
| `content/*.kdl` | Tools, doors, symbols, sites, terrain, looks and starter tables. Edit these to change the app's content. |
| `src/lib/muster.ts` | Puts newcomers on the map: heroes, foes and a setting's creatures |
| `src/lib/passing.ts` | What time rolls in a setting's region, by the same rules as setting_builder's `tools/site_assets/time.js` |
| `src/lib/region.ts` | Opens a region's map file from a setting_builder site. Its format is set by setting_builder's `tools/tabletop.py`. |
| `src/lib` | The model, geometry, dice, drawing and storage |
| `src/ui` | The screen |
| `scripts/shots.mjs` | Retakes the tour's pictures (`npm run shots` while `npm run preview` is running) |

## What comes from where

- [display_engine](https://github.com/rstevenson1237/display_engine): the random numbers, the physics behind the 3D dice and the contrast checks on each look. It is a 3D engine with no surface for editing 2D line art, so the map itself is drawn by `src/lib/draw.ts`.
- artgen-mapgen, from the same family: generated dungeons, and the art for symbols and sites.
- [setting_builder](https://github.com/rstevenson1237/setting_builder): the model for the dice bar, tables and turn keeping.

See [NOTICES.md](NOTICES.md) for licences.
