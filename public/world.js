// Crowd Grid: the world model, the rule library and the simulation. No drawing here (see main.js).
//
// The world is a square of cells that grows one cell at a time, in "growing squares":
// cells 1–25 fill a 5×5 square; cell 26 starts the next shell at row 1, col 6, then goes down column 6 to row 5,
// then fills the new row 6 from col 1 to col 6 (cell 36). Cell 37 is row 1, col 7, and so on.
// Cells are stored in that order in `cells[]`, so a cell's place follows from its index and there are never gaps.
const World = (() => {
  const KEY = 'crowdgrid.world.v3';
  const OLD_KEYS = ['crowdgrid.world.v2', 'crowdgrid.world.v1'];
  const MAX_SIMULATED = 100; // newcomers and rabbit babies stop at 10×10; real visitors can always join

  const TERRAIN = {
    plains:   { name: 'Plains',   color: '#2c3a24' },
    forest:   { name: 'Forest',   color: '#1d3020' },
    water:    { name: 'Water',    color: '#163a5c' },
    mountain: { name: 'Mountain', color: '#3a3a40' },
    ice:      { name: 'Ice',      color: '#4f7f99' },
  };

  // ───── growing-square geometry (0-based index ↔ 0-based col x / row y) ─────
  function pos(k) {
    const n = Math.floor(Math.sqrt(k)) + 1, m = (n - 1) * (n - 1), o = k - m; // n = side of the shell k is in
    return o < n - 1 ? [n - 1, o] : [o - (n - 1), n - 1];
  }
  function index(x, y) {
    if (x < 0 || y < 0) return -1;
    const n = Math.max(x, y) + 1, m = (n - 1) * (n - 1);
    return x === n - 1 && y < n - 1 ? m + y : m + (n - 1) + x;
  }
  const sideFor = (count) => Math.max(1, Math.ceil(Math.sqrt(count)));

  // Deterministic terrain for every slot, so every visitor sees the same world.
  function terrainAt(k) {
    let h = (k + 1) * 2654435761 >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
    const r = (h >>> 0) / 4294967296;
    return r < 0.5 ? 'plains' : r < 0.75 ? 'forest' : r < 0.9 ? 'water' : 'mountain';
  }

  const w = { day: 0, cells: [], you: null, news: [], counts: {}, nextArrival: 25, nextId: 0 };
  w.say = (msg) => { w.news.unshift({ day: w.day, msg }); if (w.news.length > 8) w.news.length = 8; };

  function neighbours(k) { // indexes of the existing cells around cell k (up to 8)
    const [x, y] = pos(k), out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const i = index(x + dx, y + dy);
      if (i >= 0 && i < w.cells.length) out.push(i);
    }
    return out;
  }
  const at = (x, y) => { const i = index(x, y); return i >= 0 && i < w.cells.length ? w.cells[i] : null; };
  const place = (k) => { const [x, y] = pos(k); return `row ${y + 1}, col ${x + 1}`; };

  // ───── helpers shared by the rules ─────
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const chance = (p) => Math.random() < p;
  const addPower = (c, n) => { c.power = Math.max(0, Math.min(99, c.power + n)); };
  const around = (k) => neighbours(k).map((i) => w.cells[i]);
  // Tints are a cell's "influence" glow. They show around the settler and never on a cell of the same colour.
  function tint(c, color, by = 1) { if (!c || c.color === color) return; if (c.tint !== color) { c.tint = color; c.tintPower = 0; } c.tintPower = Math.min(5, (c.tintPower || 0) + by); }
  const untint = (c) => { c.tint = null; c.tintPower = 0; };
  function hsl(h, s = 85, l = 62) { // hsl → #rrggbb (the colour input needs hex)
    s /= 100; l /= 100; const kk = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(kk(n) - 3, 9 - kk(n), 1)))).toString(16).padStart(2, '0');
    return `#${f(0)}${f(8)}${f(4)}`;
  }
  const SETTLER = ['id', 'owner', 'color', 'rule', 'power', 'mem'];
  function swap(i, j) { // two settlers trade places (the terrain and tints stay where they are)
    const a = w.cells[i], b = w.cells[j];
    for (const f of SETTLER) [a[f], b[f]] = [b[f], a[f]];
    if (w.you === i) w.you = j; else if (w.you === j) w.you = i;
  }
  const mem = (c) => (c.mem ||= {});
  const name = (c) => (c.owner === 'you' ? 'You' : c.owner);
  function add(owner, color, rule) { // appends a cell at the next slot of the growing square
    const k = w.cells.length;
    w.nextId = (w.nextId || 0) + 1;
    w.cells.push({ terrain: terrainAt(k), id: w.nextId, owner, color, rule, power: 1, tint: null, tintPower: 0, mem: null, melt: 0 });
    return k;
  }

  // Rule library. Each rule runs once per tick for every cell: tick(world, k, cell) where k is the cell's index.
  // { id: { name, icon, text, tick } }. Add new rules here.
  const RULES = {
    // ── the four originals ──
    spread: { name: 'Spread', icon: '🌱', text: 'Tints a random neighbour with your colour.',
      tick(_w, k, c) { if (chance(0.35)) tint(pick(around(k)), c.color); } },
    grow: { name: 'Grow', icon: '🌳', text: 'Gains power each tick, faster next to forest.',
      tick(_w, k, c) { addPower(c, 1 + around(k).filter((n) => n.terrain === 'forest').length * 0.5); } },
    fortify: { name: 'Fortify', icon: '🛡️', text: 'Clears foreign tints from your neighbours.',
      tick(_w, k, c) { for (const n of around(k)) if (n.tint && n.tint !== c.color) { n.tintPower--; if (n.tintPower <= 0) untint(n); } } },
    trade: { name: 'Trade', icon: '🤝', text: 'Shares power with your neighbours: everyone grows a little.',
      tick(_w, k, c) { for (const n of around(k)) { addPower(n, 0.5); addPower(c, 0.25); } } },

    // ── the funky 25 ──
    disco: { name: 'Disco Ball', icon: '🪩', text: 'Cycles through every colour and splashes rainbow glow on the dance floor around it.',
      tick(w, k, c) {
        const m = mem(c); m.h = ((m.h || 0) + 29) % 360; c.color = hsl(m.h);
        for (const n of around(k)) if (chance(0.4)) tint(n, hsl((m.h + Math.random() * 180) % 360), 2);
        if (w.day % 40 === 0) w.say(`🪩 ${name(c)} drops the beat. Everybody dance!`);
      } },
    gardener: { name: 'Gardener', icon: '🧑‍🌾', text: 'Plants forest on neighbouring plains. Slowly greens the world.',
      tick(_w, k, c) {
        if (!chance(0.1)) return;
        const plains = around(k).filter((n) => n.terrain === 'plains');
        if (plains.length) { pick(plains).terrain = 'forest'; addPower(c, 0.5); }
      } },
    wanderer: { name: 'Nomad', icon: '🐪', text: 'Never stays put: swaps places with a neighbour every few days, leaving footprints.',
      tick(w, k, c) {
        if (w.day % 3) return;
        const color = c.color, j = pick(neighbours(k)); if (j === undefined) return;
        swap(k, j); tint(w.cells[k], color, 2);
      } },
    vampire: { name: 'Vampire', icon: '🧛', text: 'Sips a little power from every neighbour. Bleh!',
      tick(w, k, c) {
        for (const n of around(k)) { const s = Math.min(0.3, n.power); addPower(n, -s); addPower(c, s); }
        if (chance(0.01)) w.say(`🧛 ${name(c)} is looking for fresh neighbours…`);
      } },
    robin: { name: 'Robin Hood', icon: '🏹', text: 'Steals from the richest neighbour and gives it to the poorest.',
      tick(w, k, c) {
        const ns = around(k); if (ns.length < 2) return;
        ns.sort((a, b) => b.power - a.power);
        const rich = ns[0], poor = ns[ns.length - 1];
        if (rich.power - poor.power < 2) return;
        addPower(rich, -1); addPower(poor, 1);
        if (chance(0.03)) w.say(`🏹 ${name(c)} robbed ${name(rich)} to help ${name(poor)}.`);
      } },
    beaver: { name: 'Beaver', icon: '🦫', text: 'Builds dams: turns neighbouring water into dry land.',
      tick(w, k, c) {
        if (!chance(0.08)) return;
        const water = around(k).filter((n) => n.terrain === 'water'); if (!water.length) return;
        pick(water).terrain = 'plains';
        if (chance(0.2)) w.say(`🦫 ${name(c)} finished a dam. Dry feet for everyone!`);
      } },
    volcano: { name: 'Volcano', icon: '🌋', text: 'Builds up pressure, then erupts: new mountains, lava glow and burnt neighbours.',
      tick(w, k, c) {
        const m = mem(c); m.p = (m.p || 0) + 1 + Math.random();
        if (m.p < 45) return;
        m.p = 0;
        for (const n of around(k)) { if (n.terrain !== 'water' && chance(0.35)) n.terrain = 'mountain'; addPower(n, -5); }
        const [x, y] = pos(k);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) tint(at(x + dx, y + dy), '#ff5a1f', 3);
        w.say(`🌋 ${name(c)} ERUPTED at ${place(k)}!`);
      } },
    mimic: { name: 'Mimic', icon: '🦎', text: 'Copies the trick of a random neighbour, a different one every day.',
      tick(w, k, c) {
        const opts = around(k).map((n) => n.rule).filter((r) => RULES[r] && r !== 'mimic' && r !== 'dice');
        if (!opts.length) { addPower(c, 0.2); return; }
        const r = pick(opts); mem(c).as = r; RULES[r].tick(w, k, c);
      } },
    graffiti: { name: 'Graffiti', icon: '🎨', text: 'Sneaks out and tags cells up to 3 steps away with its colour.',
      tick(_w, k, c) {
        if (!chance(0.5)) return;
        const [x, y] = pos(k);
        tint(at(x + Math.floor(Math.random() * 7) - 3, y + Math.floor(Math.random() * 7) - 3), c.color, 3);
      } },
    blackhole: { name: 'Black Hole', icon: '🕳️', text: 'Sucks up every glow within 2 steps and turns it into power.',
      tick(_w, k, c) {
        const [x, y] = pos(k);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const n = (dx || dy) && at(x + dx, y + dy);
          if (n && n.tint) { n.tintPower--; if (n.tintPower <= 0) untint(n); addPower(c, 0.2); }
        }
      } },
    cat: { name: 'Cat', icon: '🐈', text: 'Naps almost all day. Wakes up only to knock a neighbour\'s power off the table.',
      tick(w, k, c) {
        if (!chance(0.06)) return;
        const ns = around(k).filter((n) => n.power > 0);
        if (ns.length) { const n = pick(ns); addPower(n, -3); if (chance(0.3)) w.say(`🐈 ${name(c)} knocked ${name(n)}'s power off the table.`); }
      } },
    lighthouse: { name: 'Lighthouse', icon: '🗼', text: 'Every 5 days sweeps a long beam of light across the world.',
      tick(w, k) {
        if (w.day % 5) return;
        const [x, y] = pos(k), [dx, dy] = pick([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]);
        for (let i = 1; i <= 8; i++) { const n = at(x + dx * i, y + dy * i); if (!n) break; tint(n, '#fff6a8', 2); }
      } },
    prankster: { name: 'Prankster', icon: '🤡', text: 'Swaps the colours of two neighbours when nobody is looking.',
      tick(w, k, c) {
        if (!chance(0.15)) return;
        const ns = around(k).filter((n) => n.owner !== 'you'); if (ns.length < 2) return;
        const a = pick(ns), b = pick(ns.filter((n) => n !== a));
        [a.color, b.color] = [b.color, a.color];
        if (chance(0.2)) w.say(`🤡 ${name(c)} swapped ${name(a)}'s and ${name(b)}'s colours. Hehe.`);
      } },
    bard: { name: 'Bard', icon: '🎻', text: 'Sings a song every 12 days and inspires the neighbours (+1 power each).',
      tick(w, k, c) {
        if (w.day % 12) return;
        for (const n of around(k)) { addPower(n, 1); tint(n, c.color); }
        w.say(`🎻 ${name(c)} sings: “${pick(SONGS)}”`);
      } },
    wizard: { name: 'Wizard', icon: '🧙', text: 'Casts random spells on nearby land: lakes, forests and mountains appear and vanish.',
      tick(w, k, c) {
        if (!chance(0.05)) return;
        const ns = around(k).filter((n) => n.terrain !== 'ice'); if (!ns.length) return;
        const n = pick(ns), was = n.terrain;
        n.terrain = pick(['plains', 'forest', 'water', 'mountain'].filter((t) => t !== was));
        if (chance(0.25)) w.say(`🧙 ${name(c)} turned ${name(n)}'s ${TERRAIN[was].name.toLowerCase()} into ${TERRAIN[n.terrain].name.toLowerCase()}. Abracadabra!`);
      } },
    rabbit: { name: 'Rabbit', icon: '🐇', text: 'Saves up power and has a baby, who joins at the edge of the world.',
      tick(w, k, c) {
        addPower(c, 0.5);
        if (c.power < 25 || w.cells.length >= MAX_SIMULATED || (w.counts.babies || 0) >= 6) return;
        const base = c.owner === 'you' ? 'Your bunny' : c.owner.replace(/ Jr\.$/, '');
        const b = add(`${base} Jr.`, c.color, 'grow');
        w.counts.babies = (w.counts.babies || 0) + 1;
        addPower(c, -25);
        w.say(`🐇 ${name(c)} had a baby. It moved in at ${place(b)}.`);
      } },
    taxman: { name: 'Tax Office', icon: '🧾', text: 'Collects a tiny tax from its neighbours, then throws a big party and pays it all back with interest.',
      tick(w, k, c) {
        const m = mem(c); m.chest = m.chest || 0;
        const ns = around(k);
        for (const n of ns) { const t = Math.min(0.15, n.power); addPower(n, -t); m.chest += t; }
        if (w.day % 30 || m.chest < 1 || !ns.length) return;
        for (const n of ns) addPower(n, (m.chest * 1.5) / ns.length);
        w.say(`🧾 ${name(c)} threw a tax party and paid out ${Math.round(m.chest * 1.5)} power!`); m.chest = 0;
      } },
    dragon: { name: 'Dragon', icon: '🐉', text: 'Burns the forests around its lair and hoards the power.',
      tick(w, k, c) {
        if (!chance(0.15)) return;
        const n = pick(around(k)); if (!n) return;
        if (n.terrain === 'forest') { n.terrain = 'plains'; addPower(c, 2); tint(n, '#ff7a1a', 3); if (chance(0.15)) w.say(`🐉 ${name(c)} torched ${name(n)}'s forest. Rawr.`); }
        else if (n.tint && n.tint !== '#ff7a1a') { tint(n, '#ff7a1a'); addPower(c, 1); }
      } },
    solar: { name: 'Sunflower', icon: '🌻', text: 'Charges up in daylight and glows golden at night (days run in 20-tick cycles).',
      tick(w, k, c) {
        if (w.day % 20 < 10) addPower(c, 1);
        else for (const n of around(k)) if (chance(0.3)) tint(n, '#facc15');
      } },
    mirror: { name: 'Mirror', icon: '🪞', text: 'Copies the glow on one side to the opposite side. Makes symmetric patterns.',
      tick(_w, k, c) {
        const [x, y] = pos(k);
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
          const a = at(x + dx, y + dy), b = at(x - dx, y - dy); if (!a || !b) continue;
          if (a.tint && !b.tint) tint(b, a.tint, a.tintPower); else if (b.tint && !a.tint) tint(a, b.tint, b.tintPower);
        }
        if (chance(0.05)) tint(pick(around(k)), c.color, 2);
      } },
    life: { name: 'Game of Life', icon: '🧬', text: 'Runs Conway\'s Game of Life on the glow around it: blinkers, gliders, chaos.',
      tick(w, k, c) {
        if (w.day % 2) return;
        const [x, y] = pos(k), next = [];
        const lit = (tx, ty) => { const n = at(tx, ty); return !!(n && n.tint); };
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const tx = x + dx, ty = y + dy, n = at(tx, ty); if (!n || n === c) continue;
          let live = 0; for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) if ((ex || ey) && lit(tx + ex, ty + ey)) live++;
          next.push([n, n.tint ? live === 2 || live === 3 : live === 3]);
        }
        for (const [n, on] of next) { if (on && !n.tint) tint(n, c.color, 3); else if (!on && n.tint) untint(n); }
      } },
    rebel: { name: 'Rebel', icon: '✊', text: 'Fights the power: takes a bit from every neighbour stronger than itself.',
      tick(w, k, c) {
        for (const n of around(k)) if (n.power > c.power + 1) { addPower(n, -0.5); addPower(c, 0.5); if (chance(0.01)) w.say(`✊ ${name(c)} rises up against ${name(n)}!`); }
      } },
    tourist: { name: 'Tourist', icon: '🧳', text: 'Goes on holiday every 15 days: swaps places with a random cell anywhere and paints the town.',
      tick(w, k, c) {
        if (w.day % 15) { if (chance(0.2)) tint(pick(around(k)), c.color); return; }
        const j = Math.floor(Math.random() * w.cells.length); if (j === k) return;
        const host = name(w.cells[j]); swap(k, j);
        w.say(`🧳 ${name(w.cells[j])} is on holiday at ${place(j)}; ${host} house-sits.`);
      } },
    dice: { name: 'Dice', icon: '🎲', text: 'Rolls a die every day and plays a random rule from the whole library.',
      tick(w, k, c) {
        const r = pick(Object.keys(RULES).filter((id) => id !== 'dice' && id !== 'mimic'));
        mem(c).as = r; RULES[r].tick(w, k, c);
      } },
    frost: { name: 'Frost', icon: '❄️', text: 'Freezes neighbouring water into ice. When it melts, whoever lives there gets soaked (−10 power).',
      tick(_w, k) {
        if (!chance(0.12)) return;
        const water = around(k).filter((n) => n.terrain === 'water'); if (!water.length) return;
        const n = pick(water); n.terrain = 'ice'; n.melt = 40 + Math.floor(Math.random() * 60);
      } },
  };

  const SONGS = ['Oh grid of mine, so square, so fine', 'Power to the pixels!', 'Five by five, we are alive', 'Tint me softly',
    'Here comes the sun (in ten days)', 'Neighbours, neighbours, everywhere', 'I would walk 500 cells', 'One more row, here we go'];

  // The first 25 cells, one funky rule each. They fill the first 5×5 square in this order.
  // `near`: the terrain their rule needs; one neighbour is made of it when the world is created.
  const SETTLERS = [
    { name: 'Ada', rule: 'disco', color: '#f472b6' },
    { name: 'Bo', rule: 'gardener', color: '#4ade80', near: 'plains' },
    { name: 'Cyd', rule: 'wanderer', color: '#fdba74' },
    { name: 'Dee', rule: 'vampire', color: '#e11d48' },
    { name: 'Eli', rule: 'robin', color: '#22c55e' },
    { name: 'Fen', rule: 'beaver', color: '#b45309', near: 'water' },
    { name: 'Gus', rule: 'volcano', color: '#ff5a1f' },
    { name: 'Hal', rule: 'mimic', color: '#a3e635' },
    { name: 'Ivy', rule: 'graffiti', color: '#c084fc' },
    { name: 'Jo', rule: 'blackhole', color: '#6366f1' },
    { name: 'Kit', rule: 'cat', color: '#fb923c' },
    { name: 'Lu', rule: 'lighthouse', color: '#fef08a' },
    { name: 'Mo', rule: 'prankster', color: '#f43f5e' },
    { name: 'Nia', rule: 'bard', color: '#38bdf8' },
    { name: 'Oz', rule: 'wizard', color: '#8b5cf6' },
    { name: 'Pip', rule: 'rabbit', color: '#fbcfe8' },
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
  // Simulated newcomers who arrive now and then, so the square keeps growing (until real multiplayer exists).
  const NEWCOMERS = ['Zed', 'Ari', 'Bea', 'Cal', 'Dot', 'Eve', 'Fay', 'Gil', 'Hana', 'Ike', 'Jun', 'Kai', 'Lia', 'Max', 'Neo', 'Oli',
    'Pia', 'Raj', 'Sam', 'Tia', 'Udo', 'Val', 'Wim', 'Xia', 'Yan', 'Zoe', 'Abe', 'Bix', 'Cleo', 'Dax', 'Edo', 'Flo'];
  const FUNKY = SETTLERS.map((s) => s.rule);

  function generate() {
    w.cells = []; w.nextId = 0; w.day = 0; w.you = null; w.news = []; w.counts = {}; w.nextArrival = 25;
    for (const s of SETTLERS) add(s.name, s.color, s.rule);
    w.cells.forEach((c, k) => { // make sure the Beaver, Frost, … have something to work with
      const s = SETTLERS[k];
      if (!s.near || around(k).some((n) => n.terrain === s.near)) return;
      const spot = pick(neighbours(k).filter((i) => !SETTLERS[i].near)); if (spot !== undefined) w.cells[spot].terrain = s.near;
    });
    w.say('🌍 A new world: 25 settlers in a 5×5 square, each with a strange habit.');
  }

  function arrive() { // a simulated newcomer joins at the next slot
    if (w.day < w.nextArrival) return;
    w.nextArrival = w.day + 60 + Math.floor(Math.random() * 60); // a newcomer every 1–2 minutes
    if (w.cells.length >= MAX_SIMULATED) return;
    const used = new Set(w.cells.map((c) => c.owner));
    const nm = NEWCOMERS.find((n) => !used.has(n)) || `Settler ${w.cells.length + 1}`;
    const rule = pick(FUNKY), k = add(nm, hsl(Math.floor(Math.random() * 360)), rule);
    w.say(`👋 ${nm} joined at ${place(k)} (${RULES[rule].icon} ${RULES[rule].name}).`);
  }

  function tick() {
    w.day++;
    let babies = 0;
    for (const c of w.cells) {
      if (c.owner && / Jr\.$/.test(c.owner)) babies++;
      if (c.melt && --c.melt <= 0) { c.melt = 0; c.terrain = 'water'; addPower(c, -10); if (chance(0.5)) w.say(`🧊 The ice under ${name(c)} melted. Splash! (−10 power)`); }
    }
    w.counts = { babies };
    // Snapshot first, so a settler that swaps places or a baby born this tick does not run twice.
    const n = w.cells.length, ran = new Set();
    for (let k = 0; k < n; k++) {
      const c = w.cells[k];
      if (ran.has(c.id) || !RULES[c.rule]) continue;
      ran.add(c.id); RULES[c.rule].tick(w, k, c);
    }
    arrive();
  }

  // The visitor always joins at the next slot of the growing square; joining again just changes colour and rule.
  function join(color, rule) {
    if (w.you !== null && w.cells[w.you]) { Object.assign(w.cells[w.you], { color, rule, mem: null }); return w.you; }
    w.you = add('you', color, rule);
    w.say(`✨ You joined at ${place(w.you)}. Welcome!`);
    return w.you;
  }

  function save() { try { localStorage.setItem(KEY, JSON.stringify({ day: w.day, cells: w.cells, you: w.you, news: w.news, nextArrival: w.nextArrival, nextId: w.nextId })); } catch { /* full or private */ } }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d && Array.isArray(d.cells) && d.cells.length >= 25) { Object.assign(w, d); w.news ||= []; w.counts = {}; return true; }
    } catch { /* corrupt */ }
    generate();
    // Migrate from the old 48×48 map: the visitor keeps their colour and rule and joins as cell 26.
    for (const key of OLD_KEYS) {
      try {
        const d = JSON.parse(localStorage.getItem(key) || 'null');
        const old = d && d.you && d.cells && d.cells[d.you[1]] && d.cells[d.you[1]][d.you[0]];
        if (old && old.owner === 'you' && w.you === null) { join(old.color || '#ff7268', RULES[old.rule] ? old.rule : 'spread'); w.say('👋 Welcome back! The world is now a growing square; your cell moved in.'); }
        localStorage.removeItem(key);
      } catch { /* ignore */ }
    }
    save();
    return false;
  }
  function reset() { generate(); save(); }

  return { TERRAIN, RULES, SETTLERS, state: w, pos, index, sideFor, neighbours, place, tick, join, save, load, reset };
})();
