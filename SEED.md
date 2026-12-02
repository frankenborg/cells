# Crowd Grid — seed genome

An infinite-feeling world of square cells. Every visitor owns a single cell and gives it a **rule** that influences
nearby cells. Over time the crowd adds terrain, resources, alliances, wars, economies and governments, and watches
civilizations emerge.

## Current state of the world
- Static app, so the world lives in the visitor's browser (localStorage). Other "settlers" are simulated.
  Real shared multiplayer is not available yet; keep data structures easy to sync later.
- A 48×48 grid with generated terrain (water, plains, forest, mountain, and ice that Frost makes and that melts back).
- **The first 25 settlers** (Ada … Yuki, `World.SETTLERS`) each have their own funky rule: Disco Ball, Gardener, Nomad,
  Vampire, Robin Hood, Beaver, Volcano, Mimic, Graffiti, Black Hole, Cat, Lighthouse, Prankster, Bard, Wizard, Rabbit,
  Tax Office, Dragon, Sunflower, Mirror, Game of Life, Rebel, Tourist, Dice and Frost. Visitors can pick any of them too.
- A **World news** feed (`World.state.news`, rules call `w.say(msg)`) and a roster of the first 25.
- The visitor claims one cell, picks a colour and a rule. The simulation ticks about once per second.

## How the code is organised
- `public/world.js` — the model and simulation:
  - `World.cells[y][x] = { terrain, owner, color, rule, power, tint, tintPower, mem, melt }` (owner: null, 'you' or a settler name;
    `mem` is a rule's private memory, `melt` counts down on ice).
  - `World.RULES` — the rule library: `{ id: { name, icon, text, tick(world, x, y, cell) } }`. **Add new rules here.**
    Helpers inside world.js: `tint`, `addPower`, `move`, `freeAround`, `ownedAround`, `emptyAround`, `pick`, `chance`.
  - `World.TERRAIN` — terrain types and their colours/properties.
  - `World.tick()` runs every rule once; `World.save()` / `World.load()` persist to localStorage key `crowdgrid.world.v2` (v1 saves are migrated: the visitor keeps their cell).
- `public/main.js` — drawing on the canvas, clicks, the side panel and the tick loop.
- `public/style.css` — look and feel; `public/franken.css` — the Franken footer (keep it).
- New systems (resources, diplomacy, events…) go in new files, included from `index.html` after `world.js`.

## House rules
- One cell per visitor. Rules act on neighbours, not on the whole world at once.
- The simulation must stay fast (60 fps drawing, ticks under a few ms) on a phone.
- If you change the saved data shape, bump the storage key or migrate old saves.
- Keep the Franken footer.
