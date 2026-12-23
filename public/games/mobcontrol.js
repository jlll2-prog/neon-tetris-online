(() => {
window.GameModules = window.GameModules || {};

const W = 420, H = 620, HOR = 70, BOT = 560, HALF = 190, MAX_HP = 100;
const SENDS = [
  { key: '1', name: 'Horda ×25', cost: 30, type: 1, n: 25 },
  { key: '2', name: 'Gigantes ×2', cost: 60, type: 2, n: 2 },
];
const A = () => window.PortalAudio || { beep() {} };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);

// z: 0 = tu línea, 1 = horizonte. x: -1..1 = ancho de la carretera
function project(x, z) {
  const s = 1 / (1 + z * 1.8), far = 1 / 2.8;
  return { x: W / 2 + x * HALF * s, y: HOR + (BOT - HOR) * (s - far) / (1 - far), s };
}

window.GameModules.mobcontrol = {
  id: 'mobcontrol',
  name: 'Mob Control',
  icon: '🎯',
  description: 'Frena la horda, mejora tus cañones y manda tropas al rival',
  modes: [
    { id: 'duel', name: '⚔️ Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
    { id: 'royale', name: '👑 Battle Royale', minPlayers: 2, maxPlayers: 4 },
  ],
  options: [],
  controls: [
    { key: '← → / A D / arrastrar', desc: 'Mover cañones (disparan solos)' },
    { key: '1 / 2', desc: 'Enviar horda o gigantes' },
    { key: 'Tocar un rival', desc: 'Elegir objetivo' },
  ],

  mount({ container, socket, players, myId, callbacks }) {
    const opps = {};
    players.filter(p => p.id !== myId).forEach(p => opps[p.id] = { name: p.name, hp: MAX_HP, dead: false });
    let target = Object.keys(opps)[0];

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;gap:8px;width:100%">
        <div class="mc-opps" style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center"></div>
        <canvas width="${W}" height="${H}" style="width:min(100%,420px,42vh);min-width:260px;touch-action:none;border-radius:12px"></canvas>
        <div class="mc-send" style="display:flex;gap:8px"></div>
      </div>`;
    const cv = container.querySelector('canvas'), g = cv.getContext('2d');
    const oppsEl = container.querySelector('.mc-opps'), sendEl = container.querySelector('.mc-send');
    const btnCss = 'padding:10px 14px;border-radius:10px;border:2px solid #3b82f6;background:#132042;color:#fff;font-weight:700;cursor:pointer';

    function button(parent, onClick) {
      const b = document.createElement('button');
      b.style.cssText = btnCss;
      b.onclick = onClick;
      parent.appendChild(b);
      return b;
    }
    for (const id in opps) opps[id].el = button(oppsEl, () => { if (!opps[id].dead) { target = id; paintUI(); } });
    const sendBtns = SENDS.map(s => button(sendEl, () => send(s)));

    let x = 0, hp = MAX_HP, energy = 0, cannons = 1, rate = 0.22, kills = 0;
    let time = 0, fireT = 0, waveT = 1, barrelT = 3, gateT = 6, netT = 0;
    let units = [], foes = [], barrels = [], gates = [];
    let over = false, paused = false, last = performance.now(), raf, msg = '', msgT = 0;
    const keys = {};

    function say(t) { msg = t; msgT = 2; }

    function paintUI() {
      for (const id in opps) {
        const o = opps[id];
        o.el.textContent = `${id === target ? '🎯 ' : ''}${o.name} ${o.dead ? '💀' : '❤️' + Math.ceil(o.hp)}`;
        o.el.style.borderColor = id === target ? '#f43f5e' : '#334155';
        o.el.style.opacity = o.dead ? 0.4 : 1;
      }
      SENDS.forEach((s, i) => {
        sendBtns[i].textContent = `[${s.key}] ${s.name} · ⚡${s.cost}`;
        sendBtns[i].style.opacity = energy >= s.cost ? 1 : 0.4;
      });
    }

    function send(s) {
      if (over || paused || energy < s.cost) return;
      if (!opps[target] || opps[target].dead) target = Object.keys(opps).find(id => !opps[id].dead);
      if (!target) return;
      energy -= s.cost;
      // Reutiliza el canal "garbage": lines = cantidad, holes = tipo de tropa
      socket.emit('game:garbage', { targetId: target, lines: s.n, holes: s.type });
      say(`Tropas enviadas a ${opps[target].name}`);
      A().beep(660, 0.12);
      paintUI();
    }

    function spawnFoe(type, sent) {
      const big = type === 2;
      foes.push({ x: rnd(-0.85, big ? 0.3 : 0.4), z: rnd(1, 1.15), big, sent,
        hp: big ? 30 : 1, v: big ? 0.07 : rnd(0.11, 0.15) });
    }

    function update(dt) {
      time += dt; msgT -= dt;
      const dir = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0);
      x = clamp(x + dir * 1.8 * dt, -0.85, 0.85);
      energy = Math.min(100, energy + 2 * dt);

      if ((fireT -= dt) <= 0) {
        fireT = rate;
        for (let i = 0; i < cannons; i++)
          units.push({ x: x + (i - (cannons - 1) / 2) * 0.11, z: 0.03, used: new Set() });
      }
      if ((waveT -= dt) <= 0) {
        waveT = 2.2;
        const n = Math.min(40, 5 + Math.floor(time / 6));
        for (let i = 0; i < n; i++) spawnFoe(1);
        if (time > 45 && Math.random() < time / 400) spawnFoe(2);
      }
      if ((barrelT -= dt) <= 0) {
        barrelT = 7;
        const hpB = Math.round(12 + time / 3);
        barrels.push({ x: 0.72, z: 1, hp: hpB, gun: cannons < 5 && Math.random() < 0.6 });
      }
      if ((gateT -= dt) <= 0) {
        gateT = 9;
        gates.push({ x: rnd(-0.65, 0.2), z: 0.8, m: Math.random() < 0.3 ? 3 : 2 });
      }

      const born = [];
      for (const u of units) {
        u.z += 0.7 * dt;
        for (const gt of gates) {
          if (!u.used.has(gt) && Math.abs(u.z - gt.z) < 0.03 && Math.abs(u.x - gt.x) < 0.25) {
            u.used.add(gt);
            for (let i = 1; i < gt.m; i++)
              born.push({ x: u.x + rnd(-0.08, 0.08), z: u.z, used: new Set(u.used) });
          }
        }
        const b = barrels.find(b => b.hp > 0 && Math.abs(u.z - b.z) < 0.05 && Math.abs(u.x - b.x) < 0.2);
        if (b) {
          u.dead = true;
          if (--b.hp <= 0) {
            if (b.gun && cannons < 5) { cannons++; say('¡Cañón extra!'); }
            else { rate = Math.max(0.09, rate * 0.85); say('¡Más cadencia!'); }
            A().beep(880, 0.15);
          }
          continue;
        }
        const f = foes.find(f => f.hp > 0 && Math.abs(u.z - f.z) < 0.035 &&
          Math.abs(u.x - f.x) < (f.big ? 0.18 : 0.07));
        if (f) {
          u.dead = true;
          if (--f.hp <= 0) {
            kills++;
            // Las tropas enviadas no dan energía, para evitar bucles infinitos
            if (!f.sent) energy = Math.min(100, energy + (f.big ? 10 : 1));
          }
        }
      }
      units = units.concat(born).filter(u => !u.dead && u.z < 1.1).slice(-260);

      for (const f of foes) {
        f.z -= f.v * dt;
        if (f.hp > 0 && f.z <= 0) { hp -= f.big ? 15 : 1; f.hp = 0; A().beep(120, 0.05); }
      }
      foes = foes.filter(f => f.hp > 0).slice(-250);
      barrels.forEach(b => b.z -= 0.09 * dt);
      barrels = barrels.filter(b => b.hp > 0 && b.z > 0);
      gates.forEach(gt => gt.z -= 0.045 * dt);
      gates = gates.filter(gt => gt.z > 0.08);

      if (hp <= 0) {
        hp = 0; over = true;
        say('Base destruida');
        socket.emit('game:state', { hp: 0 });
        socket.emit('game:over');
      }
      if ((netT -= dt) <= 0) { netT = 0.25; socket.emit('game:state', { hp }); paintUI(); }
    }

    function circle(px, py, r, color) {
      g.fillStyle = color; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
    }
    function mob(o, color, light, size) {
      const p = project(o.x, o.z), r = size * p.s;
      circle(p.x, p.y - r, r, color);
      circle(p.x, p.y - r * 2.2, r * 0.65, light);
    }
    function label(t, px, py, size) {
      g.font = `900 ${size}px system-ui,sans-serif`; g.textAlign = 'center';
      g.lineWidth = 4; g.strokeStyle = '#000'; g.strokeText(t, px, py);
      g.fillStyle = '#fff'; g.fillText(t, px, py);
    }
    function quad(x1, x2, z1, z2, color) {
      const pts = [project(x1, z1), project(x2, z1), project(x2, z2), project(x1, z2)];
      g.fillStyle = color; g.beginPath();
      pts.forEach(p => g.lineTo(p.x, p.y)); g.fill();
    }

    function draw() {
      g.fillStyle = '#0a0e1a'; g.fillRect(0, 0, W, H);
      quad(-1.12, 1.12, -0.1, 1.2, '#94a3b8');
      quad(-1, 1, -0.1, 1.2, '#252a36');
      for (let z = 1.1 - (time * 0.15) % 0.2; z > 0; z -= 0.2) quad(0.48, 0.51, z, z + 0.09, '#fff');

      for (const gt of gates) {
        const a = project(gt.x - 0.25, gt.z), b = project(gt.x + 0.25, gt.z), h = 55 * a.s;
        g.fillStyle = 'rgba(56,189,248,.45)'; g.fillRect(a.x, a.y - h, b.x - a.x, h);
        label('×' + gt.m, (a.x + b.x) / 2, a.y - h / 3, 34 * a.s);
      }
      // De lejos a cerca para que se solapen bien
      const all = [...foes, ...units.map(u => ({ ...u, mine: true })), ...barrels].sort((a, b) => b.z - a.z);
      for (const o of all) {
        if (o.gun !== undefined) {
          const p = project(o.x, o.z), s = 70 * p.s;
          g.fillStyle = '#f59e0b'; g.fillRect(p.x - s / 2, p.y - s, s, s);
          label(o.hp, p.x, p.y - s * 0.3, 32 * p.s);
          label(o.gun ? '🔫' : '⚡', p.x, p.y - s - 6, 30 * p.s);
        } else if (o.mine) mob(o, '#2563eb', '#7dd3fc', 8);
        else mob(o, o.sent ? '#9333ea' : '#dc2626', o.sent ? '#d8b4fe' : '#fb7185', o.big ? 28 : 10);
      }
      for (let i = 0; i < cannons; i++) {
        const p = project(x + (i - (cannons - 1) / 2) * 0.11, 0);
        circle(p.x, p.y + 8, 17, '#22c55e');
        circle(p.x, p.y + 6, 13, '#1e3a8a');
        g.fillStyle = '#38bdf8'; g.fillRect(p.x - 7, p.y - 26, 14, 32);
      }

      g.fillStyle = '#000'; g.fillRect(12, 12, W - 24, 34);
      g.fillStyle = '#22c55e'; g.fillRect(14, 14, (W - 28) * hp / MAX_HP, 14);
      g.fillStyle = '#facc15'; g.fillRect(14, 30, (W - 28) * energy / 100, 14);
      label(`❤️ ${Math.ceil(hp)}`, 50, 26, 13);
      label(`⚡ ${Math.floor(energy)}`, 50, 42, 13);
      if (msgT > 0 || over) label(msg, W / 2, 200, 22);
    }

    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!over && !paused) update(dt);
      draw();
      raf = requestAnimationFrame(loop);
    }

    const onKey = e => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      keys[k] = e.type === 'keydown';
      if (k.startsWith('arrow')) e.preventDefault();
      const s = SENDS.find(s => s.key === k);
      if (s && e.type === 'keydown' && !e.repeat) send(s);
    };
    const onPointer = e => {
      if (over || (e.type === 'pointermove' && !e.buttons)) return;
      const r = cv.getBoundingClientRect();
      x = clamp(((e.clientX - r.left) / r.width * W - W / 2) / HALF, -0.85, 0.85);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    cv.addEventListener('pointerdown', onPointer);
    cv.addEventListener('pointermove', onPointer);
    paintUI();
    raf = requestAnimationFrame(loop);

    function kill(id) {
      if (!opps[id]) return;
      opps[id].dead = true;
      if (target === id) target = Object.keys(opps).find(k => !opps[k].dead);
      paintUI();
    }

    return {
      onEvent(ev, d) {
        if (ev === 'state' && opps[d.playerId]) {
          opps[d.playerId].hp = d.hp;
          if (d.hp <= 0) kill(d.playerId);
        } else if (ev === 'garbage' && !over) {
          for (let i = 0; i < Math.min(d.lines, 40); i++) spawnFoe(d.holes, true);
          say(`¡${opps[d.fromId]?.name || 'Un rival'} te ataca!`);
          A().beep(200, 0.2, 'sawtooth');
        } else if (ev === 'opponent-over' || ev === 'player-left') {
          kill(d.playerId);
        } else if (ev === 'winner') {
          over = true;
          callbacks.onGameOver(d.playerId === myId, kills);
        }
      },
      onDisconnect() { paused = true; say('Reconectando…'); },
      onReconnect() { paused = false; msgT = 0; },
      destroy() {
        cancelAnimationFrame(raf);
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKey);
      },
    };
  },
};
})();
