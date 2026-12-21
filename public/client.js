const socket = io();
const $ = id => document.getElementById(id);

let currentRoom = null;
let isReady = false;
let game = null;
let oppState = {};
let INCOGNITO = false;

// Detección móvil: solo controles táctiles en dispositivos con puntero grueso
const params = new URLSearchParams(location.search);
let IS_MOBILE = matchMedia('(pointer: coarse)').matches ||
  (('ontouchstart' in window) && window.innerWidth <= 1024);
if (params.get('mobile') === '1') IS_MOBILE = true;
if (params.get('mobile') === '0') IS_MOBILE = false;
document.body.classList.toggle('mobile-device', IS_MOBILE);

const SPELLS = {
  rayo:      { icon:'⚡', name:'Rayo',      type:'attack',  desc:'+3 basura',          color:'#ffdd57' },
  terremoto: { icon:'🧱', name:'Terremoto', type:'attack',  desc:'+2 basura doble hueco', color:'#fb923c' },
  congelar:  { icon:'❄️', name:'Congelar',  type:'attack',  desc:'Ralentiza 6s',       color:'#67e8f9' },
  invertir:  { icon:'🔄', name:'Invertir',  type:'attack',  desc:'Invierte controles 5s', color:'#a855f7' },
  escudo:    { icon:'🛡️', name:'Escudo',    type:'defense', desc:'Bloquea 1 basura',   color:'#22c55e' },
};
const SPELL_KEYS = Object.keys(SPELLS);

function getPalette() {
  if (INCOGNITO) {
    return {
      bg: '#ffffff',
      grid: 'rgba(0,0,0,0.06)',
      border: 'rgba(0,0,0,0.15)',
      colors: { I:'#4a4a4a', O:'#555555', T:'#606060', S:'#6a6a6a', Z:'#3a3a3a', J:'#757575', L:'#808080', G:'#aaaaaa', M:'#222222' },
      glow: 0,
      topHighlight: 'rgba(0,0,0,0.12)',
      ghostAlpha: 0.25,
      popup: '#333333',
      flash: 'rgba(0,0,0,0.12)',
      particleGlow: 0,
    };
  }
  return {
    bg: '#0a0e1a',
    grid: 'rgba(59,130,246,0.08)',
    border: 'rgba(59,130,246,0.35)',
    colors: { I:'#67e8f9', O:'#ffdd57', T:'#a855f7', S:'#22c55e', Z:'#f43f5e', J:'#3b82f6', L:'#fb923c', G:'#64748b', M:'#f472b6' },
    glow: 8,
    topHighlight: 'rgba(255,255,255,0.3)',
    ghostAlpha: 0.3,
    popup: '#ffdd57',
    flash: 'rgba(255,255,255,0.75)',
    particleGlow: 8,
  };
}

function applyIncognito(on) {
  INCOGNITO = !!on;
  document.body.classList.toggle('incognito', INCOGNITO);
  localStorage.setItem('incognito', INCOGNITO ? '1' : '0');
  document.title = INCOGNITO ? 'Documento sin título - Word' : 'Neon Tetris Online';
  const title = $('main-title');
  if (title) title.textContent = INCOGNITO ? 'Documento sin título' : 'NEON TETRIS';
  const sub = $('main-subtitle');
  if (sub) sub.textContent = INCOGNITO ? 'Hoja de cálculo · 3 columnas' : 'Multijugador online · Salas en tiempo real';
  const btn = $('incognito-btn');
  btn.textContent = INCOGNITO ? '☀' : '🕶️';
  btn.title = INCOGNITO ? 'Volver al modo normal' : 'Modo discreto';
  Object.keys(oppState).forEach(renderOpponent);
  if (game && game.rerender) game.rerender();
}
$('incognito-btn').onclick = () => applyIncognito(!INCOGNITO);

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('hidden', s.id !== id));
}

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3200);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ═══ Lobby ═══
socket.on('lobby:update', rooms => {
  const list = $('room-list');
  if (!rooms.length) { list.innerHTML = '<div class="empty">No hay salas. ¡Crea la primera!</div>'; return; }
  const modeLabel = m => m === 'royale' ? '👑 Battle Royale' : m === 'coop' ? '🤝 Cooperativo' : '⚔️ Duelo';
  list.innerHTML = rooms.map(r => `
    <div class="room-card">
      <div class="room-info">
        <div class="room-mode">${modeLabel(r.mode)} ${r.items ? '✨' : ''}</div>
        <div class="room-count">${r.players.length}/${r.maxPlayers} jugadores</div>
      </div>
      <div class="room-code">${r.code}</div>
      <button class="btn btn-small" data-code="${r.code}">Unirse</button>
    </div>
  `).join('');
  list.querySelectorAll('button').forEach(b => b.onclick = () => joinRoom(b.dataset.code));
});

