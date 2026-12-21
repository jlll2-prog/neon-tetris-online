const socket = io();
const $ = id => document.getElementById(id);

let currentRoom = null;
let isReady = false;
let INCOGNITO = false;
let currentGameModule = null;
let currentGameMetadata = null;
let disconnected = false;

let CLIENT_ID = localStorage.getItem('portalClientId');
if (!CLIENT_ID) {
  CLIENT_ID = 'c_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('portalClientId', CLIENT_ID);
}

const params = new URLSearchParams(location.search);
let IS_MOBILE = matchMedia('(pointer: coarse)').matches ||
  (('ontouchstart' in window) && window.innerWidth <= 1024);
if (params.get('mobile') === '1') IS_MOBILE = true;
if (params.get('mobile') === '0') IS_MOBILE = false;
document.body.classList.toggle('mobile-device', IS_MOBILE);

// ═══ Nombre persistente ═══
const savedName = localStorage.getItem('portalName') || '';
if (savedName) $('name-input').value = savedName;
$('name-input').addEventListener('input', () => {
  localStorage.setItem('portalName', $('name-input').value);
});

// ═══ Utilidades ═══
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
function escapeAttr(s) { return escapeHtml(s); }

// ═══ Incógnito ═══
function applyIncognito(on) {
  INCOGNITO = !!on;
  document.body.classList.toggle('incognito', INCOGNITO);
  localStorage.setItem('incognito', INCOGNITO ? '1' : '0');
  document.title = INCOGNITO ? 'Documento sin título - Word' : 'Neon Arcade';
  const title = $('main-title');
  if (title) title.textContent = INCOGNITO ? 'Documento sin título' : 'NEON ARCADE';
  const sub = $('main-subtitle');
  if (sub) sub.textContent = INCOGNITO ? 'Hoja de cálculo · 3 columnas' : 'Portal de minijuegos retro · Multijugador online';
  const btn = $('incognito-btn');
  btn.textContent = INCOGNITO ? '☀' : '🕶️';
  if (currentGameModule && currentGameModule.onIncognito) currentGameModule.onIncognito(INCOGNITO);
}
$('incognito-btn').onclick = () => applyIncognito(!INCOGNITO);

// ═══ Ping ═══
setInterval(() => {
  const t = performance.now();
  socket.emit('ping-check', () => {
    const p = Math.round(performance.now() - t);
    const el = $('ping-display');
    if (el) el.textContent = p + 'ms';
  });
}, 2000);

// ═══ Reconnection ═══
socket.on('disconnect', () => {
  disconnected = true;
  if (currentGameModule && currentGameModule.onDisconnect) currentGameModule.onDisconnect();
});
socket.on('connect', () => {
  const was = disconnected;
  disconnected = false;
  if (was && currentRoom) {
    socket.emit('room:rejoin', { code: currentRoom.code, clientId: CLIENT_ID }, (res) => {
      if (res.ok) {
        if (currentGameModule && currentGameModule.onReconnect) currentGameModule.onReconnect();
        toast('Reconectado', 'success');
      } else {
        toast('No se pudo reconectar', 'error');
        currentRoom = null;
        show('lobby-screen');
      }
    });
  }
});

// ═══ Lobby ═══
function updateCreatePanel() {
  const games = Object.values(window.GameModules);
  const gameSel = $('game-select');
  gameSel.innerHTML = games.map(g =>
    `<option value="${g.id}">${g.icon} ${g.name}</option>`
  ).join('');
  gameSel.onchange = refreshModeAndOptions;
  refreshModeAndOptions();
}

function refreshModeAndOptions() {
  const gameId = $('game-select').value;
  const game = window.GameModules[gameId];
  if (!game) return;
  currentGameMetadata = game;

  const modeSel = $('mode-select');
  modeSel.innerHTML = game.modes.map(m =>
    `<option value="${m.id}">${m.name}</option>`
  ).join('');
  modeSel.onchange = refreshMaxPlayers;

  $('options-area').innerHTML = (game.options || []).map(o => `
    <label class="checkbox-row">
      <input type="checkbox" id="opt-${o.id}" ${o.default ? 'checked' : ''} />
      <span>${o.name}</span>
    </label>
  `).join('');

  refreshMaxPlayers();
}

