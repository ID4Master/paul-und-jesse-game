// ================= Ferne Inseln und Ritterboote =================
// Weit draußen im Meer (nur mit dem Dreimaster) liegen drei weitere Inseln: Sonneninsel, Bergkrone und Eisinsel.
// Jede hat ein Dorf, einen Reisestein und Schätze. Hügel kann man hochlaufen, Berge nur mit dem Klettergurt.
// Auf dem Meer fahren Ritterboote ihre Runden. Wer ihnen nahe kommt, wird gegrüßt (und bekommt beim ersten Mal Gold).
import * as THREE from '../lib/three.module.js';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';
import { std, mesh, circles } from './util.js';
import { FAR, farH, farSlope, farDist, farIsland, STEEP, coastPoint, coastDist, COAST } from './map.js';
import { addHouse, addWell, addHay, addFlag, HOUSES } from './world.js';
import { makeShip, makeChest, addPalm, seaMovers } from './boats.js';
import { grassTex } from './textures.js';

let api = null;
let time = 0;
const chests = [];
const found = {};
const beams = [];
const ships = [];

// Eigener Zufall, damit Host und Mitspieler genau gleiche Inseln haben
function seeded(seed) {
  let s = Math.floor(seed * 7919) % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Reisesteine auf den Inseln (main.js baut sie wie die anderen Reisesteine)
export const FAR_SECTORS = FAR.map((I) => ({ id: 'far_' + I.id, island: I.id, name: I.name, icon: I.icon, far: true,
  x: I.x, z: I.z, sx: I.vx + 6, sz: I.vz + 9 }));

// ---------- Gelände ----------
const SAND = new THREE.Color(0xe2cf9f), SNOWSAND = new THREE.Color(0xd8d6cc), ROCK = new THREE.Color(0x6e6862), SNOW = new THREE.Color(0xf4f7fa), DIRT = new THREE.Color(0xb08a5c);
function buildTerrain(I, group, low) {
  const step = low ? 3.4 : 2.4;   // die Inseln sind groß: etwas gröberes Gitter, damit das Spiel schnell bleibt
  const size = 2 * (I.r * 1.25 + 8), n = Math.round(size / step);
  const geo = new THREE.PlaneGeometry(size, size, n, n);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), base = new THREE.Color(I.ground);
  const rnd = seeded(I.seed + 5);
  const peak = Math.max(1, ...I.mounts.map((m) => m[3]));
  // Erst alle Höhen ausrechnen, dann die Steilheit aus den Nachbarpunkten (viel schneller als farSlope für jeden Punkt)
  const H = new Float32Array(pos.count), D = new Float32Array(pos.count);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k) + I.x, z = pos.getZ(k) + I.z;
    D[k] = farDist(x, z);
    H[k] = D[k] < 0 ? farH(x, z) : 0;
  }
  const row = n + 1;
  const slopeAt = (k) => {
    const i = k % row, j = (k / row) | 0;
    const l = H[k - (i > 0 ? 1 : 0)], r = H[k + (i < n ? 1 : 0)], u = H[k - (j > 0 ? row : 0)], d = H[k + (j < n ? row : 0)];
    return Math.hypot(r - l, d - u) / (2 * step);
  };
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k) + I.x, z = pos.getZ(k) + I.z;
    const d = D[k];
    let y;
    if (d >= 0) {
      y = 0.06 - Math.min(d, 30) * 0.3;   // unter Wasser tiefer (so verläuft die Wasserlinie genau an der Küste)
      c.copy(SAND);
    } else {
      const h = H[k], s = slopeAt(k);
      y = Math.max(h + 0.08, 0.06 + Math.min(0.06, -d * 0.04));
      const vd = Math.hypot(x - I.vx, z - I.vz);
      if (d > -5) c.copy(I.snow ? SNOWSAND : SAND);
      else if (vd < I.village.r - 2) c.copy(DIRT).offsetHSL(0, 0, (rnd() - 0.5) * 0.04);
      else if (s >= STEEP) {
        c.copy(ROCK).offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
        if (h > peak * (I.snow ? 0.45 : 0.72)) c.lerp(SNOW, 0.85);
      } else {
        c.copy(base).offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.06 + Math.min(0.08, h * 0.01));
        if (I.snow) c.lerp(SNOW, 0.55 + rnd() * 0.25);
        else if (I.mounts.length && h > peak * 0.8) c.lerp(SNOW, 0.8);   // flacher Gipfel: Schnee
        if (d > -8) c.lerp(I.snow ? SNOWSAND : SAND, (d + 8) / 3 * 0.6);
      }
    }
    pos.setY(k, y);
    uv.setXY(k, x / 7, z / 7);
    colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.translate(I.x, 0, I.z);
  geo.computeVertexNormals();
  const tex = grassTex.clone();
  tex.repeat.set(1, 1);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  const m = new THREE.Mesh(geo, std(0xffffff, { vertexColors: true, map: tex }));
  m.receiveShadow = true;
  m.castShadow = !low;
  group.add(m);
}