function enterRoom(room) {
  currentRoom = room; isReady = false;
  $('room-code').textContent = room.code;
  const modeLabel = room.mode === 'royale' ? '👑 Battle Royale' : room.mode === 'coop' ? '🤝 Cooperativo' : '⚔️ Duelo';
  $('room-mode-label').textContent = `${modeLabel}${room.items ? ' · ✨ Objetos' : ''}`;
  renderRoom(room);
  $('ready-btn').textContent = 'MARCAR LISTO';
  $('ready-btn').classList.remove('ready');
  show('room-screen');
}

function renderRoom(room) {
  $('room-players').innerHTML = room.players.map(p => `
    <div class="player-row">
      <span class="player-name">${escapeHtml(p.name)}${p.id === socket.id ? ' <em>(tú)</em>' : ''}</span>
      <span class="player-status ${p.ready ? 'ready' : ''}">${p.ready ? '✓ LISTO' : '· Esperando'}</span>
    </div>
  `).join('');
  const readyCount = room.players.filter(p => p.ready).length;
  $('room-hint').textContent = room.players.length < 2
    ? 'Esperando más jugadores...'
    : `${readyCount}/${room.players.length} listos`;
}

$('create-btn').onclick = () => {
  const name = $('name-input').value.trim() || 'Anónimo';
  socket.emit('room:create', {
    name,
    mode: $('mode-select').value,
    maxPlayers: parseInt($('max-select').value),
    items: $('items-check').checked,
  }, res => {
    if (!res.ok) return toast(res.error, 'error');
    enterRoom(res.room);
  });
};

$('join-btn').onclick = () => {
  const code = $('code-input').value.trim().toUpperCase();
  if (code.length !== 6) return toast('Código de 6 caracteres', 'error');
  joinRoom(code);
};

function joinRoom(code) {
  const name = $('name-input').value.trim() || 'Anónimo';
  socket.emit('room:join', { code, name }, res => {
    if (!res.ok) return toast(res.error, 'error');
    enterRoom(res.room);
  });
}

socket.on('room:update', room => { currentRoom = room; renderRoom(room); });

$('ready-btn').onclick = () => {
  isReady = !isReady;
  socket.emit('room:ready', isReady);
  $('ready-btn').textContent = isReady ? 'CANCELAR LISTO' : 'MARCAR LISTO';
  $('ready-btn').classList.toggle('ready', isReady);
};

$('leave-btn').onclick = () => {
  socket.emit('room:leave');
  currentRoom = null; isReady = false;
  show('lobby-screen');
};

// ═══ Constantes ═══
const COLS = 10, ROWS = 20, CELL = 28;
const SHAPES = {
  I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  O: [[1,1],[1,1]],
  T: [[0,1,0],[1,1,1],[0,0,0]],
  S: [[0,1,1],[1,1,0],[0,0,0]],
  Z: [[1,1,0],[0,1,1],[0,0,0]],
  J: [[1,0,0],[1,1,1],[0,0,0]],
  L: [[0,0,1],[1,1,1],[0,0,0]],
};

function rotateCW(m) {
  const N = m.length;
  return m.map((row, y) => row.map((_, x) => m[N - 1 - x][y]));
}

function decodeBoard(str) {
  const b = [];
  let i = 0;
  for (let y = 0; y < ROWS; y++) {
    const row = [];
    for (let x = 0; x < COLS; x++) {
      const c = str[i++] || '.';
      row.push(c === '.' ? null : c);
    }
    b.push(row);
  }
  return b;
}

// ═══ Mini preview de piezas ═══
function drawMiniPiece(canvas, piece) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const pal = getPalette();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const g = canvas.width / 4;
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(i * g, 0); ctx.lineTo(i * g, canvas.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * g); ctx.lineTo(canvas.width, i * g); ctx.stroke();
  }
  if (!piece) return;

  const shape = piece.shape;
  let minX = 99, maxX = -1, minY = 99, maxY = -1;
  for (let y = 0; y < shape.length; y++)
    for (let x = 0; x < shape[y].length; x++)
      if (shape[y][x]) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
  if (maxX < 0) return;

  const w = maxX - minX + 1, h = maxY - minY + 1;
  const cell = Math.min(Math.floor((canvas.width - 12) / w), Math.floor((canvas.height - 12) / h), 22);
  const startX = (canvas.width - w * cell) / 2;
  const startY = (canvas.height - h * cell) / 2;
  const color = pal.colors[piece.type] || pal.popup;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!shape[y][x]) continue;
      const px = startX + (x - minX) * cell;
      const py = startY + (y - minY) * cell;
      if (pal.glow > 0) { ctx.shadowColor = color; ctx.shadowBlur = pal.glow; }
      ctx.fillStyle = color;
      ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
      ctx.shadowBlur = 0;
      ctx.fillStyle = pal.topHighlight;
      ctx.fillRect(px + 2, py + 2, cell - 4, 3);
    }
  }
}

