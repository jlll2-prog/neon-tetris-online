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
const DISCONNECT_GRACE_MS = 15000;

function genCode() {
  let c = '';
  for (let i = 0; i < 6; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

function roomSummary(r) {
  return {
    code: r.code, mode: r.mode, items: !!r.items, maxPlayers: r.maxPlayers, state: r.state,
    players: [...r.players.values()].map(p => ({
      id: p.id, name: p.name, ready: p.ready, alive: p.alive, disconnected: !!p.disconnected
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
  const alive = [...room.players.values()].filter(p => p.alive && !p.disconnected);
  if (alive.length <= 1 && room.players.size >= 2) {
    room.state = 'finished';
    const winner = alive[0] || null;
    io.to(room.code).emit('game:winner', {
      playerId: winner ? winner.id : null, name: winner ? winner.name : 'Nadie',
    });
    broadcastLobby();
  }
}

io.on('connection', (socket) => {
  socket.emit('lobby:update', lobbyList());

  socket.on('lobby:list', () => socket.emit('lobby:update', lobbyList()));
  socket.on('ping-check', (cb) => { if (typeof cb === 'function') cb(); });

  socket.on('room:create', ({ name, mode, maxPlayers, items, clientId }, cb) => {
    let code;
    do { code = genCode(); } while (rooms.has(code));
    const cid = clientId || socket.id;
    const room = {
      code, mode: mode || 'duel', items: !!items, maxPlayers: maxPlayers || 2,
      state: 'waiting', hostId: socket.id,
      players: new Map([[socket.id, {
        id: socket.id, clientId: cid, name: name || 'Anónimo',
        ready: false, alive: true, disconnected: false, disconnectTimer: null
      }]]),
    };
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.clientId = cid;
    cb({ ok: true, room: roomSummary(room) });
    broadcastLobby();
  });

  socket.on('room:join', ({ code, name, clientId }, cb) => {
    const room = rooms.get(code);
    if (!room) return cb({ ok: false, error: 'Sala no encontrada' });
    if (room.state !== 'waiting') return cb({ ok: false, error: 'Partida en curso' });
    if (room.players.size >= room.maxPlayers) return cb({ ok: false, error: 'Sala llena' });
    const cid = clientId || socket.id;
    room.players.set(socket.id, {
      id: socket.id, clientId: cid, name: name || 'Anónimo',
      ready: false, alive: true, disconnected: false, disconnectTimer: null
    });
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.clientId = cid;
    cb({ ok: true, room: roomSummary(room) });
    broadcastLobby();
    broadcastRoom(code);
  });

  socket.on('room:rejoin', ({ code, clientId }, cb) => {
    const room = rooms.get(code);
    if (!room) return cb({ ok: false, error: 'Sala no encontrada' });
    let player = null, playerKey = null;
    for (const [k, p] of room.players.entries()) {
      if (p.clientId === clientId) { player = p; playerKey = k; break; }
    }
    if (!player) return cb({ ok: false, error: 'No estás en esta sala' });
    if (player.disconnectTimer) { clearTimeout(player.disconnectTimer); player.disconnectTimer = null; }
    if (playerKey !== socket.id) {
      room.players.delete(playerKey);
      room.players.set(socket.id, player);
    }
    player.id = socket.id;
    player.disconnected = false;
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.clientId = clientId;
    cb({ ok: true, room: roomSummary(room), player: { id: player.id, name: player.name, alive: player.alive } });
    broadcastRoom(code);
    socket.to(code).emit('game:player-rejoined', { playerId: socket.id, name: player.name });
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
        [...room.players.values()].every(p => p.ready) &&
        [...room.players.values()].every(p => !p.disconnected)) {
      room.state = 'playing';
      for (const pl of room.players.values()) pl.alive = true;
      io.to(code).emit('game:start', {
        mode: room.mode, items: room.items,
        players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, alive: p.alive })),
      });
      broadcastLobby();
    }
  });

  socket.on('room:rematch', () => {
    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    if (!room) return;
    room.state = 'waiting';
    for (const p of room.players.values()) { p.ready = false; p.alive = true; }
    broadcastRoom(code);
    broadcastLobby();
    io.to(code).emit('room:rematch-go');
  });

  function cleanupPlayer(code, socketId) {
    const room = rooms.get(code);
    if (!room) return;
    const player = room.players.get(socketId);
    if (!player) return;
    room.players.delete(socketId);
    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      if (room.hostId === socketId) room.hostId = [...room.players.keys()][0];
      if (room.state === 'playing') {
        io.to(code).emit('game:player-left', { playerId: socketId });
        checkBattleRoyaleEnd(room);
      }
      broadcastRoom(code);
    }
    broadcastLobby();
  }

  socket.on('room:leave', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (room) {
      const p = room.players.get(socket.id);
      if (p && p.disconnectTimer) clearTimeout(p.disconnectTimer);
    }
    cleanupPlayer(code, socket.id);
    socket.leave(code);
    socket.data.roomCode = null;
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;

    if (room.state === 'playing' || room.state === 'finished') {
      player.disconnected = true;
      socket.to(code).emit('game:player-disconnected', { playerId: socket.id, name: player.name });
      broadcastRoom(code);
      player.disconnectTimer = setTimeout(() => {
        player.disconnectTimer = null;
        if (player.disconnected) {
          cleanupPlayer(code, socket.id);
          io.to(code).emit('game:player-left', { playerId: socket.id });
          checkBattleRoyaleEnd(room);
        }
      }, DISCONNECT_GRACE_MS);
    } else {
      cleanupPlayer(code, socket.id);
    }
    socket.data.roomCode = null;
  });

  socket.on('game:garbage', (payload) => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    let lines = payload, targetId = null, holes = 1;
    if (typeof payload === 'object' && payload !== null) {
      lines = payload.lines || 0;
      targetId = payload.targetId || null;
      holes = payload.holes || 1;
    }
    if (targetId) {
      const target = room.players.get(targetId);
      if (target && target.alive && !target.disconnected && target.id !== socket.id) {
        io.to(targetId).emit('game:garbage', { fromId: socket.id, lines, holes });
      }
      return;
    }
    for (const pl of room.players.values()) {
      if (pl.id !== socket.id && pl.alive && !pl.disconnected) {
        io.to(pl.id).emit('game:garbage', { fromId: socket.id, lines, holes });
      }
    }
  });

  socket.on('game:item-use', ({ item, targetId }) => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const sender = room.players.get(socket.id);
    if (!sender) return;
    let target = targetId ? room.players.get(targetId) : null;
    if (!target || !target.alive || target.disconnected || target.id === socket.id) {
      const rivals = [...room.players.values()].filter(p => p.id !== socket.id && p.alive && !p.disconnected);
      if (!rivals.length) return;
      target = rivals[0];
    }
    io.to(target.id).emit('game:item-effect', {
      type: item, fromId: socket.id, fromName: sender.name,
    });
    socket.emit('game:item-sent', { type: item, targetName: target.name });
  });

  socket.on('game:chat', (msg) => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const sender = room.players.get(socket.id);
    if (!sender) return;
    if (typeof msg !== 'string' || msg.length > 30) return;
    io.to(code).emit('game:chat', { fromId: socket.id, fromName: sender.name, message: msg });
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
