import * as THREE from '../lib/three.module.js';
import { std, metal, mesh, move, solidAt, angleDiff, blocked as blockedSpot, circles, boxes } from './util.js';
import { moveClimb, settle, groundTop, rockHooks, solidAbove, underDeck, setTowerClimb, makeTowerModel, TOWER_REL, WALK_H, topAt } from './castlewalk.js';
import { setGrassFocus, setGrassHoles, setGrassRects } from './grass.js';
import { MASSIFS, buildMountain, cellAt, cellInside, underRock, crackCell, setCellSolid, dugKey, applyDugKey, resetMassif, neighbours, rockTop } from './rocks.js';
import { buildWorld, updateWorld, HOME, GUARD_SPAWNS, ARCHER_SPAWNS, randomFreeSpot, STALL, CAGE_SPOTS, WIZARD_POS, TREES, setTreeVisible, MOUNTAINS, HOUSES, houseAt } from './world.js';
import { buildFarm, makeTroughFill, showTrough, growField, showPlant, ripeNear, inField, fieldKey, applyFieldKey, resetField, makeBakeryModel, BREAD_SPOT,
  TROUGH, TROUGH_PAD, TROUGH_MAX } from './farm.js';
import { BAKERY, pathDist, nearVillage, nearFarm, WORLD_LEVELS, LEVEL_NEED, SECTORS, sectorLevel, SEE, ISLANDS, WERFT, HARBOR, COAST, coastPoint, farH, farSlope, STEEP, FAR, farDist, coastDist } from './map.js';
import { buildFarIslands, initKnightShips, poseFarIslands, updateFarIslands, farFound, farKey, applyFarKey, resetFarIslands, farMapMarks, FAR_SECTORS, farDebug } from './islands.js';
import { FORT_HALF, FORT_LEVELS, FORT_MAX, FORT_COLORS, FORT_STORE, rot, fortBoxes, inFort, makeFortModel, makeFortBundle } from './fort.js';
import { WORLD, bounds } from './util.js';
import { makeHuman, animateHuman, flash, setWeapon, setArmorLevel, makeAnimal, animateAnimal, makeWeaponModel, makeFrog, makeCage, addWizardLook } from './characters.js';
import { makeBar, drawBar, hpColor, floatText, updateFloaters, initAudio, sfx, showMsg, msgLog, pageMsg, setMsgSplit } from './ui.js';
import { hostRoom, joinRoom, randomCode } from './net.js';
import { startVoice, stopVoice } from './voice.js';
import { initGamepads, pollGamepads, padIn, padUsed, PAD_HELP, PAD_OPTS, cyclePad, padLabel } from './gamepad.js';
import { buildVillages, setupVillages, updateVillages, poseVillages, talkTo, dialogStep, pickDialog, nearNpc, renderDialog, onDialogPick,
  villageSnapshot, applyVillageSnapshot, villageSave, villageLoad, resetVillages, solvedCount, PUZZLES, drawMinimap, showMinimap, villageDebug } from './villages.js';
import { initDragons, dragonMount, dragonFly, updateDragons, poseDragons, poseRider, riderCamera, dragonMapMarks, dragonSnapshot, applyDragonSnapshot,
  resetDragons, dragonDebug, dragonGroundFire, basketSpot, mouthOf, dragonList, setDragonBasket } from './dragon.js';
import { buildLake, initBoats, boatBuilt, boatBoard, boatSail, updateBoats, poseBoats, poseSailor, sailorCamera, boatNear, boatMapMarks,
  islandKey, applyIslandKey, islandsLooted, boatSnapshot, applyBoatSnapshot, resetBoats, boatDebug, boatDock, BOAT_TYPES, boatLevels, applyBoatLevels } from './boats.js';

const $ = (id) => document.getElementById(id);
// iPads geben sich in Safari als Mac aus, haben aber einen Touchscreen
let isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && /Mac|iPad/.test(navigator.platform || navigator.userAgent));
// Grafik-Sparmodus nach der Erkennung beim Start (Handy/Tablet), nicht erst beim ersten Antippen.
// Android-Smartboards melden sich als Maus-Gerät, haben aber nur Tablet-Grafik: die bekommen ihn auch.
const lowGfx = isTouch || /Android/i.test(navigator.userAgent);
if (isTouch) document.body.classList.add('touch');
// Smartboards und Touch-Laptops melden sich oft als Maus-Gerät. Sobald jemand den Bildschirm wirklich antippt,
// schalten wir auf Touch-Bedienung um (Joystick und Knöpfe wie auf dem iPad).
function useTouch() {
  if (isTouch) return;
  isTouch = true;
  document.body.classList.add('touch');
}
addEventListener('touchstart', useTouch, { passive: true, capture: true });
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') useTouch(); }, { capture: true });

// ================= Grundaufbau =================
const renderer = new THREE.WebGLRenderer({ antialias: !lowGfx });
// Bildgröße immer an das Fenster anpassen. Auf großen Tablet-Bildschirmen die Auflösung begrenzen,
// sonst bekommt der Browser nicht genug Grafikspeicher und zeichnet nur einen Teil des Bildes.
const viewSize = () => ({ w: Math.max(1, Math.round(innerWidth)), h: Math.max(1, Math.round(innerHeight)) });
function fitRenderer() {
  const { w, h } = viewSize();
  const pr = Math.min(devicePixelRatio || 1, lowGfx ? 1.5 : 2, Math.sqrt(3.5e6 / (w * h)));
  const c = renderer.domElement;
  if (c.width === Math.floor(w * pr) && c.height === Math.floor(h * pr)) return;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
}
fitRenderer();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.prepend(renderer.domElement);
addEventListener('resize', fitRenderer);
addEventListener('orientationchange', () => setTimeout(fitRenderer, 300));
visualViewport?.addEventListener('resize', fitRenderer);
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  // Falls der Browser die Grafik verliert (z. B. zu wenig Speicher): kurz Bescheid sagen und neu laden
  e.preventDefault();
  showMsg('msg', 'Grafik wird neu geladen …', 3000);
  setTimeout(() => location.reload(), 1500);
});

const scene = new THREE.Scene();
const SKY = 0xcfe9f7;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 70, 240);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x5a7a3a, 1.05));
const SUN_DIR = new THREE.Vector3(70, 110, 40).normalize();
const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
sun.position.copy(SUN_DIR).multiplyScalar(150);
scene.add(sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(lowGfx ? 1024 : 2048, lowGfx ? 1024 : 2048);
sun.shadow.bias = -0.0005;
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 400 });
scene.add(sun);

buildWorld(scene, { low: lowGfx, sunDir: SUN_DIR, extra: (sc) => { buildVillages(sc); buildLake(sc); } });
buildFarm(scene);
makeTroughFill(scene);
const grassRects = { houses: HOUSES.map((h) => ({ x1: h.x - h.w / 2 - 0.2, z1: h.z - h.d / 2 - 0.2, x2: h.x + h.w / 2 + 0.2, z2: h.z + h.d / 2 + 0.2 })), extra: [] };
const refreshGrassRects = () => setGrassRects([...grassRects.houses, ...grassRects.extra]);
refreshGrassRects();
// Ferne Inseln weit draußen im Meer (eigene Datei islands.js)
buildFarIslands(scene, { low: lowGfx });
rockHooks.top = rockTop;
rockHooks.cave = underRock;

// ================= Die drei Dörfer: Bürger, Gespräche und Rätsel =================
const DLG_HINT = () => (isTouch ? 'Tippe auf eine Antwort' : '◀ ▶ auswählen · Leertaste / Enter: OK');
const talkKey = () => (isTouch ? 'den Zauber-Knopf' : 'Leertaste oder Enter');
setupVillages(scene, {
  msg: (i, text, ms) => fxPlayerMsg(i, text, ms),
  float: (text, color, pos) => fxFloat(text, color, pos),
  sfx: (name) => fxSfx(name),
  talkKey,
  show: (i, data) => { if (visible(i)) renderDialog(i, data, DLG_HINT()); emit(['d', i, data]); },
  reward: villageReward,
  drop: (type, pos) => dropItem(type, pos),
  built: (id) => !!built[id],
});
// ================= Drachen: nach allen Dorfrätseln vom Festturm aus fliegen =================
initDragons(scene, {
  msg: (i, text, ms) => fxPlayerMsg(i, text, ms),
  gmsg: (text, ms) => fxGlobalMsg(text, ms),
  float: (text, color, pos) => fxFloat(text, color, pos),
  sfx: (name) => fxSfx(name),
  later: (t, fn) => later(t, fn),
  talkKey,
  kid: () => kid,
  solvedAll: () => solvedCount() >= PUZZLES.length,
  missing: () => PUZZLES.length - solvedCount(),
  towerBuilt: () => !!built.tower,
  breath: (d, p, flying) => dragonBreath(d, p, flying),
  fireTarget: (d) => fireTargets(d, mouthOf(d), 26, false)[0]?.root.position,
  flyHelp: (p) => {
    if (padUsed(p.index)) return 'Controller: Stick hoch/runter: höher/tiefer, links/rechts: lenken, A: landen, X: Feuer!';
    if (isTouch && (mode !== 'local')) return 'Joystick hoch/runter: höher/tiefer, links/rechts: lenken. 💬-Knopf: landen, 🔄: Feuer!';
    const k = p.keymap === KEYMAPS.p2 ? ['Pfeil hoch/runter', 'Pfeil links/rechts', 'Enter', 'Shift rechts'] : p.keymap === KEYMAPS.p1 ? ['W/S', 'A/D', 'Leertaste', 'Q'] : ['W/S oder Pfeile', 'A/D oder Pfeile', 'Leertaste/Enter', 'Q'];
    return `${k[0]}: höher/tiefer, ${k[1]}: lenken, ${k[2]}: landen, ${k[3]}: Feuer!`;
  },
});

// ================= Boote: Floß, Ruderboot und Segelschiff auf dem großen See =================
initBoats(scene, {
  msg: (i, text, ms) => fxPlayerMsg(i, text, ms),
  float: (text, color, pos) => fxFloat(text, color, pos),
  sfx: (name) => fxSfx(name),
  talkKey,
  blocked: (x, z, r) => blockedSpot(x, z, r),
  sailHelp: (p, type) => {
    const horn = type === 'ship';
    if (padUsed(p.index)) return `Controller: Stick hoch: vorwärts, links/rechts: lenken, A am Ufer: aussteigen${horn ? ', X: Tröte' : ''}, Y: Boot ausbauen 🔨.`;
    if (isTouch && mode !== 'local') return `Joystick: fahren und lenken. Zauber-Knopf am Ufer: aussteigen${horn ? ', 🔄: Tröte' : ''}, 🏰: Boot ausbauen 🔨.`;
    const k = p.keymap === KEYMAPS.p2 ? ['Pfeiltasten', 'Enter', 'Shift rechts', '-'] : p.keymap === KEYMAPS.p1 ? ['W A S D', 'Leertaste', 'Q', 'F'] : ['W A S D oder Pfeile', 'Leertaste/Enter', 'Q', 'F'];
    return `${k[0]}: fahren und lenken, ${k[1]} am Ufer: aussteigen${horn ? `, ${k[2]}: Tröte` : ''}, ${k[3]}: Boot ausbauen 🔨.`;
  },
  later: (t, fn) => later(t, fn),
  // Boote ausbauen: bezahlt wird wie in der Werkstatt aus Burglager und Festungslagern
  pay: (cost) => { if (!affords(shopPools(), cost)) return false; spend(shopPools(), cost); return true; },
  missing: (cost) => lacking(shopPools(), cost),
  costText: (o) => matText(o),
  loot: (isl, p, at, left, area) => {
    isl.loot.forEach((type, k) => {
      const a = (k / isl.loot.length) * Math.PI * 2;
      dropItem(type, { x: at.x + Math.sin(a) * 1.2, z: at.z + Math.cos(a) * 1.2 });
    });
    fxSfx('levelUp');
    fxFloat('🎁 Inselschatz! 🎁', '#ffd54f', at);
    const where = area === 'meer' ? 'im Meer' : 'auf dem See';
    fxGlobalMsg(left ? `🏝️ ${isl.name}: Schatz gefunden! ${where[0].toUpperCase() + where.slice(1)} warten noch ${left} ${left === 1 ? 'Inselschatz' : 'Inselschätze'}.`
      : area === 'meer' ? '🏴‍☠️ Alle Schätze im Meer gefunden! Ihr seid die größten Seefahrer! 🏴‍☠️' : '🏝️ Alle Schätze auf dem See gefunden! Im Hafen im Süden geht es aufs Meer hinaus! ⚓', 6000);
  },
});

// ================= Ferne Inseln und Ritterboote =================
initKnightShips(scene, {
  found: (I, p) => {
    refreshStones();
    fxGlobalMsg(`${I.icon} Ihr habt die ${I.name} entdeckt! Im Dorf steht ein Reisestein: Von dort reist ihr jederzeit nach Hause und wieder hierher.`, 7000);
    fxSfx('levelUp');
  },
  greet: (p, ship, text, gift) => {
    fxPlayerMsg(p.index, text, 6000);
    fxSfx('horn');
    fxFloat('👋 Ahoi!', '#ffffff', { x: ship.x, z: ship.z });
    if (!gift) return;
    const n = Math.min(2, PACK_SIZE - packCount(p));
    if (n > 0) { p.pack.gold += n; fxFloat(`+${n} ${MAT_ICON.gold} Geschenk der Ritter`, '#ffd54f', p.root.position); }
  },
  loot: (c, p, at, left) => {
    c.loot.forEach((type, k) => {
      const a = (k / c.loot.length) * Math.PI * 2;
      dropItem(type, { x: at.x + Math.sin(a) * 1.2, z: at.z + Math.cos(a) * 1.2 });
    });
    fxSfx('levelUp');
    fxFloat(`🎁 ${c.name}! 🎁`, '#ffd54f', { x: at.x, z: at.z });
    fxGlobalMsg(left ? `${c.island.icon} ${c.island.name}: ${c.name} gefunden! Auf den fernen Inseln warten noch ${left} ${left === 1 ? 'Schatz' : 'Schätze'}.`
      : '👑 Alle Schätze der fernen Inseln gefunden! Ihr seid die größten Entdecker der Meere! 👑', 6000);
  },
});

onDialogPick((i, k) => {
  if (mode === 'client') { if (conn?.open) conn.send({ t: 'dlg', k }); }
  else if (players[i]) pickDialog(players[i], k);
});

// Belohnung für ein gelöstes Dorfrätsel
function villageReward(q, p, n, total) {
  for (const pl of players) { pl.lives = Math.min(5, pl.lives + 1); pl.hp = 100; }
  if (kid) { store.star += 3; store.soap += 2; }
  fxGlobalMsg(`🏅 ${q.icon} ${q.name}: gelöst! (${n} von ${total}) Belohnung: +1 Leben für alle${kid ? ', ✨3 Sternenstaub und 🧼2 Seife ins Burglager' : ''}!`, 6500);
  fxSfx('levelUp');
  fxFloat('🏅 Gelöst!', '#ffd54f', p.root.position);
  if (n >= total) later(7, () => { fxGlobalMsg('🎉 Alle Dorfrätsel gelöst! Ihr seid die Helden von Mühlbach, Seedorf und Hügelhausen! 🎉', 7000); fxSfx('levelUp'); });
}

// ================= Regeln =================
const RANKS = ['Bauer', 'Ritter', 'Schmied', 'Landherr', 'König', 'Kaiser', 'Militär'];
const RANK_COLORS = [0x8b6b3d, 0x7a8590, 0x4a4a4a, 0x2e7d32, 0x6a1b9a, 0x8a6d1f, 0x556b2f];
const KILLS_PER_LEVEL = 3;
const MAX_LEVEL = RANKS.length - 1;
const START_LIVES = 3;
const specialTime = () => (kid ? 25 : 15);   // Sonderwaffen halten eine Weile, dann geht es mit der normalen Waffe weiter

const WEAPONS = {
  fork:      { name: 'Mistgabel', icon: '🔱', melee: true, range: 3.6, cone: 0.2, dmg: 10, cd: 0.45 },
  bow:       { name: 'Bogen', icon: '🏹', melee: false, dmg: 9, cd: 0.6, speed: 32, projectile: 'arrow' },
  firesword: { name: 'Feuerschwert', icon: '🔥', melee: true, range: 4.4, cone: -0.2, dmg: 25, cd: 0.4, special: true },
  gun:       { name: 'Maschinengewehr', icon: '💥', melee: false, dmg: 5, cd: 0.1, speed: 60, projectile: 'bullet', special: true },
};

// ================= Kinderfreundlich (immer an, die Ritter-Version gibt es nicht mehr) =================
// Gleiches Spiel, aber Zauberstab statt Waffen, Schelme werden verzaubert, Tiere werden Freunde.
const kid = true;
const KID = {
  fork:      { name: 'Zauberstab', icon: '🪄', model: 'wand' },
  bow:       { name: 'Zauberkugeln', icon: '✨', model: 'orbwand' },
  firesword: { name: 'Sternenstab', icon: '⭐', model: 'starstaff' },
  gun:       { name: 'Seifenblasen-Kanone', icon: '🫧', model: 'bubbler' },
};
const wName = (w) => (kid ? KID[w].name : WEAPONS[w].name);
const wIcon = (w) => (kid ? KID[w].icon : WEAPONS[w].icon);
const wModel = (w) => (kid ? KID[w].model : w);
const rankName = (l) => (kid && l === MAX_LEVEL ? 'Burgheld' : RANKS[l]);
const snd = (normal, kidSound) => (kid ? kidSound : normal);

// ================= Spielmodus =================
// single: ein Spieler · local: zwei an einer Tastatur · host/client: zwei übers Internet
let mode = null;
let me = 0;              // welcher Spieler auf diesem Gerät zu sehen ist (bei 'local' beide)
let started = false;
let conn = null;
let players = [];
const enemies = [];
const animals = [];
const items = [];
const projectiles = [];
let nextId = 1;
let pending = [];
const later = (t, fn) => pending.push({ t, fn });
const isSim = () => mode !== 'client';   // rechnet dieses Gerät das Spiel?

// ================= Effekte (laufen hier und werden beim Netzwerkspiel mitgeschickt) =================
let netEvents = [];
const emit = (ev) => { if (mode === 'host') netEvents.push(ev); };
const visible = (i) => mode === 'local' || i === me;

function fxFloat(text, color, pos) { floatText(scene, text, color, pos); emit(['f', text, color, pos.x, pos.z]); }
function fxSfx(name) { sfx[name](); emit(['s', name]); }
function fxPlayerMsg(i, text, ms) { playerMsg(i, text, ms); emit(['m', i, text, ms]); }
function fxGlobalMsg(text, ms) { showMsg('msg', text, ms); emit(['g', text, ms]); }
function fxHurt(p) { hurtVisual(p); emit(['h', p.index]); }
function fxFlash(c) { c.hit = 0.15; flash(c.h, 0xffffff); emit(['c', c.id]); }
function fxWait(i, text) { setWait(i, text); emit(['w', i, text]); }

function playerMsg(i, text, ms) { if (visible(i)) showMsg('msg' + i, text, ms); }
function setWait(i, text) {
  if (!visible(i)) return;
  const w = $('wait' + i);
  w.textContent = text || '';
  w.style.display = text ? 'flex' : 'none';
}
function hurtVisual(p) {
  p.hurt = 0.25;
  flash(p.h, 0xaa0000);
  if (!visible(p.index)) return;
  const hurtEl = $('hurt' + p.index);
  hurtEl.style.opacity = 1;
  setTimeout(() => (hurtEl.style.opacity = 0), 250);
  const bar = p.hud.querySelector('.bar');
  bar.classList.remove('shake');
  void bar.offsetWidth;
  bar.classList.add('shake');
}

// ================= Spieler =================
const LOOKS = [
  { pants: 0x5a4a32, hair: 0x3a2414, band: 0x1e63d6 },
  { pants: 0x4a3a2a, hair: 0xd9b36a, band: 0xef6c00 },
];
const KEYMAPS = {
  p1: { fwd: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], attack: ['Space'], swap: ['KeyQ'], tool: ['KeyE'], fort: ['KeyF'], map: ['KeyM'], bag: ['KeyR'],
        pick: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'] },
  p2: { fwd: ['ArrowUp'], back: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
        attack: ['Enter', 'NumpadEnter', 'Numpad0'], swap: ['ShiftRight', 'Numpad1'], tool: ['ControlRight', 'Numpad8'], fort: ['Numpad2', 'Slash', 'Minus'], map: ['Numpad3', 'Period'], bag: ['Numpad4', 'Comma'], pick: [] },
};
KEYMAPS.all = Object.fromEntries(Object.keys(KEYMAPS.p1).map((k) => [k, [...KEYMAPS.p1[k], ...KEYMAPS.p2[k]]]));
const KEY_HINTS = {
  p1: 'W A S D laufen · Leertaste angreifen · Q Waffe wechseln · E oder 1 bis 6 Werkzeug · F Festung · M Karte · R Rucksack · T Tipps · N alte Nachrichten · H Anzeige',
  p2: 'Pfeiltasten laufen · Enter angreifen · Shift rechts Waffe wechseln · Strg rechts Werkzeug · - Festung · . Karte · , Rucksack',
  all: 'W A S D / Pfeile laufen · Leertaste / Enter angreifen · Q / Shift Waffe wechseln · E oder 1 bis 6 Werkzeug · F Festung · M Karte · R Rucksack · T Tipps · N alte Nachrichten · H Anzeige',
};

// source: 'local' (Tastatur/Touch an diesem Gerät) oder 'remote' (über das Netzwerk)
function createPlayer(index, keymap, source) {
  const p = {
    index, name: 'Spieler ' + (index + 1), startX: index ? 2.5 : -2.5, startWeapon: index ? 'bow' : 'fork',
    keymap: KEYMAPS[keymap], source, input: { fwd: 0, turn: 0, attack: false }, swapReq: false,
  };
  p.h = makeHuman({ shirt: RANK_COLORS[0], ...LOOKS[index], strawHat: true, armor: true, weapons: ['fork', 'bow', 'firesword', 'gun', 'wand', 'orbwand', 'starstaff', 'bubbler', 'axe', 'pickaxe', 'scythe', 'hook'] });
  p.root = p.h.root;
  // Klettergurt: oranger Gurt um den Bauch und ein Seil auf dem Rücken (sieht man, sobald ihr ihn habt)
  p.h.harness = new THREE.Group();
  const belt = mesh(new THREE.TorusGeometry(0.25, 0.035, 6, 18), std(0xff6d00), 0, 0.97, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.z = 0.8;
  const coil = mesh(new THREE.TorusGeometry(0.17, 0.045, 6, 14), std(0xd7c49a), 0, 1.25, -0.27);
  p.h.harness.add(belt, coil, mesh(new THREE.SphereGeometry(0.05, 6, 5), metal(0xcfd8dc), 0.12, 0.95, 0.2));
  p.h.harness.visible = false;
  p.h.body.add(p.h.harness);
  scene.add(p.root);
  p.bar = makeBar();
  p.root.add(p.bar);
  p.cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
  p.hud = $('hud' + index);
  p.hud.querySelector('.keys').textContent = (KEY_HINTS[keymap] || '').replace('angreifen', kid ? 'zaubern' : 'angreifen').replace('Waffe wechseln', kid ? 'Zauber wechseln' : 'Waffe wechseln');
  p.hudCache = '';
  p.walk = 0;
  p.tool = 'auto';   // ausgewähltes Werkzeug (auto = Zauberstab, Axt und Spitzhacke kommen von selbst)
  p.toolReq = null;
  p.zip = null;
  p.rope = makeRope();
  resetPlayer(p);
  return p;
}

function applyLevel(p) {
  setArmorLevel(p.h, p.level);
  p.h.mats.shirt.color.setHex(RANK_COLORS[p.level]);
  if (p.index === 1) p.h.mats.shirt.color.offsetHSL(0, 0, 0.06);
}

function resetPlayer(p) {
  p.level = 0;
  p.kills = 0;
  p.lives = START_LIVES;
  p.out = false;
  p.special = null;
  p.apples = 0;
  p.pack = { wood: 0, stone: 0, soap: 0, star: 0, grain: 0, gold: 0 };
  p.toolShow = '';
  p.toolT = 0;
  p.weapon = p.baseWeapon = p.startWeapon;
  setWeapon(p.h, wModel(p.weapon));
  applyLevel(p);
  setWait(p.index, null);
  respawn(p);
}

function respawn(p) {
  p.zip = null;
  p.riding = null;
  p.boat = null;
  p.root.position.set(HOME.x + p.startX, 0, HOME.z - 16);
  // Wer seine Festung aufgestellt hat, fängt dort wieder an
  const f = forts[p.index];
  if (f && !f.packed) { const [ox, oz] = rot(f.q, 0, 2); p.root.position.set(f.x + ox, 0, f.z + oz); }
  p.root.visible = true;
  p.h.body.rotation.x = 0;
  p.heading = p.bodyYaw = Math.PI;
  p.faceT = 0;
  p.hp = 100;
  p.food = 100;
  p.hungerHintT = 0;
  p.dead = 0;
  p.attackT = 0;
  p.attackDur = 0.35;
  p.cooldown = 0;
  p.hurt = 0;
  p.moving = 0;
  p.camDist = 7;
  p.camInit = false;
}

function updateHud(p) {
  const hp = Math.max(0, Math.round(p.hp));
  const lives = '❤️'.repeat(Math.max(0, p.lives)) + '🖤'.repeat(Math.max(0, START_LIVES - p.lives));
  const weapon = `${wIcon(p.weapon)} ${wName(p.weapon)}` + (p.special && p.weapon === p.special.type ? ` (${Math.ceil(p.special.t)} s)` : '')
    + (p.special && p.weapon !== p.special.type ? ` · ${wIcon(p.special.type)} bereit` : '');
  const xp = p.level >= MAX_LEVEL ? 'Höchster Rang erreicht!'
    : `Noch ${KILLS_PER_LEVEL - (p.kills % KILLS_PER_LEVEL)} ${kid ? 'Schelme verzaubern' : 'Gegner'} bis ${rankName(p.level + 1)}`;
  const xpLine = (kid ? `🍎 ${p.apples} Äpfel · 🐾 ${freed}/${CAGE_SPOTS.length} Tiere befreit · 💎 ${treasures}/${CAVES.length} Schätze · ${xp}` : xp)
    + ` · 🏅 ${solvedCount()}/${PUZZLES.length} Dorfrätsel`;
  drawToolbar(p);
  const toolText = '';
  const food = Math.max(0, Math.round(p.food ?? 100));
  const packLine = kid ? `🎒 Rucksack (${packCount(p)}/${PACK_SIZE}): ${matText(p.pack) || 'leer'}${toolText ? ' · Werkzeug: ' + toolText : ''}` : '';
  const key = [hp, food, p.level, lives, weapon, xpLine, packLine].join('|');
  if (key === p.hudCache) return;
  p.hudCache = key;
  const fill = p.hud.querySelector('.fill');
  fill.style.width = hp + '%';
  fill.style.background = hpColor(hp / 100);
  p.hud.querySelector('.hpnum').textContent = hp + ' / 100';
  const ff = p.hud.querySelector('.ffill');
  if (ff) {
    ff.style.width = food + '%';
    ff.style.background = food > 50 ? '#ffb74d' : food > 20 ? '#ff8a3d' : '#e53935';
    p.hud.querySelector('.fnum').textContent = food > 20 ? `🍴 Satt ${food} %` : `🍴 Hunger! ${food} %`;
  }
  p.hud.querySelector('.level').textContent = `Level ${p.level + 1}: ${rankName(p.level)}`;
  p.hud.querySelector('.lives').textContent = lives;
  p.hud.querySelector('.weapon').textContent = weapon;
  p.hud.querySelector('.xp').textContent = xpLine;
  p.hud.querySelector('.pack').textContent = packLine;
  drawBar(p.bar, hp / 100);
}

const alivePlayers = () => players.filter((p) => !p.dead && !p.out);

function nearestPlayer(pos, maxDist) {
  let best = null, bestD = maxDist;
  for (const p of alivePlayers()) {
    if (p.riding != null || p.boat != null) continue;   // wer auf dem Drachen fliegt oder Boot fährt, wird nicht angegriffen
    const d = p.root.position.distanceTo(pos);
    if (d < bestD) { best = p; bestD = d; }
  }
  return best;
}

function hurtPlayer(p, rawDmg) {
  if (p.dead || p.out || p.riding != null || p.boat != null) return;
  if (kid && inAnyFort(p.root.position)) return;   // in einer Festung ist man sicher
  // Bessere Rüstung = weniger Schaden
  const dmg = Math.max(1, Math.round(rawDmg * (1 - 0.08 * p.level)));
  p.hp -= dmg;
  fxHurt(p);
  fxFloat('-' + dmg, '#ff5252', p.root.position);
  fxSfx(snd('hurt', 'plop'));
  if (p.hp <= 0) loseLife(p);
}

function loseLife(p) {
  p.hp = 0;
  p.lives--;
  p.dead = 3;
  p.special = null;
  if (WEAPONS[p.weapon].special) { p.weapon = p.baseWeapon; setWeapon(p.h, wModel(p.weapon)); }
  fxSfx('lifeLost');
  if (p.lives > 0) {
    fxPlayerMsg(p.index, `Autsch! Noch ${p.lives} ${p.lives === 1 ? 'Leben' : 'Leben'}. Gleich geht es in der Burg weiter.`, 3000);
    return;
  }
  p.out = true;
  if (players.every((q) => q.out)) {
    fxGlobalMsg(players.length === 1 ? 'Keine Leben mehr! Neues Spiel als Bauer …' : 'Beide sind besiegt! Neues Spiel als Bauern …', 4000);
    later(4, resetGame);
  } else {
    const other = players.find((q) => q !== p);
    fxWait(p.index, `Keine Leben mehr! Warte, bis ${other.name} auch fertig ist.`);
  }
}

function addKill(p) {
  p.kills++;
  const lvl = Math.min(Math.floor(p.kills / KILLS_PER_LEVEL), MAX_LEVEL);
  if (lvl > p.level) {
    p.level = lvl;
    applyLevel(p);
    p.hp = 100;
    fxPlayerMsg(p.index, `${p.name} ist jetzt ${rankName(lvl)}! Neue Rüstung!`, 3000);
    fxSfx('levelUp');
  }
}

function swapWeapon(p) {
  if (p.dead || p.out) return;
  const list = ['fork', 'bow', ...(p.special ? [p.special.type] : [])];
  p.weapon = list[(list.indexOf(p.weapon) + 1) % list.length];
  if (!WEAPONS[p.weapon].special) p.baseWeapon = p.weapon;
  setWeapon(p.h, wModel(p.weapon));
}

// ================= Figuren-Modelle (für Rechner und Mitspieler gleich) =================
function makeEnemyEntity(archer, x, z) {
  const h = makeHuman(archer
    ? { shirt: 0x8e2424, pants: 0x3a3a3a, hair: 0x2b1b10, hood: 0x5a1414, weapons: [kid ? 'snowball' : 'bow'] }
    : { shirt: 0xb71c1c, pants: 0x3a3a3a, hair: 0x2b1b10, helmet: true, shield: !kid, weapons: [kid ? 'pillow' : 'sword'] });
  h.root.position.set(x, 0, z);
  const bar = makeBar();
  h.root.add(bar);
  drawBar(bar, 1);
  scene.add(h.root);
  const maxHp = archer ? 20 : 30;
  return { kind: 'enemy', archer, h, root: h.root, bar, hp: maxHp, maxHp, wind: 0, strike: 0, hit: 0, dying: 0, walk: 0, moving: false };
}

function makeAnimalEntity(type, x, z) {
  const a = makeAnimal(type);
  a.root.position.set(x, 0, z);
  const bar = makeBar({ deer: 2.0, cow: 2.0, chicken: 1.1 }[type] || 1.4);
  bar.visible = false;
  a.root.add(bar);
  scene.add(a.root);
  const maxHp = type === 'deer' ? 10 : 20;
  return { kind: 'animal', type, h: a, root: a.root, bar, hp: maxHp, maxHp, hit: 0, dying: 0, walk: 0, spd: 0 };
}

// ================= Gegner und Tiere (nur der Rechner) =================
const targets = () => (kid ? [...enemies, ...cages] : [...enemies, ...animals]).filter((c) => !c.dying);

function spawnEnemy(slot, archer) {
  const [x, z] = (archer ? ARCHER_SPAWNS : GUARD_SPAWNS)[slot];
  const e = makeEnemyEntity(archer, x, z);
  Object.assign(e, {
    id: nextId++, home: { x, z }, slot, cd: 0, shootCd: 1 + Math.random() * 2, lastHit: null,
    target: null, orbit: 0, orbitDir: Math.random() < 0.5 ? -1 : 1, dodge: 0, dodgeDir: 1,
    flee: 0, fled: false, backoff: 0, isAttacker: false,
  });
  enemies.push(e);
}

function spawnAllEnemies() {
  GUARD_SPAWNS.forEach((_, i) => spawnEnemy(i, false));
  ARCHER_SPAWNS.forEach((_, i) => spawnEnemy(i, true));
}

function spawnAnimal() {
  const s = randomFreeSpot();
  const kidTypes = ['cow', 'cow', 'chicken', 'chicken', 'chicken', 'deer', 'boar'];
  const type = kid ? kidTypes[Math.floor(Math.random() * kidTypes.length)] : Math.random() < 0.55 ? 'deer' : 'boar';
  const c = makeAnimalEntity(type, s.x, s.z);
  Object.assign(c, { id: nextId++, heading: Math.random() * 6.28, wanderT: 0, wander: false, fleeT: 0, state: 'wild' });
  animals.push(c);
}

function hitCreature(c, p, dmg, dirX, dirZ) {
  if (c.dying) return;
  if (c.kind === 'cage') { hitCage(c, p); return; }
  let text = (kid ? '✨' : '-') + dmg, color = kid ? '#b388ff' : '#ffffff';
  if (c.kind === 'enemy') {
    const now = performance.now();
    if (c.lastHit && c.lastHit.by !== p && now - c.lastHit.time < 1500) {
      dmg *= 2;   // Teamwork-Bonus
      text = 'TEAM! ' + (kid ? '✨' : '-') + dmg;
      color = '#ffd54f';
    }
    c.lastHit = { by: p, time: now };
    c.wind = 0;            // Treffer unterbricht den Angriff
    c.cd = Math.max(c.cd, 0.8);
    if (!c.fled && c.hp - dmg > 0 && c.hp - dmg <= c.maxHp / 3) { c.flee = 2.5; c.fled = true; }
  } else {
    c.fleeT = 5;
  }
  c.hp -= dmg;
  fxFlash(c);
  fxFloat(text, color, c.root.position);
  fxSfx(snd('hit', 'magic'));
  move(c.root, dirX, dirZ, 0.5);
  c.bar.visible = true;
  drawBar(c.bar, c.hp / c.maxHp);
  if (c.hp <= 0) killCreature(c, p);
}

function killCreature(c, p) {
  c.dying = 1;
  c.bar.visible = false;
  const pos = c.root.position;
  if (c.kind === 'enemy') {
    addKill(p);
    if (kid) { fxFloat('Verzaubert! 🐸', '#a5ff8a', pos); fxSfx('poof'); }
    const r = Math.random();
    if (kid) dropItem(Math.random() < 0.5 ? 'soap' : 'star', { x: pos.x + 0.8, z: pos.z });
    if (r < 0.3) dropItem('heart', pos);
    else if (r < 0.4) dropItem('life', pos);
    else if (r < 0.65) dropItem(Math.random() < 0.5 ? 'gun' : 'firesword', pos);
    const { slot, archer } = c;
    later(8, () => spawnEnemy(slot, archer));
  } else {
    dropItem('meat', pos);
    later(20, spawnAnimal);
  }
}

// ================= Gegenstände zum Einsammeln =================
const heartGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(5, 5);
  s.bezierCurveTo(5, 5, 4, 0, 0, 0);
  s.bezierCurveTo(-6, 0, -6, 7, -6, 7);
  s.bezierCurveTo(-6, 11, -3, 15.4, 5, 19);
  s.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
  s.bezierCurveTo(16, 7, 16, 0, 10, 0);
  s.bezierCurveTo(7, 0, 5, 5, 5, 5);
  const g = new THREE.ExtrudeGeometry(s, { depth: 4, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 });
  g.center();
  g.rotateZ(Math.PI);
  g.scale(0.03, 0.03, 0.03);
  return g;
})();
const ITEM_GLOW = { axe: 0xffb74d, pickaxe: 0x90caf9, wood: 0x8d6e63, stone: 0xbdbdbd, soap: 0xf48fb1, star: 0xfff176, milk: 0xffffff, egg: 0xffe0b2, heart: 0xff3b3b, life: 0xffd54f, meat: 0xffa040, apple: 0xff5050, grain: 0xe0b84a, gold: 0xffd54f, bread: 0xd7a15a, scythe: 0xc5e1a5, gun: 0x40c4ff, firesword: 0xff7a1a };

