// Crowd Grid: the world model, the rule library and the simulation. No drawing here (see main.js).
const World = (() => {
  const SIZE = 48;
  const KEY = 'crowdgrid.world.v1';

  const TERRAIN = {
    water:    { name: 'Water',    color: '#163a5c', walkable: false },
    plains:   { name: 'Plains',   color: '#2c3a24', walkable: true },
    forest:   { name: 'Forest',   color: '#1d3020', walkable: true },
    mountain: { name: 'Mountain', color: '#3a3a40', walkable: false },
  };

  // Small deterministic random generator, so every visitor starts from the same map.
  function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  function neighbours(x, y) {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && inside(x + dx, y + dy)) out.push([x + dx, y + dy]);
    return out;
  }

  // Rule library. Each rule runs once per tick for every owned cell that has it.
  const RULES = {
    spread: { name: 'Spread', text: 'Tints a random free neighbour with your colour.',
      tick(w, x, y, c) {
        const free = neighbours(x, y).filter(([nx, ny]) => TERRAIN[w.cells[ny][nx].terrain].walkable && !w.cells[ny][nx].owner);
        if (!free.length || Math.random() > 0.35) return;
        const [nx, ny] = free[Math.floor(Math.random() * free.length)];
        w.cells[ny][nx].tint = c.color; w.cells[ny][nx].tintPower = Math.min(5, (w.cells[ny][nx].tintPower || 0) + 1);
      } },
    grow: { name: 'Grow', text: 'Gains power each tick, faster next to forest.',
      tick(w, x, y, c) {
        const forests = neighbours(x, y).filter(([nx, ny]) => w.cells[ny][nx].terrain === 'forest').length;
        c.power = Math.min(99, c.power + 1 + forests * 0.5);
      } },
    fortify: { name: 'Fortify', text: 'Clears foreign tints around you and protects your neighbours.',
      tick(w, x, y, c) {
        for (const [nx, ny] of neighbours(x, y)) { const n = w.cells[ny][nx]; if (!n.owner && n.tint && n.tint !== c.color) { n.tintPower = Math.max(0, (n.tintPower || 0) - 1); if (!n.tintPower) n.tint = null; } }
      } },
    trade: { name: 'Trade', text: 'Shares power with owned neighbours: everyone grows a little.',
      tick(w, x, y, c) {
        for (const [nx, ny] of neighbours(x, y)) { const n = w.cells[ny][nx]; if (n.owner && n !== c) { n.power = Math.min(99, n.power + 0.5); c.power = Math.min(99, c.power + 0.25); } }
      } },
  };

  const SETTLERS = ['Ada', 'Bo', 'Cyd', 'Dee', 'Eli', 'Fen', 'Gus', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lu'];
  const COLORS = ['#ff7268', '#ffb06d', '#7dd3fc', '#a78bfa', '#4ade80', '#f472b6', '#facc15', '#38bdf8', '#fb7185', '#34d399', '#c084fc', '#fdba74'];

  const w = { day: 0, cells: [], you: null };

  function generate() {
    const r = rng(20261202);
    // Rough terrain: a few blobs of water and mountains on plains with forests.
    w.cells = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({ terrain: 'plains', owner: null, color: null, rule: null, power: 0, tint: null, tintPower: 0 })));
    const blob = (terrain, count, radius) => {
      for (let i = 0; i < count; i++) {
        const cx = r() * SIZE, cy = r() * SIZE, rad = radius * (0.6 + r() * 0.8);
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (Math.hypot(x - cx, y - cy) < rad + r() * 1.5) w.cells[y][x].terrain = terrain;
      }
    };
    blob('forest', 10, 4); blob('water', 4, 5); blob('mountain', 5, 2.5);
    // Simulated settlers so the world is not empty.
    const ids = Object.keys(RULES);
    SETTLERS.forEach((name, i) => {
      for (let tries = 0; tries < 50; tries++) {
        const x = Math.floor(r() * SIZE), y = Math.floor(r() * SIZE), c = w.cells[y][x];
        if (TERRAIN[c.terrain].walkable && !c.owner) { Object.assign(c, { owner: name, color: COLORS[i % COLORS.length], rule: ids[i % ids.length], power: 1 }); break; }
      }
    });
    w.day = 0; w.you = null;
  }

  function tick() {
    w.day++;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const c = w.cells[y][x];
      if (c.owner && c.rule && RULES[c.rule]) RULES[c.rule].tick(w, x, y, c);
    }
  }

  function claim(x, y, color, rule) {
    const c = w.cells[y][x];
    if (!TERRAIN[c.terrain].walkable || (c.owner && c.owner !== 'you')) return false;
    if (w.you) { const o = w.cells[w.you[1]][w.you[0]]; Object.assign(o, { owner: null, color: null, rule: null, power: 0 }); }
    Object.assign(c, { owner: 'you', color, rule, power: 1 });
    w.you = [x, y];
    return true;
  }

  function save() { try { localStorage.setItem(KEY, JSON.stringify({ day: w.day, cells: w.cells, you: w.you })); } catch { /* full or private */ } }
  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.cells && d.cells.length === SIZE) { Object.assign(w, d); return true; } } catch { /* corrupt */ }
    generate(); return false;
  }
  function reset() { generate(); save(); }

  return { SIZE, TERRAIN, RULES, state: w, neighbours, inside, tick, claim, save, load, reset };
})();
