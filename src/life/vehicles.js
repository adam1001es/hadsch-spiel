import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyLivery } from '../world/livery.js';

// Fahrzeuge des Lebensspiels (Amanah-Ausleihe): Autos (public/assets/models/cars, CC BY 4.0 Comrade1280),
// Motorrad (vehicles/motorbike.glb, CC BY 4.0 Yakpower), Bus (bus.glb, CC BY 4.0 agungkuncoro13021986).
// Alle mit Front nach +z, Boden y = 0. makeVehicle(kind) gibt sofort eine Gruppe zurück; das Modell wird nachgeladen.
// Räder: Autos haben wheel_fl/fr/rl/rr (Drehpunkt in der Radmitte); beim Motorrad werden die Räder aus der Form erkannt.
// Weitere (vehicles/README.md): Geländemotorräder dirtbike_<farbe> (wheel_f/wheel_r), E-Scooter, Fahrrad, E-Bike, Helikopter
// (rotor_main dreht um y, rotor_tail um x). Beim Laden wird jedes Modell auf Mitte x = z = 0 und Boden y = 0 gesetzt.
export const DIRT_COLORS = ['orange', 'red', 'green', 'black', 'white', 'yellow'];
export const SMALL_KINDS = ['escooter', 'bicycle', 'ebike', 'motorbike', ...DIRT_COLORS.map((c) => 'dirtbike_' + c)];
export const isAir = (k) => k === 'helicopter';
export const CAR_KINDS = ['sedan', 'compact', 'suv', 'minivan', 'hatchback', 'wagon', 'pickup', 'offroad', 'coupe', 'sport'];
export const VEHICLE_NAME = { sedan: 'Limousine', compact: 'Kleinwagen', suv: 'SUV', minivan: 'Minivan', hatchback: 'Schrägheck', wagon: 'Kombi', pickup: 'Pickup', offroad: 'Geländewagen', coupe: 'Coupé', sport: 'Sportwagen', motorbike: 'Motorrad', jetski: 'Jetski', bus: 'Bus', escooter: 'E-Scooter', bicycle: 'Fahrrad', ebike: 'E-Bike', helicopter: 'Helikopter', ...Object.fromEntries(DIRT_COLORS.map((c) => ['dirtbike_' + c, 'Geländemotorrad'])) };
const CAR = { seat: [0.37, -0.14, -0.25], pose: 'drive', len: 4.4, wid: 1.9, wheelR: 0.31, vmax: 15, acc: 5, cam: [9.5, 3.6] };
// hohe Autos: Sitz höher (sonst ragen die Beine unten heraus)
const TALL = { ...CAR, seat: [0.4, 0.12, -0.25], cam: [10.5, 4], vmax: 50, acc: 7 };
// Höchstgeschwindigkeit in m/s (×3,6 = km/h); Nitro bis höchstens 94,4 m/s = 340 km/h
CAR.vmax = 55; CAR.acc = 8.5;
const FAST = { sport: { ...CAR, seat: [0.36, -0.46, 0.15], vmax: 78, acc: 12 }, coupe: { ...CAR, seat: [0.37, -0.26, -0.3], vmax: 70, acc: 11 } }; // flache Autos: tiefer sitzen
export const SPEC = {
  motorbike: { seat: [0, 0.04, -0.28], pose: 'ride', len: 2.1, wid: 0.8, wheelR: 0.33, vmax: 72, acc: 13, cam: [7, 2.8] },
  ...FAST,
  suv: TALL, offroad: TALL, pickup: TALL, minivan: TALL,
  bus: { seat: [0.75, 1.05, 4.9], pose: 'drive', len: 12.4, wid: 3, wheelR: 0.5, vmax: 30, acc: 3.5, cam: [18, 6.5] },
  escooter: { seat: [0, 0.12, -0.15], pose: 'stand', len: 1.1, wid: 0.6, wheelR: 0.1, vmax: 7, acc: 4, cam: [6, 2.6] },
  bicycle: { seat: [0, 0.14, -0.2], pose: 'ride', len: 1.8, wid: 0.6, wheelR: 0.34, vmax: 7, acc: 3, cam: [6, 2.6] },
  ebike: { seat: [0, 0.16, -0.25], pose: 'ride', len: 1.9, wid: 0.6, wheelR: 0.34, vmax: 12, acc: 4, cam: [6, 2.6] },
  dirt: { seat: [0, 0.16, -0.2], pose: 'ride', len: 2.1, wid: 0.8, wheelR: 0.35, vmax: 45, acc: 11, cam: [7, 2.8], offroad: true },
  jetski: { seat: [0, 0.34, -0.25], pose: 'ride', len: 3.1, wid: 1.2, wheelR: 1, vmax: 27, acc: 9, cam: [8.5, 3.2], water: true },
  helicopter: { seat: [0.55, 0.45, 2.4], pose: 'drive', len: 11, wid: 3, wheelR: 1, vmax: 95, acc: 14, cam: [22, 8], air: true },
};
// Sitzplätze (Fahrer = 0): wie viele Leute passen hinein (gemeinsam fahren im Mehrspieler)
export const seatsOf = (kind) => (['bicycle', 'escooter', 'ebike', 'bus'].includes(kind) ? 1 : kind === 'motorbike' || kind === 'jetski' || kind?.startsWith('dirtbike') || kind === 'sport' || kind === 'coupe' ? 2 : 4);
export const specOf = (kind) => (kind?.startsWith('dirtbike') ? SPEC.dirt : SPEC[kind] || CAR);
const FILE = (k) => (k === 'bus' ? 'bus.glb' : CAR_KINDS.includes(k) ? `cars/${k}.glb` : `vehicles/${k}.glb`);
const cache = {};
export const loadVehicle = (kind) => (cache[kind] ||= new GLTFLoader().loadAsync('./assets/models/' + FILE(kind)).then((g) => {
  // Scheiben hell getönt und durchsichtig, damit man sieht, wer im Fahrzeug sitzt
  g.scene.traverse((o) => { const m = o.material; if (o.isMesh && m && /glass/i.test(m.name)) { m.color.set(0x8fa6b3); m.opacity = 0.22; m.transparent = true; m.depthWrite = false; m.roughness = 0.1; m.metalness = 0.2; } });
  return g.scene;
}).catch(() => null));

