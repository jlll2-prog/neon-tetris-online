(() => {
window.GameModules = window.GameModules || {};

const COLS = 8;
const ROWS = 12;
const R = 18;                // radio burbuja
const ROW_H = R * Math.sqrt(3);
const WIDTH = COLS * R * 2;
const HEIGHT = ROWS * ROW_H + 100;
const TOP_BAR = 24;
const SHOOTER_Y = HEIGHT - 36;
const SHOOTER_X = WIDTH / 2;
const COLORS = {
  r: '#f43f5e', b: '#3b82f6', g: '#22c55e', y: '#ffdd57', p: '#a855f7', o: '#fb923c'
};
const COLOR_KEYS = ['r','b','g','y','p'];
const SPELLS = {
  rayo:      { icon:'⚡', name:'Rayo',      type:'attack',  desc:'+3 basura' },
  congelar:  { icon:'❄️', name:'Congelar',  type:'attack',  desc:'Ralentiza 6s' },
  invertir:  { icon:'🔄', name:'Invertir',  type:'attack',  desc:'Invertir 5s' },
  escudo:    { icon:'🛡️', name:'Escudo',    type:'defense', desc:'Bloquea 1 basura' },
};
const SPELL_KEYS = Object.keys(SPELLS);

function colsInRow(r) { return r % 2 === 0 ? COLS : COLS - 1; }
function cellCenter(r, c) {
  const x = r % 2 === 0
    ? R + c * 2 * R
    : 2 * R + c * 2 * R;
  const y = TOP_BAR + R + r * ROW_H;
  return { x, y };
}
function emptyGrid() {
  return Array.from({length: ROWS}, (_, r) => Array(colsInRow(r)).fill(null));
}
function getNeighbors(r, c) {
  const even = r % 2 === 0;
  const out = [];
  const push = (nr, nc) => {
    if (nr < 0 || nr >= ROWS) return;
    if (nc < 0 || nc >= colsInRow(nr)) return;
    out.push([nr, nc]);
  };
  push(r, c - 1); push(r, c + 1);
  if (even) {
    push(r - 1, c - 1); push(r - 1, c);
    push(r + 1, c - 1); push(r + 1, c);
  } else {
    push(r - 1, c); push(r - 1, c + 1);
    push(r + 1, c); push(r + 1, c + 1);
  }
  return out;
}

window.GameModules.pubble = {
  id: 'pubble',
  name: 'Puzzle Bobble',
  icon: '🔮',
  description: 'Dispara burbujas, haz 3 en raya',
  modes: [
    { id: 'duel', name: '⚔️ Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
    { id: 'royale', name: '👑 Battle Royale', minPlayers: 2, maxPlayers: 4 },
  ],
  options: [],
  mount(ctx) {
    const { container, socket, players, myId, mode, options, callbacks } = ctx;
    const itemsEnabled = true; // siempre activos en PB
    const opponents = players.filter(p => p.id !== myId);
    const me = players.find(p => p.id === myId);

    container.innerHTML = `
      <div class="pb-layout">
        <aside class="pb-side side-panel">
          <div class="side-block stats-block">
            <div class="stat-row"><span>PUNTOS</span><span id="pb-score">0</span></div>
            <div class="stat-row"><span>NIVEL</span><span id="pb-level">1</span></div>
          </div>
          <div class="side-block">
            <div class="side-label">SIGUIENTE</div>
            <canvas id="pb-next" width="60" height="60" class="mini-canvas"></canvas>
          </div>
          <div id="pb-effects" class="effects-box"></div>
          <button id="pb-pause-btn" class="btn-pause-side">⏸ Pausa</button>
        </aside>

        <div class="pb-wrap">
          <div class="board-title"><span>${me ? me.name : 'Tú'}</span></div>
          <div class="pb-canvas-wrap board-canvas-wrap" id="pb-canvas-wrap">
            <canvas id="pb-board"></canvas>
            <div id="pb-incoming" class="incoming-garbage hidden">
              <div class="garbage-bar"><div class="garbage-fill"></div></div>
              <div class="garbage-text">⚠️ +0</div>
            </div>
            <div id="pb-eliminated" class="eliminated-overlay hidden">💀 ELIMINADO</div>
            <div id="pb-countdown" class="countdown-overlay hidden"></div>
            <div id="pb-reconnect" class="reconnect-overlay hidden">
              <div><div class="reconnect-spinner"></div><div class="reconnect-text">RECONECTANDO...</div></div>
            </div>
            <div id="pb-pause" class="pause-overlay hidden">
              <div><div class="pause-title">⏸ PAUSA</div><div class="pause-hint">Pulsa P para continuar</div></div>
            </div>
          </div>
          <div id="pb-target-row" class="target-row"></div>
          <div id="pb-magic-bar" class="magic-bar">
            ${[0,1,2].map(i => `
              <div class="item-slot empty" data-slot="${i}">
                <span class="slot-key">${i+1}</span><span class="slot-type"></span>
                <span class="slot-icon">·</span><span class="slot-name"></span><span class="slot-desc"></span>
              </div>
            `).join('')}
          </div>
          <div class="my-controls-hint desktop-hint">← → apuntar · Espacio o clic disparar · P pausa · 1/2/3 objetos · Tab objetivo</div>
          <div class="my-controls-hint mobile-hint">Apunta y dispara. Toca 1/2/3 para objetos.</div>
          <div id="pb-mobile" class="mobile-controls">
            <button id="pb-btn-left" class="mbtn">◀</button>
            <button id="pb-btn-right" class="mbtn">▶</button>
            <button id="pb-btn-shoot" class="mbtn">⤓</button>
          </div>
        </div>

        <div class="opponents-wrap" id="pb-opponents"></div>
      </div>
    `;

    const $ = id => document.getElementById(id);
    const canvas = $('pb-board');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const cctx = canvas.getContext('2d');
    const nextCanvas = $('pb-next');
    const nctx = nextCanvas.getContext('2d');

    // Estado oponentes
    const oppState = {};
    const cellSizeOpp = opponents.length === 1 ? 8 : 6;
    let selectedTargetId = opponents.length ? opponents[0].id : null;
    const oppWrap = $('pb-opponents');
    opponents.forEach(opp => {
      const panel = document.createElement('div');
      panel.className = 'opponent-panel';
      panel.dataset.id = opp.id;
      panel.innerHTML = `
        <span class="opp-target-badge">🎯</span>
        <div class="opp-header">
          <span class="opp-name">${escapeHtml(opp.name)}</span>
          <span class="opp-stats-mini">0</span>
        </div>
        <div class="opp-effects"></div>
        <canvas class="opp-canvas"></canvas>
      `;
      const oc = panel.querySelector('canvas');
      oc.width = Math.round(WIDTH / (R * 2) * cellSizeOpp * 2);
      oc.height = Math.round(HEIGHT / (R * 2) * cellSizeOpp * 2 * (ROW_H / (2 * R)));
      panel.addEventListener('click', () => selectTarget(opp.id));
      oppWrap.appendChild(panel);
      oppState[opp.id] = {
        name: opp.name, grid: emptyGrid(),
        score: 0, dead: false, disconnected: false,
        effects: {}, canvas: oc, ctx: oc.getContext('2d'),
      };
      renderOpponent(opp.id);
    });

    function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

    // Estado del juego
    let grid = emptyGrid();
    let score = 0, level = 1;
    let currentColor = randColor();
    let nextColor = randColor();
    let aimAngle = 0; // radianes, 0 = hacia arriba
    let flying = null; // { x, y, vx, vy, color }
    let running = true, dead = false, paused = false;
    let phase = 'countdown', countdownTimer = 100, countdownStep = 0;
    let lastTime = performance.now();
    let lastStateSent = 0;
    let disconnected = false;
    let pendingGarbage = 0, pendingGarbageTimer = 0;
    let slowTimer = 0, invertTimer = 0, shieldCharges = 0;
    let particles = [], floatingTexts = [];
    let shakeTime = 0, shakeMag = 0;
    let effectsUiTimer = 0;
    let shotCooldown = 0;

    // Inventario
    const inventory = [null, null, null];
    renderInventory();
    renderTargetRow();
    updateTargetVisuals();

    function randColor() {
      const keys = COLOR_KEYS;
      return keys[Math.floor(Math.random() * keys.length)];
    }

    function renderInventory() {
      document.querySelectorAll('#pb-magic-bar .item-slot').forEach((el, i) => {
        const it = inventory[i]; const sp = it ? SPELLS[it] : null;
        el.classList.toggle('occupied', !!it);
        el.classList.toggle('empty', !it);
        el.querySelector('.slot-icon').textContent = sp ? sp.icon : '·';
        const tEl = el.querySelector('.slot-type');
        tEl.textContent = sp ? (sp.type === 'attack' ? 'ATQ' : 'DEF') : '';
        tEl.className = 'slot-type' + (sp ? ' ' + sp.type : '');
        el.querySelector('.slot-name').textContent = sp ? sp.name : '';
        el.querySelector('.slot-desc').textContent = sp ? sp.desc : '';
      });
    }
    function giveRandomSpell() {
      const idx = inventory.indexOf(null);
      if (idx === -1) return;
      const key = SPELL_KEYS[Math.floor(Math.random() * SPELL_KEYS.length)];
      inventory[idx] = key; renderInventory();
      callbacks.toast(`✨ ¡${SPELLS[key].icon} ${SPELLS[key].name}!`, 'success');
    }
    function renderTargetRow() {
      const row = $('pb-target-row');
      if (!opponents.length) { row.innerHTML = ''; return; }
      row.innerHTML = `<span class="target-label">🎯 Objetivo:</span>` +
        opponents.map(o => {
          const dead = oppState[o.id] && oppState[o.id].dead;
          return `<button class="target-chip ${o.id === selectedTargetId ? 'selected' : ''} ${dead ? 'dead' : ''}" data-id="${o.id}" ${dead ? 'disabled' : ''}>${escapeHtml(o.name)}</button>`;
        }).join('');
      row.querySelectorAll('button').forEach(b => b.onclick = () => selectTarget(b.dataset.id));
    }
    function updateTargetVisuals() {
      document.querySelectorAll('.opponent-panel').forEach(p => {
        p.classList.toggle('targeted', p.dataset.id === selectedTargetId);
      });
      renderTargetRow();
    }
    function selectTarget(id) {
      if (!oppState[id] || oppState[id].dead) return;
      selectedTargetId = id; updateTargetVisuals();
    }

    document.querySelectorAll('#pb-magic-bar .item-slot').forEach(el => {
      el.onclick = () => useSpell(parseInt(el.dataset.slot, 10));
    });

    function useSpell(idx) {
      if (!running || phase !== 'playing') return;
      const it = inventory[idx]; if (!it) return;
      if (it === 'escudo') {
        inventory[idx] = null; renderInventory();
        shieldCharges++; pendingGarbage = 0; pendingGarbageTimer = 0;
        $('pb-incoming').classList.add('hidden');
        callbacks.toast('🛡️ Escudo activado', 'success');
        renderEffectsBox(); return;
      }
      let target = selectedTargetId && oppState[selectedTargetId];
      if (!target || target.dead) {
        const alive = Object.keys(oppState).find(id => !oppState[id].dead);
        if (!alive) return;
        selectedTargetId = alive; updateTargetVisuals();
      }
      inventory[idx] = null; renderInventory();
      socket.emit('game:item-use', { item: it, targetId: selectedTargetId });
    }

    function shake(t, m) { shakeTime = Math.max(shakeTime, t); shakeMag = Math.max(shakeMag, m); }

    function initBoard() {
      // 5 filas iniciales aleatorias
      const initialRows = 5;
      for (let r = 0; r < initialRows; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (Math.random() < 0.85) grid[r][c] = randColor();
        }
      }
    }
    initBoard();

    function shoot() {
      if (!running || phase !== 'playing' || flying || shotCooldown > 0) return;
      const vx = Math.sin(aimAngle) * 10;
      const vy = -Math.cos(aimAngle) * 10;
      flying = {
        x: SHOOTER_X, y: SHOOTER_Y, vx, vy, color: currentColor,
      };
      currentColor = nextColor;
      nextColor = randColor();
      drawNext();
      shotCooldown = 0.08;
    }

    function drawNext() {
      nctx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
      nctx.fillStyle = '#0a0e1a';
      nctx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
      nctx.beginPath();
      nctx.arc(nextCanvas.width / 2, nextCanvas.height / 2, 20, 0, Math.PI * 2);
      nctx.fillStyle = COLORS[nextColor] || '#fff';
      nctx.fill();
      nctx.strokeStyle = 'rgba(255,255,255,0.4)';
      nctx.lineWidth = 2; nctx.stroke();
      nctx.beginPath();
      nctx.arc(nextCanvas.width / 2 - 5, nextCanvas.height / 2 - 5, 6, 0, Math.PI * 2);
      nctx.fillStyle = 'rgba(255,255,255,0.5)';
      nctx.fill();
    }
    drawNext();

    function circleCollide(ax, ay, ar, bx, by, br) {
      const dx = ax - bx, dy = ay - by;
      return dx * dx + dy * dy < (ar + br) * (ar + br);
    }

    function findSnapCell(bx, by) {
      let best = null, bestD = Infinity;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (grid[r][c]) continue;
          const isTop = r === 0;
          const hasNeighbor = isTop || getNeighbors(r, c).some(([nr, nc]) => grid[nr] && grid[nr][nc]);
          if (!hasNeighbor) continue;
          const { x, y } = cellCenter(r, c);
          const d = Math.hypot(bx - x, by - y);
          if (d < bestD) { bestD = d; best = [r, c]; }
        }
      }
      return best;
    }

    function placeBubble(color, bx, by) {
      const snap = findSnapCell(bx, by);
      if (!snap) return;
      const [r, c] = snap;
      grid[r][c] = color;
      // Encuentra grupo conectado
      const group = [];
      const stack = [[r, c]];
      const seen = new Set([r + ',' + c]);
      while (stack.length) {
        const [cr, cc] = stack.pop();
        group.push([cr, cc]);
        for (const [nr, nc] of getNeighbors(cr, cc)) {
          const k = nr + ',' + nc;
          if (seen.has(k)) continue;
          if (grid[nr] && grid[nr][nc] === color) {
            seen.add(k);
            stack.push([nr, nc]);
          }
        }
      }
      let popped = 0;
      if (group.length >= 3) {
        for (const [pr, pc] of group) {
          const cc = cellCenter(pr, pc);
          spawnPopParticles(cc.x, cc.y, grid[pr][pc]);
          grid[pr][pc] = null;
          popped++;
        }
        // Burbujas flotantes
        const reachable = new Set();
        const stack2 = [];
        for (let cc = 0; cc < colsInRow(0); cc++) {
          if (grid[0][cc]) { reachable.add('0,' + cc); stack2.push([0, cc]); }
        }
        while (stack2.length) {
          const [cr, cc] = stack2.pop();
          for (const [nr, nc] of getNeighbors(cr, cc)) {
            const k = nr + ',' + nc;
            if (reachable.has(k)) continue;
            if (grid[nr] && grid[nr][nc]) {
              reachable.add(k); stack2.push([nr, nc]);
            }
          }
        }
        let floating = 0;
        for (let rr = 0; rr < ROWS; rr++) {
          for (let cc = 0; cc < colsInRow(rr); cc++) {
            if (grid[rr][cc] && !reachable.has(rr + ',' + cc)) {
              const cen = cellCenter(rr, cc);
              spawnPopParticles(cen.x, cen.y, grid[rr][cc]);
              grid[rr][cc] = null;
              floating++;
            }
          }
        }
        const total = popped + floating;
        const gained = popped * 10 + floating * 25;
        score += gained;
        level = Math.floor(score / 500) + 1;
        $('pb-score').textContent = score;
        $('pb-level').textContent = level;
        floatingTexts.push({
          x: bx, y: by, text: `+${gained}`,
          color: '#ffdd57', life: 0.9, maxLife: 0.9, vy: -40,
        });
        shake(0.1, 4);
        // Basura al rival
        if (mode !== 'coop') {
          let garbage = 0;
          if (total >= 8) garbage = 3;
          else if (total >= 5) garbage = 2;
          else if (total >= 3) garbage = 1;
          if (garbage > 0) {
            if (total >= 6) giveRandomSpell();
            const payload = { lines: garbage * 2, holes: 1 }; // PB añade filas en pares
            if (selectedTargetId && oppState[selectedTargetId] && !oppState[selectedTargetId].dead) {
              payload.targetId = selectedTargetId;
            }
            socket.emit('game:garbage', payload);
          }
        }
        sendState(true);
      }
      // Revisa si game over (alguna burbuja llegó al fondo)
      checkGameOver();
    }

    function spawnPopParticles(x, y, colorKey) {
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 160;
        particles.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80,
          life: 0.5 + Math.random() * 0.3, maxLife: 0.8,
          size: 3 + Math.random() * 4, color: COLORS[colorKey] || '#fff',
        });
      }
    }

    function checkGameOver() {
      // Si hay burbujas en la fila ROWS - 1 o más abajo (cerca del shooter)
      for (let r = ROWS - 2; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (grid[r][c]) { finish(false); return; }
        }
      }
    }

    function receiveGarbage(rows, holes = 1) {
      if (!running) return;
      if (shieldCharges > 0) {
        shieldCharges--;
        callbacks.toast('🛡️ ¡Escudo bloquea!', 'success');
        renderEffectsBox(); return;
      }
      // PB: redondear a par
      if (rows % 2 !== 0) rows += 1;
      pendingGarbage += rows;
      pendingGarbageTimer = 0.8;
      const el = $('pb-incoming');
      el.querySelector('.garbage-text').textContent = `⚠️ +${pendingGarbage/2}`;
      const pct = Math.min(100, (pendingGarbage / 8) * 100);
      el.querySelector('.garbage-fill').style.width = pct + '%';
      el.classList.remove('hidden');
    }

    function applyPendingGarbage(rows) {
      // Añade filas en pares: 1 wide + 1 narrow (para mantener paridad)
      const pairs = Math.floor(rows / 2);
      for (let p = 0; p < pairs; p++) {
        const wideColor = randColor();
        const narrowColor = randColor();
        const wideRow = Array(colsInRow(0)).fill(wideColor);
        const narrowRow = Array(colsInRow(1)).fill(narrowColor);
        // Insertar en top
        grid.splice(0, 0, wideRow, narrowRow);
        // Recortar si excede ROWS
        while (grid.length > ROWS) grid.pop();
      }
      shake(0.12, 5);
      checkGameOver();
      sendState(true);
    }

    function receiveItemEffect(type, fromName) {
      if (!running || phase !== 'playing') return;
      if (type === 'rayo') { callbacks.toast(`⚡ ${fromName} lanza Rayo`, 'error'); receiveGarbage(6, 1); }
      else if (type === 'congelar') { slowTimer = 6; callbacks.toast(`❄️ Congelado 6s`, 'error'); renderEffectsBox(); }
      else if (type === 'invertir') { invertTimer = 5; callbacks.toast(`🔄 Controles invertidos`, 'error'); renderEffectsBox(); }
    }

    function renderEffectsBox() {
      const box = $('pb-effects');
      let html = '';
      if (slowTimer > 0) html += `<span class="effect-badge slow">❄️ ${Math.ceil(slowTimer)}s</span>`;
      if (invertTimer > 0) html += `<span class="effect-badge invert">🔄 ${Math.ceil(invertTimer)}s</span>`;
      if (shieldCharges > 0) html += `<span class="effect-badge shield">🛡️ x${shieldCharges}</span>`;
      box.innerHTML = html;
    }

    function encodeGrid() {
      let out = '';
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          out += (grid[r] && grid[r][c]) ? grid[r][c] : '.';
        }
      }
      return out;
    }
    function decodeGrid(str) {
      const g = emptyGrid();
      let i = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = str[i++] || '.';
          if (c < colsInRow(r)) g[r][c] = ch === '.' ? null : ch;
        }
      }
      return g;
    }
    function sendState(force = false) {
      if (!force && !running) return;
      const now = performance.now();
      if (!force && now - lastStateSent < 200) return;
      lastStateSent = now;
      socket.emit('game:state', {
        board: encodeGrid(), score, dead,
        effects: {
          slow: slowTimer > 0 ? Math.round(slowTimer * 10) / 10 : 0,
          invert: invertTimer > 0 ? Math.round(invertTimer * 10) / 10 : 0,
          shield: shieldCharges,
        },
      });
    }

    function renderOpponent(playerId) {
      const opp = oppState[playerId]; if (!opp) return;
      const { ctx, canvas, grid, } = opp;
      const W = canvas.width, H = canvas.height;
      ctx.fillStyle = '#0a0e1a'; ctx.fillRect(0, 0, W, H);
      const sx = W / WIDTH, sy = H / HEIGHT;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          const t = grid[r] && grid[r][c]; if (!t) continue;
          const { x, y } = cellCenter(r, c);
          ctx.fillStyle = COLORS[t] || '#fff';
          ctx.beginPath();
          ctx.arc(x * sx, y * sy, R * 0.9 * Math.min(sx, sy), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (opp.dead) {
        ctx.fillStyle = 'rgba(10,14,26,0.75)'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#f43f5e'; ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('💀', W/2, H/2 - 6);
        ctx.font = 'bold 8px sans-serif';
        ctx.fillText(opp.disconnected ? 'OFF' : 'KO', W/2, H/2 + 8);
      }
    }
    function updateOppEffectsDom(playerId) {
      const opp = oppState[playerId]; if (!opp) return;
      const panel = document.querySelector(`.opponent-panel[data-id="${playerId}"]`);
      if (!panel) return;
      const el = panel.querySelector('.opp-effects'); if (!el) return;
      const ef = opp.effects || {}; let html = '';
      if (ef.slow > 0) html += `<span class="opp-effect">❄️${Math.ceil(ef.slow)}</span>`;
      if (ef.invert > 0) html += `<span class="opp-effect">🔄${Math.ceil(ef.invert)}</span>`;
      if (ef.shield > 0) html += `<span class="opp-effect">🛡️${ef.shield}</span>`;
      el.innerHTML = html;
    }

    function drawBubble(ctx, x, y, color, radius) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.shadowColor = color; ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(x - radius * 0.3, y - radius * 0.3, radius * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fill();
    }

    function render() {
      let ox = 0, oy = 0;
      if (shakeTime > 0) {
        const m = shakeMag * Math.min(1, shakeTime / 0.2);
        ox = (Math.random() - 0.5) * m; oy = (Math.random() - 0.5) * m;
      }
      cctx.save(); cctx.translate(ox, oy);
      cctx.fillStyle = '#0a0e1a'; cctx.fillRect(-10, -10, WIDTH + 20, HEIGHT + 20);

      // Grid lines
      cctx.strokeStyle = 'rgba(59,130,246,0.06)';
      cctx.lineWidth = 1;
      for (let i = 0; i <= COLS; i++) {
        cctx.beginPath(); cctx.moveTo(i * 2 * R, 0); cctx.lineTo(i * 2 * R, HEIGHT); cctx.stroke();
      }
      // Top bar
      cctx.fillStyle = 'rgba(168,85,247,0.25)';
      cctx.fillRect(0, 0, WIDTH, TOP_BAR);
      // Death line
      cctx.fillStyle = 'rgba(244,63,94,0.35)';
      cctx.fillRect(0, TOP_BAR + (ROWS - 1) * ROW_H, WIDTH, 3);

      // Bubbles
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          const t = grid[r] && grid[r][c]; if (!t) continue;
          const { x, y } = cellCenter(r, c);
          drawBubble(cctx, x, y, COLORS[t] || '#fff', R);
        }
      }

      // Aim line
      if (phase === 'playing' && !flying && running) {
        cctx.strokeStyle = 'rgba(255,255,255,0.35)';
        cctx.lineWidth = 2;
        cctx.setLineDash([6, 6]);
        cctx.beginPath();
        cctx.moveTo(SHOOTER_X, SHOOTER_Y);
        cctx.lineTo(
          SHOOTER_X + Math.sin(aimAngle) * 200,
          SHOOTER_Y - Math.cos(aimAngle) * 200
        );
        cctx.stroke();
        cctx.setLineDash([]);
      }

      // Flying bubble
      if (flying) drawBubble(cctx, flying.x, flying.y, COLORS[flying.color] || '#fff', R);

      // Shooter
      if (running && phase !== 'finished') {
        drawBubble(cctx, SHOOTER_X, SHOOTER_Y, COLORS[currentColor] || '#fff', R);
        // Aim arrow pivot
        cctx.fillStyle = 'rgba(148,163,184,0.4)';
        cctx.beginPath();
        cctx.arc(SHOOTER_X, SHOOTER_Y, R + 4, 0, Math.PI * 2);
        cctx.strokeStyle = 'rgba(148,163,184,0.6)';
        cctx.lineWidth = 2; cctx.stroke();
      }

      // Particles
      for (const p of particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        cctx.globalAlpha = alpha;
        cctx.fillStyle = p.color;
        cctx.shadowColor = p.color; cctx.shadowBlur = 8;
        cctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size);
        cctx.shadowBlur = 0;
      }
      cctx.globalAlpha = 1;

      // Floating texts
      cctx.font = 'bold 18px sans-serif';
      cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
      for (const f of floatingTexts) {
        cctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        cctx.fillStyle = f.color; cctx.shadowColor = f.color; cctx.shadowBlur = 12;
        cctx.fillText(f.text, f.x, f.y);
        cctx.shadowBlur = 0;
      }
      cctx.globalAlpha = 1;
      cctx.textAlign = 'left'; cctx.textBaseline = 'alphabetic';
      cctx.restore();
    }

    function update(dt) {
      if (countdownTimer > 0) {
        countdownTimer -= dt * 1000;
        if (countdownTimer <= 0) {
          countdownStep++;
          const el = $('pb-countdown');
          if (countdownStep <= 3) {
            el.textContent = String(4 - countdownStep);
            el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
            countdownTimer = 700;
          } else if (countdownStep === 4) {
            el.textContent = '¡YA!';
            el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
            countdownTimer = 500;
          } else {
            el.classList.add('hidden');
            phase = 'playing'; lastTime = performance.now();
          }
        }
        return;
      }

      const ms = dt * 1000;
      if (invertTimer > 0) invertTimer = Math.max(0, invertTimer - dt);
      if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);
      if (shotCooldown > 0) shotCooldown = Math.max(0, shotCooldown - dt);

      if (pendingGarbageTimer > 0) {
        pendingGarbageTimer -= dt;
        if (pendingGarbageTimer <= 0 && pendingGarbage > 0) {
          const rows = pendingGarbage; pendingGarbage = 0;
          $('pb-incoming').classList.add('hidden');
          applyPendingGarbage(rows);
        }
      }
      effectsUiTimer -= dt;
      if (effectsUiTimer <= 0) { effectsUiTimer = 0.1; renderEffectsBox(); }

      // Flying bubble
      if (flying) {
        const slowFactor = slowTimer > 0 ? 0.5 : 1;
        let steps = 3;
        for (let s = 0; s < steps; s++) {
          flying.x += flying.vx * slowFactor / steps;
          flying.y += flying.vy * slowFactor / steps;
          if (flying.x - R < 0) { flying.x = R; flying.vx = -flying.vx; }
          if (flying.x + R > WIDTH) { flying.x = WIDTH - R; flying.vx = -flying.vx; }
          // Techo
          if (flying.y - R <= TOP_BAR) {
            placeBubble(flying.color, flying.x, TOP_BAR + R);
            flying = null; break;
          }
          // Colisión con burbujas
          let hit = false;
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < colsInRow(r); c++) {
              if (!grid[r] || !grid[r][c]) continue;
              const { x, y } = cellCenter(r, c);
              if (circleCollide(flying.x, flying.y, R * 0.9, x, y, R)) {
                placeBubble(flying.color, flying.x, flying.y);
                flying = null; hit = true; break;
              }
            }
            if (hit) break;
          }
          if (!flying) break;
        }
      }

      // Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const f = floatingTexts[i];
        f.y += f.vy * dt; f.life -= dt;
        if (f.life <= 0) floatingTexts.splice(i, 1);
      }
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    }

    function loop(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!paused && !disconnected) {
        if (phase === 'playing' || phase === 'countdown') update(dt);
      }
      render();
      if (phase === 'playing' && now - lastStateSent > 200 && !paused && !disconnected) {
        lastStateSent = now; sendState(true);
      }
      requestAnimationFrame(loop);
    }

    function finish(won) {
      if (!running) return;
      running = false; phase = 'finished';
      if (!won) { dead = true; $('pb-eliminated').classList.remove('hidden'); }
      sendState(true);
      if (mode !== 'coop' && !won) socket.emit('game:over');
      $('pb-countdown').classList.add('hidden');
      if (mode === 'duel') callbacks.onGameOver(won, score);
      else if (!won) callbacks.toast('💀 Eliminado. Esperando...', 'error');
    }

    function togglePause() {
      if (!running || phase !== 'playing') return;
      paused = !paused;
      $('pb-pause').classList.toggle('hidden', !paused);
      lastTime = performance.now();
    }
    $('pb-pause-btn').onclick = togglePause;

    // Input
    const AIM_SPEED = 2.2;
    function onKeyDown(e) {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      if (['ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { togglePause(); return; }
      if (!running || phase !== 'playing' || paused) return;
      if (e.key === '1') { useSpell(0); return; }
      if (e.key === '2') { useSpell(1); return; }
      if (e.key === '3') { useSpell(2); return; }
      if (e.key === 'Tab') {
        e.preventDefault();
        const ids = Object.keys(oppState).filter(id => !oppState[id].dead);
        if (ids.length > 1) {
          const idx = ids.indexOf(selectedTargetId);
          selectTarget(ids[(idx + 1) % ids.length]);
        }
        return;
      }
      if (e.key === ' ') { shoot(); return; }
      if (e.key === 'ArrowLeft' || e.key === 'a') aimAngle -= AIM_SPEED * Math.PI / 180;
      else if (e.key === 'ArrowRight' || e.key === 'd') aimAngle += AIM_SPEED * Math.PI / 180;
      const maxAngle = 1.3;
      if (aimAngle < -maxAngle) aimAngle = -maxAngle;
      if (aimAngle > maxAngle) aimAngle = maxAngle;
      if (invertTimer > 0) aimAngle = -aimAngle;
    }
    window.addEventListener('keydown', onKeyDown);

    // Mouse aim/shoot
    function canvasPoint(e) {
      const rect = canvas.getBoundingClientRect();
      const scale = WIDTH / rect.width;
      const x = (e.clientX - rect.left) * scale;
      const y = (e.clientY - rect.top) * scale;
      return { x, y };
    }
    canvas.addEventListener('mousemove', e => {
      if (!running || phase !== 'playing' || paused) return;
      const { x, y } = canvasPoint(e);
      const dx = x - SHOOTER_X, dy = SHOOTER_Y - y;
      let a = Math.atan2(dx, dy);
      const maxAngle = 1.3;
      if (a < -maxAngle) a = -maxAngle;
      if (a > maxAngle) a = maxAngle;
      aimAngle = invertTimer > 0 ? -a : a;
    });
    canvas.addEventListener('click', () => shoot());

    // Mobile buttons
    function bindMobileBtn(id, fn, repeat) {
      const btn = $(id); if (!btn) return;
      let int = null;
      const start = e => {
        e.preventDefault();
        if (!running || phase !== 'playing' || paused) return;
        fn();
        if (repeat) {
          clearInterval(int);
          int = setInterval(() => { if (running && phase === 'playing' && !paused) fn(); }, 40);
        }
      };
      const stop = e => { if (e) e.preventDefault(); clearInterval(int); int = null; };
      btn.onpointerdown = start; btn.onpointerup = stop;
      btn.onpointercancel = stop; btn.onpointerleave = stop;
      btn.oncontextmenu = e => e.preventDefault();
    }
    bindMobileBtn('pb-btn-left', () => {
      aimAngle -= AIM_SPEED * Math.PI / 180;
      if (aimAngle < -1.3) aimAngle = -1.3;
    }, true);
    bindMobileBtn('pb-btn-right', () => {
      aimAngle += AIM_SPEED * Math.PI / 180;
      if (aimAngle > 1.3) aimAngle = 1.3;
    }, true);
    bindMobileBtn('pb-btn-shoot', () => shoot(), false);

    // Init
    countdownStep = 0; countdownTimer = 100; phase = 'countdown';
    $('pb-countdown').classList.remove('hidden');
    lastTime = performance.now();
    requestAnimationFrame(loop);
    sendState(true);

    // Callbacks
    function onOpponentUpdate(playerId, isDead) {
      if (selectedTargetId === playerId && isDead) {
        const nextAlive = Object.keys(oppState).find(id => !oppState[id].dead);
        if (nextAlive) selectedTargetId = nextAlive;
        updateTargetVisuals();
      }
      if (mode === 'duel' && isDead && running) {
        callbacks.toast('¡Tu rival KO! Ganas', 'success');
        finish(true);
      } else if (mode === 'royale' && isDead) {
        callbacks.toast(`💀 ${oppState[playerId].name} eliminado`, 'info');
      }
    }

    return {
      destroy() {
        running = false;
        window.removeEventListener('keydown', onKeyDown);
      },
      onEvent(ev, payload) {
        if (ev === 'state') {
          const opp = oppState[payload.playerId]; if (!opp) return;
          const wasDead = opp.dead;
          opp.grid = decodeGrid(payload.board);
          opp.score = payload.score; opp.effects = payload.effects || {};
          opp.dead = !!payload.dead;
          const panel = document.querySelector(`.opponent-panel[data-id="${payload.playerId}"]`);
          if (panel) {
            panel.querySelector('.opp-stats-mini').textContent = payload.score;
            panel.classList.toggle('eliminated', !!payload.dead);
          }
          renderOpponent(payload.playerId);
          updateOppEffectsDom(payload.playerId);
          if (wasDead !== !!payload.dead) onOpponentUpdate(payload.playerId, !!payload.dead);
        } else if (ev === 'garbage') {
          receiveGarbage(payload.lines, payload.holes);
        } else if (ev === 'item-effect') {
          receiveItemEffect(payload.type, payload.fromName);
        } else if (ev === 'item-sent') {
          const sp = SPELLS[payload.type];
          callbacks.toast(`${sp ? sp.icon : '✨'} ${sp ? sp.name : payload.type} → ${payload.targetName}`, 'success');
        } else if (ev === 'opponent-over') {
          const opp = oppState[payload.playerId];
          if (opp && !opp.dead) {
            opp.dead = true; opp.effects = {};
            renderOpponent(payload.playerId); updateOppEffectsDom(payload.playerId);
            const panel = document.querySelector(`.opponent-panel[data-id="${payload.playerId}"]`);
            if (panel) panel.classList.add('eliminated');
            onOpponentUpdate(payload.playerId, true);
          }
        } else if (ev === 'player-left') {
          const opp = oppState[payload.playerId];
          if (opp && !opp.dead) {
            opp.dead = true; opp.disconnected = true; opp.effects = {};
            renderOpponent(payload.playerId); updateOppEffectsDom(payload.playerId);
            const panel = document.querySelector(`.opponent-panel[data-id="${payload.playerId}"]`);
            if (panel) panel.classList.add('eliminated');
            onOpponentUpdate(payload.playerId, true);
          }
        } else if (ev === 'player-disconnected') {
          const opp = oppState[payload.playerId];
          if (opp) callbacks.toast(`⚠️ ${opp.name} se desconectó`, 'info');
        } else if (ev === 'player-rejoined') {
          const opp = oppState[payload.playerId];
          if (opp) callbacks.toast(`✅ ${opp.name} volvió`, 'success');
        } else if (ev === 'winner') {
          if (!running) return;
          if (payload.playerId === myId) finish(true);
          else {
            running = false; phase = 'finished';
            callbacks.toast(`👑 Ganador: ${payload.name}`, 'info');
            callbacks.onGameOver(false, score);
          }
        }
      },
      onDisconnect() {
        disconnected = true; paused = true;
        $('pb-reconnect').classList.remove('hidden');
      },
      onReconnect() {
        disconnected = false; paused = false;
        $('pb-reconnect').classList.add('hidden');
        lastTime = performance.now();
      },
    };
  }
};
})();