// Freie Stelle auf der Insel: Land, nicht zu steil, nicht im Dorf
function landSpots(I, count, rnd, ok) {
  const out = [];
  for (let t = 0; t < count * 30 && out.length < count; t++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * I.r * 1.15;
    const x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r;
    if (farDist(x, z) > -7) continue;
    if (Math.hypot(x - I.vx, z - I.vz) < I.village.r + 5) continue;
    if (I.chests.some((c) => Math.hypot(x - c.x, z - c.z) < 5)) continue;
    if (FAR_SECTORS.some((s) => s.island === I.id && Math.hypot(x - s.sx, z - s.sz) < 5)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 3)) continue;
    if (ok && !ok(x, z)) continue;
    out.push({ x, z, y: farH(x, z), s: 0.8 + rnd() * 0.6, a: rnd() * 6.28 });
  }
  return out;
}

const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
function instanced(group, geo, mat, spots, place) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  spots.forEach((sp, k) => { place(sp, k); im.setMatrixAt(k, m4.compose(v4, q4, s4)); });
  if (!spots.length) im.setMatrixAt(0, m4.makeScale(0, 0, 0));
  im.castShadow = true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  group.add(im);
  return im;
}

function buildTrees(I, group, low) {
  const rnd = seeded(I.seed + 11);
  const spots = landSpots(I, low ? 220 : 480, rnd, (x, z) => farSlope(x, z) < 0.7);
  for (const t of spots) circles.push({ x: t.x, z: t.z, r: 0.45 * t.s });
  if (I.id === 'sonne') {
    // Laubbäume und Sonnenblumen
    instanced(group, new THREE.CylinderGeometry(0.28, 0.42, 3, 7), std(0x6b4a30), spots, (t) => { v4.set(t.x, t.y + 1.5 * t.s, t.z); q4.identity(); s4.setScalar(t.s); });
    const crowns = instanced(group, new THREE.IcosahedronGeometry(2.1, 1), std(0xffffff, { flatShading: true }), spots, (t) => { v4.set(t.x, t.y + 4.2 * t.s, t.z); q4.setFromAxisAngle(up, t.a); s4.setScalar(t.s); });
    const col = new THREE.Color();
    spots.forEach((t, k) => crowns.setColorAt(k, col.setHSL(0.22 + rnd() * 0.08, 0.5, 0.3 + rnd() * 0.1)));
    const flowers = landSpots(I, low ? 350 : 900, rnd, (x, z) => farSlope(x, z) < 0.6);
    instanced(group, new THREE.CylinderGeometry(0.04, 0.05, 1.3, 5), std(0x558b2f), flowers, (f) => { v4.set(f.x, f.y + 0.65, f.z); q4.identity(); s4.setScalar(f.s); });
    instanced(group, new THREE.CylinderGeometry(0.28, 0.28, 0.08, 10).rotateX(Math.PI / 2.4), std(0xffc107, { emissive: 0x332200 }), flowers, (f) => { v4.set(f.x, f.y + 1.32 * f.s, f.z); q4.setFromAxisAngle(up, f.a); s4.setScalar(f.s); });
    return;
  }
  // Tannen (auf der Eisinsel mit Schnee)
  instanced(group, new THREE.CylinderGeometry(0.22, 0.35, 2.4, 7), std(0x5b3d26), spots, (t) => { v4.set(t.x, t.y + 1.2 * t.s, t.z); q4.identity(); s4.setScalar(t.s); });
  const leafs = [[2.2, 3, 3.0], [1.6, 2.6, 4.4], [1.0, 2.2, 5.6]];
  leafs.forEach(([r, h, y], j) => {
    const im = instanced(group, new THREE.ConeGeometry(r, h, 8), std(0xffffff, { flatShading: true }), spots, (t) => { v4.set(t.x, t.y + y * t.s, t.z); q4.setFromAxisAngle(up, t.a); s4.setScalar(t.s); });
    const col = new THREE.Color();
    spots.forEach((t, k) => im.setColorAt(k, I.snow && j === 2 ? col.setHex(0xf4f7fa) : col.setHSL(0.3 + (k % 5) * 0.012, 0.45, I.snow ? 0.24 : 0.2)));
  });
}

