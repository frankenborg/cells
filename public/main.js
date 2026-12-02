// Crowd Grid: drawing, input, side panel and the tick loop.
(() => {
  const canvas = document.getElementById('grid');
  const ctx = canvas.getContext('2d');
  const panel = document.getElementById('panel');
  const news = document.getElementById('news');
  const roster = document.getElementById('roster');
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
    const s = canvas.width / SIZE; const icons = [];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const c = w.cells[y][x];
      ctx.fillStyle = TERRAIN[c.terrain].color;
      ctx.fillRect(x * s, y * s, s, s);
      if (!c.owner && c.tint) { ctx.globalAlpha = 0.12 * c.tintPower; ctx.fillStyle = c.tint; ctx.fillRect(x * s, y * s, s, s); ctx.globalAlpha = 1; }
      if (c.owner) {
        ctx.fillStyle = c.color;
        const pad = s * 0.12; ctx.fillRect(x * s + pad, y * s + pad, s - pad * 2, s - pad * 2);
        if (c.owner === 'you') { ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, s * 0.12); ctx.strokeRect(x * s + 1, y * s + 1, s - 2, s - 2); }
        if (s >= 12 && RULES[c.rule]) icons.push([x, y, RULES[c.rule].icon]);
      }
    }
    if (icons.length) {
      ctx.font = `${Math.floor(s * 0.62)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [x, y, icon] of icons) ctx.fillText(icon, x * s + s / 2, y * s + s / 2 + 1);
    }
    if (selected) { ctx.strokeStyle = '#FFB06D'; ctx.lineWidth = 2; ctx.strokeRect(selected[0] * s, selected[1] * s, s, s); }
    document.getElementById('day').textContent = w.day;
    let owned = 0; for (const row of w.cells) for (const c of row) if (c.owner) owned++;
    document.getElementById('pop').textContent = `${owned} cells settled`;
    drawNews();
  }

  let lastNews = '';
  function drawNews() {
    const html = w.news.map((n) => `<li><span class="muted">day ${n.day}</span> ${esc(n.msg)}</li>`).join('');
    if (html !== lastNews) { news.innerHTML = html || '<li class="muted">Nothing happened yet.</li>'; lastNews = html; }
  }

  // Where is each of the first 25 settlers right now? (Nomads and tourists move around.)
  function findSettler(nm) { for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (w.cells[y][x].owner === nm) return [x, y]; return null; }
  function renderRoster() {
    roster.innerHTML = World.SETTLERS.map((st) => `<button type="button" data-n="${esc(st.name)}" title="${esc(RULES[st.rule].name)}: ${esc(RULES[st.rule].text)}"><span>${RULES[st.rule].icon}</span>${esc(st.name)}</button>`).join('');
    roster.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const at = findSettler(b.dataset.n);
      if (!at) { b.classList.add('gone'); b.title = `${b.dataset.n} is gone…`; return; }
      selected = at; draw(); renderPanel();
    };
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const ruleLabel = (c) => { const r = RULES[c.rule]; if (!r) return '—'; const as = c.mem && c.mem.as && RULES[c.mem.as]; return `${r.icon} ${esc(r.name)}${as ? ` <span class="muted">(today: ${as.icon} ${esc(as.name)})</span>` : ''}`; };
  function renderPanel() {
    const ruleOpts = (cur) => Object.entries(RULES).map(([id, r]) => `<option value="${id}" ${cur === id ? 'selected' : ''}>${r.icon} ${esc(r.name)} — ${esc(r.text)}</option>`).join('');
    const legend = `<div class="legend">${Object.values(TERRAIN).map((t) => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('')}</div>`;
    if (!selected) {
      const you = w.you && w.cells[w.you[1]][w.you[0]];
      panel.innerHTML = you
        ? `<h2>Your cell</h2><p>Rule: <b>${ruleLabel(you)}</b> · power ${Math.floor(you.power)}</p><p class="muted">Tap another free cell to move, or tap yours to change its rule.</p>${legend}<button class="line" id="reset" type="button">Reset the world</button>`
        : `<h2>Claim your cell</h2><p class="muted">Tap any free plains or forest cell. You get one cell; give it a rule and watch what it does to its neighbours.</p>${legend}`;
      const r = document.getElementById('reset'); if (r) r.onclick = () => { if (confirm('Start a new world? Your cell will be gone.')) { World.reset(); draw(); renderPanel(); } };
      return;
    }
    const [x, y] = selected; const c = w.cells[y][x]; const t = TERRAIN[c.terrain];
    if (c.owner && c.owner !== 'you') { panel.innerHTML = `<h2>${esc(RULES[c.rule]?.icon || '')} ${esc(c.owner)}'s cell</h2><p>Rule: <b>${ruleLabel(c)}</b> · power ${Math.floor(c.power)}</p><p>${esc(RULES[c.rule]?.text || '')}</p><p class="muted">${esc(t.name)} at ${x},${y}</p>`; return; }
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
  resize(); renderPanel(); renderRoster();
})();
