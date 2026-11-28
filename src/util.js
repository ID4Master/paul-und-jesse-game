import * as THREE from '../lib/three.module.js';
import { farDist } from './map.js';

export const WORLD = 300;   // halbe Kantenlänge der Welt (doppelt so groß wie früher)
// Wie weit man gerade gehen kann: die Welt wächst im Spiel (Nebelwand am Rand), höchstens bis WORLD
export const bounds = { r: WORLD };

// Zufall mit festem Startwert, damit die Welt immer gleich aussieht
let seed = 42;
export const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const noise3 = (x, y, z) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

export const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });
export const metal = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.8 });

export function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Kleinster Winkel von b nach a (zwischen -PI und PI)
export const angleDiff = (a, b) => {
  const d = (a - b) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

// ---------- Hindernisse ----------
export const circles = [];
export const boxes = [];
// Weitere Hindernisse mit eigener Form (Berge, Felsmassive): { hit(x, z, r), solid(x, z) }
export const blockers = [];

// Schneller nachschauen: Kreise und Kästen werden in ein Raster einsortiert (8 × 8 Meter).
// So muss blocked() nur die Hindernisse in der Nähe prüfen und nicht alle tausend Bäume.
// Wird automatisch neu sortiert, sobald etwas dazukommt oder wegfällt.
const GRID = 8;
let gridVer = 0, builtVer = -1;
const grid = new Map();
for (const arr of [circles, boxes]) {
  arr.push = function (...a) { gridVer++; return Array.prototype.push.apply(this, a); };
  arr.splice = function (...a) { gridVer++; return Array.prototype.splice.apply(this, a); };
}
const cellKey = (i, k) => i * 100003 + k;
function addToGrid(o, isCircle, x1, x2, z1, z2) {
  for (let i = Math.floor(x1 / GRID); i <= Math.floor(x2 / GRID); i++) {
    for (let k = Math.floor(z1 / GRID); k <= Math.floor(z2 / GRID); k++) {
      const key = cellKey(i, k);
      let cell = grid.get(key);
      if (!cell) { cell = { c: [], b: [] }; grid.set(key, cell); }
      (isCircle ? cell.c : cell.b).push(o);
    }
  }
}
function rebuildGrid() {
  grid.clear();
  for (const c of circles) addToGrid(c, true, c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r);
  for (const b of boxes) addToGrid(b, false, b.x1, b.x2, b.z1, b.z2);
  builtVer = gridVer;
}
// Alle Rasterzellen, die das Rechteck berühren (meist nur eine)
const near = [];
function cellsNear(x1, x2, z1, z2) {
  if (builtVer !== gridVer) rebuildGrid();
  near.length = 0;
  for (let i = Math.floor(x1 / GRID); i <= Math.floor(x2 / GRID); i++) {
    for (let k = Math.floor(z1 / GRID); k <= Math.floor(z2 / GRID); k++) {
      const cell = grid.get(cellKey(i, k));
      if (cell) near.push(cell);
    }
  }
  return near;
}

export function blocked(x, z, r) {
  // Ist die ganze Welt offen, hält das Meer alle auf (siehe boats.js). Inseln im Meer liegen weiter draußen.
  if (bounds.r < WORLD && (Math.abs(x) > bounds.r - 2 || Math.abs(z) > bounds.r - 2)) return true;
  if ((Math.abs(x) > WORLD + 60 || Math.abs(z) > WORLD + 60) && farDist(x, z) > 2) return true;   // ferne Inseln liegen weit draußen
  for (const cell of cellsNear(x - r, x + r, z - r, z + r)) {
    for (const c of cell.c) {
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < (c.r + r) ** 2) return true;
    }
    for (const b of cell.b) {
      if (x + r > b.x1 && x - r < b.x2 && z + r > b.z1 && z - r < b.z2) return true;
    }
  }
  for (const b of blockers) if (b.hit(x, z, r)) return true;
  return false;
}

// Nur große feste Dinge (Mauern, Häuser, Türme, Berge), nicht Bäume.
// Wichtig für Kamera und Pfeile.
export function solidAt(x, z) {
  if ((Math.abs(x) > bounds.r || Math.abs(z) > bounds.r) && farDist(x, z) > 2) return true;
  for (const cell of cellsNear(x, x, z, z)) {
    for (const b of cell.b) {
      if (x > b.x1 && x < b.x2 && z > b.z1 && z < b.z2) return true;
    }
    for (const c of cell.c) {
      if (c.r < 1.5) continue;
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r) return true;
    }
  }
  for (const b of blockers) if (b.solid(x, z)) return true;
  return false;
}

export function move(obj, dx, dz, r) {
  const p = obj.position;
  let moved = false;
  if (!blocked(p.x + dx, p.z, r)) { p.x += dx; moved = true; }
  if (!blocked(p.x, p.z + dz, r)) { p.z += dz; moved = true; }
  return moved;
}