// Felsbrocken auf den Bergen und am Strand
function buildBoulders(I, group) {
  const rnd = seeded(I.seed + 17);
  const spots = landSpots(I, 220, rnd, (x, z) => farSlope(x, z) >= STEEP || farDist(x, z) > -10);
  instanced(group, new THREE.IcosahedronGeometry(0.8, 0), std(0x9e9a92, { flatShading: true }), spots, (b) => { v4.set(b.x, b.y + 0.2, b.z); q4.setFromAxisAngle(up, b.a); s4.set(b.s, b.s * 0.7, b.s * 1.1); });
}

function label(text, w = 4) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#5d4037';
  ctx.fillRect(4, 4, 504, 120);
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe082';
  ctx.fillText(text, 256, 84);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
}

function buildVillage(I, group) {
  const { vx, vz } = I;
  const roofs = { sonne: [0xe65100, 0xf9a825, 0xc62828, 0x8d6e63], berg: [0x8e1b1b, 0x37474f, 0x8e1b1b, 0x5d4037], eis: [0x1565c0, 0x455a64, 0x00838f, 0x283593] }[I.id];
  addHouse(group, vx - 10, vz - 9, 6, 5, roofs[0]);
  addHouse(group, vx, vz - 10.5, 7, 6, roofs[1]);
  addHouse(group, vx + 10, vz - 9, 6, 5, roofs[2]);
  addHouse(group, vx - 11, vz + 6, 5, 5, roofs[3], { loot: false });
  addWell(group, vx + 2, vz + 1);
  if (I.id === 'sonne') { addHay(group, vx + 9, vz + 5); addHay(group, vx + 10.5, vz + 6.6); }
  if (I.id === 'berg') { addFlag(group, vx - 5, 0, vz - 4, 0xc62828, 1.3); addFlag(group, vx + 6, 0, vz - 4, 0xffd54f, 1.3); }
  if (I.id === 'eis') for (const [dx, dz] of [[8, 4], [9.5, 2.5]]) { group.add(mesh(new THREE.SphereGeometry(0.9, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xf4f7fa), vx + dx, 0, vz + dz)); circles.push({ x: vx + dx, z: vz + dz, r: 0.9 }); }
  // Schild am Dorfplatz
  const post = std(0x6d4c30);
  const sx = vx - 4, sz = vz + 7;
  group.add(mesh(new THREE.BoxGeometry(0.2, 3, 0.2), post, sx - 1.8, 1.5, sz), mesh(new THREE.BoxGeometry(0.2, 3, 0.2), post, sx + 1.8, 1.5, sz));
  circles.push({ x: sx - 1.8, z: sz, r: 0.2 }, { x: sx + 1.8, z: sz, r: 0.2 });
  const sign = label(`${I.icon} ${I.name}`);
  sign.position.set(sx, 2.7, sz);
  group.add(sign);
}