function makeItemEntity(type, x, z) {
  const g = new THREE.Group();
  const model = new THREE.Group();
  if (type === 'heart') model.add(mesh(heartGeo, new THREE.MeshStandardMaterial({ color: 0xe53935, emissive: 0x550000, roughness: 0.4 })));
  if (type === 'life') {
    const m = mesh(heartGeo, new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0x664400, metalness: 0.6, roughness: 0.3 }));
    m.scale.setScalar(1.3);
    model.add(m);
  }
  if (type === 'meat') {
    const bone = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), std(0xf4f0e8), 0, 0, -0.1);
    bone.rotation.z = 1.1;
    model.add(bone, mesh(new THREE.SphereGeometry(0.22, 10, 8), std(0x9c4a1c), 0.12, 0.06, -0.1));
  }
  if (type === 'wood') {
    for (const [y, x] of [[0, -0.15], [0, 0.15], [0.22, 0]]) {
      const log = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 8), std(0x7b4a2e), x, y, 0);
      log.rotation.z = Math.PI / 2;
      model.add(log);
    }
  }
  if (type === 'stone') {
    const st = mesh(new THREE.IcosahedronGeometry(0.25, 0), std(0x9e9e9e, { flatShading: true }));
    st.scale.set(1.2, 0.8, 1);
    model.add(st);
  }
  if (type === 'soap') {
    model.add(mesh(new THREE.BoxGeometry(0.4, 0.18, 0.26), std(0xf48fb1, { roughness: 0.3 })));
    for (const [x, y] of [[0.1, 0.2], [-0.1, 0.3], [0.05, 0.42]]) {
      model.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe1f5fe, transparent: true, opacity: 0.6 }), x, y, 0));
    }
  }
  if (type === 'star') model.add(mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshStandardMaterial({ color: 0xfff176, emissive: 0xffd54f, emissiveIntensity: 1.5 })));
  if (type === 'milk') {
    model.add(mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.4, 14), std(0xfafafa, { roughness: 0.2 })));
    model.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.12, 12), std(0xfafafa, { roughness: 0.2 }), 0, 0.26, 0));
    model.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), std(0x1e88e5), 0, 0.34, 0));
  }
  if (type === 'egg') {
    const egg = mesh(new THREE.SphereGeometry(0.15, 14, 10), std(0xf3e0c4, { roughness: 0.5 }));
    egg.scale.set(0.85, 1.15, 0.85);
    model.add(egg);
  }
  if (type === 'apple') {
    model.add(mesh(new THREE.SphereGeometry(0.2, 14, 10), std(0xd32f2f, { roughness: 0.4 })));
    model.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 5), std(0x5d4037), 0, 0.22, 0));
    const leaf = mesh(new THREE.SphereGeometry(0.07, 8, 6), std(0x43a047), 0.07, 0.24, 0);
    leaf.scale.set(1, 0.3, 0.6);
    model.add(leaf);
  }
  if (type === 'grain') {
    for (let k = 0; k < 5; k++) {
      const st = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 4), std(0xd9b04a), (k - 2) * 0.05, 0, 0);
      st.rotation.z = (k - 2) * 0.12;
      model.add(st, mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.2, 5), std(0xe0b84a), (k - 2) * 0.09, 0.36, 0));
    }
    model.add(mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 12).rotateX(Math.PI / 2), std(0x8d6e4a), 0, -0.05, 0));
  }
  if (type === 'gold') {
    for (let k = 0; k < 4; k++) model.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14), metal(0xd4af37), (k % 2) * 0.05, k * 0.06, 0));
  }
  if (type === 'bread') {
    const loaf = mesh(new THREE.SphereGeometry(0.22, 14, 10), std(0xc68642, { roughness: 0.6 }));
    loaf.scale.set(1.6, 0.8, 1);
    model.add(loaf);
    for (const x of [-0.15, 0, 0.15]) model.add(mesh(new THREE.BoxGeometry(0.04, 0.03, 0.26), std(0xf3d9a4), x, 0.16, 0));
  }
  if (type === 'axe' || type === 'pickaxe' || type === 'scythe') {
    const w = makeWeaponModel(type);
    w.rotation.x = -Math.PI / 2;
    w.position.y = -0.55;
    model.add(w);
  }
  if (type === 'gun' || type === 'firesword') {
    const w = makeWeaponModel(wModel(type));
    w.rotation.y = Math.PI / 2;
    w.position.x = -0.5;
    model.add(w);
  }
  const ring = mesh(new THREE.TorusGeometry(0.6, 0.05, 8, 24).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: ITEM_GLOW[type], emissive: ITEM_GLOW[type], emissiveIntensity: 1.2 }), 0, 0.05, 0);
  model.position.y = 0.9;
  g.add(model, ring);
  g.position.set(x, farH(x, z), z);   // auf den fernen Inseln liegen Sachen auch oben auf dem Hügel
  scene.add(g);
  return { type, g, model, t: 0 };
}

function dropItem(type, pos) {
  const it = makeItemEntity(type, pos.x, pos.z);
  it.id = nextId++;
  items.push(it);
}

function pickUp(item, p) {
  const pos = p.root.position;
  if (TOOLS.includes(item.type)) {
    if (!built[item.type]) gotTool(item.type, p, true);
    return true;
  }
  if (MATERIALS.includes(item.type)) {
    if (packCount(p) >= PACK_SIZE) {
      if ((p.fullHintT || 0) < performance.now()) {
        p.fullHintT = performance.now() + 4000;
        fxPlayerMsg(p.index, '🎒 Rucksack voll! Bring alles in eure Burg.', 2500);
      }
      return false;
    }
    p.pack[item.type]++;
    fxFloat(`+1 ${MAT_ICON[item.type]} ${MAT_NAME[item.type]}`, '#ffffff', pos);
    fxSfx('pickup');
    return true;
  }
  if (item.type === 'heart') { p.hp = Math.min(100, p.hp + 30); fxFloat('+30 ❤', '#ff8a80', pos); }
  // Essen macht satt 🍴 und gibt Energie
  const eat = (hp, food, text, color) => {
    p.hp = Math.min(100, p.hp + hp);
    p.food = Math.min(100, (p.food ?? 100) + food);
    fxFloat(`${text} 🍴+${food}`, color, pos);
  };
  if (item.type === 'apple') {
    // Mit Hunger wird der Apfel gegessen, sonst kommt er in die Tasche für die Tiere
    if (p.apples < 9 && p.food >= 40) { p.apples++; fxFloat(`+1 🍎 (${p.apples})`, '#ff8a80', pos); }
    else eat(15, 15, 'Mmh, Apfel!', '#ff8a80');
  }
  if (item.type === 'milk') eat(30, 25, 'Leckere Milch!', '#ffffff');
  if (item.type === 'egg') eat(15, 20, 'Frisches Ei!', '#ffe0b2');
  if (item.type === 'bread') eat(20, 60, 'Frisches Brot! 🍞', '#ffcc80');
  if (item.type === 'meat') eat(40, 40, 'Lecker!', '#ffcc80');
  if (item.type === 'life') { p.lives = Math.min(5, p.lives + 1); fxFloat('+1 Leben', '#ffd54f', pos); }
  if (item.type === 'gun' || item.type === 'firesword') {
    p.special = { type: item.type, t: specialTime(), max: specialTime() };
    p.weapon = item.type;
    setWeapon(p.h, wModel(p.weapon));
    fxPlayerMsg(p.index, `${wIcon(item.type)} ${wName(item.type)} für ${specialTime()} Sekunden! Die Uhr am Knopf zeigt, wie lange noch.`);
  }
  fxSfx('pickup');
}

// Werkzeuge bleiben liegen, bis man sie findet
const itemLife = (type) => (TOOLS.includes(type) ? Infinity : MATERIALS.includes(type) ? 60 : 30);

function updateItems(dt) {
  for (const it of [...items]) {
    const p = alivePlayers().find((q) => q.root.position.distanceTo(it.g.position) < 1.6);
    const taken = p && pickUp(it, p) !== false;
    if (taken || it.t > itemLife(it.type)) { scene.remove(it.g); if (items.includes(it)) items.splice(items.indexOf(it), 1); }
  }
}

function poseItems(dt) {
  for (const it of items) {
    it.t += dt;
    it.model.rotation.y += dt * 2;
    it.model.position.y = 0.9 + Math.sin(it.t * 3) * 0.15;
    const life = itemLife(it.type);
    it.g.visible = it.t < life - 5 || Math.floor(it.t * 6) % 2 === 0;   // blinkt kurz vor dem Verschwinden
  }
}

// ================= Pfeile und Kugeln =================
const arrowGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.8, 5).rotateX(Math.PI / 2);
const tipGeo = new THREE.ConeGeometry(0.05, 0.15, 6).rotateX(Math.PI / 2);
const bulletGeo = new THREE.SphereGeometry(0.07, 6, 6);
const arrowMat = std(0x8d6e4a), tipMat = metal(0x888888), redArrowMat = std(0x7a1010);
const bulletMat = new THREE.MeshStandardMaterial({ color: 0xffee58, emissive: 0xffd000, emissiveIntensity: 2 });

const orbMat = new THREE.MeshStandardMaterial({ color: 0x80deea, emissive: 0x40c4ff, emissiveIntensity: 2 });
const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xbfefff, transparent: true, opacity: 0.5, roughness: 0.1, emissive: 0x2a6f80 });
const snowMat = std(0xffffff);
const spellMat = new THREE.MeshStandardMaterial({ color: 0xce93d8, emissive: 0x9c27b0, emissiveIntensity: 2.5 });
const orbGeo = new THREE.SphereGeometry(0.15, 12, 10);
const starGeo = new THREE.OctahedronGeometry(0.35);
const starMat = new THREE.MeshStandardMaterial({ color: 0xfff176, emissive: 0xffc400, emissiveIntensity: 2.5 });

function makeProjectileMesh(kind, owner) {
  let m;
  if (kind === 'spell') {
    m = new THREE.Mesh(orbGeo, spellMat);
    m.scale.setScalar(1.6);
  } else if (kind === 'star') {
    m = new THREE.Mesh(starGeo, starMat);
  } else if (kid) {
    m = new THREE.Mesh(orbGeo, owner === 'enemy' ? snowMat : kind === 'bullet' ? bubbleMat : orbMat);
    if (owner === 'enemy') m.scale.setScalar(0.8);
  } else if (kind === 'bullet') m = new THREE.Mesh(bulletGeo, bulletMat);
  else {
    m = new THREE.Group();
    m.add(new THREE.Mesh(arrowGeo, owner === 'enemy' ? redArrowMat : arrowMat));
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.z = 0.45;
    m.add(tip);
  }
  scene.add(m);
  return m;
}

// Liegt zwischen zwei Punkten eine Mauer, ein Haus oder ein Berg?
function lineBlocked(x1, z1, x2, z2) {
  const n = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.25);
  for (let k = 1; k <= n; k++) if (solidAt(x1 + (x2 - x1) * k / n, z1 + (z2 - z1) * k / n)) return true;
  return false;
}

function shoot({ from, heading, speed, target, dmg, kind, owner, by, y, vy = 0, life = 1.6, ahead = 0.8 }) {
  const y0 = from.y || 0;   // von der Burgmauer aus fliegt der Schuss über die Zinnen
  const x = from.x + Math.sin(heading) * ahead, z = from.z + Math.cos(heading) * ahead;
  const high = y0 > 1 ? 3 : 0;
  // Steht der Schütze direkt an einer Mauer, landet der Schuss in der Mauer und nicht dahinter
  if (!high && y === undefined && lineBlocked(from.x, from.z, x, z)) return;
  const m = makeProjectileMesh(kind, owner);
  m.position.set(x, y ?? 1.4 + y0, z);
  projectiles.push({ id: nextId++, m, kind, vel: new THREE.Vector3(Math.sin(heading) * speed, vy, Math.cos(heading) * speed),
                     speed, target, dmg, owner, by, life, high, sx: from.x, sz: from.z });
}

const tmpV = new THREE.Vector3();
function updateProjectiles(dt) {
  for (const pr of [...projectiles]) {
    const pos = pr.m.position;
    // Zielhilfe: Pfeile der Spieler fliegen zum gewählten Ziel
    if (pr.target && !pr.target.dying) {
      tmpV.copy(pr.target.root.position).setY(1.1).sub(pos).normalize().multiplyScalar(pr.speed);
      pr.vel.lerp(tmpV, Math.min(1, dt * 10));
    }
    pr.life -= dt;
    // In kleinen Schritten fliegen, damit nichts durch dünne Mauern (Palisade) durchrutscht
    const steps = Math.max(1, Math.ceil(pr.vel.length() * dt / 0.2));
    let done = pr.life <= 0;
    for (let k = 0; k < steps && !done; k++) {
      pos.addScaledVector(pr.vel, dt / steps);
      const overWall = pr.high && Math.hypot(pos.x - pr.sx, pos.z - pr.sz) < pr.high;
      done = pos.y < 0 || (pos.y < 7 && !overWall && solidAt(pos.x, pos.z));
      if (!done && pr.kind === 'star' && wizard && !wizard.gone && pos.distanceTo(tmpV.copy(wizard.root.position).setY(1.2)) < 1.4) {
        // Den bösen Zauberer kann man nicht verzaubern, aber ihm wird schwindelig und er hört eine Weile auf zu zaubern
        wizard.dizzy = 8;
        wizard.wind = 0;
        fxFloat('😵 Hui, mir ist schwindelig!', '#fff176', wizard.root.position);
        done = true;
      }
      if (!done && pr.owner === 'player') {
        for (const c of targets()) {
          const cp = c.root.position;
          if (Math.hypot(cp.x - pos.x, cp.z - pos.z) < (pr.kind === 'star' ? 1.3 : 0.9) && pos.y < 2.4) {
            const l = Math.hypot(pr.vel.x, pr.vel.z) || 1;
            hitCreature(c, pr.by, pr.dmg, (pr.vel.x / l) * 0.5, (pr.vel.z / l) * 0.5);
            done = true;
            break;
          }
        }
      }
      if (!done && pr.owner === 'enemy') {
        for (const p of alivePlayers()) {
          const pp = p.root.position;
          if (Math.hypot(pp.x - pos.x, pp.z - pos.z) < 0.8 && pos.y < pp.y + 2.4 && pos.y > pp.y) { hurtPlayer(p, pr.dmg); done = true; break; }
        }
      }
    }
    pr.m.lookAt(tmpV.copy(pos).add(pr.vel));
    if (pr.kind === 'star') pr.m.rotation.z += dt * 10;
    if (done) { scene.remove(pr.m); projectiles.splice(projectiles.indexOf(pr), 1); }
  }
}

// ================= Sternenfeuer vom Drachen =================
// Ziele für den Drachen: freche Schelme vor dem Maul (und der böse Zauberer, dem wird davon schwindelig)
function fireTargets(d, mouth, range, flying) {
  const list = [...enemies.filter((e) => !e.dying), ...(wizard && !wizard.gone ? [wizard] : [])];
  return list.map((c) => {
    const cp = c.root.position, dx = cp.x - mouth.x, dz = cp.z - mouth.z, dist = Math.hypot(dx, dz);
    const ang = Math.abs(angleDiff(Math.atan2(dx, dz), d.yaw));
    return { c, dist, ang };
  }).filter((t) => t.dist < range && (flying ? t.ang < 0.9 || t.dist < 10 : true)
    && (flying || !lineBlocked(mouth.x, mouth.z, t.c.root.position.x, t.c.root.position.z)))
    .sort((a, b) => a.dist + a.ang * 6 - (b.dist + b.ang * 6)).map((t) => t.c);
}
function dragonBreath(d, p, flying) {
  if (!kid || !p) return;
  const mouth = mouthOf(d);
  const foes = fireTargets(d, mouth, flying ? 45 : 28, flying).slice(0, 4);
  const from = { x: mouth.x - Math.sin(d.yaw) * 0.8, z: mouth.z - Math.cos(d.yaw) * 0.8 };
  // Ein Fächer aus Sternen; die mit Ziel fliegen dem Schelm hinterher
  for (let k = 0; k < 5; k++) {
    const target = foes[k % Math.max(1, foes.length)] || null;
    const spread = (k - 2) * 0.12;
    const aim = target ? Math.atan2(target.root.position.x - mouth.x, target.root.position.z - mouth.z) + spread * 0.5 : d.yaw + spread;
    later(k * 0.08, () => shoot({ from, heading: aim, speed: 26, target: target && !target.dying ? target : null, dmg: 40, kind: 'star', owner: 'player', by: p,
      y: mouth.y, vy: target ? 0 : flying ? -9 : -1.5, life: flying ? 2.6 : 1.4 }));
  }
  if (foes.length) fxPlayerMsg(p.index, '🐉✨ Sternenfeuer! Der Drache verzaubert die Schelme!', 2500);
}

// ================= Angriff der Spieler =================
function autoTarget(p, range, maxAngle) {
  const pos = p.root.position;
  let best = null, bestScore = Infinity;
  for (const c of targets()) {
    const dx = c.root.position.x - pos.x, dz = c.root.position.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range) continue;
    const ang = Math.abs(angleDiff(Math.atan2(dx, dz), p.heading));
    if (ang > maxAngle && dist > 2.5) continue;
    const score = ang * 8 + dist * 0.15 + (c.kind === 'animal' ? 4 : 0);
    if (score < bestScore) { best = c; bestScore = score; }
  }
  return best;
}

function attack(p) {
  if (kid && boatBoard(p)) { p.cooldown = 0.4; return; }   // am Ufer neben einem Boot: einsteigen
  if (dragonMount(p)) { p.cooldown = 0.4; return; }   // oben auf dem Turm: auf den Drachen steigen
  if (talkTo(p)) { p.cooldown = 0.3; return; }   // in der Nähe eines Bürgers: reden statt zaubern
  if (kid && p.tool === 'hook' && built.hook) { fireHook(p); return; }
  if (kid && useTool(p)) return;
  let W = WEAPONS[p.weapon];
  // Oben auf Mauer, Turm oder Fels: der Zauberstab schießt Zauberkugeln nach unten statt nur in die Nähe
  if (W.melee && p.root.position.y > 1.5) W = { ...WEAPONS.bow, dmg: W.dmg, cd: 0.45 };
  if (kid && wizard && !wizard.gone && p.root.position.distanceTo(wizard.root.position) < 14 && (p.wizHintT || 0) < performance.now()) {
    p.wizHintT = performance.now() + 15000;
    fxPlayerMsg(p.index, `Den Zauberer kann man nicht verzaubern! Befreie alle Tiere aus den Käfigen (noch ${CAGE_SPOTS.length - freed}), dann wird er zum Frosch.`, 4500);
  }
  p.cooldown = W.cd;
  p.attackDur = W.melee ? 0.35 : Math.min(0.25, W.cd);
  p.attackT = p.attackDur;
  p.justAttacked = true;
  const pos = p.root.position;
  // Grob in die Richtung zielen reicht: wir suchen das passende Ziel selbst
  const target = autoTarget(p, W.melee ? 4.5 : 38, W.melee ? 1.4 : 0.9);
  let aim = p.heading;
  if (target) aim = Math.atan2(target.root.position.x - pos.x, target.root.position.z - pos.z);
  p.face = aim;
  p.faceT = 0.6;
  const fx = Math.sin(aim), fz = Math.cos(aim);
  if (W.melee) {
    fxSfx(snd('swing', 'magic'));
    for (const c of targets()) {
      const dx = c.root.position.x - pos.x, dz = c.root.position.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < W.range && pos.y < 1.5 && (dx * fx + dz * fz) / dist > W.cone) hitCreature(c, p, W.dmg + p.level * 2, fx * 1.2, fz * 1.2);
    }
  } else {
    fxSfx(W.projectile === 'arrow' ? snd('bow', 'magic') : snd('gun', 'bubble'));
    const spread = target ? 0 : (Math.random() - 0.5) * 0.1;
    shoot({ from: pos, heading: aim + spread, speed: W.speed, target, dmg: W.dmg + p.level, kind: W.projectile, owner: 'player', by: p });
  }
}

// ================= Eingabe: Tastatur und Touch =================
const keys = {};
const touchIn = { fwd: 0, turn: 0, attack: false };
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  initAudio();
  if (!started) return;
  if (e.code.startsWith('Arrow') || ['Space', 'Enter', 'ShiftRight', 'ControlRight'].includes(e.code)) e.preventDefault();
  if (!e.repeat) for (const p of players) if (p.source === 'local' && p.keymap.swap.includes(e.code)) p.swapReq = true;
  if (!e.repeat) for (const p of players) if (p.source === 'local' && p.keymap.fort?.includes(e.code)) p.fortReq = true;
  if (!e.repeat) for (const p of players) if (p.source === 'local' && p.keymap.tool?.includes(e.code)) p.toolReq = '+';
  if (!e.repeat) for (const p of players) if (p.source === 'local' && p.keymap.pick?.includes(e.code)) p.toolReq = toolList()[p.keymap.pick.indexOf(e.code)] || null;
  if (!e.repeat) for (const p of players) if (p.source === 'local' && p.keymap.map?.includes(e.code)) toggleWorldMap(p);
  if (!e.repeat) for (const p of players) if (p.source === 'local' && p.keymap.bag?.includes(e.code)) toggleBag(p);
  if (e.repeat) return;
  if (e.code === 'KeyT' || e.code === 'Numpad5') toggleTips();
  if (e.code === 'KeyH' || e.code === 'Numpad6') toggleHud();
  if (e.code === 'KeyN') pageMsg(0);
  if (e.code === 'Numpad7') pageMsg(1);
  if (e.code === 'Escape') closePanels();
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const any = (list) => list.some((c) => keys[c]);
function readLocalInput(p) {
  const m = p.keymap;
  const pad = padIn[p.index];
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  p.input = {
    fwd: clamp((any(m.fwd) ? 1 : 0) - (any(m.back) ? 1 : 0) + touchIn.fwd + pad.fwd),
    turn: clamp((any(m.left) ? 1 : 0) - (any(m.right) ? 1 : 0) + touchIn.turn + pad.turn),
    attack: any(m.attack) || touchIn.attack || pad.attack,
  };
}

// Joystick links, Knöpfe rechts
{
  const joy = $('joy'), knob = $('knob');
  let pid = null;
  const setKnob = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2, len = Math.hypot(dx, dy);
    if (len > max) { dx *= max / len; dy *= max / len; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const jx = dx / max, jy = dy / max;
    touchIn.fwd = Math.abs(jy) > 0.2 ? -jy : 0;
    touchIn.turn = Math.abs(jx) > 0.2 ? -jx : 0;
  };
  joy.addEventListener('pointerdown', (e) => { pid = e.pointerId; joy.setPointerCapture(pid); initAudio(); setKnob(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === pid) setKnob(e); });
  const release = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    knob.style.transform = '';
    touchIn.fwd = touchIn.turn = 0;
  };
  joy.addEventListener('pointerup', release);
  joy.addEventListener('pointercancel', release);
  const atk = $('tAttack');
  atk.addEventListener('pointerdown', (e) => { e.preventDefault(); atk.setPointerCapture(e.pointerId); initAudio(); touchIn.attack = true; });
  // iPad/iPhone: langes Drücken öffnet sonst ein Menü oder die Lupe, dann bricht der Knopf ab
  $('tFort').addEventListener('pointerdown', () => { const p = players[me]; if (p) p.fortReq = true; });
  $('tMap').addEventListener('pointerdown', () => { const p = players[me]; if (p) toggleWorldMap(p); });
  for (const el of [atk, $('tSwap'), $('tFort'), $('tMap'), joy]) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  atk.addEventListener('pointerup', () => (touchIn.attack = false));
  atk.addEventListener('pointercancel', () => (touchIn.attack = false));
  $('tSwap').addEventListener('pointerdown', () => { const p = players[me]; if (p) p.swapReq = true; });
}

// Zu steil? Dann sagen, dass man einen Klettergurt braucht (nicht zu oft)
function steepHint(p, dt) {
  if (built.harness || !kid) return;
  const pos = p.root.position, ax = pos.x + Math.sin(p.heading) * 0.8, az = pos.z + Math.cos(p.heading) * 0.8;
  const farSteep = farSlope(ax, az) >= STEEP && farH(ax, az) > pos.y + 0.05;
  const rock = !farSteep && rockTop(ax, az) !== null && pos.y < 1;
  if (!farSteep && !rock) { p.pushT = 0; return; }
  p.pushT = (p.pushT || 0) + dt;
  const now = performance.now() / 1000;
  if (p.pushT < (farSteep ? 0.4 : 1.5) || (p.steepT || 0) > now) return;
  p.steepT = now + (farSteep ? 12 : 60);
  fxPlayerMsg(p.index, '⛰️ Der Berg ist viel zu steil! Hügel kann man hochlaufen, aber für Berge braucht ihr einen Klettergurt 🧗. Den baut ihr in der Werkstatt neben eurer Burg.', 5000);
}

