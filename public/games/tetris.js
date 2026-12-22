(() => {
window.GameModules = window.GameModules || {};

const SHAPES = {
  I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  O: [[1,1],[1,1]],
  T: [[0,1,0],[1,1,1],[0,0,0]],
  S: [[0,1,1],[1,1,0],[0,0,0]],
  Z: [[1,1,0],[0,1,1],[0,0,0]],
  J: [[1,0,0],[1,1,1],[0,0,0]],
  L: [[0,0,1],[1,1,1],[0,0,0]],
};
const SPELLS = {
  rayo:      { icon:'⚡', name:'Rayo',      type:'attack',  desc:'+3 basura' },
  terremoto: { icon:'🧱', name:'Terremoto', type:'attack',  desc:'+2 doble hueco' },
  congelar:  { icon:'❄️', name:'Congelar',  type:'attack',  desc:'Ralentiza 6s' },
  invertir:  { icon:'🔄', name:'Invertir',  type:'attack',  desc:'Invertir 5s' },
  escudo:    { icon:'🛡️', name:'Escudo',    type:'defense', desc:'Bloquea 1 basura' },
};
const SPELL_KEYS = Object.keys(SPELLS);

const COLS = 10, ROWS = 20, CELL = 28;
const DAS_MS = 130, ARR_MS = 30;
const LOCK_DELAY_MS = 500, MAX_LOCK_RESETS = 15;
const LINE_CLEAR_MS = 300, SOFT_DROP_FACTOR = 0.05;
const COLORS_T = { I:'#67e8f9', O:'#ffdd57', T:'#a855f7', S:'#22c55e', Z:'#f43f5e', J:'#3b82f6', L:'#fb923c', G:'#64748b', M:'#f472b6' };
const COLORS_GRAY = { I:'#4a4a4a', O:'#555555', T:'#606060', S:'#6a6a6a', Z:'#3a3a3a', J:'#757575', L:'#808080', G:'#aaaaaa', M:'#222222' };

function isIncognito() { return document.body.classList.contains('incognito'); }
function bgColor() { return isIncognito() ? '#ffffff' : '#0a0e1a'; }
function gridColor() { return isIncognito() ? 'rgba(0,0,0,0.06)' : 'rgba(59,130,246,0.08)'; }
function blockColor(t) {
  const pal = isIncognito() ? COLORS_GRAY : COLORS_T;
  return pal[t] || '#999';
}
function A() { return window.PortalAudio || { beep() {} }; }

window.GameModules.tetris = {
  id: 'tetris',
  name: 'Neon Tetris',
  icon: '🧱',
  description: 'El clásico con hechizos',
  modes: [
    { id: 'duel', name: '⚔️ Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
    { id: 'royale', name: '👑 Battle Royale', minPlayers: 2, maxPlayers: 4 },
    { id: 'coop', name: '🤝 Cooperativo', minPlayers: 2, maxPlayers: 4 },
  ],
  options: [
    { id: 'items', name: '✨ Objetos mágicos', type: 'checkbox', default: false },
  ],
  controls: [
    { key: '← → / A D', desc: 'Mover pieza' },
    { key: '↑ / W', desc: 'Rotar' },
    { key: '↓ / S', desc: 'Caída suave' },
    { key: 'Espacio', desc: 'Caída instantánea' },
    { key: 'C', desc: 'Guardar pieza (hold)' },
    { key: 'P / Esc', desc: 'Pausa' },
    { key: '1 / 2 / 3', desc: 'Usar objeto mágico' },
    { key: 'Tab', desc: 'Cambiar objetivo' },
  ],
  mount(ctx) {
    const { container, socket, players, myId, mode, options, callbacks } = ctx;
    const itemsEnabled = !!options.items;
    const opponents = players.filter(p => p.id !== myId);
    const me = players.find(p => p.id === myId);

    container.innerHTML = `
      <div class="game-layout">
        <aside class="side-panel">
          <div class="side-block">
            <div class="side-label">SIGUIENTE</div>
            <canvas id="tt-next" class="mini-canvas" width="96" height="96"></canvas>
          </div>
          <div class="side-block">
            <div class="side-label">GUARDADA</div>
            <canvas id="tt-hold" class="mini-canvas" width="96" height="96"></canvas>
          </div>
          <div class="side-block stats-block">
            <div class="stat-row"><span>PUNTOS</span><span id="tt-score">0</span></div>
            <div class="stat-row"><span>LÍNEAS</span><span id="tt-lines">0</span></div>
            <div class="stat-row"><span>NIVEL</span><span id="tt-level">1</span></div>
          </div>
          <div id="tt-effects" class="effects-box"></div>
          <button id="tt-pause-btn" class="btn-pause-side">⏸ Pausa</button>
        </aside>
        <div class="board-wrap">
          <div class="board-title"><span>${me ? escapeHtml(me.name) : 'Tú'}</span></div>
          <div class="board-canvas-wrap" id="tt-board-wrap">
            <canvas id="tt-board"></canvas>
            <div id="tt-incoming" class="incoming-garbage hidden">
              <div class="garbage-bar"><div class="garbage-fill"></div></div>
              <div class="garbage-text">⚠️ +0</div>
            </div>
            <div id="tt-eliminated" class="eliminated-overlay hidden">💀 ELIMINADO</div>
            <div id="tt-countdown" class="countdown-overlay hidden"></div>
            <div id="tt-reconnect" class="reconnect-overlay hidden">
              <div><div class="reconnect-spinner"></div><div class="reconnect-text">RECONECTANDO...</div></div>
            </div>
            <div id="tt-pause" class="pause-overlay hidden">
              <div><div class="pause-title">⏸ PAUSA</div><div class="pause-hint">Pulsa P para continuar</div></div>
            </div>
          </div>
          <div id="tt-target-row" class="target-row hidden"></div>
          <div id="tt-magic-bar" class="magic-bar hidden">
            ${[0,1,2].map(i => `
              <div class="item-slot empty" data-slot="${i}">
                <span class="slot-key">${i+1}</span><span class="slot-type"></span>
                <span class="slot-icon">·</span><span class="slot-name"></span><span class="slot-desc"></span>
              </div>
            `).join('')}
          </div>
          <div class="my-controls-hint desktop-hint">← → mover · ↑ girar · ↓ suave · Espacio caída · C hold · P pausa</div>
          <div class="my-controls-hint mobile-hint">Usa los botones para moverte</div>
          <div id="tt-mobile" class="mobile-controls">
            <button id="tt-btn-left" class="mbtn">◀</button>
            <button id="tt-btn-rotate" class="mbtn">⟳</button>
            <button id="tt-btn-right" class="mbtn">▶</button>
            <button id="tt-btn-down" class="mbtn">▼</button>
            <button id="tt-btn-drop" class="mbtn">⤓</button>
            <button id="tt-btn-hold" class="mbtn">H</button>
          </div>
        </div>
        <div class="opponents-wrap" id="tt-opponents"></div>
      </div>
    `;

    const $ = id => document.getElementById(id);
    const oppWrap = $('tt-opponents');
    const canvas = $('tt-board');
    canvas.width = COLS * CELL;
    canvas.height = ROWS * CELL;
    const cctx = canvas.getContext('2d');

    const oppState = {};
    const cellSizeOpp = opponents.length === 1 ? 16 : opponents.length === 2 ? 12 : 9;
    let selectedTargetId = opponents.length ? opponents[0].id : null;

    function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

    opponents.forEach(opp => {
      const panel = document.createElement('div');
      panel.className = 'opponent-panel';
      panel.dataset.id = opp.id;
      panel.innerHTML = `
        <span class="opp-target-badge">🎯</span>
        <div class="opp-header">
          <span class="opp-name">${escapeHtml(opp.name)}</span>
          <span class="opp-stats-mini">0 · 0L</span>
        </div>
        <div class="opp-effects"></div>
        <canvas class="opp-canvas"></canvas>
      `;
      const oc = panel.querySelector('canvas');
      oc.width = COLS * cellSizeOpp;
      oc.height = ROWS * cellSizeOpp;
      panel.addEventListener('click', () => selectTarget(opp.id));
      oppWrap.appendChild(panel);
      oppState[opp.id] = {
        name: opp.name,
        board: Array.from({length: ROWS}, () => Array(COLS).fill(null)),
        score: 0, lines: 0, dead: false, disconnected: false,
        effects: {}, cellSize: cellSizeOpp, canvas: oc, ctx: oc.getContext('2d'),
      };
      renderOpponent(opp.id);
    });

    let board = Array.from({length: ROWS}, () => Array(COLS).fill(null));
    let current = null, next = null, hold = null, canHold = true;
    let score = 0, lines = 0, level = 1;
    let dropTimer = 0, dropDelay = 800;
    let lockTimer = 0, lockResets = 0, grounded = false;
    let running = true, dead = false, paused = false;
    let phase = 'countdown', countdownTimer = 100, countdownStep = 0;
    let lastTime = performance.now();
    let lastStateSent = 0, combo = 0;
    let invertedTimer = 0, slowTimer = 0, shieldCharges = 0;
    let pendingGarbage = 0, pendingGarbageTimer = 0, pendingHoles = 1;
    let particles = [], floatingTexts = [], flashRows = [];
    let shakeTime = 0, shakeMag = 0, effectsUiTimer = 0;

    let bag = [];
    function refillBag() {
      const pieces = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
      for (let i = pieces.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
      }
      bag = pieces;
    }

    let leftState = 'idle', rightState = 'idle';
    let leftHeldTime = 0, rightHeldTime = 0;
    let leftRepeatTime = 0, rightRepeatTime = 0;
    let softDropActive = false;
    let clearingPhase = false, clearingRows = [], clearingTimer = 0;

    const inventory = [null, null, null];
    renderInventory();
    $('tt-magic-bar').classList.toggle('hidden', !itemsEnabled);
    $('tt-target-row').classList.toggle('hidden', !itemsEnabled);
    renderTargetRow();
    updateTargetVisuals();

    function renderInventory() {
      document.querySelectorAll('.item-slot').forEach((el, i) => {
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
      if (!itemsEnabled) return;
      const idx = inventory.indexOf(null);
      if (idx === -1) return;
      const key = SPELL_KEYS[Math.floor(Math.random() * SPELL_KEYS.length)];
      inventory[idx] = key; renderInventory();
      callbacks.toast(`✨ ¡${SPELLS[key].icon} ${SPELLS[key].name}!`, 'success');
      A().beep(800, 0.1, 'sine', 0.05);
    }
    function renderTargetRow() {
      const row = $('tt-target-row');
      if (!itemsEnabled) { row.innerHTML = ''; return; }
      row.innerHTML = `<span class="target-label">🎯 Objetivo:</span>` +
        opponents.map(o => {
          const dead = oppState[o.id] && oppState[o.id].dead;
          return `<button class="target-chip ${o.id === selectedTargetId ? 'selected' : ''} ${dead ? 'dead' : ''}" data-id="${o.id}" ${dead ? 'disabled' : ''}>${escapeHtml(o.name)}</button>`;
        }).join('');
      row.querySelectorAll('button').forEach(b => b.onclick = () => selectTarget(b.dataset.id));
    }
    function updateTargetVisuals() {
      document.querySelectorAll('.opponent-panel').forEach(p => {
        p.classList.toggle('targeted', itemsEnabled && p.dataset.id === selectedTargetId);
      });
      renderTargetRow();
    }
    function selectTarget(id) {
      if (!itemsEnabled) return;
      if (!oppState[id] || oppState[id].dead) return;
      selectedTargetId = id; updateTargetVisuals();
    }

    document.querySelectorAll('.item-slot').forEach(el => {
      el.onclick = () => useSpell(parseInt(el.dataset.slot, 10));
    });

    function useSpell(idx) {
      if (!itemsEnabled || !running || phase !== 'playing') return;
      const it = inventory[idx]; if (!it) return;
      if (it === 'escudo') {
        inventory[idx] = null; renderInventory();
        shieldCharges++; pendingGarbage = 0; pendingGarbageTimer = 0;
        $('tt-incoming').classList.add('hidden');
        callbacks.toast('🛡️ Escudo activado', 'success');
        A().beep(900, 0.15, 'sine', 0.06);
        renderEffectsBox(); return;
      }
      let target = selectedTargetId && oppState[selectedTargetId];
      if (!target || target.dead) {
        const aliveOpp = Object.keys(oppState).find(id => !oppState[id].dead);
        if (!aliveOpp) return;
        selectedTargetId = aliveOpp; updateTargetVisuals();
      }
      inventory[idx] = null; renderInventory();
      A().beep(800, 0.1, 'sine', 0.05);
      socket.emit('game:item-use', { item: it, targetId: selectedTargetId });
    }

    function shake(t, m) { shakeTime = Math.max(shakeTime, t); shakeMag = Math.max(shakeMag, m); }

    function randPiece() {
      if (itemsEnabled && Math.random() < 0.12) return { type: 'M', shape: [[1]], x: 4, y: 0 };
      if (bag.length === 0) refillBag();
      const k = bag.pop();
      return { type: k, shape: SHAPES[k].map(r => r.slice()), x: 3, y: k === 'I' ? -1 : 0 };
    }
    function collides(piece, dx = 0, dy = 0, shape = null) {
      const s = shape || piece.shape;
      for (let y = 0; y < s.length; y++) for (let x = 0; x < s[y].length; x++) {
        if (!s[y][x]) continue;
        const nx = piece.x + x + dx, ny = piece.y + y + dy;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
      return false;
    }
    function merge(piece) {
      for (let y = 0; y < piece.shape.length; y++) for (let x = 0; x < piece.shape[y].length; x++)
        if (piece.shape[y][x] && piece.y + y >= 0) board[piece.y + y][piece.x + x] = piece.type;
    }
    function encodeBoard() {
      const temp = board.map(r => r.slice());
      if (current) for (let y = 0; y < current.shape.length; y++) for (let x = 0; x < current.shape[y].length; x++)
        if (current.shape[y][x]) {
          const ny = current.y + y, nx = current.x + x;
          if (ny >= 0 && ny < ROWS && nx >= 0 && nx < COLS) temp[ny][nx] = current.type;
        }
      let out = ''; for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) out += temp[y][x] || '.';
      return out;
    }
    function sendState(force = false) {
      if (!force && !running) return;
      const now = performance.now();
      if (!force && now - lastStateSent < 150) return;
      lastStateSent = now;
      $('tt-score').textContent = score;
      $('tt-lines').textContent = lines;
      $('tt-level').textContent = level;
      socket.emit('game:state', {
        board: encodeBoard(), score, lines, dead,
        effects: {
          slow: slowTimer > 0 ? Math.round(slowTimer * 10) / 10 : 0,
          invert: invertedTimer > 0 ? Math.round(invertedTimer * 10) / 10 : 0,
          shield: shieldCharges,
        },
      });
    }
    function tryMove(dx) {
      if (!current || clearingPhase) return;
      if (collides(current, dx, 0)) return;
      current.x += dx;
      if (grounded && lockResets < MAX_LOCK_RESETS) { lockTimer = 0; lockResets++; }
    }
    function tryRotate() {
      if (!current || clearingPhase || current.type === 'M' || current.type === 'O') return;
      const r = rotateCW(current.shape);
      for (const k of [0, -1, 1, -2, 2]) {
        if (!collides(current, k, 0, r)) {
          current.shape = r; current.x += k;
          if (grounded && lockResets < MAX_LOCK_RESETS) { lockTimer = 0; lockResets++; }
          A().beep(500, 0.04, 'square', 0.03);
          return;
        }
      }
    }
    function hardDrop() {
      if (!current || clearingPhase) return;
      let d = 0;
      while (!collides(current, 0, 1)) { current.y++; d++; }
      score += d * 2;
      A().beep(200, 0.06, 'square', 0.05);
      lock();
    }
    function holdPiece() {
      if (!canHold || !current || clearingPhase) return;
      if (current.type === 'M') return;
      const t = current.type;
      if (hold) {
        const h = hold; hold = t;
        current = { type: h, shape: SHAPES[h].map(r => r.slice()), x: 3, y: h === 'I' ? -1 : 0 };
      } else { hold = t; current = next; next = randPiece(); }
      canHold = false; lockResets = 0; grounded = false; lockTimer = 0;
      A().beep(600, 0.05, 'square', 0.04);
      updatePreviews();
      if (collides(current)) finish(false);
    }
    function spawn() {
      current = next || randPiece(); next = randPiece();
      canHold = true; lockResets = 0; grounded = false; lockTimer = 0;
      if (current.type === 'M') { current.x = Math.floor((COLS - 1) / 2); current.y = 0; }
      updatePreviews();
      if (collides(current)) finish(false);
    }
    function lock() {
      const wasMagic = current.type === 'M';
      merge(current);
      A().beep(250, 0.05, 'square', 0.04);
      if (wasMagic && itemsEnabled) {
        giveRandomSpell();
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (board[y][x] === 'M') board[y][x] = null;
      }
      const cleared = clearLines();
      if (!cleared) spawn();
      sendState(true);
    }
    function clearLines() {
      const clearedRows = [];
      for (let y = ROWS - 1; y >= 0; y--) if (board[y].every(c => c)) clearedRows.push(y);
      if (!clearedRows.length) { combo = 0; return false; }
      clearingPhase = true; clearingRows = clearedRows; clearingTimer = LINE_CLEAR_MS; current = null;
      const n = clearedRows.length;
      A().arpeggio(n >= 4 ? [660, 880, 1100, 1320] : n === 3 ? [660, 880, 1100] : n === 2 ? [660, 880] : [660], 0.08);
      for (const y of clearedRows) {
        for (let x = 0; x < COLS; x++) {
          const t = board[y][x]; if (!t) continue;
          for (let k = 0; k < 3; k++) particles.push({
            x: x * CELL + CELL / 2, y: y * CELL + CELL / 2,
            vx: (Math.random() - 0.5) * 320, vy: (Math.random() - 0.5) * 320 - 80,
            life: 0.45 + Math.random() * 0.35, maxLife: 0.8, type: t, size: 3 + Math.random() * 4,
          });
        }
        flashRows.push({ y, life: 0.4 });
      }
      shake(0.12, 5);
      return true;
    }
        function finishClear() {
      const rowsToRemove = new Set(clearingRows);
      const newBoard = [];
      for (let y = 0; y < ROWS; y++) {
        if (!rowsToRemove.has(y)) newBoard.push(board[y]);
      }
      while (newBoard.length < ROWS) newBoard.unshift(Array(COLS).fill(null));
      board = newBoard;

      const cleared = clearingRows.length;
      combo++;
      const gained = [0, 100, 300, 500, 800][cleared] * level;
      score += gained; lines += cleared;
      level = Math.floor(lines / 10) + 1;
      dropDelay = Math.max(80, 800 - (level - 1) * 70);
      const avgY = clearingRows.reduce((a, b) => a + b, 0) / cleared;
      floatingTexts.push({ x: (COLS * CELL) / 2, y: avgY * CELL + CELL / 2, text: `+${gained}`, colorType: 'O', life: 0.9, maxLife: 0.9, vy: -45 });
      if (combo > 1) floatingTexts.push({ x: (COLS * CELL) / 2, y: avgY * CELL - 12, text: `COMBO x${combo}`, colorType: 'Z', life: 1.0, maxLife: 1.0, vy: -35 });
      if (itemsEnabled && (lines % 3 === 0 || cleared >= 3)) giveRandomSpell();
      if (mode !== 'coop') {
        const baseGarbage = [0, 0, 1, 2, 4][cleared] || 0;
        let comboBonus = 0;
        if (combo >= 2) comboBonus = 1;
        if (combo >= 4) comboBonus = 2;
        const garbage = Math.min(6, baseGarbage + comboBonus);
        if (garbage > 0) {
          const payload = { lines: garbage, holes: 1 };
          if (itemsEnabled && selectedTargetId && oppState[selectedTargetId] && !oppState[selectedTargetId].dead) {
            payload.targetId = selectedTargetId;
          }
          socket.emit('game:garbage', payload);
        }
      }
      clearingPhase = false; clearingRows = [];
      spawn(); sendState(true);
    }
    function receiveGarbage(n, holes = 1) {
      if (!running) return;
      if (shieldCharges > 0) {
        shieldCharges--;
        callbacks.toast('🛡️ ¡Escudo bloquea!', 'success');
        A().beep(900, 0.15, 'sine', 0.06);
        renderEffectsBox(); return;
      }
      pendingGarbage += n;
      pendingHoles = Math.max(pendingHoles, holes);
      pendingGarbageTimer = 0.8;
      A().beep(150, 0.15, 'sawtooth', 0.06);
      const el = $('tt-incoming');
      el.querySelector('.garbage-text').textContent = `⚠️ +${pendingGarbage}`;
      const pct = Math.min(100, (pendingGarbage / 5) * 100);
      el.querySelector('.garbage-fill').style.width = pct + '%';
      el.classList.remove('hidden');
    }
    function applyPendingGarbage(n, holes = 1) {
      for (let i = 0; i < n; i++) {
        let gap2 = -1;
        if (holes >= 2) gap2 = Math.floor(Math.random() * COLS);
        const gap = Math.floor(Math.random() * COLS);
        const row = Array.from({length: COLS}, (_, x) => {
          if (x === gap) return null;
          if (holes >= 2 && x === gap2) return null;
          return 'G';
        });
        board.shift(); board.push(row);
      }
      shake(0.1, 4);
      if (board[0].some(c => c)) finish(false);
      sendState(true);
    }
    function receiveItemEffect(type, fromName) {
      if (!running || phase !== 'playing') return;
      A().beep(150, 0.15, 'sawtooth', 0.06);
      if (type === 'rayo') { callbacks.toast(`⚡ ${fromName} te lanza Rayo`, 'error'); receiveGarbage(3, 1); }
      else if (type === 'terremoto') { callbacks.toast(`🧱 ${fromName} lanza Terremoto`, 'error'); receiveGarbage(2, 2); }
      else if (type === 'congelar') { slowTimer = 6; callbacks.toast(`❄️ Congelado 6s`, 'error'); renderEffectsBox(); }
      else if (type === 'invertir') { invertedTimer = 5; callbacks.toast(`🔄 Controles invertidos`, 'error'); renderEffectsBox(); }
    }

    function renderEffectsBox() {
      const box = $('tt-effects');
      let html = '';
      if (slowTimer > 0) html += `<span class="effect-badge slow">❄️ ${Math.ceil(slowTimer)}s</span>`;
      if (invertedTimer > 0) html += `<span class="effect-badge invert">🔄 ${Math.ceil(invertedTimer)}s</span>`;
      if (shieldCharges > 0) html += `<span class="effect-badge shield">🛡️ x${shieldCharges}</span>`;
      box.innerHTML = html;
    }

    function rotateCW(m) {
      const N = m.length;
      return m.map((row, y) => row.map((_, x) => m[N - 1 - x][y]));
    }
    function decodeBoard(str) {
      const b = []; let i = 0;
      for (let y = 0; y < ROWS; y++) {
        const row = [];
        for (let x = 0; x < COLS; x++) { const c = str[i++] || '.'; row.push(c === '.' ? null : c); }
        b.push(row);
      }
      return b;
    }
    function drawMiniPiece(cv, piece) {
      if (!cv) return;
      const c2 = cv.getContext('2d');
      c2.clearRect(0, 0, cv.width, cv.height);
      c2.fillStyle = bgColor(); c2.fillRect(0, 0, cv.width, cv.height);
      const g = cv.width / 4;
      c2.strokeStyle = gridColor();
      for (let i = 1; i < 4; i++) {
        c2.beginPath(); c2.moveTo(i*g, 0); c2.lineTo(i*g, cv.height); c2.stroke();
        c2.beginPath(); c2.moveTo(0, i*g); c2.lineTo(cv.width, i*g); c2.stroke();
      }
      if (!piece) return;
      const s = piece.shape;
      let minX = 99, maxX = -1, minY = 99, maxY = -1;
      for (let y = 0; y < s.length; y++) for (let x = 0; x < s[y].length; x++) if (s[y][x]) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      if (maxX < 0) return;
      const w = maxX - minX + 1, h = maxY - minY + 1;
      const cell = Math.min(Math.floor((cv.width - 12) / w), Math.floor((cv.height - 12) / h), 22);
      const sx = (cv.width - w * cell) / 2, sy = (cv.height - h * cell) / 2;
      const color = blockColor(piece.type);
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) if (s[y][x]) {
        const px = sx + (x - minX) * cell, py = sy + (y - minY) * cell;
        if (!isIncognito()) { c2.shadowColor = color; c2.shadowBlur = 8; }
        c2.fillStyle = color; c2.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        c2.shadowBlur = 0;
        c2.fillStyle = isIncognito() ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.3)';
        c2.fillRect(px + 2, py + 2, cell - 4, 3);
      }
    }
    function updatePreviews() {
      drawMiniPiece($('tt-next'), next);
      drawMiniPiece($('tt-hold'), hold ? { type: hold, shape: SHAPES[hold] } : null);
    }
    function renderOpponent(playerId) {
      const opp = oppState[playerId]; if (!opp) return;
      const { ctx, canvas, board, cellSize } = opp;
      const W = canvas.width, H = canvas.height;
      ctx.fillStyle = bgColor(); ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = gridColor(); ctx.lineWidth = 1;
      for (let i = 0; i <= COLS; i++) { ctx.beginPath(); ctx.moveTo(i*cellSize, 0); ctx.lineTo(i*cellSize, H); ctx.stroke(); }
      for (let i = 0; i <= ROWS; i++) { ctx.beginPath(); ctx.moveTo(0, i*cellSize); ctx.lineTo(W, i*cellSize); ctx.stroke(); }
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const t = board[y][x]; if (!t) continue;
        ctx.fillStyle = blockColor(t);
        ctx.fillRect(x*cellSize + 1, y*cellSize + 1, cellSize - 2, cellSize - 2);
      }
      if (opp.dead) {
        ctx.fillStyle = isIncognito() ? 'rgba(255,255,255,0.85)' : 'rgba(10,14,26,0.75)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = isIncognito() ? '#555' : '#f43f5e';
        ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (!isIncognito()) ctx.fillText('💀', W/2, H/2 - 14);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(opp.disconnected ? 'DESCONECTADO' : 'TOP OUT', W/2, isIncognito() ? H/2 : H/2 + 14);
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

    function drawBlock(x, y, color) {
      cctx.fillStyle = color;
      if (!isIncognito()) { cctx.shadowColor = color; cctx.shadowBlur = 8; }
      cctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
      cctx.shadowBlur = 0;
      cctx.fillStyle = isIncognito() ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.3)';
      cctx.fillRect(x * CELL + 2, y * CELL + 2, CELL - 4, 4);
    }
    function render() {
      let ox = 0, oy = 0;
      if (shakeTime > 0) {
        const m = shakeMag * Math.min(1, shakeTime / 0.2);
        ox = (Math.random() - 0.5) * m; oy = (Math.random() - 0.5) * m;
      }
      cctx.save(); cctx.translate(ox, oy);
      cctx.fillStyle = bgColor();
      cctx.fillRect(-10, -10, COLS * CELL + 20, ROWS * CELL + 20);
      cctx.strokeStyle = gridColor();
      for (let i = 0; i <= COLS; i++) { cctx.beginPath(); cctx.moveTo(i*CELL, 0); cctx.lineTo(i*CELL, ROWS*CELL); cctx.stroke(); }
      for (let i = 0; i <= ROWS; i++) { cctx.beginPath(); cctx.moveTo(0, i*CELL); cctx.lineTo(COLS*CELL, i*CELL); cctx.stroke(); }
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
        if (board[y][x]) drawBlock(x, y, blockColor(board[y][x]));
      if (current) {
        let gy = 0;
        while (!collides(current, 0, gy + 1)) gy++;
        cctx.strokeStyle = blockColor(current.type);
        cctx.globalAlpha = 0.3; cctx.lineWidth = 2;
        for (let y = 0; y < current.shape.length; y++) for (let x = 0; x < current.shape[y].length; x++)
          if (current.shape[y][x] && current.y + y + gy >= 0)
            cctx.strokeRect((current.x + x)*CELL + 2, (current.y + y + gy)*CELL + 2, CELL - 4, CELL - 4);
        cctx.globalAlpha = 1;
        for (let y = 0; y < current.shape.length; y++) for (let x = 0; x < current.shape[y].length; x++)
          if (current.shape[y][x] && current.y + y >= 0)
            drawBlock(current.x + x, current.y + y, blockColor(current.type));
      }
      for (const fr of flashRows) {
        cctx.fillStyle = isIncognito() ? `rgba(0,0,0,${Math.max(0, fr.life / 0.4) * 0.3})` : `rgba(255,255,255,${Math.max(0, fr.life / 0.4) * 0.85})`;
        cctx.fillRect(0, fr.y * CELL, COLS * CELL, CELL);
      }
      for (const p of particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        const color = blockColor(p.type);
        cctx.globalAlpha = alpha; cctx.fillStyle = color;
        if (!isIncognito()) { cctx.shadowColor = color; cctx.shadowBlur = 8; }
        cctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size);
        cctx.shadowBlur = 0;
      }
      cctx.globalAlpha = 1;
      cctx.font = 'bold 20px sans-serif';
      cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
      for (const f of floatingTexts) {
        cctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        const color = blockColor(f.colorType);
        cctx.fillStyle = color;
        if (!isIncognito()) { cctx.shadowColor = color; cctx.shadowBlur = 12; }
        cctx.fillText(f.text, f.x, f.y);
        cctx.shadowBlur = 0;
      }
      cctx.globalAlpha = 1;
      cctx.textAlign = 'left'; cctx.textBaseline = 'alphabetic';
      cctx.restore();
    }
    function updateDangerState() {
      const wrap = $('tt-board-wrap');
      let topRow = ROWS;
      for (let y = 0; y < ROWS; y++) if (board[y].some(c => c)) { topRow = y; break; }
      const height = ROWS - topRow;
      wrap.classList.toggle('danger', height >= 15 && phase === 'playing');
    }

    function update(dt) {
      if (countdownTimer > 0) {
        countdownTimer -= dt * 1000;
        if (countdownTimer <= 0) {
          countdownStep++;
          const el = $('tt-countdown');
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
      if (clearingPhase) {
        clearingTimer -= dt * 1000;
        if (clearingTimer <= 0) finishClear();
        return;
      }
      if (!current) return;

      const ms = dt * 1000;
      if (invertedTimer > 0) invertedTimer = Math.max(0, invertedTimer - dt);
      if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);
      if (pendingGarbageTimer > 0) {
        pendingGarbageTimer -= dt;
        if (pendingGarbageTimer <= 0 && pendingGarbage > 0) {
          const n = pendingGarbage, h = pendingHoles;
          pendingGarbage = 0; pendingHoles = 1;
          $('tt-incoming').classList.add('hidden');
          applyPendingGarbage(n, h);
        }
      }
      effectsUiTimer -= dt;
      if (effectsUiTimer <= 0) { effectsUiTimer = 0.1; renderEffectsBox(); }

      if (leftState === 'held') {
        leftHeldTime += ms;
        if (leftHeldTime >= DAS_MS) { leftState = 'repeating'; tryMove(-1); leftRepeatTime = 0; }
      } else if (leftState === 'repeating') {
        leftRepeatTime += ms;
        while (leftRepeatTime >= ARR_MS) { leftRepeatTime -= ARR_MS; tryMove(-1); }
      }
      if (rightState === 'held') {
        rightHeldTime += ms;
        if (rightHeldTime >= DAS_MS) { rightState = 'repeating'; tryMove(1); rightRepeatTime = 0; }
      } else if (rightState === 'repeating') {
        rightRepeatTime += ms;
        while (rightRepeatTime >= ARR_MS) { rightRepeatTime -= ARR_MS; tryMove(1); }
      }

      const willCollideDown = collides(current, 0, 1);
      if (willCollideDown && !grounded) { grounded = true; lockTimer = 0; }
      if (!willCollideDown) { grounded = false; lockTimer = 0; }
      if (grounded) {
        lockTimer += ms;
        if (lockTimer >= LOCK_DELAY_MS) lock();
      } else {
        dropTimer += ms;
        const effDelay = dropDelay * (slowTimer > 0 ? 2 : 1) * (softDropActive ? SOFT_DROP_FACTOR : 1);
        if (dropTimer >= effDelay) {
          dropTimer = 0;
          if (!collides(current, 0, 1)) { current.y++; if (softDropActive) score += 1; }
        }
      }
    }

    function animate(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const f = floatingTexts[i];
        f.y += f.vy * dt; f.life -= dt;
        if (f.life <= 0) floatingTexts.splice(i, 1);
      }
      for (let i = flashRows.length - 1; i >= 0; i--) {
        flashRows[i].life -= dt;
        if (flashRows[i].life <= 0) flashRows.splice(i, 1);
      }
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    }

    function finish(won) {
      if (!running) return;
      running = false; phase = 'finished';
      if (!won) { dead = true; $('tt-eliminated').classList.remove('hidden'); A().beep(200, 0.3, 'sawtooth', 0.08); setTimeout(() => A().beep(150, 0.4, 'sawtooth', 0.08), 150); }
      sendState(true);
      if (mode !== 'coop' && !won) socket.emit('game:over');
      $('tt-countdown').classList.add('hidden');
      updateDangerState();
            if (mode === 'duel' || mode === 'coop') {
        callbacks.onGameOver(won, score);
      } else if (!won) {
        callbacks.toast('💀 Eliminado. Esperando...', 'error');
      } else {
        // Battle Royale y has ganado
        callbacks.onGameOver(true, score);
      }
    }
    function togglePause() {
      if (!running || phase !== 'playing') return;
      paused = !paused;
      $('tt-pause').classList.toggle('hidden', !paused);
      lastTime = performance.now();
    }
    $('tt-pause-btn').onclick = togglePause;

    function onKeyDown(e) {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)) e.preventDefault();
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { togglePause(); return; }
      if (!running || phase !== 'playing' || paused) return;
      if (e.repeat) return;
      if (itemsEnabled) {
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
      }
      if (clearingPhase) return;
      let key = e.key;
      if (invertedTimer > 0) {
        if (key === 'ArrowLeft') key = 'ArrowRight';
        else if (key === 'ArrowRight') key = 'ArrowLeft';
        else if (key === 'a') key = 'd';
        else if (key === 'd') key = 'a';
      }
      if (key === 'ArrowLeft' || key === 'a') {
        if (leftState === 'idle') { tryMove(-1); leftState = 'held'; leftHeldTime = 0; leftRepeatTime = 0; }
      } else if (key === 'ArrowRight' || key === 'd') {
        if (rightState === 'idle') { tryMove(1); rightState = 'held'; rightHeldTime = 0; rightRepeatTime = 0; }
      } else if (key === 'ArrowUp' || key === 'w') tryRotate();
      else if (key === 'ArrowDown' || key === 's') softDropActive = true;
      else if (key === ' ') hardDrop();
      else if (key === 'c' || key === 'C') holdPiece();
    }
    function onKeyUp(e) {
      let key = e.key;
      if (invertedTimer > 0) {
        if (key === 'ArrowLeft') key = 'ArrowRight';
        else if (key === 'ArrowRight') key = 'ArrowLeft';
        else if (key === 'a') key = 'd';
        else if (key === 'd') key = 'a';
      }
      if (key === 'ArrowLeft' || key === 'a') { leftState = 'idle'; leftHeldTime = 0; leftRepeatTime = 0; }
      if (key === 'ArrowRight' || key === 'd') { rightState = 'idle'; rightHeldTime = 0; rightRepeatTime = 0; }
      if (key === 'ArrowDown' || key === 's') softDropActive = false;
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function bindMobileBtn(id, fn, repeat) {
      const btn = $(id); if (!btn) return;
      let int = null;
      const start = e => {
        e.preventDefault();
        if (!running || phase !== 'playing' || paused) return;
        fn();
        if (repeat) {
          clearInterval(int);
          int = setInterval(() => { if (running && phase === 'playing' && !paused) fn(); }, 60);
        }
      };
      const stop = e => { if (e) e.preventDefault(); clearInterval(int); int = null; };
      btn.onpointerdown = start; btn.onpointerup = stop;
      btn.onpointercancel = stop; btn.onpointerleave = stop;
      btn.oncontextmenu = e => e.preventDefault();
    }
    bindMobileBtn('tt-btn-left', () => tryMove(-1), true);
    bindMobileBtn('tt-btn-right', () => tryMove(1), true);
    bindMobileBtn('tt-btn-down', () => { if (current && !collides(current, 0, 1)) { current.y++; score += 1; } }, true);
    bindMobileBtn('tt-btn-rotate', () => tryRotate(), false);
    bindMobileBtn('tt-btn-drop', () => hardDrop(), false);
    bindMobileBtn('tt-btn-hold', () => holdPiece(), false);

    function loop(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!paused && !disconnected) {
        if (phase === 'playing' || phase === 'countdown') update(dt);
      }
      animate(dt);
      render();
      if (phase === 'playing' && now - lastStateSent > 150 && !paused && !disconnected) {
        lastStateSent = now; sendState(true);
      }
      updateDangerState();
      requestAnimationFrame(loop);
    }

    let disconnected = false;

    next = randPiece(); spawn(); sendState(true);
    countdownStep = 0; countdownTimer = 100; phase = 'countdown';
    $('tt-countdown').classList.remove('hidden');
    lastTime = performance.now();
    requestAnimationFrame(loop);

    return {
      destroy() {
        running = false;
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      },
      onEvent(ev, payload) {
        if (ev === 'state') {
          const opp = oppState[payload.playerId]; if (!opp) return;
          const wasDead = opp.dead;
          opp.board = decodeBoard(payload.board);
          opp.score = payload.score; opp.lines = payload.lines;
          opp.effects = payload.effects || {}; opp.dead = !!payload.dead;
          const panel = document.querySelector(`.opponent-panel[data-id="${payload.playerId}"]`);
          if (panel) {
            panel.querySelector('.opp-stats-mini').textContent = `${payload.score} · ${payload.lines}L`;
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
        $('tt-reconnect').classList.remove('hidden');
      },
      onReconnect() {
        disconnected = false; paused = false;
        $('tt-reconnect').classList.add('hidden');
        lastTime = performance.now();
      },
    };

    function onOpponentUpdate(playerId, isDead) {
      if (itemsEnabled) {
        if (selectedTargetId === playerId && isDead) {
          const nextAlive = Object.keys(oppState).find(id => !oppState[id].dead);
          if (nextAlive) selectedTargetId = nextAlive;
        }
        updateTargetVisuals();
      }
      if (mode === 'duel' && isDead && running) {
        callbacks.toast('¡Tu rival top out! Ganas', 'success');
        finish(true);
      } else if (mode === 'royale' && isDead) {
        callbacks.toast(`💀 ${oppState[playerId].name} eliminado`, 'info');
      }
    }
  }
};
})();
