import * as THREE from 'three';

// Echte 3D-Ladenarkaden im Erdgeschoss der Hochhäuser (Mekka/Medina): Die Ladenwand liegt 2,5 m zurück, davor Pfeiler mit
// Spitz- bzw. Rundbögen und eine Decke. In der Wand beleuchtete Schaufenster (Vitrinen) mit Waren – acht Ladenarten mit
// eigenem Schild, zufällig verteilt. Alles per InstancedMesh (wenige Zeichenaufrufe). Nachts leuchten die Vitrinen.
const DEPTH = 2.5, BAY = 6;
const dm = new THREE.Object3D();
const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// Ladenarten: Schild (arabisch/deutsch), Farben, Waren
export const SHOP_TYPES = [
  { ar: 'ملابس', de: 'Mode · Thobe & Abaya', wall: '#efe4d2', goods: 'clothes', accent: '#2c3a4a' },
  { ar: 'عطور', de: 'Parfüm · Oud', wall: '#f3e6ea', goods: 'perfume', accent: '#6a2e4f' },
  { ar: 'ذهب', de: 'Gold · Schmuck', wall: '#1e1b18', goods: 'gold', accent: '#c9a24e' },
  { ar: 'تمور', de: 'Datteln & Süßes', wall: '#f1e2c4', goods: 'dates', accent: '#6b4426' },
  { ar: 'سجاد', de: 'Teppiche', wall: '#e9dccb', goods: 'carpets', accent: '#8a2a24' },
  { ar: 'هدايا', de: 'Geschenke · Tasbih', wall: '#e8eef2', goods: 'gifts', accent: '#2f6b8a' },
  { ar: 'مكتبة', de: 'Bücher', wall: '#ece3d3', goods: 'books', accent: '#2f5a3e' },
  { ar: 'حلويات', de: 'Süßigkeiten', wall: '#fbeee2', goods: 'sweets', accent: '#c4573a' },
];