// ================= Spieler: Logik (nur der Rechner) =================
function updatePlayerLogic(p, dt) {
  const root = p.root;
  p.moving = 0;
  if (p.dead > 0) {
    p.dead -= dt;
    if (p.dead <= 0) {
      if (p.out) p.dead = 0.001;
      else respawn(p);
    }
  } else if (dragonFly(p, dt)) {
    p.hp = 100;   // im Flug passiert einem nichts
  } else if (boatSail(p, dt)) {
    p.cooldown -= dt;
    p.fortReq = false;
  } else if (zipStep(p, dt)) {
    p.cooldown -= dt;   // an der Seilwinde: man fliegt hinüber
  } else if (dialogStep(p)) {
    p.hp = Math.min(100, p.hp + dt);   // im Gespräch bleibt man stehen
  } else {
    const inp = p.input;
    p.heading += inp.turn * 2.6 * dt;
    const speed = (inp.fwd > 0 ? inp.fwd * 9 : inp.fwd * 5) * (p.climbing ? 0.45 : 1);   // klettern geht langsamer
    p.climbing = false;
    if (Math.abs(speed) > 0.1) {
      // auch Treppen, Wehrgang, Turm, Hügel. Mit Klettergurt auch Berge und Felsen hoch
      const res = moveClimb(root, Math.sin(p.heading) * speed * dt, Math.cos(p.heading) * speed * dt, climbMode(p));
      p.climbing = res === 2;
      p.moving = res === 2 ? 2 : speed > 0 ? 1 : -1;
      if (!res && speed > 0) steepHint(p, dt);
      else p.pushT = 0;
    } else p.pushT = 0;
    settle(root, dt);   // über einer Kante: am Seil herunterlassen
    if (p.swapReq && !(kid && dragonGroundFire(p))) swapWeapon(p);
    if (p.toolReq) pickTool(p, p.toolReq);
    if (p.fortReq) { p.fortReq = false; if (kid) fortAction(p); }
    p.cooldown -= dt;
    if (p.holdAtk && !inp.attack) p.holdAtk = false;
    if (inp.attack && p.cooldown <= 0 && !p.holdAtk) attack(p);
    if ((p.food ?? 100) > 0) p.hp = Math.min(100, p.hp + dt);   // mit leerem Bauch erholt man sich nicht
    if (p.special) {
      p.special.t -= dt;
      if (p.special.t <= 0) {
        // Deutlich sagen, dass die Sonderwaffe vorbei ist, damit niemand denkt, das Spiel hängt
        fxPlayerMsg(p.index, `${wIcon(p.special.type)} ${wName(p.special.type)} ist leer. Weiter geht's mit ${wIcon(p.baseWeapon)} ${wName(p.baseWeapon)}!`, 3000);
        fxSfx('plop');
        if (p.weapon === p.special.type) { p.weapon = p.baseWeapon; setWeapon(p.h, wModel(p.weapon)); }
        p.special = null;
      }
    }
  }
  p.swapReq = false;
  p.toolReq = null;
  if (p.toolT > 0 && (p.toolT -= dt) <= 0) p.toolShow = '';
  p.attackT = Math.max(0, p.attackT - dt);
  // Der Körper dreht sich beim Angriff zum Ziel, die Kamera bleibt ruhig hinter dem Spieler
  p.faceT -= dt;
  const want = p.faceT > 0 ? p.face : p.heading;
  p.bodyYaw += angleDiff(want, p.bodyYaw) * Math.min(1, dt * 15);
}

// ================= Spieler: Aussehen und Kamera (auf jedem Gerät) =================
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();

function posePlayer(p, dt) {
  const root = p.root;
  if (p.dead > 0 || p.out) p.h.body.rotation.x = Math.max(-Math.PI / 2, p.h.body.rotation.x - dt * 4);
  else p.h.body.rotation.x = 0;
  root.visible = !(p.out && p.h.body.rotation.x <= -1.5);
  root.rotation.y = p.bodyYaw;
  if (p.moving) p.walk += dt * (p.moving > 0 ? 11 : -8);

  p.attackT = Math.max(0, p.attackT - (isSim() ? 0 : dt));
  const prog = p.attackT > 0 ? 1 - p.attackT / p.attackDur : 0;
  const s = p.attackT > 0 ? Math.sin(prog * Math.PI) : 0;
  const wpn = p.h.weapon;
  let armR, armL;
  wpn.position.z = 0;
  const held = HELD[p.tool] && built[p.tool] ? p.tool : '';   // bewusst gewähltes Werkzeug hat man in der Hand
  const shown = p.toolShow || held || p.weapon;
  if (p.h.currentWeapon !== (p.toolShow || held || wModel(p.weapon))) setWeapon(p.h, p.toolShow || held || wModel(p.weapon));
  if (shown === 'fork') {
    armR = -0.35 - s * 1.1;
    wpn.rotation.x = -armR - 0.25;
    wpn.position.z = s * 0.4;
  } else if (shown === 'bow') {
    armR = -1.45;
    armL = -1.3 + s * 0.3;
    wpn.rotation.x = -armR;
  } else if (shown === 'gun') {
    armR = -1.3;
    armL = -1.1;
    wpn.rotation.x = -armR;
    wpn.position.z = -s * 0.08;
  } else {
    armR = p.attackT > 0 ? -2.4 + prog * 2.1 : -0.5;
    wpn.rotation.x = 0;
  }
  if (p.moving === 2) { armR = -2.7 + Math.sin(p.walk) * 0.35; armL = -2.7 - Math.sin(p.walk) * 0.35; }   // klettern
  if (p.h.harness) p.h.harness.visible = !!built.harness && p.riding == null;
  if (p.zip) { armR = -2.9; armL = -2.9; }   // an der Seilwinde: beide Arme hoch
  poseRope(p);
  animateHuman(p.h, p.walk, p.riding == null && !!p.moving, armR, armL);
  poseRider(p);
  poseSailor(p);
  if (p.hurt > 0) { p.hurt -= dt; if (p.hurt <= 0) flash(p.h, 0); }
  updateHud(p);
  if (isTouch && p.index === me) updateAttackButton(p);
  if (visible(p.index)) drawMinimap(p.index, players, dt, [...dragonMapMarks(), ...fortMarks(), ...(kid ? [...boatMapMarks(), ...farMapMarks()] : [])]);

  // Kamera hinter dem Spieler, rückt nur sanft näher, wenn eine Mauer oder ein Berg im Weg ist.
  // In einer Höhle geht sie tief unter die Felsdecke und bleibt im Gang.
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const rx = root.position.x, rz = root.position.z;
  const py = root.position.y;   // oben auf Mauer oder Turm stören die Mauern darunter die Kamera nicht
  const inCave = py < 3 && (underRock(rx, rz) || !!houseAt(rx, rz));   // in Höhlen und Häusern tief und nah
  p.caveK = (p.caveK || 0) + ((inCave ? 1 : 0) - (p.caveK || 0)) * Math.min(1, dt * 5);
  let wantDist = 7;
  if (inCave) {
    wantDist = 4.5;
    for (let d = 0.4; d <= 4.5; d += 0.25) {
      const bx = rx - fx * d, bz = rz - fz * d;
      if (solidAt(bx, bz) || solidAt(bx + fz * 0.35, bz - fx * 0.35) || solidAt(bx - fz * 0.35, bz + fx * 0.35)) { wantDist = Math.max(0.45, d - 0.45); break; }
    }
  } else {
    for (let d = 1; d <= 7; d += 0.5) {
      const bx = rx - fx * d, bz = rz - fz * d;
      if (py < 1 ? solidAt(bx, bz) : solidAbove(bx, bz, py + 1)) { wantDist = Math.max(1.5, d - 1); break; }
    }
  }
  p.camDist += (wantDist - p.camDist) * Math.min(1, dt * (wantDist < p.camDist ? 10 : 3));
  // Ist es draußen eng (Mauer oder Berg im Rücken), schaut die Kamera mehr von oben
  const hOut = 3.8 + Math.max(0, 5 - p.camDist) * 1.5, k = p.caveK;
  camPos.set(rx - fx * p.camDist, py + hOut + (1.95 - hOut) * k, rz - fz * p.camDist);
  camLook.set(rx + fx * (3 - k), py + 1.6 - 0.3 * k, rz + fz * (3 - k));
  // Unten im Burghof: Kamera unter dem Wehrgang bleiben lassen, sonst sieht man nur Bretter
  if (py < 1 && underDeck(camPos.x, camPos.z)) camPos.y = Math.min(camPos.y, WALK_H - 0.9);
  // Auf Hügeln, Bergen und Felsen: Kamera nicht im Boden verstecken
  if (!inCave) {
    const gt = py > 2.6 ? groundTop(camPos.x, camPos.z) : farH(camPos.x, camPos.z);
    if (camPos.y < gt + 1.4) camPos.y = gt + 1.4;
  }
  if (riderCamera(p, camPos, camLook)) p.camDist = 7;   // auf dem Drachen: weiter hinten und über dem Drachen
  if (sailorCamera(p, camPos, camLook)) p.camDist = 7;   // im Boot: hinter dem Boot
  if (!p.camInit) { p.cam.position.copy(camPos); p.camInit = true; }
  p.cam.position.lerp(camPos, 1 - Math.exp(-dt * 10));
  p.cam.lookAt(camLook);
}

// Angriffsknopf zeigt die aktuelle Waffe; bei einer Sonderwaffe läuft ein gelber Ring ab
let atkKey = '';
function updateAttackButton(p) {
  const sp = p.special && p.weapon === p.special.type ? p.special : null;
  const pct = sp ? Math.max(0, Math.round((sp.t / (sp.max || 15)) * 100)) : 100;
  const talk = !!nearNpc(p.root.position);
  const fly = p.riding != null, sail = p.boat != null;
  const key = wIcon(p.weapon) + pct + talk + fly + sail;
  if (key === atkKey) return;
  atkKey = key;
  const btn = $('tAttack');
  btn.textContent = fly ? '🛬' : sail ? '⚓' : talk ? '💬' : wIcon(p.weapon);
  btn.style.background = sp ? `conic-gradient(#ffd54fcc ${pct}%, #ffffff30 0)` : '';
}

// Wer keine Leben mehr hat, schaut beim anderen zu
function spectate(p) {
  if (!p.out) return;
  const other = players.find((q) => q !== p && !q.out);
  if (!other) return;
  p.cam.position.copy(other.cam.position);
  p.cam.quaternion.copy(other.cam.quaternion);
}

// ================= Gegner: etwas klüger (nur der Rechner) =================
function assignTargets() {
  for (const e of enemies) {
    if (e.dying) continue;
    const t = e.flee > 0 ? null : nearestPlayer(e.root.position, e.archer ? 30 : 24);
    if (t && t !== e.target) {
      // Von der eigenen Seite aus angreifen, nicht alle von vorne
      e.orbit = Math.atan2(e.root.position.x - t.root.position.x, e.root.position.z - t.root.position.z);
    }
    e.target = t;
    e.isAttacker = false;
  }
  // Höchstens zwei Wachen greifen einen Spieler gleichzeitig an, die anderen kreisen und warten
  for (const p of players) {
    enemies
      .filter((e) => !e.dying && !e.archer && e.target === p)
      .sort((a, b) => a.root.position.distanceTo(p.root.position) - b.root.position.distanceTo(p.root.position))
      .slice(0, 2)
      .forEach((e) => (e.isAttacker = true));
  }
}

function walkTo(e, gx, gz, speed, dt) {
  const dx = gx - e.root.position.x, dz = gz - e.root.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.3) return false;
  move(e.root, (dx / d) * speed * dt, (dz / d) * speed * dt, 0.5);
  return true;
}

function updateEnemyLogic(e, dt) {
  const root = e.root;
  if (e.dying) {
    e.dying -= dt;
    if (e.dying <= 0) { scene.remove(root); enemies.splice(enemies.indexOf(e), 1); }
    return;
  }
  e.cd -= dt;
  e.shootCd -= dt;
  e.strike = Math.max(0, e.strike - dt);
  let moving = false;
  const t = e.target;
  const pos = root.position;

  if (e.flee > 0) {
    // Angeschlagen: kurz zurück zur Burg
    e.flee -= dt;
    e.wind = 0;
    moving = walkTo(e, e.home.x, e.home.z, 5.5, dt);
    root.rotation.y = Math.atan2(e.home.x - pos.x, e.home.z - pos.z);
  } else if (t) {
    const tp = t.root.position;
    const dx = tp.x - pos.x, dz = tp.z - pos.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    const face = Math.atan2(dx, dz);
    const sideX = -dz / dist, sideZ = dx / dist;
    root.rotation.y = face;

    // Ausweichen, wenn der Spieler gerade zuschlägt
    if (t.justAttacked && dist < 4.5 && e.wind <= 0 && e.dodge <= 0 && Math.random() < 0.35) {
      e.dodge = 0.3;
      e.dodgeDir = Math.random() < 0.5 ? -1 : 1;
    }

    if (e.archer) {
      if (e.wind > 0) {
        e.wind -= dt;
        if (e.wind <= 0) {
          fxSfx(snd('bow', 'plop'));
          shoot({ from: pos, heading: face, speed: 20, target: null, dmg: 6, kind: 'arrow', owner: 'enemy' });
        }
      } else if (e.dodge > 0) {
        e.dodge -= dt;
        moving = move(root, sideX * e.dodgeDir * 7 * dt, sideZ * e.dodgeDir * 7 * dt, 0.5);
      } else {
        if (dist < 9) moving = walkTo(e, pos.x - dx, pos.z - dz, 4, dt);          // Abstand halten
        else if (dist > 16) moving = walkTo(e, tp.x, tp.z, 4.5, dt);
        else {
          moving = move(root, sideX * e.orbitDir * 2.5 * dt, sideZ * e.orbitDir * 2.5 * dt, 0.5);
          if (!moving || Math.random() < dt * 0.4) e.orbitDir *= -1;
        }
        if (e.shootCd <= 0 && dist < 26) {
          if (!lineBlocked(pos.x, pos.z, tp.x, tp.z)) { e.wind = 0.7; e.shootCd = 2.5 + Math.random(); }
          else e.shootCd = 0.5;   // Mauer dazwischen: nicht werfen, erst um die Ecke laufen
        }
      }
    } else {
      if (e.wind > 0) {
        // Schwert hoch ... und zuschlagen!
        e.wind -= dt;
        if (e.wind <= 0) {
          e.strike = 0.15;
          if (dist < 2.8 && t.root.position.y < 1.5) hurtPlayer(t, 8);   // oben auf der Mauer ist man sicher
          e.backoff = 0.5;
        }
      } else if (e.dodge > 0) {
        e.dodge -= dt;
        moving = move(root, sideX * e.dodgeDir * 7 * dt, sideZ * e.dodgeDir * 7 * dt, 0.5);
      } else if (e.backoff > 0 && e.strike <= 0) {
        e.backoff -= dt;
        moving = move(root, (-dx / dist) * 3.5 * dt, (-dz / dist) * 3.5 * dt, 0.5);
      } else if (e.strike <= 0) {
        // Um den Spieler herum verteilen: Angreifer kommen von der Seite, die anderen warten im Kreis
        e.orbit += e.orbitDir * (e.isAttacker ? 0.25 : 0.6) * dt;
        const r = e.isAttacker ? 1.7 : 5.5;
        moving = walkTo(e, tp.x + Math.sin(e.orbit) * r, tp.z + Math.cos(e.orbit) * r, e.isAttacker ? 5.5 : 4, dt);
        if (e.isAttacker && dist < 2.3 && e.cd <= 0) {
          e.wind = 0.55;
          e.cd = 1.6 + Math.random() * 0.8;
          fxSfx('windup');
        }
      }
    }
  } else {
    e.wind = 0;
    moving = walkTo(e, e.home.x, e.home.z, 4, dt);
    if (moving) root.rotation.y = Math.atan2(e.home.x - pos.x, e.home.z - pos.z);
  }

  // Nicht alle auf einem Haufen stehen
  for (const o of enemies) {
    if (o === e || o.dying) continue;
    const dx = pos.x - o.root.position.x, dz = pos.z - o.root.position.z;
    const d = Math.hypot(dx, dz);
    if (d > 0 && d < 1.3) move(root, (dx / d) * (1.3 - d) * 0.5, (dz / d) * (1.3 - d) * 0.5, 0.5);
  }
  e.moving = moving;
}

const frogs = [];
function spawnFrogAt(pos) {
  const g = makeFrog();
  g.position.set(pos.x, 0, pos.z);
  const dir = Math.random() * Math.PI * 2;
  g.rotation.y = dir;
  scene.add(g);
  frogs.push({ g, dir, t: 0 });
}
function poseEnemy(e, dt) {
  if (e.dying) {
    if (kid) {
      // Verzaubert: dreht sich, wird klein, und ein Frosch hüpft davon
      if (!e.frogged) { e.frogged = true; spawnFrogAt(e.root.position); }
      e.root.rotation.y += dt * 12;
      e.root.scale.setScalar(Math.max(0.01, e.dying));
    } else {
      e.h.body.rotation.x = Math.max(-Math.PI / 2, e.h.body.rotation.x - dt * 5);
      if (e.dying < 0.3) e.root.position.y -= dt * 3;
    }
    return;
  }
  if (e.moving) e.walk += dt * 9;
  let armR = -0.3, armL = -0.6;
  if (e.archer && kid) {
    // Schneeball werfen: Arm nach hinten holen
    armL = undefined;
    if (e.wind > 0) armR = -0.3 - (1 - Math.min(1, e.wind / 0.7)) * 2.6;
    e.h.weapon.rotation.x = 0;
  } else if (e.archer) {
    armL = undefined;
    if (e.wind > 0) { armR = -1.45; armL = -1.3; }
    e.h.weapon.rotation.x = -armR;
  } else if (e.wind > 0) armR = -0.3 - (1 - Math.min(1, e.wind / 0.55)) * 2.3;
  else if (e.strike > 0) armR = -0.4 - (e.strike / 0.15) * 2.2;
  animateHuman(e.h, e.walk, e.moving, armR, armL);
  if (e.hit > 0) { e.hit -= dt; if (e.hit <= 0) flash(e.h, 0); }
}

function updateFrogs(dt) {
  for (const f of [...frogs]) {
    f.t += dt;
    const hop = Math.abs(Math.sin(f.t * 7));
    f.g.position.x += Math.sin(f.dir) * dt * 2.5;
    f.g.position.z += Math.cos(f.dir) * dt * 2.5;
    f.g.position.y = hop * 0.5;
    if (f.t > 2.5) f.g.scale.setScalar(Math.max(0.01, 1 - (f.t - 2.5) * 2));
    if (f.t > 3) { scene.remove(f.g); frogs.splice(frogs.indexOf(f), 1); }
  }
}

// ================= Tiere =================
function updateAnimalLogic(c, dt) {
  const root = c.root;
  if (c.dying) {
    c.dying -= dt;
    if (c.dying <= 0) { scene.remove(root); animals.splice(animals.indexOf(c), 1); }
    return;
  }
  if (kid) { updateKidAnimal(c, dt); return; }
  const near = nearestPlayer(root.position, 12);
  let speed = 0;
  if (near || c.fleeT > 0) {
    // Weglaufen!
    c.fleeT -= dt;
    if (near) {
      const away = Math.atan2(root.position.x - near.root.position.x, root.position.z - near.root.position.z);
      c.heading += angleDiff(away, c.heading) * Math.min(1, dt * 5);
    }
    speed = c.type === 'deer' ? 8.5 : 6.5;
  } else {
    c.wanderT -= dt;
    if (c.wanderT <= 0) {
      c.wanderT = 2 + Math.random() * 4;
      c.wander = Math.random() < 0.6;
      c.heading += (Math.random() - 0.5) * 2;
    }
    speed = c.wander ? 1.5 : 0;
  }
  if (speed && !move(root, Math.sin(c.heading) * speed * dt, Math.cos(c.heading) * speed * dt, 0.6)) c.heading += Math.PI / 2;
  root.rotation.y = c.heading;
  c.spd = speed;
}

// Kinderfreundlich: Tiere mit Äpfeln anfüttern, dann laufen sie mit. Im Stall geben sie etwas.
const PRODUCE = { cow: ['milk', 18, 'Muuh! 🥛'], chicken: ['egg', 12, 'Gack gack! 🥚'], deer: ['apple', 25, '🍎'], boar: ['apple', 25, '🍎'] };
const ANIMAL_NAME = { cow: 'die Kuh', chicken: 'das Huhn', deer: 'das Reh', boar: 'das Wildschwein' };
const inStall = (x, z, m = 0) => x > STALL.x1 + m && x < STALL.x2 - m && z > STALL.z1 + m && z < STALL.z2 - m;
const capital = (t) => t[0].toUpperCase() + t.slice(1);

function tame(c, p) {
  c.state = 'follow';
  c.owner = p;
  fxFloat('Neuer Freund! ❤', '#ff8ac8', c.root.position);
  fxSfx('pickup');
  fxPlayerMsg(p.index, `${capital(ANIMAL_NAME[c.type])} kommt mit! Bring es in deinen Stall neben der Burg.`, 3500);
}

function updateKidAnimal(c, dt) {
  const root = c.root, pos = root.position;
  c.helpCd = (c.helpCd || 0) - dt;
  c.hintCd = (c.hintCd || 0) - dt;
  let speed = 0;
  if (c.state === 'captive') { c.spd = 0; return; }
  if (c.state === 'basket') {
    // sitzt im Drachenkorb und fliegt mit
    const d = dragonList()[c.basket];
    if (!d || d.state === 'away' || !built.basket) { c.state = 'wild'; pos.y = 0; root.scale.setScalar(1); return; }
    const sp = basketSpot(d, c.slot);
    pos.set(sp.x, sp.y, sp.z);
    root.rotation.y = d.yaw + (c.slot % 2 ? 0.4 : -0.4);
    root.scale.setScalar(0.45);
    c.spd = 0;
    return;
  }
  if (c.state === 'hop') {
    // hüpft in hohem Bogen aus dem Korb in die Festung oder in den Stall
    const h = c.hop;
    h.t = Math.min(1, h.t + dt / 1.2);
    const t = h.t;
    pos.set(h.fx + (h.tx - h.fx) * t, h.fy * (1 - t) + Math.sin(t * Math.PI) * 4, h.fz + (h.tz - h.fz) * t);
    root.scale.setScalar(0.45 + 0.55 * t);
    c.spd = 0;
    if (t < 1) return;
    pos.y = 0;
    root.scale.setScalar(1);
    if (h.fort >= 0) { c.state = 'fort'; c.fort = h.fort; c.prodT = PRODUCE[c.type][1] / 2; fxFloat('Zuhause! 🏰', '#a5ff8a', pos); }
    else { c.state = 'stall'; c.prodT = PRODUCE[c.type][1] / 2; c.food = 100; c.starve = 0; fxFloat('Im Stall! 🏠', '#a5ff8a', pos); }
    return;
  }
  if (c.state === 'fort' && (!forts[c.fort] || forts[c.fort].packed)) {
    const o = players[c.fort];
    if (o && !o.out) { c.state = 'follow'; c.owner = o; } else c.state = 'wild';
  }
  if (c.state === 'follow' && (!c.owner || c.owner.out)) { c.state = 'wild'; c.owner = null; }

  if (c.state === 'follow' && inStall(pos.x, pos.z, 0.5)) {
    c.state = 'stall';
    fxFloat('Im Stall! 🏠', '#a5ff8a', pos);
    fxSfx('pickup');
    fxPlayerMsg(c.owner.index, `${capital(ANIMAL_NAME[c.type])} ist jetzt in deinem Stall!`, 2500);
    c.owner = null;
    c.prodT = PRODUCE[c.type][1] / 2;
    c.food = 100;
    c.starve = 0;
  }

  if (c.state === 'wild') {
    const np = nearestPlayer(pos, 2.2);
    if (np && np.apples > 0) { np.apples--; tame(c, np); }
    else if (np && c.hintCd <= 0) {
      c.hintCd = 4;
      fxPlayerMsg(np.index, `Füttere ${ANIMAL_NAME[c.type]} mit einem Apfel 🍎, dann kommt es mit!`, 2500);
    }
  }

  if (c.state === 'follow') {
    // Freunde laufen hintereinander mit und schubsen freche Schelme weg
    const o = c.owner, op = o.root.position;
    // Zu weit weg (z. B. hinter einem Berg hängen geblieben)? Dann schnell hinterherhüpfen
    if (pos.distanceTo(op) > 25) pos.set(op.x - Math.sin(o.heading) * 3, 0, op.z - Math.cos(o.heading) * 3);
    const mates = animals.filter((a) => a.owner === o && a.state === 'follow');
    const i = mates.indexOf(c);
    const foe = enemies.find((e) => !e.dying && e.root.position.distanceTo(pos) < 8);
    const back = o.heading + Math.PI + (i % 2 ? 0.45 : -0.45);
    const gx = foe ? foe.root.position.x : op.x + Math.sin(back) * (2.2 + i * 1.3);
    const gz = foe ? foe.root.position.z : op.z + Math.cos(back) * (2.2 + i * 1.3);
    const dx = gx - pos.x, dz = gz - pos.z, d = Math.hypot(dx, dz);
    if (d > (foe ? 1.2 : 0.8)) {
      c.heading = Math.atan2(dx, dz);
      speed = Math.min(9, d * 3);
    }
    if (foe && d < 1.6 && c.helpCd <= 0) {
      c.helpCd = 1.5;
      hitCreature(foe, o, 5, (dx / (d || 1)) * 1.5, (dz / (d || 1)) * 1.5);
    }
  } else {
    // gemütlich herumlaufen; im Stall bleiben sie hinter dem Zaun
    c.wanderT -= dt;
    if (c.wanderT <= 0) {
      c.wanderT = 2 + Math.random() * 4;
      c.wander = Math.random() < 0.6;
      c.heading += (Math.random() - 0.5) * 2;
    }
    speed = c.wander ? (c.type === 'chicken' ? 1 : 1.5) : 0;
    if (c.state === 'fort') {
      // In der eigenen Festung: kein Hunger, aber sie geben trotzdem Milch und Eier
      const f = forts[c.fort];
      const nx = pos.x + Math.sin(c.heading) * 1.5, nz = pos.z + Math.cos(c.heading) * 1.5;
      if (!inFort(f, nx, nz, 1.6)) c.heading = Math.atan2(f.x - pos.x, f.z - pos.z);
      if ((c.prodT -= dt) <= 0) {
        const [item, every, text] = PRODUCE[c.type];
        c.prodT = every;
        if (items.filter((it) => it.type === item).length < 12) {
          dropItem(item, { x: pos.x + (Math.random() - 0.5) * 2, z: pos.z + (Math.random() - 0.5) * 2 });
          fxFloat(text, '#ffffff', pos);
        }
      }
    }
    if (c.state === 'stall') {
      if (stallHunger(c, dt)) return;
      const nx = pos.x + Math.sin(c.heading) * 1.5, nz = pos.z + Math.cos(c.heading) * 1.5;
      if (!inStall(nx, nz, 1)) c.heading = Math.atan2((STALL.x1 + STALL.x2) / 2 - pos.x, (STALL.z1 + STALL.z2) / 2 - pos.z);
      // Hungrige Tiere laufen zum Futtertrog, wenn dort Getreide liegt
      if (c.food < 60 && farm.trough > 0) {
        c.heading = Math.atan2(TROUGH.x - pos.x, TROUGH.z + 1.3 - pos.z);
        c.wander = true;
      }
      c.prodT -= c.food > 0 ? dt : 0;   // hungrige Tiere geben nichts
      if (c.prodT <= 0) {
        const [item, every, text] = PRODUCE[c.type];
        c.prodT = every;
        if (items.filter((it) => it.type === item).length < 12) {
          dropItem(item, { x: pos.x + (Math.random() - 0.5) * 2, z: pos.z + (Math.random() - 0.5) * 2 });
          fxFloat(text, '#ffffff', pos);
        }
      }
    }
  }
  if (speed && !move(root, Math.sin(c.heading) * speed * dt, Math.cos(c.heading) * speed * dt, 0.6) && c.state !== 'follow') c.heading += Math.PI / 2;
  root.rotation.y = c.heading;
  c.spd = speed;
}

// Tiere im Stall bekommen Hunger. Sie fressen Getreide aus dem Futtertrog.
// Bekommen sie zu lange nichts, laufen sie weg und sind verschwunden (niemand stirbt).
const ANIMAL_FULL = 300, ANIMAL_LEAVE = 150;
function stallHunger(c, dt) {
  const pos = c.root.position;
  if (c.food === undefined) { c.food = 100; c.starve = 0; }
  c.food = Math.max(0, c.food - (100 / ANIMAL_FULL) * dt);
  if (c.food < 60 && farm.trough > 0 && Math.hypot(pos.x - TROUGH.x, pos.z - TROUGH.z) < 2.6) {
    farm.trough--;
    showTrough(farm.trough);
    c.food = 100;
    c.starve = 0;
    c.warned = false;
    fxFloat('🌾 Mampf!', '#ffe082', pos);
  }
  c.bar.visible = c.food < 40;
  if (c.bar.visible) drawBar(c.bar, c.food / 100);
  if (c.food > 0) return false;
  c.starve += dt;
  if (!c.warned && farm.hungryMsgT < performance.now()) {
    c.warned = true;
    farm.hungryMsgT = performance.now() + 30000;
    fxGlobalMsg(`😟 ${capital(ANIMAL_NAME[c.type])} im Stall hat Hunger! Mäht Getreide 🌾 hinter dem Stall und bringt es zum Futtertrog.`, 5000);
  }
  if (c.starve < ANIMAL_LEAVE) return false;
  // Weggelaufen: mit einer Staubwolke verschwunden
  for (let k = 0; k < 4; k++) fxFloat('💨', '#ffffff', { x: pos.x + (Math.random() - 0.5) * 2, z: pos.z + (Math.random() - 0.5) * 2 });
  fxSfx('poof');
  fxGlobalMsg(`💨 ${capital(ANIMAL_NAME[c.type])} hatte zu lange Hunger und ist aus dem Stall weggelaufen. Füttert eure Tiere mit Getreide 🌾!`, 6000);
  scene.remove(c.root);
  animals.splice(animals.indexOf(c), 1);
  return true;
}

// ================= Drachenkorb: Tiere fliegen mit =================
// Neben dem gelandeten Drachen hüpfen Tiere, die einem folgen, in den Korb. Bei der eigenen Festung oder beim Stall hüpfen sie wieder heraus.
const BASKET_CAP = { chicken: 5, cow: 2, boar: 2, deer: 1 };
const BASKET_NAME = { chicken: 'Hühner', cow: 'Kühe', boar: 'Wildschweine', deer: 'Rehe' };
const STALL_MID = { x: (STALL.x1 + STALL.x2) / 2, z: (STALL.z1 + STALL.z2) / 2 };
const inBasket = (k) => animals.filter((a) => !a.dying && a.state === 'basket' && a.basket === k);

function basketHome(d) {
  const mine = forts[d.last];
  const near = forts.filter((f) => !f.packed && Math.hypot(d.x - f.x, d.z - f.z) < 26)
    .sort((a, b) => (a === mine ? -1 : b === mine ? 1 : 0));
  if (near.length) return { fort: near[0] };
  if (Math.hypot(d.x - STALL_MID.x, d.z - STALL_MID.z) < 32) return { stall: true };
  return null;
}