// einfacher Fahrer (Oberkörper + Kopf mit Ghutra) für Fahrzeuge im Verkehr – sehr leicht, eine geteilte Form
let driverGeo = null;
const driverMat = new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.85 });
function driverMesh() {
  if (!driverGeo) {
    const torso = new THREE.CylinderGeometry(0.17, 0.21, 0.6, 8).translate(0, 0.3, 0);
    const headG = new THREE.SphereGeometry(0.12, 10, 8).translate(0, 0.75, 0.02);
    driverGeo = [torso, headG];
  }
  const g = new THREE.Group(); for (const geo of driverGeo) g.add(new THREE.Mesh(geo, driverMat)); return g;
}

// Motorrad: runde, schmale Teile nahe am Boden vorne/hinten = Räder → in eine Drehgruppe um ihre Mitte legen
function findWheels(model) {
  model.updateMatrixWorld(true);
  const found = [], box = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3();
  model.traverse((o) => {
    if (!o.isMesh) return;
    box.setFromObject(o); box.getSize(s); box.getCenter(c);
    const round = Math.abs(s.y - s.z) < 0.12 && s.y > 0.45 && s.y < 0.9 && s.x < 0.35, low = Math.abs(c.y - s.y / 2) < 0.1;
    if (round && low) found.push({ o, c: c.clone() });
  });
  const wheels = [];
  for (const { o, c: cc } of found) {
    const pivot = new THREE.Group(); const parent = o.parent; parent.updateMatrixWorld(true);
    pivot.position.copy(parent.worldToLocal(cc.clone())); parent.add(pivot); pivot.updateMatrixWorld(true);
    pivot.attach(o); wheels.push({ obj: pivot, steer: cc.z > 0.2 });
  }
  return wheels;
}

// islamlernen.at-Lackierung (src/world/livery.js): Lackteil des Modells finden und im Fahrzeugraum bemalen
function paintLivery(root, m, kind) {
  const sp = root.position.clone(), sq = root.quaternion.clone(); root.position.set(0, 0, 0); root.quaternion.identity(); root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m), inv = root.matrixWorld.clone().invert();
  m.traverse((o) => {
    const n = o.material?.name || '';
    if (o.isMesh && (kind === 'helicopter' ? n === 'body' : /^body/i.test(n))) applyLivery(o, inv.clone().multiply(o.matrixWorld), box, kind === 'helicopter' ? 'blue' : 'red');
  });
  root.position.copy(sp); root.quaternion.copy(sq); root.updateMatrixWorld(true);
}