function refreshMaxPlayers() {
  const gameId = $('game-select').value;
  const game = window.GameModules[gameId];
  if (!game) return;
  const mode = game.modes.find(m => m.id === $('mode-select').value);
  if (!mode) return;
  const maxSel = $('max-select');
  const options = [];
  for (let n = mode.minPlayers; n <= mode.maxPlayers; n++) {
    options.push(`<option value="${n}">${n} jugadores</option>`);
  }
  maxSel.innerHTML = options.join('');
  maxSel.value = String(mode.maxPlayers);
}

function getSelectedOptions() {
  const gameId = $('game-select').value;
  const game = window.GameModules[gameId];
  if (!game) return {};
  const opts = {};
  (game.options || []).forEach(o => {
    const el = $('opt-' + o.id);
    if (el) opts[o.id] = o.type === 'checkbox' ? el.checked : el.value;
  });
  return opts;
}

socket.on('lobby:update', rooms => {
  const list = $('room-list');
  if (!rooms.length) { list.innerHTML = '<div class="empty">No hay salas. ¡Crea la primera!</div>'; return; }
  list.innerHTML = rooms.map(r => {
    const g = window.GameModules[r.game];
    const gameName = g ? `${g.icon} ${g.name}` : r.game;
    const mode = g ? (g.modes.find(m => m.id === r.mode) || {}).name : r.mode;
    return `
      <div class="room-card">
        <div class="room-info">
          <div class="room-game">${escapeHtml(gameName)}</div>
          <div class="room-mode">${escapeHtml(mode || r.mode)}</div>
          <div class="room-count">${r.players.length}/${r.maxPlayers} jugadores</div>
        </div>
        <div class="room-code">${r.code}</div>
        <button class="btn btn-small" data-code="${r.code}">Unirse</button>
      </div>
    `;
  }).join('');
  list.querySelectorAll('button').forEach(b => b.onclick = () => joinRoom(b.dataset.code));
});

function enterRoom(room) {
  currentRoom = room; isReady = false;
  $('room-code').textContent = room.code;
  const g = window.GameModules[room.game];
  const gameName = g ? `${g.icon} ${g.name}` : room.game;
  const mode = g ? (g.modes.find(m => m.id === room.mode) || {}).name : room.mode;
  $('room-mode-label').textContent = `${gameName} · ${mode || room.mode}`;
  renderRoom(room);
  $('room-chat-log').innerHTML = '';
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
  const rc = room.players.filter(p => p.ready).length;
  $('room-hint').textContent = room.players.length < 2
    ? 'Esperando más jugadores...'
    : `${rc}/${room.players.length} listos`;
}

$('copy-code-btn').onclick = () => {
  const code = currentRoom?.code || '';
  if (!code) return;
  const done = () => toast('Código copiado: ' + code, 'success');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code).then(done).catch(fallback);
  } else fallback();
  function fallback() {
    const inp = document.createElement('input');
    inp.value = code;
    document.body.appendChild(inp);
    inp.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast(code); }
    inp.remove();
  }
};