function hopOut(c, to, fort) {
  const p = c.root.position;
  c.state = 'hop';
  c.hop = { t: 0, fx: p.x, fy: p.y, fz: p.z, tx: to.x, tz: to.z, fort };
  fxSfx('plop');
}

function unloadBasket(d, load, home) {
  const who = players[d.last] || players[0];
  if (home.fort) {
    const f = home.fort;
    const room = FORT_LEVELS[f.level].pets - fortPets(f);
    const out = load.slice(0, Math.max(0, room));
    out.forEach((c, k) => hopOut(c, fortPoint(f, -2.5 + (k % 4) * 1.6, -2.5 + Math.floor(k / 4) * 1.3), f.i));
    if (out.length) fxPlayerMsg(who.index, `🧺 ${out.length} ${out.length === 1 ? 'Tier hüpft' : 'Tiere hüpfen'} in die Festung! Dort haben sie keinen Hunger und geben Milch 🥛 und Eier 🥚.`, 4000);
    if (out.length < load.length && !d.fullHint) {
      d.fullHint = true;
      fxPlayerMsg(who.index, `🏰 In der ${FORT_LEVELS[f.level].name} ist nur Platz für ${FORT_LEVELS[f.level].pets} Tiere. Bau sie aus oder flieg mit den übrigen zum Stall!`, 5000);
    }
    return;
  }
  load.forEach((c) => hopOut(c, { x: STALL.x1 + 2 + Math.random() * (STALL.x2 - STALL.x1 - 4), z: STALL.z1 + 2 + Math.random() * (STALL.z2 - STALL.z1 - 4) }, -1));
  fxPlayerMsg(who.index, `🧺 ${load.length} ${load.length === 1 ? 'Tier hüpft' : 'Tiere hüpfen'} aus dem Korb in den Stall!`, 3500);
}

function updateBasket() {
  if (!built.basket) return;
  for (const d of dragonList()) {
    if (d.state !== 'rest') { d.fullHint = false; d.awayHint = false; d.typeHint = {}; }
    d.typeHint ||= {};
    const load = inBasket(d.k);
    if (d.state === 'perch' && load.length) { unloadBasket(d, load, { stall: true }); continue; }
    if (d.state !== 'rest') continue;
    const home = basketHome(d);
    if (home) { if (load.length) unloadBasket(d, load, home); continue; }
    if (load.length && !d.awayHint && players[d.last]) {
      d.awayHint = true;
      fxPlayerMsg(d.last, '🧺 Die Tiere bleiben im Korb. Lande bei deiner Festung 🚩 oder beim Stall, dann hüpfen sie heraus.', 4000);
    }
    // Tiere, die einem folgen, hüpfen in den Korb, wenn Platz ist
    for (const c of animals) {
      if (c.dying || c.state !== 'follow' || Math.hypot(c.root.position.x - d.x, c.root.position.z - d.z) > 5) continue;
      const cur = inBasket(d.k);
      const n = cur.filter((a) => a.type === c.type).length;
      if (n >= BASKET_CAP[c.type]) {
        if (!d.typeHint[c.type] && c.owner) {
          d.typeHint[c.type] = true;
          fxPlayerMsg(c.owner.index, `🧺 Für ${BASKET_NAME[c.type]} ist kein Platz mehr im Korb (${BASKET_CAP[c.type]} von ${BASKET_CAP[c.type]}).`, 3000);
        }
        continue;
      }
      const used = new Set(cur.map((a) => a.slot));
      let slot = 0;
      while (used.has(slot)) slot++;
      const owner = c.owner;
      Object.assign(c, { state: 'basket', basket: d.k, slot, owner: null });
      fxFloat('Hopp! 🧺', '#ffe082', c.root.position);
      fxSfx('pickup');
      if (owner) fxPlayerMsg(owner.index, `🧺 ${capital(ANIMAL_NAME[c.type])} sitzt im Drachenkorb! (${n + 1} von ${BASKET_CAP[c.type]} ${BASKET_NAME[c.type]})`, 3000);
    }
  }
}

// Spieler bekommen langsam Hunger. Ganz ohne Essen sinkt die Energie, aber nur bis zu einem Rest.
const PLAYER_FULL = 420;
function updateHunger(dt) {
  for (const p of alivePlayers()) {
    if (p.food === undefined) p.food = 100;
    if (!inAnyFort(p.root.position)) p.food = Math.max(0, p.food - (100 / PLAYER_FULL) * dt);   // in der eigenen Festung wird man nicht hungrig
    if (p.food <= 0 && p.hp > 30) p.hp = Math.max(30, p.hp - dt);
    if (p.food < 20 && (p.hungerHintT || 0) < performance.now()) {
      p.hungerHintT = performance.now() + 30000;
      fxPlayerMsg(p.index, '🍴 Du hast Hunger! Iss etwas: Eier 🥚, Milch 🥛, Äpfel 🍎 oder Brot 🍞.', 4000);
    }
  }
}

// ================= Kinderfreundlich: Käfige, böser Zauberer, Gewinnen =================
const cages = [];
let freed = 0;
let won = false;
let wizard = null;

function spawnCages() {
  for (const [x, z, type] of CAGE_SPOTS) {
    const root = makeCage();
    root.position.set(x, 0, z);
    scene.add(root);
    const bar = makeBar(2.6);
    drawBar(bar, 1);
    root.add(bar);
    const circle = { x, z, r: 1.4 };
    circles.push(circle);
    const a = makeAnimalEntity(type, x, z);
    Object.assign(a, { id: nextId++, heading: Math.random() * 6.28, wanderT: 0, wander: false, fleeT: 0, state: 'captive' });
    animals.push(a);
    cages.push({ kind: 'cage', id: nextId++, idx: cages.length, root, bar, hp: 3, maxHp: 3, dying: 0, circle, animal: a });
  }
}

function hitCage(c, p) {
  c.hp--;
  fxFloat('✨', '#b388ff', c.root.position);
  fxSfx('magic');
  drawBar(c.bar, c.hp / c.maxHp);
  if (c.hp > 0) return;
  c.dying = 1;
  c.bar.visible = false;
  circles.splice(circles.indexOf(c.circle), 1);
  freed++;
  c.animal.state = 'follow';
  c.animal.owner = p;
  fxFloat('Befreit! ❤', '#ff8ac8', c.root.position);
  fxSfx('poof');
  if (freed >= CAGE_SPOTS.length) win();
  else fxPlayerMsg(p.index, `Tier befreit! Noch ${CAGE_SPOTS.length - freed} gefangen. Bring es in deinen Stall.`, 3500);
}

function updateCages(dt) {
  for (const c of [...cages]) {
    if (!c.dying) continue;
    c.dying -= dt;
    if (c.dying <= 0) { scene.remove(c.root); cages.splice(cages.indexOf(c), 1); }
  }
}

function poseCage(c, dt) {
  if (!c.dying) return;
  c.root.rotation.y += dt * 8;
  c.root.scale.setScalar(Math.max(0.01, c.dying));
}

function makeWizardEntity() {
  const h = makeHuman({ shirt: 0x5e35b1, pants: 0x311b92, hair: 0xdddddd, weapons: ['orbwand'] });
  addWizardLook(h);
  h.root.position.set(WIZARD_POS.x, 0, WIZARD_POS.z);
  scene.add(h.root);
  return { h, root: h.root, wind: 0, castT: 3, laughT: 4, gone: 0, frogged: false };
}

function updateWizardLogic(dt) {
  const w = wizard;
  if (!w) return;
  if (w.gone) {
    w.gone -= dt;
    if (w.gone <= 0) { scene.remove(w.root); wizard = null; }
    return;
  }
  const t = nearestPlayer(w.root.position, 32);
  if (w.dizzy > 0) { w.dizzy -= dt; w.wind = 0; w.root.rotation.y += dt * 6; return; }
  if (!t) { w.wind = 0; return; }
  const tp = t.root.position, pos = w.root.position;
  const face = Math.atan2(tp.x - pos.x, tp.z - pos.z);
  w.root.rotation.y = face;
  const wall = lineBlocked(pos.x, pos.z, tp.x, tp.z);
  if (wall) { w.wind = 0; w.castT = Math.max(w.castT, 0.6); }   // durch Mauern kann er nicht zaubern
  else if (w.wind > 0) {
    w.wind -= dt;
    if (w.wind <= 0) {
      fxSfx('plop');
      shoot({ from: pos, heading: face, speed: 13, target: null, dmg: 8, kind: 'spell', owner: 'enemy' });
    }
  } else if ((w.castT -= dt) <= 0) {
    w.wind = 0.8;
    w.castT = 3.5;
    fxSfx('windup');
  }
  if ((w.laughT -= dt) <= 0) { w.laughT = 7; fxFloat('Hihihi! 🧙', '#d1a3ff', pos); }
}

function poseWizard(w, dt) {
  if (!w) return;
  if (w.gone) {
    if (!w.frogged) { w.frogged = true; spawnFrogAt(w.root.position); }
    w.root.rotation.y += dt * 12;
    w.root.scale.setScalar(Math.max(0.01, w.gone));
    return;
  }
  const armR = w.wind > 0 ? -0.3 - (1 - w.wind / 0.8) * 2.4 : -0.3;
  animateHuman(w.h, 0, false, armR, -0.3);
  w.h.weapon.rotation.x = -armR;
}

function win() {
  if (won) return;
  won = true;
  if (wizard) wizard.gone = 1;
  fxGlobalMsg('🎉 Gewonnen! Alle Tiere sind frei! Der Zauberer ist jetzt ein Frosch! 🎉', 8000);
  fxSfx('levelUp');
  for (const p of players) fxFloat('🎉 Juhu! 🎉', '#ffd54f', p.root.position);
  later(10, resetGame);
}

function spawnKidWorld() {
  freed = 0;
  won = false;
  spawnCages();
  if (wizard) scene.remove(wizard.root);
  wizard = makeWizardEntity();
  for (let i = 0; i < 24; i++) spawnAnimal();   // die Welt ist größer, also mehr Tiere
  spawnTools();
}

// ================= Kinderfreundlich: Rucksack, Ablade-Fläche und Werkstatt =================
// Holz, Steine, Seife und Sternenstaub sammeln. Auf der Ablade-Fläche vor der Burg fliegt alles in die Truhe.
// In der Werkstatt neben der Burg hat jedes Bauwerk eine eigene Fläche: draufstellen und es wird gebaut.
const MATERIALS = ['wood', 'stone', 'soap', 'star', 'grain', 'gold'];
const MAT_ICON = { wood: '🪵', stone: '🪨', soap: '🧼', star: '✨', grain: '🌾', gold: '💰' };
const MAT_NAME = { wood: 'Holz', stone: 'Stein', soap: 'Seife', star: 'Sternenstaub', grain: 'Getreide', gold: 'Gold' };
const PACK_SIZE = 10;
const store = { wood: 0, stone: 0, soap: 0, star: 0, grain: 0, gold: 0 };
const packCount = (p) => MATERIALS.reduce((n, m) => n + p.pack[m], 0);
const matText = (o) => MATERIALS.filter((m) => o[m] > 0).map((m) => `${MAT_ICON[m]}${o[m]}`).join(' ');
const inCastle = (pos) => Math.abs(pos.x - HOME.x) < 9.5 && pos.z > HOME.z - 9.5 && pos.z < HOME.z + 9.5;
const onPad = (pos, x, z, r = 2.1) => Math.abs(pos.x - x) < r && Math.abs(pos.z - z) < r;
// Bezahlt wird aus mehreren Lagern: Burglager und Festungslager. pools = Liste von Lagern in der Reihenfolge, in der genommen wird.
const have = (pools, m) => pools.reduce((n, o) => n + o[m], 0);
function lacking(pools, cost) {
  const miss = {};
  for (const [m, n] of Object.entries(cost)) if (have(pools, m) < n) miss[m] = n - have(pools, m);
  return miss;
}
const affords = (pools, cost) => !Object.keys(lacking(pools, cost)).length;
function spend(pools, cost) {
  for (const [m, n] of Object.entries(cost)) {
    let rest = n;
    for (const o of pools) { const k = Math.min(rest, o[m]); o[m] -= k; rest -= k; }
  }
}
// Werkstatt: erst Burglager, dann die Festungslager
const shopPools = () => [store, ...forts.map((f) => f.store)];
const dragonReady = () => solvedCount() >= PUZZLES.length && !!built.tower;

const UNLOAD = { x: 8, z: 62 };
const BUILDS = [
  { id: 'catapult', name: 'Katapult', icon: '🫧', px: -19, pz: 57, x: -7, z: 56, cost: { wood: 6, soap: 3, star: 2 },
    done: 'Das Seifenblasen-Katapult schießt jetzt Riesen-Seifenblasen auf die freche Burg!' },
  { id: 'fountain', name: 'Heilbrunnen', icon: '⛲', px: -13, pz: 57, x: -6, z: 74, cost: { stone: 5, soap: 1 },
    done: 'Am Heilbrunnen in der Burg bekommt ihr schnell wieder Energie.' },
  { id: 'garden', name: 'Apfelgarten', icon: '🌳', px: -19, pz: 63, x: -6, z: 86, cost: { wood: 3, stone: 2 },
    done: 'Im Apfelgarten in der Burg wachsen jetzt Äpfel für eure Tiere.' },
  { id: 'tower', name: 'Festturm', icon: '🏰', px: -13, pz: 63, x: HOME.x + TOWER_REL.x, z: HOME.z + TOWER_REL.z, cost: { stone: 6, wood: 2, star: 3 },
    done: 'Eure Burg ist jetzt die schönste im Land! Jeder bekommt ein Extra-Leben. Lauft die Treppe hoch auf die Burgmauer, dann die Wendeltreppe rauf bis ganz oben auf den Turm!' },
  // Werkzeuge: kann man bauen oder irgendwo in der Welt finden
  { id: 'axe', tool: true, name: 'Axt', icon: '🪓', px: -25, pz: 57, cost: { stone: 3 },
    done: 'Jetzt könnt ihr Bäume fällen: vor einen Baum stellen und zaubern. Holz gibt es nur noch vom Bäumefällen.' },
  { id: 'pickaxe', tool: true, name: 'Spitzhacke', icon: '⛏️', px: -25, pz: 63, cost: { wood: 4, stone: 4 },
    done: 'Die Berge sind aus Felsblöcken! Haut unten Block für Block Höhlen und Gänge hinein. In vier Bergen wartet tief drinnen ein Schatz!' },
  { id: 'harness', tool: true, name: 'Klettergurt', icon: '🧗', px: -25, pz: 75, cost: { wood: 3, gold: 3 },
    done: 'Mit dem Klettergurt kommt ihr auf jeden Berg! Lauft einfach gegen einen steilen Berg oder die Felsberge, dann klettert ihr hoch. Über die Kante lasst ihr euch am Seil wieder herunter. Hügel kann man auch ohne hochlaufen.' },
  { id: 'hook', tool: true, needBuilt: 'harness', name: 'Seilwinde', icon: '🪝', px: -19, pz: 75, cost: { wood: 3, stone: 2, gold: 4 },
    done: 'Die Seilwinde ist fertig! Wähl sie links in der Werkzeugleiste aus (oder Taste E). Dann zur Zauber-Taste: Der Haken fliegt zum nächsten Felsen, Berg, zur Burgmauer oder auf den Bergfried, und du ziehst dich hinüber. Oben kannst du auf die Schelme zaubern!' },
  { id: 'scythe', tool: true, name: 'Sense', icon: '🌾', px: -25, pz: 69, cost: { wood: 1, stone: 2 },
    done: 'Jetzt könnt ihr das reife Getreide hinter dem Stall mähen: ins Feld stellen und zaubern. Bringt das Getreide 🌾 in den Futtertrog im Stall!' },
  { id: 'basket', gear: true, needDragon: true, name: 'Drachenkorb', icon: '🧺', px: -13, pz: 69, cost: { wood: 6, grain: 2 },
    done: 'Die Drachen tragen jetzt einen Korb! Lande mit dem Drachen und lauf mit deinen Tieren zu ihm, dann hüpfen sie hinein (5 Hühner, 2 Kühe, 2 Wildschweine, 1 Reh). Flieg zu deiner Festung 🚩 oder zum Stall, dort hüpfen sie wieder heraus.' },
  // Boote: werden in der Bootswerft am großen See gebaut, eins nach dem anderen
  { id: 'raft', boat: true, name: 'Floß', icon: '🛶', px: 78, pz: 46, cost: { wood: 5 },
    done: 'Das Floß liegt am Steg der Bootswerft! Stell dich daneben und drück die Zauber-Taste zum Einsteigen. Es fährt gemütlich, aber nur auf ruhigem Wasser.' },
  { id: 'rowboat', boat: true, needBuilt: 'raft', name: 'Ruderboot', icon: '🚣', px: 78, pz: 52, cost: { wood: 8, stone: 3 },
    done: 'Das Ruderboot ist fertig! Es ist schneller als das Floß und kommt durch die hohen Wellen 🌊 bis zur Möweninsel.' },
  { id: 'ship', boat: true, needBuilt: 'rowboat', name: 'Segelschiff', icon: '⛵', px: 78, pz: 58, cost: { wood: 12, gold: 6, star: 3 },
    done: 'Das Segelschiff ist fertig! Es ist das schnellste Boot, hat eine Tröte 📯 und ist so stark, dass es sogar durch den Strudel 🌀 zur Schatzinsel kommt!' },
  // Im Hafen am Meer (das Ruderboot dort darf man einfach nehmen)
  { id: 'segler', boat: true, name: 'Segelschiff', icon: '⛵', px: -14, pz: 274, cost: { wood: 12, gold: 6, star: 3 },
    done: 'Im Hafen liegt jetzt ein Segelschiff! Es fährt weiter aufs Meer hinaus als das Ruderboot, bis zum Möwenfelsen.' },
  { id: 'dreimaster', boat: true, needBuilt: 'segler', name: 'Dreimaster', icon: '🏴‍☠️', px: -7, pz: 274, cost: { wood: 20, gold: 15, star: 6 },
    done: 'Der Dreimaster ist fertig! Das größte und schnellste Schiff von allen. Er trotzt sogar dem Sturm bis zur Pirateninsel, und mit der Wechsel-Taste schießt die Sternenkanone Feuerwerk! 🎆' },
  { id: 'bakery', name: 'Bäckerei', icon: '🍞', px: -19, pz: 69, x: BAKERY.x, z: BAKERY.z, cost: { wood: 4, stone: 4 },
    done: 'Hinter dem Getreidefeld steht jetzt eine Bäckerei! Die Mühle mahlt Getreide 🌾 aus dem Burglager zu Mehl, und der Ofen backt Brot 🍞. Brot macht richtig satt!' },
];
const TOOLS = ['axe', 'pickaxe', 'scythe'];
const built = {};

// Leuchtende Fläche auf dem Boden mit Bild und Schrift
function makePad(color) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  pad.rotation.x = -Math.PI / 2;   // lesbar, wenn man von der Burg aus kommt
  pad.position.y = 0.06;
  pad.userData = { cv, tex, color, key: '' };
  return pad;
}
function drawPad(pad, { icon, title, line, state }) {
  const key = [icon, title, line, state].join('|');
  if (pad.userData.key === key) return;
  pad.userData.key = key;
  const { cv, tex } = pad.userData;
  const ctx = cv.getContext('2d');
  const color = state === 'built' ? '#3ecf4a' : state === 'ready' ? '#ffd54f' : pad.userData.color;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = color + '55';
  ctx.strokeStyle = color;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 236, 30);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '96px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(icon, 128, 118);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 6;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.strokeText(title, 128, 172);
  ctx.fillText(title, 128, 172);
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.strokeText(line, 128, 216);
  ctx.fillText(line, 128, 216);
  tex.needsUpdate = true;
}

const flatLabel = (text) => {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#5d4037';
  ctx.beginPath();
  ctx.roundRect(4, 4, 504, 120, 20);
  ctx.fill();
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe082';
  ctx.fillText(text, 256, 86);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
};

// Werkstatt: Holzboden, Werkbank, Schild
const workshop = new THREE.Group();
{
  const wood = std(0x8a6a44);
  const floor = mesh(new THREE.BoxGeometry(19.5, 0.08, 25.5), std(0xa1824f), -18.5, 0.02, 65.75);   // hinten mehr Platz für den Klettergurt
  workshop.add(floor);
  workshop.add(mesh(new THREE.BoxGeometry(1, 0.9, 3), wood, -22.3, 0.45, 60));
  workshop.add(mesh(new THREE.BoxGeometry(0.5, 0.3, 0.7), std(0x777777), -22.3, 1.05, 59));
  for (const x of [-28, -9.5]) workshop.add(mesh(new THREE.BoxGeometry(0.2, 3.4, 0.2), wood, x, 1.7, 52.8));
  const sign = flatLabel('🔨 Werkstatt');
  sign.position.set(-18.75, 3.6, 52.8);
  workshop.add(sign, mesh(new THREE.BoxGeometry(18.7, 0.15, 0.2), wood, -18.75, 3.0, 52.8));
  scene.add(workshop);
}

// Ablade-Fläche mit Truhe
const unloadPad = makePad('#40c4ff');
unloadPad.position.set(UNLOAD.x, 0.06, UNLOAD.z);
drawPad(unloadPad, { icon: '🎒', title: 'Ausladen', line: '➜ Burglager', state: 'normal' });
const chest = new THREE.Group();
chest.add(mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), std(0x8d5a2b), 0, 0.4, 0));
chest.add(mesh(new THREE.BoxGeometry(1.45, 0.25, 0.95), std(0x6d4320), 0, 0.92, 0));
chest.add(mesh(new THREE.BoxGeometry(0.2, 0.25, 0.05), metal(0xd4af37), 0, 0.75, 0.47));
chest.position.set(UNLOAD.x, 0, UNLOAD.z + 2.8);
chest.rotation.y = Math.PI;
scene.add(unloadPad, chest);

// Futtertrog im Stall: wer mit Getreide im Rucksack auf die Fläche läuft, schüttet es in den Trog
const troughPad = makePad('#ffd54f');
troughPad.position.set(TROUGH_PAD.x, 0.07, TROUGH_PAD.z);
scene.add(troughPad);
const farm = { trough: 10, bakeT: 8, hintT: 0, hungryMsgT: 0 };
showTrough(farm.trough);

const sites = BUILDS.map((b) => {
  const pad = makePad('#ffffff');
  pad.position.set(b.px, 0.1, b.pz);
  scene.add(pad);
  return { b, pad, model: null, hintCd: 0 };
});
const updateSitesVisible = () => {
  const show = kid && started;
  workshop.visible = unloadPad.visible = chest.visible = troughPad.visible = show;
  sites.forEach((s) => (s.pad.visible = show));
};

function makeBuildModel(id) {
  const g = new THREE.Group();
  const wood = std(0x8a6a44), stoneM = std(0xa39e93), bubble = new THREE.MeshStandardMaterial({ color: 0xbfefff, transparent: true, opacity: 0.55, roughness: 0.1, emissive: 0x2a6f80 });
  if (id === 'catapult') {
    g.add(mesh(new THREE.BoxGeometry(2.6, 0.4, 3.4), wood, 0, 0.5, 0));
    for (const s of [-1, 1]) {
      const wheel = mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 14), std(0x5d4037), s * 1.4, 0.6, 0);
      wheel.rotation.z = Math.PI / 2;
      g.add(wheel, mesh(new THREE.BoxGeometry(0.2, 1.6, 0.2), wood, s * 0.9, 1.4, 0.6));
    }
    const arm = new THREE.Group();
    arm.position.set(0, 2.1, 0.6);
    arm.add(mesh(new THREE.BoxGeometry(0.25, 0.25, 3.4), wood, 0, 0, -1.4));
    arm.add(mesh(new THREE.SphereGeometry(0.7, 16, 12), bubble, 0, 0.6, -3));
    g.add(arm);
    g.userData.arm = arm;
    g.rotation.y = Math.PI;   // zeigt zur feindlichen Burg
  }
  if (id === 'fountain') {
    g.add(mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.6, 20), stoneM, 0, 0.3, 0));
    g.add(mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0x4fc3f7, emissive: 0x0277bd, emissiveIntensity: 0.6 }), 0, 0.58, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.4, 10), stoneM, 0, 1, 0));
    g.add(mesh(new THREE.SphereGeometry(0.35, 12, 10), new THREE.MeshStandardMaterial({ color: 0x81d4fa, emissive: 0x4fc3f7, emissiveIntensity: 1 }), 0, 1.8, 0));
    circles.push({ x: -6, z: 74, r: 1.6 });
  }
  if (id === 'garden') {
    for (const [x, z] of [[-1.3, -0.8], [1.3, -0.6], [0, 1.2]]) {
      g.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 7), std(0x5b3d26), x, 0.7, z));
      g.add(mesh(new THREE.SphereGeometry(0.9, 12, 10), std(0x3f8f3a), x, 1.9, z));
      for (let k = 0; k < 4; k++) g.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), std(0xd32f2f), x + Math.sin(k * 1.7) * 0.7, 1.7 + (k % 2) * 0.4, z + Math.cos(k * 1.7) * 0.7));
    }
  }
  if (id === 'bakery') {
    const m = makeBakeryModel();
    m.position.set(0, 0, 0);
    g.add(m);
    g.userData.sails = m.userData.sails;
    bakeryBlock.box = { x1: BAKERY.x - 2.6, x2: BAKERY.x + 2.6, z1: BAKERY.z - 2.1, z2: BAKERY.z + 2.1 };
    bakeryBlock.oven = { x: BAKERY.x - 3.4, z: BAKERY.z - 0.6, r: 1.1 };
    boxes.push(bakeryBlock.box);
    circles.push(bakeryBlock.oven);
  }
  if (id === 'tower') {
    // Mit Wendeltreppe außen herum und Plattform oben (siehe castlewalk.js)
    g.add(makeTowerModel());
    circles.push({ x: HOME.x + TOWER_REL.x, z: HOME.z + TOWER_REL.z, r: 1.5 });
    setTowerClimb(true);
  }
  return g;
}

function placeBuild(id) {
  const s = sites.find((x) => x.b.id === id);
  built[id] = true;
  if (s.b.boat) {
    boatBuilt(id);
    const d = boatDock(id);
    for (let k = 0; k < 8; k++) floatText(scene, '✨', '#ffd54f', { x: d.x + (Math.random() - 0.5) * 3, z: d.z + (Math.random() - 0.5) * 3 }, 1 + Math.random() * 2);
    return;
  }
  if (s.b.gear) {
    setDragonBasket(true);
    for (let k = 0; k < 6; k++) floatText(scene, '✨', '#ffd54f', { x: s.b.px + (Math.random() - 0.5) * 3, z: s.b.pz + (Math.random() - 0.5) * 3 }, 1 + Math.random() * 2);
    return;
  }
  if (s.b.tool) {
    // Werkzeug: kein Bauwerk, aber das Werkzeug in der Welt wird nicht mehr gebraucht
    for (const it of [...items]) if (it.type === id) { scene.remove(it.g); items.splice(items.indexOf(it), 1); }
    for (let k = 0; k < 6; k++) floatText(scene, '✨', '#ffd54f', { x: s.b.px + (Math.random() - 0.5) * 3, z: s.b.pz + (Math.random() - 0.5) * 3 }, 1 + Math.random() * 2);
    return;
  }
  s.model = makeBuildModel(id);
  s.model.position.set(s.b.x, 0, s.b.z);
  scene.add(s.model);
  for (let k = 0; k < 8; k++) floatText(scene, '✨', '#ffd54f', { x: s.b.x + (Math.random() - 0.5) * 3, z: s.b.z + (Math.random() - 0.5) * 3 }, 1 + Math.random() * 3);
}

function tryBuild(s, p) {
  const before = s.b.needBuilt && BUILDS.find((x) => x.id === s.b.needBuilt);
  if (before && !built[before.id]) {
    if (s.hintCd <= 0) { s.hintCd = 5; fxPlayerMsg(p.index, s.b.boat ? `${s.b.icon} Für das ${s.b.name} baut zuerst das ${before.name} ${before.icon}. Dann wird es immer krasser!` : `${s.b.icon} ${s.b.name}: Dafür braucht ihr zuerst ${before.icon} ${before.name}.`, 3500); }
    return;
  }
  if (s.b.needDragon && !dragonReady()) {
    if (s.hintCd <= 0) { s.hintCd = 5; fxPlayerMsg(p.index, `🐉 Den ${s.b.name} gibt es erst, wenn ihr einen Drachen habt: alle Dorfrätsel lösen und den Festturm bauen.`, 3500); }
    return;
  }
  const missing = lacking(shopPools(), s.b.cost);
  if (Object.keys(missing).length) {
    if (s.hintCd <= 0) {
      s.hintCd = 4;
      fxPlayerMsg(p.index, `Für ${s.b.name} fehlt im Lager noch: ${matText(missing)}`, 3000);
    }
    return;
  }
  spend(shopPools(), s.b.cost);
  placeBuild(s.b.id);
  emit(['b', s.b.id]);
  fxGlobalMsg(`${s.b.icon} ${s.b.name} gebaut! ${s.b.done}`, 5000);
  fxSfx('levelUp');
  if (s.b.id === 'tower') for (const q of players) q.lives = Math.min(5, q.lives + 1);
}

// Sachen fliegen in hohem Bogen aus dem Rucksack in die Truhe
const flyers = [];
function flyToChest(from, icons, to = null) {
  icons.forEach((icon, i) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d');
    ctx.font = '52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(icon, 32, 52);
    const tex = new THREE.CanvasTexture(cv);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    sp.scale.setScalar(0.8);
    sp.renderOrder = 12;
    sp.visible = false;
    scene.add(sp);
    flyers.push({ sp, t: -i * 0.08, sx: from.x, sz: from.z, to });
  });
  sfx.pickup();
}
function updateFlyers(dt) {
  for (const f of [...flyers]) {
    f.t += dt / 0.7;
    if (f.t < 0) continue;
    const t = Math.min(1, f.t);
    f.sp.visible = true;
    const ex = f.to ? f.to.x : chest.position.x, ez = f.to ? f.to.z : chest.position.z;
    f.sp.position.set(f.sx + (ex - f.sx) * t, 1.5 + Math.sin(t * Math.PI) * 3 - t * 0.5, f.sz + (ez - f.sz) * t);
    if (t >= 1) {
      scene.remove(f.sp);
      f.sp.material.map.dispose();
      flyers.splice(flyers.indexOf(f), 1);
      if (!f.to) chestBounce = 1;
    }
  }
}
let chestBounce = 0;

// Riesen-Seifenblasen fliegen vom Katapult in hohem Bogen zur feindlichen Burg
const bigBubbles = [];
const bigBubbleGeo = new THREE.SphereGeometry(1.4, 20, 14);
const bigBubbleMat = new THREE.MeshStandardMaterial({ color: 0xbfefff, transparent: true, opacity: 0.55, roughness: 0.05, emissive: 0x4fc3f7, emissiveIntensity: 0.4 });
function launchBubble(from, to, id = nextId++) {
  const m = new THREE.Mesh(bigBubbleGeo, bigBubbleMat);
  scene.add(m);
  const b = { id, m, sx: from.x, sz: from.z, ex: to.x, ez: to.z, t: 0, dur: 3.5 };
  bigBubbles.push(b);
  return b;
}
function moveBubble(b, dt) {
  b.t += dt / b.dur;
  const t = Math.min(1, b.t);
  b.m.position.set(b.sx + (b.ex - b.sx) * t, 3 + Math.sin(t * Math.PI) * 70, b.sz + (b.ez - b.sz) * t);
  b.m.rotation.y += dt;
}

