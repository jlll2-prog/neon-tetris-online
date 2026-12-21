const socket = io();
const $ = id => document.getElementById(id);

let currentRoom = null;
let isReady = false;
let game = null;
let oppState = {};
let INCOGNITO = false;

// ═══ Paletas ═══
function getPalette() {
  if (INCOGNITO) {
    return {
      bg: '#ffffff',
      grid: 'rgba(0,0,0,0.06)',
      border: 'rgba(0,0,0,0.15)',
      colors: { I:'#4a4a4a', O:'#555555', T:'#606060', S:'#6a6a6a', Z:'#3a3a3a', J:'#757575', L:'#808080', G:'#aaaaaa' },
      glow: 0,
      topHighlight: 'rgba(0,0,0,0.12)',
      ghostAlpha: 0.25,
    };
  }
  return {
    bg: '#0a0e1a',
    grid: 'rgba(59,130,246,0.08)',
    border: 'rgba(59,130,246,0.35)',
    colors: { I:'#67e8f9', O:'#ffdd57', T:'#a855f7', S:'#22c55e', Z:'#f43f5e', J:'#3b82f6', L:'#fb923c', G:'#64748b' },
    glow: 8,
    topHighlight: 'rgba(255,255,255,0.3)',
    ghostAlpha: 0.3,
  };
}

// ═══ Modo incógnito ═══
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

  // Refrescar canvas de oponentes al instante
  Object.keys(oppState).forEach(renderOpponent);
  if (game && game.rerender) game.rerender();
}

$('incognito-btn').onclick = () => applyIncognito(!INCOGNITO);

