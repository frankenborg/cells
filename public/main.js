// Crowd Grid: drawing, input, side panel and the tick loop.
(() => {
  const canvas = document.getElementById('grid');
  const ctx = canvas.getContext('2d');
  const panel = document.getElementById('panel');
  const news = document.getElementById('news');
  const roster = document.getElementById('roster');
  const { TERRAIN, RULES } = World;
  const w = World.state;
  let selected = null; // index of the selected cell, or 'next' for the empty slot where the visitor would join
  let side = 0;

  World.load();

  // The board always shows the next empty slot, so a full 5×5 square is drawn as 6×6 with the new shell waiting.
  const boardSide = () => World.sideFor(w.cells.length + (w.you === null ? 1 : 0));

  function resize() {
    side = boardSide();
    const px = Math.min(canvas.clientWidth || 600, 900) * (window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.max(side * 8, Math.floor(px / side) * side);
    draw();
  }

  function draw() {
    if (boardSide() !== side) { resize(); return; }
    const s = canvas.width / side, gap = Math.max(1, s * 0.04), icons = [];
    ctx.fillStyle = '#0d0f13'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let k = 0; k < side * side; k++) {
      const [x, y] = World.pos(k), px = x * s + gap / 2, py = y * s + gap / 2, sz = s - gap, c = w.cells[k];
      if (!c) { // empty slot of the newest shell
        const next = k === w.cells.length && w.you === null;
        ctx.strokeStyle = next ? '#FFB06D' : '#23262d'; ctx.lineWidth = Math.max(1, s * (next ? 0.06 : 0.03));
        ctx.setLineDash(next ? [] : [s * 0.12, s * 0.1]); ctx.strokeRect(px + ctx.lineWidth / 2, py + ctx.lineWidth / 2, sz - ctx.lineWidth, sz - ctx.lineWidth); ctx.setLineDash([]);
        if (next) icons.push([x, y, '＋', '#FFB06D']);
        continue;
      }
      ctx.fillStyle = TERRAIN[c.terrain].color; ctx.fillRect(px, py, sz, sz);
      if (c.tint) { ctx.globalAlpha = 0.14 * c.tintPower; ctx.fillStyle = c.tint; ctx.fillRect(px, py, sz, sz); ctx.globalAlpha = 1; }
      const pad = s * 0.18; ctx.fillStyle = c.color; ctx.fillRect(x * s + pad, y * s + pad, s - pad * 2, s - pad * 2);
      if (c.owner === 'you') { ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, s * 0.06); ctx.strokeRect(px + 1, py + 1, sz - 2, sz - 2); }
      if (RULES[c.rule]) icons.push([x, y, RULES[c.rule].icon]);
    }
    if (s >= 14) {
      ctx.font = `${Math.floor(s * 0.4)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [x, y, icon, col] of icons) { ctx.fillStyle = col || '#fff'; ctx.fillText(icon, x * s + s / 2, y * s + s / 2 + 1); }
    }
    const sel = selected === 'next' ? w.cells.length : selected;
    if (sel !== null && sel < side * side) { const [x, y] = World.pos(sel); ctx.strokeStyle = '#FFB06D'; ctx.lineWidth = Math.max(2, s * 0.05); ctx.strokeRect(x * s + 1, y * s + 1, s - 2, s - 2); }
    document.getElementById('day').textContent = w.day;
    const n = w.cells.length, sq = World.sideFor(n);
    document.getElementById('pop').textContent = `${n} cells · ${sq}×${sq}`;
    drawNews();
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  let lastNews = '';
  function drawNews() {
    const html = w.news.map((n) => `<li><span class="muted">day ${n.day}</span> ${esc(n.msg)}</li>`).join('');
    if (html !== lastNews) { news.innerHTML = html || '<li class="muted">Nothing happened yet.</li>'; lastNews = html; }
  }

  function renderRoster() {
    roster.innerHTML = World.SETTLERS.map((st) => `<button type="button" data-n="${esc(st.name)}" title="${esc(RULES[st.rule].name)}: ${esc(RULES[st.rule].text)}"><span>${RULES[st.rule].icon}</span>${esc(st.name)}</button>`).join('');
    roster.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = w.cells.findIndex((c) => c.owner === b.dataset.n); // Nomads and tourists move around
      if (k >= 0) { selected = k; draw(); renderPanel(); }
    };
  }

  const ruleLabel = (c) => { const r = RULES[c.rule]; if (!r) return '—'; const as = c.mem && c.mem.as && RULES[c.mem.as]; return `${r.icon} ${esc(r.name)}${as ? ` <span class="muted">(today: ${as.icon} ${esc(as.name)})</span>` : ''}`; };
  const ruleOpts = (cur) => Object.entries(RULES).map(([id, r]) => `<option value="${id}" ${cur === id ? 'selected' : ''}>${r.icon} ${esc(r.name)} — ${esc(r.text)}</option>`).join('');
  const legend = `<div class="legend">${Object.values(TERRAIN).map((t) => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('')}</div>`;
  const resetBtn = '<button class="line" id="reset" type="button">Reset the world</button>';

  function form(c) {
    const mine = !!c;
    return `<label for="col">Colour</label><input id="col" type="color" value="${mine ? c.color : '#ff7268'}">
      <label for="rule">Rule</label><select id="rule">${ruleOpts(mine ? c.rule : 'spread')}</select>
      <button id="claim" type="button">${mine ? 'Update my cell' : 'Join the grid'}</button>`;
  }

  function renderPanel() {
    let html;
    const next = World.place(w.cells.length);
    if (selected === null) {
      const you = w.you !== null && w.cells[w.you];
      html = you
        ? `<h2>Your cell</h2><p>${ruleLabel(you)} · power ${Math.floor(you.power)}</p><p class="muted">${World.place(w.you)}. Tap it to change its colour or rule.</p>${legend}${resetBtn}`
        : `<h2>Join the grid</h2><p class="muted">The world grows in squares: 25 cells make a 5×5, then each new cell starts the next ring. Your cell will be <b>${next}</b> (the glowing ＋).</p>${form(null)}${legend}`;
    } else if (selected === 'next') {
      html = `<h2>The next cell</h2><p class="muted">${next}. Pick a colour and a rule.</p>${form(null)}`;
    } else {
      const c = w.cells[selected], r = RULES[c.rule];
      html = c.owner === 'you'
        ? `<h2>Your cell</h2><p class="muted">${World.place(selected)} · ${esc(TERRAIN[c.terrain].name)} · power ${Math.floor(c.power)}</p>${form(c)}`
        : `<h2>${r ? r.icon : ''} ${esc(c.owner)}</h2><p>${ruleLabel(c)} · power ${Math.floor(c.power)}</p><p>${esc(r ? r.text : '')}</p><p class="muted">Cell ${selected + 1} · ${World.place(selected)} · ${esc(TERRAIN[c.terrain].name)}</p>`;
    }
    panel.innerHTML = html;
    const claim = document.getElementById('claim');
    if (claim) claim.onclick = () => { World.join(document.getElementById('col').value, document.getElementById('rule').value); World.save(); selected = null; draw(); renderPanel(); };
    const reset = document.getElementById('reset');
    if (reset) reset.onclick = () => { if (confirm('Start a new world? Your cell will be gone.')) { World.reset(); selected = null; draw(); renderPanel(); } };
  }

  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * side), y = Math.floor(((e.clientY - r.top) / r.height) * side);
    const k = World.index(x, y);
    let pickd = null;
    if (k >= 0 && k < w.cells.length) pickd = k;
    else if (k === w.cells.length && w.you === null) pickd = 'next';
    selected = pickd === selected ? null : pickd;
    draw(); renderPanel();
  });

  setInterval(() => { World.tick(); draw(); if (w.day % 10 === 0) World.save(); }, 1000);
  addEventListener('resize', resize);
  resize(); renderPanel(); renderRoster();
})();
