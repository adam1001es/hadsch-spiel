import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COAST as T, ACT, PRAYER_UI as U } from '../content/life.js';
import { heightFn, buildTerrain } from '../world/terrain.js';
import { pbr } from '../world/assets.js';
import { palms, lamps, sign, mosque, bus, rock } from '../world/props.js';
import { createTowers, cityNight, benches } from '../world/cityscape.js';
import { waterMaterial, waveY } from '../world/water.js';
import { createCrowd } from '../world/crowd.js';
import { createAgents } from '../world/agents.js';
import { createLife } from '../world/life.js';
import { createPlayer } from '../core/player.js';
import { createInteract, boxClosest } from '../life/interact.js';
import { createBorrow } from '../life/borrow.js';
import { createActivities, freeSpot } from '../life/activities.js';
import { createPrayer } from '../life/prayer.js';
import { showMinimap } from '../life/minimap.js';
import { wallet } from '../life/wallet.js';
import { clock } from '../life/clock.js';
import * as sfx from '../core/sfx.js';

// Küste am Roten Meer (erfundener Strandort bei Dschidda, Lerndarstellung): Westen (−x) = Meer, Sonnenuntergang über dem Wasser.
// Strand, Uferpromenade mit Palmen, Holzsteg mit Jetskis, Insel mit Leuchtturm, Ringe und Schanzen auf dem Wasser, Moschee am Meer.
const dm = new THREE.Object3D();
const WL = -1; // Wasserspiegel (Promenade liegt bei 0)
const sx = (z) => -4 + 10 * Math.sin(z / 85) + 5 * Math.sin(z / 31 + 1); // Uferlinie
const SX_GLSL = 'float shoreD(vec3 p) { return (-4.0 + 10.0 * sin(p.z / 85.0) + 5.0 * sin(p.z / 31.0 + 1.0)) - p.x; }'; // > 0 = im Wasser, Meter vom Ufer
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const AMP = 0.55, PIER = { x0: -66, x1: 14, z0: -2.3, z1: 2.3 }, ISLE = { x: -245, z: 8, r: 34 };
const RAMPS = [{ x: -345, z: 128, h: -Math.PI / 2 - 0.35 }, { x: -340, z: -92, h: Math.PI / 2 + 0.55 }, { x: -150, z: 46, h: -Math.PI / 2 + 0.5 }, { x: -205, z: -122, h: Math.PI / 2 - 0.35 }].map((r) => ({ L: 10, H: 2.3, W: 8, ...r }));

