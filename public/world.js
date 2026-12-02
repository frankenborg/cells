// Crowd Grid: the world model, the rule library and the simulation. No drawing here (see main.js).
const World = (() => {
  const SIZE = 48;
  const KEY = 'crowdgrid.world.v2';
  const OLD_KEYS = ['crowdgrid.world.v1'];

  const TERRAIN = {
    water:    { name: 'Water',    color: '#163a5c', walkable: false },
    plains:   { name: 'Plains',   color: '#2c3a24', walkable: true },
    forest:   { name: 'Forest',   color: '#1d3020', walkable: true },
    mountain: { name: 'Mountain', color: '#3a3a40', walkable: false },
    ice:      { name: 'Ice',      color: '#4f7f99', walkable: true },
  };

  // Small deterministic random generator, so every visitor starts from the same map.
  function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  function neighbours(x, y) {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && inside(x + dx, y + dy)) out.push([x + dx, y + dy]);
    return out;
  }

  // ───── helpers shared by the rules ─────
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const chance = (p) => Math.random() < p;
  const clamp = (v) => Math.max(0, Math.min(99, v));
  const addPower = (c, n) => { c.power = clamp(c.power + n); };
  const cellAt = (w, [x, y]) => w.cells[y][x];
  const isFree = (c) => !c.owner && TERRAIN[c.terrain].walkable;
  const freeAround = (w, x, y) => neighbours(x, y).filter((p) => isFree(cellAt(w, p)));
  const ownedAround = (w, x, y) => neighbours(x, y).map((p) => cellAt(w, p)).filter((n) => n.owner);
  const emptyAround = (w, x, y) => neighbours(x, y).filter((p) => !cellAt(w, p).owner);
  function tint(c, color, by = 1) { if (c.owner) return; if (c.tint !== color) { c.tint = color; c.tintPower = 0; } c.tintPower = Math.min(5, (c.tintPower || 0) + by); }
  function hsl(h, s = 85, l = 62) { // hsl → #rrggbb (the colour input needs hex)
    s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0');
    return `#${f(0)}${f(8)}${f(4)}`;
  }
  const OWN = ['owner', 'color', 'rule', 'power', 'mem'];
  function move(w, x, y, nx, ny) { // moves the settler (not the terrain) from x,y to nx,ny
    const from = w.cells[y][x], to = w.cells[ny][nx];
    for (const k of OWN) to[k] = from[k];
    Object.assign(from, { owner: null, color: null, rule: null, power: 0, mem: null });
    to.tint = null; to.tintPower = 0;
    if (to.owner === 'you') w.you = [nx, ny];
  }
  const mem = (c) => (c.mem ||= {});
  const name = (c) => (c.owner === 'you' ? 'You' : c.owner);

  // Rule library. Each rule runs once per tick for every owned cell that has it.
  // { name, icon, text, tick(world, x, y, cell) }. Add new rules here.
  const RULES = {
    // ── the four originals ──
    spread: { name: 'Spread', icon: '🌱', text: 'Tints a random free neighbour with your colour.',
      tick(w, x, y, c) {
        const free = freeAround(w, x, y);
        if (!free.length || Math.random() > 0.35) return;
        tint(cellAt(w, pick(free)), c.color);
      } },
    grow: { name: 'Grow', icon: '🌳', text: 'Gains power each tick, faster next to forest.',
      tick(w, x, y, c) {
        const forests = neighbours(x, y).filter((p) => cellAt(w, p).terrain === 'forest').length;
        addPower(c, 1 + forests * 0.5);
      } },
    fortify: { name: 'Fortify', icon: '🛡️', text: 'Clears foreign tints around you and protects your neighbours.',
      tick(w, x, y, c) {
        for (const p of neighbours(x, y)) { const n = cellAt(w, p); if (!n.owner && n.tint && n.tint !== c.color) { n.tintPower = Math.max(0, (n.tintPower || 0) - 1); if (!n.tintPower) n.tint = null; } }
      } },
    trade: { name: 'Trade', icon: '🤝', text: 'Shares power with owned neighbours: everyone grows a little.',
      tick(w, x, y, c) {
        for (const n of ownedAround(w, x, y)) { addPower(n, 0.5); addPower(c, 0.25); }
      } },

    // ── the funky 25 ──
    disco: { name: 'Disco Ball', icon: '🪩', text: 'Cycles through every colour and splashes rainbow tints on the dance floor around it.',
      tick(w, x, y, c) {
        const m = mem(c); m.h = ((m.h || 0) + 29) % 360; c.color = hsl(m.h);
        for (const p of emptyAround(w, x, y)) if (chance(0.4)) tint(cellAt(w, p), hsl((m.h + Math.random() * 180) % 360), 2);
        if (w.day % 40 === 0) w.say(`🪩 ${name(c)} drops the beat. Everybody dance!`);
      } },
    gardener: { name: 'Gardener', icon: '🧑‍🌾', text: 'Plants new forest on neighbouring plains. Slowly greens the map.',
      tick(w, x, y, c) {
        if (!chance(0.1)) return;
        const plains = emptyAround(w, x, y).filter((p) => cellAt(w, p).terrain === 'plains');
        if (plains.length) { cellAt(w, pick(plains)).terrain = 'forest'; addPower(c, 0.5); }
      } },
    wanderer: { name: 'Nomad', icon: '🐪', text: 'Never stays put: moves to a free neighbour every few days, leaving footprints.',
      tick(w, x, y, c) {
        if (w.day % 3) return;
        const free = freeAround(w, x, y); if (!free.length) return;
        const [nx, ny] = pick(free); const color = c.color;
        move(w, x, y, nx, ny); tint(w.cells[y][x], color, 2);
      } },
    vampire: { name: 'Vampire', icon: '🧛', text: 'Sips a little power from every owned neighbour. Bleh!',
      tick(w, x, y, c) {
        for (const n of ownedAround(w, x, y)) { if (n.power <= 0) continue; const s = Math.min(0.3, n.power); addPower(n, -s); addPower(c, s); }
        if (chance(0.01)) w.say(`🧛 ${name(c)} is looking for fresh neighbours…`);
      } },
    robin: { name: 'Robin Hood', icon: '🏹', text: 'Steals from the richest neighbour and gives it to the poorest.',
      tick(w, x, y, c) {
        const owned = ownedAround(w, x, y); if (owned.length < 2) return;
        owned.sort((a, b) => b.power - a.power);
        const rich = owned[0], poor = owned[owned.length - 1];
        if (rich.power - poor.power < 2) return;
        addPower(rich, -1); addPower(poor, 1);
        if (chance(0.03)) w.say(`🏹 ${name(c)} robbed ${name(rich)} to help ${name(poor)}.`);
      } },
    beaver: { name: 'Beaver', icon: '🦫', text: 'Builds dams: turns neighbouring water into new land.',
      tick(w, x, y, c) {
        if (!chance(0.08)) return;
        const water = neighbours(x, y).filter((p) => cellAt(w, p).terrain === 'water');
        if (!water.length) return;
        cellAt(w, pick(water)).terrain = 'plains';
        if (chance(0.2)) w.say(`🦫 ${name(c)} finished a dam. New land!`);
      } },
    volcano: { name: 'Volcano', icon: '🌋', text: 'Builds up pressure, then erupts: new mountains, lava tints and burnt neighbours.',
      tick(w, x, y, c) {
        const m = mem(c); m.p = (m.p || 0) + 1 + Math.random();
        if (m.p < 45) return;
        m.p = 0;
        for (const p of emptyAround(w, x, y)) { const n = cellAt(w, p); if (n.terrain !== 'water' && chance(0.35)) n.terrain = 'mountain'; }
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inside(x + dx, y + dy)) tint(w.cells[y + dy][x + dx], '#ff5a1f', 3);
        for (const n of ownedAround(w, x, y)) addPower(n, -5);
        w.say(`🌋 ${name(c)} ERUPTED at ${x},${y}!`);
      } },
    mimic: { name: 'Mimic', icon: '🦎', text: 'Copies the trick of a random neighbour, a different one every day.',
      tick(w, x, y, c) {
        const opts = ownedAround(w, x, y).map((n) => n.rule).filter((r) => r && RULES[r] && r !== 'mimic' && r !== 'dice');
        if (!opts.length) { addPower(c, 0.2); return; }
        const r = pick(opts); mem(c).as = r; RULES[r].tick(w, x, y, c);
      } },
    graffiti: { name: 'Graffiti', icon: '🎨', text: 'Sneaks out and tags random cells up to 3 steps away with its colour.',
      tick(w, x, y, c) {
        if (!chance(0.5)) return;
        const tx = x + Math.floor(Math.random() * 7) - 3, ty = y + Math.floor(Math.random() * 7) - 3;
        if (inside(tx, ty)) tint(w.cells[ty][tx], c.color, 3);
      } },
    blackhole: { name: 'Black Hole', icon: '🕳️', text: 'Sucks up every tint around it and turns it into power.',
      tick(w, x, y, c) {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          if (!inside(x + dx, y + dy) || (!dx && !dy)) continue;
          const n = w.cells[y + dy][x + dx];
          if (!n.owner && n.tint) { n.tintPower--; if (n.tintPower <= 0) { n.tint = null; n.tintPower = 0; } addPower(c, 0.2); }
        }
      } },
    cat: { name: 'Cat', icon: '🐈', text: 'Naps almost all day. Wakes up only to knock a neighbour\'s power off the table.',
      tick(w, x, y, c) {
        if (!chance(0.06)) return;
        const owned = ownedAround(w, x, y).filter((n) => n.power > 0);
        if (owned.length) { const n = pick(owned); addPower(n, -3); if (chance(0.3)) w.say(`🐈 ${name(c)} knocked ${name(n)}'s power off the table.`); }
        else { const e = emptyAround(w, x, y).map((p) => cellAt(w, p)).filter((n) => n.tint); if (e.length) { const n = pick(e); n.tint = null; n.tintPower = 0; } }
      } },
    lighthouse: { name: 'Lighthouse', icon: '🗼', text: 'Every few days sweeps a long beam of light across land and sea.',
      tick(w, x, y, c) {
        if (w.day % 5) return;
        const [dx, dy] = pick([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]);
        for (let i = 1; i <= 8; i++) { const tx = x + dx * i, ty = y + dy * i; if (!inside(tx, ty)) break; const n = w.cells[ty][tx]; if (n.owner) break; tint(n, '#fff6a8', 2); }
      } },
    prankster: { name: 'Prankster', icon: '🤡', text: 'Swaps the colours of two neighbours when nobody is looking.',
      tick(w, x, y, c) {
        if (!chance(0.15)) return;
        const opts = neighbours(x, y).map((p) => cellAt(w, p)).filter((n) => (n.owner && n.owner !== 'you') || (!n.owner && n.tint));
        if (opts.length < 2) return;
        const a = pick(opts); const b = pick(opts.filter((n) => n !== a));
        const key = (n) => (n.owner ? 'color' : 'tint');
        const ca = a[key(a)]; a[key(a)] = b[key(b)]; b[key(b)] = ca;
        if (a.owner && b.owner && chance(0.3)) w.say(`🤡 ${name(c)} swapped ${name(a)}'s and ${name(b)}'s colours. Hehe.`);
      } },
    bard: { name: 'Bard', icon: '🎻', text: 'Sings a song every 12 days and inspires the neighbours (+1 power each).',
      tick(w, x, y, c) {
        if (w.day % 12) return;
        for (const n of ownedAround(w, x, y)) addPower(n, 1);
        for (const p of emptyAround(w, x, y)) tint(cellAt(w, p), c.color);
        w.say(`🎻 ${name(c)} sings: “${pick(SONGS)}”`);
      } },
    wizard: { name: 'Wizard', icon: '🧙', text: 'Casts random spells on nearby land: lakes, forests, mountains appear and vanish.',
      tick(w, x, y, c) {
        if (!chance(0.05)) return;
        const opts = emptyAround(w, x, y).filter((p) => cellAt(w, p).terrain !== 'ice'); if (!opts.length) return;
        const n = cellAt(w, pick(opts)); const was = n.terrain;
        n.terrain = pick(['plains', 'forest', 'water', 'mountain'].filter((t) => t !== was));
        if (chance(0.25)) w.say(`🧙 ${name(c)} turned some ${TERRAIN[was].name.toLowerCase()} into ${TERRAIN[n.terrain].name.toLowerCase()}. Abracadabra!`);
      } },
    rabbit: { name: 'Rabbit', icon: '🐇', text: 'Saves up power and has babies in free cells next door. Lots of babies.',
      tick(w, x, y, c) {
        addPower(c, 0.6);
        if (c.power < 20) return;
        const free = freeAround(w, x, y); if (!free.length || w.owned > 220) return;
        const [nx, ny] = pick(free);
        const base = c.owner === 'you' ? 'Your bunny' : c.owner.replace(/ Jr\.$/, '');
        Object.assign(w.cells[ny][nx], { owner: `${base} Jr.`, color: c.color, rule: (w.counts.rabbit || 0) < 10 ? 'rabbit' : 'grow', power: 1, mem: null, tint: null, tintPower: 0 });
        w.counts.rabbit = (w.counts.rabbit || 0) + 1;
        addPower(c, -20);
        if (chance(0.3)) w.say(`🐇 ${name(c)} had a baby. Again.`);
      } },
    taxman: { name: 'Tax Office', icon: '🧾', text: 'Collects a tiny tax from owned neighbours, then throws a big party and pays it all back with interest.',
      tick(w, x, y, c) {
        const m = mem(c); m.chest = m.chest || 0;
        for (const n of ownedAround(w, x, y)) { const t = Math.min(0.15, n.power); addPower(n, -t); m.chest += t; }
        if (w.day % 30 || m.chest < 1) return;
        const owned = ownedAround(w, x, y);
        if (owned.length) { const share = (m.chest * 1.5) / owned.length; for (const n of owned) addPower(n, share); }
        w.say(`🧾 ${name(c)} threw a tax party and paid out ${Math.round(m.chest * 1.5)} power!`); m.chest = 0;
      } },
    dragon: { name: 'Dragon', icon: '🐉', text: 'Burns forests and tints around its lair and hoards the power.',
      tick(w, x, y, c) {
        if (!chance(0.15)) return;
        const p = pick(neighbours(x, y)); const n = cellAt(w, p);
        if (n.owner) return;
        if (n.terrain === 'forest') { n.terrain = 'plains'; addPower(c, 2); tint(n, '#ff7a1a', 3); if (chance(0.15)) w.say(`🐉 ${name(c)} torched a forest. Rawr.`); }
        else if (n.tint && n.tint !== '#ff7a1a') { n.tint = '#ff7a1a'; addPower(c, 1); }
      } },
    solar: { name: 'Sunflower', icon: '🌻', text: 'Charges up in daylight, glows golden at night (days run in 20-tick cycles).',
      tick(w, x, y, c) {
        if (w.day % 20 < 10) addPower(c, 1);
        else for (const p of emptyAround(w, x, y)) if (chance(0.3)) tint(cellAt(w, p), '#facc15');
      } },
    mirror: { name: 'Mirror', icon: '🪞', text: 'Copies the tint on one side to the opposite side. Makes symmetric patterns.',
      tick(w, x, y, c) {
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
          if (!inside(x + dx, y + dy) || !inside(x - dx, y - dy)) continue;
          const a = w.cells[y + dy][x + dx], b = w.cells[y - dy][x - dx];
          if (a.owner || b.owner) continue;
          if (a.tint && !b.tint) { b.tint = a.tint; b.tintPower = a.tintPower; } else if (b.tint && !a.tint) { a.tint = b.tint; a.tintPower = b.tintPower; }
        }
        if (chance(0.05)) { const e = emptyAround(w, x, y); if (e.length) tint(cellAt(w, pick(e)), c.color, 2); }
      } },
    life: { name: 'Game of Life', icon: '🧬', text: 'Runs Conway\'s Game of Life on the tints around it: blinkers, gliders, chaos.',
      tick(w, x, y, c) {
        if (w.day % 2) return;
        const lit = (tx, ty) => inside(tx, ty) && (w.cells[ty][tx].owner || w.cells[ty][tx].tint);
        const next = [];
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const tx = x + dx, ty = y + dy; if (!inside(tx, ty) || w.cells[ty][tx].owner) continue;
          let k = 0; for (const [nx, ny] of neighbours(tx, ty)) if (lit(nx, ny)) k++;
          const on = !!w.cells[ty][tx].tint;
          next.push([w.cells[ty][tx], on ? k === 2 || k === 3 : k === 3]);
        }
        for (const [n, on] of next) { if (on && !n.tint) tint(n, c.color, 3); else if (!on && n.tint) { n.tint = null; n.tintPower = 0; } }
      } },
    rebel: { name: 'Rebel', icon: '✊', text: 'Fights the power: takes a bit from every neighbour stronger than itself.',
      tick(w, x, y, c) {
        for (const n of ownedAround(w, x, y)) if (n.power > c.power + 1) { addPower(n, -0.5); addPower(c, 0.5); if (chance(0.01)) w.say(`✊ ${name(c)} rises up against ${name(n)}!`); }
      } },
    tourist: { name: 'Tourist', icon: '🧳', text: 'Goes on holiday every 15 days: teleports somewhere random and paints the town.',
      tick(w, x, y, c) {
        if (w.day % 15) { if (chance(0.2)) { const e = freeAround(w, x, y); if (e.length) tint(cellAt(w, pick(e)), c.color); } return; }
        for (let i = 0; i < 25; i++) {
          const nx = Math.floor(Math.random() * SIZE), ny = Math.floor(Math.random() * SIZE);
          if (isFree(w.cells[ny][nx])) { move(w, x, y, nx, ny); w.say(`🧳 ${name(w.cells[ny][nx])} is on holiday at ${nx},${ny}.`); return; }
        }
      } },
    dice: { name: 'Dice', icon: '🎲', text: 'Rolls a die every day and plays a random rule from the whole library.',
      tick(w, x, y, c) {
        const r = pick(Object.keys(RULES).filter((k) => k !== 'dice' && k !== 'mimic'));
        mem(c).as = r; RULES[r].tick(w, x, y, c);
      } },
    frost: { name: 'Frost', icon: '❄️', text: 'Freezes nearby water into ice you can stand on. It melts later. Whoever stands on it then… sinks.',
      tick(w, x, y, c) {
        if (!chance(0.12)) return;
        const water = neighbours(x, y).filter((p) => cellAt(w, p).terrain === 'water');
        if (!water.length) return;
        const n = cellAt(w, pick(water)); n.terrain = 'ice'; n.melt = 40 + Math.floor(Math.random() * 60);
      } },
  };

  const SONGS = ['Oh grid of mine, so square, so fine', 'Power to the pixels!', 'Forty-eight by forty-eight, we will never separate',
    'Tint me softly', 'Here comes the sun (in ten days)', 'Neighbours, neighbours, everywhere', 'I would walk 500 cells'];

  // The first 25 settlers, one funky rule each. `near` places them next to the terrain their rule needs.
  const SETTLERS = [
    { name: 'Ada', rule: 'disco', color: '#f472b6' },
    { name: 'Bo', rule: 'gardener', color: '#4ade80', near: 'plains' },
    { name: 'Cyd', rule: 'wanderer', color: '#fdba74' },
    { name: 'Dee', rule: 'vampire', color: '#e11d48' },
    { name: 'Eli', rule: 'robin', color: '#22c55e' },
    { name: 'Fen', rule: 'beaver', color: '#b45309', near: 'water' },
    { name: 'Gus', rule: 'volcano', color: '#ff5a1f', near: 'mountain' },
    { name: 'Hal', rule: 'mimic', color: '#a3e635' },
    { name: 'Ivy', rule: 'graffiti', color: '#c084fc' },
    { name: 'Jo', rule: 'blackhole', color: '#6366f1' },
    { name: 'Kit', rule: 'cat', color: '#fb923c' },
    { name: 'Lu', rule: 'lighthouse', color: '#fef08a', near: 'water' },
    { name: 'Mo', rule: 'prankster', color: '#f43f5e' },
    { name: 'Nia', rule: 'bard', color: '#38bdf8' },
    { name: 'Oz', rule: 'wizard', color: '#8b5cf6' },
    { name: 'Pip', rule: 'rabbit', color: '#fbcfe8', near: 'forest' },
    { name: 'Quin', rule: 'taxman', color: '#94a3b8' },
    { name: 'Rex', rule: 'dragon', color: '#dc2626', near: 'forest' },
    { name: 'Sol', rule: 'solar', color: '#facc15' },
    { name: 'Tam', rule: 'mirror', color: '#e2e8f0' },
    { name: 'Uma', rule: 'life', color: '#34d399' },
    { name: 'Vic', rule: 'rebel', color: '#ef4444' },
    { name: 'Wes', rule: 'tourist', color: '#2dd4bf' },
    { name: 'Xan', rule: 'dice', color: '#ffffff' },
    { name: 'Yuki', rule: 'frost', color: '#bae6fd', near: 'water' },
  ];

  const w = { day: 0, cells: [], you: null, news: [], counts: {}, owned: 0 };
  w.say = (msg) => { w.news.unshift({ day: w.day, msg }); if (w.news.length > 8) w.news.length = 8; };

  function generate() {
    const r = rng(20261202);
    // Rough terrain: a few blobs of water and mountains on plains with forests.
    w.cells = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({ terrain: 'plains', owner: null, color: null, rule: null, power: 0, tint: null, tintPower: 0, mem: null })));
    const blob = (terrain, count, radius) => {
      for (let i = 0; i < count; i++) {
        const cx = r() * SIZE, cy = r() * SIZE, rad = radius * (0.6 + r() * 0.8);
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (Math.hypot(x - cx, y - cy) < rad + r() * 1.5) w.cells[y][x].terrain = terrain;
      }
    };
    blob('forest', 10, 4); blob('water', 4, 5); blob('mountain', 5, 2.5);
    // The first 25 settlers, spread out so every neighbourhood has a character.
    const taken = [];
    for (const s of SETTLERS) {
      for (let tries = 0; tries < 400; tries++) {
        const x = Math.floor(r() * SIZE), y = Math.floor(r() * SIZE), c = w.cells[y][x];
        if (!isFree(c)) continue;
        if (tries < 300 && taken.some(([tx, ty]) => Math.abs(tx - x) + Math.abs(ty - y) < 6)) continue;
        if (tries < 300 && s.near && !neighbours(x, y).some((p) => cellAt(w, p).terrain === s.near)) continue;
        Object.assign(c, { owner: s.name, color: s.color, rule: s.rule, power: 1 });
        taken.push([x, y]); break;
      }
    }
    w.day = 0; w.you = null; w.news = [];
    w.say('🌍 A new world. 25 settlers arrived, each with a strange habit.');
  }

  function tick() {
    w.day++;
    // Snapshot the settlers first, so a cell that moves or is born this tick does not run twice.
    const list = []; const counts = {};
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const c = w.cells[y][x];
      if (c.melt && --c.melt <= 0) { // ice melts back into water; whoever stands there sinks
        c.melt = 0; c.terrain = 'water';
        if (c.owner) {
          w.say(`🧊 The ice under ${name(c)} melted. Splash!`);
          if (c.owner === 'you') w.you = null;
          Object.assign(c, { owner: null, color: null, rule: null, power: 0, mem: null });
        }
      }
      if (c.owner && c.rule && RULES[c.rule]) { list.push([x, y, c]); counts[c.rule] = (counts[c.rule] || 0) + 1; }
    }
    w.counts = counts; w.owned = list.length;
    for (const [x, y, c] of list) if (w.cells[y][x] === c && c.owner && RULES[c.rule]) RULES[c.rule].tick(w, x, y, c);
  }

  function claim(x, y, color, rule) {
    const c = w.cells[y][x];
    if (!TERRAIN[c.terrain].walkable || (c.owner && c.owner !== 'you')) return false;
    if (w.you) { const o = w.cells[w.you[1]][w.you[0]]; Object.assign(o, { owner: null, color: null, rule: null, power: 0, mem: null }); }
    Object.assign(c, { owner: 'you', color, rule, power: 1, mem: null, tint: null, tintPower: 0 });
    w.you = [x, y];
    return true;
  }

  function save() { try { localStorage.setItem(KEY, JSON.stringify({ day: w.day, cells: w.cells, you: w.you, news: w.news })); } catch { /* full or private */ } }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d && d.cells && d.cells.length === SIZE) { Object.assign(w, d); w.news ||= []; return true; }
    } catch { /* corrupt */ }
    generate();
    // Migrate from v1: start the new world, but keep the visitor's cell (place, colour and rule) when it still fits.
    for (const k of OLD_KEYS) {
      try {
        const d = JSON.parse(localStorage.getItem(k) || 'null');
        if (d && d.you && d.cells) {
          const [x, y] = d.you, old = d.cells[y] && d.cells[y][x];
          if (old && old.owner === 'you' && inside(x, y) && isFree(w.cells[y][x])) { claim(x, y, old.color || '#ff7268', RULES[old.rule] ? old.rule : 'spread'); w.say('👋 Welcome back! Your cell moved into the new world.'); }
        }
        localStorage.removeItem(k);
      } catch { /* ignore */ }
    }
    save();
    return false;
  }
  function reset() { generate(); save(); }

  return { SIZE, TERRAIN, RULES, SETTLERS, state: w, neighbours, inside, tick, claim, save, load, reset };
})();