let catapultT = 6;
function updateBuildLogic(dt) {
  // Auf die Ablade-Fläche laufen: alles fliegt in die Truhe
  for (const p of alivePlayers()) {
    if (!packCount(p) || !onPad(p.root.position, UNLOAD.x, UNLOAD.z)) continue;
    const icons = MATERIALS.flatMap((m) => Array(p.pack[m]).fill(MAT_ICON[m]));
    const text = matText(p.pack);
    for (const m of MATERIALS) { store[m] += p.pack[m]; p.pack[m] = 0; }
    flyToChest(p.root.position, icons);
    emit(['u', p.root.position.x, p.root.position.z, icons]);
    fxPlayerMsg(p.index, `Ab ins Burglager: ${text} 🏰`, 2500);
  }
  // Futtertrog: Getreide aus dem Rucksack in den Trog schütten
  for (const p of alivePlayers()) {
    if (!p.pack.grain || !onPad(p.root.position, TROUGH_PAD.x, TROUGH_PAD.z)) continue;
    const n = Math.min(p.pack.grain, TROUGH_MAX - farm.trough);
    if (n <= 0) {
      if ((p.troughHintT || 0) < performance.now()) {
        p.troughHintT = performance.now() + 5000;
        fxPlayerMsg(p.index, 'Der Futtertrog ist voll! Bring das restliche Getreide 🌾 ins Burglager, dann backt die Bäckerei Brot daraus.', 3500);
      }
      continue;
    }
    p.pack.grain -= n;
    farm.trough += n;
    showTrough(farm.trough);
    const icons = Array(n).fill('🌾');
    flyToChest(p.root.position, icons, TROUGH);
    emit(['ft', p.root.position.x, p.root.position.z, icons]);
    fxPlayerMsg(p.index, `🌾 ${n} Getreide in den Futtertrog! Jetzt haben eure Tiere ${farm.trough} Portionen Futter.`, 3000);
  }
  // Bäckerei: aus 2 Getreide im Burglager wird ein Brot
  if (built.bakery && (farm.bakeT -= dt) <= 0) {
    farm.bakeT = 12;
    const lying = items.filter((it) => it.type === 'bread' && Math.hypot(it.g.position.x - BREAD_SPOT.x, it.g.position.z - BREAD_SPOT.z) < 5).length;
    if (store.grain >= 2 && lying < 3) {
      store.grain -= 2;
      dropItem('bread', { x: BREAD_SPOT.x + (Math.random() - 0.5) * 3, z: BREAD_SPOT.z - Math.random() });
      fxFloat('🍞 Frisch gebacken!', '#ffcc80', { x: BAKERY.x, z: BAKERY.z - 2 });
    }
  }
  // Bootswerft und Boote: kurze Hinweise
  for (const p of alivePlayers()) {
    if (p.boat != null || (p.werftHintT || 0) > performance.now()) continue;
    const pos = p.root.position;
    if (pos.x > WERFT.x1 && pos.x < WERFT.x2 && pos.z > WERFT.z1 && pos.z < WERFT.z2 && !built.ship) {
      p.werftHintT = performance.now() + 45000;
      fxPlayerMsg(p.index, '⚓ Die Bootswerft! Stell dich auf eine Fläche: erst das Floß 🛶, dann das Ruderboot 🚣, dann das Segelschiff ⛵. Bezahlt wird aus dem Burglager. Was noch fehlt, steht im Rucksack 🎒.', 6000);
    } else if (pos.x > HARBOR.x1 && pos.x < HARBOR.x2 && pos.z > HARBOR.z1 && !built.dreimaster) {
      p.werftHintT = performance.now() + 45000;
      fxPlayerMsg(p.index, '⚓ Der Hafen! Das grüne Ruderboot am Steg dürft ihr einfach nehmen. Segelschiff ⛵ und Dreimaster 🏴‍☠️ baut ihr hier auf den Flächen. Je weiter ihr aufs Meer fahrt, desto höher werden die Wellen!', 7000);
    } else if (boatNear(pos, 1.6)) {
      p.werftHintT = performance.now() + 25000;
      fxPlayerMsg(p.index, `⚓ Drück ${talkKey()}, dann steigst du ins Boot!`, 3500);
    }
  }
  // Werkstatt: auf eine Fläche stellen
  for (const s of sites) {
    s.hintCd -= dt;
    if (built[s.b.id]) continue;
    const p = alivePlayers().find((q) => onPad(q.root.position, s.b.px, s.b.pz));
    if (p) tryBuild(s, p);
  }
  // Heilbrunnen
  if (built.fountain) {
    for (const p of alivePlayers()) if (Math.hypot(p.root.position.x + 6, p.root.position.z - 74) < 4.5) p.hp = Math.min(100, p.hp + 8 * dt);
  }
  // Apfelgarten
  if (built.garden && (garden.t -= dt) <= 0) {
    garden.t = 10;
    if (items.filter((it) => it.type === 'apple' && Math.hypot(it.g.position.x + 6, it.g.position.z - 86) < 5).length < 4) {
      dropItem('apple', { x: -6 + (Math.random() - 0.5) * 4, z: 83.5 });
    }
  }
  // Katapult
  if (built.catapult && (catapultT -= dt) <= 0) {
    catapultT = 10;
    const foes = enemies.filter((e) => !e.dying);
    if (foes.length) {
      const e = foes[Math.floor(Math.random() * foes.length)];
      const b = launchBubble({ x: -7, z: 54 }, { x: e.root.position.x, z: e.root.position.z });
      fxSfx('bubble');
      catapultSwing = 1;
      emit(['k']);
      b.onLand = () => {
        fxSfx('poof');
        for (const f of enemies) {
          if (!f.dying && Math.hypot(f.root.position.x - b.ex, f.root.position.z - b.ez) < 7) hitCreature(f, players[0], 15, 0, 0);
        }
      };
    }
  }
  for (const b of [...bigBubbles]) {
    moveBubble(b, dt);
    if (b.t >= 1) { b.onLand?.(); scene.remove(b.m); bigBubbles.splice(bigBubbles.indexOf(b), 1); }
  }
}
const garden = { t: 5 };
const bakeryBlock = { box: null, oven: null };

let catapultSwing = 0;
let padPulse = 0;
function poseBuilds(dt) {
  const arm = sites[0].model?.userData.arm;
  if (arm) {
    catapultSwing = Math.max(0, catapultSwing - dt * 2);
    arm.rotation.x = -Math.sin(catapultSwing * Math.PI) * 1.2;
  }
  const sails = sites.find((x) => x.b.id === 'bakery').model?.userData.sails;
  if (sails) sails.rotation.z -= dt * 0.8;
  drawPad(troughPad, { icon: '🌾', title: 'Futtertrog', line: `${farm.trough} / ${TROUGH_MAX}`, state: farm.trough < 3 ? 'normal' : 'built' });
  updateFlyers(dt);
  chestBounce = Math.max(0, chestBounce - dt * 4);
  chest.scale.setScalar(1 + Math.sin(chestBounce * Math.PI) * 0.15);
  // Flächen leuchten: gelb = genug im Lager, grün = schon gebaut
  padPulse += dt;
  unloadPad.material.opacity = 0.75 + Math.sin(padPulse * 3) * 0.25;
  for (const s of sites) {
    const before = s.b.needBuilt && !built[s.b.needBuilt] ? BUILDS.find((x) => x.id === s.b.needBuilt) : null;
    const locked = (s.b.needDragon && !dragonReady()) || !!before;
    const ready = !locked && affords(shopPools(), s.b.cost);
    const state = built[s.b.id] ? 'built' : ready ? 'ready' : 'normal';
    drawPad(s.pad, { icon: s.b.icon, title: s.b.name, line: state === 'built' ? (s.b.tool || s.b.gear || s.b.boat ? '✔ habt ihr' : '✔ gebaut') : before ? `erst ${before.icon}` : locked ? 'erst 🐉' : matText(s.b.cost), state });
    s.pad.material.opacity = state === 'ready' ? 0.75 + Math.sin(padPulse * 5) * 0.25 : 1;
  }
  const bar = $('store');
  if (bar) {
    bar.hidden = !(kid && started);
    const own = forts.filter((f) => players[f.i] && visible(f.i)).map((f) => `🚩 ${mode === 'local' ? players[f.i].name + ' ' : 'Festung '}${fortFill(f)}/${fortCap(f)}`);
    const t = `🏰 Burglager: ${MATERIALS.map((m) => `${MAT_ICON[m]} ${store[m]}`).join('  ')}${own.length ? '   ·   ' + own.join('  ') : ''}`;
    if (bar.textContent !== t) bar.textContent = t;
  }
}

function resetBuilds() {
  for (const m of MATERIALS) store[m] = 0;
  for (const s of sites) {
    if (s.model) { scene.remove(s.model); s.model = null; }
    built[s.b.id] = false;
  }
  for (const c of [...circles]) if ((c.x === -6 && c.z === 74) || (c.x === HOME.x + TOWER_REL.x && c.z === HOME.z + TOWER_REL.z)) circles.splice(circles.indexOf(c), 1);
  setTowerClimb(false);
  setDragonBasket(false);
  resetBoats(players);
  resetFarIslands();
  if (bakeryBlock.box) { boxes.splice(boxes.indexOf(bakeryBlock.box), 1); circles.splice(circles.indexOf(bakeryBlock.oven), 1); bakeryBlock.box = bakeryBlock.oven = null; }
  for (const b of bigBubbles) scene.remove(b.m);
  bigBubbles.length = 0;
  updateSitesVisible();
}

// ================= Kinderfreundlich: Werkzeuge, Bäume fällen, Höhlen und Schätze =================
// Mit der Axt 🪓 fällt man Bäume (nur so gibt es Holz), mit der Spitzhacke ⛏️ haut man Höhlen in die Berge.
// Beide Werkzeuge liegen irgendwo in der Welt oder werden in der Werkstatt gebaut. Sie gehören allen Spielern.
const TOOL_SPOTS = { axe: { x: -33, z: 84 }, pickaxe: { x: 64, z: 24 }, scythe: { x: 53, z: 72 } };
const TREE_HITS = 3, REGROW = 150;

function freeNear(x, z) {
  for (let r = 0; r < 12; r += 0.75) {
    for (let a = 0; a < 6.28; a += 0.5) {
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (!blockedSpot(px, pz, 1.2)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

function gotTool(id, p, found) {
  const b = BUILDS.find((x) => x.id === id);
  placeBuild(id);
  emit(['b', id]);
  fxGlobalMsg(`${b.icon} ${b.name} ${found ? 'gefunden' : 'gebaut'}! ${b.done}`, 6000);
  fxSfx('levelUp');
}

function spawnTools() {
  for (const id of TOOLS) {
    if (built[id] || items.some((it) => it.type === id)) continue;
    dropItem(id, freeNear(TOOL_SPOTS[id].x, TOOL_SPOTS[id].z));
  }
}

// ---------- Bäume ----------
const fallen = new Map();   // Baum-Nummer -> { t, dir, stump }
const fallers = [];
const stumpGeo = new THREE.CylinderGeometry(0.3, 0.4, 0.4, 8);
const stumpMat = std(0x6b4a30);
const stumpTop = std(0xd7b88a);
const fallTrunk = std(0x5b3d26), fallPine = std(0x2f6b2a, { flatShading: true }), fallOak = std(0x3f8f3a, { flatShading: true });

function nearestTree(pos, maxD) {
  let best = -1, bestD = maxD;
  TREES.forEach((t, i) => {
    if (fallen.has(i) || t.inRock) return;
    const d = Math.hypot(t.x - pos.x, t.z - pos.z) - t.circle.r;
    if (d < bestD) { best = i; bestD = d; }
  });
  return best;
}

function fellTreeVisual(i, dir) {
  const t = TREES[i];
  setTreeVisible(t, false);
  const stump = new THREE.Group();
  stump.add(mesh(stumpGeo, stumpMat, 0, 0.2, 0), mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 8), stumpTop, 0, 0.41, 0));
  stump.position.set(t.x, 0, t.z);
  stump.scale.setScalar(t.s);
  scene.add(stump);
  // Ein Baum zum Umfallen, der danach im Boden verschwindet
  const outer = new THREE.Group(), inner = new THREE.Group();
  outer.position.set(t.x, 0.35 * t.s, t.z);
  outer.rotation.y = dir;
  outer.add(inner);
  inner.add(mesh(new THREE.CylinderGeometry(0.22, 0.32, 3, 7), fallTrunk, 0, 1.5, 0));
  if (t.leafy) inner.add(mesh(new THREE.IcosahedronGeometry(2, 1), fallOak, 0, 3.9, 0));
  else for (const [r, h, y] of [[2.1, 3, 2.7], [1.6, 2.6, 4.1], [1, 2.2, 5.3]]) inner.add(mesh(new THREE.ConeGeometry(r, h, 9), fallPine, 0, y, 0));
  inner.scale.setScalar(t.s);
  scene.add(outer);
  fallers.push({ outer, inner, t: 0 });
  fallen.set(i, { t: 0, dir, stump });
}

function regrowTree(i) {
  const f = fallen.get(i);
  if (!f) return;
  scene.remove(f.stump);
  fallen.delete(i);
  setTreeVisible(TREES[i], true);
}

function updateFallers(dt) {
  for (const f of [...fallers]) {
    f.t += dt;
    f.inner.rotation.x = Math.min(Math.PI / 2 - 0.08, f.t * f.t * 2.2);
    if (f.t > 1.8) f.outer.position.y -= dt * 2;
    if (f.t > 3) { scene.remove(f.outer); fallers.splice(fallers.indexOf(f), 1); }
  }
}

function chopTree(p, i) {
  const t = TREES[i];
  t.hits = (t.hits || 0) + 1;
  fxFloat(t.hits < TREE_HITS ? '🪓 Tock!' : '🌲 Baum fällt!', '#ffe0b2', { x: t.x, z: t.z });
  fxSfx('chop');
  if (t.hits < TREE_HITS) return;
  t.hits = 0;
  const pos = p.root.position;
  const dir = Math.atan2(t.x - pos.x, t.z - pos.z);
  fellTreeVisual(i, dir);
  later(1.1, () => {
    fxSfx('plop');
    for (const k of [2, 3.6]) dropItem('wood', { x: t.x + Math.sin(dir) * k * t.s, z: t.z + Math.cos(dir) * k * t.s });
  });
}

function updateTrees(dt) {
  for (const [i, f] of fallen) {
    f.t += dt;
    const t = TREES[i];
    if (f.t > REGROW && !players.some((p) => Math.hypot(p.root.position.x - t.x, p.root.position.z - t.z) < 3)) regrowTree(i);
  }
}

// ---------- Berge aus Felsblöcken, Höhlen und Schätze ----------
// Alle Berge bestehen aus Felsblöcken. Mit der Spitzhacke haut man unten Block für Block heraus,
// der Berg darüber bleibt stehen: So gräbt man richtige Höhlen und Gänge. In vier Bergen ist tief drinnen eine Schatztruhe.
const CAVE_PICKS = [[0, 1], [7, 1], [3, 1], [10, -1]];   // [welcher Berg, Seite: 1 = zu eurer Burg, -1 = zur roten Burg]
const CAVES = [];   // ein Eintrag pro Schatz-Berg; state: 0 = Schatz versteckt, 1 = Truhe freigelegt, 2 = geplündert
const CELL_HITS = 2;
let treasures = 0, rockVer = 0;
const chestWood = std(0x8d5a2b), chestGold = new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0xffa000, emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.3 });
const GEM_COLORS = [0x40c4ff, 0xff4081, 0x69f0ae, 0xffd740, 0xb388ff];

MOUNTAINS.forEach((m, mi) => buildMountain(scene, m, 1000 + mi * 7919));
setGrassHoles(MASSIFS.map((M) => M.hole));

CAVE_PICKS.forEach(([mi, side]) => {
  const M = MASSIFS[mi];
  if (!M) return;
  // Der Schatz liegt etwa 9 Meter tief im Berg, auf der Seite zu den Spielern
  const t = cellInside(M, 0, side, 9);
  t.ore = false;
  M.treasure = t;
  // Schatztruhe mit Edelsteinen, erst zu sehen, wenn ihr Block weggehauen ist
  const open = new THREE.Group();
  const chest = new THREE.Group();
  chest.add(mesh(new THREE.BoxGeometry(1.1, 0.6, 0.7), chestWood, 0, 0.3, 0));
  const lid = new THREE.Group();
  lid.position.set(0, 0.6, -0.35);
  lid.add(mesh(new THREE.BoxGeometry(1.15, 0.2, 0.75), chestWood, 0, 0.1, 0.375));
  lid.add(mesh(new THREE.BoxGeometry(0.18, 0.2, 0.05), chestGold, 0, 0.0, 0.76));
  chest.add(lid, mesh(new THREE.BoxGeometry(1.14, 0.08, 0.72), chestGold, 0, 0.45, 0));
  const gems = new THREE.Group();
  GEM_COLORS.forEach((col, k) => {
    const a = (k / GEM_COLORS.length) * Math.PI * 2;
    gems.add(mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.2 }), Math.sin(a) * 0.75, 0.2, Math.cos(a) * 0.6));
  });
  open.add(chest, gems);
  open.position.set(t.x, 0, t.z);
  open.rotation.y = side > 0 ? 0 : Math.PI;
  open.visible = false;
  scene.add(open);
  const c = { M, open, lid, gems, side, state: 0, hintT: 0, t: 0 };
  M.cave = c;
  CAVES.push(c);
});

// Fackellicht: in einer Höhle leuchtet um jeden Spieler ein warmes Licht, damit man etwas sieht
const torches = [0, 1].map(() => {
  const l = new THREE.PointLight(0xffb060, 0, 11, 1.2);
  scene.add(l);
  return l;
});

function setCaveState(c, state) {
  c.state = state;
  c.open.visible = state > 0;
  c.gems.visible = state === 1;
  c.lid.rotation.x = state === 2 ? -1.9 : 0;
  c.t = 0;
}
const updateCavesVisible = () => {};

// Welcher Felsblock ist direkt vor dem Spieler?
function blockAhead(p) {
  const pos = p.root.position;
  for (const M of MASSIFS) {
    if (Math.hypot(pos.x - M.m.x, pos.z - M.m.z) > M.radius + 3) continue;
    for (const d of [0.9, 1.4, 2.0, 2.6]) {
      for (const da of [0, 0.35, -0.35]) {
        const a = p.heading + da;
        const cell = cellAt(M, pos.x + Math.sin(a) * d, pos.z + Math.cos(a) * d);
        if (cell) return { M, cell };
      }
    }
  }
  return null;
}

const nearMountain = (pos, r) => MASSIFS.find((M) => Math.hypot(pos.x - M.m.x, pos.z - M.m.z) < M.radius + r);

function digBlock(p, M, cell) {
  cell.hits++;
  fxSfx('clink');
  const mi = MASSIFS.indexOf(M);
  if (cell.hits < CELL_HITS) {
    fxFloat('⛏️ Klonk!', '#e0e0e0', cell);
    crackCell(M, cell);
    emit(['rk', mi, cell.idx]);
    return;
  }
  digOut(M, cell);
  fxSfx('poof');
  if (cell.ore) {
    fxFloat('✨ Kristalle!', '#b388ff', cell);
    dropItem('star', { x: cell.x, z: cell.z });
  } else if ((M.dug % 2) === 1) dropItem('stone', { x: cell.x, z: cell.z });
  const c = M.cave;
  if (c && cell === M.treasure) {
    fxPlayerMsg(p.index, '💎 Da ist eine Schatztruhe im Berg! Lauf hin!', 4000);
  } else if (c && c.state === 0 && neighbours(M, cell).includes(M.treasure)) {
    fxPlayerMsg(p.index, '✨ Hier glitzert es ganz in der Nähe … weitergraben!', 3000);
  } else if (M.dug === 1) {
    fxPlayerMsg(p.index, c && c.state === 0
      ? '⛏️ Super! Grabt weiter Block für Block in den Berg hinein. In diesem Berg ist tief drinnen ein Schatz versteckt!'
      : '⛏️ Super! Grabt weiter Block für Block, der Berg darüber bleibt stehen. So entsteht eine richtige Höhle.', 5000);
  }
}

function digOut(M, cell) {
  setCellSolid(M, cell, false);
  rockVer++;
  if (M.cave && cell === M.treasure && M.cave.state === 0) setCaveState(M.cave, 1);
}

function lootCave(p, c) {
  setCaveState(c, 2);
  treasures++;
  fxSfx('levelUp');
  fxFloat('💎 Schatz! 💎', '#ffd54f', c.M.treasure);
  const t = c.M.treasure;
  for (const [type, dx] of [['star', -0.6], ['star', 0.6], ['life', 0], ['stone', -0.9], ['stone', 0.9]]) dropItem(type, { x: t.x + dx, z: t.z + c.side * 0.7 });
  if (treasures >= CAVES.length) fxGlobalMsg('👑 Alle Schätze gefunden! Ihr seid echte Schatzsucher! 👑', 6000);
  else fxPlayerMsg(p.index, `💎 Schatz gefunden! Noch ${CAVES.length - treasures} Schätze sind in anderen Bergen versteckt.`, 4500);
}

let mountainHintT = 0;
function updateCaves(dt) {
  if (!kid) return;
  for (const c of CAVES) {
    if (c.state !== 1) continue;
    const t = c.M.treasure;
    const p = alivePlayers().find((q) => Math.hypot(q.root.position.x - t.x, q.root.position.z - t.z) < 1.9);
    if (p && c.t > 1) lootCave(p, c);
  }
  if ((mountainHintT -= dt) > 0 || built.pickaxe) return;
  const p = alivePlayers().find((q) => nearMountain(q.root.position, 2.5));
  if (!p) return;
  mountainHintT = 20;
  fxPlayerMsg(p.index, '⛰️ Die Berge sind aus Felsblöcken! Mit einer Spitzhacke ⛏️ könnt ihr Höhlen hineinhauen. Baut sie in der Werkstatt oder sucht sie beim Teich.', 4500);
}

function poseCaves(dt) {
  players.forEach((p, i) => {
    const l = torches[i];
    if (!l) return;
    const pos = p.root.position;
    const want = !p.out && underRock(pos.x, pos.z) ? 9 : 0;
    l.intensity += (want - l.intensity) * Math.min(1, dt * 4);
    l.position.set(pos.x, 2.1, pos.z);
  });
  for (const c of CAVES) {
    c.t += dt;
    if (c.state !== 1) continue;
    c.gems.children.forEach((gm, k) => { gm.rotation.y += dt * 2; gm.position.y = 0.25 + Math.sin(c.t * 3 + k) * 0.08; });
  }
}

// ================= Werkzeugauswahl =================
// 🪄 Auto: zaubern, Axt und Spitzhacke kommen von selbst, wenn man vor Baum oder Fels steht.
// Sonst nimmt man ein Werkzeug bewusst in die Hand: Axt, Spitzhacke, Sense, Klettergurt oder Seilwinde.
const TOOL_INFO = {
  auto: { icon: '🪄', name: 'Zaubern (Werkzeug von selbst)' },
  axe: { icon: '🪓', name: 'Axt' },
  pickaxe: { icon: '⛏️', name: 'Spitzhacke' },
  scythe: { icon: '🌾', name: 'Sense' },
  harness: { icon: '🧗', name: 'Klettergurt' },
  hook: { icon: '🪝', name: 'Seilwinde' },
};
const HELD = { axe: true, pickaxe: true, scythe: true, hook: true };   // diese hat man in der Hand
const toolList = () => Object.keys(TOOL_INFO).filter((t) => t === 'auto' || built[t]);
// Klettern: 0 = nicht, 1 = automatisch (nicht von Mauern und Treppen herunter), 2 = Klettergurt oder Seilwinde gewählt
const climbMode = (p) => (!built.harness ? 0 : p.tool === 'harness' || p.tool === 'hook' ? 2 : built[p.tool] ? 0 : 1);

function pickTool(p, want) {
  const list = toolList();
  let cur = list.includes(p.tool) ? p.tool : 'auto';
  if (want === '+' || want === '-') cur = list[(list.indexOf(cur) + (want === '+' ? 1 : list.length - 1)) % list.length];
  else if (list.includes(want)) cur = want;
  else return;
  if (cur === p.tool) return;
  p.tool = cur;
  const tips = {
    auto: 'Zauberstab! Axt und Spitzhacke nimmst du automatisch, wenn du vor einem Baum oder Felsen stehst.',
    axe: 'Axt in der Hand: vor einen Baum stellen und zuschlagen.',
    pickaxe: 'Spitzhacke in der Hand: vor einen Felsberg stellen und Blöcke heraushauen.',
    scythe: 'Sense in der Hand: ins reife Getreide stellen und mähen.',
    harness: 'Klettergurt! Lauf gegen Felsen und Berge, dann kletterst du hoch. Über jede Kante, auch von Mauer und Turm, lässt du dich am Seil herunter.',
    hook: 'Seilwinde! Zauber-Taste drücken: Der Haken fliegt nach vorne zum nächsten Felsen, Berg oder zur Burgmauer, und du ziehst dich hinüber.',
  };
  fxPlayerMsg(p.index, `${TOOL_INFO[cur].icon} ${tips[cur]}`, 3500);
}

// Werkzeugleiste am linken Rand (anklickbar, auch auf dem Smartboard)
function drawToolbar(p) {
  const bar = $('tools' + p.index);
  if (!bar) return;
  const list = kid && p.riding == null && p.boat == null ? toolList() : [];
  const key = list.join(',') + '|' + p.tool + '|' + (isTouch ? 1 : 0) + '|' + visible(p.index);
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  bar.innerHTML = '';
  bar.style.display = list.length > 1 && visible(p.index) ? 'flex' : 'none';
  list.forEach((t, n) => {
    const b = document.createElement('button');
    b.className = 'toolbtn' + (t === (list.includes(p.tool) ? p.tool : 'auto') ? ' on' : '');
    b.title = TOOL_INFO[t].name;
    b.innerHTML = `${TOOL_INFO[t].icon}${p.keymap.pick?.[n] && !isTouch ? `<small>${n + 1}</small>` : ''}`;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      initAudio();
      p.toolReq = t;
    });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    bar.appendChild(b);
  });
}

// ================= Seilwinde =================
// Der Haken fliegt in Blickrichtung bis zum ersten Felsen, Berg, Mauer oder Turm, der höher ist als der Boden davor.
// Dann zieht einen das Seil hinüber und man steht oben drauf (auch auf der feindlichen Burg).
const HOOK_RANGE = 50;
function hookTarget(p) {
  const pos = p.root.position, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const y0 = pos.y;
  let own = Math.abs(topAt(pos.x, pos.z).h - y0) < 0.4 && y0 > 0.5;   // erst über den eigenen Fels/die eigene Mauer hinaus
  let low = y0;
  for (let d = 1.2; d <= HOOK_RANGE; d += 0.6) {
    const x = pos.x + fx * d, z = pos.z + fz * d;
    if (farDist(x, z) > 2 && coastDist(x, z) > -2) { low = Math.min(low, 0); continue; }   // übers Wasser darf das Seil
    const t = topAt(x, z);
    if (own) { if (Math.abs(t.h - y0) < 1.3) continue; own = false; }
    low = Math.min(low, t.h);
    if (t.h >= low + 2.5 && t.h >= y0 - 10 && t.h > 2) {
      // ein Stück weiter auf die Fläche, wenn dort noch gleich hoch
      let ex = x, ez = z;
      for (let k = 1; k <= 3; k++) {
        const x2 = x + fx * 0.4 * k, z2 = z + fz * 0.4 * k;
        if (Math.abs(topAt(x2, z2).h - t.h) < 0.3) { ex = x2; ez = z2; } else break;
      }
      return { x: ex, y: topAt(ex, ez).h, z: ez, d };
    }
  }
  return null;
}
function fireHook(p) {
  p.cooldown = 0.6;
  p.attackDur = p.attackT = 0.3;
  p.justAttacked = true;
  const tg = hookTarget(p);
  if (!tg) {
    fxSfx('plop');
    if ((p.hookHintT || 0) < performance.now()) {
      p.hookHintT = performance.now() + 6000;
      fxPlayerMsg(p.index, `🪝 Hier findet der Haken nichts zum Festhalten. Dreh dich zu einem Felsen, Berg, einer Burgmauer oder einem Turm (höchstens ${HOOK_RANGE} Schritte weit).`, 4000);
    }
    return;
  }
  const pos = p.root.position;
  const dist = Math.hypot(tg.x - pos.x, tg.y - pos.y, tg.z - pos.z);
  p.zip = { sx: pos.x, sy: pos.y, sz: pos.z, ex: tg.x, ey: tg.y, ez: tg.z, t: 0, fly: dist / 70, dur: 0.25 + dist / 20 };
  p.root.userData.cling = false;
  fxSfx('magic');
}
// Am Seil hinüber (gibt true zurück, solange man unterwegs ist)
function zipStep(p, dt) {
  const z = p.zip;
  if (!z) return false;
  z.t += dt;
  const pos = p.root.position;
  if (z.t >= z.fly) {
    const k = Math.min(1, (z.t - z.fly) / z.dur), e = k * k * (3 - 2 * k);
    pos.set(z.sx + (z.ex - z.sx) * e, z.sy + (z.ey - z.sy) * e + Math.sin(k * Math.PI) * 1.2, z.sz + (z.ez - z.sz) * e);
    p.moving = 0;
    if (k >= 1) { pos.set(z.ex, z.ey, z.ez); p.zip = null; fxSfx('plop'); }
  }
  p.heading = Math.atan2(z.ex - z.sx, z.ez - z.sz);
  return true;
}
// Das Seil sieht man auf jedem Gerät (der Mitspieler bekommt den Ankerpunkt mitgeschickt)
function makeRope() {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2), std(0xd7c49a));
  m.visible = false;
  scene.add(m);
  return m;
}
const ropeFrom = new THREE.Vector3(), ropeTo = new THREE.Vector3();
function poseRope(p) {
  const z = p.zip;
  if (!z || !p.rope) { if (p.rope) p.rope.visible = false; return; }
  ropeFrom.copy(p.root.position).setY(p.root.position.y + 1.5);
  ropeTo.set(z.ex, z.ey + 0.3, z.ez);
  if (z.t !== undefined && z.t < z.fly) ropeTo.lerpVectors(ropeFrom, ropeTo, z.t / z.fly);   // der Haken fliegt noch
  const len = ropeFrom.distanceTo(ropeTo);
  p.rope.visible = len > 0.3;
  p.rope.position.copy(ropeFrom);
  p.rope.lookAt(ropeTo);
  p.rope.scale.set(1, 1, len);
}

