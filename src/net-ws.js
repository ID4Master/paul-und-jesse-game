// Transport "ws": alle Nachrichten laufen über einen WebSocket-Server (Relay).
// Das ist der Weg für my.ramp.app: dort steht später der Go-Server, der Räume verwaltet.
// Protokoll: docs/netz-protokoll.md. Zum Ausprobieren: node tools/dev-relay.mjs
// Sprachchat gibt es über diesen Transport (noch) nicht: room.voice ist null.

import { makeLink } from './net.js';

function relayUrl(cfg) {
  if (cfg.relay) return cfg.relay;
  // Ohne Angabe: derselbe Server wie die Seite, Pfad /cronara/ws
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/cronara/ws';
}

// Verbindung zum Relay öffnen; liefert den Socket, sobald er offen ist
function connect(cfg, onError) {
  return new Promise((resolve) => {
    let opened = false;
    const sock = new WebSocket(relayUrl(cfg));
    sock.onopen = () => { opened = true; resolve(sock); };
    sock.onerror = () => { if (!opened) onError({ type: 'server-unavailable', message: 'Der Spielserver ist nicht erreichbar.' }); };
  });
}
const out = (sock, msg) => { if (sock.readyState === 1) sock.send(JSON.stringify(msg)); };

export async function host(code, { onJoin, onError, isPrivate, cfg }) {
  const sock = await connect(cfg, onError);
  const links = new Map();
  sock.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.op === 'peer-join') {
      const id = m.id;
      const link = makeLink(id, (d) => out(sock, { op: 'send', to: id, d }), () => out(sock, { op: 'kick', id }));
      links.set(id, link);
      onJoin(link);
    } else if (m.op === 'peer-leave') {
      links.get(m.id)?._closed();
      links.delete(m.id);
    } else if (m.op === 'msg') {
      links.get(m.from)?._data(m.d);
    } else if (m.op === 'error') {
      onError({ type: m.code || 'error', message: m.message || m.code });
    }
  };
  sock.onclose = () => { links.forEach((l) => l._closed()); links.clear(); };
  out(sock, { op: 'host', room: code, private: !!isPrivate, v: 1 });
  return { code, isPrivate, transport: 'ws', voice: null, close: () => sock.close() };
}

export async function join(code, { onOpen, onError, cfg }) {
  const sock = await connect(cfg, onError);
  let link = null;
  sock.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.op === 'joined') {
      link = makeLink(m.host, (d) => out(sock, { op: 'send', to: m.host, d }), () => sock.close());
      onOpen(link);
    } else if (m.op === 'msg') {
      link?._data(m.d);
    } else if (m.op === 'host-leave') {
      link?._closed();
    } else if (m.op === 'error') {
      onError({ type: m.code || 'error', message: m.message || m.code });
    }
  };
  sock.onclose = () => link?._closed();
  out(sock, { op: 'join', room: code, v: 1 });
  return { code, isPrivate: true, transport: 'ws', voice: null, close: () => sock.close() };
}
