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
    code: r.code, mode: r.mode, maxPlayers: r.maxPlayers, state: r.state,
    players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, ready: p.ready })),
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

io.on('connection', (socket) => {
  socket.emit('lobby:update', lobbyList());

  socket.on('lobby:list', () => socket.emit('lobby:update', lobbyList()));

  socket.on('room:create', ({ name, mode, maxPlayers }, cb) => {
    let code;
    do { code = genCode(); } while (rooms.has(code));
    const room = {
      code, mode: mode || 'duel', maxPlayers: maxPlayers || 2,
      state: 'waiting', hostId: socket.id,
      players: new Map([[socket.id, { id: socket.id, name: name || 'Anónimo', ready: false }]]),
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
    room.players.set(socket.id, { id: socket.id, name: name || 'Anónimo', ready: false });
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
      io.to(code).emit('game:start', {
        mode: room.mode,
        players: [...room.players.values()].map(p => ({ id: p.id, name: p.name })),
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
      if (room.state === 'playing') io.to(code).emit('game:player-left', { playerId: socket.id });
      broadcastRoom(code);
    }
    broadcastLobby();
  }

  socket.on('room:leave', leaveCurrentRoom);
  socket.on('disconnect', leaveCurrentRoom);

  socket.on('game:garbage', (lines) => {
    const code = socket.data.roomCode;
    if (!code) return;
    socket.to(code).emit('game:garbage', { fromId: socket.id, lines });
  });

    socket.on('game:state', (state) => {
    const code = socket.data.roomCode;
    if (!code) return;
    socket.to(code).emit('game:state', { playerId: socket.id, ...state });
  });

  socket.on('game:over', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    socket.to(code).emit('game:opponent-over', { playerId: socket.id });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`▶ http://localhost:${PORT}`));