// Leuchtfeuer: ein Turm mit Licht (der hohe Lichtstrahl am Himmel ist weg, Robert wollte ihn nicht mehr)
function buildBeacon(I, scene, group) {
  const bx = I.vx + 13, bz = I.vz + 4;
  const stone = std(0xbdb6a6);
  group.add(mesh(new THREE.CylinderGeometry(0.9, 1.2, 5, 10), stone, bx, 2.5, bz));
  group.add(mesh(new THREE.CylinderGeometry(1.3, 1.0, 0.5, 10), std(0x5d4037), bx, 5.2, bz));
  circles.push({ x: bx, z: bz, r: 1.2 });
  const fire = new THREE.Mesh(new THREE.OctahedronGeometry(0.8), new THREE.MeshBasicMaterial({ color: I.beam }));
  fire.position.set(bx, 6.1, bz);
  group.add(fire);
  beams.push({ fire });
}

function buildChests(I, group) {
  for (const c of I.chests) {
    const y = farH(c.x, c.z);
    const g = makeChest();
    g.position.set(c.x, y, c.z);
    g.rotation.y = Math.atan2(I.vx - c.x, I.vz - c.z);
    group.add(g);
    if (c.peak) {
      // Gipfelfahne und Adlernest
      group.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.5, 6), std(0x5d4037), c.x - 1.6, y + 2.25, c.z - 1.2));
      const fl = mesh(new THREE.PlaneGeometry(1.6, 1), std(I.beam, { side: THREE.DoubleSide }), c.x - 0.8, y + 4, c.z - 1.2);
      group.add(fl);
      const nest = mesh(new THREE.TorusGeometry(0.9, 0.3, 6, 14), std(0x795548), c.x + 1.6, y + 0.3, c.z + 1);
      nest.rotation.x = Math.PI / 2;
      group.add(nest);
      for (let k = 0; k < 3; k++) group.add(mesh(new THREE.SphereGeometry(0.2, 8, 6), std(0xfafafa), c.x + 1.4 + k * 0.22, y + 0.35, c.z + 1 + (k % 2) * 0.2));
    }
    chests.push({ c, g, y, open: false, t: 0 });
  }
}

// Alles, was sich nicht bewegt, mit gleichem Material zusammenfassen (wenig Zeichenaufrufe)
function mergeGroup(group, keep) {
  const by = new Map();
  for (const m of [...group.children]) {
    if (!m.isMesh || m.isInstancedMesh || keep.has(m) || m.material.transparent || m.material.vertexColors) continue;
    const key = m.material.uuid + '|' + Object.keys(m.geometry.attributes).sort().join(',');
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(m);
  }
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => { m.updateMatrixWorld(true); return (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld); });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const big = new THREE.Mesh(merged, list[0].material);
    big.castShadow = big.receiveShadow = true;
    list.forEach((m) => group.remove(m));
    group.add(big);
  }
}

export function buildFarIslands(scene, { low = false } = {}) {
  for (const I of FAR) {
    const group = new THREE.Group();
    scene.add(group);
    I.group = group;
    buildTerrain(I, group, low);
    const before = new Set(group.children);
    buildVillage(I, group);
    buildBeacon(I, scene, group);
    buildChests(I, group);
    // Dächer und Schornsteine (verschwinden, wenn man im Haus ist) nicht zusammenfassen
    const keep = new Set(before);
    for (const h of HOUSES_OF(group)) h.hide.forEach((m) => keep.add(m));
    mergeGroup(group, keep);
    buildTrees(I, group, low);
    buildBoulders(I, group);
    if (I.id === 'sonne') for (let k = 0; k < 24; k++) { const a = k * 0.27 + 1.9, rr = I.r * 0.84; const x = I.x + Math.cos(a) * rr, z = I.z + Math.sin(a) * rr; if (farDist(x, z) < -6) addPalm(group, x, z, farH(x, z)); }
  }
}
// Häuser, die in diese Gruppe gebaut wurden
const HOUSES_OF = (group) => HOUSES.filter((h) => h.hide.some((m) => m.parent === group));

// ---------- Ritterboote ----------
function knightSail() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#b71c1c';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillRect(64, 64, 64, 64);
  ctx.font = '60px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🛡️', 64, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Ein Ritter als ein einziges Objekt (wenig Zeichenaufrufe): Teile mit Farben zusammengefügt
