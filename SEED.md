# Crowd Grid — seed genome

An infinite-feeling world of square cells. Every visitor owns a single cell and gives it a **rule** that influences
nearby cells. Over time the crowd adds terrain, resources, alliances, wars, economies and governments, and watches
civilizations emerge.

## Current state of the world
- Static app, so the world lives in the visitor's browser (localStorage). Other settlers are simulated.
  Real shared multiplayer is not available yet; keep data structures easy to sync later.
- **The world is a growing square of cells.** Cells 1–25 fill a 5×5 square. Cell 26 starts the next ring at row 1, col 6,
  goes down column 6 to row 5, then fills the new row 6 from col 1 to col 6 (cell 36). Cell 37 is row 1, col 7, and so on.
  There are no gaps: every new cell (the visitor, a simulated newcomer, a rabbit baby) takes the next slot.
- **The first 25 settlers** (Ada … Yuki, `World.SETTLERS`) each have their own funky rule: Disco Ball, Gardener, Nomad,
  Vampire, Robin Hood, Beaver, Volcano, Mimic, Graffiti, Black Hole, Cat, Lighthouse, Prankster, Bard, Wizard, Rabbit,
  Tax Office, Dragon, Sunflower, Mirror, Game of Life, Rebel, Tourist, Dice and Frost. Visitors can pick any rule.
- A simulated newcomer joins every 1–2 minutes (up to 100 cells, a 10×10); the visitor can always join.
- Each cell has a terrain (plains, forest, water, mountain, ice) and a "tint" glow that rules spread around.
- A **World news** feed (`w.say(msg)`) and a roster of the first 25.

## How the code is organised
- `public/world.js` — the model and simulation:
  - `World.state.cells[k]` in growing-square order: `{ id, terrain, owner, color, rule, power, tint, tintPower, mem, melt }`
    (owner: 'you' or a settler name; `mem` is a rule's private memory, `melt` counts down on ice).
  - `World.pos(k)` → `[col, row]` (0-based) and `World.index(col, row)` → `k`; `World.neighbours(k)` → up to 8 indexes.
  - `World.RULES` — the rule library: `{ id: { name, icon, text, tick(world, k, cell) } }`. **Add new rules here.**
    Helpers inside world.js: `tint`, `untint`, `addPower`, `swap`, `add`, `around`, `at`, `pick`, `chance`.
  - `World.tick()` runs every rule once; `World.join(color, rule)` adds the visitor at the next slot;
    `World.save()` / `World.load()` persist to localStorage key `crowdgrid.world.v3` (older saves are migrated:
    the visitor keeps colour and rule and joins as the next cell).
- `public/main.js` — drawing on the canvas, clicks, the side panel and the tick loop.
- `public/style.css` — look and feel; `public/franken.css` — the Franken footer (keep it).
- New systems (resources, diplomacy, events…) go in new files, included from `index.html` after `world.js`.

## House rules
- One cell per visitor. The world only grows in the growing-square order; never leave gaps.
- Rules act on neighbours, not on the whole world at once.
- The simulation must stay fast (60 fps drawing, ticks under a few ms) on a phone.
- If you change the saved data shape, bump the storage key or migrate old saves.
- Keep the Franken footer.
