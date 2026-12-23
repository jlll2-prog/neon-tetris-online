(() => {
window.GameModules = window.GameModules || {};

const W = 420, H = 620;
const CANNON_Y = H - 60;
const BASE_Y = 90;
const BASE_W = 160, BASE_H = 70;
const MAX_HP = 150;
const FIRE_RATE = 0.14;
const UNIT_SPEED = 150;

const GATE_TYPES = [
  { op: 'mul', val: 2, color: '#22c55e', label: '×2' },
  { op: 'mul', val: 3, color: '#22c55e', label: '×3' },
  { op: 'add', val: 1, color: '#3b82f6', label: '+1' },
  { op: 'add', val: 2, color: '#3b82f6', label: '+2' },
  { op: 'div', val: 2, color: '#f43f5e', label: '÷2' },
];

function isIncognito() { return document.body.classList.contains('incognito'); }
function bgColor() { return isIncognito() ? '#ffffff' : '#0a0e1a'; }
function A() { return window.PortalAudio || { beep() {} }; }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

window.GameModules.mobcontrol = {
  id: 'mobcontrol',
  name: 'Mob Control',
  icon: '🎯',
  description: 'Mueve el cañón, atraviesa puertas y destruye la base',
  modes: [
    { id: 'duel', name: '⚔️ Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
    { id: 'royale', name: '👑 Battle Royale', minPlayers: 2, maxPlayers: 4 },
  ],
  options: [],
  controls: [
    { key: '← → / A D', desc: 'Mover cañón' },
    { key: 'Espacio / clic', desc: 'Disparar (mantener)' },
    { key: 'P / Esc', desc: 'Pausa' },
  ],

  mount(ctx) {
    const { container, socket, players, myId, mode, callbacks } = ctx;
    const myIdx = players.findIndex(p => p.id === myId);
    const me = players[myIdx];
    const opps = players.filter(p => p.id !== myId);
    const roomCode = ctx.room?.code || 'AAAAAA';

    if (!document.getElementById('mc-style')) {
      const st = document.createElement('style');
      st.id = 'mc-style';
      st.textContent = `
        .mc-hp-bar { width:100%; height:12px; background:rgba(0,0,0,0.4); border:1px solid rgba(255,255,255,0.1); border-radius:6px; overflow:hidden; margin-bottom:6px; }
        .mc-hp-fill { height:100%; width:100%; background:linear-gradient(90deg,#22c55e,#f59e0b); transition:width 0.15s; }
        body.incognito .mc-hp-bar { background:#eee; border-color:#ccc; }
        body.incognito .mc-hp-fill { background:#666; }
        .mc-opp { background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:10px; margin-bottom:8px; cursor:pointer; transition:all 0.15s; }
        .mc-opp.targeted { border-color:#3b82f6; box-shadow:0 0 18px rgba(59,130,246,0.3); }
        .mc-opp.dead { opacity:0.4; }
        .mc-opp-head { display:flex; align-items:center; gap:8px; margin-bottom:6px; }
        .mc-opp-dot { width:12px; height:12px; border-radius:50%; flex-shrink:0; }
        .mc-opp-name { font-weight:700; font-size:13px; flex:1; color:var(--text,#e8ecf2); }
        .mc-opp-hp-num { font-size:12px; color:#8b94a3; font-weight:700; }
        .mc-opp-hpbar { height:8px; background:rgba(0,0,0,0.4); border-radius:4px; overflow:hidden; }
        .mc-opp-hpfill { height:100%; background:#22c55e; transition:width 0.15s; }
        body.incognito .mc-opp { background:#fff; border-color:#ddd; }
        body.incognito .mc-opp-name { color:#333; }
        body.incognito .mc-opp-hpbar { background:#eee; }
        body.incognito .mc-opp-hpfill { background:#666; }
      `;
      document.head.appendChild(st);
    }

    container.innerHTML = `
      <div class="game-layout">
        <aside class="side-panel">
          <div class="side-block stats-block">
            <div class="stat-row"><span>HP BASE</span><span id="mc-myhp">${MAX_HP}</span></div>
          </div>
          <div class="side-block" style="width:100%">
            <div class="side-label">TU BASE</div>
            <div class="mc-hp-bar"><div class="mc-hp-fill" id="mc-myhpbar"></div></div>
          </div>
          <button id="mc-pause-btn" class="btn-pause-side">⏸ Pausa</button>
        </aside>

        <div class="board-wrap">
          <div class="board-title"><span>${escapeHtml(me.name)}</span></div>
          <div class="board-canvas-wrap" id="mc-canvas-wrap">
            <canvas id="mc-canvas"></canvas>
            <div id="mc-countdown" class="countdown-overlay hidden"></div>
            <div id="mc-reconnect" class="reconnect-overlay hidden">
              <div><div class="reconnect-spinner"></div><div class="reconnect-text">RECONECTANDO...</div></div>
            </div>
            <div id="mc-pause" class="pause-overlay hidden">
              <div><div class="pause-title">⏸ PAUSA</div><div class="pause-hint">Pulsa P para continuar</div></div>
            </div>
            <div id="mc-eliminated" class="eliminated-overlay hidden">💀 BASE DESTRUIDA</div>
          </div>
          <div id="mc-target-row" class="target-row"></div>
          <div class="my-controls-hint desktop-hint">← → mover cañón · Espacio/clic disparar · P pausa</div>
          <div class="my-controls-hint mobile-hint">Mantén 🔥 para disparar · desliza para mover</div>
          <div id="mc-mobile" class="mobile-controls" style="grid-template-columns:1fr 1fr">
            <button id="mc-btn-left" class="mbtn">◀</button>
            <button id="mc-btn-fire" class="mbtn">🔥</button>
            <button id="mc-btn-right" class="mbtn">▶</button>
          </div>
        </div>

        <div class="opponents-wrap" id="mc-opponents" style="width:210px"></div>
      </div>
    `;

    const $ = id => document.getElementById(id);
    const canvas = $('mc-canvas');
    canvas.width = W; canvas.height = H;
    const cctx = canvas.getContext('2d');

    // ═══ State ═══
    let myHP = MAX_HP;
    let myCannonX = W / 2;
    let myUnits = [];
    let enemyUnits = [];
    let bullets = [];
    let particles = [];
    let popups = [];
    let shootCooldown = 0;
    let running = true;
    let dead = false;
    let paused = false;
    let disconnected = false;
    let gameOverShown = false;
    let phase = 'countdown';
    let countdownTimer = 100;
    let countdownStep = 0;
    let lastTime = performance.now();
    let lastStateSent = 0;
    let keys = {};
    let shooting = false;
    let leftPressed = false, rightPressed = false;

    const oppsState = {};
    players.forEach((p, i) => {
      if (i === myIdx) return;
      oppsState[p.id] = { idx: i, name: p.name, hp: MAX_HP, dead: false };
    });

    // Generate gates deterministically from room code
    function hashCode(s) {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    }
    function seededRand(seed) {
      let s = seed;
      return () => { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); return ((s ^ (s >>> 16)) >>> 0) / 4294967296; };
    }

    const rows = 5;
    const gates = [];
    for (let r = 0; r < rows; r++) {
      const rand = seededRand(hashCode(`${roomCode}:row:${r}`));
      const rowGates = [];
      const cols = 3;
      for (let c = 0; c < cols; c++) {
        const t = GATE_TYPES[Math.floor(rand() * GATE_TYPES.length)];
        rowGates.push({
          col: c,
          x: (W / (cols + 1)) * (c + 1),
          y: 160 + r * 75,
          type: t,
        });
      }
      gates.push(rowGates);
    }

    // ═══ Helpers ═══
    function shake(t, m) { shakeTime = Math.max(shakeTime, t); shakeMag = Math.max(shakeMag, m); }
    let shakeTime = 0, shakeMag = 0;

    function burst(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 160;
        particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.4 + Math.random() * 0.3, maxLife: 0.7, size: 3 + Math.random() * 4, color });
      }
    }
    function popup(text, x, y, color) {
      popups.push({ text, x, y, life: 0.9, maxLife: 0.9, vy: -50, color });
    }

    function applyGate(value, gateType) {
      if (gateType.op === 'mul') return Math.floor(value * gateType.val);
      if (gateType.op === 'add') return value + gateType.val;
      if (gateType.op === 'div') return Math.max(0, Math.floor(value / gateType.val));
      return value;
    }

    function spawnUnit(x, y, value, color, isEnemy) {
      const units = isEnemy ? enemyUnits : myUnits;
      units.push({
        x, y, value, color,
        vy: -UNIT_SPEED,
        passedRows: new Set(),
      });
    }

    function fire() {
      if (!running || phase !== 'playing' || paused || dead) return;
      if (shootCooldown > 0) return;
      shootCooldown = FIRE_RATE;
      spawnUnit(myCannonX, CANNON_Y - 18, 1, isIncognito() ? '#444' : '#3b82f6', false);
      A().beep(600, 0.04, 'square', 0.04);
    }

    function enemyFire() {
      // Enemy base periodically spawns red units
      if (!running || phase !== 'playing' || paused) return;
      const x = W / 2 + (Math.random() - 0.5) * 80;
      spawnUnit(x, BASE_Y + BASE_H / 2, 1, isIncognito() ? '#888' : '#f43f5e', true);
    }

    function takeBaseDamage(amount) {
      if (dead) return;
      myHP = Math.max(0, myHP - amount);
      $('mc-myhp').textContent = Math.max(0, Math.round(myHP));
      $('mc-myhpbar').style.width = (myHP / MAX_HP * 100) + '%';
      shake(0.15, 6);
      A().beep(200, 0.15, 'sawtooth', 0.06);
      burst(W / 2, CANNON_Y, isIncognito() ? '#666' : '#f43f5e', 12);
      popup('−' + amount, W / 2, CANNON_Y - 30, '#f43f5e');
      sendState(true);
      if (myHP <= 0) finish(false);
    }

    function damageOpponent(amount) {
      const target = opps.find(o => !oppsState[o.id]?.dead) || opps[0];
      if (!target) return;
      socket.emit('game:garbage', { lines: amount, targetId: target.id });
      popup('+' + amount, W / 2, BASE_Y + BASE_H / 2, '#f59e0b');
    }

    function sendState(force = false) {
      if (!force && !running) return;
      const now = performance.now();
      if (!force && now - lastStateSent < 180) return;
      lastStateSent = now;
      socket.emit('game:state', {
        hp: Math.round(myHP),
        dead,
        units: myUnits.map(u => ({ x: Math.round(u.x), y: Math.round(u.y), value: u.value })),
      });
    }

    // ═══ Update ═══
    function update(dt) {
      if (countdownTimer > 0) {
        countdownTimer -= dt * 1000;
        if (countdownTimer <= 0) {
          countdownStep++;
          const el = $('mc-countdown');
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
            phase = 'playing';
            lastTime = performance.now();
          }
        }
        return;
      }
      if (!running) return;

      if (shootCooldown > 0) shootCooldown = Math.max(0, shootCooldown - dt);

      // Cannon movement
      let dir = 0;
      if (keys['ArrowLeft'] || keys['a'] || keys['A'] || leftPressed) dir -= 1;
      if (keys['ArrowRight'] || keys['d'] || keys['D'] || rightPressed) dir += 1;
      if (dir !== 0) {
        myCannonX += dir * 280 * dt;
        myCannonX = Math.max(30, Math.min(W - 30, myCannonX));
      }

      if ((shooting || keys[' ']) && shootCooldown <= 0) fire();

      // My units
      for (let i = myUnits.length - 1; i >= 0; i--) {
        const u = myUnits[i];
        u.y += u.vy * dt;
        // Check gates
        for (let r = 0; r < rows; r++) {
          if (u.passedRows.has(r)) continue;
          const gy = 160 + r * 75;
          if (u.y <= gy + 20 && u.y >= gy - 20) {
            // Find nearest gate in this row
            let nearest = null, bestDist = Infinity;
            for (const g of gates[r]) {
              const d = Math.abs(u.x - g.x);
              if (d < bestDist) { bestDist = d; nearest = g; }
            }
            if (nearest && bestDist < 55) {
              u.value = applyGate(u.value, nearest.type);
              u.passedRows.add(r);
              popup(nearest.type.label, u.x, u.y, nearest.type.color);
              A().beep(nearest.type.op === 'div' ? 320 : 720, 0.05, 'sine', 0.04);
            }
          }
        }
        // Hit base
        if (u.y <= BASE_Y + BASE_H / 2 + 20) {
          damageOpponent(u.value);
          burst(u.x, BASE_Y + BASE_H / 2, u.color, 8);
          myUnits.splice(i, 1);
        }
      }

      // Enemy units
      for (let i = enemyUnits.length - 1; i >= 0; i--) {
        const u = enemyUnits[i];
        u.y += UNIT_SPEED * 0.7 * dt;
        if (u.y >= CANNON_Y) {
          takeBaseDamage(u.value * 2);
          enemyUnits.splice(i, 1);
        }
      }

      // Enemy spawn timer
      enemySpawnTimer -= dt;
      if (enemySpawnTimer <= 0) {
        enemyFire();
        enemySpawnTimer = 1.8 + Math.random() * 1.2;
      }

      // Send state
      sendState();
    }
    let enemySpawnTimer = 2.0;

    function animate(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = popups.length - 1; i >= 0; i--) {
        const p = popups[i];
        p.y += p.vy * dt; p.life -= dt;
        if (p.life <= 0) popups.splice(i, 1);
      }
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    }

    // ═══ Render ═══
    function render() {
      cctx.clearRect(0, 0, W, H);
      cctx.fillStyle = bgColor();
      cctx.fillRect(0, 0, W, H);

      let ox = 0, oy = 0;
      if (shakeTime > 0) {
        const m = shakeMag * Math.min(1, shakeTime / 0.25);
        ox = (Math.random() - 0.5) * m;
        oy = (Math.random() - 0.5) * m;
      }
      cctx.save();
      cctx.translate(ox, oy);

      // Base enemiga arriba
      cctx.fillStyle = isIncognito() ? '#aaa' : '#f43f5e';
      cctx.fillRect(W / 2 - BASE_W / 2, BASE_Y - BASE_H / 2, BASE_W, BASE_H);
      cctx.fillStyle = isIncognito() ? '#fff' : '#0a0e1a';
      cctx.font = 'bold 18px Inter, sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      cctx.fillText('BASE ENEMIGA', W / 2, BASE_Y);

      // Gates
      for (let r = 0; r < rows; r++) {
        for (const g of gates[r]) {
          cctx.fillStyle = g.type.color;
          cctx.fillRect(g.x - 38, g.y - 18, 76, 36);
          cctx.fillStyle = '#ffffff';
          cctx.font = 'bold 18px Inter, sans-serif';
          cctx.fillText(g.type.label, g.x, g.y + 1);
        }
      }

      // Enemy units
      for (const u of enemyUnits) {
        cctx.fillStyle = u.color;
        cctx.beginPath();
        cctx.arc(u.x, u.y, 8 + Math.min(14, u.value * 0.3), 0, Math.PI * 2);
        cctx.fill();
        cctx.fillStyle = '#ffffff';
        cctx.font = 'bold 12px Inter, sans-serif';
        cctx.fillText(String(u.value), u.x, u.y + 1);
      }

      // My units
      for (const u of myUnits) {
        cctx.fillStyle = u.color;
        cctx.beginPath();
        cctx.arc(u.x, u.y, 8 + Math.min(14, u.value * 0.3), 0, Math.PI * 2);
        cctx.fill();
        cctx.fillStyle = '#ffffff';
        cctx.font = 'bold 12px Inter, sans-serif';
        cctx.fillText(String(u.value), u.x, u.y + 1);
      }

      // Cannon
      cctx.fillStyle = isIncognito() ? '#555' : '#3b82f6';
      cctx.fillRect(myCannonX - 18, CANNON_Y - 14, 36, 28);
      cctx.fillRect(myCannonX - 6, CANNON_Y - 32, 12, 20);

      // Particles
      for (const p of particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        cctx.globalAlpha = alpha;
        cctx.fillStyle = p.color;
        cctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      cctx.globalAlpha = 1;

      // Popups
      cctx.font = 'bold 18px Inter, sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      for (const p of popups) {
        const alpha = Math.max(0, p.life / p.maxLife);
        cctx.globalAlpha = alpha;
        cctx.fillStyle = p.color;
        cctx.fillText(p.text, p.x, p.y);
      }
      cctx.globalAlpha = 1;

      cctx.restore();
    }

    function loop(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!paused && !disconnected) {
        if (phase === 'playing' || phase === 'countdown') update(dt);
      }
      animate(dt);
      render();
      if (phase === 'playing' && now - lastStateSent > 180 && !paused && !disconnected) {
        lastStateSent = now;
        sendState(true);
      }
      requestAnimationFrame(loop);
    }

    function finish(won) {
      if (mode === 'duel') {
        if (!running && gameOverShown) return;
        running = false;
        phase = 'finished';
        if (!won) { dead = true; $('mc-eliminated').classList.remove('hidden'); A().beep(200, 0.3, 'sawtooth', 0.08); }
        sendState(true);
        if (!won) socket.emit('game:over');
        $('mc-countdown').classList.add('hidden');
        if (!gameOverShown) { gameOverShown = true; callbacks.onGameOver(won, 0); }
      } else {
        if (won) {
          if (!running && gameOverShown) return;
          running = false;
          phase = 'finished';
          sendState(true);
          $('mc-countdown').classList.add('hidden');
          if (!gameOverShown) { gameOverShown = true; callbacks.onGameOver(true, 0); }
        } else {
          if (dead) return;
          dead = true;
          $('mc-eliminated').classList.remove('hidden');
          socket.emit('game:over');
          sendState(true);
          callbacks.toast('💀 Base destruida. Esperando...', 'error');
        }
      }
    }

    function onOpponentUpdate(id, isDead) {
      if (mode === 'duel' && isDead && running) {
        callbacks.toast('¡Base enemiga destruida! Ganas', 'success');
        finish(true);
      } else if (mode === 'royale' && isDead) {
        callbacks.toast(`💀 ${oppsState[id]?.name} eliminado`, 'info');
      }
    }

    // ═══ Input ═══
    function onKeyDown(e) {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { togglePause(); return; }
      keys[e.key] = true;
      if (['ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
    }
    function onKeyUp(e) { keys[e.key] = false; }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function bindHold(id, onDown, onUp) {
      const btn = $(id); if (!btn) return;
      const down = e => { e.preventDefault(); if (window.PortalAudio) window.PortalAudio.init(); onDown(); };
      const up = e => { if (e) e.preventDefault(); onUp(); };
      btn.onpointerdown = down; btn.onpointerup = up;
      btn.onpointercancel = up; btn.onpointerleave = up;
      btn.oncontextmenu = e => e.preventDefault();
    }
    bindHold('mc-btn-left', () => leftPressed = true, () => leftPressed = false);
    bindHold('mc-btn-right', () => rightPressed = true, () => rightPressed = false);
    bindHold('mc-btn-fire', () => shooting = true, () => shooting = false);

    canvas.addEventListener('pointerdown', () => {
      if (!running || phase !== 'playing' || paused) return;
      if (window.PortalAudio) window.PortalAudio.init();
      shooting = true;
    });
    window.addEventListener('pointerup', () => { shooting = false; });

    function togglePause() {
      if (!running || phase !== 'playing') return;
      paused = !paused;
      $('mc-pause').classList.toggle('hidden', !paused);
      lastTime = performance.now();
    }
    $('mc-pause-btn').onclick = togglePause;

    // Opponents panels
    const oppWrap = $('mc-opponents');
    players.forEach((p, i) => {
      if (i === myIdx) return;
      const el = document.createElement('div');
      el.className = 'mc-opp';
      el.dataset.idx = i;
      el.innerHTML = `
        <div class="mc-opp-head">
          <div class="mc-opp-dot" style="background:${isIncognito() ? '#666' : '#f43f5e'}"></div>
          <div class="mc-opp-name">${escapeHtml(p.name)}</div>
          <div class="mc-opp-hp-num">${MAX_HP}</div>
        </div>
        <div class="mc-opp-hpbar"><div class="mc-opp-hpfill" style="width:100%"></div></div>
      `;
      oppWrap.appendChild(el);
    });

    function renderTargetRow() {
      const row = $('mc-target-row');
      if (!opps.length) { row.innerHTML = ''; return; }
      row.innerHTML = `<span class="target-label">🎯 Objetivo:</span>` +
        players.map((p, i) => {
          if (i === myIdx) return '';
          const isDead = oppsState[p.id]?.dead;
          return `<button class="target-chip ${i === 0 ? 'selected' : ''} ${isDead ? 'dead' : ''}" data-idx="${i}" ${isDead ? 'disabled' : ''}>${escapeHtml(p.name)}</button>`;
        }).join('');
      row.querySelectorAll('button').forEach(b => b.onclick = () => {
        row.querySelectorAll('.target-chip').forEach(x => x.classList.remove('selected'));
        b.classList.add('selected');
        document.querySelectorAll('.mc-opp').forEach(el => el.classList.toggle('targeted', parseInt(el.dataset.idx) === parseInt(b.dataset.idx)));
      });
    }
    renderTargetRow();

    // Init
    $('mc-myhp').textContent = MAX_HP;
    $('mc-myhpbar').style.width = '100%';
    $('mc-countdown').classList.remove('hidden');
    countdownStep = 0;
    countdownTimer = 100;
    phase = 'countdown';
    lastTime = performance.now();
    requestAnimationFrame(loop);
    sendState(true);

    return {
      destroy() {
        running = false;
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      },
      onEvent(ev, payload) {
        if (ev === 'state') {
          const o = oppsState[payload.playerId];
          if (!o) return;
          const wasDead = o.dead;
          o.hp = payload.hp ?? MAX_HP;
          o.dead = !!payload.dead;
          const el = document.querySelector(`.mc-opp[data-idx="${o.idx}"]`);
          if (el) {
            el.querySelector('.mc-opp-hp-num').textContent = Math.max(0, Math.round(o.hp));
            el.querySelector('.mc-opp-hpfill').style.width = (o.hp / MAX_HP * 100) + '%';
            el.classList.toggle('dead', !!o.dead);
          }
          if (wasDead !== o.dead) onOpponentUpdate(payload.playerId, o.dead);
        } else if (ev === 'garbage') {
          if (payload.lines > 0) takeBaseDamage(payload.lines);
        } else if (ev === 'opponent-over') {
          const o = oppsState[payload.playerId];
          if (o && !o.dead) {
            o.dead = true;
            onOpponentUpdate(payload.playerId, true);
          }
        } else if (ev === 'player-left') {
          const o = oppsState[payload.playerId];
          if (o && !o.dead) {
            o.dead = true;
            onOpponentUpdate(payload.playerId, true);
          }
        } else if (ev === 'winner') {
          const won = payload.playerId === myId;
          running = false;
          phase = 'finished';
          if (!won) dead = true;
          if (!gameOverShown) { gameOverShown = true; callbacks.onGameOver(won, 0); }
        }
      },
      onDisconnect() {
        disconnected = true;
        paused = true;
        $('mc-reconnect').classList.remove('hidden');
      },
      onReconnect() {
        disconnected = false;
        paused = false;
        $('mc-reconnect').classList.add('hidden');
        lastTime = performance.now();
      },
    };
  }
};
})();