// Zaubern-Knopf in der Nähe von Baum oder Felsen: Werkzeug benutzen statt zaubern.
// Mit 🪄 (auto) sucht das Spiel das Werkzeug selbst aus. Hat man bewusst Axt, Spitzhacke oder Sense gewählt,
// wird nur dieses Werkzeug benutzt. Mit Klettergurt oder Seilwinde wird nie gehackt oder gefällt.
function useTool(p) {
  const pos = p.root.position;
  const foe = autoTarget(p, 6, 1.4);
  if (foe && foe.kind !== 'cage') return false;   // Schelme gehen vor
  const sel = built[p.tool] ? p.tool : 'auto';
  if (sel === 'harness' || sel === 'hook') return false;
  if (sel === 'auto' && (p.climbing || (pos.y > 1.5 && rockTop(pos.x, pos.z) !== null))) return false;   // beim Klettern nicht aus Versehen hacken
  const only = sel === 'auto' ? null : sel;
  const swing = (tool, x, z) => {
    p.toolShow = tool;
    p.toolT = 0.45;
    p.cooldown = 0.45;
    p.attackDur = p.attackT = 0.4;
    p.justAttacked = true;
    p.face = Math.atan2(x - pos.x, z - pos.z);
    p.faceT = 0.6;
  };
  // Sense: alles reife Getreide rund um den Spieler abmähen
  if ((!only || only === 'scythe') && inField(pos.x, pos.z, 1.5)) {
    const ripe = ripeNear(pos.x, pos.z, 2.6);
    if (ripe.length && built.scythe) {
      swing('scythe', ripe[0].x, ripe[0].z);
      mowGrain(p, ripe);
      return true;
    }
    if (ripe.length && (p.scytheHintT || 0) < performance.now()) {
      p.scytheHintT = performance.now() + 10000;
      fxPlayerMsg(p.index, '🌾 Zum Getreidemähen braucht ihr eine Sense! Sie liegt hinten am Feld, oder baut sie in der Werkstatt.', 4500);
    }
    if (!ripe.length && built.scythe && (p.scytheHintT || 0) < performance.now()) {
      p.scytheHintT = performance.now() + 6000;
      fxPlayerMsg(p.index, 'Hier ist das Getreide noch nicht reif. Es wächst wieder nach, bis es golden ist.', 3000);
    }
  }
  // Bewusst gewähltes Werkzeug, aber hier gibt es nichts dafür: trotzdem ausholen (und nicht zaubern)
  const empty = () => {
    if (!only) return false;
    swing(only, pos.x + Math.sin(p.heading), pos.z + Math.cos(p.heading));
    if ((p.emptyHintT || 0) < performance.now()) {
      p.emptyHintT = performance.now() + 8000;
      const what = { axe: 'Stell dich vor einen Baum, dann fällst du ihn mit der Axt.', pickaxe: 'Stell dich vor einen Felsberg, dann haust du mit der Spitzhacke Blöcke heraus.', scythe: 'Stell dich ins reife Getreide, dann mähst du es mit der Sense.' }[only];
      fxPlayerMsg(p.index, `${what} Zum Zaubern wähl 🪄 aus (Taste E oder 1).`, 4000);
    }
    return true;
  };
  if (only === 'scythe') return empty();
  const hit = (!only || only === 'pickaxe') && blockAhead(p);
  if (hit) {
    if (built.pickaxe) { swing('pickaxe', hit.cell.x, hit.cell.z); digBlock(p, hit.M, hit.cell); return true; }
    return false;
  }
  if (only === 'pickaxe') return empty();
  const i = nearestTree(pos, 1.6);
  if (i < 0) return empty();
  const t = TREES[i];
  const ang = Math.abs(angleDiff(Math.atan2(t.x - pos.x, t.z - pos.z), p.heading));
  if (ang > 1.3) return empty();
  if (built.axe) { swing('axe', t.x, t.z); chopTree(p, i); return true; }
  if ((p.axeHintT || 0) < performance.now()) {
    p.axeHintT = performance.now() + 12000;
    fxPlayerMsg(p.index, '🪵 Holz gibt es nur vom Bäumefällen. Dafür braucht ihr eine Axt 🪓: Sie liegt im Wald links neben eurer Burg, oder baut sie in der Werkstatt.', 4500);
  }
  return false;
}

// ================= Die Welt wächst: Nebelwand, Gebiete, Reisesteine, Weltkarte =================
// Am Anfang ist nur das Burgland offen. Mit jedem Abenteuer (Tier befreit, Schatz, Bauwerk, Dorfrätsel,
// Festung ausgebaut) rückt der Nebel weiter weg, bis die ganze Welt offen ist. Auf jedem Reisestein
// öffnet sich die Weltkarte: dort kann man in jedes offene Gebiet reisen.
const worldState = { level: WORLD_LEVELS.length - 1, bigFound: {} };
const adventures = () => freed + treasures + islandsLooted() + solvedCount() + Object.keys(built).filter((k) => built[k]).length + forts.filter((f) => f.level > 1).length;
const sectorOpen = (s) => (s.far ? farFound(s.island) : sectorLevel(s) <= worldState.level);   // ferne Inseln: erst wenn entdeckt

// Nebelwand: vier hohe, weiche Wände am Rand des offenen Gebiets
const fogWalls = (() => {
  const cv = document.createElement('canvas');
  cv.width = 4; cv.height = 128;
  const ctx = cv.getContext('2d');
  const gr = ctx.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(235,240,245,0)');
  gr.addColorStop(0.45, 'rgba(235,240,245,0.75)');
  gr.addColorStop(1, 'rgba(235,240,245,0.92)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(cv);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  return [0, 1, 2, 3].map((k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 40), mat);
    m.rotation.y = (k * Math.PI) / 2;
    m.renderOrder = 5;
    m.visible = false;
    scene.add(m);
    return m;
  });
})();

// Reisesteine: leuchtender Kreis mit einem Runenstein daneben
const stones = [...SECTORS, ...FAR_SECTORS].map((s, i) => {
  const spot = freeNear(s.sx, s.sz);
  const g = new THREE.Group();
  g.position.set(spot.x, farH(spot.x, spot.z), spot.z);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x80deea, transparent: true, opacity: 0.85 }));
  ring.position.y = 0.07;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x26c6da, transparent: true, opacity: 0.35 }));
  disc.position.y = 0.06;
  const rune = mesh(new THREE.BoxGeometry(0.7, 2.2, 0.5), std(0x8e9aa6, { emissive: 0x1a6f80, emissiveIntensity: 0.4 }), 2.3, 1.1, 0);
  rune.rotation.y = 0.3;
  g.add(ring, disc, rune);
  scene.add(g);
  circles.push({ x: spot.x + 2.3, z: spot.z, r: 0.5 });
  let big = null;
  if (s.big) {
    // Riesenschatz im wilden Gebiet
    const bs = freeNear(s.x, s.z);
    big = new THREE.Group();
    big.position.set(bs.x, 0, bs.z);
    big.add(mesh(new THREE.BoxGeometry(1.8, 1.0, 1.1), std(0x8d5a2b), 0, 0.5, 0));
    big.add(mesh(new THREE.BoxGeometry(1.85, 0.3, 1.15), std(0x6d4320), 0, 1.15, 0));
    big.add(mesh(new THREE.BoxGeometry(0.3, 0.3, 0.06), metal(0xd4af37), 0, 0.9, 0.57));
    const glow = mesh(new THREE.OctahedronGeometry(0.4), new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0xffb300, emissiveIntensity: 1.5 }), 0, 2.2, 0);
    big.add(glow);
    big.userData.glow = glow;
    scene.add(big);
    circles.push({ x: bs.x, z: bs.z, r: 1.0 });
  }
  return { s, i, g, x: spot.x, z: spot.z, ring, big };
});

function refreshStones() {
  stones.forEach((st) => { st.g.visible = sectorOpen(st.s); });
  if (!$('worldMap').hidden) drawWorldMap();
}

function setWorldLevel(level) {
  worldState.level = Math.max(0, Math.min(WORLD_LEVELS.length - 1, level));
  const r = WORLD_LEVELS[worldState.level];
  bounds.r = r;
  const open = r < WORLD;
  fogWalls.forEach((m, k) => {
    m.visible = open;
    m.scale.x = r * 2;
    const [x, z] = [[0, -r], [r, 0], [0, r], [-r, 0]][k];
    m.position.set(x, 20, z);
  });
  stones.forEach((st) => { st.g.visible = sectorOpen(st.s); });
  if (!$('worldMap').hidden) drawWorldMap();
}

function updateWorldGrowth() {
  // Abenteuer zählen: reichen sie für die nächste Stufe?
  const a = adventures();
  let lvl = worldState.level;
  while (lvl + 1 < WORLD_LEVELS.length && a >= LEVEL_NEED[lvl + 1]) lvl++;
  if (lvl > worldState.level) {
    const before = worldState.level;
    setWorldLevel(lvl);
    const fresh = SECTORS.filter((s) => sectorLevel(s) > before && sectorLevel(s) <= lvl).map((s) => `${s.icon} ${s.name}`).join(', ');
    fxGlobalMsg(`🗺️ Die Welt ist gewachsen! Der Nebel ist weg, neue Gebiete: ${fresh}. Schaut auf die Weltkarte!`, 7000);
    fxSfx('levelUp');
  }
  // Riesenschätze
  for (const st of stones) {
    if (!st.big || worldState.bigFound[st.s.id] || !sectorOpen(st.s)) continue;
    const b = st.big.position;
    const p = alivePlayers().find((q) => Math.hypot(q.root.position.x - b.x, q.root.position.z - b.z) < 2.2);
    if (!p) continue;
    worldState.bigFound[st.s.id] = true;
    for (let k = 0; k < 6; k++) dropItem('gold', { x: b.x + (k - 2.5) * 0.7, z: b.z + 1.8 });
    for (const t of ['star', 'star', 'life', 'bread']) dropItem(t, { x: b.x + (Math.random() - 0.5) * 3, z: b.z + 2.8 });
    fxGlobalMsg(`👑 Riesenschatz in ${st.s.name} gefunden! Gold, Sternenstaub und ein Extra-Leben!`, 5000);
    fxSfx('levelUp');
  }
}

function poseStones() {
  const t = performance.now() / 1000;
  for (const st of stones) {
    st.ring.material.opacity = 0.6 + Math.sin(t * 3 + st.i) * 0.25;
    if (st.big) {
      const glow = st.big.userData.glow;
      glow.visible = !worldState.bigFound[st.s.id];
      glow.rotation.y = t * 2;
      glow.position.y = 2.2 + Math.sin(t * 2) * 0.2;
    }
  }
  // Wer auf einen Reisestein tritt, bekommt die Weltkarte
  for (const p of players) {
    if (!visible(p.index) || p.out || p.dead) continue;
    const on = stoneUnder(p);
    if (on && p.onStone !== on.i) openWorldMap(p, on);
    p.onStone = on ? on.i : -1;
  }
}
const stoneUnder = (p, r = 1.7) => stones.find((st) => st.g.visible && Math.hypot(p.root.position.x - st.x, p.root.position.z - st.z) < r);

// ---------- Weltkarte ----------
let mapFor = null, mapStone = null;
function toggleWorldMap(p) {
  if (!kid || !started) return;
  if (!$('worldMap').hidden && mapFor === p) { $('worldMap').hidden = true; return; }
  openWorldMap(p, stoneUnder(p) || null);
}
function openWorldMap(p, stone) {
  mapFor = p;
  mapStone = stone;
  $('worldMap').hidden = false;
  drawWorldMap();
}
$('wmClose').onclick = () => { $('worldMap').hidden = true; };