function part(geo, color, x, y, z, rx = 0) {
  if (rx) geo.rotateX(rx);
  geo.translate(x, y, z);
  const c = new THREE.Color(color), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { arr[k * 3] = c.r; arr[k * 3 + 1] = c.g; arr[k * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
function knightParts(x, z, tabard, face = 0) {
  const steel = 0xb0b6bc, skin = 0xe0ac80;
  const ps = [
    part(new THREE.BoxGeometry(0.17, 0.85, 0.2), steel, -0.11, 0.42, 0), part(new THREE.BoxGeometry(0.17, 0.85, 0.2), steel, 0.11, 0.42, 0),
    part(new THREE.CylinderGeometry(0.27, 0.23, 0.65, 10), steel, 0, 1.2, 0),
    part(new THREE.BoxGeometry(0.42, 0.62, 0.05), tabard, 0, 1.12, 0.2),
    part(new THREE.SphereGeometry(0.17, 10, 8), skin, 0, 1.72, 0),
    part(new THREE.SphereGeometry(0.19, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), steel, 0, 1.76, 0),
    part(new THREE.ConeGeometry(0.07, 0.35, 6), tabard, 0, 2.05, -0.02),
    part(new THREE.BoxGeometry(0.13, 0.6, 0.13), steel, -0.33, 1.2, 0), part(new THREE.BoxGeometry(0.13, 0.62, 0.13), steel, 0.33, 1.55, 0.1, -0.5),
    part(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 14), tabard, -0.42, 1.15, 0.12, Math.PI / 2),
    part(new THREE.BoxGeometry(0.06, 0.9, 0.04), 0xdfe3e6, 0.36, 2.15, 0.25),
  ];
  const rot = new THREE.Matrix4().makeRotationY(face).setPosition(x, 0, z);
  return ps.map((g) => g.applyMatrix4(rot));
}
const KNIGHTS = [
  { name: 'Löwenherz', around: 'berg', R: 345, dir: 1, ph: 0, speed: 5, tabard: 0xc62828 },
  { name: 'Adlerflügel', around: 'berg', R: 365, dir: -1, ph: 2.2, speed: 4.5, tabard: 0x1565c0 },
  { name: 'Sonnenstrahl', around: 'sonne', R: 330, dir: 1, ph: 1, speed: 5, tabard: 0xf9a825 },
  { name: 'Eisbrecher', around: 'eis', R: 325, dir: -1, ph: 4, speed: 4.5, tabard: 0x00838f },
  { name: 'Burgwache', around: 'home', R: 115, dir: 1, ph: 0.6, speed: 5, tabard: 0x6a1b9a },
];
const TIPS = {
  berg: 'Auf der Bergkrone liegt ganz oben auf dem Berg ein Adlernest mit einem großen Schatz. Ohne Klettergurt 🧗 kommt da aber keiner hoch!',
  sonne: 'Auf der Sonneninsel gibt es viele Hügel. Die kann jeder hochlaufen. Auf dem höchsten Hügel soll ein Schatz liegen!',
  eis: 'Auf der Eisinsel ist es bitterkalt. Auf dem großen Schneeberg wartet ein Gipfelschatz, aber nur wer klettern kann, kommt hinauf.',
  home: 'Wir bewachen eure Insel! Schaut auf die Seekarte 🗺️ (die kleine Karte oben rechts), dann findet ihr die fernen Inseln.',
};

function shipPos(k, t) {
  if (k.around === 'home') {
    const a = k.ph + k.dir * t * k.speed / (COAST.c + k.R);
    return coastPoint(a, k.R);
  }
  const I = FAR.find((i) => i.id === k.around);
  const a = k.ph + k.dir * t * k.speed / k.R;
  return { x: I.x + Math.cos(a) * k.R, z: I.z + Math.sin(a) * k.R };
}
const clock = () => (Date.now() / 1000) % 100000;   // auf beiden Geräten gleich: die Ritterboote sind überall an derselben Stelle

export function initKnightShips(scene, a) {
  api = a;
  const sail = knightSail();
  const mat = std(0xffffff, { vertexColors: true, roughness: 0.6, metalness: 0.3 });
  for (const k of KNIGHTS) {
    const root = new THREE.Group();
    const m = makeShip(0x7b1f1f, 1, sail);
    m.scale.setScalar(1.25);
    root.add(m);
    // drei Ritter an Deck und Schilde an der Reling
    const geos = [...knightParts(-0.55, 0.9, k.tabard, 0.3), ...knightParts(0.6, 0.4, k.tabard, -0.4), ...knightParts(0, -1.7, k.tabard, 0)];
    for (const s of [-1, 1]) for (let n = 0; n < 4; n++) geos.push(part(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12).rotateZ(Math.PI / 2), n % 2 ? k.tabard : 0xfafafa, s * 1.45, 1.3, -1.9 + n * 1.1));
    const crew = new THREE.Mesh(mergeGeometries(geos, false), mat);
    crew.position.y = 1.0;
    crew.scale.setScalar(1.25);
    crew.castShadow = true;
    root.add(crew);
    scene.add(root);
    const mover = { x: 0, z: 0, r: 2.9 };
    seaMovers.push(mover);
    ships.push({ k, root, m, mover, greet: [0, 0], gift: [false, false], x: 0, z: 0, yaw: 0 });
  }
}

// ---------- Jedes Bild (auf jedem Gerät) ----------
export function poseFarIslands(dt, viewers) {
  time += dt;
  const t = clock();
  for (const s of ships) {
    const p = shipPos(s.k, t), n = shipPos(s.k, t + 0.5);
    s.x = p.x; s.z = p.z;
    s.yaw = Math.atan2(n.x - p.x, n.z - p.z);
    s.mover.x = p.x; s.mover.z = p.z;
    const near = viewers.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < 280);
    s.root.visible = near;
    if (!near) continue;
    s.root.position.set(p.x, -0.45 + Math.sin(time * 1.4 + s.k.ph) * 0.06, p.z);
    s.root.rotation.set(Math.sin(time * 1.1 + s.k.ph) * 0.03, s.yaw, Math.sin(time * 1.3 + s.k.ph) * 0.04);
    const u = s.m.userData;
    if (u.flag) u.flag.rotation.x = Math.sin(time * 6 + s.k.ph) * 0.25;
  }
  for (const I of FAR) I.group.visible = viewers.some((v) => Math.hypot(v.x - I.x, v.z - I.z) < I.r + 300);
  beams.forEach((b) => { b.fire.rotation.y += dt * 2; });
  for (const c of chests) {
    const { lid, glow } = c.g.userData;
    c.t += dt;
    lid.rotation.x += ((c.open ? -1.9 : 0) - lid.rotation.x) * Math.min(1, dt * 4);
    glow.intensity = c.open ? 0 : 1.2 + Math.sin(c.t * 3) * 0.6;
  }
}

