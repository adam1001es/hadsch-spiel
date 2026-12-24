import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { palms, trees, sign } from './props.js';
import { createCrowd } from './crowd.js';
import { waterMaterial } from './water.js';

// Straßenbild von Mekka und Medina: Palmenallee mit Blumenbeeten, Brunnen mit Fontänen, Ornamentböden, Laternengirlanden,
// Sonnensegel, Fahnen, Basar, Lampenschein bei Nacht und weiche Schatten am Fuß der Gebäude.
// Alles instanziert (wenige Zeichenaufrufe) und ohne Bild-Downloads. Gibt { colliders, obstacles, spots, update(dt, night) } zurück.
const dm = new THREE.Object3D(), col = new THREE.Color();
const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const inst = (world, geo, mat, list, { cast = true, colors = null } = {}) => {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.rotation.set(0, p[3] || 0, 0); const s = p[4] ?? 1; Array.isArray(s) ? dm.scale.set(...s) : dm.scale.setScalar(s); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); if (colors) im.setColorAt(i, col.set(colors[i % colors.length])); });
  im.castShadow = cast; im.receiveShadow = true; world.add(im); return im;
};
const star = (g, cx, cy, r, n, k, fill, stroke, lw = 4) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * k : r; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };

// Bodenrosette (16-zackiger Stern in Ringen) und Bordüre als Einlegearbeit im Marmor
function medallion(teal) {
  return tex(1024, 1024, (g, w) => {
    const c = w / 2; g.clearRect(0, 0, w, w);
    const disc = (r, f) => { g.beginPath(); g.arc(c, c, r, 0, 7); g.fillStyle = f; g.fill(); };
    disc(508, '#8a6f45'); disc(496, '#efe4cd'); disc(452, teal); disc(442, '#f5ecd9');
    for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; g.save(); g.translate(c + Math.cos(a) * 474, c + Math.sin(a) * 474); g.rotate(a + Math.PI / 4); g.fillStyle = i % 2 ? teal : '#b98c4a'; g.fillRect(-13, -13, 26, 26); g.restore(); }
    star(g, c, c, 436, 16, 0.72, '#d9bf8d', '#8a6f45', 5); star(g, c, c, 360, 16, 0.7, teal, '#f5ecd9', 6); star(g, c, c, 292, 8, 0.76, '#f5ecd9', '#8a6f45', 5); star(g, c, c, 226, 8, 0.6, '#b5613c', '#f5ecd9', 6); star(g, c, c, 150, 8, 0.76, '#f5ecd9', null); star(g, c, c, 96, 8, 0.62, teal, null); disc(30, '#d9bf8d');
  });
}
function borderTex(teal) {
  const t = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#efe4cd'; g.fillRect(0, 0, w, h); g.fillStyle = '#8a6f45'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillStyle = teal; g.fillRect(0, 22, w, 8); g.fillRect(0, h - 30, w, 8);
    star(g, 128, 128, 84, 8, 0.72, teal, '#8a6f45', 4); star(g, 128, 128, 52, 8, 0.6, '#f5ecd9', null); for (const x of [0, 256]) star(g, x, 128, 40, 4, 0.5, '#b5613c', null);
  });
  t.wrapS = THREE.RepeatWrapping; return t;
}
const floorMat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...extra });