function drawWorldMap() {
  const cv = $('wmCanvas'), ctx = cv.getContext('2d'), S = cv.width;
  // Sind schon ferne Inseln entdeckt, zeigt die Karte das ganze Meer
  const farOpen = stones.some((st) => st.s.far && sectorOpen(st.s)), W = farOpen ? 1180 : WORLD;
  const k = S / (2 * W), toMap = (x, z) => [(x + W) * k, (z + W) * k];
  // Nebel über allem, was noch nicht offen ist
  const r = bounds.r;
  ctx.fillStyle = '#c9ced6';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#4f8a43';
  const [ox, oz] = toMap(-r, -r);
  ctx.fillRect(ox, oz, 2 * r * k, 2 * r * k);
  // Die Insel: rundherum Strand und Meer
  ctx.fillStyle = '#2a7fc0';
  ctx.fillRect(0, 0, S, S);
  for (const [off, color] of [[0, '#e2cf9f'], [-COAST.beach, '#4f8a43']]) {
    ctx.fillStyle = color; ctx.beginPath();
    for (let n = 0; n < 180; n++) { const q = coastPoint((n / 180) * Math.PI * 2, off); ctx.lineTo(...toMap(q.x, q.z)); }
    ctx.fill();
  }
  ctx.textAlign = 'center';
  if (farOpen) {
    for (const st of stones) {
      if (!st.s.far) continue;
      const I = FAR.find((q) => q.id === st.s.island);
      ctx.fillStyle = I.snow ? '#dfe9ee' : '#4f8a43';
      ctx.beginPath(); ctx.arc(...toMap(I.x, I.z), I.r * k, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const st of stones) {
    const open = sectorOpen(st.s);
    if ((st.s.far && !farOpen) || (farOpen && !st.s.far && st.s.id !== 'burg')) continue;   // weit weg: nur Burg und Inseln beschriften
    const [sx, sy] = toMap(st.s.x, st.s.z), mx = Math.max(36, Math.min(S - 36, sx)), my = Math.max(14, Math.min(S - 24, sy));
    ctx.globalAlpha = open ? 1 : 0.55;
    ctx.font = '20px sans-serif';
    ctx.fillText(open ? st.s.icon : '🔒', mx, my + 7);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = open ? '#fff' : '#334';
    ctx.fillText(st.s.name, mx, my + 21);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#3a8fd0';
  ctx.beginPath(); ctx.arc(...toMap(SEE.x, SEE.z), SEE.r * k, 0, Math.PI * 2); ctx.fill();
  ctx.font = '16px sans-serif';
  ctx.fillText('⚓', ...toMap(HARBOR.x1 + 22, HARBOR.z1 + 10).map((v, n) => v + (n ? 6 : 0)));
  forts.forEach((f) => { if (!f.packed && players[f.i]) { const [mx, my] = toMap(f.x, f.z); ctx.fillText('🚩', mx, my + 6); } });
  players.forEach((q, i) => {
    const [mx, my] = toMap(q.root.position.x, q.root.position.z);
    ctx.fillStyle = i ? '#ef6c00' : '#1e63d6';
    ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  });
  const a = adventures(), next = LEVEL_NEED[worldState.level + 1];
  $('wmInfo').textContent = (next !== undefined
    ? `🧭 ${a} von ${next} Abenteuern, dann wächst die Welt weiter! (Tiere befreien, Schätze finden, bauen, Rätsel lösen)`
    : '🧭 Die ganze Welt ist entdeckt!')
    + (mapStone ? ' Wohin wollt ihr reisen?' : ' Reisen geht nur auf einem Reisestein (blauer Kreis).');
  const list = $('wmList');
  list.innerHTML = '';
  for (const st of stones) {
    const b = document.createElement('button');
    const open = sectorOpen(st.s);
    b.textContent = open ? `${st.s.icon} ${st.s.name}` : `🔒 ${st.s.name}`;
    b.disabled = !open || !mapStone || mapStone === st;
    b.onclick = () => {
      $('worldMap').hidden = true;
      if (mode === 'client') { if (conn && conn.open) conn.send({ t: 'travel', s: st.i }); }
      else travelTo(mapFor, st.i);
    };
    list.appendChild(b);
  }
}

function travelTo(p, i) {
  const st = stones[i];
  if (!p || !st || !sectorOpen(st.s) || p.dead || p.out || p.riding != null || p.boat != null) return;
  if (!stoneUnder(p, 2.5)) return;   // nur von einem Reisestein aus
  for (let k = 0; k < 5; k++) fxFloat('✨', '#80deea', { x: p.root.position.x + (Math.random() - 0.5) * 2, z: p.root.position.z + (Math.random() - 0.5) * 2 });
  p.root.position.set(st.x, farH(st.x, st.z - 2.6), st.z - 2.6);
  p.onStone = -1;
  p.camInit = false;
  fxSfx('magic');
  fxPlayerMsg(p.index, `${st.s.icon} Willkommen in ${st.s.name}!`, 2500);
}

// ================= Eigene Festung =================
// Jeder Spieler hat eine Festung. Am Anfang ist sie eingepackt (Bündel auf dem Rücken).
// F (Spieler 2: -, Touch: 🏰) stellt sie vor einem auf. Drinnen F drücken packt sie wieder ein: so kann man umziehen.
// In der Mitte ist eine Fläche zum Ausbauen (Kosten aus dem Burglager). In der Festung ist man sicher und satt.
const forts = [0, 1].map((i) => ({ i, x: 0, z: 0, q: 0, level: 1, packed: true, model: null, boxes: [], pad: null, hintCd: 0, key: '',
  store: Object.fromEntries(MATERIALS.map((m) => [m, 0])) }));
const fortCap = (f) => FORT_LEVELS[f.level].cap;
const fortFill = (f) => MATERIALS.reduce((n, m) => n + f.store[m], 0);
const fortPets = (f) => animals.filter((a) => !a.dying && ((a.state === 'fort' && a.fort === f.i) || (a.state === 'hop' && a.hop.fort === f.i))).length;
// Ein Punkt in der Festung (lokal -> Welt)
const fortPoint = (f, x, z) => { const [ox, oz] = rot(f.q, x, z); return { x: f.x + ox, z: f.z + oz }; };
// Lager-Fläche in jeder Festung: draufstellen, dann kommt der Rucksack ins Festungslager
const fortStorePads = forts.map(() => {
  const pad = makePad('#40c4ff');
  pad.scale.setScalar(0.75);
  pad.visible = false;
  scene.add(pad);
  return pad;
});
const fortPads = forts.map((f) => {
  const pad = makePad('#ffd54f');
  pad.visible = false;
  scene.add(pad);
  return pad;
});
const bundles = [];

function showFort(f) {
  const key = [f.x, f.z, f.q, f.level, f.packed].join('|');
  if (key === f.key) return;
  f.key = key;
  if (f.model) { scene.remove(f.model); f.model = null; }
  for (const b of f.boxes) boxes.splice(boxes.indexOf(b), 1);
  f.boxes = [];
  if (!f.packed) {
    f.model = makeFortModel(f.level, FORT_COLORS[f.i]);
    f.model.position.set(f.x, 0, f.z);
    f.model.rotation.y = f.q * Math.PI / 2;
    scene.add(f.model);
    f.boxes = fortBoxes(f);
    boxes.push(...f.boxes);
    const [px, pz] = rot(f.q, 0, 1.2);
    fortPads[f.i].position.set(f.x + px, 0.08, f.z + pz);
    const sp = fortPoint(f, FORT_STORE.x, FORT_STORE.z);
    fortStorePads[f.i].position.set(sp.x, 0.09, sp.z);
  }
  grassRects.extra = forts.filter((g) => !g.packed).map((g) => ({ x1: g.x - FORT_HALF, z1: g.z - FORT_HALF, x2: g.x + FORT_HALF, z2: g.z + FORT_HALF }));
  refreshGrassRects();
}

// Ist hier Platz für eine Festung? Gibt einen Grund zurück, wenn nicht.
function fortSpotProblem(f, x, z) {
  const H = FORT_HALF;
  if (Math.abs(x) > bounds.r - H - 4 || Math.abs(z) > bounds.r - H - 4) return 'Hier ist der Rand der Welt.';
  if (Math.abs(x - HOME.x) < 18 + H && Math.abs(z - HOME.z) < 18 + H) return 'Hier steht schon eure große Burg.';
  for (let px = -H; px <= H; px += H) for (let pz = -H; pz <= H; pz += H) if (farH(x + px, z + pz) > 0.3) return 'Hier ist es zu hügelig.';
  if (Math.abs(x) < 42 + H && z < -38 + H && z > -125 - H) return 'Hier ist das Dorf vor der Schelmen-Burg.';
  if (nearVillage(x, z, H + 4)) return 'Hier ist ein Dorf.';
  if (nearFarm(x, z, H) || (x > 10 - H && x < 38 + H && z > 56 - H && z < 92 + H)) return 'Hier sind Stall und Bauernhof.';
  if (x > -28 - H && x < -6 + H && z > 44 - H && z < 75 + H) return 'Hier ist die Werkstatt.';
  if (Math.hypot(x - 52, z - 38) < 11 + H) return 'Hier ist der Teich.';
  if (pathDist(x, z) < H + 2.5) return 'Hier geht ein Weg lang, der muss frei bleiben.';
  for (const g of forts) if (g !== f && !g.packed && Math.max(Math.abs(g.x - x), Math.abs(g.z - z)) < 2 * H + 1) return 'Hier steht schon die andere Festung. Direkt daneben geht es!';
  for (let px = -H + 0.5; px <= H - 0.5; px += 1.5) {
    for (let pz = -H + 0.5; pz <= H - 0.5; pz += 1.5) {
      if (blockedSpot(x + px, z + pz, 0.3)) return 'Hier sind Bäume, Felsen oder Häuser im Weg.';
    }
  }
  return null;
}

function fortAction(p) {
  if (p.dead || p.out || p.riding != null || p.boat != null) return;
  const f = forts[p.index], pos = p.root.position;
  if (f.packed) {
    // Vor dem Spieler aufstellen, das Tor zeigt zum Spieler
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const x = pos.x + fx * (FORT_HALF + 2.5), z = pos.z + fz * (FORT_HALF + 2.5);
    let q = 0, best = -9;
    for (let k = 0; k < 4; k++) { const [gx, gz] = rot(k, 0, 1); const d = -(gx * fx + gz * fz); if (d > best) { best = d; q = k; } }
    const problem = fortSpotProblem(f, x, z);
    if (problem) { fxPlayerMsg(p.index, `🏰 ${problem} Such dir eine freie Wiese für deine Festung!`, 3500); return; }
    Object.assign(f, { x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2, q, packed: false });
    showFort(f);
    for (let k = 0; k < 10; k++) fxFloat('✨', '#ffd54f', { x: f.x + (Math.random() - 0.5) * 10, z: f.z + (Math.random() - 0.5) * 10 });
    fxSfx('levelUp');
    fxPlayerMsg(p.index, `🏰 Deine ${FORT_LEVELS[f.level].name} steht! Hier bist du sicher und bekommst keinen Hunger. In der Mitte kannst du sie ausbauen. Zum Umziehen: hineingehen und nochmal ${p.index && mode === 'local' ? '-' : isTouch ? '🏰' : 'F'} drücken.`, 6000);
    return;
  }
  if (inFort(f, pos.x, pos.z)) {
    const pets = animals.filter((a) => !a.dying && a.state === 'fort' && a.fort === f.i);
    for (const a of pets) { a.state = 'follow'; a.owner = p; }
    f.packed = true;
    showFort(f);
    if (pets.length) later(4.2, () => fxPlayerMsg(p.index, `🐾 Deine ${pets.length} Tiere aus der Festung laufen mit dir mit.`, 3000));
    fxFloat('📦 Eingepackt!', '#ffffff', pos);
    fxSfx('poof');
    fxPlayerMsg(p.index, '📦 Festung eingepackt! Lauf dahin, wo du wohnen willst, und stell sie dort wieder auf.', 4000);
    return;
  }
  fxPlayerMsg(p.index, '🏰 Deine Festung steht noch woanders (🚩 auf der Karte). Geh hinein und drück dort, dann packst du sie ein und kannst umziehen.', 4500);
}

function updateForts(dt) {
  for (const f of forts) {
    f.hintCd -= dt;
    if (f.packed) continue;
    // Ausbauen: auf die Fläche in der Mitte stellen
    const next = FORT_LEVELS[f.level + 1];
    const pad = fortPads[f.i].position;
    const p = alivePlayers().find((q) => Math.abs(q.root.position.x - pad.x) < 2 && Math.abs(q.root.position.z - pad.z) < 2);
    f.upCd = (f.upCd || 0) - dt;
    if (next && p && f.upCd <= 0) {
      const missing = lacking([f.store, store], next.cost);
      if (Object.keys(missing).length) {
        if (f.hintCd <= 0) { f.hintCd = 4; fxPlayerMsg(p.index, `Für die ${next.name} fehlt noch: ${matText(missing)} (es zählt, was im Festungslager und im Burglager liegt)`, 3500); }
      } else {
        spend([f.store, store], next.cost);
        f.level++;
        f.upCd = 4;   // nicht gleich die nächste Stufe hinterher
        showFort(f);
        fxSfx('levelUp');
        fxGlobalMsg(`🏰 Die Festung von ${players[f.i]?.name || 'Spieler ' + (f.i + 1)} ist jetzt eine ${next.name}! Ins Lager passen jetzt ${next.cap} Sachen und ${next.pets} Tiere wohnen darin.`, 5000);
      }
    }
    // Festungslager: Rucksack ausladen, aber nur so viel, wie hineinpasst
    const sp = fortStorePads[f.i].position;
    for (const q of alivePlayers()) {
      if (!packCount(q) || !onPad(q.root.position, sp.x, sp.z, 1.6)) continue;
      const room = fortCap(f) - fortFill(f);
      if (room <= 0) {
        if ((q.fortFullT || 0) < performance.now()) {
          q.fortFullT = performance.now() + 6000;
          fxPlayerMsg(q.index, `📦 Das Festungslager ist voll (${fortCap(f)} von ${fortCap(f)})! Bau die Festung aus, dann passt mehr hinein. Oder bring die Sachen ins Burglager.`, 4000);
        }
        continue;
      }
      const moved = {};
      let left = room;
      for (const m of MATERIALS) {
        const k = Math.min(q.pack[m], left);
        if (!k) continue;
        moved[m] = k; q.pack[m] -= k; f.store[m] += k; left -= k;
      }
      const icons = MATERIALS.flatMap((m) => Array(moved[m] || 0).fill(MAT_ICON[m]));
      const to = fortPoint(f, -FORT_HALF + 1.6, -0.3);
      flyToChest(q.root.position, icons, to);
      emit(['fs', q.root.position.x, q.root.position.z, icons, [to.x, to.z]]);
      fxPlayerMsg(q.index, `📦 Ab ins Festungslager: ${matText(moved)} (${fortFill(f)} von ${fortCap(f)} voll)${packCount(q) ? '. Mehr passt nicht hinein, bau die Festung aus!' : ''}`, 3500);
    }
    // Drinnen: Energie kommt schnell zurück
    for (const q of alivePlayers()) if (inFort(f, q.root.position.x, q.root.position.z)) q.hp = Math.min(100, q.hp + 4 * dt);
  }
}
const inAnyFort = (pos) => forts.some((f) => inFort(f, pos.x, pos.z));

function poseForts(dt) {
  forts.forEach((f, i) => {
    const pad = fortPads[i];
    pad.visible = kid && started && !f.packed;
    if (pad.visible) {
      const next = FORT_LEVELS[f.level + 1];
      drawPad(pad, next
        ? { icon: '🏰', title: 'Ausbauen', line: matText(next.cost), state: affords([f.store, store], next.cost) ? 'ready' : 'normal' }
        : { icon: '🏰', title: FORT_LEVELS[f.level].name, line: '✔ fertig', state: 'built' });
    }
    const sPad = fortStorePads[i];
    sPad.visible = pad.visible;
    if (sPad.visible) {
      const full = fortFill(f) >= fortCap(f);
      drawPad(sPad, { icon: '📦', title: 'Lager', line: full ? `voll ${fortFill(f)}/${fortCap(f)}` : `${fortFill(f)} / ${fortCap(f)}`, state: full ? 'ready' : 'normal' });
    }
    if (f.model?.userData.flag) f.model.userData.flag.rotation.y = Math.sin(performance.now() / 400 + i) * 0.25;
    // Bündel auf dem Rücken, solange die Festung eingepackt ist
    const p = players[i];
    if (!p) return;
    if (!bundles[i]) { bundles[i] = makeFortBundle(FORT_COLORS[i]); bundles[i].position.set(0, 1.25, -0.38); p.root.add(bundles[i]); }
    bundles[i].visible = kid && f.packed && !p.out;
  });
}
const fortMarks = () => forts.filter((f) => !f.packed && players[f.i]).map((f) => ({ icon: '🚩', x: f.x, z: f.z }));
const fortKey = () => forts.map((f) => [f.x, f.z, f.q, f.level, f.packed ? 1 : 0]);
function applyFortKey(arr) {
  if (!Array.isArray(arr)) return;
  arr.forEach((r, i) => {
    const f = forts[i];
    if (!f || !Array.isArray(r)) return;
    f.x = Number(r[0]) || 0; f.z = Number(r[1]) || 0; f.q = (r[2] | 0) & 3;
    f.level = Math.max(1, Math.min(FORT_MAX, r[3] | 0)); f.packed = !!r[4];
    showFort(f);
  });
}

// ================= Häuser: hineingehen und aus der Truhe klauen =================
// In jedem Dorfhaus steht eine Truhe mit Gold 💰 und etwas zu essen. Nach ein paar Minuten ist sie wieder voll.
const LOOT_REFILL = 180;
function stealFrom(h, p) {
  h.full = false;
  h.t = LOOT_REFILL;
  const want = 2 + Math.floor(Math.random() * 3);
  let got = 0;
  for (let k = 0; k < want; k++) {
    if (packCount(p) < PACK_SIZE) { p.pack.gold++; got++; }
    else dropItem('gold', { x: h.cx + (Math.random() - 0.5), z: h.cz + 0.9 });
  }
  const snack = ['bread', 'apple', 'egg', 'star'][Math.floor(Math.random() * 4)];
  dropItem(snack, { x: h.cx - 0.6, z: h.cz + 1.1 });
  fxFloat(`💰 +${want} Gold geklaut!`, '#ffd54f', { x: h.cx, z: h.cz });
  fxSfx('pickup');
  later(0.8, () => fxFloat('😠 He! Haltet den Dieb!', '#ff8a80', { x: h.x, z: h.z + h.d / 2 + 1 }));
  fxPlayerMsg(p.index, `💰 Psst! ${want} Gold aus der Truhe geklaut${got < want ? ' (der Rest liegt daneben, Rucksack voll)' : ''}. Bringt das Gold ins Burglager, damit könnt ihr eure Festung ausbauen. Die Truhe füllt sich in ein paar Minuten wieder.`, 5000);
}

function updateHouses(dt) {
  for (const h of HOUSES) {
    if (!h.loot) continue;
    if (!h.full && (h.t -= dt) <= 0) h.full = true;
    if (!h.full) continue;
    const p = alivePlayers().find((q) => Math.hypot(q.root.position.x - h.cx, q.root.position.z - h.cz) < 1.5);
    if (p) stealFrom(h, p);
  }
}

// Dach ausblenden, wenn jemand an diesem Gerät im Haus steht; Truhendeckel offen, wenn leer
function poseHouses(dt) {
  for (const h of HOUSES) {
    const inside = players.some((p) => visible(p.index) && !p.out && p.root.position.y < 2 && Math.abs(p.root.position.x - h.x) < h.w / 2 + 0.3 && Math.abs(p.root.position.z - h.z) < h.d / 2 + 0.3);
    if (inside !== h.inside) { h.inside = inside; h.hide.forEach((m) => (m.visible = !inside)); }
    if (!h.loot) continue;
    const want = h.full ? 0 : -1.7;
    h.lid.rotation.x += (want - h.lid.rotation.x) * Math.min(1, dt * 6);
    h.coins.visible = h.full;
  }
}
const houseKey = () => HOUSES.filter((h) => h.loot).map((h) => (h.full ? 1 : 0)).join('');
function applyHouseKey(k) {
  if (typeof k !== 'string') return;
  HOUSES.filter((h) => h.loot).forEach((h, i) => { if (k[i] === '0' || k[i] === '1') { h.full = k[i] === '1'; if (!h.full && !h.t) h.t = LOOT_REFILL; } });
}

function mowGrain(p, ripe) {
  // Getreide kommt gleich in den Rucksack. Ist er voll, bleibt der Rest liegen.
  let got = 0;
  for (const pl of ripe) {
    pl.grow = 0;
    showPlant(pl);
    if (packCount(p) < PACK_SIZE) { p.pack.grain++; got++; }
    else dropItem('grain', { x: pl.x + (Math.random() - 0.5) * 0.6, z: pl.z + (Math.random() - 0.5) * 0.6 });
  }
  if (got) fxFloat(`+${got} 🌾 Getreide`, '#ffe082', p.root.position);
  if (got < ripe.length) fxPlayerMsg(p.index, '🎒 Rucksack voll! Bringt das Getreide in den Futtertrog im Stall oder ins Burglager.', 3000);
  fxSfx('pickup');
}

function resetWorldStuff() {
  for (const i of [...fallen.keys()]) regrowTree(i);
  for (const f of fallers) scene.remove(f.outer);
  fallers.length = 0;
  for (const t of TREES) t.hits = 0;
  for (const M of MASSIFS) resetMassif(M);
  rockVer++;
  for (const c of CAVES) setCaveState(c, 0);
  treasures = 0;
  resetField();
  HOUSES.forEach((h) => { h.full = true; h.t = 0; });
  forts.forEach((f) => { f.packed = true; f.level = 1; for (const m of MATERIALS) f.store[m] = 0; showFort(f); });
  worldState.bigFound = {};
  setWorldLevel(0);
  farm.trough = 10;
  showTrough(farm.trough);
}
CAVES.forEach((c) => setCaveState(c, 0));

// Steine tauchen in der Nähe der Spieler auf (Holz gibt es nur vom Bäumefällen)
let matTimer = 2;
function spawnMaterials(dt) {
  if (!kid || (matTimer -= dt) > 0) return;
  matTimer = 5;
  const type = 'stone';   // Holz gibt es nur noch vom Bäumefällen mit der Axt
  if (items.filter((it) => it.type === type).length >= 10) return;
  const ps = alivePlayers();
  if (!ps.length) return;
  const base = ps[Math.floor(Math.random() * ps.length)].root.position;
  for (let n = 0; n < 20; n++) {
    const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 20;
    const x = base.x + Math.sin(a) * r, z = base.z + Math.cos(a) * r;
    if (!blockedSpot(x, z, 1) && !inCastle({ x, z }) && !(x < -8 && x > -30 && z > 52 && z < 74) && !inField(x, z, 3)) { dropItem(type, { x, z }); return; }
  }
}

updateSitesVisible();

// Kinderfreundlich: Äpfel liegen in der Nähe der Spieler herum
let appleTimer = 3;
function spawnApples(dt) {
  if (!kid || (appleTimer -= dt) > 0) return;
  appleTimer = 6;
  if (items.filter((it) => it.type === 'apple').length >= 10) return;
  const ps = alivePlayers();
  if (!ps.length) return;
  const base = ps[Math.floor(Math.random() * ps.length)].root.position;
  for (let n = 0; n < 20; n++) {
    const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 18;
    const x = base.x + Math.sin(a) * r, z = base.z + Math.cos(a) * r;
    if (!blockedSpot(x, z)) { dropItem('apple', { x, z }); return; }
  }
}

function poseAnimal(c, dt) {
  if (c.dying) {
    c.h.body.rotation.z = Math.min(Math.PI / 2, c.h.body.rotation.z + dt * 5);
    if (c.dying < 0.3) c.root.position.y -= dt * 3;
    return;
  }
  c.walk += dt * c.spd * 2.5;
  animateAnimal(c.h, c.walk, c.spd > 0);
  if (c.hit > 0) { c.hit -= dt; if (c.hit <= 0) flash(c.h, 0); }
}

// ================= Neues Spiel =================
function resetGame() {
  for (const e of enemies) scene.remove(e.root);
  enemies.length = 0;
  for (const it of items) scene.remove(it.g);
  items.length = 0;
  for (const pr of projectiles) scene.remove(pr.m);
  projectiles.length = 0;
  pending = pending.filter((t) => t.fn === spawnAnimal);
  resetDragons(players);
  players.forEach((p) => { resetPlayer(p); emit(['w', p.index, null]); });
  spawnAllEnemies();
  if (kid) {
    // Kinderfreundlich: alle Tiere wieder einsperren und neu verteilen
    for (const c of animals) scene.remove(c.root);
    animals.length = 0;
    for (const c of cages) { scene.remove(c.root); if (circles.includes(c.circle)) circles.splice(circles.indexOf(c.circle), 1); }
    cages.length = 0;
    pending = [];
    resetBuilds();
    resetWorldStuff();
    resetVillages(players);
    spawnKidWorld();
  }
}

// ================= Netzwerk: Spielstand verschicken und anwenden =================
const r2 = (v) => Math.round(v * 100) / 100;

// Gegrabene Höhlen nur schicken, wenn sich etwas geändert hat (und zur Sicherheit alle 2 Sekunden)
let rockSentVer = -1, rockSentT = 0;
function rockKeysForNet() {
  const now = performance.now();
  if (rockSentVer === rockVer && now - rockSentT < 2000) return undefined;
  rockSentVer = rockVer;
  rockSentT = now;
  return MASSIFS.map(dugKey);
}

function buildSnapshot() {
  return {
    t: 's',
    p: players.map((p) => [r2(p.root.position.x), r2(p.root.position.z), r2(p.heading), r2(p.bodyYaw), Math.round(p.hp),
      p.level, p.lives, p.weapon, p.special ? p.special.type : '', p.special ? r2(p.special.t) : 0,
      r2(p.attackT), r2(p.attackDur), r2(p.dead), p.out ? 1 : 0, p.kills, p.moving, p.apples, MATERIALS.map((m) => p.pack[m]), p.toolShow, r2(p.root.position.y), Math.round(p.food ?? 100),
      p.tool, p.zip ? [r2(p.zip.ex), r2(p.zip.ey), r2(p.zip.ez), r2(Math.max(0, p.zip.fly - p.zip.t))] : 0]),
    e: enemies.map((e) => [e.id, e.archer ? 1 : 0, r2(e.root.position.x), r2(e.root.position.z), r2(e.root.rotation.y),
      e.hp, r2(e.wind), r2(e.strike), r2(e.dying), e.moving ? 1 : 0]),
    a: animals.map((c) => [c.id, c.type, r2(c.root.position.x), r2(c.root.position.z), r2(c.root.rotation.y), r2(c.dying), c.hp, r2(c.spd), c.state === 'stall' ? Math.round(c.food ?? 100) : -1,
      r2(c.root.position.y), r2(c.root.scale.x)]),
    i: items.map((it) => [it.id, it.type, r2(it.g.position.x), r2(it.g.position.z)]),
    r: projectiles.map((pr) => [pr.id, pr.kind, pr.owner, r2(pr.m.position.x), r2(pr.m.position.y), r2(pr.m.position.z),
      r2(pr.vel.x), r2(pr.vel.y), r2(pr.vel.z)]),
    c: cages.map((c) => [c.id, r2(c.root.position.x), r2(c.root.position.z), c.hp, r2(c.dying)]),
    z: wizard ? [r2(wizard.root.rotation.y), r2(wizard.wind), r2(wizard.gone)] : null,
    fr: freed,
    st: MATERIALS.map((m) => store[m]),
    bl: Object.keys(built).filter((k) => built[k]),
    tf: [...fallen].map(([i, f]) => [i, r2(f.dir)]),
    cv: CAVES.map((c) => c.state),
    rk: rockKeysForNet(),
    ts: treasures,
    tr: farm.trough,
    hl: houseKey(),
    ft: fortKey(),
    fs: forts.map((f) => MATERIALS.map((m) => f.store[m])),
    wl: [worldState.level, Object.keys(worldState.bigFound)],
    wf: fieldKey(),
    bb: bigBubbles.map((b) => [b.id, r2(b.sx), r2(b.sz), r2(b.ex), r2(b.ez), r2(b.t)]),
    vg: villageSnapshot(),
    dg: dragonSnapshot(),
    bo: boatSnapshot(),
    il: islandKey(),
    fi: farKey(),
    ev: netEvents.splice(0),
  };
}

const remote = { enemies: new Map(), animals: new Map(), items: new Map(), shots: new Map(), cages: new Map() };

function syncMap(map, rows, create, update, remove) {
  const seen = new Set();
  for (const row of rows) {
    seen.add(row[0]);
    let ent = map.get(row[0]);
    if (!ent) { ent = create(row); map.set(row[0], ent); }
    update(ent, row);
  }
  for (const [id, ent] of map) if (!seen.has(id)) { remove(ent); map.delete(id); }
}

function applySnapshot(s) {
  applyVillageSnapshot(s.vg);
  applyDragonSnapshot(s.dg, players);
  applyBoatSnapshot(s.bo, players);
  applyIslandKey(s.il);
  if (s.fi) { const was = JSON.stringify(farKey()); applyFarKey(s.fi); if (JSON.stringify(farKey()) !== was) refreshStones(); }
  s.p.forEach((row, i) => {
    const p = players[i];
    if (!p) return;
    const [x, z, heading, bodyYaw, hp, level, lives, weapon, spType, spT, attackT, attackDur, dead, out, kills, moving, apples, pack, tool, y, food, sel, zip] = row;
    if (sel) p.tool = sel;
    p.zip = zip ? { ex: zip[0], ey: zip[1], ez: zip[2], t: 1, fly: 0 } : null;
    p.food = food ?? 100;
    p.apples = apples || 0;
    p.toolShow = tool || '';
    if (pack) MATERIALS.forEach((m, k) => (p.pack[m] = pack[k]));
    p.tx = x; p.tz = z; p.ty = y || 0;
    p.heading = heading; p.bodyYaw = bodyYaw;
    p.hp = hp; p.lives = lives; p.kills = kills; p.out = !!out; p.moving = moving;
    if (dead > 0 && !p.dead) p.h.body.rotation.x = 0;
    p.dead = dead;
    if (attackT > p.attackT) { p.attackT = attackT; p.attackDur = attackDur; }
    if (level !== p.level) { p.level = level; applyLevel(p); }
    if (weapon !== p.weapon) { p.weapon = weapon; setWeapon(p.h, wModel(weapon)); }
    p.special = spType ? { type: spType, t: spT, max: specialTime() } : null;
  });
  syncMap(remote.enemies, s.e,
    ([id, archer, x, z]) => Object.assign(makeEnemyEntity(!!archer, x, z), { id }),
    (e, [, , x, z, ry, hp, wind, strike, dying, moving]) => {
      e.tx = x; e.tz = z; e.root.rotation.y = ry;
      if (hp !== e.hp) { e.hp = hp; e.bar.visible = !dying; drawBar(e.bar, hp / e.maxHp); }
      e.wind = wind; e.strike = strike; e.dying = dying; e.moving = !!moving;
      if (dying) e.bar.visible = false;
    },
    (e) => scene.remove(e.root));
  syncMap(remote.animals, s.a,
    ([id, type, x, z]) => Object.assign(makeAnimalEntity(type, x, z), { id }),
    (c, [, , x, z, ry, dying, hp, spd, food, y, sc]) => {
      c.tx = x; c.tz = z; c.ty = y || 0; c.root.rotation.y = ry; c.dying = dying; c.spd = spd;
      c.root.scale.setScalar(sc || 1);
      if (hp !== c.hp) { c.hp = hp; c.bar.visible = hp > 0; drawBar(c.bar, hp / c.maxHp); }
      if (food >= 0 && food !== c.food) { c.food = food; c.bar.visible = food < 40; drawBar(c.bar, food / 100); }
    },
    (c) => scene.remove(c.root));
  freed = s.fr || 0;
  if (s.st) MATERIALS.forEach((m, k) => (store[m] = s.st[k]));
  if (s.bl) {
    for (const id of s.bl) if (!built[id]) placeBuild(id);
    if (!s.bl.length && Object.values(built).some(Boolean)) resetBuilds();
  }
  if (s.tf) {
    const now = new Map(s.tf);
    for (const [i, dir] of now) if (!fallen.has(i)) fellTreeVisual(i, dir);
    for (const i of [...fallen.keys()]) if (!now.has(i)) regrowTree(i);
  }
  if (s.rk) s.rk.forEach((key, k) => {
    const M = MASSIFS[k];
    if (M && M.lastKey !== key) { M.lastKey = key; applyDugKey(M, key); }
  });
  if (s.cv) s.cv.forEach((st, k) => { if (CAVES[k] && CAVES[k].state !== st) setCaveState(CAVES[k], st); });
  treasures = s.ts || 0;
  if (s.tr !== undefined && s.tr !== farm.trough) { farm.trough = s.tr; showTrough(farm.trough); }
  applyFieldKey(s.wf);
  applyHouseKey(s.hl);
  applyFortKey(s.ft);
  if (s.fs) s.fs.forEach((row, i) => { if (forts[i]) MATERIALS.forEach((m, k) => (forts[i].store[m] = row[k] || 0)); });
  if (s.wl) { if (s.wl[0] !== worldState.level) setWorldLevel(s.wl[0]); worldState.bigFound = Object.fromEntries((s.wl[1] || []).map((id) => [id, true])); }
  const seenB = new Set();
  for (const [id, sx, sz, ex, ez, t] of s.bb || []) {
    seenB.add(id);
    let b = bigBubbles.find((x) => x.id === id);
    if (!b) b = launchBubble({ x: sx, z: sz }, { x: ex, z: ez }, id);
    b.t = t;
  }
  for (const b of [...bigBubbles]) if (!seenB.has(b.id)) { scene.remove(b.m); bigBubbles.splice(bigBubbles.indexOf(b), 1); }
  syncMap(remote.cages, s.c || [],
    ([id, x, z]) => {
      const root = makeCage();
      root.position.set(x, 0, z);
      scene.add(root);
      const bar = makeBar(2.6);
      drawBar(bar, 1);
      root.add(bar);
      return { id, root, bar, hp: 3, maxHp: 3, dying: 0 };
    },
    (c, [, , , hp, dying]) => {
      if (hp !== c.hp) { c.hp = hp; drawBar(c.bar, hp / c.maxHp); }
      c.dying = dying;
      c.bar.visible = !dying;
    },
    (c) => scene.remove(c.root));
  if (s.z && !wizard) wizard = makeWizardEntity();
  if (!s.z && wizard) { scene.remove(wizard.root); wizard = null; }
  if (wizard && s.z) [wizard.root.rotation.y, wizard.wind, wizard.gone] = s.z;
  syncMap(remote.items, s.i,
    ([id, type, x, z]) => Object.assign(makeItemEntity(type, x, z), { id }),
    () => {},
    (it) => scene.remove(it.g));
  syncMap(remote.shots, s.r,
    ([id, kind, owner]) => ({ id, m: makeProjectileMesh(kind, owner), vel: new THREE.Vector3() }),
    (pr, [, , , x, y, z, vx, vy, vz]) => { pr.m.position.set(x, y, z); pr.vel.set(vx, vy, vz); },
    (pr) => scene.remove(pr.m));
  for (const ev of s.ev) {
    const [type, a, b, c, d] = ev;
    if (type === 'f') floatText(scene, a, b, { x: c, z: d });
    if (type === 'd' && visible(a)) renderDialog(a, b, DLG_HINT());
    if (type === 's') sfx[a]();
    if (type === 'm') playerMsg(a, b, c);
    if (type === 'g') showMsg('msg', a, b);
    if (type === 'h') hurtVisual(players[a]);
    if (type === 'c') { const e = remote.enemies.get(a) || remote.animals.get(a); if (e) { e.hit = 0.15; flash(e.h, 0xffffff); } }
    if (type === 'w') setWait(a, b);
    if (type === 'k') catapultSwing = 1;
    if (type === 'rk') { const M = MASSIFS[a], cell = M && M.cells[b]; if (cell && cell.solid) crackCell(M, cell); }
    if (type === 'u') flyToChest({ x: a, z: b }, c);
    if (type === 'ft') flyToChest({ x: a, z: b }, c, TROUGH);
    if (type === 'fs') flyToChest({ x: a, z: b }, c, { x: d[0], z: d[1] });
  }
}

// Mitspieler: Figuren sanft zur gemeldeten Position gleiten lassen
function smoothRemote(dt) {
  const k = Math.min(1, dt * 15);
  const glide = (o) => {
    if (o.tx === undefined) return;
    if (Math.abs(o.tx - o.root.position.x) + Math.abs(o.tz - o.root.position.z) > 10) { o.root.position.x = o.tx; o.root.position.z = o.tz; return; }
    o.root.position.x += (o.tx - o.root.position.x) * k;
    o.root.position.z += (o.tz - o.root.position.z) * k;
    if (o.ty !== undefined) o.root.position.y += (o.ty - o.root.position.y) * k;
  };
  players.forEach(glide);
  remote.enemies.forEach(glide);
  remote.animals.forEach(glide);
  remote.shots.forEach((pr) => {
    pr.m.position.addScaledVector(pr.vel, dt);
    pr.m.lookAt(tmpV.copy(pr.m.position).add(pr.vel));
  });
}

let lastSent = '';
function sendInput() {
  const p = players[me];
  readLocalInput(p);
  const msg = { t: 'i', f: r2(p.input.fwd), u: r2(p.input.turn), a: p.input.attack ? 1 : 0 };
  const key = JSON.stringify(msg);
  if (key !== lastSent) { conn.send(msg); lastSent = key; }
  if (p.swapReq) { conn.send({ t: 'swap' }); p.swapReq = false; }
  if (p.fortReq) { conn.send({ t: 'fort' }); p.fortReq = false; }
  if (p.toolReq) { conn.send({ t: 'tool', v: p.toolReq }); p.toolReq = null; }
}

// ================= Spiel starten =================
function startGame(newMode) {
  mode = newMode;
  me = mode === 'client' ? 1 : 0;
  const body = document.body;
  body.classList.add('playing', mode === 'local' ? 'split' : 'full');
  if (mode === 'client') body.classList.add('client');
  if (mode === 'single') players = [createPlayer(0, 'all', 'local')];
  if (mode === 'local') players = [createPlayer(0, 'p1', 'local'), createPlayer(1, 'p2', 'local')];
  if (mode === 'host') players = [createPlayer(0, 'all', 'local'), createPlayer(1, 'all', 'remote')];
  if (mode === 'client') players = [createPlayer(0, 'all', 'remote'), createPlayer(1, 'all', 'local')];
  setMsgSplit(mode === 'local');
  players.forEach((p) => (p.hud.style.display = visible(p.index) ? 'block' : 'none'));
  [0, 1].forEach((i) => showMinimap(i, !!players[i] && visible(i)));
  if (mode !== 'local') players[me].hud.appendChild($('store'));
  if (kid) setWorldLevel(0);   // neue Welt: nur das Burgland ist offen (ein Spielstand stellt die Stufe danach wieder her)
  if (isSim()) {
    spawnAllEnemies();
    if (kid) spawnKidWorld();
    else for (let i = 0; i < 18; i++) spawnAnimal();
  }
  started = true;
  updateSitesVisible();
  updateCavesVisible();
  $('tAttack').textContent = kid ? '🪄' : '⚔️';
  const goal = kid ? 'Der böse Zauberer hat Tiere eingesperrt: befreit sie alle! Äpfel 🍎 sammeln, Tiere füttern, ab in den Stall.' : 'Erobere die rote Burg!';
  const swapKey = isTouch ? '🔄' : 'Q / Shift';
  const text = {
    single: `${goal} Mit ${swapKey} wechselst du ${kid ? 'den Zauber' : 'die Waffe'}.`,
    local: `Spieler 1 hat ${kid ? 'den Zauberstab' : 'die Mistgabel'}, Spieler 2 ${kid ? 'die Zauberkugeln' : 'den Bogen'}. Helft euch gegenseitig!`,
    host: 'Dein Mitspieler ist da! Helft euch gegenseitig!',
    client: `Du bist Spieler 2 mit ${kid ? 'den Zauberkugeln' : 'dem Bogen'}. Helft euch gegenseitig!`,
  }[mode];
  showMsg('msg', text, 4000);
  if (isSim()) later(16, () => fxGlobalMsg('🏘️ Neu: Drei Dörfer zum Entdecken, mit Leuten zum Reden und Rätseln! Der Weg geht zwischen eurer Burg und dem Stall los. Schaut auf die Karte oben rechts!', 7000));
  if (kid && isSim()) later(5, () => fxGlobalMsg(`🏰 Jeder hat seine eigene Festung im Gepäck! Lauf auf eine freie Wiese und drück ${isTouch ? '🏰' : 'F'}, dann steht sie da.`, 6000));
  if (kid && isSim()) later(75, () => fxGlobalMsg('🏠 Neu: In die Häuser in den Dörfern kann man jetzt hineingehen! Drinnen steht eine Truhe mit Gold 💰. Aber Psst, nicht erwischen lassen!', 7000));
  if (kid && isSim()) later(40, () => fxGlobalMsg('🌾 Neu: Hinter dem Stall wächst Getreide! Mit der Sense mähen, im Stall in den Futtertrog schütten, sonst laufen eure Tiere weg. Und esst genug, sonst bekommt ihr Hunger 🍴!', 8000));
  if (kid && isSim()) later(9, () => { if (!built.axe) fxGlobalMsg('Tipp: Holz gibt es nur noch vom Bäumefällen. Sucht die Axt 🪓 im Wald links neben eurer Burg!', 5000); });
}

// ================= Startmenü =================
$('menuSub').textContent = 'Befreit die Tiere vom bösen Zauberer!';
$('kidHint').textContent = 'Zähmt Tiere mit Äpfeln und bringt sie in euren Stall: Kühe geben Milch, Hühner legen Eier. Füttert sie mit Getreide 🌾 und esst selbst genug! Zauberstab statt Waffen.';

$('btnSingle').onclick = () => { initAudio(); startGame('single'); };
$('btnLocal').onclick = () => { initAudio(); startGame('local'); };
$('btnNet').onclick = () => { $('menuMain').hidden = true; $('menuNet').hidden = false; };
$('btnBack').onclick = () => location.reload();
// ☰ Menü im Spiel: weiterspielen, Mitspieler übers Internet einladen oder zurück zum Startmenü
const gameMenuOpen = () => !$('gameMenu').hidden;
$('menuBtn').onclick = () => {
  const canInvite = mode === 'single' || mode === 'local';
  $('gmInvite').hidden = $('gmInviteInfo').hidden = !canInvite;
  $('gameMenu').hidden = false;
};
$('gmResume').onclick = () => { $('gameMenu').hidden = true; };
$('gmHome').onclick = () => { saveToBrowser(); location.reload(); };
$('gmInvite').onclick = () => {
  // Speichern und neu laden: im Startmenü geht dann gleich "Spiel erstellen" mit diesem Spielstand los
  saveToBrowser();
  const q = new URLSearchParams(location.search);
  q.set('host', '1');
  location.href = location.pathname + '?' + q.toString();
};

// ================= Rucksack, Tipps und Anzeige (Knöpfe oben rechts) =================
// Allein oder zu zweit an einer Tastatur hält ein offenes Fenster das Spiel an, wie das Menü.
const PANELS = ['bagBox', 'tipsBox', 'hudBox', 'padBox'];
const panelOpen = () => PANELS.some((id) => !$(id).hidden);
function closePanels() { PANELS.forEach((id) => ($(id).hidden = true)); $('gameMenu').hidden = true; $('worldMap').hidden = true; }
function openPanel(id) { PANELS.forEach((x) => ($(x).hidden = x !== id)); }
const localPlayer = () => players[me] || players[0];

// ---------- Rucksack ----------
let bagFor = null, bagT = 0;
function toggleBag(p) {
  if (!started) return;
  if (!$('bagBox').hidden && bagFor === p) { $('bagBox').hidden = true; return; }
  bagFor = p;
  fillBag(p);
  openPanel('bagBox');
}
function fillBag(p) {
  $('bagTitle').textContent = mode === 'local' ? `🎒 Rucksack von ${p.name}` : '🎒 Dein Rucksack';
  const icons = MATERIALS.flatMap((m) => Array(p.pack[m]).fill(MAT_ICON[m]));
  $('bagSlots').innerHTML = '';
  for (let k = 0; k < PACK_SIZE; k++) {
    const d = document.createElement('div');
    d.className = 'slot' + (icons[k] ? '' : ' empty');
    d.textContent = icons[k] || '';
    $('bagSlots').appendChild(d);
  }
  const rows = (el, list) => {
    el.innerHTML = '';
    for (const [text, have] of list) {
      const d = document.createElement('div');
      d.textContent = text;
      if (!have) d.className = 'no';
      el.appendChild(d);
    }
  };
  const inPack = MATERIALS.filter((m) => p.pack[m] > 0).map((m) => [`${MAT_ICON[m]} ${MAT_NAME[m]}: ${p.pack[m]}`, true]);
  rows($('bagRows'), [
    [`${packCount(p)} von ${PACK_SIZE} Plätzen voll`, true],
    ...inPack,
    [`🍎 Äpfel für Tiere: ${p.apples}`, p.apples > 0],
  ]);
  // Was fehlt noch? So sieht man gleich, was man sammeln muss
  const need = (b) => {
    if (built[b.id]) return 'hast du ✔';
    const before = b.needBuilt && !built[b.needBuilt] && BUILDS.find((x) => x.id === b.needBuilt);
    if (before) return `erst ${before.icon} ${before.name}`;
    if (b.needDragon && !dragonReady()) return 'erst einen Drachen 🐉';
    const miss = lacking(shopPools(), b.cost);
    return Object.keys(miss).length ? `fehlt noch ${matText(miss)}` : 'genug da! Ab in die Werkstatt';
  };
  rows($('bagTools'), BUILDS.filter((b) => b.tool || b.gear || b.boat).map((b) => [`${b.icon} ${b.name}: ${need(b).replace('Werkstatt', b.boat ? 'Bootswerft' : 'Werkstatt')}`, !!built[b.id]]));
  rows($('bagStore'), MATERIALS.map((m) => [`${MAT_ICON[m]} ${MAT_NAME[m]}: ${store[m]}`, store[m] > 0]));
  const f = forts[p.index];
  rows($('bagFort'), [
    [f.packed ? '📦 Deine Festung ist eingepackt, das Lager trägst du mit.' : `📦 ${fortFill(f)} von ${fortCap(f)} Plätzen voll (${FORT_LEVELS[f.level].name})`, true],
    ...MATERIALS.filter((m) => f.store[m] > 0).map((m) => [`${MAT_ICON[m]} ${MAT_NAME[m]}: ${f.store[m]}`, true]),
    [`🐾 Tiere in der Festung: ${f.packed ? 0 : fortPets(f)} von ${FORT_LEVELS[f.level].pets}`, !f.packed && fortPets(f) > 0],
  ]);
}
$('bagBtn').onclick = () => toggleBag(localPlayer());
$('bagClose').onclick = () => ($('bagBox').hidden = true);

// ---------- Tipps: zuletzt gezeigte Hinweise und Erklärungen ----------
const HELP = () => [
  ['🎮 Steuern', isTouch
    ? 'Links mit dem Kreis laufen. Rechts: 🪄 zaubern, 🔄 Zauber wechseln, 🏰 Festung, 🗺️ Weltkarte. Oben rechts: 🎒 Rucksack, 💡 Tipps, 👁️ Anzeige, ☰ Menü. In der Nachrichten-Box unten blätterst du mit ◀ ▶ zurück, 💬 holt sie wieder her.'
    : 'W A S D oder Pfeiltasten laufen, Leertaste oder Enter zaubern, Q oder Shift Zauber wechseln, F Festung, M Weltkarte, R Rucksack, T Tipps, N ältere Nachrichten in der Box unten, H Anzeige ein und aus, Esc schließt ein Fenster.'],
  ['🕹️ Mit dem Controller', PAD_HELP],
  ['🪄 Zaubern und Schelme', 'Freche Schelme verzauberst du mit deinem Zauberstab. Je mehr du verzauberst, desto höher dein Level und desto besser deine Rüstung. Leuchtende Sachen am Boden geben dir für kurze Zeit einen Extra-Zauber.'],
  ['🐾 Tiere befreien', 'Der böse Zauberer hat Tiere in Käfige gesperrt. Befrei sie und bring sie in deinen Stall neben der Burg. Wilde Tiere kommen mit, wenn du sie mit einem Apfel 🍎 fütterst. Sind alle Tiere frei, wird der Zauberer zum Frosch!'],
  ['🎒 Sammeln und Burglager', `Holz, Steine, Seife, Sternenstaub, Getreide und Gold kommen in deinen Rucksack. Es passen ${PACK_SIZE} Sachen hinein. Auf der Ablagefläche vor eurer Burg fliegt alles ins Burglager.`],
  ['🔨 Werkstatt', 'Neben der Burg ist die Werkstatt. Jedes Bauwerk hat eine eigene Fläche: draufstellen, und wenn im Burglager genug liegt, wird es gebaut. Leuchtet die Fläche gelb, reicht es schon.'],
  ['🪓 Werkzeuge', 'Die Axt 🪓 liegt im Wald links neben eurer Burg, die Spitzhacke ⛏️ beim Teich und die Sense 🌾 hinten am Feld. Ihr könnt sie auch in der Werkstatt bauen. Holz gibt es nur vom Bäumefällen.'],
  ['🍴 Hunger und Bauernhof', 'Wenn du Hunger hast, iss Eier 🥚, Milch 🥛, Äpfel 🍎 oder Brot 🍞. Kühe im Stall geben Milch, Hühner legen Eier. Hinter dem Stall wächst Getreide: mit der Sense mähen und in den Futtertrog schütten, sonst laufen eure Tiere weg. Übriges Getreide im Burglager wird in der Bäckerei zu Brot.'],
  ['🏘️ Dörfer und Rätsel', 'In den Dörfern könnt ihr mit den Leuten reden. Wo ein ❓ auf der Karte ist, wartet ein Rätsel. In die Häuser kann man hineingehen, drinnen steht eine Truhe mit Gold 💰. Aber Psst, nicht erwischen lassen!'],
  ['🏰 Eigene Festung', `Lauf auf eine freie Wiese und drück ${isTouch ? '🏰' : 'F'}, dann steht deine Festung da. Drinnen bist du sicher und bekommst keinen Hunger. In der Mitte kannst du sie ausbauen. Zum Umziehen hineingehen und nochmal drücken.`],
  ['📦 Festungslager', `In deiner Festung ist links vorne die Lager-Fläche 📦. Stell dich drauf, dann kommt dein Rucksack ins Festungslager. Hinein passen ${FORT_LEVELS.slice(1).map((l) => `${l.cap} (${l.name})`).join(', ')} Sachen: je größer die Festung, desto mehr. Zum Bauen und Ausbauen zählt, was im Festungslager und im Burglager liegt.`],
  ['🐉 Drache, Sternenfeuer und Korb', `Mit ${isTouch ? '🔄' : 'Q'} spuckt der Drache Sternenfeuer, das freche Schelme verzaubert. Das geht im Flug und am Boden: neben dem gelandeten Drachen stehen und ${isTouch ? '🔄' : 'Q'} drücken. In der Werkstatt gibt es den Drachenkorb 🧺. Lande, lauf mit deinen Tieren zum Drachen, dann hüpfen sie hinein (5 Hühner, 2 Kühe, 2 Wildschweine, 1 Reh). Bei deiner Festung oder beim Stall hüpfen sie wieder heraus.`],
  ['⛵ Boote und Inseln', `Hinter den Teichwiesen liegt ein großer See mit drei Schatzinseln 🎁. Am Westufer ist die Bootswerft ⚓: Dort baut ihr erst ein Floß 🛶 (${matText({ wood: 5 })}), dann ein Ruderboot 🚣 und zum Schluss ein Segelschiff ⛵. Jedes Boot ist schneller und stärker. Das Floß schafft nur ruhiges Wasser, das Ruderboot kommt durch hohe Wellen 🌊, nur das Segelschiff kommt durch den Strudel 🌀. Neben dem Boot ${talkKey()} drücken: einsteigen. Am Ufer nochmal: aussteigen. Was noch fehlt, steht im Rucksack 🎒.`],
  ['⚓ Hafen und Meer', 'Die ganze Welt ist eine Insel mit Strand rundherum. Ganz im Süden, unter Hügelhausen, ist der Hafen. Das grüne Ruderboot dort dürft ihr einfach nehmen. Segelschiff ⛵ und Dreimaster 🏴‍☠️ baut ihr im Hafen. Je weiter ihr hinausfahrt, desto höher die Wellen: Mit dem Ruderboot kommt ihr zur Muschelinsel, mit dem Segelschiff zum Möwenfelsen und nur mit dem Dreimaster durch den Sturm zur Pirateninsel.'],
  ['🏝️ Ferne Inseln und Ritterboote', 'Weit draußen im Meer liegen drei ferne Inseln: die Sonneninsel 🌻, die Bergkrone 🏔️ und die Eisinsel ❄️. Nur der Dreimaster 🏴‍☠️ kommt so weit, und auf dem offenen Meer schiebt ihn ein kräftiger Wind. Draußen auf dem Meer zeigt die kleine Karte die Seekarte mit allen Inseln. Auf jeder Insel gibt es ein Dorf, Schätze und einen Reisestein. Die Ritterboote ⚔️ grüßen euch, wenn ihr nah heranfahrt.'],
  ['🧗 Hügel, Berge und Klettergurt', 'Hügel könnt ihr einfach hochlaufen. Berge sind zu steil: Dafür braucht ihr einen Klettergurt 🧗 aus der Werkstatt. Mit ihm lauft ihr einfach gegen den Berg und klettert hoch, bis ganz auf den Gipfel, auch auf die Felsberge zu Hause. Über eine Kante von Fels oder Berg lasst ihr euch am Seil wieder herunter. Von Mauern und Treppen geht das nur, wenn ihr den Klettergurt unten links ausgewählt habt, damit niemand aus Versehen herunterfällt.'],
  ['🧰 Werkzeug auswählen', 'Unten links ist eure Werkzeugleiste. Antippen oder Taste E (Spieler 2: Strg rechts), am Controller RB und LB, mit der Tastatur auch 1 bis 6. 🪄 heißt: zaubern, und Axt oder Spitzhacke kommen von selbst, wenn ihr vor einem Baum oder Felsen steht. Wählt ihr bewusst 🪓 Axt, ⛏️ Spitzhacke, 🌾 Sense, 🧗 Klettergurt oder 🪝 Seilwinde, dann habt ihr genau dieses Werkzeug in der Hand.'],
  ['🔨 Boote ausbauen', 'Auf jedem Boot leuchtet an Deck eine Ausbau-Fläche 🔨. Setzt euch ins Boot und drückt die Festungs-Taste (F, 🏰 oder am Controller Y). Bezahlt wird aus dem Burglager. Stufe 1: 🪁 großes Segel und Wimpel (schneller). Stufe 2: 🛡️ starker Rumpf mit Schilden (kommt durch höhere Wellen). Stufe 3: 🐉 Drachenkopf und Sternenkanone (noch schneller, Feuerwerk mit der Wechsel-Taste).'],
  ['🪝 Seilwinde', 'Die Seilwinde baut ihr in der Werkstatt, wenn ihr schon den Klettergurt habt. Auswählen, zu einem Felsen, Berg, einer Burgmauer oder dem Bergfried drehen und die Zauber-Taste drücken: Der Haken fliegt hin und ihr zieht euch hinüber, bis zu 50 Schritte weit. So kommt ihr von Fels zu Fels und sogar oben auf die Mauern der Schelmenburg. Von oben zaubert ihr auf die Schelme unten. Mit Seilwinde oder Klettergurt lasst ihr euch über die Kante wieder herunter.'],
  ['🏰 Bergfried', 'Auf den mittleren Turm eurer Burg führt eine Holztreppe vom linken Wehrgang hinauf. Oben habt ihr den besten Blick!'],
  ['⛰️ Berge und Schätze', 'Die Berge sind aus Felsblöcken. Mit der Spitzhacke ⛏️ haust du Höhlen hinein. In den Bergen sind Schatztruhen 💎 versteckt. Wenn es glitzert, bist du ganz nah!'],
  ['🗺️ Weltkarte und Reisesteine', `Mit ${isTouch ? '🗺️' : 'M'} siehst du die Weltkarte. Die ganze Insel ist offen, rundherum ist Meer. Auf einem Reisestein (blauer Kreis) könnt ihr in ein anderes Gebiet reisen.`],
];
function toggleTips() {
  if (!started) return;
  if (!$('tipsBox').hidden) { $('tipsBox').hidden = true; return; }
  const log = $('tipLog');
  log.innerHTML = '';
  if (!msgLog.length) { const d = document.createElement('div'); d.textContent = 'Noch keine Tipps. Spiel einfach los!'; log.appendChild(d); }
  for (const t of msgLog.slice(0, 12)) { const d = document.createElement('div'); d.textContent = t; log.appendChild(d); }
  const help = $('tipHelp');
  help.innerHTML = '';
  for (const [title, text] of HELP()) {
    const det = document.createElement('details'), sum = document.createElement('summary'), par = document.createElement('p');
    sum.textContent = title;
    par.textContent = text;
    det.append(sum, par);
    help.appendChild(det);
  }
  openPanel('tipsBox');
  $('tipsBox').querySelector('.panel').scrollTop = 0;
}
$('tipsBtn').onclick = toggleTips;
$('tipsClose').onclick = () => ($('tipsBox').hidden = true);

// ---------- Anzeige: Teile ein- und ausblenden (wird im Browser gemerkt) ----------
const HUD_PARTS = [
  ['bars', '❤️ Leben und Hunger'],
  ['stats', '⭐ Level, Herzen und Zauber'],
  ['xp', '🏅 Fortschritt (Äpfel, Tiere, Schätze)'],
  ['pack', '🎒 Rucksack-Zeile'],
  ['store', '🏰 Burglager-Zeile'],
  ['map', '🗺️ Kleine Karte'],
  ['keys', '⌨️ Tastenhilfe'],
];
let hudOff = {};
try { hudOff = JSON.parse(localStorage.getItem('kic-hud') || '{}') || {}; } catch (e) { hudOff = {}; }
function applyHud() {
  for (const [k] of HUD_PARTS) document.body.classList.toggle('no-' + k, !!hudOff[k]);
  document.body.classList.toggle('no-hud', !!hudOff.all);
  $('hudBtn').style.opacity = hudOff.all ? 0.6 : 1;
  try { localStorage.setItem('kic-hud', JSON.stringify(hudOff)); } catch (e) { /* egal */ }
  for (const b of $('hudToggles').children) b.classList.toggle('on', !hudOff[b.dataset.k] && !hudOff.all);
}
for (const [k, label] of HUD_PARTS) {
  const b = document.createElement('button');
  b.className = 'tog';
  b.dataset.k = k;
  b.textContent = label;
  if (k === 'keys') b.classList.add('desk');
  b.onclick = () => {
    if (hudOff.all) { hudOff = {}; for (const [x] of HUD_PARTS) hudOff[x] = x !== k; }   // alles war aus: nur das hier anmachen
    else hudOff[k] = !hudOff[k];
    applyHud();
  };
  $('hudToggles').appendChild(b);
}
$('hudAll').onclick = () => { hudOff = {}; applyHud(); };
$('hudNone').onclick = () => { hudOff = { all: true }; applyHud(); };
$('hudClose').onclick = () => ($('hudBox').hidden = true);
$('hudBtn').onclick = () => { if ($('hudBox').hidden) openPanel('hudBox'); else $('hudBox').hidden = true; };
// H: ganze Anzeige schnell weg und wieder da
function toggleHud() {
  if (!started) return;
  hudOff.all = !hudOff.all;
  applyHud();
  showMsg('msg', hudOff.all ? 'Anzeige aus. Mit H wieder an.' : 'Anzeige wieder an.', 1500);
}
applyHud();

// ---------- Game-Controller ----------
for (const k of Object.keys(PAD_OPTS)) {
  const b = document.createElement('button');
  b.className = 'big';
  b.textContent = padLabel(k);
  b.onclick = () => { cyclePad(k); b.textContent = padLabel(k); };
  $('padOpts').appendChild(b);
}
$('gmPad').onclick = () => { $('gameMenu').hidden = true; openPanel('padBox'); };
$('padClose').onclick = () => ($('padBox').hidden = true);
initGamepads({
  started: () => started,
  mode: () => mode,
  me: () => me,
  players: () => players,
  initAudio,
  onConnect: () => showMsg('msg', '🕹️ Controller verbunden! Linker Stick: laufen, A: zaubern, X: Zauber wechseln, Y: Festung, B: Rucksack, Start: Menü.', 5000),
  action: (i, what) => {
    const p = players[i];
    if (!p || p.source !== 'local') return;
    if (what === 'swap') p.swapReq = true;
    if (what === 'toolNext') p.toolReq = '+';
    if (what === 'toolPrev') p.toolReq = '-';
    if (what === 'fort') p.fortReq = true;
    if (what === 'map') toggleWorldMap(p);
    if (what === 'bag') toggleBag(p);
    if (what === 'tips') toggleTips();
    if (what === 'hud') toggleHud();
    if (what === 'msgs') pageMsg(i);
    if (what === 'menu') $('menuBtn').click();
  },
});

const status = (html) => ($('netStatus').innerHTML = html);
const NET_ERR = {
  'room-not-found': 'Code nicht gefunden.',
  'room-taken': 'Diesen Code gibt es schon, bitte nochmal erstellen.',
  'room-full': 'Das Spiel ist schon voll.',
  'server-unavailable': 'Der Spielserver ist nicht erreichbar.',
};
const netError = (err) => status('😕 Das hat nicht geklappt: ' + (NET_ERR[err?.type] || err?.message || err));

// Sprachchat nur, wenn man ihn im Menü selbst eingeschaltet hat (Standard: aus),
// nur in privaten Räumen mit Code und nur, wenn die Verbindung Sprache kann.
const voiceWanted = () => $('voiceOpt').checked;
$('voiceOpt').onchange = (e) => e.target.blur();   // sonst schaltet die Leertaste im Spiel das Häkchen um
const voiceAllowed = (room) => !!(room && room.isPrivate && room.voice && voiceWanted());

async function hostNet(save) {
  initAudio();
  $('btnHost').disabled = $('btnHostSave').disabled = true;
  const code = randomCode();
  status('Verbinde …');
  try {
    const room = await hostRoom(code, {
      onJoin: (c) => {
        if (conn) { c.close(); return; }
        conn = c;
        // Der Mitspieler übernimmt die Einstellung. voice: ob dieser Raum Sprachchat erlaubt
        conn.send({ t: 'cfg', kid, voice: voiceAllowed(room) });
        startGame('host');
        if (save) applySave(save);
        conn.on('data', (d) => {
          const p2 = players[1];
          // Der Mitspieler sagt, ob er auch sprechen möchte. Nur wenn beide wollen, geht der Sprachchat an.
          if (d.t === 'hi' && d.voice && voiceAllowed(room)) startVoice(room.voice, conn.id, true);
          if (d.t === 'i') p2.input = { fwd: d.f, turn: d.u, attack: !!d.a };
          if (d.t === 'swap') p2.swapReq = true;
          if (d.t === 'fort') p2.fortReq = true;
          if (d.t === 'tool' && typeof d.v === 'string') p2.toolReq = d.v;
          if (d.t === 'travel') travelTo(p2, d.s | 0);
          if (d.t === 'dlg') pickDialog(p2, d.k);
        });
        conn.on('close', () => { stopVoice(); players[1].input = { fwd: 0, turn: 0, attack: false }; showMsg('msg', 'Dein Mitspieler ist weg.', 4000); });
        setInterval(() => conn.open && conn.send(buildSnapshot()), 50);
      },
      onError: netError,
    });
    status(`Sag deinem Mitspieler diesen Code:<br><b>${code}</b><br>Warte auf Mitspieler …`);
  } catch (err) { netError(err); }
}
$('btnHost').onclick = () => hostNet(null);

$('btnJoin').onclick = async () => {
  initAudio();
  const code = $('joinCode').value.trim().toUpperCase();
  if (code.length !== 4) { status('Bitte den Code mit 4 Buchstaben eingeben.'); return; }
  status('Verbinde …');
  try {
    const room = await joinRoom(code, {
      onOpen: (c) => {
        conn = c;
        conn.on('data', (d) => {
          if (d.t === 'cfg') {
            startGame('client');
            const voice = !!d.voice && voiceAllowed(room);
            if (voice) startVoice(room.voice, conn.id, false);   // erst zuhören, dann dem Host Bescheid sagen
            conn.send({ t: 'hi', voice });
          }
          if (d.t === 's' && started) applySnapshot(d);
        });
        conn.on('close', () => { stopVoice(); showMsg('msg', 'Die Verbindung ist weg. Über ☰ Menü neu starten.', 6000); });
      },
      onError: netError,
    });
  } catch (err) { netError(err); }
};

// ================= Spielstand speichern und laden =================
// Automatisch im Browser (alle 20 Sekunden und beim Schließen) und auf Knopfdruck als Datei im Download-Ordner.
// Im Startmenü kann man weiterspielen oder eine gespeicherte Datei laden.
const SAVE_KEY = 'kic-save';
const SAVE_APP = 'knights-in-castles';
const int = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

function makeSave() {
  const s = {
    app: SAVE_APP, v: 1, when: new Date().toISOString(), kid,
    players: players.map((p) => ({ level: p.level, kills: p.kills, lives: Math.max(1, p.lives), apples: p.apples, pack: { ...p.pack }, food: Math.round(p.food ?? 100) })),
  };
  if (kid) {
    Object.assign(s, {
      store: { ...store },
      built: Object.keys(built).filter((k) => built[k]),
      freed: CAGE_SPOTS.map((_, i) => i).filter((i) => !cages.some((c) => c.idx === i && !c.dying)),
      stall: animals.filter((a) => !a.dying && ['stall', 'follow', 'basket', 'hop'].includes(a.state) && !(a.state === 'hop' && a.hop.fort >= 0)).map((a) => a.type),
      stallFood: animals.filter((a) => !a.dying && ['stall', 'follow', 'basket', 'hop'].includes(a.state) && !(a.state === 'hop' && a.hop.fort >= 0)).map((a) => Math.round(a.state === 'stall' ? a.food ?? 100 : 100)),
      fortPets: animals.filter((a) => !a.dying && (a.state === 'fort' || (a.state === 'hop' && a.hop.fort >= 0))).map((a) => [a.state === 'fort' ? a.fort : a.hop.fort, a.type]),
      fortStore: forts.map((f) => ({ ...f.store })),
      trough: farm.trough,
      field: fieldKey(),
      houses: houseKey(),
      forts: fortKey(),
      world: { level: worldState.level, big: Object.keys(worldState.bigFound) },
      caves: CAVES.map((c) => c.state),
      rock: MASSIFS.map(dugKey),
      treasures,
      islands: islandKey(),
      boatLv: boatLevels(),
      far: farKey(),
    });
  }
  s.villages = villageSave();
  return s;
}

function applySave(s) {
  players.forEach((p, i) => {
    const d = s.players?.[i];
    if (!d) return;
    p.level = int(d.level, 0, MAX_LEVEL);
    p.kills = int(d.kills, 0, 9999);
    p.lives = int(d.lives, 1, 5);
    p.apples = int(d.apples, 0, 9);
    p.food = d.food === undefined ? 100 : int(d.food, 0, 100);
    for (const m of MATERIALS) p.pack[m] = int(d.pack?.[m], 0, PACK_SIZE);
    applyLevel(p);
  });
  if (kid) {
    for (const m of MATERIALS) store[m] = int(s.store?.[m], 0, 9999);
    for (const id of s.built || []) if (sites.some((x) => x.b.id === id) && !built[id]) placeBuild(id);
    // befreite Tiere: Käfig weg
    for (const idx of s.freed || []) {
      const c = cages.find((x) => x.idx === idx);
      if (!c) continue;
      scene.remove(c.root);
      cages.splice(cages.indexOf(c), 1);
      if (circles.includes(c.circle)) circles.splice(circles.indexOf(c.circle), 1);
      scene.remove(c.animal.root);
      animals.splice(animals.indexOf(c.animal), 1);
      freed++;
    }
    // Tierfreunde wieder in den Stall
    (s.stall || []).slice(0, 40).forEach((type, k) => {
      if (!PRODUCE[type]) return;
      const food = s.stallFood?.[k] === undefined ? 100 : int(s.stallFood[k], 0, 100);
      const x = STALL.x1 + 2 + Math.random() * (STALL.x2 - STALL.x1 - 4), z = STALL.z1 + 2 + Math.random() * (STALL.z2 - STALL.z1 - 4);
      const a = makeAnimalEntity(type, x, z);
      Object.assign(a, { id: nextId++, heading: Math.random() * 6.28, wanderT: 0, wander: false, fleeT: 0, state: 'stall', prodT: PRODUCE[type][1] / 2, food, starve: 0 });
      animals.push(a);
    });
    if (s.trough !== undefined) { farm.trough = int(s.trough, 0, TROUGH_MAX); showTrough(farm.trough); }
    applyIslandKey(s.islands);
    applyBoatLevels(s.boatLv);
    applyFarKey(s.far);
    refreshStones();
    applyFieldKey(s.field);
    applyHouseKey(s.houses);
    applyFortKey(s.forts);
    forts.forEach((f, i) => {
      let room = fortCap(f);
      for (const m of MATERIALS) { const n = Math.min(room, int(s.fortStore?.[i]?.[m], 0, 9999)); f.store[m] = n; room -= n; }
    });
    (s.fortPets || []).slice(0, 30).forEach(([i, type]) => {
      const f = forts[i];
      if (!f || f.packed || !PRODUCE[type] || fortPets(f) >= FORT_LEVELS[f.level].pets) return;
      const pt = fortPoint(f, (Math.random() - 0.5) * 6, -2 + Math.random() * 3);
      const a = makeAnimalEntity(type, pt.x, pt.z);
      Object.assign(a, { id: nextId++, heading: Math.random() * 6.28, wanderT: 0, wander: false, fleeT: 0, state: 'fort', fort: i, prodT: PRODUCE[type][1] / 2 });
      animals.push(a);
    });
    // Ältere Spielstände: die Welt war schon ganz offen
    setWorldLevel(s.world ? int(s.world.level, 0, WORLD_LEVELS.length - 1) : WORLD_LEVELS.length - 1);
    worldState.bigFound = Object.fromEntries((s.world?.big || []).filter((id) => SECTORS.some((x) => x.id === id)).map((id) => [id, true]));
    players.forEach((p) => { if (!forts[p.index].packed) respawn(p); });
    // Gegrabene Höhlen (ältere Spielstände hatten noch keine)
    MASSIFS.forEach((M, k) => applyDugKey(M, typeof s.rock?.[k] === 'string' ? s.rock[k].slice(0, 200) : ''));
    rockVer++;
    (s.caves || []).forEach((v, k) => {
      const c = CAVES[k];
      if (!c) return;
      // ältere Spielstände: nur geplünderte Schätze zählen, die Höhlen sind dort neu
      let state = Array.isArray(v) ? (v[0] === 2 ? 2 : 0) : Array.isArray(s.rock) ? int(v, 0, 2) : v === 2 ? 2 : 0;
      if (state === 1 && c.M.treasure.solid) state = 0;
      if (state === 0 && !c.M.treasure.solid) state = 1;
      setCaveState(c, state);
    });
    treasures = int(s.treasures, 0, CAVES.length);
    if (freed >= CAGE_SPOTS.length) win();
  }
  villageLoad(s.villages);
  fxGlobalMsg('📂 Spielstand geladen! Weiter geht\'s.', 3500);
}

function saveToBrowser() {
  if (!started || !isSim()) return false;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(makeSave())); return true; } catch { return false; }
}

function saveToFile() {
  if (!started || !isSim()) return;
  const data = makeSave();
  saveToBrowser();
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `Knights-Spielstand_${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showMsg('msg', '💾 Gespeichert! Die Datei liegt in deinem Download-Ordner.', 3500);
  sfx.pickup();
}

setInterval(saveToBrowser, 20000);
addEventListener('pagehide', saveToBrowser);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveToBrowser(); });
$('saveBtn').onclick = (e) => { e.currentTarget.blur(); saveToFile(); };

function readSave(text) {
  try {
    const s = JSON.parse(text);
    if (s?.app === SAVE_APP && Array.isArray(s.players) && s.players.length) return s;
  } catch { /* keine gültige Datei */ }
  return null;
}

function saveSummary(s) {
  const d = new Date(s.when);
  const when = isNaN(d) ? '' : `${d.toLocaleDateString('de-DE')} um ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
  const lvl = Math.max(...s.players.map((p) => int(p.level, 0, MAX_LEVEL))) + 1;
  const parts = [`${s.players.length === 1 ? '1 Spieler' : '2 Spieler'}`, `Level ${lvl}`];
  parts.push(`🐾 ${(s.freed || []).length} befreit`, `💎 ${s.treasures || 0} Schätze`);
  return `Gespeichert am ${when} · ${parts.join(' · ')}`;
}

function continueFrom(s) {
  initAudio();
  startGame(s.players.length >= 2 && !isTouch ? 'local' : 'single');
  applySave(s);
}

{
  let saved = null;
  try { saved = readSave(localStorage.getItem(SAVE_KEY)); } catch { /* egal */ }
  if (saved) {
    $('saveBox').hidden = false;
    $('saveInfo').textContent = saveSummary(saved);
    $('btnContinue').onclick = () => continueFrom(saved);
    // Übers Internet: auch mit dem gespeicherten Spiel, nicht nur mit einem neuen
    $('btnHostSave').hidden = $('hostSaveInfo').hidden = false;
    $('hostSaveInfo').textContent = saveSummary(saved);
    $('btnHost').textContent = '🏰 Neues Spiel erstellen';
    $('btnHostSave').onclick = () => hostNet(saved);
  }
  // Aus dem Menü im Spiel "Mitspieler einladen" gewählt: gleich mit dem Spielstand ein Internetspiel erstellen
  const q = new URLSearchParams(location.search);
  if (q.has('host')) {
    q.delete('host');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : ''));
    $('menuMain').hidden = true;
    $('menuNet').hidden = false;
    hostNet(saved);
  }
  $('btnLoadFile').onclick = () => $('loadFile').click();
  $('loadFile').onchange = async () => {
    const f = $('loadFile').files[0];
    if (!f) return;
    const s = readSave(await f.text());
    if (s) continueFrom(s);
    else {
      if (!saved) $('btnContinue').style.display = 'none';
      $('saveBox').hidden = false;
      $('saveInfo').textContent = '😕 Das ist keine Spielstand-Datei von Knights in Castles.';
    }
  };
}

