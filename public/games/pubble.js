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
      const initialRows = 5;
      for (let r = 0; r < initialRows; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (Math.random() < 0.85) grid[r][c] = randColor();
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
        nctx.arc(nextCanvas.width / 2 - 5, nextCanvas.height / 2 - 5, 6, 0