export function buildStreetscape(world, { bx, BW, z0, RZ, EZ, square, medina, mobile, lamps: lampList, avoid = [], fountain, bazaar, towers, cafe }) {
  const teal = medina ? '#2f7a5a' : '#2f7f8c';
  const colliders = [], obstacles = [], halos = [], spots = [];
  const free = (x, z, r = 4) => avoid.every(([ax, az, ar = 4]) => Math.hypot(x - ax, z - az) > r + ar);
  const U = { uT: { value: 0 }, uN: { value: 0 } };

  // ---------- Bodenornamente ----------
  const bt = borderTex(teal), len = RZ - 4 - z0, plane = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  { const g = new THREE.PlaneGeometry(1, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), m = floorMat(bt.clone()); m.map.repeat.set(len / 1.4, 1); m.map.rotation = 0;
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const p = g.attributes.position; uv.setXY(i, p.getZ(i) + 0.5, p.getX(i) + 0.5); }
    const im = inst(world, g, m, [[bx - 8.6, 0.045, z0 + len / 2, 0, [1.4, 1, len]], [bx + 8.6, 0.045, z0 + len / 2, 0, [1.4, 1, len]]], { cast: false }); im.renderOrder = 1; }
  const md = medallion(teal), mm = floorMat(md);
  const med = []; for (let z = z0 + 34; z < RZ - 20; z += 46) med.push([bx, 0.045, z, 0, 9]);
  med.push([fountain[0], 0.045, fountain[1], 0, 30]);
  inst(world, plane(1, 1), mm, med, { cast: false }).renderOrder = 1;

  // ---------- Schatten am Fuß der Gebäude (weicher Verlauf statt harter Kante) ----------
  { const at = tex(8, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(30,20,10,.62)'); gr.addColorStop(0.45, 'rgba(30,20,10,.34)'); gr.addColorStop(1, 'rgba(30,20,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), list = [];
    for (const f of towers.footprints) { if (f.z < z0 - 60 || f.z > EZ + 60 || Math.abs(f.x - bx) > 330) continue;
      for (const [L, off, r] of [[f.w, f.d / 2, 0], [f.w, f.d / 2, Math.PI], [f.d, f.w / 2, Math.PI / 2], [f.d, f.w / 2, -Math.PI / 2]]) { const a = (f.ry || 0) + r; list.push([f.x + Math.sin(a) * (off - 2.5), 0.05, f.z + Math.cos(a) * (off - 2.5), a, [L + 2, 1, 6]]); } }
    const im = inst(world, g, new THREE.MeshBasicMaterial({ map: at, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), list, { cast: false }); im.receiveShadow = false; im.renderOrder = 2; }

  // ---------- Palmenallee in Steinbeeten mit Blumen ----------
  const beds = [];
  for (let z = z0 + 16, k = 0; z < RZ - 14; z += 23, k++) for (const sx of [-1, 1]) { const x = bx + sx * 11.4, zz = z + (sx > 0 ? 11.5 : 0); if (zz < RZ - 12 && free(x, zz, 2.6)) beds.push([x, zz, 1.25, k + (sx > 0 ? 1 : 0)]); }
  for (let a = 0; a < 8; a++) { const t = (a / 8) * Math.PI * 2 + Math.PI / 8, x = fountain[0] + Math.cos(t) * 17.5, z = fountain[1] + Math.sin(t) * 17.5; if (free(x, z, 2)) beds.push([x, z, 1.5, a]); }
  const bedG = mergeGeometries([new THREE.CylinderGeometry(1.42, 1.5, 0.55, 8, 1, true).rotateY(Math.PI / 8).translate(0, 0.275, 0), new THREE.RingGeometry(1.12, 1.45, 8, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 8).translate(0, 0.56, 0)]);
  inst(world, bedG, new THREE.MeshStandardMaterial({ color: medina ? 0xf1ece0 : 0xe6d6b8, roughness: 0.75, side: THREE.DoubleSide }), beds.map(([x, z, r]) => [x, 0, z, 0, r / 1.25]));
  inst(world, new THREE.CircleGeometry(1.2, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8), new THREE.MeshStandardMaterial({ color: 0x4a3422, roughness: 1 }), beds.map(([x, z, r]) => [x, 0.5, z, 0, r / 1.25]), { cast: false });
  const leaf = [], flower = [], fc = ['#e0457b', '#f5f0e6', '#e8a13a', '#c93a4a', '#b56ad0'], fcol = [];
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const [x, z, r, k] of beds) { const n = mobile ? 14 : 22; for (let i = 0; i < n; i++) { const a = rnd() * 6.28, q = (0.45 + rnd() * 0.5) * r * 0.8; leaf.push([x + Math.cos(a) * q, 0.58 + rnd() * 0.1, z + Math.sin(a) * q, rnd() * 6, 0.8 + rnd() * 0.5]); }
    for (let i = 0; i < n * 2; i++) { const a = rnd() * 6.28, q = (0.35 + rnd() * 0.62) * r * 0.82; flower.push([x + Math.cos(a) * q, 0.78 + rnd() * 0.18, z + Math.sin(a) * q, 0, 0.7 + rnd() * 0.6]); fcol.push(rnd() < 0.7 ? fc[k % fc.length] : '#f5f0e6'); } }
  inst(world, new THREE.IcosahedronGeometry(0.24, 0).scale(1, 0.75, 1), new THREE.MeshStandardMaterial({ color: 0x4f8a3c, roughness: 0.9, flatShading: true }), leaf, { cast: false });
  inst(world, new THREE.IcosahedronGeometry(0.085, 0), new THREE.MeshStandardMaterial({ roughness: 0.7, emissive: 0x111111 }), flower, { cast: false, colors: fcol });
  const pl = [], tl = []; beds.forEach(([x, z, r, k]) => (k % 3 === 2 && !medina ? tl.push([x, 0.35, z, k, 0.78]) : pl.push([x, 0.35, z, k * 1.7, 0.82 + (k % 3) * 0.06])));
  palms(world, pl); if (tl.length) trees(world, tl);
  for (const [x, z, r] of beds) { colliders.push({ type: 'circle', x, z, r: r * 1.15, h: 7 }); obstacles.push([x, z, r * 1.15 + 0.5]); }

  // ---------- Brunnen: achteckiges Becken, zwei Schalen, Fontänen ----------
  const water = waterMaterial({ color: 0x3fa7b8, scale: 2.2, rough: 0.06 });
  { const [fx, fz] = fountain, F = new THREE.Group(); F.position.set(fx, 0, fz); world.add(F);
    const stone = new THREE.MeshStandardMaterial({ color: medina ? 0xf6f1e6 : 0xeadfc8, roughness: 0.55 }), tile = tex(256, 64, (g, w, h) => { g.fillStyle = teal; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) star(g, 32 + i * 64, 32, 26, 8, 0.7, '#f5ecd9', '#b98c4a', 2); }); tile.wrapS = THREE.RepeatWrapping; tile.repeat.set(16, 1);
    const add = (g, m, y = 0) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = o.receiveShadow = true; F.add(o); return o; };
    add(new THREE.CylinderGeometry(6.6, 6.8, 0.25, 8), stone, 0.125);
    add(new THREE.CylinderGeometry(6, 6, 0.75, 8, 1, true), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.4 }), 0.6);
    add(new THREE.TorusGeometry(5.95, 0.2, 6, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8), stone, 0.98);
    add(new THREE.CircleGeometry(5.85, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8), water, 0.82).castShadow = false;
    add(new THREE.CylinderGeometry(0.45, 0.7, 1.9, 8), stone, 1.3); add(new THREE.CylinderGeometry(2, 0.7, 0.55, 16), stone, 2.4); add(new THREE.CircleGeometry(1.85, 16).rotateX(-Math.PI / 2), water, 2.66).castShadow = false;
    add(new THREE.CylinderGeometry(0.22, 0.34, 1.1, 8), stone, 3.2); add(new THREE.CylinderGeometry(0.95, 0.3, 0.35, 12), stone, 3.85); add(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.25 }), 4.2);
    // Fontänen als Teilchen (Wurfparabel im Vertex-Shader)
    const N = mobile ? 900 : 1800, a = new Float32Array(N * 4), pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const kind = i % 10 < 3 ? 0 : 1, an = kind ? (Math.floor(Math.random() * 8) / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.05 : Math.random() * 6.28; a[i * 4] = Math.random(); a[i * 4 + 1] = an; a[i * 4 + 2] = kind; a[i * 4 + 3] = 0.9 + Math.random() * 0.2; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aP', new THREE.BufferAttribute(a, 4)); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 9);
    const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: U.uT, uN: U.uN, uPx: { value: innerHeight * 0.9 } },
      vertexShader: `attribute vec4 aP; uniform float uT, uPx; varying float vA; void main() { float life = aP.z > 0.5 ? 1.15 : 1.3; float t = fract(uT / life + aP.x) * life; vec3 d = vec3(cos(aP.y), 0.0, sin(aP.y)); vec3 p;
        if (aP.z > 0.5) p = d * 5.2 + vec3(0.0, 0.95, 0.0) + (-d * 2.9 + vec3(0.0, 5.6, 0.0)) * aP.w * t - vec3(0.0, 4.905 * t * t, 0.0); else p = vec3(0.0, 4.3, 0.0) + (d * 0.75 + vec3(0.0, 5.2, 0.0)) * aP.w * t - vec3(0.0, 4.905 * t * t, 0.0);
        vA = p.y < 0.85 ? 0.0 : 1.0 - t / life * 0.5; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(9.0, uPx * 0.045 / -mv.z) + 1.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uN; varying float vA; void main() { float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, r) * vA * 0.8; if (a < 0.01) discard; gl_FragColor = vec4(mix(vec3(0.95, 0.98, 1.0), vec3(1.0, 0.86, 0.62), uN * 0.7), a);
#include <colorspace_fragment>
}` });
    F.add(new THREE.Points(pg, pm));
    colliders.push({ type: 'circle', x: fx, z: fz, r: 6.9, h: 4.4 }); obstacles.push([fx, fz, 7.6]);
    for (let i = 0; i < 8; i++) halos.push([fx + Math.cos(i / 8 * 6.283) * 6.1, 1.25, fz + Math.sin(i / 8 * 6.283) * 6.1, 1.5]);
    // Rundbänke aus Stein
    const bl = []; for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2, x = fx + Math.cos(t) * 11.5, z = fz + Math.sin(t) * 11.5; if (!free(x, z, 1.5)) continue; bl.push([x, 0, z, -t + Math.PI / 2]); colliders.push({ type: 'circle', x, z, r: 0.9, h: 0.6 }); obstacles.push([x, z, 1.4]); }
    inst(world, mergeGeometries([new THREE.BoxGeometry(2.4, 0.12, 0.6).translate(0, 0.48, 0), new THREE.BoxGeometry(0.35, 0.42, 0.5).translate(-0.85, 0.21, 0), new THREE.BoxGeometry(0.35, 0.42, 0.5).translate(0.85, 0.21, 0)]), stone, bl);
    spots.push({ key: 'fountain', x: fx, z: fz, r: 9 }); }

  // ---------- Laternengirlanden über dem Boulevard ----------
  { const wire = [], lan = [], lcol = [], cols = ['#e8a33a', '#3f9fae', '#c9503a', '#5a9a5a', '#d9c08a'];
    for (let z = z0 + 10, k = 0; z < RZ - 8; z += 15.5, k++) { let prev = null; const n = 20, H = 7.5, sag = 1.35;
      for (let i = 0; i <= n; i++) { const t = i / n, x = bx - BW + 0.35 + t * (BW * 2 - 0.7), y = H - Math.sin(t * Math.PI) * sag; if (prev) wire.push(prev[0], prev[1], z, x, y, z); prev = [x, y]; if (i % 4 === 2) { lan.push([x, y - 0.42, z, i, 1]); lcol.push(cols[(i / 4 + k | 0) % cols.length]); halos.push([x, y - 0.45, z, 1.15]); } } }
    world.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x3a3028 })));
    const lg = mergeGeometries([new THREE.CylinderGeometry(0.17, 0.23, 0.34, 8), new THREE.ConeGeometry(0.25, 0.2, 8).translate(0, 0.27, 0), new THREE.CylinderGeometry(0.23, 0.12, 0.12, 8).translate(0, -0.23, 0)]);
    U.lanM = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1, emissive: 0xffc87a, emissiveIntensity: 0 });
    U.lanM.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * 1.5;'); }; // leuchtet in der eigenen Farbe
    inst(world, lg, U.lanM, lan, { cast: false, colors: lcol }); }

  // ---------- Sonnensegel zwischen den Häusern ----------
  { const cols = medina ? [0xf5efe2, 0xe9e2d0, 0xdfeadf] : [0xf0e2c4, 0xd98a5a, 0x8fc0c2], sails = [];
    for (let z = z0 + 42, k = 0; z < RZ - 34; z += 62, k++) sails.push([z, k]);
    for (const [z, k] of sails) for (const sx of [-1, 1]) { const g = new THREE.PlaneGeometry(12.5, 15, 10, 10).rotateX(-Math.PI / 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 6.25, v = p.getZ(i) / 7.5; p.setY(i, -1.3 * (1 - u * u) * (1 - v * v) + 0.9 * u * v * sx); } g.computeVertexNormals();
      const c = cols[(k + (sx > 0 ? 1 : 0)) % cols.length], m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.9, emissive: c, emissiveIntensity: 0.42 })); m.position.set(bx + sx * 8.2, 10.6, z + sx * 5); m.castShadow = true; m.receiveShadow = true; world.add(m); } }

  // ---------- Fahnen an den Laternen ----------
  { const bt2 = tex(128, 320, (g, w, h) => { g.fillStyle = teal; g.fillRect(0, 0, w, h); g.strokeStyle = '#e6c46e'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); star(g, 64, 84, 40, 8, 0.7, '#f5ecd9', '#e6c46e', 3); star(g, 64, 84, 20, 8, 0.6, '#b5613c', null); g.fillStyle = '#f7f1e1'; g.textAlign = 'center'; g.font = '600 40px "Noto Naskh Arabic", Amiri, serif'; g.fillText('أهلاً', 64, 190); g.fillText('وسهلاً', 64, 236); g.font = '600 17px Figtree, sans-serif'; g.fillText('Willkommen', 64, 284); });
    const list = lampList.filter((_, i) => i % 2 === 0).map(([x, , z, ry]) => [x + Math.sin(ry) * 0.62, 5.4, z + Math.cos(ry) * 0.62, ry + Math.PI / 2, [0.95, 2.4, 1]]);
    inst(world, new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: bt2, side: THREE.DoubleSide, roughness: 0.85 }), list, { cast: false }); }

  // ---------- Basar: Stände mit gestreiften Markisen, Gewürzkegeln, Obst und Körben ----------
  if (bazaar) { const { x, z, n = 6, dir = 1 } = bazaar, st = [], cones = [], ccol = [], fr = [], frc = [], ph = [];
    const awn = tex(256, 64, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f5efe0' : '#ffffff'; g.fillRect(i * 32, 0, 32, h); g.fillStyle = i % 2 ? '#f5efe0' : '#8a8a8a'; } g.globalCompositeOperation = 'source-over'; for (let i = 0; i < 8; i += 2) { g.fillStyle = '#b9b9b9'; g.fillRect(i * 32, 0, 32, h); } });
    for (let i = 0; i < n; i++) { const cx = x + (i - (n - 1) / 2) * 7.2; st.push([cx, 0, z, dir > 0 ? 0 : Math.PI, 1]); colliders.push({ type: 'box', x: cx, z, hw: 2.1, hd: 1.1, h: 3 }); obstacles.push([cx, z, 3]); ph.push([cx, z - dir * 1.5]);
      for (let j = 0; j < 5; j++) { const px = cx - 1.5 + j * 0.75; if (i % 2 === 0) { cones.push([px, 1.0, z + dir * 0.32, 0, 1]); ccol.push(['#c8401f', '#e0a020', '#7a4a22', '#9aa83a', '#d9722a'][j]); cones.push([px, 1.0, z - dir * 0.36, 0, 0.9]); ccol.push(['#8c2f1a', '#efc84a', '#5a3018', '#c9b05a', '#e6dcc0'][j]); }
        else for (let q = 0; q < 11; q++) { fr.push([px + (rnd() - 0.5) * 0.5, 1.02 + rnd() * 0.16, z + (rnd() - 0.5) * 1.1, 0, 0.8 + rnd() * 0.4]); frc.push(['#e8832a', '#d9402f', '#f0c33a', '#7fae3a', '#a8324a'][j]); } }
      halos.push([cx, 2.3, z, 2]); }
    inst(world, mergeGeometries([new THREE.BoxGeometry(4, 0.95, 1.9).translate(0, 0.475, 0), ...[-1.95, 1.95].flatMap((a) => [-0.9, 0.9].map((b) => new THREE.CylinderGeometry(0.045, 0.045, 2.9, 6).translate(a, 1.45, b)))].map((q) => q.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x7a5432, roughness: 0.8 }), st);
    inst(world, mergeGeometries([new THREE.BoxGeometry(4.5, 0.05, 1.7).rotateX(0.35).translate(0, 2.95, 0.75), new THREE.BoxGeometry(4.5, 0.05, 1.7).rotateX(-0.35).translate(0, 2.95, -0.75)]), new THREE.MeshStandardMaterial({ map: awn, roughness: 0.85 }), st, { colors: ['#c9503a', '#3f8f9f', '#d9a03a', '#5a8a4a', '#9a4a7a', '#3a6aa8'] });
    if (cones.length) inst(world, new THREE.ConeGeometry(0.3, 0.42, 14).translate(0, 0.2, 0), new THREE.MeshStandardMaterial({ roughness: 1 }), cones, { colors: ccol, cast: false });
    if (fr.length) inst(world, new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.5 }), fr, { colors: frc, cast: false });
    const cr = createCrowd(world, ph.length, { ihram: false, men: 1 }); ph.forEach(([px, pz], i) => cr.set(i, px, 0.03, pz, dir > 0 ? 0 : Math.PI, 1)); cr.commit(); spots.crowd = cr;
    sign(world, x, z - dir * 3.4, dir > 0 ? 0 : Math.PI, ['السوق', 'Basar'], { w: 4.2, h: 1.2, y: 4.3 });
    spots.push({ key: 'bazaar', x, z: z + dir * 2.4, n, stalls: ph.map(([px], i) => ({ x: px, z: z + dir * 2, spice: i % 2 === 0 })) }); }

  // ---------- Teegarten: runde Tische, Schirme, Hocker ----------
  if (cafe) { const T = [], H = [], c2 = []; cafe.forEach(([x, z], i) => { T.push([x, 0, z, 0, 1]); c2.push(['#c9503a', '#3f8f9f', '#e6c46e', '#5a8a4a'][i % 4]); colliders.push({ type: 'circle', x, z, r: 1.3, h: 3 }); obstacles.push([x, z, 1.8]); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.6; H.push([x + Math.cos(a) * 1.05, 0, z + Math.sin(a) * 1.05]); } halos.push([x, 1.0, z, 0.9]); });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6240, roughness: 0.7 });
    inst(world, mergeGeometries([new THREE.CylinderGeometry(0.62, 0.62, 0.05, 20).translate(0, 0.72, 0), new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0), new THREE.CylinderGeometry(0.35, 0.4, 0.06, 12).translate(0, 0.03, 0)]), wood, T);
    inst(world, new THREE.CylinderGeometry(0.21, 0.18, 0.44, 10).translate(0, 0.22, 0), wood, H);
    inst(world, new THREE.ConeGeometry(1.75, 0.6, 8, 1, true).translate(0, 2.75, 0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, emissive: 0x222018 }), T, { colors: c2 });
    inst(world, new THREE.CylinderGeometry(0.045, 0.035, 0.09, 8).translate(0.22, 0.79, 0.1), new THREE.MeshStandardMaterial({ color: 0xb5542a, roughness: 0.2, transparent: true, opacity: 0.85 }), T.flatMap((t) => [t, [t[0], 0, t[2], 2.1], [t[0], 0, t[2], 4]]), { cast: false }); } // Teegläser

  // ---------- Lampenschein: weiche Lichthöfe und Lichtkreise am Boden (nur nachts) ----------
  for (const [x, , z, ry] of lampList) halos.push([x + Math.sin(ry) * 2.57, 8.9, z + Math.cos(ry) * 2.57, 4.2]);
  { const p = new Float32Array(halos.length * 3), sz = new Float32Array(halos.length); halos.forEach((h, i) => { p.set(h.slice(0, 3), i * 3); sz[i] = h[3]; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(sz, 1)); g.computeBoundingSphere();
    U.halo = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uN: U.uN, uPx: { value: 800 } },
      vertexShader: 'attribute float aS; uniform float uPx; varying float vF; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(aS * uPx / -mv.z, 2.0, 420.0); vF = 1.0 / (1.0 + max(0.0, -mv.z - 60.0) * 0.012); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uN; varying float vF; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.6) * uN * vF * 0.9; if (a < 0.004) discard; gl_FragColor = vec4(vec3(1.0, 0.74, 0.4) * a, a); }' })); U.halo.renderOrder = 6; world.add(U.halo);
    const pt = tex(128, 128, (g2, w) => { const gr = g2.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, 'rgba(255,205,130,.85)'); gr.addColorStop(0.5, 'rgba(255,180,95,.3)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, w, w); });
    U.poolM = new THREE.MeshBasicMaterial({ map: pt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    U.pool = inst(world, plane(1, 1), U.poolM, lampList.map(([x, , z, ry]) => [x + Math.sin(ry) * 2.6, 0.06, z + Math.cos(ry) * 2.6, 0, 13]), { cast: false }); U.pool.receiveShadow = false; U.pool.renderOrder = 3; }

  return {
    colliders, obstacles, spots,
    // Fußgänger weichen Beeten, Brunnen und Ständen aus
    clear(x, z) { for (const [ox, oz, r] of obstacles) { const dx = x - ox, dz = z - oz; if (Math.abs(dx) > r || Math.abs(dz) > r) continue; const d = Math.hypot(dx, dz); if (d < r) { const q = r / (d || 1); x = ox + dx * q; z = oz + dz * q; } } return [x, z]; },
    update(dt, night, camera) {
      U.uT.value += dt; U.uN.value = night; water.userData.u.uT.value = U.uT.value;
      U.lanM.emissiveIntensity = 0.12 + night * 1.9; U.poolM.opacity = night * 0.2; U.pool.visible = U.halo.visible = night > 0.02;
      if (camera) U.halo.material.uniforms.uPx.value = innerHeight * (Math.min(2, devicePixelRatio || 1)) * 0.5 / Math.tan(camera.fov * Math.PI / 360);
    },
  };
}