// Zum Testen: mit ?debug in der Adresse kommt man an das Spiel heran
if (location.search.includes('debug')) window.kic = { dragons: dragonDebug, boats: boatDebug, villages: { talkTo, pickDialog, save: villageSave, ...villageDebug }, players: () => players, items, TREES, CAVES, placeBuild, useTool, blockedSpot, solidAt, fallen, built, store, attack, makeSave, far: farDebug, farKey, farH, rockTop, farm, animals, mowGrain, applySave, HOUSES, forts, fortAction, worldState, setWorldLevel, stones, travelTo, adventures, get treasures() { return treasures; },
  enemies, projectiles, shoot, lineBlocked, get wizard() { return wizard; }, PUZZLES, dragonList, fortFill, fortCap, tryBuild, sites };

// ================= Spielschleife =================
const clock = new THREE.Clock();
const menuCam = new THREE.PerspectiveCamera(55, 1, 0.1, 1500);
let menuT = 0;

let lastFrame = performance.now();
function tick() {
  lastFrame = performance.now();
  const dt = Math.min(clock.getDelta(), 0.05);
  pollGamepads(dt);
  // Allein oder zu zweit an einer Tastatur hält das offene Menü das Spiel an
  if (!((gameMenuOpen() || panelOpen()) && (mode === 'single' || mode === 'local'))) step(dt);
  if (bagFor && !$('bagBox').hidden && (bagT -= dt) < 0) { bagT = 0.5; fillBag(bagFor); }   // Rucksack offen: Inhalt aktuell halten
  render();
  requestAnimationFrame(tick);
}

// Wer ein Netzwerkspiel erstellt hat, rechnet weiter, auch wenn sein Fenster gerade im Hintergrund ist
setInterval(() => {
  if (mode === 'host' && performance.now() - lastFrame > 200) { clock.getDelta(); step(0.05); }
}, 50);

function step(dt) {
  if (started) {
    if (isSim()) {
      for (const t of [...pending]) {
        t.t -= dt;
        if (t.t <= 0) { pending.splice(pending.indexOf(t), 1); t.fn(); }
      }
      players.forEach((p) => { if (p.source === 'local') readLocalInput(p); });
      players.forEach((p) => updatePlayerLogic(p, dt));
      assignTargets();
      [...enemies].forEach((e) => updateEnemyLogic(e, dt));
      [...animals].forEach((c) => updateAnimalLogic(c, dt));
      players.forEach((p) => (p.justAttacked = false));
      updateProjectiles(dt);
      spawnApples(dt);
      spawnMaterials(dt);
      updateBuildLogic(dt);
      if (kid) { updateHunger(dt); growField(dt); updateHouses(dt); updateForts(dt); updateWorldGrowth(); }
      updateTrees(dt);
      updateCaves(dt);
      updateCages(dt);
      updateWizardLogic(dt);
      updateVillages(dt, players);
      updateDragons(dt, players);
      if (kid) { updateBasket(); updateBoats(dt, players); updateFarIslands(dt, players); }
      updateItems(dt);
      poseItems(dt);
      enemies.forEach((e) => poseEnemy(e, dt));
      animals.forEach((c) => poseAnimal(c, dt));
      cages.forEach((c) => poseCage(c, dt));
      poseWizard(wizard, dt);
    } else {
      if (conn?.open) sendInput();
      smoothRemote(dt);
      remote.enemies.forEach((e) => poseEnemy(e, dt));
      remote.animals.forEach((c) => poseAnimal(c, dt));
      remote.cages.forEach((c) => poseCage(c, dt));
      bigBubbles.forEach((b) => moveBubble(b, dt));
      poseWizard(wizard, dt);
      remote.items.forEach((it) => { it.t += dt; it.model.rotation.y += dt * 2; it.model.position.y = 0.9 + Math.sin(it.t * 3) * 0.15; });
    }
    players.forEach((p) => posePlayer(p, dt));
    players.forEach(spectate);
    poseBuilds(dt);
    poseCaves(dt);
    poseHouses(dt);
    poseForts(dt);
    if (kid) poseStones(dt);
    poseVillages(dt, players);
    poseDragons(dt, isSim());
    poseBoats(dt, isSim());
    poseFarIslands(dt, players.map((q) => q.root.position));
    updateFallers(dt);
  }
  updateFrogs(dt);
  updateWorld(dt);
  updateFloaters(scene, dt);
}

// Schatten nur rund um die Spieler berechnen: schärfer und schneller
const shadowFocus = new THREE.Vector3();
function followShadows() {
  const ps = started ? players.filter((p) => !p.out) : [];
  let size = 60;
  if (!ps.length) shadowFocus.set(0, 0, -20);
  else {
    shadowFocus.set(0, 0, 0);
    ps.forEach((p) => shadowFocus.add(p.root.position));
    shadowFocus.divideScalar(ps.length);
    if (ps.length > 1) size = Math.max(60, ps[0].root.position.distanceTo(ps[1].root.position) / 2 + 40);
  }
  if (!started) size = 160;
  const cam = sun.shadow.camera;
  if (cam.right !== size) { cam.left = cam.bottom = -size; cam.right = cam.top = size; cam.updateProjectionMatrix(); }
  sun.target.position.copy(shadowFocus);
  sun.position.copy(shadowFocus).addScaledVector(SUN_DIR, 150);
}

function render() {
  fitRenderer();
  followShadows();
  const { w, h } = viewSize();
  if (!started) {
    // Langsamer Flug um die Welt hinter dem Menü
    menuT += 0.0008;
    menuCam.position.set(Math.sin(menuT) * 110, 45, -20 + Math.cos(menuT) * 110);
    menuCam.lookAt(0, 5, -40);
    setGrassFocus(0, 40);
    menuCam.aspect = w / h;
    menuCam.updateProjectionMatrix();
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, menuCam);
  } else if (mode === 'local') {
    // Geteilter Bildschirm: links Spieler 1, rechts Spieler 2
    const half = Math.floor(w / 2);
    renderer.setScissorTest(true);
    players.forEach((p, i) => {
      setGrassFocus(p.root.position.x, p.root.position.z);
      renderer.setViewport(i * half, 0, half, h);
      renderer.setScissor(i * half, 0, half, h);
      p.cam.aspect = half / h;
      p.cam.updateProjectionMatrix();
      renderer.render(scene, p.cam);
    });
  } else {
    const p = players[me];
    const fp = p.out ? (players.find((q) => !q.out) || p) : p;
    setGrassFocus(fp.root.position.x, fp.root.position.z);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    p.cam.aspect = w / h;
    p.cam.updateProjectionMatrix();
    renderer.render(scene, p.cam);
  }
}

window.game = { get players() { return players; }, enemies, animals, items, keys, startGame, step, render, renderer };   // zum Ausprobieren in der Konsole
tick();
window.kicReady = true;   // Startsignal für die Meldung "Browser zu alt" in index.html
document.getElementById('oldBrowser').hidden = true;
