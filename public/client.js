const socket = io();
const $ = id => document.getElementById(id);

let currentRoom = null;
let isReady = false;
let INCOGNITO = false;
let currentGameModule = null;
let activeGameId = null;
let disconnected = false;

let CLIENT_ID = sessionStorage.getItem('portalClientId');
if (!CLIENT_ID) {
  CLIENT_ID = 'c_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem('portalClientId', CLIENT_ID);
}

const params = new URLSearchParams(location.search);
let IS_MOBILE = matchMedia('(pointer: coarse)').matches ||
  (('ontouchstart' in window) && window.innerWidth <= 1024);
if (params.get('mobile') === '1') IS_MOBILE = true;
if (params.get('mobile') === '0') IS_MOBILE = false;
document.body.classList.toggle('mobile-device', IS_MOBILE);

document.addEventListener('pointerdown', () => {
  if (window.PortalAudio) window.PortalAudio.init();
}, { once: true });

// ═══ Nombre ═══
function getUserName() { return sessionStorage.getItem('portalName') || 'Anónimo'; }
function updateNameChip() {
  const chip = $('name-chip');
  if (chip) chip.textContent = '👤 ' + getUserName();
}
const nameModal = $('name-modal');
const nameInput = $('name-modal-input');
const nameSave = $('name-modal-save');
function openNameModal() {
  nameInput.value = sessionStorage.getItem('portalName') || '';
  nameModal.classList.remove('hidden');
  setTimeout(() => nameInput.focus(), 80);
}
function closeNameModal() { nameModal.classList.add('hidden'); }
function saveName() {
  const v = nameInput.value.trim();
  if (!v) { nameInput.focus(); return; }
  sessionStorage.setItem('portalName', v);
  closeNameModal();
  updateNameChip();
}
nameSave.onclick = saveName;
nameInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); saveName(); }
});
$('name-chip').onclick = openNameModal;

// ═══ Utilidades ═══
function show(id) {
  const current = document.querySelector('.screen:not(.hidden)');
  if (current && current.id === id) return;
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.toggle('hidden', s.id !== id);
    s.classList.remove('animating');
  });
  const el = document.getElementById(id);
  if (el) el.classList.add('animating');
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
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ═══ Incógnito ═══
function applyIncognito(on) {
  INCOGNITO = !!on;
  document.body.classList.toggle('incognito', INCOGNITO);
  localStorage.setItem('incognito', INCOGNITO ? '1' : '0');
  document.title = INCOGNITO ? 'Documento sin título - Word' : 'Recreo';
  const title = $('main-title');
  if (title) title.textContent = INCOGNITO ? 'Documento sin título' : 'Recreo';
  const sub = $('main-subtitle');
  if (sub) sub.textContent = INCOGNITO ? 'Hoja de cálculo · 3 columnas' : 'Juega con amigos · Salas en tiempo real';
  const btn = $('incognito-btn');
  btn.textContent = INCOGNITO ? '☀' : '🕶️';
  btn.title = INCOGNITO ? 'Volver al modo normal' : 'Modo discreto';
}
$('incognito-btn').onclick = () => applyIncognito(!INCOGNITO);

// ═══ Mute ═══
function updateMuteButton() {
  const muted = window.PortalAudio && window.PortalAudio.isMuted();
  const btn = $('mute-btn');
  if (btn) { btn.textContent = muted ? '🔇' : '🔊'; btn.title = muted ? 'Activar sonido' : 'Silenciar'; }
}
$('mute-btn').onclick = () => {
  if (!window.PortalAudio) return;
  window.PortalAudio.setMuted(!window.PortalAudio.isMuted());
  updateMuteButton();
  if (!window.PortalAudio.isMuted()) window.PortalAudio.beep(660, 0.05, 'sine', 0.05);
};

// ═══ Help ═══
$('help-btn').onclick = () => {
  const gameId = activeGameId || $('game-select').value;
  const game = window.GameModules[gameId];
  if (!game) { toast('No hay juego seleccionado', 'info'); return; }
  $('help-title').textContent = `${game.icon} ${game.name} — Controles`;
  $('help-controls').innerHTML = (game.controls || []).map(c =>
    `<li><kbd>${escapeHtml(c.key)}</kbd>${escapeHtml(c.desc)}</li>`
  ).join('');
  $('help-modal').classList.remove('hidden');
};
$('help-close').onclick = () => $('help-modal').classList.add('hidden');
$('help-modal').onclick = (e) => { if (e.target.id === 'help-modal') $('help-modal').classList.add('hidden'); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('help-modal').classList.contains('hidden')) $('help-modal').classList.add('hidden');
});