// ═══ Pantallas / utilidades ═══
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('hidden', s.id !== id));
}

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3000);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ═══ Lobby ═══
socket.on('lobby:update', rooms => {
  const list = $('room-list');
  if (!rooms.length) { list.innerHTML = '<div class="empty">No hay salas. ¡Crea la primera!</div>'; return; }
  list.innerHTML = rooms.map(r => `
    <div class="room-card">
      <div class="room-info">
        <div class="room-mode">${r.mode === 'duel' ? '⚔️ Duelo' : '🤝 Cooperativo'}</div>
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
  $('room-mode-label').textContent = room.mode === 'duel' ? '⚔️ Duelo' : '🤝 Cooperativo';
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
    name, mode: $('mode-select').value, maxPlayers: parseInt($('max-select').value),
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

// ═══ Render de oponentes ═══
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

// ═══ Eventos de partida ═══
socket.on('game:start', ({ mode, players }) => {
  show('game-screen');
  startGame(mode, players);
});

socket.on('game:garbage', ({ lines }) => { if (game) game.receiveGarbage(lines); });

socket.on('game:state', ({ playerId, board, score, lines, dead }) => {
  const opp = oppState[playerId];
  if (!opp) return;
  opp.board = decodeBoard(board);
  opp.score = score;
  opp.lines = lines;
  opp.dead = dead;
  const panel = document.querySelector(`.opponent-panel[data-id="${playerId}"]`);
  if (panel) panel.querySelector('.opp-stats-mini').textContent = `${score} · ${lines}L`;
  renderOpponent(playerId);
});

socket.on('game:opponent-over', ({ playerId }) => {
  const opp = oppState[playerId];
  if (opp) { opp.dead = true; renderOpponent(playerId); }
  if (game) { toast('¡Tu rival ha hecho top out! Ganas', 'success'); game.finish(true); }
});

socket.on('game:player-left', ({ playerId }) => {
  const opp = oppState[playerId];
  if (opp) { opp.dead = true; opp.disconnected = true; renderOpponent(playerId); }
  if (game) { toast('Tu rival ha abandonado. Ganas', 'success'); game.finish(true); }
});

// ═══ Motor del juego ═══
function startGame(mode, players) {
  const me = players.find(p => p.id === socket.id);
  const opponents = players.filter(p => p.id !== socket.id);
  $('my-name').textContent = me ? me.name : 'Tú';

  oppState = {};
  const oppWrap = $('opponents-wrap');
  oppWrap.innerHTML = '';
  const cellSize = opponents.length === 1 ? 16 : opponents.length === 2 ? 12 : 9;
  opponents.forEach(opp => {
    const panel = document.createElement('div');
    panel.className = 'opponent-panel';
    panel.dataset.id = opp.id;
    panel.innerHTML = `
      <div class="opp-header">
        <span class="opp-name">${escapeHtml(opp.name)}</span>
        <span class="opp-stats-mini">0 · 0L</span>
      </div>
      <canvas class="opp-canvas"></canvas>
    `;
    const canvas = panel.querySelector('canvas');
    canvas.width = COLS * cellSize;
    canvas.height = ROWS * cellSize;
    oppWrap.appendChild(panel);
    oppState[opp.id] = {
      name: opp.name,
      board: Array.from({length: ROWS}, () => Array(COLS).fill(null)),
      score: 0, lines: 0,
      dead: false, disconnected: false,
      cellSize, canvas, ctx: canvas.getContext('2d'),
    };
    renderOpponent(opp.id);
  });

  const canvas = $('my-board-canvas');
  canvas.width = COLS * CELL;
  canvas.height = ROWS * CELL;
  const ctx = canvas.getContext('2d');

  let board = Array.from({length: ROWS}, () => Array(COLS).fill(null));
  let current = null, next = null, hold = null, canHold = true;
  let score = 0, lines = 0, level = 1;
  let dropTimer = 0, dropDelay = 800, lockTimer = 0;
  let running = true, dead = false;
  let lastTime = performance.now();
  let lastStateSent = 0;
  let keys = {};

  function randPiece() {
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

  function sendState(force = false) {
    if (!force && !running) return;
    const now = performance.now();
    if (!force && now - lastStateSent < 150) return;
    lastStateSent = now;
    $('my-score').textContent = score;
    $('my-lines').textContent = lines;
    socket.emit('game:state', {
      board: encodeBoard(),
      score, lines, dead,
    });
  }

  function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(c => c)) {
        board.splice(y, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++; y++;
      }
    }
    if (cleared) {
      score += [0, 100, 300, 500, 800][cleared] * level;
      lines += cleared;
      level = Math.floor(lines / 10) + 1;
      dropDelay = Math.max(80, 800 - (level - 1) * 70);
      if (mode === 'duel' && cleared >= 2) {
        const garbage = cleared === 2 ? 1 : cleared === 3 ? 2 : 4;
        socket.emit('game:garbage', garbage);
      }
      sendState(true);
    }
  }

  function receiveGarbage(n) {
    for (let i = 0; i < n; i++) {
      const gap = Math.floor(Math.random() * COLS);
      const row = Array.from({length: COLS}, (_, x) => x === gap ? null : 'G');
      board.shift();
      board.push(row);
    }
    if (board[0].some(c => c)) finish(false);
    sendState(true);
  }

  function spawn() {
    current = next || randPiece();
    next = randPiece();
    canHold = true; lockTimer = 0;
    if (collides(current)) finish(false);
  }

  function lock() {
    merge(current);
    clearLines();
    spawn();
    sendState(true);
  }

  function tryMove(dx) {
    if (!current || collides(current, dx, 0)) return;
    current.x += dx;
  }
  function tryRotate() {
    if (!current) return;
    const r = rotateCW(current.shape);
    for (const k of [0, -1, 1, -2, 2]) {
      if (!collides(current, k, 0, r)) { current.shape = r; current.x += k; return; }
    }
  }
  function hardDrop() {
    let d = 0;
    while (!collides(current, 0, 1)) { current.y++; d++; }
    score += d * 2;
    lock();
  }
  function holdPiece() {
    if (!canHold || !current) return;
    const t = current.type;
    if (hold) { const h = hold; hold = t; current = { type: h, shape: SHAPES[h].map(r => r.slice()), x: 3, y: h === 'I' ? -1 : 0 }; }
    else { hold = t; current = next; next = randPiece(); }
    canHold = false;
    if (collides(current)) finish(false);
  }

  function update(dt) {
    if (!current) return;
    dropTimer += dt * 1000;
    if (dropTimer >= dropDelay) {
      dropTimer = 0;
      if (!collides(current, 0, 1)) current.y++;
      else {
        lockTimer += dropDelay;
        if (lockTimer >= 500) lock();
      }
    }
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
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, COLS * CELL, ROWS * CELL);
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
      ctx.strokeStyle = pal.colors[current.type];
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
            drawBlock(current.x + x, current.y + y, pal.colors[current.type]);
    }
  }

  function loop(now) {
    if (!running) return;
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    update(dt);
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
    if (!won) dead = true;
    sendState(true);
    if (mode === 'duel' && !won) socket.emit('game:over');
    toast(won ? '¡Victoria!' : 'Top out. Pulsa "Salir" para volver al lobby', won ? 'success' : 'error');
    setTimeout(() => {
      if (confirm('¿Volver al lobby?')) {
        socket.emit('room:leave');
        show('lobby-screen');
      }
    }, 800);
  }

  window.addEventListener('keydown', e => {
    keys[e.key] = true;
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)) e.preventDefault();
    if (!running) return;
    if (e.key === 'ArrowLeft' || e.key === 'a') tryMove(-1);
    else if (e.key === 'ArrowRight' || e.key === 'd') tryMove(1);
    else if (e.key === 'ArrowUp' || e.key === 'w') tryRotate();
    else if (e.key === 'ArrowDown' || e.key === 's') { if (!collides(current, 0, 1)) { current.y++; score += 1; } }
    else if (e.key === ' ') hardDrop();
    else if (e.key === 'c' || e.key === 'C') holdPiece();
  });
  window.addEventListener('keyup', e => { keys[e.key] = false; });

  next = randPiece();
  spawn();
  requestAnimationFrame(loop);

  game = {
    receiveGarbage,
    finish(won) { finish(won); },
    stop() { running = false; },
    rerender() { render(); },
  };
}

// ═══ Cargar preferencia al iniciar ═══
applyIncognito(localStorage.getItem('incognito') === '1');