// Schaufenster mit Tiefe: Rückwand, Boden in Perspektive, Regale, Waren, Spiegelung, Rahmen und Tür
function vitrine(T) {
  return tex(512, 384, (g, w, h) => {
    g.fillStyle = '#3a2c20'; g.fillRect(0, 0, w, h); // Rahmen (Bronze)
    const x0 = 16, y0 = 16, x1 = w - 16, y1 = h - 16, ix0 = 70, iy0 = 50, ix1 = w - 150, iy1 = h - 90; // innen: Rückwand
    g.fillStyle = T.wall; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    const fl = g.createLinearGradient(0, iy1, 0, y1); fl.addColorStop(0, '#cdbfa8'); fl.addColorStop(1, '#a8957a'); g.fillStyle = fl;
    g.beginPath(); g.moveTo(ix0, iy1); g.lineTo(ix1, iy1); g.lineTo(x1, y1); g.lineTo(x0, y1); g.fill(); // Boden
    g.fillStyle = 'rgba(0,0,0,.10)'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(ix0, iy0); g.lineTo(ix0, iy1); g.lineTo(x0, y1); g.fill(); // linke Wand dunkler
    g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(x0, y0, x1 - x0, iy0 - y0); // Decke
    // Licht von oben
    const lg = g.createRadialGradient(w * 0.4, iy0, 10, w * 0.4, iy0, 260); lg.addColorStop(0, 'rgba(255,240,200,.55)'); lg.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = lg; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    const shelf = (y) => { g.fillStyle = '#6b4a2e'; g.fillRect(ix0, y, ix1 - ix0, 6); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(ix0, y + 6, ix1 - ix0, 4); };
    const rnd = (() => { let s = T.de.length * 97; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    if (T.goods === 'clothes') { g.fillStyle = '#8a8f96'; g.fillRect(ix0, iy0 + 30, ix1 - ix0, 4); const cols = ['#f2efe6', '#2c3a4a', '#6b5240', '#1f1f24', '#8a9099', '#5c6448']; for (let x = ix0 + 10; x < ix1 - 20; x += 24) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.beginPath(); g.moveTo(x, iy0 + 36); g.lineTo(x + 20, iy0 + 36); g.lineTo(x + 22, iy0 + 150); g.lineTo(x - 2, iy0 + 150); g.fill(); }
      for (const [x, c] of [[x0 + 80, '#f2efe6'], [x1 - 110, '#1f1f24']]) { g.fillStyle = c; g.beginPath(); g.ellipse(x, iy1 - 120, 14, 16, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - 30, iy1 - 100); g.lineTo(x + 30, iy1 - 100); g.lineTo(x + 40, iy1 + 40); g.lineTo(x - 40, iy1 + 40); g.fill(); } }
    else if (T.goods === 'perfume' || T.goods === 'gifts') { for (let r = 0; r < 4; r++) { const y = iy0 + 40 + r * 52; shelf(y); for (let x = ix0 + 8; x < ix1 - 12; x += 18) { g.fillStyle = `hsl(${(rnd() * 360) | 0},55%,${45 + rnd() * 20}%)`; const bh = 18 + rnd() * 16; g.fillRect(x, y - bh, 10, bh); g.fillStyle = '#d4af37'; g.fillRect(x + 2, y - bh - 6, 6, 6); } } }
    else if (T.goods === 'gold') { for (let r = 0; r < 3; r++) { const y = iy0 + 60 + r * 64; g.fillStyle = '#2a2622'; g.fillRect(ix0, y, ix1 - ix0, 40); for (let x = ix0 + 14; x < ix1 - 14; x += 26) { g.strokeStyle = '#e6c46e'; g.lineWidth = 3; g.beginPath(); g.arc(x, y + 18, 9, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,240,180,.8)'; g.fillRect(x - 1, y + 6, 2, 2); } } }
    else if (T.goods === 'dates' || T.goods === 'sweets') { for (let r = 0; r < 2; r++) { const y = iy0 + 90 + r * 90; shelf(y); for (let x = ix0 + 10; x < ix1 - 40; x += 58) { g.fillStyle = '#b8935c'; g.fillRect(x, y - 30, 48, 30); for (let k = 0; k < 14; k++) { g.fillStyle = T.goods === 'dates' ? '#5a2e14' : `hsl(${(rnd() * 360) | 0},60%,60%)`; g.beginPath(); g.ellipse(x + 6 + rnd() * 36, y - 30 - rnd() * 8, 5, 4, 0, 0, 7); g.fill(); } } } }
    else if (T.goods === 'carpets') { const cs = ['#8a2a24', '#2c3a6a', '#6b4426', '#2f6b55']; for (let k = 0; k < 5; k++) { const x = ix0 + k * ((ix1 - ix0) / 5); g.fillStyle = cs[k % 4]; g.fillRect(x + 4, iy0 + 10, (ix1 - ix0) / 5 - 8, iy1 - iy0 - 10); g.strokeStyle = '#e6c46e'; g.lineWidth = 3; g.strokeRect(x + 10, iy0 + 18, (ix1 - ix0) / 5 - 20, iy1 - iy0 - 26); g.fillStyle = '#e6c46e'; g.beginPath(); g.moveTo(x + (ix1 - ix0) / 10, iy0 + 60); g.lineTo(x + (ix1 - ix0) / 10 + 14, iy0 + 110); g.lineTo(x + (ix1 - ix0) / 10, iy0 + 160); g.lineTo(x + (ix1 - ix0) / 10 - 14, iy0 + 110); g.fill(); } }
    else { for (let r = 0; r < 4; r++) { const y = iy0 + 50 + r * 50; shelf(y); for (let x = ix0 + 6; x < ix1 - 8; x += 9) { g.fillStyle = ['#2f5a3e', '#8a2a24', '#2c3a6a', '#c9a24e', '#6b4426'][Math.floor(rnd() * 5)]; g.fillRect(x, y - 30 + rnd() * 6, 7, 30); } } }
    // Tür rechts mit Glas, Griff
    g.fillStyle = '#3a2c20'; g.fillRect(w - 140, y0, 8, y1 - y0); g.fillStyle = 'rgba(220,235,240,.18)'; g.fillRect(w - 132, y0, 116, y1 - y0); g.fillStyle = '#d4af37'; g.fillRect(w - 124, h / 2, 6, 40);
    // Glas: Spiegelung schräg
    g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.moveTo(60, y1); g.lineTo(150, y0); g.lineTo(200, y0); g.lineTo(110, y1); g.fill();
    g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(230, y1); g.lineTo(300, y0); g.lineTo(320, y0); g.lineTo(250, y1); g.fill();
  });
}
function signTex(T) {
  return tex(512, 96, (g, w, h) => {
    g.fillStyle = T.accent; g.fillRect(0, 0, w, h); g.fillStyle = '#e6c46e'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
    g.fillStyle = '#f7f1e1'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 40px "Noto Naskh Arabic", Amiri, serif'; g.fillText(T.ar, w * 0.22, h / 2 + 2);
    g.font = '600 30px Figtree, system-ui, sans-serif'; g.fillText(T.de, w * 0.64, h / 2 + 1);
  });
}
// Bogenfeld (Stein mit Bogenöffnung, durchsichtig) – 6 m breit, Höhe bis zur Decke
function archTex(stone, line, pointed) {
  return tex(256, 256, (g, w, h) => {
    g.fillStyle = stone; g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 2; for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = '#c9a24e'; g.fillRect(0, 10, w, 5);
    g.globalCompositeOperation = 'destination-out';
    const ox = 26, ow = w - 52, top = 52;
    g.beginPath(); g.moveTo(ox, h); g.lineTo(ox, top + ow * 0.45);
    if (pointed) { g.quadraticCurveTo(ox, top, ox + ow / 2, top - 6); g.quadraticCurveTo(ox + ow, top, ox + ow, top + ow * 0.45); }
    else g.arc(ox + ow / 2, top + ow * 0.45, ow / 2, Math.PI, 0);
    g.lineTo(ox + ow, h); g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-over';
  });
}

// fronts: [{ x, z, w, d, ry, h }] (Grundriss des Sockels), H: Sockelhöhe, night: { value }
export function buildArcades(world, fronts, { H = 8, medina = false, night }) {
  const bays = []; // { x, z, ry, type }
  const pil = [];
  let k = 0;
  for (const f of fronts) {
    for (const [len, off, rot] of [[f.w, f.d / 2, 0], [f.w, -f.d / 2, Math.PI], [f.d, f.w / 2, Math.PI / 2], [f.d, -f.w / 2, -Math.PI / 2]]) {
      const n = Math.max(1, Math.floor(len / BAY)), step = len / n, ry = (f.ry || 0) + rot;
      const nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry); // Außennormale, Richtung entlang der Wand
      const cx = f.x + nx * Math.abs(off), cz = f.z + nz * Math.abs(off); // Mitte der Seite (Außennormale × halbe Breite)
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + step * (i + 0.5);
        bays.push({ x: cx + tx * t, z: cz + tz * t, ry, w: step, type: (k++ * 7 + Math.floor(Math.abs(f.x * 3 + f.z))) % SHOP_TYPES.length });
      }
      for (let i = 0; i <= n; i++) { const t = -len / 2 + step * i; pil.push({ x: cx + tx * t, z: cz + tz * t, ry }); }
    }
  }
  const meshes = [];
  const glowMat = (map, base) => { const m = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: base, roughness: 0.25, metalness: 0.1 }); m.userData.base = base; return m; };
  const stone = medina ? '#f2ede3' : '#e2cfac', line = medina ? 'rgba(150,130,100,.18)' : 'rgba(140,105,60,.2)';
  // Bogenfelder an der Außenkante
  const archM = new THREE.MeshStandardMaterial({ map: archTex(stone, line, !medina), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  const arch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), archM, bays.length);
  bays.forEach((b, i) => { dm.position.set(b.x, 0, b.z); dm.rotation.set(0, b.ry, 0); dm.scale.set(b.w, H, 1); dm.updateMatrix(); arch.setMatrixAt(i, dm.matrix); });
  arch.receiveShadow = true; world.add(arch); meshes.push(arch);
  // Pfeiler (Tiefe nach innen) mit Sockel und Kapitell
  const pm = new THREE.MeshStandardMaterial({ color: new THREE.Color(stone), roughness: 0.8 });
  const pg = new THREE.BoxGeometry(0.8, H, 0.8).translate(0, H / 2, -0.4);
  const P = new THREE.InstancedMesh(pg, pm, pil.length);
  pil.forEach((p, i) => { dm.position.set(p.x, 0, p.z); dm.rotation.set(0, p.ry, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); P.setMatrixAt(i, dm.matrix); });
  world.add(P); meshes.push(P);
  // Decke der Arkade (Unterseite sichtbar) und Boden-Streifen
  const ceilM = new THREE.MeshStandardMaterial({ color: medina ? 0xf6f1e6 : 0xe9dcc2, roughness: 0.9, emissive: 0xffe2b0, emissiveIntensity: 0.05 });
  const ceil = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, DEPTH).rotateX(Math.PI / 2).translate(0, 0, -DEPTH / 2), ceilM, bays.length);
  bays.forEach((b, i) => { dm.position.set(b.x, H * 0.82, b.z); dm.rotation.set(0, b.ry, 0); dm.scale.set(b.w, 1, 1); dm.updateMatrix(); ceil.setMatrixAt(i, dm.matrix); });
  world.add(ceil); meshes.push(ceil);
  // Lampen an der Decke (nachts warm)
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffd08a, emissiveIntensity: 0.3 }); lampM.userData.base = 0.3;
  const lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 6), lampM, bays.length);
  bays.forEach((b, i) => { dm.position.set(b.x - Math.sin(b.ry) * DEPTH * 0.5, H * 0.82 - 0.3, b.z - Math.cos(b.ry) * DEPTH * 0.5); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); lamp.setMatrixAt(i, dm.matrix); });
  world.add(lamp); meshes.push(lamp);
  // Schaufenster und Schilder je Ladenart (an der zurückgesetzten Ladenwand)
  const glows = [lampM];
  SHOP_TYPES.forEach((T, ti) => {
    const list = bays.filter((b) => b.type === ti); if (!list.length) return;
    const vm = glowMat(vitrine(T), 0.18), sm = glowMat(signTex(T), 0.25); glows.push(vm, sm);
    const V = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), vm, list.length);
    const S = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), sm, list.length);
    list.forEach((b, i) => {
      const bx = b.x - Math.sin(b.ry) * (DEPTH - 0.02), bz = b.z - Math.cos(b.ry) * (DEPTH - 0.02);
      dm.position.set(bx, 0.15, bz); dm.rotation.set(0, b.ry, 0); dm.scale.set(b.w - 1.2, 3.6, 1); dm.updateMatrix(); V.setMatrixAt(i, dm.matrix);
      dm.position.set(bx, 4.05, bz); dm.scale.set(b.w - 1.4, 0.75, 1); dm.updateMatrix(); S.setMatrixAt(i, dm.matrix);
    });
    world.add(V, S); meshes.push(V, S);
  });
  return { meshes, update() { const n = night?.value || 0; for (const m of glows) m.emissiveIntensity = m.userData.base + n * (m === lampM ? 2.2 : 0.75); } };
}
