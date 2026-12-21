const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function genCode() {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

function roomSummary(r) {
  return {
    code: r.code,
    mode: r.mode,
    items: !!r.items,
    maxPlayers: r.maxPlayers,
    state: r.state,
    players: [...r.players.values()].map(p => ({
      id: p.id, name: p.name, ready: p.ready, alive: p.alive
    })),
  };
}

function lobbyList() {
  return [...rooms.values()].filter(r => r.state === 'waiting').map(roomSummary);
}

function broadcastLobby() { io.emit('lobby:update', lobbyList()); }

function broadcastRoom(code) {
  const room = rooms.get(code);
  if (room) io.to(code).emit('room:update', roomSummary(room));
}

function checkBattleRoyaleEnd(room) {
  if (room.state !== 'playing') return;
  const alive = [...room.players.values()].filter(p => p.alive);
  if (alive.length <= 1 && room.players.size >= 2) {
    room.state = 'finished';
    const winner = alive[0] || null;
    io.to(room.code).emit('game:winner', {
      playerId: winner ? winner.id : null,
      name: winner ? winner.name : 'Nadie',
    });
    broadcastLobby();
  }
}

io.on('connection', (socket) => {
  socket.emit('lobby:update', lobbyList());

  socket.on('lobby:list', () => socket.emit('lobby:update', lobbyList()));

  socket.on('room:create', ({ name, mode, maxPlayers, items }, cb) => {
    let code;
    do { code = genCode(); } while (rooms.has(code));
    const room = {
      code,
      mode: mode || 'duel',
      items: !!items,
      maxPlayers: maxPlayers || 2,
      state: 'waiting',
      hostId: socket.id,
      players: new Map([[socket.id, {
        id: socket.id, name: name || 'Anónimo', ready: false, alive: true
      }]]),
    };
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    cb({ ok: true, room: roomSummary(room) });
    broadcastLobby();
  });

  socket.on('room:join', ({ code, name }, cb) => {
    const room = rooms.get(code);
    if (!room) return cb({ ok: false, error: 'Sala no encontrada' });
    if (room.state !== 'waiting') return cb({ ok: false, error: 'Partida en curso' });
    if (room.players.size >= room.maxPlayers) return cb({ ok: false, error: 'Sala llena' });
    room.players.set(socket.id, {
      id: socket.id, name: name || 'Anónimo', ready: false, alive: true
    });
    socket.join(code);
    socket.data.roomCode = code;
    cb({ ok: true, room: roomSummary(room) });
    broadcastLobby();
    broadcastRoom(code);
  });

  socket.on('room:ready', (ready) => {
    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    if (!room) return;
    const p = room.players.get(socket.id);
    if (!p) return;
    p.ready = !!ready;
    broadcastRoom(code);

    if (room.state === 'waiting' && room.players.size >= 2 &&
        [...room.players.values()].every(p => p.ready)) {
      room.state = 'playing';
      for (const pl of room.players.values()) pl.alive = true;
      io.to(code).emit('game:start', {
        mode: room.mode,
        items: room.items,
        players: [...room.players.values()].map(p => ({
          id: p.id, name: p.name, alive: p.alive
        })),
      });
      broadcastLobby();
    }
  });

  function leaveCurrentRoom() {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    room.players.delete(socket.id);
    socket.leave(code);
    socket.data.roomCode = null;

    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      if (room.hostId === socket.id) room.hostId = [...room.players.keys()][0];
      if (room.state === 'playing') {
        const leftP = room.players.get(socket.id);
        io.to(code).emit('game:player-left', { playerId: socket.id });
        checkBattleRoyaleEnd(room);
      }
      broadcastRoom(code);
    }
    broadcastLobby();
  }

  socket.on('room:leave', leaveCurrentRoom);
  socket.on('disconnect', leaveCurrentRoom);

  // Basura normal (puede llevar targetId opcional)
  socket.on('game:garbage', (payload) => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;

    let lines = payload;
    let targetId = null;
    let holes = 1;

    if (typeof payload === 'object' && payload !== null) {
      lines = payload.lines || 0;
      targetId = payload.targetId || null;
      holes = payload.holes || 1;
    }

    if (targetId) {
      const target = room.players.get(targetId);
      if (target && target.alive && target.id !== socket.id) {
        io.to(targetId).emit('game:garbage', {
          fromId: socket.id, lines, holes
        });
      }
      return;
    }

    // Sin objetivo: a todos los rivales vivos (1v1 = al rival; royale = a todos)
    for (const pl of room.players.values()) {
      if (pl.id !== socket.id && pl.alive) {
        io.to(pl.id).emit('game:garbage', {
          fromId: socket.id, lines, holes
        });
      }
    }
  });

  // Uso de objeto mágico
  socket.on('game:item-use', ({ item, targetId }) => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const sender = room.players.get(socket.id);
    if (!sender) return;

    // Si no hay targetId y es ofensivo, elegir un rival vivo al azar / primero
    let target = targetId ? room.players.get(targetId) : null;
    if (!target || !target.alive || target.id === socket.id) {
      const rivals = [...room.players.values()].filter(p => p.id !== socket.id && p.alive);
      if (!rivals.length) return;
      target = rivals[0];
    }

    io.to(target.id).emit('game:item-effect', {
      type: item,
      fromId: socket.id,
      fromName: sender.name,
    });
    socket.emit('game:item-sent', { type: item, targetName: target.name });
  });

  socket.on('game:state', (state) => {
    const code = socket.data.roomCode;
    if (!code) return;
    socket.to(code).emit('game:state', { playerId: socket.id, ...state });
  });

  socket.on('game:over', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const p = room.players.get(socket.id);
    if (p) p.alive = false;
    socket.to(code).emit('game:opponent-over', { playerId: socket.id });
    checkBattleRoyaleEnd(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`▶ http://localhost:${PORT}`));
