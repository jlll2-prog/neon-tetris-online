(() => {
  'use strict';
  const clamp = (v, l, h) => Math.max(l, Math.min(h, v));
  const audio = () => window.PortalAudio;
  const attacks = [
    ['Horda ×25', 30, 25],
    ['Titanes ×2', 60, 2],
  ];
  window.GameModules.mobcontrol = {
    id: 'mobcontrol',
    name: 'Swarm Rush',
    icon: '🪲',
    description: 'Revienta el enjambre, multiplica el fuego y sabotea al rival',
    modes: [
      { id: 'duel', name: 'Duelo 1v1', minPlayers: 2, maxPlayers: 2 },
      { id: 'royale', name: 'Battle Royale', minPlayers: 2, maxPlayers: 4 },
    ],
    options: [],
    controls: [
      { key: 'A D / ← → / arrastra', desc: 'Mueve los cañones. Disparo automático.' },
      { key: '×2 / ×3', desc: 'Dispara a través del arco para dividir el disparo.' },
      { key: 'Cajas', desc: 'Agota el contador para mejorar el arma o reparar.' },
      { key: '1 / 2', desc: 'Elige rival y envíale enemigos con tu energía.' },
    ],
    mount({ container, socket, players, myId, callbacks }) {
      const rivals = players.filter((p) => p.id !== myId).map((p) => ({ ...p, hp: 100 }));
      const solo = !rivals.length;
      container.innerHTML = `<style>
 .rush{margin:auto; width:min(100%,510px,calc((100dvh - ${solo ? 18 : 130}px)*.6));user-select:none}
 .rush canvas{display:block;width:100%;touch-action:none;border-radius:16px;box-shadow:0 12px 42px #0007}
 .rush nav{display:flex;gap:4px;margin:5px 0}
 .rush button{background:#152b49;color:white;border:1px solid #3c5976;font:bold 13px system-ui;border-radius:9px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;padding:8px 2px;cursor:pointer}
 .rush button:disabled{opacity:.55}.rush button.active{border-color:#3bfad3;color:#68ffe3}
 .rush .attack button:enabled{background:#124bbb;border-color:#42ccff}
 @media(max-width:1210px){#game-screen:has(.rush) .game-chat-input,#game-screen:has(.rush) .game-chat-log{position:static;margin:4px auto;width:min(100%,450px)}
 #app:has(.rush){padding:42px 4px 4px}}
 </style><section class="rush"><nav></nav><canvas width="960" height="1600"></canvas><nav class="attack"></nav></section>`;
      const cv = container.querySelector('canvas'),
        ctx = cv.getContext('2d', { alpha: false });
      ctx.scale(2, 2);
      let g = ctx;
      function rect(x, y, w, h, c, r = 0) {
        g.fillStyle = c;
        if (!r) return g.fillRect(x, y, w, h);
        g.beginPath();
        g.roundRect(x, y, w, h, r);
        g.fill();
      }
      function oval(x, y, w, h, c) {
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
        g.fill();
      }
      function poly(c, ...p) {
        g.fillStyle = c;
        g.beginPath();
        for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
        g.closePath();
        g.fill();
      }
      function grad(x, y, X, Y, ...colors) {
        const f = g.createLinearGradient(x, y, X, Y);
        colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
        return f;
      }
      function ball(x, y, r, ...colors) {
        const f = g.createRadialGradient(x - r * 0.32, y - r * 0.5, 0, x, y, r);
        colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
        return f;
      }
      function label(t, x, y, size, c = '#fff', stroke = 0) {
        g.font = '1000 ' + size + 'px Arial,sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        if (stroke) {
          g.lineJoin = 'round';
          g.lineWidth = stroke;
          g.strokeStyle = '#09162b';
          g.strokeText(t, x, y);
        }
        g.fillStyle = c;
        g.fillText(t, x, y);
      }
      function sprite(w, h, draw) {
        const s = document.createElement('canvas');
        s.width = w * 2;
        s.height = h * 2;
        g = s.getContext('2d');
        g.scale(2, 2);
        g.translate(w / 2, h / 2);
        draw();
        g = ctx;
        return s;
      }
      function stamp(s, x, y, k = 1) {
        g.drawImage(s, x - (s.width * k) / 4, y - (s.height * k) / 4, (s.width * k) / 2, (s.height * k) / 2);
      }
      // Una textura por color y fase de zancada, compartida por toda la horda.
      const bugs = [];
      for (const [light, mid, dark] of [
        ['#ff9370', '#fb172c', '#95002a'],
        ['#ffbaff', '#d542ff', '#590ab5'],
        ['#ffe28a', '#ff7800', '#b31b00'],
      ]) {
        for (const phase of [-1, 1])
          bugs.push(
            sprite(60, 60, () => {
              oval(2, 9, 21, 11, '#08132e75');
              for (const side of [-1, 1]) {
                g.save();
                g.scale(side, 1);
                for (let i = 0; i < 3; i++) {
                  let y = i * 8 - 10 + phase * side * (i === 1 ? -3 : 3);
                  poly('#310e27', 9, y, 20, y - 4, 24, y + 6, 19, y + 1, 9, y + 7);
                  oval(17, y, 4, 3, mid);
                }
                g.restore();
              }
              oval(0, -3, 17, 18, '#400f27');
              oval(0, -4, 16, 16, ball(0, -4, 16, light, mid, dark));
              oval(-6, -13, 4, 2, '#fff8');
              oval(0, 6, 14, 10, dark);
              rect(-12, 1, 24, 10, '#230f2b', 5);
              for (const s of [-1, 1]) {
                poly('#fffc86', 3 * s, 5, 10 * s, 3, 8 * s, 8, 4 * s, 8);
                poly('#ffedc5', 7 * s, 11, 13 * s, 9, 12 * s, 15, 6 * s, 19, 9 * s, 14);
              }
            }),
          );
      }
      const blue = () => grad(-15, 0, 15, 0, '#082571', '#087dff', '#66edff', '#078fff', '#1335ac');
      const gun = sprite(60, 108, () => {
        oval(3, 27, 24, 22, '#06172e99');
        rect(-22, 2, 44, 40, '#071a4f', 13);
        rect(-21, -2, 42, 37, blue(), 13);
        oval(0, 14, 19, 17, ball(0, 12, 20, '#9bffff', '#008aff', '#0327ae'));
        rect(-15, -32, 30, 46, '#06225e', 8);
        rect(-13, -33, 26, 43, blue(), 7);
        for (const y of [-30, -4]) {
          rect(-16, y, 32, 8, '#031e5f', 3);
          rect(-16, y - 3, 32, 8, blue(), 3);
        }
        oval(0, -32, 16, 8, '#83ecff');
        oval(0, -32, 12, 6, '#001135');
        oval(0, -30, 8, 3, '#00cbff');
        rect(-8, 21, 16, 5, '#79ffff', 2);
      });
      const crate = sprite(108, 124, () => {
        oval(3, 40, 49, 17, '#01132777');
        rect(-46, -32, 92, 80, '#3f210f', 13);
        rect(-43, -32, 86, 75, grad(0, -25, 0, 42, '#ffec59', '#ffa311', '#ce5100'), 10);
        rect(-41, -46, 82, 32, '#ffdd38', 9);
        rect(-38, -44, 76, 15, '#fff481', 6);
        for (const x of [-35, 24]) {
          rect(x, -44, 11, 86, grad(0, -44, 0, 42, '#5e6572', '#171d32', '#454660', '#151322'), 4);
          rect(x, -28, 11, 4, '#adb9c4');
          oval(x + 5, 34, 2, 2, '#a2b3c5');
        }
        rect(-29, -13, 58, 43, '#763300', 7);
        rect(-27, -11, 54, 38, '#321a23', 6);
      });
      const blast = sprite(92, 92, () => {
        const halo = g.createRadialGradient(0, 0, 2, 0, 0, 46);
        halo.addColorStop(0, '#fff868');
        halo.addColorStop(0.49, '#ff7600c0');
        halo.addColorStop(1, '#ff460000');
        oval(0, 0, 46, 46, halo);
        for (let i = 0; i < 11; i++) {
          const r = 12 + (i % 4) * 3;
          oval(r * Math.sin(i * 2.4), r * Math.cos(i * 2.4), 9, 9, '#ff8b0c');
        }
        oval(0, 0, 20, 20, '#ffdb23');
        oval(-3, 1, 13, 13, '#fff9b3');
      });
      const bolt = sprite(38, 76, () => {
        oval(0, 0, 18, 36, ball(0, 0, 19, '#fff591', '#ff990087', '#ff780000'));
        rect(-4, -18, 8, 48, grad(0, -18, 0, 30, '#fffffe', '#ffdd22', '#ff720000'), 4);
        rect(-2, -18, 4, 22, '#fff', 2);
      });
      const scale = (y) => 0.52 + 0.00072 * y,
        X = (x, y) => 240 + x * scale(y);
      function strip(x, w, y, h, c) {
        poly(c, X(x, y), y, X(x + w, y), y, X(x + w, y + h), y + h, X(x, y + h), y + h);
      }
      const bridge = sprite(480, 800, () => {
        g.translate(-240, -400);
        rect(0, 0, 480, 800, grad(0, 0, 0, 800, '#26c8e3', '#087795', '#003b62'));
        for (let i = 0; i < 420; i++)
          rect((i * 317) % 480, (i * i * 21 + i * 37) % 800, 3 + (i % 19), 1 + (i % 3), '#bdfbff32', 1);
        for (const side of [-1, 1]) {
          g.save();
          if (side < 0) {
            g.translate(480, 0);
            g.scale(-1, 1);
          }
          for (let i = 0; i < 4; i++) {
            let x = 318 + i * 40,
              y = 80 + i * 164;
            rect(x + 7, y + 16, 118, 90, '#032d49aa', 6);
            rect(x, y, 118, 90, '#183b56', 6);
            rect(x, y, 118, 72, '#8095a1', 6);
            for (let j = 0; j < 2; j++) {
              rect(x + 12, y + 5 + j * 32, 76, 32, '#302132', 3);
              rect(x + 12, y + j * 32, 76, 26, j ? '#ff602c' : '#ffc328', 3);
              for (let k = 0; k < 10; k++) rect(x + 16 + 7 * k, y + 3 + j * 32, 3, 19, '#56241455');
            }
          }
          g.restore();
        }
        strip(-224, 458, 0, 800, '#01203799');
        strip(-210, 420, 0, 800, grad(0, 0, 480, 0, '#172a3d', '#445675', '#172a3d'));
        for (let i = 0; i < 8300; i++)
          rect(X(((i * 151) % 414) - 207, (i * 71) % 800), (i * 71) % 800, 1 + (i % 3), 1, '#ffffff0d');
        for (let s of [-1, 1]) {
          strip(s * 212 - 11, 22, 0, 800, '#09162e');
          strip(s * 212 - 8, 16, 0, 800, '#839ab6');
          strip(s * 212 - 6, 5, 0, 800, '#e7f6ff');
          strip(s * 194 - 2, 4, 0, 800, '#ffbb36');
          strip(s * 148 - 42, 84, 0, 800, '#10132940');
        }
      });
      let t = 0,
        x = 0,
        hp = 100,
        energy = 0,
        guns = 3,
        kills = 0,
        wave = 0,
        fire = 0,
        next = 0,
        net = 0;
      let hot = 0,
        hurt = 0,
        notice = '',
        expiry = 0,
        ended = false,
        paused = false,
        raf,
        last = performance.now();
      let blasts = [],
        foes = [],
        shots = [],
        fx = [],
        box,
        gate,
        aim = null,
        drag = null;
      const keys = new Set();
      let target = rivals[0];
      function button(el, fn) {
        const b = document.createElement('button');
        b.onclick = fn;
        container.querySelector(el).append(b);
        return b;
      }
      rivals.forEach(
        (o) =>
          (o.btn = button('nav', () => {
            if (o.hp > 0) {
              target = o;
              ui();
            }
          })),
      );
      const buttons = solo ? [] : attacks.map((a, i) => button('.attack', () => send(i)));
      function ui() {
        if (!target?.hp) target = rivals.find((o) => o.hp > 0);
        rivals.forEach((o) => {
          o.btn.textContent = o.name + ' · ' + o.hp + ' ♥';
          o.btn.disabled = !o.hp;
          o.btn.classList.toggle('active', o === target);
        });
        buttons.forEach((b, i) => {
          b.textContent = i + 1 + ' · ' + attacks[i][0] + ' ⚡' + attacks[i][1];
          b.disabled = ended || paused || !target || energy < attacks[i][1];
        });
      }
      function tell(s) {
        notice = s;
        expiry = t + 1.35;
      }
      function send(i) {
        if (!target || ended || paused || energy < attacks[i][1]) return;
        energy -= attacks[i][1];
        socket.emit('game:garbage', { targetId: target.id, lines: attacks[i][2], holes: i + 1 });
        tell('¡Ataque enviado!');
        ui();
      }
      function spawn(px, y, size, life, speed, color = 0, sent = false) {
        foes.push({ x: px, y, size, hp: life, max: life, speed, color, sent, flash: 0, phase: y + px });
      }
      function swarm() {
        wave++;
        next = t + 6.6;
        const side = wave % 2 ? 1 : -1;
        const rows = Math.min(24, 16 + wave);
        const boss = wave % 4 === 0;
        if (boss) spawn(0, 56, 3.8, 65 + wave * 6, 56, 2);
        for (let j = 0; j < rows; j++)
          for (let i = -5; i <= 5; i++) {
            const y = (wave === 1 ? 325 : 122) - j * 18 - Math.abs(i) * 3;
            spawn(i * 18 + (j % 2) * 8 - 4, y, 0.74, 1, Math.min(126, 68 + wave * 3) + (j % 3) * 0.65);
          }
        if (wave > 1)
          for (let i = 0; i < Math.min(6, wave); i++)
            spawn((i % 2 ? -1 : 1) * 144, 85 - 55 * Math.floor(i / 2), 1.25, 8 + wave, 68 + wave * 2, 2);
        const prize = guns < 7 ? 'gun' : wave % 2 ? 'rapid' : 'heal';
        const need = wave === 1 ? 12 : 18 + guns * 3;
        box = { x: side * 149, y: wave === 1 ? 310 : 132, hp: need, prize };
        gate = { x: -side * 44, y: 507, m: wave % 3 === 0 ? 3 : 2 };
      }
      function burst(px, y, n, c) {
        for (let i = 0; i < n && fx.length < 230; i++) {
          const a = Math.random() * 6.28,
            v = 40 + Math.random() * 160;
          fx.push({
            x: px,
            y,
            dx: v * Math.sin(a),
            dy: v * Math.cos(a),
            life: 0.16 + Math.random() * 0.22,
            c,
          });
        }
      }
      function reward() {
        if (box.prize === 'gun') {
          guns++;
          tell('+1 CAÑÓN');
        }
        if (box.prize === 'rapid') {
          hot = t + 5;
          tell('FUEGO RÁPIDO');
        }
        if (box.prize === 'heal') {
          hp = Math.min(100, hp + 30);
          tell('+30 VIDA');
        }
        burst(X(box.x, box.y), box.y, 32, '#ffd024');
        box = null;
        audio()?.arpeggio([520, 660, 880], 0.09, 'triangle');
      }
      const spacing = () => Math.min(44, 196 / (guns - 1));
      const offset = (i) => (i - (guns - 1) / 2) * spacing();
      function step(dt) {
        t += dt;
        if (t >= next) swarm();
        const d =
          Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
        const bound = 184 - offset(guns - 1);
        x = clamp(x + (aim === null ? d * dt * 450 : clamp(aim - x, -dt * 860, dt * 860)), -bound, bound);
        hurt = Math.max(0, hurt - dt);
        if (t >= fire) {
          fire = t + (hot > t ? 0.064 : 0.115);
          for (let i = 0; i < guns; i++) shots.push({ x: x + offset(i), y: 642, v: 0, split: false });
          audio()?.beep(145, 0.045, 'triangle', 0.045);
        }
        if (box && (box.y += dt * 68) > 622) box = null;
        gate.x += Math.sin(t * 2) * dt * 28;
        for (const f of foes) {
          f.y += dt * f.speed;
          f.flash -= dt;
          f.x += Math.sin(t * 4 + f.phase) * dt * 11;
          if (f.y > 655) {
            hp = Math.max(0, hp - (f.size > 3 ? 55 : f.size > 1 ? 12 : 2));
            f.hp = 0;
            hurt = 0.22;
            burst(X(f.x, 655), 655, 9, '#ff3725');
          }
        }
        for (const b of shots) {
          const old = b.y;
          b.y -= dt * 860;
          b.x += b.v * dt;
          if (!b.split && old >= gate.y && b.y < gate.y && Math.abs(b.x - gate.x) < 67) {
            b.split = true;
            b.v = -105;
            shots.push({ x: b.x + 10, y: b.y, v: 105, split: true });
            if (gate.m === 3) shots.push({ x: b.x + 5, y: b.y, v: 0, split: true });
            burst(X(b.x, b.y), b.y, 2, '#5cffff');
          }
          if (box && Math.abs(b.x - box.x) < 48 && Math.abs(b.y - box.y) < 41 * scale(box.y)) {
            b.y = -99;
            burst(X(box.x, box.y), box.y + 19, 3, '#ffca21');
            if (--box.hp <= 0) reward();
            continue;
          }
          for (const f of foes) {
            if (
              f.hp <= 0 ||
              f.y < 32 ||
              Math.abs(b.y - f.y) > 17 * f.size * scale(f.y) + 6 ||
              Math.abs(b.x - f.x) > 18 * f.size + 4
            )
              continue;
            b.y = -99;
            f.flash = 0.065;
            if (--f.hp <= 0) {
              kills++;
              if (!f.sent) energy = Math.min(100, energy + (f.size > 1 ? 4 : 0.36));
              blasts.push({ x: X(f.x, f.y), y: f.y, birth: t, k: f.size > 1 ? 1.7 : 0.75 });
              burst(X(f.x, f.y), f.y, f.size > 1 ? 24 : 6, '#ff4625');
              if (f.size > 1) audio()?.beep(82, 0.23, 'sawtooth', 0.04);
            } else burst(X(f.x, f.y), f.y, 3, '#ffdb34');
            break;
          }
        }
        foes = foes.filter((f) => f.hp > 0);
        shots = shots.filter((b) => b.y > 26 && Math.abs(b.x) < 205);
        for (const a of fx) {
          a.x += a.dx * dt;
          a.y += a.dy * dt;
          a.dy += 420 * dt;
          a.life -= dt;
        }
        blasts = blasts.filter((a) => t - a.birth < 0.24);
        fx = fx.filter((a) => a.life > 0);
        if (!hp) {
          ended = true;
          ui();
          if (solo) callbacks.onGameOver(false, kills);
          else socket.emit('game:over');
          return;
        }
        if (!solo && t >= net) {
          net = t + 0.33;
          socket.emit('game:state', { hp, kills });
          ui();
        }
      }
      function draw() {
        stamp(bridge, 240, 400);
        for (let y = ((t * 95) % 74) - 74; y < 800; y += 74)
          for (const side of [-1, 1]) {
            strip(side * 106 - 3, 6, y, 36, '#efffffda');
            strip(side * 212 - 8, 16, y, 34, '#ed412e');
            strip(side * 212 - 7, 5, y, 34, '#ff8366');
            strip(side * 212 - 10, 20, y + 48, 8, '#0e2035');
            strip(side * 212 - 8, 16, y + 46, 4, '#52ffff');
          }
        strip(-200, 400, 654, 6, '#ff6348');
        strip(-200, 400, 660, 14, '#ff372233');
        foes.sort((a, b) => a.y - b.y);
        for (const f of foes) {
          if (f.y < 5) continue;
          const k = scale(f.y) * f.size,
            px = X(f.x, f.y);
          stamp(bugs[2 * f.color + (Math.sin(f.phase + t * 19) > 0 ? 1 : 0)], px, f.y, k);
          if (f.flash > 0) oval(px, f.y, 15 * k, 15 * k, '#ffefa586');
        }
        for (const f of foes)
          if (f.max > 1 && f.y > 40)
            label(f.hp, X(f.x, f.y), f.y - 17 * f.size * scale(f.y), f.size > 3 ? 28 : 17, 'white', 4);
        for (const b of shots) stamp(bolt, X(b.x, b.y), b.y, scale(b.y));
        if (box) {
          const y = box.y,
            k = scale(y),
            px = X(box.x, y);
          stamp(crate, px, y, k);
          label(box.hp, px, y + 10 * k, 37 * k, '#fff', 5);
          if (box.prize === 'gun') stamp(gun, px, y - 44 * k, k * 0.75);
          else label(box.prize === 'heal' ? '+30' : '⚡', px, y - 40 * k, 28 * k, '#8eff73', 5);
        }
        const gy = gate.y,
          gx = X(gate.x, gy),
          w = 67 * scale(gy),
          c = gate.m === 2 ? '#21faff' : '#a2ff12';
        rect(gx - w, gy - 52, w * 2, 53, grad(0, gy - 52, 0, gy, c + 'a0', '#0075fd55', c + 'b0'));
        rect(gx - w, gy - 54, w * 2, 4, c);
        rect(gx - w, gy, w * 2, 3, c);
        for (const s of [-1, 1]) {
          rect(gx + s * w - 7, gy - 58, 14, 68, '#071936', 4);
          rect(gx + s * w - 4, gy - 56, 8, 59, c, 3);
          rect(gx + s * w - 10, gy - 4, 20, 13, '#152046', 4);
          rect(gx + s * w - 7, gy, 14, 4, c);
        }
        label('×' + gate.m, gx, gy - 23, 42, 'white', 6);
        for (const a of blasts) {
          const age = (t - a.birth) / 0.24;
          g.globalAlpha = 1 - age * age;
          stamp(blast, a.x, a.y - age * 14, a.k * (0.4 + age));
          g.globalAlpha = 1;
        }
        for (const a of fx) {
          const r = a.life * 14;
          oval(a.x, a.y, r, r, a.life > 0.26 ? '#fff39c' : a.c);
        }
        const width = offset(guns - 1) + 31;
        g.save();
        g.translate(240 + x, 702);
        oval(3, 28, width + 7, 35, '#08101f80');
        rect(-width, -24, width * 2, 79, '#041735', 22);
        rect(-width, -30, width * 2, 76, '#40ffcb', 20);
        rect(-width + 4, -28, width * 2 - 8, 68, '#082855', 18);
        for (let i = 0; i < guns; i++) {
          const u = offset(i),
            kick = Math.max(0, fire - t - 0.06) * 130;
          stamp(gun, u, -16 + kick, Math.min(1, spacing() / 42));
          if (kick > 1 || hot > t || Math.sin(i + t * 60) > 0) {
            const y = -49 + kick + (1 - Math.min(1, spacing() / 42)) * 32;
            oval(u, y, 29, 30, ball(u, y, 29, 'white', '#ffb600ae', '#ff6a0000'));
            poly(
              '#ffae00',
              u - 12,
              y,
              u - 18,
              y - 28,
              u - 6,
              y - 20,
              u,
              y - 45,
              u + 7,
              y - 18,
              u + 18,
              y - 30,
              u + 11,
              y,
            );
            oval(u, y - 6, 9, 13, '#fffec2');
          }
        }
        g.restore();
        if (hurt > 0) rect(0, 0, 480, 800, '#ff293321');
        rect(0, 0, 480, 90, grad(0, 0, 0, 90, '#06162b', '#081830ed', '#08183000'));
        label('♥', 28, 30, 26, '#ff4767');
        rect(50, 22, 106, 17, '#04152e', 9);
        rect(53, 25, hp, 11, hp > 30 ? '#36f8a7' : '#ff4767', 6);
        label('OLEADA  ' + wave, 242, 31, 20);
        label(kills + '  BAJAS', 406, 31, 19, '#ffdc50');
        rect(0, 756, 480, 44, '#07162df2');
        label(guns + '  CAÑONES', 90, 780, 19, '#68eaff');
        if (solo)
          label(
            hot > t
              ? 'TURBO  ' + Math.ceil(hot - t) + ' s'
              : 'RÉCORD   ' + Math.max(callbacks.best || 0, kills),
            367,
            780,
            18,
            '#ffdf67',
          );
        else {
          label('⚡ ' + Math.floor(energy), 270, 780, 20, '#ffdf67');
          rect(310, 774, 145, 11, '#35486a', 6);
          rect(310, 774, energy * 1.45, 11, '#ffcd26', 6);
        }
        if (ended || paused || expiry > t) {
          rect(36, 354, 408, 53, '#061327e8', 13);
          label(ended ? 'BASE DESTRUIDA' : paused ? 'RECONECTANDO…' : notice, 240, 382, 22, '#fff');
        }
      }
      function frame(now) {
        let dt = clamp((now - last) / 1000, 0, 0.1);
        last = now;
        if (!paused && !ended) {
          while (dt > 0 && !ended) {
            const h = Math.min(dt, 1 / 90);
            step(h);
            dt -= h;
          }
        }
        draw();
        if (!ended) raf = requestAnimationFrame(frame);
      }
      const ac = new AbortController(),
        opt = { signal: ac.signal };
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.target.matches('input,textarea') || e.ctrlKey || e.altKey || e.metaKey) return;
          const k = e.key.toLowerCase();
          if (['a', 'd', 'arrowleft', 'arrowright'].includes(k)) {
            keys.add(k);
            aim = null;
            e.preventDefault();
          }
          if (!e.repeat && (k === '1' || k === '2')) send(+k - 1);
        },
        opt,
      );
      window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()), opt);
      window.addEventListener(
        'blur',
        () => {
          keys.clear();
          drag = aim = null;
        },
        opt,
      );
      function move(e) {
        const r = cv.getBoundingClientRect();
        return ((e.clientX - r.left) * 480) / r.width - 240;
      }
      cv.onpointerdown = (e) => {
        cv.setPointerCapture(e.pointerId);
        audio()?.init();
        drag = e.pointerType === 'touch' ? move(e) - x : 0;
        aim = move(e) - drag;
      };
      cv.onpointermove = (e) => {
        if (drag !== null) aim = move(e) - drag;
      };
      cv.onlostpointercapture = () => {
        drag = null;
      };
      swarm();
      ui();
      draw();
      raf = requestAnimationFrame(frame);
      return {
        onEvent(ev, d) {
          const o = rivals.find((p) => p.id === d.playerId);
          if (ev === 'player-rejoined') {
            const p = rivals.find((p) => p.id === d.previousId) || rivals.find((p) => p.name === d.name);
            if (p) p.id = d.playerId;
          }
          if (o && ev === 'state') o.hp = clamp(+d.hp || 0, 0, 100);
          if (o && ['opponent-over', 'player-left'].includes(ev)) o.hp = 0;
          if (ev === 'garbage' && !ended) {
            const big = d.holes === 2;
            for (let i = 0; i < Math.min(big ? 2 : 25, d.lines); i++)
              spawn(
                big ? i * 150 - 75 : ((i % 5) - 2) * 31,
                120 - Math.floor(i / 5) * 30,
                big ? 1.95 : 0.86,
                big ? 32 : 1,
                big ? 75 : 124,
                1,
                true,
              );
            tell(big ? '¡TITANES EN CAMINO!' : '¡HORDA RIVAL!');
            audio()?.beep(190, 0.22, 'sawtooth');
          }
          if (ev === 'winner') {
            ended = true;
            cancelAnimationFrame(raf);
            callbacks.onGameOver(d.playerId === socket.id, kills);
          }
          ui();
        },
        onDisconnect() {
          paused = true;
          ui();
        },
        onReconnect() {
          paused = false;
          ui();
        },
        destroy() {
          ac.abort();
          cancelAnimationFrame(raf);
          cv.onpointermove = cv.onpointerdown = cv.onlostpointercapture = null;
        },
      };
    },
  };
})();