// ---------- Spiel-Logik (nur auf dem Gerät, das das Spiel rechnet) ----------
export function updateFarIslands(dt, players) {
  const now = performance.now() / 1000;
  for (const p of players) {
    if (p.dead || p.out) continue;
    const pos = p.root.position;
    // Insel entdeckt?
    if (p.boat == null && farDist(pos.x, pos.z) < -1) {
      const I = farIsland(pos.x, pos.z);
      if (I && !found[I.id]) {
        found[I.id] = true;
        api.found(I, p);
      }
    }
    // Ritterboote grüßen
    for (const s of ships) {
      if (Math.hypot(pos.x - s.x, pos.z - s.z) > 16 || s.greet[p.index] > now) continue;
      s.greet[p.index] = now + 40;
      const gift = !s.gift[p.index];
      s.gift[p.index] = true;
      api.greet(p, s, `⚔️ Ritterboot „${s.k.name}“: Ahoi! ${TIPS[s.k.around]}`, gift);
    }
  }
  // Schatztruhen
  for (const c of chests) {
    if (c.open) continue;
    const p = players.find((q) => !q.dead && !q.out && q.boat == null && Math.hypot(q.root.position.x - c.c.x, q.root.position.z - c.c.z) < 1.9 && Math.abs(q.root.position.y - c.y) < 2.5);
    if (!p) continue;
    c.open = true;
    api.loot(c.c, p, { x: c.c.x, z: c.c.z }, chests.filter((q) => !q.open).length);
  }
}

