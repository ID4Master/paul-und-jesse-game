// Kleiner Relay-Server zum Ausprobieren des Transports "ws" (docs/netz-protokoll.md).
// Nur zum Testen auf dem eigenen Rechner. Der echte Server auf my.ramp.app wird in Go gebaut.
//   cd tools && npm i && node dev-relay.mjs [port]
// Spiel dann mit ?net=ws&relay=ws://localhost:8787 öffnen.
import { WebSocketServer } from 'ws';

const PORT = Number(process.argv[2]) || 8787;
const MAX_PLAYERS = 8;
const MAX_BYTES = 64 * 1024;
const rooms = new Map();   // Code -> { host, members: Map(id -> socket), private }
let nextId = 1;

const send = (sock, msg) => { if (sock.readyState === 1) sock.send(JSON.stringify(msg)); };
const err = (sock, code) => send(sock, { op: 'error', code });

function leave(sock) {
  const room = sock.room && rooms.get(sock.room);
  if (!room) return;
  if (room.host === sock) {
    room.members.forEach((m) => { send(m, { op: 'host-leave' }); m.close(); });
    rooms.delete(sock.room);
  } else if (room.members.delete(sock.id)) {
    send(room.host, { op: 'peer-leave', id: sock.id });
  }
  sock.room = null;
}

const wss = new WebSocketServer({ port: PORT, maxPayload: MAX_BYTES });
wss.on('connection', (sock) => {
  sock.id = 'p' + nextId++;
  sock.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return err(sock, 'bad-request'); }
    const code = typeof m.room === 'string' ? m.room.toUpperCase().slice(0, 8) : '';
    if (m.op === 'host') {
      if (!code) return err(sock, 'bad-request');
      if (rooms.has(code)) return err(sock, 'room-taken');
      rooms.set(code, { host: sock, members: new Map(), private: m.private !== false });
      sock.room = code;
      send(sock, { op: 'hosted', id: sock.id });
    } else if (m.op === 'join') {
      const room = rooms.get(code);
      if (!room) return err(sock, 'room-not-found');
      if (room.members.size + 1 >= MAX_PLAYERS) return err(sock, 'room-full');
      room.members.set(sock.id, sock);
      sock.room = code;
      send(sock, { op: 'joined', id: sock.id, host: room.host.id });
      send(room.host, { op: 'peer-join', id: sock.id });
    } else if (m.op === 'send') {
      const room = rooms.get(sock.room);
      if (!room) return;
      if (room.host === sock) {
        const targets = m.to === '*' ? [...room.members.values()] : [room.members.get(m.to)].filter(Boolean);
        targets.forEach((t) => send(t, { op: 'msg', from: sock.id, d: m.d }));
      } else {
        send(room.host, { op: 'msg', from: sock.id, d: m.d });   // Mitspieler reden nur mit dem Host
      }
    } else if (m.op === 'kick') {
      const room = rooms.get(sock.room);
      const target = room && room.host === sock && room.members.get(m.id);
      if (target) { leave(target); target.close(); }
    }
  });
  sock.on('close', () => leave(sock));
});
console.log(`Cronara-Relay läuft auf ws://localhost:${PORT}`);
