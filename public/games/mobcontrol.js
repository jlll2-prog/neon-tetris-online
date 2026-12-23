(() => {
window.GameModules = window.GameModules || {};

const W = 800, H = 520;
const BASE_R = 48;
const HP_MAX = 100;
const RESERVE_START = 8;
const RESERVE_CAP = 30;
const RESERVE_TICK = 0.35;
const FIRE_COOLDOWN = 0.5;
const TRAVEL_TIME = 2.0;
const OVERCHARGE_DURATION = 3.0;
const OVERCHARGE_COOLDOWN = 12.0;
const OVERCHARGE_MULT = 2.0;
const GATE_COUNT = 2;

const PLAYER_COLORS = ['#3b82f6', '#f43f5e', '#22c55e', '#f59e0b'];
const PLAYER_COLORS_INCOG = ['#4a4a4a', '#6a6a6a', '#5a5a5a', '#7a7a7a'];

function isIncognito() { return document.body.classList.contains('incognito'); }
function bgColor() { return isIncognito() ? '#ffffff' : '#0a0e1a'; }
function playerColor(idx) { return (isIncognito() ? PLAYER_COLORS_INCOG : PLAYER_COLORS)[idx % 4]; }

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function seededRandom(seed) {
  let s = seed;
  return function() {
    s = Math.imul(s ^ (s >>> 15), 2246822507);
    s = Math.imul(s ^ (s >>> 13), 3266489909);
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
  };
}
function getGate(roomCode, laneIdx, gateIdx) {
  const seed = hashStr(`${roomCode}:${laneIdx}:${gateIdx}`);
  const r = seededRandom(seed)();
  if (r < 0.30) return { op: 'mul', value: 2 };
  if (r < 0.55) return { op: 'add', value: 10 };
  if (r < 0.80) return { op: 'add', value: 5 };
  return { op: 'div', value: 2 };
}
function applyGate(val, gate) {
  if (gate.op === 'mul') return Math.floor(val * gate.value);
  if (gate.op === 'add') return val + gate.value;
  if (gate.op === 'div') return Math.max(1, Math.floor(val / gate.value));
  return val;
}
function gateLabel(gate) {
  if (gate.op === 'mul') return '×' + gate.value;
  if (gate.op === 'add') return '+' + gate.value;
  if (gate.op === 'div') return '÷' + gate.value;
  return '?';
}
function gatePositive(gate) {
  return gate.op === 'mul' || gate.op === 'add';
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function A() { return window.PortalAudio || { beep() {}, arpeggio() {} }; }

function getLayout(playerCount) {
  if (playerCount === 2) {
    return {
      bases: [{ x: 170, y: 260 }, { x: 630, y: 260 }],
      lanes: [{ from: 0, to: 1 }],
    };
  }
  if (playerCount === 3) {
    return {
      bases: [{ x: 400, y: 90 }, { x: 140, y: 430 }, { x: 660, y: 430 }],
      lanes: [{ from: 0, to: 1 }, { from: 0, to: 2 }, { from: 1, to: 2 }],
    };
  }
  return {
    bases: [{ x: 140, y: 120 }, { x: 660, y: 120 }, { x: 660, y: 400 }, { x: 140, y: 400 }],
    lanes: [
      { from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 0 },
      { from: 0, to: 2 }, { from: 1, to: 3 },
    ],
  };
}

window.GameModules.mobcontrol = {
  id: 'mobcontrol',
  name: 'Mob Control',
  icon: '🎮',
  description: 'Lanza oleadas hacia tus rivales',
  modes: [
    { id: 'duel', name: '⚔️ Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
    { id: 'royale', name: '👑 Battle Royale', minPlayers: 2, maxPlayers: 4 },
  ],
  options: [],
  controls: [
    { key: 'Clic base enemiga', desc: 'Cambiar objetivo' },
    { key: 'Tab', desc: 'Ciclar objetivo' },
    { key: 'Espacio / clic en mapa', desc: 'Disparar oleada' },
    { key: 'E', desc: 'Activar sobrecarga' },
    { key: 'P / Esc', desc: 'Pausa' },
  ],

  mount(ctx) {
    const { container, socket, players, myId, mode, callbacks } = ctx;
    const myIdx = players.findIndex(p => p.id === myId);
    const me = players[myIdx];
    const opps = players.filter(p => p.id !== myId);
    const layout = getLayout(players.length);
    const roomCode = ctx.room?.code || 'AAAAAA';

    if (!document.getElementById('mc-style')) {
      const st = document.createElement('style');
      st.id = 'mc-style';
      st.textContent = `
        .mc-bar { width:100%; height:10px; background:rgba(0,0,0,0.4); border:1px solid rgba(255,255,255,0.1); border-radius:6px; overflow:hidden; }
        .mc-fill { height:100%; width:0%; background:linear-gradient(90deg,#3b82f6,#f59e0b); transition:width 0.1s; }
        body.incognito .mc-bar { background:#eee; border-color:#ccc; }
        body.incognito .mc-fill { background:#666; }
        .mc-opp { position:relative; background:rgba(255,255,255,0.04); backdrop-filter:blur(20px); border:1px solid rgba(255,255,255,0.08); border-radius:14px; padding:10px; cursor:pointer; transition:all 0.15s; margin-bottom:8px; }
        .mc-opp:hover { border-color:rgba(59,130,246,0.4); }
        .mc-opp.targeted { border-color:#3b82f6; box-shadow:0 0 20px rgba(59,130,246,0.3); }
        .mc-opp.dead { opacity:0.4; }
        .mc-opp-head { display:flex; align-items:center; gap:8px; margin-bottom:6px; }
        .mc-opp-dot { width:14px; height:14px; border-radius:50%; flex-shrink:0; }
        .mc-opp-name { font-weight:700; font-size:13px; flex:1; color:var(--text,#e8ecf2); }
        .mc-opp-hp-num { font-size:12px; color:#8b94a3; font-weight:700; }
        .mc-opp-hpbar { height:8px; background:rgba(0,0,0,0.4); border-radius:4px; overflow:hidden; }
        .mc-opp-hpbar-fill { height:100%; background:#22c55e; transition:width 0.2s; }
        body.incognito .mc-opp { background:#fff; border-color:#ddd; }
        body.incognito .mc-opp.targeted { border-color:#666; box-shadow:none; }
        body.incognito .mc-opp-name { color:#333; }
        body.incognito .mc-opp-hpbar { background:#eee; }
        body.incognito .mc-opp-hpbar-fill { background:#666; }
        .mc-reserve-row { display:flex; justify-content:space-between; align-items:baseline; width:100%; margin-top:4px; }
        .mc-reserve-label { font-size:10px; color:#8b94a3; letter-spacing:1px; }
        .mc-reserve-num { font-size:18px; font-weight:800; color:#3b82f6; }
        .mc-reserve-num.active { color:#f59e0b; }
        body.incognito .mc-reserve-num { color:#333; }
        .mc-reserve-bar { width:100%; height:4px; background:rgba(255,255,255,0.08); border-radius:2px; overflow:hidden; margin-top:4px; }
        .mc-reserve-fill { height:100%; background:#3b82f6; transition:width 0.1s; }
        body.incognito .mc-reserve-fill { background:#666; }
      `;
      document.head.appendChild(st);
    }

    container.innerHTML = `
      <div class="game-layout">
        <aside class="side-panel">
          <div class="side-block stats-block">
            <div class="stat-row"><span>HP</span><span id="mc-hp">100</span></div>
            <div class="stat-row"><span>OBJETIVO</span><span id="mc-target">—</span></div>
          </div>
          <div class="side-block" style="width:100%">
            <div class="side-label">RESERVA</div>
            <div class="mc-reserve-row">
              <span class="mc-reserve-label">UNID.</span>
              <span class="mc-reserve-num" id="mc-reserve">8</span>
            </div>
            <div class="mc-reserve-bar"><div class="mc-reserve-fill" id="mc-reserve-bar"></div></div>
          </div>
          <div class="side-block" style="width:100%">
            <div class="side-label">SOBRECARGA</div>
            <div class="mc-bar"><div class="mc-fill" id="mc-overcharge"></div></div>
            <button id="mc-overcharge-btn" class="btn-pause-side" style="width:100%;margin-top:6px">⚡ Activar (E)</button>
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
            <div id="mc-eliminated" class="eliminated-overlay hidden">💀 ELIMINADO</div>
          </div>
          <div id="mc-target-row" class="target-row"></div>
          <div class="my-controls-hint desktop-hint">Clic base enemiga · Tab cambia · Espacio/clic dispara · E sobrecarga</div>
          <div class="my-controls-hint mobile-hint">Toca base rival · 🔥 dispara · ⚡ sobrecarga</div>
          <div id="mc-mobile" class="mobile-controls" style="grid-template-columns:1fr 1fr 1fr">
            <button id="mc-btn-fire" class="mbtn">🔥</button>
            <button id="mc-btn-overcharge" class="mbtn">⚡</button>
            <button id="mc-btn-tab" class="mbtn">🎯</button>
          </div>
        </div>

        <div class="opponents-wrap" id="mc-opponents" style="width:220px"></div>
      </div>
    `;

    const $ = id => document.getElementById(id);
    const canvas = $('mc-canvas');
    canvas.width = W;
    canvas.height = H;
    const cctx = canvas.getContext('2d');

    // ═══ State ═══
    let myHP = HP_MAX;
    let reserve = RESERVE_START;
    let overchargeTimer = 0;
    let overchargeCooldown = 0;
    let fireCooldown = 0;
    let targetIdx = -1;
    let myWaves = [];
    let enemyWaves = [];
    let particles = [];
    let popups = [];
    let shakeTime = 0, shakeMag = 0;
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
    let myDamageDealt = 0;

    const oppsState = {};
    players.forEach((p, i) => {
      if (i === myIdx) return;
      oppsState[p.id] = {
        idx: i,
        name: p.name,
        hp: HP_MAX,
        dead: false,
        disconnected: false,
      };
    });

    // Precompute gate values per lane
    const gatesByLane = layout.lanes.map((_, laneIdx) => {
      const arr = [];
      for (let g = 0; g < GATE_COUNT; g++) {
        arr.push(getGate(roomCode, laneIdx, g));
      }
      return arr;
    });

    function findLaneBetween(fromIdx, toIdx) {
      for (let i = 0; i < layout.lanes.length; i++) {
        const l = layout.lanes[i];
        if ((l.from === fromIdx && l.to === toIdx) || (l.from === toIdx && l.to === fromIdx)) return i;
      }
      return -1;
    }

    function laneWorldPos(laneIdx, pos) {
      const lane = layout.lanes[laneIdx];
      const from = layout.bases[lane.from];
      const to = layout.bases[lane.to];
      const dx = to.x - from.x, dy = to.y - from.y;
      const len = Math.hypot(dx, dy);
      const ux = dx / len, uy = dy / len;
      const startX = from.x + ux * BASE_R;
      const startY = from.y + uy * BASE_R;
      const endX = to.x - ux * BASE_R;
      const endY = to.y - uy * BASE_R;
      return {
        x: startX + (endX - startX) * pos,
        y: startY + (endY - startY) * pos,
        startX, startY, endX, endY,
      };
    }

    function gateWorldPos(laneIdx, gateIdx) {
      const frac = (gateIdx + 1) / (GATE_COUNT + 1);
      return laneWorldPos(laneIdx, frac);
    }

    // ═══ Popups/particles ═══
    function popup(text, x, y, color) {
      popups.push({ text, x, y, life: 0.9, maxLife: 0.9, vy: -50, color });
    }
    function burst(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 180;
        particles.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
          life: 0.5 + Math.random() * 0.3, maxLife: 0.8,
          size: 3 + Math.random() * 4, color,
        });
      }
    }
    function shake(t, m) { shakeTime = Math.max(shakeTime, t); shakeMag = Math.max(shakeMag, m); }

    // ═══ Target selection ═══
    function pickInitialTarget() {
      const alive = Object.keys(oppsState).find(id => !oppsState[id].dead);
      if (alive) targetIdx = oppsState[alive].idx;
      else targetIdx = -1;
    }
    pickInitialTarget();

    function targetPlayer() {
      if (targetIdx < 0) return null;
      const p = players[targetIdx];
      if (!p || !oppsState[p.id] || oppsState[p.id].dead) return null;
      return p;
    }

    function selectTarget(idx) {
      if (idx === myIdx) return;
      const p = players[idx];
      if (!p || !oppsState[p.id] || oppsState[p.id].dead) return;
      targetIdx = idx;
      updateTargetVisuals();
    }
    function cycleTarget() {
      const alive = [];
      for (let i = 0; i < players.length; i++) {
        if (i === myIdx) continue;
        const p = players[i];
        if (oppsState[p.id] && !oppsState[p.id].dead) alive.push(i);
      }
      if (alive.length <= 1) return;
      const cur = alive.indexOf(targetIdx);
      selectTarget(alive[(cur + 1) % alive.length]);
    }

    function renderTargetRow() {
      const row = $('mc-target-row');
      if (!opps.length) { row.innerHTML = ''; return; }
      row.innerHTML = `<span class="target-label">🎯 Objetivo:</span>` +
        players.map((p, i) => {
          if (i === myIdx) return '';
          const isDead = oppsState[p.id]?.dead;
          return `<button class="target-chip ${i === targetIdx ? 'selected' : ''} ${isDead ? 'dead' : ''}" data-idx="${i}" ${isDead ? 'disabled' : ''}>${escapeHtml(p.name)}</button>`;
        }).join('');
      row.querySelectorAll('button').forEach(b => b.onclick = () => selectTarget(parseInt(b.dataset.idx)));
    }
    function updateTargetVisuals() {
      document.querySelectorAll('#mc-target-row .target-chip').forEach(c => {
        c.classList.toggle('selected', parseInt(c.dataset.idx) === targetIdx);
      });
      document.querySelectorAll('.mc-opp').forEach(p => {
        p.classList.toggle('targeted', parseInt(p.dataset.idx) === targetIdx);
      });
      const tp = targetPlayer();
      $('mc-target').textContent = tp ? tp.name : '—';
    }

    // ═══ Actions ═══
    function tryFire() {
      if (!running || phase !== 'playing' || paused || dead) return;
      if (fireCooldown > 0) return;
      if (reserve < 1) return;
      const tp = targetPlayer();
      if (!tp) return;
      const tIdx = players.findIndex(p => p.id === tp.id);
      const laneIdx = findLaneBetween(myIdx, tIdx);
      if (laneIdx === -1) return;

      const lane = layout.lanes[laneIdx];
      const dir = (lane.from === myIdx) ? 1 : -1;
      const pos = (dir === 1) ? 0 : 1;
      const value = Math.floor(reserve);

      myWaves.push({
        lane: laneIdx,
        pos, dir,
        value,
        passedGates: new Set(),
        targetIdx: tIdx,
      });

      reserve = 0;
      fireCooldown = FIRE_COOLDOWN;
      A().beep(600, 0.05, 'square', 0.05);
      const base = layout.bases[myIdx];
      burst(base.x, base.y, playerColor(myIdx), 8);
    }

    function tryOvercharge() {
      if (!running || phase !== 'playing' || paused || dead) return;
      if (overchargeCooldown > 0 || overchargeTimer > 0) return;
      overchargeTimer = OVERCHARGE_DURATION;
      overchargeCooldown = OVERCHARGE_COOLDOWN;
      A().beep(880, 0.15, 'sine', 0.06);
      const base = layout.bases[myIdx];
      popup('⚡ SOBRECARGA', base.x, base.y - BASE_R - 20, '#f59e0b');
    }

    function takeDamage(amount) {
      if (dead) return;
      myHP = Math.max(0, myHP - amount);
      $('mc-hp').textContent = Math.max(0, Math.round(myHP));
      const base = layout.bases[myIdx];
      popup('−' + amount, base.x, base.y - BASE_R - 20, '#f43f5e');
      shake(0.15, 6);
      A().beep(200, 0.15, 'sawtooth', 0.06);
      burst(base.x, base.y, isIncognito() ? '#666' : '#f43f5e', 14);
      sendState(true);
      if (myHP <= 0) finish(false);
    }

    function updateOppHpDisplay(id) {
      const o = oppsState[id]; if (!o) return;
      const el = document.querySelector(`.mc-opp[data-idx="${o.idx}"]`);
      if (!el) return;
      el.querySelector('.mc-opp-hp-num').textContent = Math.max(0, Math.round(o.hp));
      const pct = Math.max(0, o.hp / HP_MAX) * 100;
      el.querySelector('.mc-opp-hpbar-fill').style.width = pct + '%';
      el.classList.toggle('dead', !!o.dead);
    }

    function sendState(force = false) {
      if (!force && !running) return;
      const now = performance.now();
      if (!force && now - lastStateSent < 180) return;
      lastStateSent = now;
      socket.emit('game:state', {
        hp: Math.round(myHP),
        dead,
        waves: myWaves.map(w => ({
          lane: w.lane,
          pos: Math.round(w.pos * 1000) / 1000,
          dir: w.dir,
          value: w.value,
        })),
      });
    }

    // ═══ Update ═══
    function updateWaves(dt) {
      for (let i = myWaves.length - 1; i >= 0; i--) {
        const w = myWaves[i];
        const oldPos = w.pos;
        w.pos += w.dir * (dt / TRAVEL_TIME);
        for (let g = 0; g < GATE_COUNT; g++) {
          if (w.passedGates.has(g)) continue;
          const gateFrac = (g + 1) / (GATE_COUNT + 1);
          const crossed = (oldPos < gateFrac && w.pos >= gateFrac) ||
                          (oldPos > gateFrac && w.pos <= gateFrac);
          if (crossed) {
            const gate = gatesByLane[w.lane][g];
            w.value = applyGate(w.value, gate);
            w.passedGates.add(g);
            A().beep(gatePositive(gate) ? 720 : 320, 0.05, 'sine', 0.04);
          }
        }
        const arrived = (w.dir === 1 && w.pos >= 1) || (w.dir === -1 && w.pos <= 0);
        if (arrived) {
          const targetP = players[w.targetIdx];
          if (targetP) {
            socket.emit('game:garbage', { lines: w.value, targetId: targetP.id });
            myDamageDealt += w.value;
            const targetBase = layout.bases[w.targetIdx];
            popup('−' + w.value, targetBase.x, targetBase.y - BASE_R - 20, '#f59e0b');
          }
          myWaves.splice(i, 1);
        }
      }

      for (let i = enemyWaves.length - 1; i >= 0; i--) {
        const w = enemyWaves[i];
        w.pos += w.dir * (dt / TRAVEL_TIME);
        const arrived = (w.dir === 1 && w.pos >= 1) || (w.dir === -1 && w.pos <= 0);
        if (arrived) enemyWaves.splice(i, 1);
      }
    }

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

      if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
      if (overchargeCooldown > 0) overchargeCooldown = Math.max(0, overchargeCooldown - dt);
      if (overchargeTimer > 0) overchargeTimer = Math.max(0, overchargeTimer - dt);

      updateWaves(dt);

      if (dead) return;

      const mult = overchargeTimer > 0 ? OVERCHARGE_MULT : 1;
      if (reserve < RESERVE_CAP) {
        reserve = Math.min(RESERVE_CAP, reserve + (dt / RESERVE_TICK) * mult);
      }
      $('mc-reserve').textContent = Math.floor(reserve);
      $('mc-reserve-bar').style.width = Math.min(100, reserve / RESERVE_CAP * 100) + '%';
      $('mc-reserve').classList.toggle('active', overchargeTimer > 0);

      if (overchargeTimer > 0) {
        $('mc-overcharge').style.width = (overchargeTimer / OVERCHARGE_DURATION * 100) + '%';
      } else if (overchargeCooldown > 0) {
        $('mc-overcharge').style.width = ((1 - overchargeCooldown / OVERCHARGE_COOLDOWN) * 100) + '%';
      } else {
        $('mc-overcharge').style.width = '100%';
      }
    }

    function animate(dt) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = popups.length - 1; i >= 0; i--) {
        const pop = popups[i];
        pop.y += pop.vy * dt; pop.life -= dt;
        if (pop.life <= 0) popups.splice(i, 1);
      }
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    }

    // ═══ Render ═══
    function rr(x, y, w, h, r) {
      cctx.beginPath();
      cctx.moveTo(x + r, y);
      cctx.arcTo(x + w, y, x + w, y + h, r);
      cctx.arcTo(x + w, y + h, x, y + h, r);
      cctx.arcTo(x, y + h, x, y, r);
      cctx.arcTo(x, y, x + w, y, r);
      cctx.closePath();
    }

    function drawBase(idx, hp, isDead) {
      const base = layout.bases[idx];
      const color = playerColor(idx);
      const p = players[idx];
      const initial = (p?.name || '?').charAt(0).toUpperCase();
      const isMe = idx === myIdx;

      cctx.save();
      if (isDead) cctx.globalAlpha = 0.4;

      if (!isIncognito() && !isDead) {
        cctx.shadowColor = color;
        cctx.shadowBlur = isMe ? 22 : 12;
      }
      cctx.fillStyle = color;
      cctx.beginPath();
      cctx.arc(base.x, base.y, BASE_R, 0, Math.PI * 2);
      cctx.fill();
      cctx.shadowBlur = 0;

      cctx.fillStyle = isIncognito() ? '#ffffff' : '#0a0e1a';
      cctx.beginPath();
      cctx.arc(base.x, base.y, BASE_R - 6, 0, Math.PI * 2);
      cctx.fill();

      cctx.fillStyle = color;
      cctx.font = 'bold 30px Inter, sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      cctx.fillText(initial, base.x, base.y + 2);

      const hpW = BASE_R * 2;
      const hpH = 8;
      const hpX = base.x - hpW / 2;
      const hpY = base.y + BASE_R + 8;
      cctx.fillStyle = isIncognito() ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.15)';
      rr(hpX, hpY, hpW, hpH, 4);
      cctx.fill();
      const pct = Math.max(0, hp / HP_MAX);
      const hpColor = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#f43f5e';
      cctx.fillStyle = isIncognito() ? '#444' : hpColor;
      rr(hpX, hpY, hpW * pct, hpH, 4);
      cctx.fill();

      cctx.fillStyle = isIncognito() ? '#555' : '#ffffff';
      cctx.font = 'bold 12px Inter, sans-serif';
      cctx.textBaseline = 'top';
      cctx.fillText(Math.max(0, Math.round(hp)), base.x, hpY + hpH + 4);

      if (isMe && !isIncognito()) {
        cctx.fillStyle = color;
        cctx.font = 'bold 10px Inter, sans-serif';
        cctx.textBaseline = 'bottom';
        cctx.fillText('TÚ', base.x, base.y - BASE_R - 4);
      }
      cctx.restore();
    }

    function drawLane(laneIdx) {
      const lane = layout.lanes[laneIdx];
      const from = layout.bases[lane.from];
      const to = layout.bases[lane.to];
      cctx.strokeStyle = isIncognito() ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.13)';
      cctx.lineWidth = 3;
      cctx.setLineDash([6, 6]);
      cctx.beginPath();
      cctx.moveTo(from.x, from.y);
      cctx.lineTo(to.x, to.y);
      cctx.stroke();
      cctx.setLineDash([]);
    }

    function drawGate(laneIdx, gateIdx) {
      const pos = gateWorldPos(laneIdx, gateIdx);
      const gate = gatesByLane[laneIdx][gateIdx];
      const positive = gatePositive(gate);
      const color = isIncognito() ? '#888' : (positive ? '#22c55e' : '#f43f5e');
      const w = 46, h = 26;
      cctx.save();
      if (!isIncognito()) { cctx.shadowColor = color; cctx.shadowBlur = 8; }
      cctx.fillStyle = color;
      rr(pos.x - w / 2, pos.y - h / 2, w, h, 6);
      cctx.fill();
      cctx.shadowBlur = 0;
      cctx.fillStyle = isIncognito() ? '#fff' : '#0a0e1a';
      cctx.font = 'bold 15px Inter, sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      cctx.fillText(gateLabel(gate), pos.x, pos.y + 1);
      cctx.restore();
    }

    function drawWave(laneIdx, pos, value, ownerIdx) {
      const wp = laneWorldPos(laneIdx, pos);
      const color = playerColor(ownerIdx);
      const w = 44;
      cctx.save();
      if (!isIncognito()) { cctx.shadowColor = color; cctx.shadowBlur = 12; }
      cctx.fillStyle = color;
      cctx.beginPath();
      cctx.arc(wp.x, wp.y, w / 2, 0, Math.PI * 2);
      cctx.fill();
      cctx.shadowBlur = 0;
      cctx.fillStyle = '#ffffff';
      cctx.font = 'bold 17px Inter, sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      cctx.fillText(String(value), wp.x, wp.y + 1);
      cctx.restore();
    }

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

      for (let i = 0; i < layout.lanes.length; i++) drawLane(i);
      for (let i = 0; i < layout.lanes.length; i++)
        for (let g = 0; g < GATE_COUNT; g++) drawGate(i, g);

      for (const w of enemyWaves) {
        if (w.ownerIdx === myIdx) continue;
        drawWave(w.lane, w.pos, w.value, w.ownerIdx);
      }
      for (const w of myWaves) drawWave(w.lane, w.pos, w.value, myIdx);

      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        let hp, isDead;
        if (i === myIdx) { hp = myHP; isDead = dead; }
        else { hp = oppsState[p.id]?.hp ?? HP_MAX; isDead = oppsState[p.id]?.dead ?? false; }
        drawBase(i, hp, isDead);
      }

      for (const p of particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        cctx.globalAlpha = alpha;
        cctx.fillStyle = p.color;
        cctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      cctx.globalAlpha = 1;

      cctx.font = 'bold 22px Inter, sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      for (const pop of popups) {
        const alpha = Math.max(0, pop.life / pop.maxLife);
        cctx.globalAlpha = alpha;
        cctx.fillStyle = pop.color;
        if (!isIncognito()) { cctx.shadowColor = pop.color; cctx.shadowBlur = 12; }
        cctx.fillText(pop.text, pop.x, pop.y);
        cctx.shadowBlur = 0;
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

    function togglePause() {
      if (!running || phase !== 'playing') return;
      paused = !paused;
      $('mc-pause').classList.toggle('hidden', !paused);
      lastTime = performance.now();
    }
    $('mc-pause-btn').onclick = togglePause;
    $('mc-overcharge-btn').onclick = tryOvercharge;

    function finish(won) {
      if (mode === 'duel') {
        if (!running && gameOverShown) return;
        running = false;
        phase = 'finished';
        if (!won) { dead = true; $('mc-eliminated').classList.remove('hidden'); A().beep(200, 0.3, 'sawtooth', 0.08); }
        sendState(true);
        if (!won) socket.emit('game:over');
        $('mc-countdown').classList.add('hidden');
        if (!gameOverShown) { gameOverShown = true; callbacks.onGameOver(won, myDamageDealt); }
      } else {
        // BR
        if (won) {
          if (!running && gameOverShown) return;
          running = false;
          phase = 'finished';
          dead = true;
          sendState(true);
          $('mc-countdown').classList.add('hidden');
          if (!gameOverShown) { gameOverShown = true; callbacks.onGameOver(true, myDamageDealt); }
        } else {
          // Dead in BR: keep loop rendering, show eliminated
          if (dead) return;
          dead = true;
          $('mc-eliminated').classList.remove('hidden');
          socket.emit('game:over');
          sendState(true);
          A().beep(200, 0.3, 'sawtooth', 0.08);
          setTimeout(() => A().beep(150, 0.4, 'sawtooth', 0.08), 150);
          callbacks.toast('💀 Eliminado. Esperando...', 'error');
        }
      }
    }

    function onOpponentUpdate(id, isDead) {
      if (isDead && targetIdx === oppsState[id]?.idx) {
        const alive = Object.keys(oppsState).find(k => !oppsState[k].dead);
        if (alive) targetIdx = oppsState[alive].idx;
      }
      updateTargetVisuals();
      if (mode === 'duel' && isDead && running) {
        callbacks.toast('¡Tu rival ha caído! Ganas', 'success');
        finish(true);
      } else if (mode === 'royale' && isDead) {
        callbacks.toast(`💀 ${oppsState[id]?.name} eliminado`, 'info');
      }
    }

    // ═══ Input ═══
    function onKeyDown(e) {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { togglePause(); return; }
      if (e.key === 'Tab') { e.preventDefault(); cycleTarget(); return; }
      if (e.key === 'e' || e.key === 'E') { tryOvercharge(); return; }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tryFire(); return; }
    }
    window.addEventListener('keydown', onKeyDown);

    canvas.addEventListener('click', (e) => {
      if (!running || phase !== 'playing' || paused || dead) return;
      if (window.PortalAudio) window.PortalAudio.init();
      const rect = canvas.getBoundingClientRect();
      const scaleX = W / rect.width, scaleY = H / rect.height;
      const mx = (e.clientX - rect.left) * scaleX;
      const my = (e.clientY - rect.top) * scaleY;
      for (let i = 0; i < players.length; i++) {
        if (i === myIdx) continue;
        const base = layout.bases[i];
        if (Math.hypot(mx - base.x, my - base.y) < BASE_R) {
          selectTarget(i);
          return;
        }
      }
      tryFire();
    });

    function bindTap(id, fn) {
      const btn = $(id); if (!btn) return;
      btn.onpointerdown = (e) => { e.preventDefault(); if (window.PortalAudio) window.PortalAudio.init(); fn(); };
      btn.oncontextmenu = (e) => e.preventDefault();
    }
    bindTap('mc-btn-fire', tryFire);
    bindTap('mc-btn-overcharge', tryOvercharge);
    bindTap('mc-btn-tab', cycleTarget);

    // ═══ Opponents panels ═══
    const oppWrap = $('mc-opponents');
    players.forEach((p, i) => {
      if (i === myIdx) return;
      const el = document.createElement('div');
      el.className = 'mc-opp';
      el.dataset.idx = i;
      el.innerHTML = `
        <div class="mc-opp-head">
          <div class="mc-opp-dot" style="background:${playerColor(i)}"></div>
          <div class="mc-opp-name">${escapeHtml(p.name)}</div>
          <div class="mc-opp-hp-num">${HP_MAX}</div>
        </div>
        <div class="mc-opp-hpbar"><div class="mc-opp-hpbar-fill" style="width:100%"></div></div>
      `;
      el.onclick = () => selectTarget(i);
      oppWrap.appendChild(el);
    });

    renderTargetRow();
    updateTargetVisuals();

    $('mc-hp').textContent = HP_MAX;
    $('mc-reserve').textContent = RESERVE_START;
    $('mc-reserve-bar').style.width = (RESERVE_START / RESERVE_CAP * 100) + '%';
    $('mc-overcharge').style.width = '100%';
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
      },
      onEvent(ev, payload) {
        if (ev === 'state') {
          const o = oppsState[payload.playerId]; if (!o) return;
          const wasDead = o.dead;
          o.hp = payload.hp ?? HP_MAX;
          o.dead = !!payload.dead;

          // Replace owner's enemy waves
          enemyWaves = enemyWaves.filter(w => w.ownerIdx !== o.idx);
          if (payload.waves) {
            for (const w of payload.waves) {
              enemyWaves.push({
                ownerIdx: o.idx,
                lane: w.lane,
                pos: w.pos,
                dir: w.dir,
                value: w.value,
              });
            }
          }

          updateOppHpDisplay(payload.playerId);
          if (wasDead !== o.dead) onOpponentUpdate(payload.playerId, o.dead);
        } else if (ev === 'garbage') {
          if (payload.lines > 0) takeDamage(payload.lines);
        } else if (ev === 'opponent-over') {
          const o = oppsState[payload.playerId];
          if (o && !o.dead) {
            o.dead = true;
            updateOppHpDisplay(payload.playerId);
            onOpponentUpdate(payload.playerId, true);
          }
        } else if (ev === 'player-left') {
          const o = oppsState[payload.playerId];
          if (o && !o.dead) {
            o.dead = true;
            o.disconnected = true;
            updateOppHpDisplay(payload.playerId);
            onOpponentUpdate(payload.playerId, true);
          }
        } else if (ev === 'player-disconnected') {
          const o = oppsState[payload.playerId];
          if (o) callbacks.toast(`⚠️ ${o.name} se desconectó`, 'info');
        } else if (ev === 'player-rejoined') {
          const o = oppsState[payload.playerId];
          if (o) callbacks.toast(`✅ ${o.name} volvió`, 'success');
        } else if (ev === 'winner') {
          const won = payload.playerId === myId;
          running = false;
          phase = 'finished';
          if (!won) dead = true;
          if (!gameOverShown) { gameOverShown = true; callbacks.onGameOver(won, myDamageDealt); }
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