// ═══ Stats ═══
function getGameStats(gameId) {
  try {
    const raw = localStorage.getItem('portalStats_' + gameId);
    return raw ? JSON.parse(raw) : { wins: 0, losses: 0, bestScore: 0, games: 0 };
  } catch (e) { return { wins: 0, losses: 0, bestScore: 0, games: 0 }; }
}
function recordGameEnd(gameId, won, score) {
  if (!gameId) return;
  const stats = getGameStats(gameId);
  stats.games++;
  if (won) stats.wins++; else stats.losses++;
  if (score && score > stats.bestScore) stats.bestScore = score;
  localStorage.setItem('portalStats_' + gameId, JSON.stringify(stats));
}
function updateGameStatsDisplay(gameId) {
  const el = $('game-stats');
  if (!el || !gameId) return;
  const stats = getGameStats(gameId);
  if (stats.games === 0) el.textContent = 'Aún no has jugado a este juego';
  else el.innerHTML = `📊 <strong>${stats.wins}</strong>W · <strong>${stats.losses}</strong>L · Mejor: <strong>${stats.bestScore}</strong>`;
}

// ═══ Ping ═══
setInterval(() => {
  const t = performance.now();
  socket.emit('ping-check', () => {
    const p = Math.round(performance.now() - t);
    const el = $('ping-display');
    if (el) el.textContent = p + 'ms';
  });
}, 2000);
setInterval(() => {
  if (socket.connected) socket.emit('ping-check', () => {});
}, 30000);

// ═══ Reconnection ═══
socket.on('disconnect', () => {
  disconnected = true;
  if (currentGameModule && currentGameModule.onDisconnect) currentGameModule.onDisconnect();
});
socket.on('connect', () => {
  const was = disconnected;
  disconnected = false;
  if (window.PortalAudio) window.PortalAudio.init();
  if (was && currentRoom) {
    socket.emit('room:rejoin', { code: currentRoom.code, clientId: CLIENT_ID }, (res) => {
      if (res.ok) {
        if (currentGameModule && currentGameModule.onReconnect) currentGameModule.onReconnect();
        toast('Reconectado', 'success');
      } else {
        toast('No se pudo reconectar. Volviendo al lobby...', 'error');
        currentRoom = null; isReady = false;
        destroyGameModule();
        show('lobby-screen');
      }
    });
  }
});

// ═══ Lobby panel ═══
function updateCreatePanel() {
  const games = Object.values(window.GameModules);
  const gameSelect = $('game-select');
  gameSelect.innerHTML = games.map(g =>
    `<option value="${g.id}">${g.icon} ${g.name}</option>`
  ).join('');

  const gameCards = $('game-cards');
  gameCards.innerHTML = games.map((g, i) => `
    <button class="game-card ${i === 0 ? 'selected' : ''}" data-value="${g.id}" type="button">
      <div class="gc-icon">${g.icon}</div>
      <div class="gc-name">${escapeHtml(g.name)}</div>
      <div class="gc-desc">${escapeHtml(g.description || '')}</div>
    </button>
  `).join('');
  gameCards.querySelectorAll('.game-card').forEach(c => {
    c.onclick = () => {
      gameCards.querySelectorAll('.game-card').forEach(x => x.classList.remove('selected'));
      c.classList.add('selected');
      gameSelect.value = c.dataset.value;
      refreshModeAndOptions();
    };
  });

  gameSelect.onchange = refreshModeAndOptions;
  refreshModeAndOptions();
}