// Jetski (selbst gebaut aus einfachen Formen, Front nach +z, Wasserlinie y ≈ 0,15). Eigenes Modell einsetzen: Datei
// public/assets/models/vehicles/jetski.glb ablegen und JETSKI_FILE auf true setzen (Front nach +z).
const JETSKI_FILE = false;
const SKI_COLORS = [0x1f9fb8, 0xe07a2c, 0xf2c230, 0x2f8a5a];
let skiN = 0, skiGeo = null;
function jetskiModel() {
  if (!skiGeo) {
    // Rumpf: Querschnitte entlang der Länge (halbe Breite, Kielhöhe, Deckhöhe), vorne spitz und hochgezogen
    const loft = (rows, ring) => { const pos = [], idx = [], n = ring(rows[0]).length; rows.forEach((r) => ring(r).forEach(([x, y]) => pos.push(x, y, r[0]))); for (let a = 0; a < rows.length - 1; a++) for (let b = 0; b < n - 1; b++) { const i = a * n + b; idx.push(i, i + 1, i + n, i + 1, i + n + 1, i + n); } for (const [a, f] of [[0, 1], [rows.length - 1, 0]]) for (let b = 1; b < n - 1; b++) { const i = a * n; f ? idx.push(i, i + b + 1, i + b) : idx.push(i, i + b, i + b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const h = g.toNonIndexed(); h.computeVertexNormals(); return h; };
    const hull = loft([[-1.5, 0.5, 0.02, 0.42], [-0.9, 0.58, -0.04, 0.44], [0, 0.6, -0.06, 0.46], [0.8, 0.5, 0, 0.52], [1.25, 0.3, 0.12, 0.6], [1.6, 0.05, 0.36, 0.64]], ([, w, k, d]) => [[0, k], [w * 0.7, k + 0.08], [w, k + 0.24], [w, d - 0.06], [w * 0.86, d], [-w * 0.86, d], [-w, d - 0.06], [-w, k + 0.24], [-w * 0.7, k + 0.08], [0, k]]);
    const cowl = loft([[0.1, 0.24, 0.42, 0.86], [0.45, 0.32, 0.44, 0.92], [0.85, 0.34, 0.46, 0.82], [1.25, 0.2, 0.54, 0.68], [1.5, 0.05, 0.6, 0.64]], ([, w, k, d]) => [[w, k], [w * 0.95, (k + d) / 2 + 0.05], [w * 0.5, d], [-w * 0.5, d], [-w * 0.95, (k + d) / 2 + 0.05], [-w, k]]);
    const seat = loft([[-1.25, 0.2, 0.42, 0.72], [-0.8, 0.22, 0.42, 0.74], [-0.45, 0.2, 0.42, 0.7], [0, 0.17, 0.42, 0.72], [0.2, 0.14, 0.42, 0.78]], ([, w, k, d]) => [[w * 1.25, k], [w, d - 0.05], [w * 0.7, d], [-w * 0.7, d], [-w, d - 0.05], [-w * 1.25, k]]);
    const bar = new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8).rotateZ(Math.PI / 2).translate(0, 1.02, 0.42), post = new THREE.CylinderGeometry(0.04, 0.06, 0.26, 8).rotateX(-0.5).translate(0, 0.94, 0.46);
    const stripe = loft([[-1.48, 0.512, 0.3, 0.36], [-0.9, 0.592, 0.3, 0.37], [0, 0.612, 0.3, 0.38], [0.8, 0.512, 0.33, 0.42]], ([, w, k, d]) => [[w, k], [w, d], [-w, d], [-w, k]]);
    const glass = new THREE.PlaneGeometry(0.5, 0.26).rotateX(-0.9).translate(0, 1.0, 0.72);
    const vest = new THREE.CylinderGeometry(0.215, 0.225, 0.4, 14, 1, true).scale(1.05, 1, 0.8), strap = new THREE.CylinderGeometry(0.222, 0.228, 0.05, 14, 1, true).scale(1.06, 1, 0.82);
    skiGeo = { hull, cowl, seat, bar, post, stripe, glass, vest, strap };
  }
  const c = SKI_COLORS[skiN++ % SKI_COLORS.length], g = new THREE.Group(), M = (o) => new THREE.MeshStandardMaterial(o), add = (k, m) => { const q = new THREE.Mesh(skiGeo[k], m); q.castShadow = true; g.add(q); return q; };
  const dark = M({ color: 0x23272b, roughness: 0.6 });
  add('hull', M({ color: 0xf6f4ee, roughness: 0.3, side: THREE.DoubleSide })); add('cowl', M({ color: c, roughness: 0.28, metalness: 0.15, side: THREE.DoubleSide })); add('stripe', M({ color: c, roughness: 0.35, side: THREE.DoubleSide })); add('seat', M({ color: 0x2b2f34, roughness: 0.75, side: THREE.DoubleSide })); add('bar', dark); add('post', dark);
  add('glass', M({ color: 0x9fc4d0, transparent: true, opacity: 0.45, roughness: 0.1, side: THREE.DoubleSide })).castShadow = false;
  const v = new THREE.Group(); v.name = 'vest'; const vm = new THREE.Mesh(skiGeo.vest, M({ color: 0xf26a1b, roughness: 0.75, side: THREE.DoubleSide })), sm = new THREE.Mesh(skiGeo.strap, M({ color: 0xffe9a0, roughness: 0.5, side: THREE.DoubleSide })); v.add(vm, sm); v.visible = false; g.add(v); // Schwimmweste des Fahrers
  return g;
}

const isIn = (o, p) => { for (let q = o; q; q = q.parent) if (q === p) return true; return false; };

export function makeVehicle(world, kind, { shadows = true, driver = false, livery = kind === 'helicopter' } = {}) {
  const spec = specOf(kind);
  const root = new THREE.Group(); world.add(root);
  const v = { kind, spec, root, wheels: [], ready: false, spin: 0, name: VEHICLE_NAME[kind] || 'Auto', driver: null };
  if (driver) { v.driver = driverMesh(); v.driver.position.set(spec.seat[0], spec.seat[1] + (kind === 'motorbike' ? 0.15 : 0.5), spec.seat[2]); root.add(v.driver); }
  if (kind === 'jetski' && !JETSKI_FILE) {
    const m = jetskiModel(); root.add(m); v.ready = true; const vest = m.getObjectByName('vest'); vest.position.set(0, 0.99, -0.24); vest.rotation.x = 0.3;
    v.vest = (on) => { vest.visible = !!on; };
  } else loadVehicle(kind).then((sc) => {
    if (!sc || !root.parent) return;
    const raw = sc.clone(true), m = new THREE.Group(); m.add(raw); root.add(m);
    // auf Mitte und Boden setzen (manche Modelle sind im Paket verschoben)
    const bb = new THREE.Box3().setFromObject(raw), cc = bb.getCenter(new THREE.Vector3());
    raw.position.set(-cc.x, -bb.min.y, -cc.z);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = shadows; o.receiveShadow = true; } });
    if (livery) paintLivery(root, m, kind);
    if (kind === 'motorbike') v.wheels = findWheels(m);
    else if (kind.startsWith('dirtbike')) { for (const n of ['wheel_f', 'wheel_r']) { const w = m.getObjectByName(n); if (w) v.wheels.push({ obj: w, steer: n === 'wheel_f' }); } }
    else if (kind === 'helicopter') {
      // Rotoren neu aufhängen: Drehpunkt = Mitte der Rotorblätter (der Drehpunkt in der Datei liegt daneben)
      // in Ruhelage messen (Lage/Drehung des Fahrzeugs kurz zurücksetzen, sonst werden die Messkästen schief)
      const sp = root.position.clone(), sq = root.quaternion.clone(); root.position.set(0, 0, 0); root.quaternion.identity();
      root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), hub = new THREE.Vector3();
      // Im Modell heißen die Teile: „elise“ = Hauptrotor (Blätter), „rotor_main/rotor_tail“ = Heckrotor (Fenestron), „interior“ = Kabine
      const repivot = (obj) => {
        if (!obj) return null;
        obj.updateMatrixWorld(true); obj.geometry?.computeBoundingBox();
        const bb = obj.isMesh ? obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld) : new THREE.Box3().setFromObject(obj), c = bb.getCenter(new THREE.Vector3());
        if (obj.isMesh) { // Nabe = Mitte des kleinsten Kreises um alle Punkte (Blattspitzen liegen gleich weit von der Nabe)
          const pa = obj.geometry.attributes.position, pts = [], q = new THREE.Vector3();
          for (let i = 0; i < pa.count; i += Math.max(1, (pa.count / 600) | 0)) { q.fromBufferAttribute(pa, i).applyMatrix4(obj.matrixWorld); pts.push([q.x, q.z]); }
          let cx = c.x, cz = c.z;
          for (let it = 1; it < 400; it++) { let far = pts[0], fd = -1; for (const p of pts) { const d = (p[0] - cx) ** 2 + (p[1] - cz) ** 2; if (d > fd) { fd = d; far = p; } } cx += (far[0] - cx) / (it + 1); cz += (far[1] - cz) / (it + 1); }
          c.x = cx; c.z = cz;
        }
        const parent = obj.parent, piv = new THREE.Group(); parent.add(piv); piv.position.copy(parent.worldToLocal(c.clone())); piv.updateMatrixWorld(true); piv.attach(obj);
        return { piv, c: c.applyMatrix4(inv) };
      };
      const meshNamed = (n) => { let r = null; m.traverse((o) => { if (!r && o.isMesh && (o.name === n || o.material?.name === n)) r = o; }); return r; };
      const rm = repivot(meshNamed('elise')), rt = repivot(m.getObjectByName('rotor_tail')), rt2 = repivot(m.getObjectByName('rotor_main'));
      v.rotorMain = rm?.piv || null; v.rotorTail = rt?.piv || null; v.rotorTail2 = rt2?.piv || null;
      const cab = meshNamed('interior');
      if (cab) { cab.geometry.computeBoundingBox(); const bb = cab.geometry.boundingBox.clone().applyMatrix4(cab.matrixWorld).applyMatrix4(inv), c = bb.getCenter(new THREE.Vector3());
        v.seatPos = new THREE.Vector3(c.x + 0.3, bb.min.y - 0.15, c.z + 0.1); } // Pilot in der Kabine
      const body = new THREE.Box3();
      root.position.copy(sp); root.quaternion.copy(sq); root.updateMatrixWorld(true);
    }
    else for (const n of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) { const w = m.getObjectByName(n); if (w) { w.rotation.order = 'YXZ'; v.wheels.push({ obj: w, steer: n.includes('f') && n[6] === 'f' }); } }
    v.ready = true;
  });
  // Räder drehen (Geschwindigkeit m/s) und Vorderräder lenken (Radiant)
  v.rotor = 0; // Helikopter: Rotordrehzahl 0…1
  v.roll = (speed, dt, steer = 0) => {
    if (v.rotorMain) { v.rotorMain.rotation.y += dt * 11 * v.rotor; for (const t of [v.rotorTail, v.rotorTail2]) if (t) t.rotation.x += dt * 17 * v.rotor; } // langsam genug, dass man das Drehen sieht
    v.spin += (speed * dt) / spec.wheelR;
    for (const w of v.wheels) { w.obj.rotation.order = 'YXZ'; w.obj.rotation.x = v.spin; if (w.steer) w.obj.rotation.y = steer * 0.5; }
  };
  // Weltposition des Sitzes (für die Figur)
  // Sitz i (0 = Fahrer, 1 = Beifahrer, 2/3 = hinten; Zweiräder: 1 = hinter dem Fahrer)
  v.seat = (out = new THREE.Vector3(), i = 0) => {
    if (v.seatPos) out.copy(v.seatPos); else out.set(...spec.seat);
    if (i > 0) {
      if (spec.pose === 'ride') out.set(out.x, out.y + 0.06, out.z - 0.5);
      else { if (i % 2 === 1) out.x = -out.x; if (i >= 2) out.z -= kind === 'helicopter' ? 1.3 : 0.95; }
    }
    return out.applyMatrix4(root.matrixWorld);
  };
  return v;
}
