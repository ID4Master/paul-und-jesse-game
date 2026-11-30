// Transport "peer": direkt von Browser zu Browser über WebRTC (PeerJS).
// PeerJS liegt im Spiel selbst (lib/peerjs.min.js), es wird kein fremdes Skript geladen.
// Zum Finden des anderen Browsers benutzt PeerJS seinen öffentlichen Vermittlungsserver (0.peerjs.com);
// das Spiel selbst läuft danach direkt zwischen den Browsern. Auf my.ramp.app ersetzt der Go-Server (Transport "ws") das.

import { makeLink } from './net.js';

const PEERJS_URL = new URL('../lib/peerjs.min.js', import.meta.url).href;
const PREFIX = 'paul-jesse-game-';

let loading;
function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PEERJS_URL;
    s.onload = () => resolve(window.Peer);
    s.onerror = () => { loading = null; reject(new Error('PeerJS konnte nicht geladen werden')); };
    document.head.appendChild(s);
  });
  return loading;
}

// DataConnection von PeerJS in einen Link verpacken
function wrap(conn) {
  const link = makeLink(conn.peer, (m) => conn.send(m), () => conn.close());
  conn.on('data', (m) => link._data(m));
  conn.on('close', () => link._closed());
  conn.on('error', () => link._closed());
  return link;
}

// Fehler von PeerJS auf die gemeinsamen Fehlernamen bringen (siehe docs/netz-protokoll.md)
const ERR = { 'peer-unavailable': 'room-not-found', 'unavailable-id': 'room-taken' };
const fail = (onError) => (err) => onError({ type: ERR[err?.type] || err?.type || 'error', message: err?.message || String(err) });

function voiceOf(p) {
  return {
    call: (id, stream) => p.call(id, stream),
    onCall: (fn) => p.on('call', fn),
  };
}

export async function host(code, { onJoin, onError, isPrivate }) {
  const Peer = await loadPeer();
  const p = new Peer(PREFIX + code.toLowerCase());
  p.on('connection', (conn) => conn.on('open', () => onJoin(wrap(conn))));
  p.on('error', fail(onError));
  return { code, isPrivate, transport: 'peer', voice: voiceOf(p), close: () => p.destroy() };
}

export async function join(code, { onOpen, onError }) {
  const Peer = await loadPeer();
  const p = new Peer();
  p.on('open', () => {
    const conn = p.connect(PREFIX + code.toLowerCase(), { reliable: true });
    conn.on('open', () => onOpen(wrap(conn)));
    conn.on('error', fail(onError));
  });
  p.on('error', fail(onError));
  return { code, isPrivate: true, transport: 'peer', voice: voiceOf(p), close: () => p.destroy() };
}