$('create-btn').onclick = () => {
  const name = $('name-input').value.trim() || 'Anónimo';
  const game = $('game-select').value;
  const mode = $('mode-select').value;
  const maxPlayers = parseInt($('max-select').value);
  const options = getSelectedOptions();
  socket.emit('room:create', {
    name, game, mode, maxPlayers,
    items: !!options.items,
    options,
    clientId: CLIENT_ID,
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
  socket.emit('room:join', { code, name, clientId: CLIENT_ID }, res => {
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
  destroyGameModule();
  show('lobby-screen');
};

// ═══ Chat ═══
function appendChatLine(el, fromName, message) {
  const line = document.createElement('div');
  line.className = 'chat-line';
  line.innerHTML = `<span class="chat-from">${escapeHtml(fromName)}:</span> <span class="chat-msg">${escapeHtml(message)}</span>`;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

function sendChat(inputEl) {
  const msg = inputEl.value.trim();
  if (!msg) return;
  socket.emit('game:chat', msg);
  inputEl.value = '';
}

$('room-chat-send').onclick = () => sendChat($('room-chat-input'));
$('room-chat-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); sendChat($('room-chat-input')); }
});
$('game-chat-send').onclick = () => sendChat($('game-chat-input'));
$('game-chat-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); sendChat($('game-chat-input')); }
});

socket.on('game:chat', ({ fromId, fromName, message }) => {
  const roomLog = $('room-chat-log');
  const gameLog = $('game-chat-log');
  if (!$('room-screen').classList.contains('hidden')) appendChatLine(roomLog, fromName, message);
  if (!$('game-screen').classList.contains('hidden')) appendChatLine(gameLog, fromName, message);
  toast(`💬 ${fromName}: ${message}`, 'info');
});

// ═══ Game start / end ═══
socket.on('game:start', ({ game, mode, items, players, options }) => {
  const gameId = game || 'tetris';
  const mod = window.GameModules[gameId];
  if (!mod) { toast('Juego no encontrado: ' + gameId, 'error'); return; }
  show('game-screen');
  $('game-chat-log').innerHTML = '';
  destroyGameModule();
  currentGameModule = mod.mount({
    container: $('game-container'),
    socket,
    room: currentRoom,
    players,
    myId: socket.id,
    mode,
    items,
    options: options || { items },
    callbacks: {
      onGameOver: (won, score) => showGameOverOverlay(won, score),
      toast,
      isMobile: () => IS_MOBILE,
    },
  });
});

function destroyGameModule() {
  if (currentGameModule && currentGameModule.destroy) {
    try { currentGameModule.destroy(); } catch (e) { console.error(e); }
  }
  currentGameModule = null;
  $('game-container').innerHTML = '';
}

socket.on('room:rematch-go', () => {
  hideGameOverOverlay();
  destroyGameModule();
  show('room-screen');
  isReady = false;
  $('ready-btn').textContent = 'MARCAR LISTO';
  $('ready-btn').classList.remove('ready');
  if (currentRoom) renderRoom(currentRoom);
});

// ═══ Event forwarding to current game module ═══
const FORWARDED = ['state', 'garbage', 'item-effect', 'item-sent',
  'opponent-over', 'player-left', 'player-disconnected', 'player-rejoined', 'winner'];
FORWARDED.forEach(ev => {
  socket.on('game:' + ev, payload => {
    if (currentGameModule && currentGameModule.onEvent) {
      try { currentGameModule.onEvent(ev, payload); }
      catch (e) { console.error('game module error', ev, e); }
    }
  });
});

// ═══ Game over overlay ═══
function showGameOverOverlay(won, score) {
  hideGameOverOverlay();
  const root = $('gameover-root');
  const ov = document.createElement('div');
  ov.className = 'game-over-overlay';
  ov.id = 'gameover-overlay';
  const scoreLine = score != null ? `<p>Puntuación: <strong>${score}</strong></p>` : '';
  ov.innerHTML = `
    <div class="game-over-box">
      <h2>${won ? '🏆 ¡VICTORIA!' : '💀 DERROTA'}</h2>
      ${scoreLine}
      <div class="game-over-actions">
        <button id="rematch-btn" class="btn btn-primary">🔄 Revancha</button>
        <button id="leave-btn-2" class="btn btn-ghost">Salir al lobby</button>
      </div>
    </div>
  `;
  root.appendChild(ov);
  document.getElementById('rematch-btn').onclick = () => {
    socket.emit('room:rematch');
  };
  document.getElementById('leave-btn-2').onclick = () => {
    hideGameOverOverlay();
    destroyGameModule();
    socket.emit('room:leave');
    currentRoom = null; isReady = false;
    show('lobby-screen');
  };
}
function hideGameOverOverlay() {
  const ov = document.getElementById('gameover-overlay');
  if (ov) ov.remove();
}

// ═══ Init ═══
updateCreatePanel();
applyIncognito(localStorage.getItem('incognito') === '1');
