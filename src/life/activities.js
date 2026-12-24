import * as THREE from 'three';
import { ACT as T } from '../content/life.js';
import { TEXT, GLOSSARY } from '../content/hajj.js';
import { createFigure, resolve } from '../core/player.js';
import { peopleModels } from '../world/crowd.js';
import { wallet } from './wallet.js';
import { bubbles } from './borrow.js';
import * as sfx from '../core/sfx.js';

// Aktivitäten im Lebensspiel – allein oder gemeinsam mit allen, die gerade am selben Ort sind (Mehrspieler über multi.js).
// Wer etwas startet, lädt die anderen ein (Karte „Mitmachen“); alle bekommen dieselbe Zufallszahl und spielen gleichzeitig.
// Ereignis „act“: offer { k, sid, seed, cd } · join · list { p } · go { p } · cancel · p { n, t, d } (Stand) · got { i } · bye
// Ereignis „say“: { n } = vorgefertigter Gruß (kein freier Text, kein Chat). Belohnung ohne Einsatz – kein Glücksspiel.
// opts: { world, player, interact, map, borrow, defs: [{ id, … }], busy() → Hinweis oder null, onChange() }
//   Rennen:  { id, type: 'race', kind: null | Fahrzeugart | (platz) => Fahrzeugart, pts: [{x,z}], R, H, y(x,z), pay: [1., 2., Rest], off(an) }
//   Suche:   { id, type: 'hunt', n, r, limit, coop, spot(rnd) → {x,z}, mesh(i) → Object3D, y(x,z), kind, start }
//   Quiz:    { id, type: 'quiz' }   Helfen: { id, type: 'help', n, stall: {x,z}, spot(rnd) }
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (s) => String(s ?? '•').slice(0, 2).replace(/[<>&"]/g, '');
const deed = () => { try { const o = JSON.parse(localStorage.getItem('hp-life') || '{}'); o.v = 1; o.amanah = (o.amanah || 0) + 1; localStorage.setItem('hp-life', JSON.stringify(o)); } catch { /* egal */ } };

export function createActivities(ctx, { world, player, interact, map, borrow = null, defs, busy = () => null, onChange = () => {} }) {
  const { ui, engine } = ctx, multi = ctx.multi, myId = multi?.myId || 'ich';
  const here = () => (multi?.status?.().others || []).filter((p) => p.s === ctx.stationIndex);
  const send = (d) => multi?.send?.('act', d);
  const mine = () => { const s = multi?.status?.() || {}; return { i: s.me || (ctx.profile?.name || '•')[0].toUpperCase(), col: s.myCol || '#e6c46e' }; };
  const talk = bubbles(engine);
  let S = null, inv = null, run = null, aim = null; // Sitzung, offene Einladung, laufendes Spiel

  // ---------- Oberfläche ----------
  const mk = (id, hidden = true) => { const e = document.createElement('div'); e.id = id; e.hidden = hidden; document.body.appendChild(e); return e; };
  const pop = mk('actPop'), hud = mk('actHud'), card = mk('actCard'), big = mk('actCount');
  const chip = (id, p, txt = '') => `<span class="ac-chip${id === myId ? ' me' : ''}"><i style="background:${p.col}">${esc(p.i)}</i>${txt}</span>`;
  function menu() {
    const n = here().length;
    pop.innerHTML = `<div class="jb-card"><div class="jb-head"><span>🎯 ${T.title}</span><button type="button" class="jb-x" aria-label="Schließen">✕</button></div>
      <p class="jb-sub">${n ? T.with(n) : T.alone}</p>
      <div class="jb-list">${defs.map((d) => { const t = T.list[d.id]; return `<button type="button" data-a="${d.id}"><span class="i">${t.icon}</span><span><b>${t.name}</b>${t.info}</span><em>${t.pay}<small>${d.coop ? T.coop : T.versus}</small></em></button>`; }).join('')}</div>
      <p class="ac-gt">👋 ${T.greetTitle}</p><div class="ac-say">${T.say.map((s, i) => `<button type="button" data-s="${i}">${s}</button>`).join('')}</div></div>`;
    pop.hidden = false;
  }
  function greetMenu() {
    pop.innerHTML = `<div class="jb-card small"><div class="jb-head"><span>👋 ${T.greetTitle}</span><button type="button" class="jb-x" aria-label="Schließen">✕</button></div><div class="ac-say">${T.say.map((s, i) => `<button type="button" data-s="${i}">${s}</button>`).join('')}</div></div>`;
    pop.hidden = false;
  }
  pop.addEventListener('click', (e) => {
    if (e.target === pop || e.target.closest('.jb-x')) { pop.hidden = true; return; }
    const s = e.target.closest('[data-s]'); if (s) { pop.hidden = true; say(+s.dataset.s); return; }
    const a = e.target.closest('[data-a]'); if (a) { pop.hidden = true; offer(defs.find((d) => d.id === a.dataset.a)); }
  });

  // ---------- Grüßen: Sprechblase über der Figur, kurzes Winken ----------
  let waveT = 0;
  const headOf = (id) => { const v = new THREE.Vector3(); return () => { const o = id === myId ? player.fig.root : multi?.figOf?.(id); if (o) { v.copy(o.position); v.y += 2.35; } return v; }; };
  function say(n) {
    talk.say(T.say[n], headOf(myId), 3200, 'me'); multi?.send?.('say', { n });
    if (!player.ride && !player.frozen && player.fig.poseName === 'stand') { player.fig.pose('istilam'); waveT = 1.4; } // Hand heben
  }
  const offSay = multi?.on?.('say', (d, from) => {
    const s = T.say[d?.n]; if (!s) return;
    if (multi.figOf?.(from.id)) talk.say(s, headOf(from.id), 3600, 'npc'); else ui.toast(`${esc(from.i)}: ${s}`, 2600);
    if (d.n === T.hereIdx && from.x != null && !S) { map?.setTarget?.({ x: from.x, z: from.z, label: T.calls(esc(from.i)) }); ui.toast('📍 ' + T.calls(esc(from.i)), 2600); }
  });

  // ---------- Einladen, Mitmachen, Start ----------
  function offer(def, again = false) {
    if (S) { ui.toast(T.busy, 2000); return; }
    const why = busy(def); if (why) { ui.toast(why, 2400); return; }
    const others = here().length, seed = 1 + ((Math.random() * 2e9) | 0), sid = myId + '-' + (seed % 9973);
    S = { def, sid, seed, host: true, phase: 'lobby', t: others ? 15 : 0, players: new Map([[myId, { ...mine(), n: 0 }]]) };
    if (others) { send({ a: 'offer', k: def.id, sid, seed, cd: 15 }); lobby(); } else start();
  }
  function lobby() {
    const t = T.list[S.def.id];
    card.innerHTML = `<b>${t.icon} ${t.name}</b><span class="ac-sub">${T.lobby} <em>${T.startIn(Math.ceil(S.t))}</em></span><div class="ac-row">${[...S.players].map(([id, p]) => chip(id, p, id === myId ? T.you : '')).join('')}</div>
      <div class="ac-btns">${S.host ? `<button type="button" class="p" data-c="go">${T.startNow}</button>` : ''}<button type="button" data-c="x">${T.cancel}</button></div>`;
    card.hidden = false;
  }
  function showInvite() {
    const t = T.list[inv.def.id];
    card.innerHTML = `<b>${t.icon} ${T.invite(esc(inv.i), t.name)}</b><span class="ac-sub">${t.info} <em>${T.startIn(Math.ceil(inv.t))}</em></span><div class="ac-btns"><button type="button" class="p" data-c="join">${T.join}</button><button type="button" data-c="no">${T.no}</button></div>`;
    card.hidden = false;
  }
  card.addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return;
    if (c === 'go' && S?.host) { send({ a: 'go', sid: S.sid, p: pack() }); start(); }
    else if (c === 'x') { if (S) { send({ a: S.host && S.phase === 'lobby' ? 'cancel' : 'bye', sid: S.sid }); stop(T.cancelled); } }
    else if (c === 'no') { inv = null; card.hidden = true; }
    else if (c === 'join' && inv) {
      const why = busy(inv.def); if (why) { ui.toast(why, 2400); return; }
      S = { def: inv.def, sid: inv.sid, seed: inv.seed, host: false, phase: 'lobby', t: inv.t, players: new Map([[inv.from, { i: inv.i, col: inv.col, n: 0 }], [myId, { ...mine(), n: 0 }]]) };
      inv = null; send({ a: 'join', sid: S.sid }); lobby();
    } else if (c === 'again') { const d = S?.def; stop(); if (d) offer(d, true); }
    else if (c === 'end') stop();
  });
  const pack = () => [...S.players].map(([id, p]) => [id, p.i]);
  const colOf = (id) => here().find((o) => o.id === id)?.col || '#8fd16a';
  const merge = (list) => { for (const [id, i] of list || []) if (!S.players.has(id)) S.players.set(id, { i: esc(i), col: colOf(id), n: 0 }); };
  const offAct = multi?.on?.('act', (d, from) => {
    if (!d?.sid) return; const id = from.id;
    if (d.a === 'offer') { const def = defs.find((q) => q.id === d.k); if (!def || S || inv) return; inv = { def, sid: d.sid, seed: d.seed, t: Math.min(20, d.cd || 15), from: id, i: esc(from.i), col: colOf(id) }; sfx.chime?.(); showInvite(); return; }
    if (inv && inv.sid === d.sid) { if (d.a === 'cancel') { inv = null; if (!S) card.hidden = true; } else if (d.a === 'go' && !d.late) inv.t = Math.min(inv.t, 4); } // nach dem Start noch kurz offen
    if (!S || S.sid !== d.sid) return;
    if (d.a === 'join') { if (S.phase === 'lobby') { S.players.set(id, { i: esc(from.i), col: colOf(id), n: 0 }); if (S.host) send({ a: 'list', sid: S.sid, p: pack() }); lobby(); }
      else if (S.phase !== 'done' && !S.players.has(id)) { S.players.set(id, { i: esc(from.i), col: colOf(id), n: 0 }); if (S.host) send({ a: 'go', sid: S.sid, p: pack(), late: 1, g: run?.state?.() }); } } // knapp zu spät getippt: darf trotzdem mit
    else if (d.a === 'list') { merge(d.p); if (S.phase === 'lobby') lobby(); }
    else if (d.a === 'go') { merge(d.p); if (S.phase === 'lobby') { start(); d.g?.forEach((by, i) => by && run?.got?.(i, by)); } }
    else if (d.a === 'cancel') { if (S.phase === 'lobby') stop(T.cancelled); }
    else if (d.a === 'bye') { const p = S.players.get(id); if (p) { p.left = true; run?.left?.(id); if (S.phase === 'done') results(); else if (S.phase === 'lobby') { S.players.delete(id); lobby(); } } }
    else if (d.a === 'p') { const p = S.players.get(id); if (p) { if (!run?.state) p.n = +d.n || 0; if (d.t != null) p.t = +d.t; if (d.d) p.done = true; run?.progress?.(id, d); if (S.phase === 'done') results(); } }
    else if (d.a === 'got') run?.got?.(d.i, id);
  });
  function start() {
    card.hidden = true; S.phase = 'count'; S.t = 3.4; S.time = 0; S.rnd = rng(S.seed);
    S.order = [...S.players.keys()].sort(); S.slot = S.order.indexOf(myId);
    interact.enabled = false; ui.prompt(null); ui.el.panel.classList.add('collapsed'); map?.setTarget?.(null);
    if (borrow?.passenger) borrow.leavePax(true);
    run = ({ race, hunt, quiz, help })[S.def.type](S);
    document.body.classList.add('in-act');
  }
  function finish(note) { // eigenes Spiel zu Ende → Ergebnis zeigen, Belohnung
    if (!S || S.phase === 'done') return; S.phase = 'done'; S.note = note || '';
    const me = S.players.get(myId); me.done = true; run?.end?.(); run = null; borrow?.arm?.(false); interact.enabled = true; hud.hidden = true; ui.goal(null); document.body.classList.remove('in-act');
    const pay = S.def.reward ? S.def.reward(me, ranking().findIndex(([id]) => id === myId), S) : 0;
    if (pay > 0) { wallet.add(pay, false); S.paid = pay; } if (S.def.coop) deed();
    sfx.chime?.(); results();
  }
  function stop(text) {
    if (run) { run.end?.(); run = null; } S = null; card.hidden = hud.hidden = big.hidden = true; card.classList.remove('res'); interact.enabled = true; ui.goal(null); document.body.classList.remove('in-act'); if (text) ui.toast(text, 1800); onChange();
  }
  const ranking = () => [...S.players].sort(([, a], [, b]) => (S.def.type === 'race' ? (b.done && b.t ? 1 : 0) - (a.done && a.t ? 1 : 0) || (a.t && b.t ? a.t - b.t : b.n - a.n) : b.n - a.n));
  function results() {
    const t = T.list[S.def.id], race = S.def.type === 'race', R = ranking(), multiP = R.length > 1, total = R.reduce((s, [, p]) => s + p.n, 0);
    const val = (p) => (race ? (p.t ? fmt(p.t) : p.left ? T.left : p.done ? '–' : T.running) : p.n + (S.def.type === 'quiz' ? ' P.' : ''));
    card.innerHTML = `<b>${t.icon} ${S.note || T.done}</b>${S.def.coop ? `<span class="ac-sub">${total} ${t.unit} · ${T.deed}</span>` : S.paid ? `<span class="ac-sub">${T.earned(S.paid)}${S.best ? ' · ' + T.best : ''}</span>` : ''}
      ${multiP || !S.def.coop ? `<ol class="ac-rank">${R.map(([id, p]) => `<li class="${id === myId ? 'me' : ''}"><i style="background:${p.col}">${esc(p.i)}</i><span>${id === myId ? T.you : ''}</span><b>${val(p)}</b></li>`).join('')}</ol>` : ''}
      <div class="ac-btns"><button type="button" class="p" data-c="again">${T.again}</button><button type="button" data-c="end">${T.close}</button></div>`;
    card.classList.add('res'); card.hidden = false;
  }
  let hudKey = '';
  function showHud(text, val = (p) => p.n) {
    const k = text + [...S.players].map(([id, p]) => id + val(p) + (p.done ? 'd' : '')).join();
    if (k === hudKey && !hud.hidden) return; hudKey = k;
    hud.innerHTML = `<b>${T.list[S.def.id].icon} ${text}</b>${S.players.size > 1 ? `<div class="ac-row">${ranking().map(([id, p]) => chip(id, p, (p.done && S.def.type === 'race' ? '🏁' : '') + val(p))).join('')}</div>` : ''}<button type="button" class="ac-x" aria-label="${T.cancel}">✕</button>`;
    hud.hidden = false;
  }
  hud.addEventListener('click', (e) => { if (e.target.closest('.ac-x') && S) { send({ a: 'bye', sid: S.sid }); stop(T.cancelled); } });
  const arrow = (x, z, text) => { aim = { x, z }; // Zielzeile mit Richtungspfeil (auch beim Fahren: Kamera als Bezug)
    const P = player.pos, c = engine.camera.position, D = borrow?.drive, view = D ? Math.atan2(P.x - c.x, P.z - c.z) : player.viewYaw + Math.PI, want = Math.atan2(x - P.x, z - P.z);
    const a = Math.atan2(Math.sin(want - view), Math.cos(want - view)); ui.goal(`${text} · ${Math.round(Math.hypot(x - P.x, z - P.z))} m`, -a); if (!D) player.guideTo(x, z);
  };
  const report = (me, extra = {}) => send({ a: 'p', sid: S.sid, n: me.n, t: me.t, d: me.done ? 1 : 0, ...extra });
  // Fahrzeug bereitstellen und an den Startplatz setzen
  function mount(kind, x, z, h) {
    if (borrow.drive && borrow.drive.veh.kind !== kind) borrow.exit(false, true);
    if (!borrow.drive) borrow.rent(kind, x, z, h);
    const D = borrow.drive; if (D) { Object.assign(D, { x, z, h, v: 0, vy: 0, slip: 0, steer: 0, air: false, camH: h, vyG: null }); borrow.arm?.(false); } return D;
  }

  // ---------- Rennen durch Ringe ----------
  const ringG = new THREE.TorusGeometry(1, 0.075, 10, 48);
  const ringM = [new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffb81a, emissiveIntensity: 1.7, roughness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xc98a1a, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, roughness: 0.4 })];
  function race(S) {
    const d = S.def, P = d.pts, me = S.players.get(myId), kind = typeof d.kind === 'function' ? d.kind(S.slot) : d.kind;
    const dir = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + (i ? 0 : 1))]; return Math.atan2(b.x - a.x, b.z - a.z); };
    const h0 = dir(0), gap = kind ? 4.2 : 1.8, n = S.players.size, back = kind ? 22 : 7, off = (S.slot - (n - 1) / 2) * gap;
    const s0 = { x: P[0].x - Math.sin(h0) * back + Math.cos(h0) * off, z: P[0].z - Math.cos(h0) * back - Math.sin(h0) * off };
    let next = 0, prev = null; const mul = player.speedMul;
    const rings = [0, 1].map((k) => { const m = new THREE.Mesh(ringG, ringM[k]); m.scale.setScalar(d.R); m.castShadow = false; world.add(m); return m; });
    const place = () => rings.forEach((m, k) => { const p = P[next + k]; m.visible = !!p; if (p) { m.position.set(p.x, d.y(p.x, p.z) + d.H, p.z); m.rotation.y = dir(next + k); } });
    d.off?.(true); place();
    if (kind) mount(kind, s0.x, s0.z, h0); else { if (borrow?.drive) borrow.exit(false, true); player.teleport(s0.x, s0.z, h0); player.freeze(true); }
    return {
      hold() { const D = borrow?.drive; if (kind && D) { D.x = s0.x; D.z = s0.z; D.v = 0; D.h = h0; borrow.arm?.(false); } },
      go() { if (!kind) { player.freeze(false); player.speedMul = 1.8; } else borrow.arm?.(true); },
      update(dt) {
        const D = borrow?.drive, o = D || player.pos;
        if (kind && !D) { finish(T.cancelled); return; } // abgestiegen
        const p = P[next];
        if (prev) { // nächster Punkt der Bewegung zum Ring (auch bei hohem Tempo)
          const vx = o.x - prev.x, vz = o.z - prev.z, l = vx * vx + vz * vz, u = l ? Math.max(0, Math.min(1, ((p.x - prev.x) * vx + (p.z - prev.z) * vz) / l)) : 0;
          if (Math.hypot(prev.x + vx * u - p.x, prev.z + vz * u - p.z) < d.R + (kind ? 2.5 : 0.6)) {
            next++; me.n = next; sfx.ding(next);
            if (next >= P.length) { me.t = S.time; me.done = true; const key = 'hp-act-' + ctx.stationIndex + '-' + d.id; let b = 0; try { b = +(localStorage.getItem(key) || 0); if (!b || me.t < b) { localStorage.setItem(key, String(me.t)); S.best = true; } } catch { /* egal */ } report(me); finish(); return; }
            report(me); place();
          }
        }
        prev = { x: o.x, z: o.z }; rings[0].rotation.z += dt * 1.5; rings.forEach((m, k) => { const q = P[next + k]; if (q) m.position.y = d.y(q.x, q.z) + d.H; });
        arrow(P[next].x, P[next].z, T.nextRing); showHud(`${T.ring(next + 1, P.length)} · ${fmt(S.time)}`, (q) => q.n);
        if (S.time > 420) finish(T.timeUp);
      },
      end() { for (const m of rings) m.removeFromParent(); player.speedMul = mul; if (!kind) player.freeze(false); d.off?.(false); },
    };
  }

  // Wer hat was? Alle zählen aus derselben Liste; greifen zwei gleichzeitig zu, gilt überall die kleinere Kennung
  const claim = (S, list, i, id) => {
    const q = list[i]; if (!q || q.by === id || (q.by && q.by < id)) return false;
    const fresh = !q.by; q.by = id; for (const [k, p] of S.players) p.n = list.filter((x) => x.by === k).length; return fresh;
  };

  // ---------- Suchen und Einsammeln (gegeneinander oder gemeinsam) ----------
  const glowT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,220,140,.95)'); r.addColorStop(0.4, 'rgba(255,190,90,.35)'); r.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  function hunt(S) {
    const d = S.def, t = T.list[d.id], me = S.players.get(myId), items = [], used = [];
    for (let i = 0; i < d.n; i++) {
      let p = null; for (let k = 0; k < 400; k++) { const c = d.spot(S.rnd); if (c) p = c; if (c && (k > 80 || used.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > (d.apart || 14)))) break; }
      used.push(p); const o = d.mesh(i); o.position.set(p.x, d.y(p.x, p.z), p.z); world.add(o);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 })); s.scale.setScalar(d.glow || 2.2); s.position.y = 0.6; o.add(s);
      items.push({ ...p, o, by: null });
    }
    const kind = typeof d.kind === 'function' ? d.kind(S.slot) : d.kind, a = (S.slot - (S.players.size - 1) / 2) * 4.2;
    if (kind && !(borrow.drive?.veh.kind === kind)) mount(kind, d.start.x + Math.cos(d.start.h) * a, d.start.z - Math.sin(d.start.h) * a, d.start.h);
    const take = (i, id) => { if (!claim(S, items, i, id)) return; items[i].o.removeFromParent(); const p = S.players.get(id); if (p && id !== myId) ui.toast(T.foundBy(esc(p.i), t.one), 1300); if (items.every((x) => x.by)) setTimeout(() => { if (run === api) finish(T.done); }, 700); };
    const api = {
      go() { if (kind) borrow.arm?.(true); },
      update(dt) {
        const o = borrow?.drive || player.pos; let best = null, bd = 1e9;
        items.forEach((q, i) => { if (q.by || !run) return; q.o.position.y = d.y(q.x, q.z) + (d.bob ?? Math.sin(S.time * 2 + i) * 0.12); q.o.rotation.y += dt * 0.8; const e = Math.hypot(q.x - o.x, q.z - o.z);
          if (e < d.r) { sfx.ding(items.filter((x) => x.by).length); send({ a: 'got', sid: S.sid, i }); take(i, myId); if (S?.phase === 'run') report(me); return; } if (e < bd) { bd = e; best = q; } });
        if (S.phase !== 'run' || !run) return;
        const left = Math.max(0, d.limit - S.time), got = items.filter((q) => q.by).length; if (left <= 0) { finish(T.timeUp); return; }
        if (best) { if (bd < (d.show || 45)) arrow(best.x, best.z, t.go); else { aim = best; ui.goal(T.near(t.go, Math.round(bd / 10) * 10), null); } }
        showHud(`${got}/${d.n} · ${fmt(left)}`);
      },
      got: take, state: () => items.map((q) => q.by), end() { for (const q of items) q.o.removeFromParent(); },
    };
    return api;
  }

  // ---------- Wissens-Duell: Fragen aus den Lernkarten und dem Begriffs-Lexikon (keine neuen Inhalte) ----------
  function questions(r, n) {
    const G = Object.entries(GLOSSARY), pool = TEXT.learn.filter((l) => l.quiz).map((l) => ({ q: l.quiz.q, o: l.quiz.o.map((x) => ({ t: x.html, ok: !!x.ok })), why: l.quiz.o.find((x) => x.ok).why.replace(/^Richtig! ?/, '') }));
    const words = shuffle(G, r).slice(0, n).map(([w, def]) => { const other = shuffle(G.filter(([k]) => k !== w), r).slice(0, 2); const cut = (s) => s.split('. ')[0].replace(/\.$/, ''); return { q: T.means(w), o: [{ t: cut(def), ok: true }, ...other.map(([, s]) => ({ t: cut(s), ok: false }))], why: def }; });
    return shuffle([...shuffle(pool, r).slice(0, Math.ceil(n / 2)), ...words.slice(0, Math.floor(n / 2))], r).map((q) => ({ ...q, o: shuffle(q.o, r) }));
  }
  function quiz(S) {
    const me = S.players.get(myId), Q = questions(S.rnd, 6), box = pop; let k = -1, t = 0, ans = null, show = false; const got = { m: new Map(), has: (id) => (got.m.get(id) ?? -1) >= k }, LIM = 20; // letzte beantwortete Frage je Spieler
    me.right = 0; player.freeze(true);
    const draw = () => {
      const q = Q[k];
      box.innerHTML = `<div class="jb-card ac-quiz"><div class="jb-head"><span>❓ ${T.question(k + 1, Q.length)}</span><button type="button" class="ac-q" aria-label="${T.cancel}">✕</button></div>
        <div class="ac-bar"><i></i></div><p class="ac-ask">${q.q}</p><div class="ac-opts">${q.o.map((o, i) => `<button type="button" data-o="${i}" class="${show ? (o.ok ? 'ok' : ans === i ? 'no' : '') : ans === i ? 'sel' : ''}" ${ans != null || show ? 'disabled' : ''}>${o.t}</button>`).join('')}</div>
        <p class="ac-why">${show ? `<b>${ans == null ? T.late : q.o[ans].ok ? T.right : T.wrong}</b> ${q.why}` : ans != null ? T.wait : ''}</p>
        ${S.players.size > 1 ? `<div class="ac-row">${ranking().map(([id, p]) => chip(id, p, `${p.n}${got.has(id) ? ' ✓' : ''}`)).join('')}</div>` : show ? `<div class="ac-btns"><button type="button" class="p" data-n="1">${T.nextQ}</button></div>` : ''}</div>`;
      box.hidden = false;
    };
    const nextQ = () => { k++; t = 0; ans = null; show = false; if (k >= Q.length) { box.hidden = true; report(me); finish(); } else draw(); };
    const click = (e) => {
      e.stopImmediatePropagation();
      if (e.target.closest('.ac-q')) { send({ a: 'bye', sid: S.sid }); stop(T.cancelled); return; }
      if (e.target.closest('[data-n]') && show) { nextQ(); return; }
      const o = e.target.closest('[data-o]'); if (!o || ans != null || show) return;
      ans = +o.dataset.o; if (Q[k].o[ans].ok) { me.right++; me.n += 10 + Math.round(5 * Math.max(0, 1 - t / LIM)); }
      got.m.set(myId, k); report(me, { q: k }); draw();
    };
    box.addEventListener('click', click, true);
    return {
      progress(id, d) { if (d.q != null) { got.m.set(id, Math.max(d.q, got.m.get(id) ?? -1)); if (k >= 0 && k < Q.length) draw(); } },
      go() { nextQ(); },
      update(dt) {
        t += dt; const bar = box.querySelector('.ac-bar i'); if (bar) bar.style.width = show ? '0%' : Math.max(0, 100 - (t / LIM) * 100) + '%';
        if (!show && (t > LIM || [...S.players].every(([id, p]) => p.left || got.has(id)))) { show = true; t = 0; draw(); }
        else if (show && S.players.size > 1 && t > 6) nextQ();
      },
      left() { if (!box.hidden) draw(); },
      end() { box.removeEventListener('click', click, true); box.hidden = true; player.freeze(false); },
    };
  }

  // ---------- Gemeinsam helfen: Zamzam an durstige Pilger verteilen ----------
  const dropT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(32, 32, 29, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = '#3f8fd0'; g.stroke(); g.fillStyle = '#3f9fe0'; g.beginPath(); g.moveTo(32, 12); g.quadraticCurveTo(48, 34, 46, 40); g.arc(32, 40, 14, 0, Math.PI); g.quadraticCurveTo(16, 34, 32, 12); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  function help(S) {
    const d = S.def, me = S.players.get(myId), L = [], cap = 3; let cups = 0;
    for (let i = 0; i < d.n; i++) {
      let p = null; for (let k = 0; k < 400; k++) { const c = d.spot(S.rnd); if (c) p = c; if (c && (k > 80 || L.every((q) => Math.hypot(q.x - c.x, q.z - c.z) > 16))) break; }
      const f = createFigure(world, { color: [0xe9e4d8, 0x3b4a5a, 0x8a9099, 0x4a4050][i % 4], covered: i % 2 === 1, ring: false, models: peopleModels(), rigged: false }); f.root.position.set(p.x, 0, p.z); f.root.rotation.y = S.rnd() * 6.28;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dropT, transparent: true, depthWrite: false })); s.scale.setScalar(0.62); s.position.y = 2.35; f.root.add(s); L.push({ ...p, f, s, by: null, t: 0 });
    }
    const serve = (i, id) => { const q = L[i]; if (!claim(S, L, i, id)) return; q.s.visible = false; q.f.pose('drink'); q.t = 2.5; if (Math.hypot(q.x - player.pos.x, q.z - player.pos.z) < 30) talk.say(T.thanks, () => new THREE.Vector3(q.x, 2.4, q.z), 2200, 'npc'); if (L.every((x) => x.by)) setTimeout(() => { if (run === api) finish(T.done); }, 1600); };
    const api = {
      update(dt) {
        const P = player.pos; for (const q of L) { if (q.t > 0 && (q.t -= dt) <= 0) q.f.pose('stand'); q.f.update(dt, 0); q.s.position.y = 2.35 + Math.sin(S.time * 3 + q.x) * 0.06; }
        if (cups < cap && Math.hypot(P.x - d.stall.x, P.z - d.stall.z) < 3.4) { cups = cap; sfx.drink(); ui.toast('💧 ' + T.filled(cap), 1500); }
        let best = null, bd = 1e9; L.forEach((q, i) => { if (q.by) return; const e = Math.hypot(q.x - P.x, q.z - P.z); if (e < 2.3 && cups > 0) { cups--; q.f.root.rotation.y = Math.atan2(P.x - q.x, P.z - q.z); send({ a: 'got', sid: S.sid, i }); serve(i, myId); report(me); return; } if (e < bd) { bd = e; best = q; } });
        const open = L.filter((q) => !q.by).length; if (open && !cups) arrow(d.stall.x, d.stall.z, T.fetch); else if (best) arrow(best.x, best.z, T.give(cups)); else ui.goal(null);
        showHud(`${d.n - open}/${d.n}`);
      },
      got: serve, state: () => L.map((q) => q.by), end() { for (const q of L) q.f.root.removeFromParent(); },
    };
    if (borrow?.drive) borrow.exit(false, true);
    return api;
  }

  let hereN = -1, hereT = 0;
  return {
    menu, greetMenu, say, offer, get session() { return S; }, get active() { return !!S; }, get run() { return run; }, get invite() { return inv; }, debugTarget: () => aim, // für Tests
    // Knöpfe für die Aktionsleiste
    buttons: () => [{ label: T.open, kind: 'primary', onClick: menu }, ...(here().length ? [{ label: '👋 ' + T.greet, onClick: greetMenu }] : [])],
    update(dt) {
      talk.update();
      if (waveT > 0 && (waveT -= dt) <= 0 && player.fig.poseName === 'istilam') player.fig.pose('stand');
      if ((hereT -= dt) <= 0) { hereT = 1; const n = here().length ? 1 : 0; if (n !== hereN) { hereN = n; onChange(); } }
      if (inv && !S) { const a = Math.ceil(inv.t); inv.t -= dt; if (inv.t <= 0) { inv = null; card.hidden = true; } else if (Math.ceil(inv.t) !== a) { const e = card.querySelector('em'); if (e) e.textContent = T.startIn(Math.ceil(inv.t)); } }
      if (!S) return;
      if (S.phase === 'lobby') {
        const a = Math.ceil(S.t); S.t -= dt;
        if (S.host && S.t <= 0) { send({ a: 'go', sid: S.sid, p: pack() }); start(); } else if (!S.host && S.t < -4) stop(T.cancelled); // Gastgeber weg
        else if (Math.ceil(S.t) !== a) { const e = card.querySelector('em'); if (e) e.textContent = T.startIn(Math.max(0, Math.ceil(S.t))); }
      } else if (S.phase === 'count') {
        S.t -= dt; run?.hold?.(); const n = Math.ceil(S.t); const txt = n > 0 ? String(Math.min(3, n)) : T.go;
        if (big.textContent !== txt) { big.textContent = txt; big.hidden = false; big.classList.remove('z'); void big.offsetWidth; big.classList.add('z'); }
        if (S.t <= 0) { S.phase = 'run'; run?.go?.(); setTimeout(() => { big.hidden = true; big.textContent = ''; }, 700); }
      } else if (S.phase === 'run') { S.time += dt; run?.update(dt); }
    },
    dispose() { if (S) send({ a: S.host && S.phase === 'lobby' ? 'cancel' : 'bye', sid: S.sid }); run?.end?.(); run = null; S = null; offAct?.(); offSay?.(); talk.clear(); for (const e of [pop, hud, card, big]) e.remove(); document.body.classList.remove('in-act'); },
  };
}

// Freier Punkt in einer Liste von Rechtecken (gleiche Zufallsfolge → bei allen Mitspielern dieselben Orte)
export const freeSpot = (rects, colliders, r = 1.2, extra = () => true) => (rnd) => {
  const A = rects.map((q) => (q.x1 - q.x0) * (q.z1 - q.z0)), sum = A.reduce((a, b) => a + b, 0);
  let u = rnd() * sum, k = 0; while (k < A.length - 1 && u > A[k]) u -= A[k++];
  const q = rects[k], x = q.x0 + 3 + rnd() * (q.x1 - q.x0 - 6), z = q.z0 + 3 + rnd() * (q.z1 - q.z0 - 6);
  const p = { x, z }; resolve(p, r, colliders); return Math.hypot(p.x - x, p.z - z) < 0.01 && extra(x, z) ? { x, z } : null;
};