export function create(ctx, { from = 'mecca' } = {}) {
  const { engine, sky, ui } = ctx, world = engine.world, mobile = engine.isMobile, medina = from === 'medina';
  ui.el.day.textContent = T.day; ui.el.title.textContent = T.title;
  sky.state.shadowSize = 70; sky.state.fill = 1.1;
  let time = 0;
  const rr = (a, b) => a + Math.random() * (b - a);

  // ---------- Strand, Meeresboden, Berge im Hinterland ----------
  const beach = (x, z) => { const d = x - sx(z); return d > 0 ? WL + ss(0, 30, d) * -WL : WL - Math.min(9, -d * 0.075 + ss(0, 40, -d) * 0.6); };
  const mount = heightFn({ r0: 520, r1: 1100, amp: 170 });
  const isle = (x, z) => { const d = Math.hypot(x - ISLE.x, (z - ISLE.z) * 1.15); return d < ISLE.r + 26 ? WL - 5 + 8.4 * (1 - ss(2, ISLE.r + 24, d)) : -1e9; };
  { const g = new THREE.Group(); world.add(g); buildTerrain(g, (x, z) => (x > 60 ? mount(x - 60, z) * ss(60, 420, x) : 0) + (x > -40 ? Math.min(0, beach(x, z)) - (x < 130 && Math.abs(z) < 640 ? 1.2 * (1 - ss(100, 130, x)) : 0.1) : -12), 3200); }
  { const W = 210, D = 1300, g = new THREE.PlaneGeometry(W, D, mobile ? 70 : 105, mobile ? 130 : 200).rotateX(-Math.PI / 2).translate(-5, 0, 0), p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = beach(x, z); p.setY(i, y - 0.03); const wet = 1 - 0.42 * (1 - ss(-0.02, 0.35, y - WL)); c.set([wet * 1.12, wet * 1.05, wet * 0.93], i * 3); }
    g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ ...pbr('sand', [W / 5, D / 5]), vertexColors: true, roughness: 1 })); m.receiveShadow = true; world.add(m); }
  { const g = new THREE.CircleGeometry(ISLE.r + 26, 48, 0, Math.PI * 2); const q = new THREE.PlaneGeometry(122, 122, 50, 50).rotateX(-Math.PI / 2), p = q.attributes.position; g.dispose();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + ISLE.x, z = p.getZ(i) + ISLE.z; p.setY(i, Math.max(WL - 6, isle(x, z) + (Math.sin(x * 0.4) + Math.cos(z * 0.5)) * 0.15)); } q.computeVertexNormals();
    const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ ...pbr('sand', [22, 22]), color: 0xfff0d8, roughness: 1 })); m.position.set(ISLE.x, 0, ISLE.z); m.receiveShadow = true; world.add(m); }

  // ---------- Meer: am Ufer türkis und durchsichtig, draußen tiefblau, Schaumlinie am Strand ----------
  const isleD = `(length(vec2(vWp.x + ${(-ISLE.x).toFixed(1)}, (vWp.z - ${ISLE.z.toFixed(1)}) * 1.15)) - 27.0)`;
  const sea = waterMaterial({ color: 0x3fc4c6, deep: 0x13739b, scale: 0.55, waves: AMP, opacity: 0.96, rough: 0.16, glsl: SX_GLSL, calm: 'smoothstep(4.0, 70.0, shoreD(wp0))',
    foam: { depth: `smoothstep(8.0, 130.0, min(shoreD(vWp), ${isleD} * 2.2))`, line: `(1.0 - smoothstep(0.0, 1.6, abs(min(shoreD(vWp), ${isleD}) - 1.4 - 1.3 * sin(uT * 0.7 + vWp.z * 0.05)))) * 0.85`, alpha: `mix(0.42, 0.97, smoothstep(0.0, 34.0, min(shoreD(vWp), ${isleD} * 2.0)))` } });
  { const seg = mobile ? 130 : 190, g = new THREE.PlaneGeometry(2600, 2600, seg, seg).rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, sea); m.position.set(-1282, WL, 0); m.renderOrder = 1; world.add(m); }
  const inWater = (x, z) => x < sx(z);
  const surf = (x, z) => WL + waveY(x, z, time, AMP) * ss(4, 70, sx(z) - x);
  const rampH = (x, z) => { let b = -1e9; for (const q of RAMPS) { const dx = x - q.x, dz = z - q.z; if (dx * dx + dz * dz > 400) continue; const u = dx * Math.sin(q.h) + dz * Math.cos(q.h), w = dx * Math.cos(q.h) - dz * Math.sin(q.h); if (Math.abs(w) < q.W / 2 && u >= 0 && u <= q.L) b = Math.max(b, WL + 0.1 + q.H * u / q.L); } return b; };
  const onPier = (x, z) => x > PIER.x0 && x < PIER.x1 && z > PIER.z0 && z < PIER.z1;
  const walkH = (x, z) => (onPier(x, z) ? 0.12 : Math.max(-1.5, beach(x, z)));
  const rideH = (x, z) => (inWater(x, z) ? Math.max(surf(x, z) - 0.16, rampH(x, z)) : beach(x, z));

  // ---------- Steg, Schanzen, Bojen, Leuchtturm ----------
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7650, roughness: 0.85 }), white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 }), red = new THREE.MeshStandardMaterial({ color: 0xc9402f, roughness: 0.5 });
  { const n = Math.floor((PIER.x1 - PIER.x0) / 0.42), pl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.38, 0.09, 4.6), wood, n), col = new THREE.Color();
    for (let i = 0; i < n; i++) { dm.position.set(PIER.x0 + 0.2 + i * 0.42, 0.06, 0); dm.rotation.set(0, 0, 0); dm.scale.setScalar(1); dm.updateMatrix(); pl.setMatrixAt(i, dm.matrix); pl.setColorAt(i, col.setScalar(0.86 + ((i * 37) % 17) / 60)); } pl.castShadow = pl.receiveShadow = true; world.add(pl);
    const posts = []; for (let x = PIER.x0 + 1; x < PIER.x1 - 8; x += 7.5) for (const z of [-2.35, 2.35]) posts.push([x, z]);
    const po = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.17, 6.5, 8).translate(0, -2.2, 0), wood, posts.length); posts.forEach(([x, z], i) => { dm.position.set(x, 0, z); dm.updateMatrix(); po.setMatrixAt(i, dm.matrix); }); po.castShadow = true; world.add(po);
    const rope = []; for (let i = 0; i < posts.length - 2; i++) { const [a, z] = posts[i], b = posts[i + 2][0]; for (let k = 0; k < 6; k++) { const y = (t) => 0.95 - Math.sin(t * Math.PI) * 0.22, u = k / 6, v = (k + 1) / 6; rope.push(a + (b - a) * u, y(u), z, a + (b - a) * v, y(v), z); } }
    world.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rope, 3)), new THREE.LineBasicMaterial({ color: 0xd8c7a0 }))); }
  let light = null;
  const floatM = new THREE.Group(); world.add(floatM);
  for (const q of RAMPS) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(q.L, q.H); s.lineTo(q.L, -0.5); s.lineTo(0, -0.5); const g = new THREE.ExtrudeGeometry(s, { depth: q.W, bevelEnabled: false }).translate(0, 0, -q.W / 2).rotateY(-Math.PI / 2); const m = new THREE.Mesh(g, [red, white]); m.position.set(q.x, WL + 0.1, q.z); m.rotation.y = q.h; m.castShadow = true; floatM.add(m); }
  { const L = new THREE.Group(); L.position.set(ISLE.x, 2.2, ISLE.z); world.add(L);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(2.3 - i * 0.2 - 0.2, 2.3 - i * 0.2, 3, 20), i % 2 ? red : white); m.position.y = 1.5 + i * 3; m.castShadow = true; L.add(m); }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.3, 20), white); top.position.y = 18.1; L.add(top);
    L.lampM = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffd890, emissiveIntensity: 0.4 }); const la = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 14), L.lampM); la.position.y = 19; L.add(la); const ro = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.2, 14), red); ro.position.y = 20.4; L.add(ro);
    const bg = new THREE.ConeGeometry(9, 150, 20, 1, true).translate(0, -75, 0).rotateX(-Math.PI / 2); L.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); L.beam.position.y = 19; L.add(L.beam); light = L; }
  for (const [x, z, r, s] of [[ISLE.x - 14, ISLE.z + 16, 3, 2], [ISLE.x + 18, ISLE.z - 12, 2.4, 5], [ISLE.x - 20, ISLE.z - 10, 3.4, 9], [sx(70) - 6, 70, 2.2, 4], [sx(76) - 12, 78, 3, 7], [sx(-96) - 8, -96, 2.6, 3]]) rock(world, { r, x, y: x < -100 ? 0 : WL - 0.4, z, seed: s });
  const buoys = []; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; buoys.push([-245 + Math.cos(a) * 195, 5 + Math.sin(a) * 175]); }
  const bu = new THREE.InstancedMesh(mergeGeometries([new THREE.SphereGeometry(0.55, 12, 8).toNonIndexed(), new THREE.CylinderGeometry(0.1, 0.1, 1.1, 6).translate(0, 0.9, 0).toNonIndexed()]), new THREE.MeshStandardMaterial({ color: 0xf07a22, roughness: 0.45 }), buoys.length); bu.frustumCulled = false; world.add(bu);

  // ---------- Promenade, Strandleben, Häuser, Moschee, Bus ----------
  const pave = (x0, x1, z0, z1, col, y = 0.03) => { const w = x1 - x0, d = z1 - z0, f = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ ...pbr('marble_floor', [w / 1.5, d / 1.5]), color: col, roughness: 0.85 })); f.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); f.receiveShadow = true; world.add(f); };
  const prom = { x0: 44, x1: 66, z0: -200, z1: 200 };
  pave(prom.x0, prom.x1, prom.z0, prom.z1, 0xfbeed6); pave(14, 44, -4, 4, 0xe9d8b6, 0.045);
  { const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x55565a, roughness: 0.95 })); road.position.set(76, 0.02, 0); road.receiveShadow = true; world.add(road);
    const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 3.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xeeeeea }), 90); for (let i = 0; i < 90; i++) { dm.position.set(76, 0.035, -445 + i * 10); dm.rotation.set(0, 0, 0); dm.scale.setScalar(1); dm.updateMatrix(); dash.setMatrixAt(i, dm.matrix); } world.add(dash); }
  const P = [], LL = [], B = []; for (let z = -190, i = 0; z <= 190; z += 19, i++) { if (Math.abs(z) > 6) P.push([47.5, 0, z, i, 0.8 + (i % 3) * 0.07]); LL.push([64, 0, z + 9, -Math.PI / 2]); if (i % 2) B.push([51, z + 6, -Math.PI / 2]); }
  palms(world, [...P, [ISLE.x + 8, 2, ISLE.z + 12, 1, 0.75], [ISLE.x - 9, 2, ISLE.z + 5, 2, 0.8], [ISLE.x + 12, 1.6, ISLE.z - 4, 3, 0.7], [22, -0.1, 34, 2, 0.75], [25, -0.05, -40, 0, 0.8]]);
  const glowL = []; lamps(world, LL, glowL); benches(world, B);
  // Sonnenschirme mit Liegematten am Strand (weit auseinander: jede Familie für sich)
  const SH = []; for (let z = -150, i = 0; z <= 150; z += 25, i++) if (Math.abs(z) > 14) SH.push([sx(z) + 17 + (i % 2) * 5, z]);
  { const cols = ['#e8a33a', '#3f9fae', '#c9503a', '#f2ead6', '#5a9a6a'], mk = (g, m, cs) => { const im = new THREE.InstancedMesh(g, m, SH.length), c = new THREE.Color(); SH.forEach(([x, z], i) => { dm.position.set(x, beach(x, z), z); dm.rotation.set(0, i, 0); dm.scale.setScalar(1); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix); if (cs) im.setColorAt(i, c.set(cs[i % cs.length])); }); im.castShadow = true; im.receiveShadow = true; world.add(im); };
    mk(new THREE.ConeGeometry(2.1, 0.75, 10, 1, true).translate(0, 2.5, 0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, emissive: 0x1c1a14 }), cols); mk(new THREE.CylinderGeometry(0.04, 0.05, 2.7, 6).translate(0, 1.3, 0), wood);
    mk(new THREE.BoxGeometry(1.9, 0.05, 1.5).translate(0.4, 0.05, 1.1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), ['#7e2a22', '#21405a', '#2e5a4a', '#8a6a2a']); }
  const towers = createTowers(world, { podiumStyle: 'medinaPodium' });
  { let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let z = -235; z < 235;) { const l = 30 + rnd() * 16; if (!(z < 66 && z + l > 18)) towers.add(107, z + l / 2, 34, l, 18 + rnd() * 26, { style: rnd() < 0.5 ? 'medina' : 'mecca', tint: 0.95 + rnd() * 0.08 }); z += l + 5; } }
  towers.build();
  const glowM = [], mos = { x: 104, z: 42, ry: -Math.PI / 2 }; const mosObj = mosque(world, { ...mos, w: 22, d: 18, h: 7, minarets: 1, glow: glowM }); pave(84, 96, 20, 64, 0xf2e8d4);
  const coach = bus(world, 72, -46, 0, { livery: true }); sign(world, 65, -39, -Math.PI / 2, T.busStop, { w: 2.8, h: 0.9, y: 2.6 });
  sign(world, 42, 5.5, Math.PI / 2, T.pier, { w: 3, h: 1, y: 2.7 });
  const kiosk = new THREE.Group(); kiosk.position.set(48, 0, 26); world.add(kiosk);
  { const b = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 4.4), new THREE.MeshStandardMaterial({ color: 0x2f8f9f, roughness: 0.6 })); b.position.y = 0.5; b.castShadow = true; kiosk.add(b); for (const z of [-2, 2]) for (const x of [-1.3, 1.3]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6), white); p.position.set(x, 1.4, z); kiosk.add(p); } const r = new THREE.Mesh(new THREE.BoxGeometry(4, 0.12, 5.2), new THREE.MeshStandardMaterial({ color: 0xf2c25a, roughness: 0.7 })); r.position.y = 2.85; r.rotation.z = 0.1; r.castShadow = true; kiosk.add(r);
    const f = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.5 }), 30), c = new THREE.Color(); for (let i = 0; i < 30; i++) { dm.position.set(-1.2 + (i % 3) * 0.28, 1.1 + ((i * 7) % 3) * 0.05, -1.8 + Math.floor(i / 3) * 0.38); dm.rotation.set(0, 0, 0); dm.scale.setScalar(1); dm.updateMatrix(); f.setMatrixAt(i, dm.matrix); f.setColorAt(i, c.set(['#e8832a', '#f0c33a', '#7fae3a'][Math.floor(i / 10)])); } kiosk.add(f); }
  sign(world, 46.4, 26, -Math.PI / 2, ['عصائر', 'Frische Säfte'], { w: 2.6, h: 0.85, y: 3.7 });
  const info = new THREE.Group(); info.position.set(42.5, 0, -9); info.rotation.y = -Math.PI / 2; world.add(info);
  { const m = new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.6 }), p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), m); p.position.y = 0.55; const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.06), m); b.position.y = 1.25; b.rotation.x = -0.5; const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6), new THREE.MeshStandardMaterial({ color: 0x3f9fae, roughness: 0.4 })); g.position.set(0, 1.27, 0.035); g.rotation.x = -0.5; info.add(p, b, g); }

  // ---------- Spieler ----------
  const clampLand = { type: 'fn', fn(p, r) { // Land, flaches Wasser am Ufer (bis zum Knie) und Steg
    const X0 = PIER.x0 + r, Z0 = PIER.z0 + r; const lim = sx(p.z) - 4;
    if (p.x >= lim) { p.x = Math.min(p.x, 96); p.z = Math.max(-215, Math.min(215, p.z)); return; }
    if (p.x >= X0 && p.z >= Z0 && p.z <= -Z0) return;
    const cx = Math.max(X0, p.x), cz = Math.max(Z0, Math.min(-Z0, p.z)), dp = Math.hypot(cx - p.x, cz - p.z), dl = lim - p.x; if (dp < dl) { p.x = cx; p.z = cz; } else p.x = lim; } };
  const colliders = [clampLand, ...P.map(([x, , z]) => ({ type: 'circle', x, z, r: 0.45, h: 6 })), ...SH.map(([x, z]) => ({ type: 'circle', x, z, r: 0.3, h: 2 })), { type: 'box', x: 48, z: 26, hw: 1.5, hd: 2.2, h: 3 }, { type: 'box', x: mos.x, z: mos.z, hw: 9, hd: 11 }, coach.collider, { type: 'box', x: 107, z: -100, hw: 17, hd: 135 }, { type: 'box', x: 107, z: 152, hw: 17, hd: 88 }];
  const waterColliders = [{ type: 'fn', fn(p, r) { const l = sx(p.z) - 1.5 - r; if (p.x > l) p.x = l; p.x = Math.max(-900, p.x); p.z = Math.max(-560, Math.min(560, p.z)); } }, { type: 'box', x: (PIER.x0 + PIER.x1) / 2, z: 0, hw: (PIER.x1 - PIER.x0) / 2 + 0.3, hd: 2.5 }, { type: 'circle', x: ISLE.x, z: ISLE.z, r: ISLE.r - 4 }];
  const player = createPlayer(ctx, { x: 34, z: 0, heading: -Math.PI / 2, color: ctx.profile?.gender === 'f' ? 0x2c3a4a : 0x34506a, speed: 2.4, fastSpeed: 4.4, colliders, ground: walkH, surface: (x, z) => (onPier(x, z) || x > prom.x0 ? 'stone' : 'sand') });
  const interact = createInteract(ctx, player), prayer = createPrayer(ctx, { city: 'mecca', player, qibla: (x, z) => ({ x: x + 1000, z: z + 180 }) }); // Mekka liegt ostsüdöstlich
  prayer.interact = interact; ctx.interact = interact;
  interact.add({ obj: coach.group, color: 'blue', radius: 10, near: 2.6, push: 0.04, x: 69, z: -46, closest: boxClosest(coach.group, 1.6, 6.2), key: 'bus', label: T.back(medina), run() { sfx.bus(); ctx.city?.('bus', from); } });
  interact.add({ obj: kiosk, color: 'gold', radius: 7, near: 3, x: 45.4, z: 26, key: 'kiosk', label: T.tea, run() { sfx.drink(); ui.toast(T.teaDone, 2400); } });
  interact.add({ obj: info, color: 'gold', radius: 6, near: 2.2, x: 41, z: -9, key: 'info', label: T.infoSign, run() { ui.info(`<p>${T.info}</p>`); ui.el.panel.classList.remove('collapsed'); } });
  interact.add(prayer.spot({ obj: mosObj, x: 89, z: 42, key: 'pray', radius: 14, near: 5 }));
  const map = showMinimap(ctx, { title: 'Karte · ' + T.title, city: 'mecca', bounds: { x0: -460, x1: 130, z0: -230, z1: 230 }, areas: [prom, { x0: 0, x1: 44, z0: -215, z1: 215 }, PIER], roads: [{ x0: 68, x1: 84, z0: -230, z1: 230 }], blocks: [...towers.footprints, { x: mos.x, z: mos.z, w: 18, d: 22 }],
    shapes: [{ t: 'rect', x0: -900, x1: -4, z0: -600, z1: 600, c: '#8fcdd8' }, { t: 'circle', x: ISLE.x, z: ISLE.z, r: 32, c: '#ecd9ac', label: 'Insel' }],
    pois: [{ x: -60, z: 0, icon: '🌊', label: 'Steg · Jetski' }, { x: 69, z: -46, icon: '🚌', label: 'Bus zurück' }, { x: 89, z: 42, icon: '🕌', label: T.mosque }, { x: 45, z: 26, icon: '🥤', label: 'Säfte' }, { x: 41, z: -9, icon: '📜', label: 'Infotafel' }] });

  // ---------- Jetskis (gleiche Steuerung wie die Fahrzeuge der Stadt), Aktivitäten ----------
  const baseActions = [];
  const borrow = createBorrow(ctx, { player, interact, stands: [], colliders, waterColliders, ground: rideH, offroad: inWater, rentNear: false, destinations: [], baseActions, where: from, map, leaveHint: T.tooFar,
    canLeave: (x, z) => sx(z) - x < 12 || (x > PIER.x0 - 7 && Math.abs(z) < 9) });
  const moor = [[-58, 4.4], [-52, 4.4], [-58, -4.4], [-52, -4.4], [-46, 4.4], [-46, -4.4]]; for (const [x, z] of moor) borrow.addRental('jetski', x, z, -Math.PI / 2);
  const gates = [[-118, 26], [-172, 66], [-236, 104], [-300, 128], [-378, 112], [-408, 40], [-396, -40], [-352, -86], [-290, -116], [-212, -120], [-150, -84], [-104, -34]].map(([x, z]) => ({ x, z }));
  const junk = [new THREE.MeshStandardMaterial({ color: 0x4fa8d8, transparent: true, opacity: 0.8, roughness: 0.2 }), new THREE.MeshStandardMaterial({ color: 0xe9e9e6, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0xd9402f, roughness: 0.4, metalness: 0.3 })];
  const trash = (i) => { const g = new THREE.Group(), m = i % 3 === 0 ? new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.32, 0.32, 1.1, 10), new THREE.CylinderGeometry(0.12, 0.3, 0.4, 10).translate(0, 0.72, 0)]), junk[0]) : i % 3 === 1 ? new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0).scale(1, 0.7, 1.2), junk[1]) : new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 12), junk[2]); m.rotation.z = 1.3; m.position.y = 0.35; g.add(m); return g; };
  const act = createActivities(ctx, { world, player, interact, map, borrow, onChange: () => refresh(), busy: () => null, defs: [
    { id: 'ski', type: 'race', kind: 'jetski', pts: gates, R: 5.5, H: 3.4, y: (x, z) => surf(x, z), reward: (me, r) => (me.t ? [40, 30, 20][Math.min(2, r)] : 0) },
    { id: 'meer', type: 'hunt', coop: true, n: 12, r: 4.2, limit: 300, glow: 4.5, apart: 40, show: 400, kind: 'jetski', start: { x: -84, z: 0, h: -Math.PI / 2 }, y: (x, z) => surf(x, z), bob: 0, mesh: trash, spot: freeSpot([{ x0: -430, x1: -90, z0: -170, z1: 180 }], [{ type: 'circle', x: ISLE.x, z: ISLE.z, r: ISLE.r + 10 }], 2, (x, z) => RAMPS.every((q) => Math.hypot(q.x - x, q.z - z) > 18)) },
    { id: 'quiz', type: 'quiz', reward: (me) => me.right * 4 },
  ] });
  function refresh() { baseActions.length = 0; baseActions.push(...act.buttons()); if (!borrow.driving && !borrow.passenger) ui.actions(baseActions); }
  refresh(); wallet.show(true);

  // ---------- Menschen auf der Promenade, Delfine, Gischt ----------
  const N = mobile ? 34 : 60, crowd = createCrowd(world, N, { ihram: false, men: 0.55 });
  const spot = () => ({ x: rr(prom.x0 + 6, prom.x1 - 4), z: rr(-150, 150) });
  const agents = createAgents(crowd, N, () => { const a = spot(), o = [a]; for (let k = 0; k < 3; k++) { const b = spot(); if (Math.random() < 0.5) { b.wait = rr(4, 12); b.act = 'stand'; b.face = -Math.PI / 2; } o.push(b); } return o; }, { speed: 1.05 });
  const life = createLife(ctx, { kind: 'desert' });
  const dolG = (() => { const g = new THREE.SphereGeometry(0.5, 14, 10).scale(0.62, 0.68, 2.3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), k = z < 0 ? 1 - Math.pow(-z / 1.15, 2) * 0.82 : 1 - Math.pow(z / 1.15, 4) * 0.45; p.setX(i, p.getX(i) * k); p.setY(i, p.getY(i) * k - z * z * 0.12); } g.computeVertexNormals(); const tri = (a) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, a[0], a[1], a[2], a[6], a[7], a[8], a[3], a[4], a[5]], 3)); q.computeVertexNormals(); q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2)); return q; }; return mergeGeometries([g.toNonIndexed(), tri([0, 0.28, 0.25, 0, 0.75, -0.3, 0, 0.26, -0.3]), tri([0, -0.12, -1.05, 0.55, -0.2, -1.5, -0.55, -0.2, -1.5])]); })();
  const dol = new THREE.InstancedMesh(dolG, new THREE.MeshStandardMaterial({ color: 0x5f7f92, roughness: 0.3 }), 4); dol.frustumCulled = false; world.add(dol);
  const D = { x: -150, z: 120, h: -1, t: 3 };
  // Gischt (kleine Tropfen) und Schaumspur (flache Flecken auf dem Wasser) hinter jedem Jetski
  const PN = mobile ? 260 : 460, pp = new Float32Array(PN * 3).fill(-99), pa = new Float32Array(PN * 2), pv = Array.from({ length: PN }, () => ({ t: 0, T: 1, vx: 0, vy: 0, vz: 0, s: 1 })); let pi = 0;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aA', new THREE.BufferAttribute(pa, 2));
  const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uPx: { value: 800 }, uL: { value: 1 } },
    vertexShader: 'attribute vec2 aA; uniform float uPx; varying float vA; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aA.x; gl_PointSize = aA.x > 0.0 ? clamp(aA.y * uPx / -mv.z, 1.0, 60.0) : 0.0; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uL; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.1, 1.0, r)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.96, 0.99, 1.0) * uL, a);\n#include <colorspace_fragment>\n}' });
  const spray = new THREE.Points(pg, pm); spray.frustumCulled = false; spray.renderOrder = 4; world.add(spray);
  const FN = mobile ? 300 : 520, fv = Array.from({ length: FN }, () => ({ t: 0, T: 1, x: 0, z: 0, s: 1, r: 0, a: 1 })), fa = new Float32Array(FN); let fi = 0;
  const foamT = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, d = Math.pow(Math.random(), 0.7) * 46, r = 4 + Math.random() * 13; const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.34)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); })();
  const fg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); fg.setAttribute('aF', new THREE.InstancedBufferAttribute(fa, 1));
  const fm = new THREE.MeshBasicMaterial({ map: foamT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 });
  fm.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aF; varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vF;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vF;'); };
  const foamM = new THREE.InstancedMesh(fg, fm, FN); foamM.frustumCulled = false; foamM.renderOrder = 3; world.add(foamM);
  const drop = (x, y, z, vx, vy, vz, T0, s) => { const q = pv[pi]; q.t = q.T = T0; q.vx = vx; q.vy = vy; q.vz = vz; q.s = s; pp.set([x, y, z], pi * 3); pi = (pi + 1) % PN; };
  const patch = (x, z, T0, s, a) => { Object.assign(fv[fi], { t: T0, T: T0, x, z, s, a, r: Math.random() * 6.28 }); fi = (fi + 1) % FN; };
  const wake = new Map();
  function skiSpray(id, x, y, z, h, v, dt) { // entlang der gefahrenen Strecke verteilt → auch bei wenig Bildern pro Sekunde gleichmäßig
    const w = wake.get(id) || { x, z, d: 0, a: 0 }; wake.set(id, w); const mx = x - w.x, mz = z - w.z, L = Math.hypot(mx, mz), sp = Math.min(30, Math.abs(v)), x0 = w.x, z0 = w.z; w.x = x; w.z = z;
    if (sp < 1.5 || L > 25 || y > surf(x, z) + 0.7) return; const fx = Math.sin(h), fz = Math.cos(h);
    for (w.d += L; w.d > 1.1; w.d -= 1.1) { const k = L > 0 ? Math.min(1, w.d / L) : 0, bx = x - mx * k - fx * 1.5, bz = z - mz * k - fz * 1.5, o = 0.55 + Math.random() * 0.25; patch(bx, bz, rr(1.4, 2.1), rr(1.1, 1.5), 0.58); patch(bx + fz * o, bz - fx * o, rr(1.6, 2.6), rr(0.9, 1.2), 0.4); patch(bx - fz * o, bz + fx * o, rr(1.6, 2.6), rr(0.9, 1.2), 0.4); }
    for (w.a += dt * Math.min(110, sp * 5); w.a > 1; w.a--) { const k = Math.random(), s = Math.random() < 0.5 ? -1 : 1, bx = x - mx * k - fx * 1.35 + fz * s * rr(0.15, 0.5), bz = z - mz * k - fz * 1.35 - fx * s * rr(0.15, 0.5); drop(bx, y + 0.2, bz, fz * s * rr(0.3, 1.6) + fx * sp * 0.3, rr(1, 1.8 + sp * 0.1), -fx * s * rr(0.3, 1.6) + fz * sp * 0.3, rr(0.3, 0.7), rr(0.05, 0.14)); }
  }
  let first = 2;
  ui.info(`<p>${T.intro}</p><p class="small">${T.ski} ${U.note}</p>`); ui.el.panel.classList.toggle('collapsed', !!ctx.coastSeen); ctx.coastSeen = true;
  ctx.debugLife = { borrow, act, jobs: true, surf, sx, gates, moor };

  return {
    update(dt) {
      time += dt; prayer.update(dt); player.update(dt);
      const night = clock.night; cityNight.value = night; for (const m of glowL) m.emissiveIntensity = 0.4 + night * 2.2; for (const m of glowM) m.emissiveIntensity = night * 1.6;
      sea.userData.u.uT.value = time;
      const L = light; if (L) { L.lampM.emissiveIntensity = 0.4 + night * 2.4; L.beam.material.opacity = night * 0.1; L.beam.visible = night > 0.05; L.beam.rotation.y += dt * 0.5; }
      buoys.forEach(([x, z], i) => { dm.position.set(x, surf(x, z), z); dm.rotation.set(Math.sin(time + i) * 0.12, 0, Math.cos(time * 0.8 + i) * 0.12); dm.scale.setScalar(1); dm.updateMatrix(); bu.setMatrixAt(i, dm.matrix); }); bu.instanceMatrix.needsUpdate = true;
      for (const q of borrow.parked) if (q.parked && q.veh.kind === 'jetski') { const R = q.veh.root; R.position.y = surf(R.position.x, R.position.z) - 0.16; R.rotation.z = Math.sin(time * 1.3 + R.position.x) * 0.04; }
      // Delfine: springen in Bögen nebeneinander her
      D.t += dt; D.x += Math.sin(D.h) * dt * 5; D.z += Math.cos(D.h) * dt * 5; if (Math.hypot(D.x + 250, D.z) > 230) D.h = Math.atan2(-250 - D.x + rr(-90, 90), -D.z + rr(-90, 90)); if (Math.hypot(D.x - ISLE.x, D.z - ISLE.z) < 65) D.h += dt * 1.2;
      for (let i = 0; i < 4; i++) { const u = ((D.t * 0.32 + i * 0.13) % 1) * 2.6, x = D.x + (i % 2) * 3 - Math.sin(D.h) * i * 2.5, z = D.z + (i > 1 ? 3 : 0) - Math.cos(D.h) * i * 2.5, up = u < 1; dm.position.set(x, WL - 1.4 + (up ? Math.sin(u * Math.PI) * 2.9 : -0.6), z); dm.rotation.order = 'YXZ'; dm.rotation.set(up ? -Math.cos(u * Math.PI) * 0.9 : 0, D.h, 0); dm.scale.setScalar(1); dm.updateMatrix(); dol.setMatrixAt(i, dm.matrix); dm.rotation.order = 'XYZ'; } dol.instanceMatrix.needsUpdate = true;
      agents.update(dt); life.update(dt); if (!act.active) interact.update(dt); borrow.update(dt); act.update(dt); map.update(); towers.update();
      const V = borrow.drive; if (V && V.spec.water) skiSpray('me', V.x, V.y, V.z, V.h, V.v, dt);
      for (const f of ctx.multi?.vehicles || []) if (f.veh.kind === 'jetski') skiSpray(f, f.x, f.y ?? 0, f.z, f.h, 14 * Math.min(1, Math.hypot(f.x - (f.sxp ?? f.x), f.z - (f.szp ?? f.z)) / Math.max(dt, 1e-3) / 8), dt), f.sxp = f.x, f.szp = f.z;
      for (let i = 0; i < PN; i++) { const q = pv[i]; if (q.t <= 0) { pa[i * 2] = 0; continue; } q.t -= dt; const k = Math.max(0, q.t / q.T); q.vy -= 9 * dt; pp[i * 3] += q.vx * dt; pp[i * 3 + 1] += q.vy * dt; pp[i * 3 + 2] += q.vz * dt; pa[i * 2] = k * 0.85; pa[i * 2 + 1] = q.s * (1.8 - k * 0.8); }
      for (let i = 0; i < FN; i++) { const q = fv[i]; if (q.t <= 0) { if (fa[i] !== 0 || !q.off) { fa[i] = 0; q.off = true; dm.position.set(0, -99, 0); dm.scale.setScalar(0); dm.updateMatrix(); foamM.setMatrixAt(i, dm.matrix); } continue; } q.off = false; q.t -= dt; const k = Math.max(0, q.t / q.T); fa[i] = k * q.a; dm.position.set(q.x, surf(q.x, q.z) + 0.1, q.z); dm.rotation.set(0, q.r, 0); dm.scale.setScalar(q.s * (2.6 - k * 1.5)); dm.updateMatrix(); foamM.setMatrixAt(i, dm.matrix); }
      foamM.instanceMatrix.needsUpdate = fg.attributes.aF.needsUpdate = true; fm.color.setScalar(1 - night * 0.55);
      pg.attributes.position.needsUpdate = pg.attributes.aA.needsUpdate = true; pm.uniforms.uPx.value = innerHeight * Math.min(2, devicePixelRatio || 1) * 0.5 / Math.tan(engine.camera.fov * Math.PI / 360); pm.uniforms.uL.value = 1 - night * 0.55;
      if (first > 0 && (first -= dt) <= 0) engine.camera.far = Math.max(engine.camera.far, 2600);
    },
    dispose() { act.dispose(); borrow.dispose(); prayer.dispose(); map.dispose(); interact.dispose(); wallet.show(false); cityNight.value = 0; ui.prompt(null); ui.goal(null); },
  };
}
