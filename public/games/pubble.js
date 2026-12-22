(() => {
window.GameModules = window.GameModules || {};

const COLS = 8;
const ROWS = 12;
const R = 18;
const ROW_H = R * Math.sqrt(3);
const WIDTH = COLS * R * 2;
const HEIGHT = ROWS * ROW_H + 100;
const TOP_BAR = 24;
const SHOOTER_Y = HEIGHT - 36;
const SHOOTER_X = WIDTH / 2;
const CEILING_DROP_EVERY = 8;
const AIM_SPEED_DEG = 2.2;
const MAX_ANGLE = 1.3;

const COLORS = { r: '#f43f5e', b: '#3b82f6', g: '#22c55e', y: '#ffdd57', p: '#a855f7', o: '#fb923c' };
const COLORS_GRAY = { r: '#555555', b: '#666666', g: '#777777', y: '#888888', p: '#444444', o: '#999999' };
const COLOR_KEYS = ['r', 'b', 'g', 'y', 'p'];

const SPELLS = {
  rayo:     { icon: '⚡', name: 'Rayo',     type: 'attack',  desc: '+3 basura' },
  congelar: { icon: '❄️', name: 'Congelar', type: 'attack',  desc: 'Ralentiza 6s' },
  invertir: { icon: '🔄', name: 'Invertir', type: 'attack',  desc: 'Invertir 5s' },
  escudo:   { icon: '🛡️', name: 'Escudo',   type: 'defense', desc: 'Bloquea 1 basura' },
};
const SPELL_KEYS = Object.keys(SPELLS);

function isIncognito() { return document.body.classList.contains('incognito'); }
function colorOf(k) { return (isIncognito() ? COLORS_GRAY : COLORS)[k] || '#fff'; }
function bgColor() { return isIncognito() ? '#ffffff' : '#0a0e1a'; }
function gridColor() { return isIncognito() ? 'rgba(0,0,0,0.06)' : 'rgba(59,130,246,0.06)'; }
function A() { return window.PortalAudio || { beep() {}, arpeggio() {} }; }

function colsInRow(r) { return r % 2 === 0 ? COLS : COLS - 1; }
function cellCenter(r, c) {
  const x = r % 2 === 0 ? R + c * 2 * R : 2 * R + c * 2 * R;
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
function circleCollide(ax, ay, ar, bx, by, br) {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy < (ar + br) * (ar + br);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

window.GameModules.pubble = {
  id: 'pubble',
  name: 'Puzzle Bobble',
  icon: '🔮',
  description: 'Dispara burbujas, haz 3 en raya',
  modes: [
    { id: 'duel', name: '⚔️ Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
    { id: 'royale', name: '👑 Battle Royale', minPlayers: 2, maxPlayers: 4 },
  ],
  options: [
    { id: 'aimMode', name: 'Línea de puntería', type: 'select', default: 'assisted',
      choices: [
        { value: 'assisted', label: 'Asistido (siempre)' },
        { value: 'classic',  label: 'Clásico (solo nivel 1)' },
        { value: 'challenge', label: 'Desafío (nunca)' },
      ]
    },
  ],
  controls: [
    { key: '← → / A D', desc: 'Apuntar' },
    { key: 'Espacio / Clic', desc: 'Disparar' },
    { key: 'C', desc: 'Intercambiar burbuja' },
    { key: 'P / Esc', desc: 'Pausa' },
    { key: '1 / 2 / 3', desc: 'Usar objeto mágico' },
    { key: 'Tab', desc: 'Cambiar objetivo' },
    { key: 'Arrastrar (móvil)', desc: 'Apuntar, soltar para disparar' },
  ],
  mount(ctx) {
    const { container, socket, players, myId, mode, options, callbacks } = ctx;
    const aimMode = (options && options.aimMode) || 'assisted';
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
          <div class="board-title"><span>${me ? escapeHtml(me.name) : 'Tú'}</span></div>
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
          <div class="my-controls-hint desktop-hint">← → apuntar · Espacio o clic disparar · C intercambiar · P pausa</div>
          <div class="my-controls-hint mobile-hint">Arrastra sobre el tablero para apuntar, suelta para disparar</div>
          <div id="pb-mobile" class="mobile-controls">
            <button id="pb-btn-left" class="mbtn">◀</button>
            <button id="pb-btn-right" class="mbtn">▶</button>
            <button id="pb-btn-swap" class="mbtn">⇄</button>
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
    const oppWrap = $('pb-opponents');
    let selectedTargetId = opponents.length ? opponents[0].id : null;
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
      const scale = opponents.length === 1 ? 0.55 : 0.42;
      oc.width = Math.round(WIDTH * scale);
      oc.height = Math.round(HEIGHT * scale);
      panel.addEventListener('click', () => selectTarget(opp.id));
      oppWrap.appendChild(panel);
      oppState[opp.id] = {
        name: opp.name, grid: emptyGrid(),
        score: 0, dead: false, disconnected: false,
        effects: {}, canvas: oc, ctx: oc.getContext('2d'),
      };
      renderOpponent(opp.id);
    });

    // Estado juego
    let grid = emptyGrid();
    let score = 0, level = 1;
    let currentColor = randColor();
    let nextColor = randColor();
    let aimAngle = 0;
    let flying = null;
    let running = true, dead = false, paused = false, disconnected = false;
    let phase = 'countdown', countdownTimer = 100, countdownStep = 0;
    let lastTime = performance.now();
    let lastStateSent = 0;
    let pendingGarbage = 0, pendingGarbageTimer = 0;
    let slowTimer = 0, invertTimer = 0, shieldCharges = 0;
    let particles = [], floatingTexts = [], poppingBubbles = [], fallingBubbles = [];
    let shakeTime = 0, shakeMag = 0;
    let effectsUiTimer = 0, shotCooldown = 0;
    let shotsSinceDrop = 0;
    let chainCount = 0;
    let dragAiming = false;
    let audioInited = false;

    const inventory = [null, null, null];
    renderInventory();
    renderTargetRow();
    updateTargetVisuals();

    function randColor() {
      return COLOR_KEYS[Math.floor(Math.random() * COLOR_KEYS.length)];
    }
    function shake(t, m) { shakeTime = Math.max(shakeTime, t); shakeMag = Math.max(shakeMag, m); }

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
      A().beep(880, 0.1, 'sine', 0.05);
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
        A().beep(900, 0.15, 'sine', 0.06);
        renderEffectsBox(); return;
      }
      let target = selectedTargetId && oppState[selectedTargetId];
      if (!target || target.dead) {
        const alive = Object.keys(oppState).find(id => !oppState[id].dead);
        if (!alive) return;
        selectedTargetId = alive; updateTargetVisuals();
      }
      inventory[idx] = null; renderInventory();
      A().beep(800, 0.1, 'sine', 0.05);
      socket.emit('game:item-use', { item: it, targetId: selectedTargetId });
    }

     function initBoard() {
      const initialRows = 4;
      for (let r = 0; r < initialRows; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (Math.random() < 0.80) grid[r][c] = randColor();
        }
      }
    }
    initBoard();

    function shouldShowAim() {
      if (aimMode === 'challenge') return false;
      if (aimMode === 'classic') return score < 500;
      return true;
    }

    function drawNext() {
      nctx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
      nctx.fillStyle = bgColor(); nctx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
      const col = colorOf(nextColor);
      nctx.beginPath();
      nctx.arc(nextCanvas.width / 2, nextCanvas.height / 2, 20, 0, Math.PI * 2);
      nctx.fillStyle = col;
      if (!isIncognito()) { nctx.shadowColor = col; nctx.shadowBlur = 10; }
      nctx.fill(); nctx.shadowBlur = 0;
      nctx.strokeStyle = isIncognito() ? '#ccc' : 'rgba(255,255,255,0.4)';
      nctx.lineWidth = 2; nctx.stroke();
      if (!isIncognito()) {
        nctx.beginPath();
        nctx.arc(nextCanvas.width / 2 - 5, nextCanvas.height / 2 - 5, 6, 0, Math.PI * 2);
        nctx.fillStyle = 'rgba(255,255,255,0.5)';
        nctx.fill();
      }
    }
    drawNext();

    // Swap current ↔ next
    function swapBubbles() {
      if (!running || phase !== 'playing' || paused || flying) return;
      const tmp = currentColor;
      currentColor = nextColor;
      nextColor = tmp;
      drawNext();
      A().beep(600, 0.05, 'sine', 0.04);
    }

    function shoot() {
      if (!running || phase !== 'playing' || paused || flying || shotCooldown > 0) return;
      const vx = Math.sin(aimAngle) * 10;
      const vy = -Math.cos(aimAngle) * 10;
      flying = { x: SHOOTER_X, y: SHOOTER_Y, vx, vy, color: currentColor };
      currentColor = nextColor;
      nextColor = randColor();
      drawNext();
      shotCooldown = 0.08;
      A().beep(500, 0.06, 'square', 0.05);
    }

    function findSnapCell(bx, by, hitR, hitC) {
      // Prefer: empty neighbor of hit cell closest to flight position
      if (hitR !== undefined && hitC !== undefined) {
        const neighbors = getNeighbors(hitR, hitC);
        let best = null, bestD = Infinity;
        for (const [nr, nc] of neighbors) {
          if (grid[nr][nc]) continue;
          const cen = cellCenter(nr, nc);
          const d = Math.hypot(bx - cen.x, by - cen.y);
          if (d < bestD) { bestD = d; best = [nr, nc]; }
        }
        if (best) return best;
      }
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

    function placeBubble(color, bx, by, hitR, hitC) {
      const snap = findSnapCell(bx, by, hitR, hitC);
      if (!snap) return;
      const [r, c] = snap;
      grid[r][c] = color;
      A().beep(300, 0.05, 'square', 0.04);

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
            seen.add(k); stack.push([nr, nc]);
          }
        }
      }

      let popped = 0;
      if (group.length >= 3) {
        // Pop animación
        for (const [pr, pc] of group) {
          const cen = cellCenter(pr, pc);
          poppingBubbles.push({
            x: cen.x, y: cen.y, color: grid[pr][pc],
            timer: 0.15, duration: 0.15,
          });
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
              fallingBubbles.push({
                x: cen.x, y: cen.y,
                vx: (Math.random() - 0.5) * 100,
                vy: 0,
                color: grid[rr][cc],
              });
              grid[rr][cc] = null;
              floating++;
            }
          }
        }

        const total = popped + floating;
        const gained = popped * 10 + floating * 25 + (chainCount * 20);
        score += gained;
        level = Math.floor(score / 500) + 1;
        $('pb-score').textContent = score;
        $('pb-level').textContent = level;

        chainCount++;
        floatingTexts.push({
          x: bx, y: by, text: `+${gained}`, color: '#ffdd57',
          life: 0.9, maxLife: 0.9, vy: -40,
        });
        if (chainCount >= 2) {
          floatingTexts.push({
            x: bx, y: by - 22, text: `CHAIN x${chainCount}`, color: '#f43f5e',
            life: 1.2, maxLife: 1.2, vy: -30,
          });
        }

        shake(0.12 + Math.min(0.15, total * 0.02), 4 + Math.min(6, total));
        A().arpeggio(
          total >= 6 ? [660, 880, 1100, 1320, 1540] :
          total >= 4 ? [660, 880, 1100] :
          [660, 880],
          0.07
        );

              if (mode !== 'coop') {
          // Solo pops medianos/grandes mandan basura:
          //   <6 burbujas  → nada (pop pequeño = solo limpiar)
          //   6-9 burbujas → 2 filas (1 par)
          //   10+ burbujas → 4 filas (2 pares) — tope máximo
          let garbageRows = 0;
          if (total >= 10) garbageRows = 4;
          else if (total >= 6) garbageRows = 2;
          if (garbageRows > 0) {
            giveRandomSpell();
            const payload = { lines: garbageRows, holes: 1 };
            if (selectedTargetId && oppState[selectedTargetId] && !oppState[selectedTargetId].dead) {
              payload.targetId = selectedTargetId;
            }
            socket.emit('game:garbage', payload);
          }
        }
        sendState(true);
      } else {
        chainCount = 0;
      }

      checkGameOver();

      // Ceiling drop
      shotsSinceDrop++;
      if (shotsSinceDrop >= CEILING_DROP_EVERY) {
        shotsSinceDrop = 0;
        dropCeiling();
      }
    }

    function dropCeiling() {
      const newWideRow = Array(colsInRow(0)).fill(null);
      const newNarrowRow = Array(colsInRow(1)).fill(null);
      const density = 0.55;
      for (let c = 0; c < newWideRow.length; c++) {
        if (Math.random() < density) newWideRow[c] = randColor();
      }
      for (let c = 0; c < newNarrowRow.length; c++) {
        if (Math.random() < density) newNarrowRow[c] = randColor();
      }
      // unshift narrow first then wide so wide ends at index 0
      grid.unshift(newNarrowRow);
      grid.unshift(newWideRow);
      while (grid.length > ROWS) grid.pop();
      shake(0.2, 6);
      A().beep(100, 0.25, 'sawtooth', 0.07);
      callbacks.toast('📉 ¡El techo baja!', 'error');
      // Death check
      for (let r = ROWS - 2; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (grid[r] && grid[r][c]) { finish(false); return; }
        }
      }
      sendState(true);
    }

    function checkGameOver() {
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
        A().beep(900, 0.15, 'sine', 0.06);
        renderEffectsBox(); return;
      }
      if (rows % 2 !== 0) rows += 1;
      pendingGarbage += rows;
      pendingGarbageTimer = 0.8;
      A().beep(150, 0.15, 'sawtooth', 0.06);
      const el = $('pb-incoming');
      el.querySelector('.garbage-text').textContent = `⚠️ +${pendingGarbage/2}`;
      const pct = Math.min(100, (pendingGarbage / 8) * 100);
      el.querySelector('.garbage-fill').style.width = pct + '%';
      el.classList.remove('hidden');
    }

    function applyPendingGarbage(rows) {
      const pairs = Math.floor(rows / 2);
      for (let p = 0; p < pairs; p++) {
        const wideColor = randColor();
        const narrowColor = randColor();
        grid.splice(0, 0, Array(colsInRow(0)).fill(wideColor), Array(colsInRow(1)).fill(narrowColor));
        while (grid.length > ROWS) grid.pop();
      }
      shake(0.12, 5);
      A().beep(150, 0.2, 'sawtooth', 0.07);
      checkGameOver();
      sendState(true);
    }

    function receiveItemEffect(type, fromName) {
      if (!running || phase !== 'playing') return;
      if (type === 'rayo') {
        callbacks.toast(`⚡ ${fromName} lanza Rayo`, 'error');
        A().beep(150, 0.15, 'sawtooth', 0.06);
        receiveGarbage(6, 1);
      } else if (type === 'congelar') {
        slowTimer = 6; callbacks.toast(`❄️ Congelado 6s`, 'error');
        A().beep(300, 0.2, 'sine', 0.05);
        renderEffectsBox();
      } else if (type === 'invertir') {
        invertTimer = 5; callbacks.toast(`🔄 Controles invertidos`, 'error');
        A().beep(200, 0.2, 'sawtooth', 0.06);
        renderEffectsBox();
      }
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
      const { ctx, canvas, grid } = opp;
      const W = canvas.width, H = canvas.height;
      ctx.fillStyle = bgColor(); ctx.fillRect(0, 0, W, H);
      const sx = W / WIDTH, sy = H / HEIGHT;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          const t = grid[r] && grid[r][c]; if (!t) continue;
          const { x, y } = cellCenter(r, c);
          ctx.fillStyle = colorOf(t);
          ctx.beginPath();
          ctx.arc(x * sx, y * sy, R * 0.9 * Math.min(sx, sy), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (opp.dead) {
        ctx.fillStyle = isIncognito() ? 'rgba(255,255,255,0.85)' : 'rgba(10,14,26,0.75)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = isIncognito() ? '#555' : '#f43f5e';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (!isIncognito()) ctx.fillText('💀', W/2, H/2 - 6);
        ctx.font = 'bold 8px sans-serif';
        ctx.fillText(opp.disconnected ? 'OFF' : 'KO', W/2, isIncognito() ? H/2 : H/2 + 8);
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

    function drawBubble(ctx, x, y, colorKey, radius, alpha = 1) {
      const col = colorOf(colorKey);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = col;
      if (!isIncognito()) { ctx.shadowColor = col; ctx.shadowBlur = 8; }
      ctx.fill();
      ctx.shadowBlur = 0;
      if (alpha > 0.5 && !isIncognito()) {
        ctx.beginPath();
        ctx.arc(x - radius * 0.3, y - radius * 0.3, radius * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    function computePreview() {
      const pts = [];
      let x = SHOOTER_X, y = SHOOTER_Y;
      let vx = Math.sin(aimAngle), vy = -Math.cos(aimAngle);
      const step = 8;
      let bounces = 0;
      const maxBounces = 2;
      pts.push({ x, y });
      for (let i = 0; i < 250; i++) {
        x += vx * step; y += vy * step;
        if (x - R < 0) { x = R; vx = -vx; bounces++; }
        else if (x + R > WIDTH) { x = WIDTH - R; vx = -vx; bounces++; }
        if (y - R <= TOP_BAR) { pts.push({ x, y: TOP_BAR + R }); break; }
        let hit = false;
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < colsInRow(r); c++) {
            if (!grid[r] || !grid[r][c]) continue;
            const cen = cellCenter(r, c);
            if (circleCollide(x, y, R * 0.85, cen.x, cen.y, R * 0.9)) {
              pts.push({ x, y }); hit = true; break;
            }
          }
          if (hit) break;
        }
        if (hit) break;
        if (bounces > maxBounces) break;
        pts.push({ x, y });
      }
      return pts;
    }

    function render() {
      let ox = 0, oy = 0;
      if (shakeTime > 0) {
        const m = shakeMag * Math.min(1, shakeTime / 0.25);
        ox = (Math.random() - 0.5) * m; oy = (Math.random() - 0.5) * m;
      }
      cctx.save(); cctx.translate(ox, oy);
      cctx.fillStyle = bgColor();
      cctx.fillRect(-10, -10, WIDTH + 20, HEIGHT + 20);

      // Grid
      cctx.strokeStyle = gridColor(); cctx.lineWidth = 1;
      for (let i = 0; i <= COLS; i++) {
        cctx.beginPath(); cctx.moveTo(i * 2 * R, 0); cctx.lineTo(i * 2 * R, HEIGHT); cctx.stroke();
      }
      // Top bar
      cctx.fillStyle = isIncognito() ? 'rgba(0,0,0,0.05)' : 'rgba(168,85,247,0.25)';
      cctx.fillRect(0, 0, WIDTH, TOP_BAR);
      // Death line
      cctx.fillStyle = isIncognito() ? 'rgba(0,0,0,0.3)' : 'rgba(244,63,94,0.35)';
      cctx.fillRect(0, TOP_BAR + (ROWS - 1) * ROW_H, WIDTH, 3);

      // Bubbles
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          const t = grid[r] && grid[r][c]; if (!t) continue;
          const { x, y } = cellCenter(r, c);
          drawBubble(cctx, x, y, t, R);
        }
      }

      // Popping bubbles (animación)
      for (const pb of poppingBubbles) {
        const progress = 1 - pb.timer / pb.duration;
        const scale = 1 + progress * 0.3;
        const alpha = 1 - progress * 0.6;
        drawBubble(cctx, pb.x, pb.y, pb.color, R * scale, alpha);
      }

      // Falling bubbles
      for (const fb of fallingBubbles) {
        drawBubble(cctx, fb.x, fb.y, fb.color, R);
      }

      // Aim preview
      if (phase === 'playing' && !flying && running && shouldShowAim()) {
        const pts = computePreview();
        if (pts.length >= 2) {
          cctx.strokeStyle = isIncognito() ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.35)';
          cctx.lineWidth = 2;
          cctx.setLineDash([6, 6]);
          cctx.beginPath();
          cctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) cctx.lineTo(pts[i].x, pts[i].y);
          cctx.stroke();
          cctx.setLineDash([]);
        }
      }

      // Flying bubble
      if (flying) drawBubble(cctx, flying.x, flying.y, flying.color, R);

      // Shooter
      if (running && phase !== 'finished') {
        drawBubble(cctx, SHOOTER_X, SHOOTER_Y, currentColor, R);
        cctx.strokeStyle = isIncognito() ? 'rgba(0,0,0,0.2)' : 'rgba(148,163,184,0.6)';
        cctx.lineWidth = 2;
        cctx.beginPath();
        cctx.arc(SHOOTER_X, SHOOTER_Y, R + 4, 0, Math.PI * 2);
        cctx.stroke();
      }

      // Particles
      for (const p of particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        cctx.globalAlpha = alpha;
        cctx.fillStyle = colorOf(p.colorKey);
        if (!isIncognito()) { cctx.shadowColor = cctx.fillStyle; cctx.shadowBlur = 8; }
        cctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size);
        cctx.shadowBlur = 0;
      }
      cctx.globalAlpha = 1;

      // Floating texts
      cctx.font = 'bold 18px sans-serif';
      cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
      for (const f of floatingTexts) {
        cctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        cctx.fillStyle = f.color;
        if (!isIncognito()) { cctx.shadowColor = f.color; cctx.shadowBlur = 12; }
        cctx.fillText(f.text, f.x, f.y);
        cctx.shadowBlur = 0;
      }
      cctx.globalAlpha = 1;
      cctx.textAlign = 'left'; cctx.textBaseline = 'alphabetic';
      cctx.restore();
    }

    function spawnPopParticles(x, y, colorKey) {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 80 + Math.random() * 180;
        particles.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80,
          life: 0.5 + Math.random() * 0.3, maxLife: 0.8,
          size: 3 + Math.random() * 4, colorKey,
        });
      }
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
            A().beep(660, 0.1, 'sine', 0.05);
            countdownTimer = 700;
          } else if (countdownStep === 4) {
            el.textContent = '¡YA!';
            el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
            A().beep(990, 0.15, 'sine', 0.06);
            countdownTimer = 500;
          } else {
            el.classList.add('hidden');
            phase = 'playing'; lastTime = performance.now();
          }
        }
        return;
      }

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

      // Flying
      if (flying) {
        const slowFactor = slowTimer > 0 ? 0.5 : 1;
        let steps = 3;
        for (let s = 0; s < steps; s++) {
          flying.x += flying.vx * slowFactor / steps;
          flying.y += flying.vy * slowFactor / steps;
          if (flying.x - R < 0) { flying.x = R; flying.vx = -flying.vx; A().beep(700, 0.03, 'sine', 0.03); }
          if (flying.x + R > WIDTH) { flying.x = WIDTH - R; flying.vx = -flying.vx; A().beep(700, 0.03, 'sine', 0.03); }
          if (flying.y - R <= TOP_BAR) {
            placeBubble(flying.color, flying.x, TOP_BAR + R);
            flying = null; break;
          }
          let hit = false;
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < colsInRow(r); c++) {
              if (!grid[r] || !grid[r][c]) continue;
              const cen = cellCenter(r, c);
              if (circleCollide(flying.x, flying.y, R * 0.9, cen.x, cen.y, R)) {
                placeBubble(flying.color, flying.x, flying.y, r, c);
                flying = null; hit = true; break;
              }
            }
            if (hit) break;
          }
          if (!flying) break;
        }
      }

      // Popping
      for (let i = poppingBubbles.length - 1; i >= 0; i--) {
        poppingBubbles[i].timer -= dt;
        if (poppingBubbles[i].timer <= 0) {
          const pb = poppingBubbles[i];
          spawnPopParticles(pb.x, pb.y, pb.color);
          poppingBubbles.splice(i, 1);
        }
      }
      // Falling
      for (let i = fallingBubbles.length - 1; i >= 0; i--) {
        const fb = fallingBubbles[i];
        fb.vy += 900 * dt;
        fb.x += fb.vx * dt;
        fb.y += fb.vy * dt;
        if (fb.y > HEIGHT + 50) fallingBubbles.splice(i, 1);
      }
      // Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      // Floating texts
      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const f = floatingTexts[i];
        f.y += f.vy * dt; f.life -= dt;
        if (f.life <= 0) floatingTexts.splice(i, 1);
      }
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    }

    function updateDangerState() {
      const wrap = $('pb-canvas-wrap');
      let hasNear = false;
      for (let r = ROWS - 4; r < ROWS; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (grid[r] && grid[r][c]) { hasNear = true; break; }
        }
        if (hasNear) break;
      }
      wrap.classList.toggle('danger', hasNear && phase === 'playing');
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
      updateDangerState();
      requestAnimationFrame(loop);
    }

    function finish(won) {
      if (!running) return;
      running = false; phase = 'finished';
      if (!won) {
        dead = true; $('pb-eliminated').classList.remove('hidden');
        A().beep(200, 0.3, 'sawtooth', 0.08);
        setTimeout(() => A().beep(150, 0.4, 'sawtooth', 0.08), 150);
      }
      sendState(true);
      if (mode !== 'coop' && !won) socket.emit('game:over');
      $('pb-countdown').classList.add('hidden');
           if (mode === 'duel') callbacks.onGameOver(won, score);
      else if (!won) callbacks.toast('💀 Eliminado. Esperando...', 'error');
      else callbacks.onGameOver(true, score);
    }

    function togglePause() {
      if (!running || phase !== 'playing') return;
      paused = !paused;
      $('pb-pause').classList.toggle('hidden', !paused);
      lastTime = performance.now();
    }
    $('pb-pause-btn').onclick = togglePause;

    // Input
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
      if (e.key === 'c' || e.key === 'C') { swapBubbles(); return; }
      if (e.key === ' ') { shoot(); return; }
      const delta = AIM_SPEED_DEG * Math.PI / 180;
      if (e.key === 'ArrowLeft' || e.key === 'a') aimAngle -= delta;
      else if (e.key === 'ArrowRight' || e.key === 'd') aimAngle += delta;
      if (invertTimer > 0) aimAngle = -aimAngle;
      if (aimAngle < -MAX_ANGLE) aimAngle = -MAX_ANGLE;
      if (aimAngle > MAX_ANGLE) aimAngle = MAX_ANGLE;
    }
    window.addEventListener('keydown', onKeyDown);

    function pointToAngle(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = WIDTH / rect.width, scaleY = HEIGHT / rect.height;
      const x = (clientX - rect.left) * scaleX;
      const y = (clientY - rect.top) * scaleY;
      const dx = x - SHOOTER_X, dy = SHOOTER_Y - y;
      let a = Math.atan2(dx, dy);
      if (a < -MAX_ANGLE) a = -MAX_ANGLE;
      if (a > MAX_ANGLE) a = MAX_ANGLE;
      aimAngle = invertTimer > 0 ? -a : a;
    }

    canvas.addEventListener('mousemove', e => {
      if (!running || phase !== 'playing' || paused) return;
      pointToAngle(e.clientX, e.clientY);
    });
    canvas.addEventListener('click', () => shoot());

    // Touch drag to aim + shoot
    canvas.addEventListener('touchstart', e => {
      if (!running || phase !== 'playing' || paused) return;
      e.preventDefault();
      dragAiming = true;
      pointToAngle(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: false });
    canvas.addEventListener('touchmove', e => {
      if (!dragAiming) return;
      e.preventDefault();
      pointToAngle(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: false });
    canvas.addEventListener('touchend', e => {
      if (!dragAiming) return;
      e.preventDefault();
      dragAiming = false;
      shoot();
    }, { passive: false });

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
      aimAngle -= AIM_SPEED_DEG * Math.PI / 180;
      if (invertTimer > 0) aimAngle = -aimAngle;
      if (aimAngle < -MAX_ANGLE) aimAngle = -MAX_ANGLE;
      if (aimAngle > MAX_ANGLE) aimAngle = MAX_ANGLE;
    }, true);
    bindMobileBtn('pb-btn-right', () => {
      aimAngle += AIM_SPEED_DEG * Math.PI / 180;
      if (invertTimer > 0) aimAngle = -aimAngle;
      if (aimAngle < -MAX_ANGLE) aimAngle = -MAX_ANGLE;
      if (aimAngle > MAX_ANGLE) aimAngle = MAX_ANGLE;
    }, true);
    bindMobileBtn('pb-btn-swap', () => swapBubbles(), false);
    bindMobileBtn('pb-btn-shoot', () => shoot(), false);

    // Init
    countdownStep = 0; countdownTimer = 100; phase = 'countdown';
    $('pb-countdown').classList.remove('hidden');
    lastTime = performance.now();
    requestAnimationFrame(loop);
    sendState(true);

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
          const won = payload.playerId === myId;
          if (won) {
            if (running) finish(true);
            else callbacks.onGameOver(true, score);
          } else {
            const wasRunning = running;
            running = false; phase = 'finished';
            if (wasRunning) callbacks.toast(`👑 Ganador: ${payload.name}`, 'info');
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