// ═══ Render oponentes ═══
function renderOpponent(playerId) {
  const opp = oppState[playerId];
  if (!opp) return;
  const { ctx, canvas, board, cellSize } = opp;
  const W = canvas.width, H = canvas.height;
  const pal = getPalette();

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= COLS; i++) {
    ctx.beginPath(); ctx.moveTo(i * cellSize, 0); ctx.lineTo(i * cellSize, H); ctx.stroke();
  }
  for (let i = 0; i <= ROWS; i++) {
    ctx.beginPath(); ctx.moveTo(0, i * cellSize); ctx.lineTo(W, i * cellSize); ctx.stroke();
  }

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = board[y][x];
      if (!t) continue;
      const color = pal.colors[t] || '#999';
      ctx.fillStyle = color;
      ctx.fillRect(x * cellSize + 1, y * cellSize + 1, cellSize - 2, cellSize - 2);
    }
  }

  if (opp.dead) {
    ctx.fillStyle = INCOGNITO ? 'rgba(255,255,255,0.85)' : 'rgba(10,14,26,0.75)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = INCOGNITO ? '#555' : '#f43f5e';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!INCOGNITO) ctx.fillText('💀', W/2, H/2 - 14);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(opp.disconnected ? 'DESCONECTADO' : 'TOP OUT', W/2, INCOGNITO ? H/2 : H/2 + 14);
  }
}

function updateOppEffectsDom(playerId) {
  const opp = oppState[playerId];
  if (!opp) return;
  const panel = document.querySelector(`.opponent-panel[data-id="${playerId}"]`);
  if (!panel) return;
  const el = panel.querySelector('.opp-effects');
  if (!el) return;
  const ef = opp.effects || {};
  let html = '';
  if (ef.slow > 0) html += `<span class="opp-effect">${INCOGNITO ? 'L' : '❄️'}${Math.ceil(ef.slow)}</span>`;
  if (ef.invert > 0) html += `<span class="opp-effect">${INCOGNITO ? 'I' : '🔄'}${Math.ceil(ef.invert)}</span>`;
  if (ef.shield > 0) html += `<span class="opp-effect">${INCOGNITO ? 'E' : '🛡️'}${ef.shield}</span>`;
  el.innerHTML = html;
}

// ═══ Eventos socket de partida ═══
socket.on('game:start', ({ mode, items, players }) => {
  show('game-screen');
  startGame(mode, items, players);
});

socket.on('game:garbage', ({ lines, holes }) => {
  if (game) game.receiveGarbage(lines, holes);
});

socket.on('game:item-effect', ({ type, fromName }) => {
  if (game) game.receiveItemEffect(type, fromName);
});

socket.on('game:item-sent', ({ type, targetName }) => {
  const sp = SPELLS[type];
  toast(`${sp ? sp.icon : '✨'} ${sp ? sp.name : type} lanzado a ${targetName}`, 'success');
});

socket.on('game:state', ({ playerId, board, score, lines, dead, effects }) => {
  const opp = oppState[playerId];
  if (!opp) return;
  const wasDead = opp.dead;
  opp.board = decodeBoard(board);
  opp.score = score;
  opp.lines = lines;
  opp.effects = effects || {};
  opp.dead = !!dead;

  const panel = document.querySelector(`.opponent-panel[data-id="${playerId}"]`);
  if (panel) {
    panel.querySelector('.opp-stats-mini').textContent = `${score} · ${lines}L`;
    panel.classList.toggle('eliminated', !!dead);
  }
  renderOpponent(playerId);
  updateOppEffectsDom(playerId);

  if (wasDead !== !!dead && game) game.onOpponentUpdate(playerId, !!dead);
});

socket.on('game:opponent-over', ({ playerId }) => {
  const opp = oppState[playerId];
  if (!opp) return;
  if (!opp.dead) {
    opp.dead = true;
    opp.effects = {};
    renderOpponent(playerId);
    updateOppEffectsDom(playerId);
    const panel = document.querySelector(`.opponent-panel[data-id="${playerId}"]`);
    if (panel) panel.classList.add('eliminated');
    if (game) game.onOpponentUpdate(playerId, true);
  }
});

socket.on('game:player-left', ({ playerId }) => {
  const opp = oppState[playerId];
  if (!opp) return;
  if (!opp.dead) {
    opp.dead = true;
    opp.disconnected = true;
    opp.effects = {};
    renderOpponent(playerId);
    updateOppEffectsDom(playerId);
    const panel = document.querySelector(`.opponent-panel[data-id="${playerId}"]`);
    if (panel) panel.classList.add('eliminated');
    if (game) game.onOpponentUpdate(playerId, true);
  }
});

socket.on('game:winner', ({ playerId, name }) => {
  if (game) game.onWinner(playerId, name);
});

