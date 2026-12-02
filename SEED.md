# Crowd Grid — seed genome

An infinite-feeling world of square cells. Every visitor owns a single cell and gives it a **rule** that influences
nearby cells. Over time the crowd adds terrain, resources, alliances, wars, economies and governments, and watches
civilizations emerge.

## Current state of the world
- Static app, so the world lives in the visitor's browser (localStorage). Other "settlers" are simulated.
  Real shared multiplayer is not available yet; keep data structures easy to sync later.
- A 48×48 grid with generated terrain (water, plains, forest, mountain).
- The visitor claims one cell, picks a colour and a rule. The simulation ticks about once per second.

## How the code is organised
- `public/world.js` — the model and simulation:
  - `World.cells[y][x] = { terrain, owner, color, rule, power }` (owner: null, 'you' or a settler name).
  - `World.RULES` — the rule library: `{ id, name, text, tick(world, x, y, cell) }`. **Add new rules here.**
  - `World.TERRAIN` — terrain types and their colours/properties.
  - `World.tick()` runs every rule once; `World.save()` / `World.load()` persist to localStorage key `crowdgrid.world.v1`.
- `public/main.js` — drawing on the canvas, clicks, the side panel and the tick loop.
- `public/style.css` — look and feel; `public/franken.css` — the Franken footer (keep it).
- New systems (resources, diplomacy, events…) go in new files, included from `index.html` after `world.js`.

## House rules
- One cell per visitor. Rules act on neighbours, not on the whole world at once.
- The simulation must stay fast (60 fps drawing, ticks under a few ms) on a phone.
- If you change the saved data shape, bump the storage key or migrate old saves.
- Keep the Franken footer.
