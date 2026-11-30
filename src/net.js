// Netzwerkspiel: ein Raum mit Code. Wer den Raum erstellt (Host), rechnet das Spiel,
// alle anderen schicken nur ihre Tasten und bekommen den Spielstand zurück.
//
// Das Spiel redet nur mit dieser Datei. Wie die Nachrichten wirklich transportiert werden,
// steckt in einem austauschbaren Transport:
//   peer  – direkt von Browser zu Browser (WebRTC über PeerJS, liegt in lib/), Standard heute
//   ws    – über einen WebSocket-Server (Relay), später der Go-Server auf my.ramp.app
// Auswahl: ?net=ws&relay=wss://… in der Adresse, oder window.CRONARA_NET = { transport, relay } vor dem Laden.
// Das Protokoll für den WebSocket-Server steht in docs/netz-protokoll.md.
//
// Ein Raum liefert Verbindungen ("Links") mit immer derselben Form:
//   link.id                 Kennung des anderen Spielers
//   link.open               true, solange die Verbindung steht
//   link.send(nachricht)    ein Objekt schicken (muss als JSON gehen)
//   link.on('data', fn)     Nachricht bekommen
//   link.on('close', fn)    Verbindung ist weg
//   link.close()
// und room.voice: null, wenn der Transport keinen Sprachchat kann, sonst
//   room.voice.call(id, stream) / room.voice.onCall(fn)  (Anrufe im Stil von PeerJS)

import * as peer from './net-peer.js';
import * as ws from './net-ws.js';

const TRANSPORTS = { peer, ws };

export function netConfig() {
  const q = new URLSearchParams(location.search);
  const cfg = Object.assign({ transport: 'peer', relay: '' }, window.CRONARA_NET || {});
  if (q.get('net')) cfg.transport = q.get('net');
  if (q.get('relay')) cfg.relay = q.get('relay');
  if (!TRANSPORTS[cfg.transport]) cfg.transport = 'peer';
  return cfg;
}

export function randomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
  return code;
}

// Raum erstellen und auf Mitspieler warten. onJoin(link) kommt für jeden, der beitritt.
// isPrivate: nur wer den Code kennt, kommt hinein. Heute sind alle Räume privat.
export function hostRoom(code, { onJoin, onError, isPrivate = true }) {
  const cfg = netConfig();
  return TRANSPORTS[cfg.transport].host(code.toUpperCase(), { onJoin, onError, isPrivate, cfg });
}

// Einem Raum mit Code beitreten. onOpen(link) ist die Verbindung zum Host.
export function joinRoom(code, { onOpen, onError }) {
  const cfg = netConfig();
  return TRANSPORTS[cfg.transport].join(code.trim().toUpperCase(), { onOpen, onError, cfg });
}

// Kleiner Helfer für Transporte: Ereignisse 'data' und 'close' an einem Link
export function makeLink(id, sendFn, closeFn) {
  const handlers = { data: [], close: [] };
  const link = {
    id,
    open: true,
    send(msg) { if (link.open) sendFn(msg); },
    on(ev, fn) { handlers[ev]?.push(fn); return link; },
    close() { if (!link.open) return; closeFn(); link._closed(); },
    _data(msg) { if (link.open) handlers.data.forEach((fn) => fn(msg)); },
    _closed() { if (!link.open) return; link.open = false; handlers.close.forEach((fn) => fn()); },
  };
  return link;
}
