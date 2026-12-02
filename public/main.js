// Crowd Grid: drawing, input, side panel and the tick loop.
(() => {
  const canvas = document.getElementById('grid');
  const ctx = canvas.getContext('2d');
  const panel = document.getElementById('panel');
  const { SIZE, TERRAIN, RULES } = World;
  const w = World.state;
  let selected = null;

  World.load();

  function resize() {
    const px = Math.min(canvas.clientWidth, 900) * (window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.floor(px / SIZE) * SIZE || SIZE * 10;
    draw();
  }

  function draw() {
    const s = canvas.width / SIZE;
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const c = w.cells[y][x];
      ctx.fillStyle = TERRAIN[c.terrain].color;
      ctx.fillRect(x * s, y * s, s, s);
      if (!c.owner && c.tint) { ctx.globalAlpha = 0.12 * c.tintPower; ctx.fillStyle = c.tint; ctx.fillRect(x * s, y * s, s, s); ctx.globalAlpha = 1; }
      if (c.owner) {
        ctx.fillStyle = c.color;
        const pad = s * 0.12; ctx.fillRect(x * s + pad, y * s + pad, s - pad * 2, s - pad * 2);
        if (c.owner === 'you') { ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, s * 0.12); ctx.strokeRect(x * s + 1, y * s + 1, s - 2, s - 2); }
      }
    }
    if (selected) { ctx.strokeStyle = '#FFB06D'; ctx.lineWidth = 2; ctx.strokeRect(selected[0] * s, selected[1] * s, s, s); }
    document.getElementById('day').textContent = w.day;
    let owned = 0; for (const row of w.cells) for (const c of row) if (c.owner) owned++;
    document.getElementById('pop').textContent = `${owned} cells settled`;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function renderPanel() {
    const ruleOpts = (cur) => Object.entries(RULES).map(([id, r]) => `<option value="${id}" ${cur === id ? 'selected' : ''}>${esc(r.name)} — ${esc(r.text)}</option>`).join('');
    const legend = `<div class="legend">${Object.values(TERRAIN).map((t) => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('')}</div>`;
    if (!selected) {
      const you = w.you && w.cells[w.you[1]][w.you[0]];
      panel.innerHTML = you
        ? `<h2>Your cell</h2><p>Rule: <b>${esc(RULES[you.rule]?.name || '—')}</b> · power ${Math.floor(you.power)}</p><p class="muted">Tap another free cell to move, or tap yours to change its rule.</p>${legend}<button class="line" id="reset" type="button">Reset the world</button>`
        : `<h2>Claim your cell</h2><p class="muted">Tap any free plains or forest cell. You get one cell; give it a rule and watch what it does to its neighbours.</p>${legend}`;
      const r = document.getElementById('reset'); if (r) r.onclick = () => { if (confirm('Start a new world? Your cell will be gone.')) { World.reset(); draw(); renderPanel(); } };
      return;
    }
    const [x, y] = selected; const c = w.cells[y][x]; const t = TERRAIN[c.terrain];
    if (c.owner && c.owner !== 'you') { panel.innerHTML = `<h2>${esc(c.owner)}'s cell</h2><p>Rule: <b>${esc(RULES[c.rule]?.name || '—')}</b> · power ${Math.floor(c.power)}</p><p class="muted">${esc(t.name)} at ${x},${y}</p>`; return; }
    if (!t.walkable) { panel.innerHTML = `<h2>${esc(t.name)}</h2><p class="muted">Nobody can settle here (yet).</p>`; return; }
    const mine = c.owner === 'you';
    panel.innerHTML = `<h2>${mine ? 'Your cell' : 'Free ' + esc(t.name.toLowerCase())}</h2><p class="muted">${x},${y}</p>
      <label for="col">Colour</label><input id="col" type="color" value="${mine ? c.color : '#ff7268'}">
      <label for="rule">Rule</label><select id="rule">${ruleOpts(mine ? c.rule : 'spread')}</select>
      <button id="claim" type="button">${mine ? 'Update my cell' : w.you ? 'Move here' : 'Claim this cell'}</button>`;
    document.getElementById('claim').onclick = () => {
      if (World.claim(x, y, document.getElementById('col').value, document.getElementById('rule').value)) { World.save(); selected = null; draw(); renderPanel(); }
    };
  }

  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * SIZE), y = Math.floor(((e.clientY - r.top) / r.height) * SIZE);
    if (!World.inside(x, y)) return;
    selected = selected && selected[0] === x && selected[1] === y ? null : [x, y];
    draw(); renderPanel();
  });

  setInterval(() => { World.tick(); draw(); if (w.day % 10 === 0) World.save(); }, 1000);
  addEventListener('resize', resize);
  resize(); renderPanel();
})();