function refreshModeAndOptions() {
  const gameId = $('game-select').value;
  const game = window.GameModules[gameId];
  if (!game) return;

  const modeSelect = $('mode-select');
  modeSelect.innerHTML = game.modes.map(m =>
    `<option value="${m.id}">${m.name}</option>`
  ).join('');

  const modePills = $('mode-pills');
  modePills.innerHTML = game.modes.map((m, i) => `
    <button class="pill ${i === 0 ? 'selected' : ''}" data-value="${m.id}" type="button">${m.name}</button>
  `).join('');
  modePills.querySelectorAll('.pill').forEach(p => {
    p.onclick = () => {
      modePills.querySelectorAll('.pill').forEach(x => x.classList.remove('selected'));
      p.classList.add('selected');
      modeSelect.value = p.dataset.value;
      refreshMaxPlayers();
    };
  });

  $('options-area').innerHTML = (game.options || []).map(o => {
    if (o.type === 'select') {
      return `<div class="field-label">${escapeHtml(o.name)}</div>
        <select id="opt-${o.id}">
          ${o.choices.map(c => `<option value="${escapeHtml(c.value)}" ${c.value === o.default ? 'selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}
        </select>`;
    }
    return `<label class="checkbox-row">
      <input type="checkbox" id="opt-${o.id}" ${o.default ? 'checked' : ''} />
      <span>${escapeHtml(o.name)}</span>
    </label>`;
  }).join('');

  updateGameStatsDisplay(gameId);
  refreshMaxPlayers();
}

function refreshMaxPlayers() {
  const gameId = $('game-select').value;
  const game = window.GameModules[gameId];
  if (!game) return;
  const modeId = $('mode-select').value;
  const mode = game.modes.find(m => m.id === modeId);
  if (!mode) return;

  const maxSelect = $('max-select');
  const options = [];
  for (let n = mode.minPlayers; n <= mode.maxPlayers; n++) {
    options.push(`<option value="${n}">${n} jugadores</option>`);
  }
  maxSelect.innerHTML = options.join('');
  maxSelect.value = String(mode.maxPlayers);

  const playerPills = $('player-pills');
  playerPills.innerHTML = '';
  for (let n = mode.minPlayers; n <= mode.maxPlayers; n++) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'pill' + (n === mode.maxPlayers ? ' selected' : '');
    pill.dataset.value = String(n);
    pill.textContent = String(n);
    pill.onclick = () => {
      playerPills.querySelectorAll('.pill').forEach(x => x.classList.remove('selected'));
      pill.classList.add('selected');
      maxSelect.value = String(n);
    };
    playerPills.appendChild(pill);
  }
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
  const badge = $('room-count-badge');
  if (badge) badge.textContent = rooms.length;
  if (!rooms.length) {
    list.innerHTML = '<div class="empty">No hay salas abiertas · ¡Crea la primera!</div>';
    return;
  }
  list.innerHTML = rooms.map(r => {
    const g = window.GameModules[r.game];
    const gameName = g ? `${g.icon} ${g.name}` : r.game;
    const mode = g ? (g.modes.find(m => m.id === r.mode) || {}).name : r.mode;
    return `<div class="room-card">
      <div class="room-info">
        <div class="room-game">${escapeHtml(gameName)}</div>
        <div class="room-mode">${escapeHtml(mode || r.mode)}</div>
        <div class="room-count">${r.players.length}/${r.maxPlayers} jugadores</div>
      </div>
      <div class="room-code">${r.code}</div>
      <button class="btn btn-small btn-primary" data-code="${r.code}">Unirse</button>
    </div>`;
  }).join('');
  list.querySelectorAll('button').forEach(b => b.onclick = () => joinRoom(b.dataset.code));
});

function enterRoom(room) {
  currentRoom = room; isReady = false;
  const g = window.GameModules[room.game];
  $('room-code').textContent = room.code;
  $('room-game-icon').textContent = g ? g.icon : '🎮';
  $('room-game-name').textContent = g ? g.name : room.game;
  const mode = g ? (g.modes.find(m => m.id === room.mode) || {}).name : room.mode;
  $('room-mode-label').textContent = mode || room.mode;
  $('room-chat-log').innerHTML = '';
  $('ready-btn').textContent = 'MARCAR LISTO';
  $('ready-btn').classList.remove('ready');
  renderRoom(room);
  show('room-screen');
}

function renderRoom(room) {
  const playersDiv = $('room-players');
  playersDiv.innerHTML = '';

  room.players.forEach(p => {
    const isMe = p.id === socket.id;
    const initial = (p.name || '?').charAt(0).toUpperCase();
    const card = document.createElement('div');
    card.className = 'player-card';
    if (isMe) card.classList.add('me');
    if (p.ready) card.classList.add('ready');
    card.innerHTML = `
      <div class="pc-avatar">${escapeHtml(initial)}</div>
      <div class="pc-info">
        <div class="pc-name">
          ${escapeHtml(p.name)}
          ${isMe ? '<span class="pc-me">TÚ</span>' : ''}
        </div>
        <div class="pc-status ${p.ready ? 'ready' : ''}">
          ${p.ready ? '✓ Listo' : '· Esperando'}
        </div>
      </div>
      <div class="pc-check">✓</div>
    `;
    playersDiv.appendChild(card);
  });

  const emptyCount = Math.max(0, room.maxPlayers - room.players.length);
  for (let i = 0; i < emptyCount; i++) {
    const card = document.createElement('div');
    card.className = 'player-card empty';
    card.innerHTML = `
      <div class="pc-avatar">?</div>
      <div class="pc-info">
        <div class="pc-name">Esperando jugador...</div>
      </div>
    `;
    playersDiv.appendChild(card);
  }

  $('room-count-label').textContent = `${room.players.length}/${room.maxPlayers}`;

  const rc = room.players.filter(p => p.ready).length;
  const full = room.players.length >= room.maxPlayers;
  if (!full) {
    const need = room.maxPlayers - room.players.length;
    $('room-hint').textContent = `Faltan ${need} jugador${need !== 1 ? 'es' : ''} · ${rc} listo${rc !== 1 ? 's' : ''}`;
  } else {
    $('room-hint').textContent = `${rc}/${room.players.length} listos`;
  }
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
    document.body.appendChild(inp); inp.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast(code); }
    inp.remove();
  }
};

$('create-btn').onclick = () => {
  const name = getUserName();
  const game = $('game-select').value;
  const mode = $('mode-select').value;
  const maxPlayers = parseInt($('max-select').value);
  const options = getSelectedOptions();
  socket.emit('room:create', {
    name, game, mode, maxPlayers,
    items: !!options.items, options, clientId: CLIENT_ID,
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
$('code-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('join-btn').click(); }
});
function joinRoom(code) {
  const name = getUserName();
  socket.emit('room:join', { code, name, clientId: CLIENT_ID }, res => {
    if (!res.ok) return toast(res.error, 'error');
    enterRoom(res.room);
  });
}
socket.on('room:update', room => { currentRoom = room; renderRoom(room); });

$('ready-btn').onclick = () => {
  isReady = !isReady;
  socket.emit('room:ready', isReady);
  $('ready-btn').textContent = isReady ? '✓ LISTO · CANCELAR' : 'MARCAR LISTO';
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
  if (!$('room-screen').classList.contains('hidden')) appendChatLine($('room-chat-log'), fromName, message);
  if (!$('game-screen').classList.contains('hidden')) appendChatLine($('game-chat-log'), fromName, message);
  toast(`💬 ${fromName}: ${message}`, 'info');
});

// ═══ Game start/end ═══
socket.on('game:start', ({ game, mode, items, players, options }) => {
  const gameId = game || 'tetris';
  activeGameId = gameId;
  const mod = window.GameModules[gameId];
  if (!mod) { toast('Juego no encontrado: ' + gameId, 'error'); return; }
  show('game-screen');
  $('game-chat-log').innerHTML = '';
  destroyGameModule();
  currentGameModule = mod.mount({
    container: $('game-container'),
    socket, room: currentRoom, players, myId: socket.id,
    mode, items, options: options || { items },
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
  activeGameId = null;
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

function showGameOverOverlay(won, score) {
  if (activeGameId) {
    recordGameEnd(activeGameId, won, score);
    updateGameStatsDisplay(activeGameId);
  }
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
  document.getElementById('rematch-btn').onclick = () => socket.emit('room:rematch');
  document.getElementById('leave-btn-2').onclick = () => {
    hideGameOverOverlay(); destroyGameModule();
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
updateMuteButton();
updateNameChip();
applyIncognito(localStorage.getItem('incognito') === '1');
openNameModal();
