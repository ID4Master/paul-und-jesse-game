# Netzwerk-Protokoll für den Spielserver (Transport `ws`)

Cronara spielt heute übers Internet direkt von Browser zu Browser (Transport `peer`, PeerJS).
Für my.ramp.app kommt ein Go-Server dazu. Damit dort nur die Verbindung umgestellt werden muss,
redet das Spiel nur mit `src/net.js`. Der Transport `ws` (`src/net-ws.js`) spricht das Protokoll unten.

Umschalten im Browser: `?net=ws&relay=wss://my.ramp.app/cronara/ws`
oder vor dem Laden `window.CRONARA_NET = { transport: 'ws', relay: '…' }`.
Ohne `relay` nimmt das Spiel denselben Server wie die Seite, Pfad `/cronara/ws`.

Zum Ausprobieren gibt es einen kleinen Relay in Node: `cd tools && npm i && node dev-relay.mjs` (Port 8787),
dann `?net=ws&relay=ws://localhost:8787`.

## Stufe 1: Relay

Der Server rechnet nichts. Er verwaltet Räume und leitet Nachrichten weiter.
Der Host (wer den Raum erstellt) rechnet das Spiel wie heute.

Alle Nachrichten sind JSON-Textframes. Feld `op` sagt, was gemeint ist.

### Browser → Server

| op | Felder | Bedeutung |
|---|---|---|
| `host` | `room` (4 Buchstaben), `private` (bool), `v` (1) | Raum erstellen, ich bin Host |
| `join` | `room`, `v` | Raum beitreten |
| `send` | `to` (Spieler-Id oder `*` für alle), `d` (beliebiges JSON) | Nachricht weiterleiten |
| `kick` | `id` | nur Host: Spieler aus dem Raum nehmen |

### Server → Browser

| op | Felder | an wen | Bedeutung |
|---|---|---|---|
| `hosted` | `id` | Host | Raum steht, das ist meine Id |
| `joined` | `id`, `host` | Beitretender | drin, `host` ist die Id des Hosts |
| `peer-join` | `id` | Host | ein Spieler ist beigetreten |
| `peer-leave` | `id` | Host | ein Spieler ist weg |
| `host-leave` | | Mitspieler | der Host ist weg, der Raum ist zu |
| `msg` | `from`, `d` | Empfänger | weitergeleitete Nachricht |
| `error` | `code`, `message` | Absender | siehe unten |

Fehlercodes: `room-not-found`, `room-taken`, `room-full`, `bad-request`.
Der Transport `peer` meldet dieselben Namen (aus den PeerJS-Fehlern übersetzt).

Regeln, die der Server durchsetzen soll:
- Mitspieler dürfen nur an den Host schicken, der Host an alle.
- Räume sind privat: nur wer den Code kennt, kommt hinein. Öffentliche Räume (`private: false`) gibt es noch nicht.
  Der Sprachchat bleibt in öffentlichen Räumen immer aus.
- Höchstens 8 Spieler pro Raum (das Spiel selbst kann heute 2).
- Nachrichten über 64 KB ablehnen. Der Host schickt 20-mal pro Sekunde den Spielstand (`{t:'s', …}`).
- Nichts speichern, nichts mitschneiden.

### Was im Feld `d` steckt (Spielnachrichten)

Das entscheidet nur das Spiel, der Relay schaut nicht hinein. Heute:
- Host → Mitspieler: `{t:'cfg', kid, voice}` beim Beitreten, `{t:'s', …}` Spielstand 20× pro Sekunde
- Mitspieler → Host: `{t:'hi', voice}` nach `cfg`, `{t:'i', f, u, a}` Tasten, `{t:'swap'}`, `{t:'fort'}`, `{t:'tool', v}`,
  `{t:'travel', s}`, `{t:'dlg', k}`

## Stufe 2: Server rechnet selbst (später)

Dann ist der Go-Server der Host: er führt die Spiellogik aus und schickt den Spielstand.
Die Browser bleiben Mitspieler und schicken nur Tasten. Dafür muss die Spiellogik
vom Zeichnen getrennt sein (in Arbeit).

## Sprachchat

Nur über den Transport `peer`, nur wenn beide Seiten ihn im Menü einschalten (Standard: aus)
und nur in privaten Räumen. Über `ws` gibt es keinen Sprachchat, bis die Moderation geklärt ist.