// ═══ Motor de juego ═══
function startGame(mode, itemsEnabled, players) {
  const me = players.find(p => p.id === socket.id);
  const opponents = players.filter(p => p.id !== socket.id);
  $('my-name').textContent = me ? me.name : 'Tú';

  $('eliminated-overlay').classList.add('hidden');
  $('incoming-garbage').classList.add('hidden');
  $('countdown-overlay').classList.add('hidden');
  $('magic-bar').classList.toggle('hidden', !itemsEnabled);
  $('target-row').classList.toggle('hidden', !itemsEnabled);
  $('effects-box').innerHTML = '';

  oppState = {};
  const oppWrap = $('opponents-wrap');
  oppWrap.innerHTML = '';

  const cellSize = opponents.length === 1 ? 16 : opponents.length === 2 ? 12 : 9;
  let selectedTargetId = opponents.length ? opponents[0].id : null;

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
    const canvas = panel.querySelector('canvas');
    canvas.width = COLS * cellSize;
    canvas.height = ROWS * cellSize;
    panel.addEventListener('click', () => selectTarget(opp.id));
    oppWrap.appendChild(panel);
    oppState[opp.id] = {
      name: opp.name,
      board: Array.from({length: ROWS}, () => Array(COLS).fill(null)),
      score: 0, lines: 0,
      dead: false, disconnected: false,
      effects: {},
      cellSize, canvas, ctx: canvas.getContext('2d'),
    };
    renderOpponent(opp.id);
  });

  function renderTargetRow() {
    const row = $('target-row');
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
    selectedTargetId = id;
    updateTargetVisuals();
  }

  if (itemsEnabled) updateTargetVisuals();

  // Inventario mágico
  const inventory = [null, null, null];

  function renderInventory() {
    document.querySelectorAll('.item-slot').forEach((el, i) => {
      const it = inventory[i];
      const spell = it ? SPELLS[it] : null;
      el.classList.toggle('occupied', !!it);
      el.classList.toggle('empty', !it);
      el.querySelector('.slot-icon').textContent = spell ? spell.icon : '·';
      const typeEl = el.querySelector('.slot-type');
      typeEl.textContent = spell ? (spell.type === 'attack' ? 'ATQ' : 'DEF') : '';
      typeEl.className = 'slot-type' + (spell ? ' ' + spell.type : '');
      el.querySelector('.slot-name').textContent = spell ? spell.name : '';
      el.querySelector('.slot-desc').textContent = spell ? spell.desc : '';
      el.title = spell
        ? `${spell.name} (${spell.type === 'attack' ? 'Ataque' : 'Defensa'}): ${spell.desc}. Pulsa ${i + 1} para usar.`
        : '';
    });
  }

  function giveRandomSpell() {
    if (!itemsEnabled) return;
    const freeIdx = inventory.indexOf(null);
    if (freeIdx === -1) return;
    const key = SPELL_KEYS[Math.floor(Math.random() * SPELL_KEYS.length)];
    inventory[freeIdx] = key;
    renderInventory();
    toast(`✨ ¡Has obtenido ${SPELLS[key].icon} ${SPELLS[key].name}!`, 'success');
  }

  // Estado local del juego
  let board = Array.from({length: ROWS}, () => Array(COLS).fill(null));
  let current = null, next = null, hold = null, canHold = true;
  let score = 0, lines = 0, level = 1;
  let dropTimer = 0, dropDelay = 800, lockTimer = 0;
  let running = true, dead = false;
  let phase = 'countdown';
  let lastTime = performance.now();
  let lastStateSent = 0;
  let combo = 0;

  let invertedTimer = 0;
  let slowTimer = 0;
  let shieldCharges = 0;
  let pendingGarbage = 0;
  let pendingGarbageTimer = 0;
  let pendingHoles = 1;

  // Animaciones
  let particles = [];
  let floatingTexts = [];
  let flashRows = [];
  let shakeTime = 0, shakeMag = 0;
  let effectsUiTimer = 0;

  const mobileTimers = [];
  const keyListeners = { down: null, up: null };

  function shake(t, m) {
    shakeTime = Math.max(shakeTime, t);
    shakeMag = Math.max(shakeMag, m);
  }

  function useSpell(slotIdx) {
    if (!itemsEnabled || !running || phase !== 'playing') return;
    const it = inventory[slotIdx];
    if (!it) return;
    const spell = SPELLS[it];

    if (it === 'escudo') {
      inventory[slotIdx] = null;
      renderInventory();
      shieldCharges++;
      pendingGarbage = 0;
      pendingGarbageTimer = 0;
      $('incoming-garbage').classList.add('hidden');
      toast(`🛡️ Escudo activado (bloqueará la próxima basura)`, 'success');
      renderEffectsBox();
      return;
    }

    let target = selectedTargetId && oppState[selectedTargetId];
    if (!target || target.dead) {
      const aliveOpp = Object.keys(oppState).find(id => !oppState[id].dead);
      if (!aliveOpp) return;
      selectedTargetId = aliveOpp;
      updateTargetVisuals();
    }

    inventory[slotIdx] = null;
    renderInventory();
    socket.emit('game:item-use', { item: it, targetId: selectedTargetId });
  }

  document.querySelectorAll('.item-slot').forEach(el => {
    el.onclick = () => useSpell(parseInt(el.dataset.slot, 10));
  });

  renderInventory();

  const canvas = $('my-board-canvas');
  canvas.width = COLS * CELL;
  canvas.height = ROWS * CELL;
  const ctx = canvas.getContext('2d');

  function randPiece() {
    if (itemsEnabled && Math.random() < 0.12) {
      return { type: 'M', shape: [[1]], x: 4, y: 0 };
    }
    const k = Object.keys(SHAPES)[Math.floor(Math.random() * 7)];
    return { type: k, shape: SHAPES[k].map(r => r.slice()), x: 3, y: k === 'I' ? -1 : 0 };
  }

  function collides(piece, dx = 0, dy = 0, shape = null) {
    const s = shape || piece.shape;
    for (let y = 0; y < s.length; y++)
      for (let x = 0; x < s[y].length; x++) {
        if (!s[y][x]) continue;
        const nx = piece.x + x + dx, ny = piece.y + y + dy;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    return false;
  }

  function merge(piece) {
    for (let y = 0; y < piece.shape.length; y++)
      for (let x = 0; x < piece.shape[y].length; x++)
        if (piece.shape[y][x] && piece.y + y >= 0) board[piece.y + y][piece.x + x] = piece.type;
  }

  function encodeBoard() {
    const temp = board.map(row => row.slice());
    if (current) {
      for (let y = 0; y < current.shape.length; y++) {
        for (let x = 0; x < current.shape[y].length; x++) {
          if (current.shape[y][x]) {
            const ny = current.y + y, nx = current.x + x;
            if (ny >= 0 && ny < ROWS && nx >= 0 && nx < COLS) temp[ny][nx] = current.type;
          }
        }
      }
    }
    let out = '';
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        out += temp[y][x] || '.';
    return out;
  }

  function updatePreviews() {
    drawMiniPiece($('next-canvas'), next);
    drawMiniPiece($('hold-canvas'), hold ? { type: hold, shape: SHAPES[hold] } : null);
  }

  function sendState(force = false) {
    if (!force && !running) return;
    const now = performance.now();
    if (!force && now - lastStateSent < 150) return;
    lastStateSent = now;
    $('my-score').textContent = score;
    $('my-lines').textContent = lines;
    $('my-level').textContent = level;
    socket.emit('game:state', {
      board: encodeBoard(),
      score, lines, dead,
      effects: {
        slow: slowTimer > 0 ? Math.round(slowTimer * 10) / 10 : 0,
        invert: invertedTimer > 0 ? Math.round(invertedTimer * 10) / 10 : 0,
        shield: shieldCharges,
      },
    });
  }

  function clearLines() {
    const clearedRows = [];
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(c => c)) clearedRows.push(y);
    }
    if (!clearedRows.length) {
      combo = 0;
      return;
    }

    // Partículas + flash en las filas afectadas
    for (const y of clearedRows) {
      for (let x = 0; x < COLS; x++) {
        const t = board[y][x];
        if (!t) continue;
        for (let k = 0; k < 3; k++) {
          particles.push({
            x: x * CELL + CELL / 2,
            y: y * CELL + CELL / 2,
            vx: (Math.random() - 0.5) * 320,
            vy: (Math.random() - 0.5) * 320 - 80,
            life: 0.45 + Math.random() * 0.35,
            maxLife: 0.8,
            type: t,
            size: 3 + Math.random() * 4,
          });
        }
      }
      flashRows.push({ y, life: 0.35 });
    }

    // Eliminar filas (de abajo hacia arriba)
    for (const y of clearedRows) {
      board.splice(y, 1);
      board.unshift(Array(COLS).fill(null));
    }

    const cleared = clearedRows.length;
    combo++;
    const gained = [0, 100, 300, 500, 800][cleared] * level;
    score += gained;
    lines += cleared;
    level = Math.floor(lines / 10) + 1;
    dropDelay = Math.max(80, 800 - (level - 1) * 70);

    // Popups
    const avgY = clearedRows.reduce((a, b) => a + b, 0) / clearedRows.length;
    floatingTexts.push({
      x: (COLS * CELL) / 2,
      y: avgY * CELL + CELL / 2,
      text: `+${gained}`,
      colorType: 'O',
      life: 0.9,
      maxLife: 0.9,
      vy: -45,
    });
    if (combo > 1) {
      floatingTexts.push({
        x: (COLS * CELL) / 2,
        y: avgY * CELL - 12,
        text: `COMBO x${combo}`,
        colorType: 'Z',
        life: 1.0,
        maxLife: 1.0,
        vy: -35,
      });
    }

    shake(0.12, 5);

    if (itemsEnabled) {
      if (lines % 3 === 0 || cleared >= 3) giveRandomSpell();
    }

    if (mode !== 'coop') {
      const comboBonus = Math.min(2, Math.max(0, combo - 1));
      const garbage = Math.min(6, cleared + comboBonus);
      if (garbage > 0) {
        const payload = { lines: garbage, holes: 1 };
        if (itemsEnabled && selectedTargetId && oppState[selectedTargetId] && !oppState[selectedTargetId].dead) {
          payload.targetId = selectedTargetId;
        }
        socket.emit('game:garbage', payload);
      }
    }
    sendState(true);
  }

  function receiveGarbage(n, holes = 1) {
    if (!running) return;
    if (shieldCharges > 0) {
      shieldCharges--;
      toast('🛡️ ¡Escudo ha bloqueado la basura!', 'success');
      renderEffectsBox();
      return;
    }
    pendingGarbage += n;
    pendingHoles = Math.max(pendingHoles, holes);
    pendingGarbageTimer = 0.8;
    const el = $('incoming-garbage');
    el.textContent = `⚠️ +${pendingGarbage} basura entrante`;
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
      board.shift();
      board.push(row);
    }
    shake(0.1, 4);
    if (board[0].some(c => c)) finish(false);
    sendState(true);
  }

  function receiveItemEffect(type, fromName) {
    if (!running || phase !== 'playing') return;
    if (type === 'rayo') {
      toast(`⚡ ¡${fromName} te lanza un Rayo! (+3 basura)`, 'error');
      receiveGarbage(3, 1);
    } else if (type === 'terremoto') {
      toast(`🧱 ¡${fromName} lanza Terremoto! (+2 basura doble)`, 'error');
      receiveGarbage(2, 2);
    } else if (type === 'congelar') {
      slowTimer = 6;
      toast(`❄️ ¡${fromName} te ha congelado! Caída ralentizada 6s`, 'error');
      renderEffectsBox();
    } else if (type === 'invertir') {
      invertedTimer = 5;
      toast(`🔄 ¡${fromName} te ha invertido los controles 5s!`, 'error');
      renderEffectsBox();
    }
  }

  function spawn() {
    current = next || randPiece();
    next = randPiece();
    canHold = true; lockTimer = 0;
    if (current.type === 'M') {
      current.x = Math.floor((COLS - 1) / 2);
      current.y = 0;
    }
    updatePreviews();
    if (collides(current)) finish(false);
  }

  function lock() {
    const wasMagic = current.type === 'M';
    merge(current);
    if (wasMagic && itemsEnabled) {
      giveRandomSpell();
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++)
          if (board[y][x] === 'M') board[y][x] = null;
    }
    clearLines();
    spawn();
    sendState(true);
  }

  function tryMove(dx) {
    if (!current || collides(current, dx, 0)) return;
    current.x += dx;
  }
  function tryRotate() {
    if (!current || current.type === 'M' || current.type === 'O') return;
    const r = rotateCW(current.shape);
    for (const k of [0, -1, 1, -2, 2]) {
      if (!collides(current, k, 0, r)) { current.shape = r; current.x += k; return; }
    }
  }
  function hardDrop() {
    if (!current) return;
    let d = 0;
    while (!collides(current, 0, 1)) { current.y++; d++; }
    score += d * 2;
    lock();
  }
  function holdPiece() {
    if (!canHold || !current) return;
    if (current.type === 'M') return;
    const t = current.type;
    if (hold) {
      const h = hold;
      hold = t;
      current = { type: h, shape: SHAPES[h].map(r => r.slice()), x: 3, y: h === 'I' ? -1 : 0 };
    } else {
      hold = t;
      current = next;
      next = randPiece();
    }
    canHold = false;
    updatePreviews();
    if (collides(current)) finish(false);
  }

  function renderEffectsBox() {
    const box = $('effects-box');
    let html = '';
    if (INCOGNITO) {
      if (slowTimer > 0) html += `<span class="effect-badge slow">LENTO ${Math.ceil(slowTimer)}s</span>`;
      if (invertedTimer > 0) html += `<span class="effect-badge invert">INV ${Math.ceil(invertedTimer)}s</span>`;
      if (shieldCharges > 0) html += `<span class="effect-badge shield">ESC x${shieldCharges}</span>`;
    } else {
      if (slowTimer > 0) html += `<span class="effect-badge slow">❄️ ${Math.ceil(slowTimer)}s</span>`;
      if (invertedTimer > 0) html += `<span class="effect-badge invert">🔄 ${Math.ceil(invertedTimer)}s</span>`;
      if (shieldCharges > 0) html += `<span class="effect-badge shield">🛡️ x${shieldCharges}</span>`;
    }
    box.innerHTML = html;
  }

  function update(dt) {
    if (!current) return;

    if (invertedTimer > 0) invertedTimer = Math.max(0, invertedTimer - dt);
    if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);

    if (pendingGarbageTimer > 0) {
      pendingGarbageTimer -= dt;
      if (pendingGarbageTimer <= 0 && pendingGarbage > 0) {
        const n = pendingGarbage;
        const h = pendingHoles;
        pendingGarbage = 0;
        pendingHoles = 1;
        $('incoming-garbage').classList.add('hidden');
        applyPendingGarbage(n, h);
      }
    }

    effectsUiTimer -= dt;
    if (effectsUiTimer <= 0) {
      effectsUiTimer = 0.1;
      renderEffectsBox();
    }

    dropTimer += dt * 1000;
    const effectiveDelay = dropDelay * (slowTimer > 0 ? 2 : 1);
    if (dropTimer >= effectiveDelay) {
      dropTimer = 0;
      if (!collides(current, 0, 1)) current.y++;
      else {
        lockTimer += effectiveDelay;
        if (lockTimer >= 500) lock();
      }
    }
  }

  function animate(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 520 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const f = floatingTexts[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) floatingTexts.splice(i, 1);
    }
    for (let i = flashRows.length - 1; i >= 0; i--) {
      flashRows[i].life -= dt;
      if (flashRows[i].life <= 0) flashRows.splice(i, 1);
    }
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
  }

  function drawBlock(x, y, color) {
    const pal = getPalette();
    ctx.fillStyle = color;
    if (pal.glow > 0) { ctx.shadowColor = color; ctx.shadowBlur = pal.glow; }
    ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
    ctx.shadowBlur = 0;
    ctx.fillStyle = pal.topHighlight;
    ctx.fillRect(x * CELL + 2, y * CELL + 2, CELL - 4, 4);
  }

  function render() {
    const pal = getPalette();

    let ox = 0, oy = 0;
    if (shakeTime > 0) {
      const m = shakeMag * Math.min(1, shakeTime / 0.2);
      ox = (Math.random() - 0.5) * m;
      oy = (Math.random() - 0.5) * m;
    }
    ctx.save();
    ctx.translate(ox, oy);

    ctx.fillStyle = pal.bg;
    ctx.fillRect(-10, -10, COLS * CELL + 20, ROWS * CELL + 20);

    ctx.strokeStyle = pal.grid;
    for (let i = 0; i <= COLS; i++) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, ROWS * CELL); ctx.stroke();
    }
    for (let i = 0; i <= ROWS; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(COLS * CELL, i * CELL); ctx.stroke();
    }

    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++)
        if (board[y][x]) drawBlock(x, y, pal.colors[board[y][x]] || '#999');

    if (current) {
      let gy = 0;
      while (!collides(current, 0, gy + 1)) gy++;
      ctx.strokeStyle = pal.colors[current.type] || pal.popup;
      ctx.globalAlpha = pal.ghostAlpha;
      ctx.lineWidth = 2;
      for (let y = 0; y < current.shape.length; y++)
        for (let x = 0; x < current.shape[y].length; x++)
          if (current.shape[y][x] && current.y + y + gy >= 0)
            ctx.strokeRect((current.x + x) * CELL + 2, (current.y + y + gy) * CELL + 2, CELL - 4, CELL - 4);
      ctx.globalAlpha = 1;
      for (let y = 0; y < current.shape.length; y++)
        for (let x = 0; x < current.shape[y].length; x++)
          if (current.shape[y][x] && current.y + y >= 0)
            drawBlock(current.x + x, current.y + y, pal.colors[current.type] || pal.popup);
    }

    // Flash de líneas
    for (const fr of flashRows) {
      const alpha = Math.max(0, fr.life / 0.35);
      ctx.fillStyle = pal.flash;
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillRect(0, fr.y * CELL, COLS * CELL, CELL);
    }
    ctx.globalAlpha = 1;

    // Partículas
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const color = pal.colors[p.type] || pal.colors.G;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      if (pal.particleGlow > 0) { ctx.shadowColor = color; ctx.shadowBlur = pal.particleGlow; }
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;

    // Textos flotantes
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of floatingTexts) {
      const alpha = Math.max(0, f.life / f.maxLife);
      ctx.globalAlpha = alpha;
      const color = pal.colors[f.colorType] || pal.popup;
      ctx.fillStyle = color;
      if (pal.particleGlow > 0) { ctx.shadowColor = color; ctx.shadowBlur = 12; }
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    ctx.restore();
  }

  function runCountdown() {
    const el = $('countdown-overlay');
    el.classList.remove('hidden');
    let n = 3;
    function step() {
      if (!running) { el.classList.add('hidden'); return; }
      if (n > 0) {
        el.textContent = String(n);
        el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
        n--;
        setTimeout(step, 700);
      } else {
        el.textContent = '¡YA!';
        el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
        setTimeout(() => {
          if (!running) { el.classList.add('hidden'); return; }
          el.classList.add('hidden');
          phase = 'playing';
          lastTime = performance.now();
        }, 500);
      }
    }
    step();
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (phase === 'playing') update(dt);
    animate(dt);
    render();
    if (now - lastStateSent > 150) {
      lastStateSent = now;
      sendState(true);
    }
    requestAnimationFrame(loop);
  }

  function finish(won) {
    if (!running) return;
    running = false;
    phase = 'finished';
    if (!won) {
      dead = true;
      $('eliminated-overlay').classList.remove('hidden');
    }
    sendState(true);
    if (mode !== 'coop' && !won) socket.emit('game:over');

    mobileTimers.forEach(clearInterval);
    mobileTimers.length = 0;
    if (keyListeners.down) window.removeEventListener('keydown', keyListeners.down);
    if (keyListeners.up) window.removeEventListener('keyup', keyListeners.up);
    $('countdown-overlay').classList.add('hidden');

    if (mode === 'duel' || mode === 'coop') {
      toast(won ? '¡Victoria!' : 'Top out. Pulsa "Salir" para volver al lobby', won ? 'success' : 'error');
      setTimeout(() => {
        if (confirm('¿Volver al lobby?')) {
          socket.emit('room:leave');
          show('lobby-screen');
        }
      }, 800);
    } else {
      if (!won) toast('💀 Has sido eliminado. Esperando a que acabe la partida...', 'error');
    }
  }

  // Teclado
  const onKeyDown = (e) => {
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)) e.preventDefault();
    if (!running || phase !== 'playing') return;

    if (itemsEnabled) {
      if (e.key === '1') { useSpell(0); return; }
      if (e.key === '2') { useSpell(1); return; }
      if (e.key === '3') { useSpell(2); return; }
      if (e.key === 'Tab') {
        e.preventDefault();
        const aliveIds = Object.keys(oppState).filter(id => !oppState[id].dead);
        if (aliveIds.length > 1) {
          const idx = aliveIds.indexOf(selectedTargetId);
          selectTarget(aliveIds[(idx + 1) % aliveIds.length]);
        }
        return;
      }
    }

    let key = e.key;
    if (invertedTimer > 0) {
      if (key === 'ArrowLeft') key = 'ArrowRight';
      else if (key === 'ArrowRight') key = 'ArrowLeft';
      else if (key === 'a') key = 'd';
      else if (key === 'd') key = 'a';
    }

    if (key === 'ArrowLeft' || key === 'a') tryMove(-1);
    else if (key === 'ArrowRight' || key === 'd') tryMove(1);
    else if (key === 'ArrowUp' || key === 'w') tryRotate();
    else if (key === 'ArrowDown' || key === 's') {
      if (current && !collides(current, 0, 1)) { current.y++; score += 1; }
    }
    else if (key === ' ') hardDrop();
    else if (key === 'c' || key === 'C') holdPiece();
  };
  const onKeyUp = (e) => {};

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  keyListeners.down = onKeyDown;
  keyListeners.up = onKeyUp;

  // Controles táctiles (solo se muestran vía CSS en móvil)
  function bindMobileBtn(id, fn, repeat) {
    const btn = document.getElementById(id);
    if (!btn) return;
    let int = null;
    const start = (e) => {
      e.preventDefault();
      if (!running || phase !== 'playing') return;
      fn();
      if (repeat) {
        clearInterval(int);
        int = setInterval(() => {
          if (running && phase === 'playing') fn();
        }, 90);
        mobileTimers.push(int);
      }
    };
    const stop = (e) => {
      if (e) e.preventDefault();
      clearInterval(int);
      int = null;
    };
    btn.onpointerdown = start;
    btn.onpointerup = stop;
    btn.onpointercancel = stop;
    btn.onpointerleave = stop;
    btn.oncontextmenu = (e) => e.preventDefault();
  }

  bindMobileBtn('btn-left', () => tryMove(-1), true);
  bindMobileBtn('btn-right', () => tryMove(1), true);
  bindMobileBtn('btn-down', () => {
    if (current && !collides(current, 0, 1)) { current.y++; score += 1; }
  }, true);
  bindMobileBtn('btn-rotate', () => tryRotate(), false);
  bindMobileBtn('btn-drop', () => hardDrop(), false);
  bindMobileBtn('btn-hold', () => holdPiece(), false);

  // Arranque
  next = randPiece();
  spawn();
  sendState(true);
  requestAnimationFrame(loop);
  runCountdown();

  game = {
    receiveGarbage,
    receiveItemEffect,
    finish(won) { finish(won); },
    stop() { running = false; },
    rerender() {
      render();
      renderEffectsBox();
      Object.keys(oppState).forEach(updateOppEffectsDom);
      updatePreviews();
    },
    onOpponentUpdate(playerId, isDead) {
      if (itemsEnabled) {
        if (selectedTargetId === playerId && isDead) {
          const nextAlive = Object.keys(oppState).find(id => !oppState[id].dead);
          if (nextAlive) selectedTargetId = nextAlive;
        }
        updateTargetVisuals();
      }
      if (mode === 'duel' && isDead && running) {
        toast('¡Tu rival ha hecho top out! Ganas', 'success');
        finish(true);
      } else if (mode === 'royale' && isDead) {
        toast(`💀 ${oppState[playerId].name} ha sido eliminado`, 'info');
      }
    },
    onWinner(playerId, name) {
      if (!running) return;
      if (playerId === socket.id) {
        finish(true);
      } else {
        running = false;
        phase = 'finished';
        mobileTimers.forEach(clearInterval);
        mobileTimers.length = 0;
        if (keyListeners.down) window.removeEventListener('keydown', keyListeners.down);
        if (keyListeners.up) window.removeEventListener('keyup', keyListeners.up);
        toast(`👑 Ganador: ${name}`, 'info');
        setTimeout(() => {
          if (confirm(`👑 Ganador: ${name}. ¿Volver al lobby?`)) {
            socket.emit('room:leave');
            show('lobby-screen');
          }
        }, 800);
      }
    },
  };
}

applyIncognito(localStorage.getItem('incognito') === '1');