export const farFound = (id) => !!found[id];
export const farLooted = () => chests.filter((c) => c.open).length;
export const farFoundCount = () => FAR.filter((I) => found[I.id]).length;

// ---------- Speichern und Netzwerk ----------
export const farKey = () => ({ f: FAR.filter((I) => found[I.id]).map((I) => I.id), c: chests.map((c) => (c.open ? 1 : 0)).join('') });
export function applyFarKey(k) {
  if (!k || typeof k !== 'object') return;
  for (const I of FAR) found[I.id] = Array.isArray(k.f) && k.f.includes(I.id);
  if (typeof k.c === 'string') chests.forEach((c, n) => (c.open = k.c[n] === '1'));
}
export function resetFarIslands() {
  for (const I of FAR) found[I.id] = false;
  for (const c of chests) c.open = false;
  for (const s of ships) { s.greet = [0, 0]; s.gift = [false, false]; }
}

// ---------- Karte ----------
export const farMapMarks = () => [
  ...chests.filter((c) => !c.open && found[c.c.island.id]).map((c) => ({ x: c.c.x, z: c.c.z, icon: '🎁' })),
  ...ships.map((s) => ({ x: s.x, z: s.z, icon: '⚔️' })),
];
// Seekarte für die kleine Karte, wenn man weit draußen ist
let chartBase = null;
const CH = 1180;
export const chartPos = (x, z, px) => [((x + CH) / (2 * CH)) * px, ((z + CH) / (2 * CH)) * px];
function drawChartBase(px) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px * 2;
  const ctx = cv.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#2a7fc0';
  ctx.fillRect(0, 0, px, px);
  // Wellen-Ringe: Sturm weiter draußen
  ctx.fillStyle = '#4f8a43';
  ctx.strokeStyle = '#e2cf9f';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let n = 0; n < 90; n++) { const q = coastPoint((n / 90) * Math.PI * 2, 0); ctx.lineTo(...chartPos(q.x, q.z, px)); }
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  for (const I of FAR) {
    ctx.beginPath();
    for (let n = 0; n < 48; n++) {
      const a = (n / 48) * Math.PI * 2;
      let r = I.r;
      for (let it = 0; it < 6; it++) r -= farDist(I.x + Math.cos(a) * r, I.z + Math.sin(a) * r);
      ctx.lineTo(...chartPos(I.x + Math.cos(a) * r, I.z + Math.sin(a) * r, px));
    }
    ctx.closePath();
    ctx.fillStyle = I.snow ? '#dfe9ee' : '#4f8a43';
    ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = '#000a';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, px, px);
  return cv;
}
export function drawSeaChart(ctx, px, players, i, extra) {
  if (!chartBase) chartBase = drawChartBase(px);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(chartBase, 0, 0);
  ctx.scale(2, 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('🏰', ...chartPos(0, 80, px));
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('⚓', ...chartPos(0, 300, px));
  for (const I of FAR) {
    const [x, y] = chartPos(I.x, I.z, px);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(I.icon, x, y);
    ctx.font = 'bold 8px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(found[I.id] ? I.name : '?', x, y + 11);
  }
  ctx.font = '8px system-ui, sans-serif';
  for (const m of extra) if (m.icon !== '🎁') ctx.fillText(m.icon, ...chartPos(m.x, m.z, px));
  for (const p of players) {
    if (p.out) continue;
    const [x, y] = chartPos(p.root.position.x, p.root.position.z, px);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI - p.heading);
    ctx.fillStyle = p.index === i ? '#ffeb3b' : '#ff9800';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(4.5, 5); ctx.lineTo(-4.5, 5); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
}
// Weit draußen (oder auf einer fernen Insel) zeigt die kleine Karte die Seekarte
export const useChart = (x, z) => coastDist(x, z) > 45;

export const farDebug = { chests, ships, found, FAR };
