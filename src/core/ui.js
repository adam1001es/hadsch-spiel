import { TEXT, TALBIYAH, RABBANA, SAFA_AYAH, ARAFAT_DHIKR, ENDING, GLOSSARY, LEARN_PLUS } from '../content/hajj.js';
import { speak, hasAudio, playAudio, settings, lang, t as tr } from './i18n.js';
import { routeMap } from './route.js';

// Symbole für kleine runde Knöpfe (z. B. beim Fahren): klar, ohne Text
const svg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  auto: svg('<path d="M12 3l7 17-7-3.6L5 20z" fill="currentColor" fill-opacity=".25"/>'),                      // Navigationspfeil: automatisch fahren
  self: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M3.5 10.5l6.6 1M20.5 10.5l-6.6 1M12 14v7"/>'), // Lenkrad: selbst fahren
  exit: svg('<path d="M13 4H6v16h7"/><path d="M10 12h11M17.5 8.5L21 12l-3.5 3.5"/>'),                              // Tür mit Pfeil: aussteigen
  give: svg('<circle cx="7.5" cy="14.5" r="3.5"/><path d="M11 14.5h10M18 14.5v3M15 14.5v2"/><path d="M19 8.5A7 7 0 0 0 7 6"/><path d="M7 3v3h3"/>'), // Schlüssel zurück
};

// Aufnahmen zu den arabischen Texten (public/assets/audio/<name>.mp3; ohne Datei kein Abspielknopf)
const AUDIO = new Map([[TALBIYAH, 'talbiyah'], [RABBANA, 'rabbana'], [SAFA_AYAH, 'safa'], [ARAFAT_DHIKR, 'arafat_dhikr'], [ENDING, 'ending']]);
const later = (fn) => setTimeout(fn, 40); // nach der Übersetzung (MutationObserver)

const $ = (id) => document.getElementById(id);
// Einmalige Zeigehinweise (erster Aktionsknopf, erster Halte-Knopf) – im Browser gemerkt
const seen = (() => { try { return JSON.parse(localStorage.getItem('hp-coach') || '{}'); } catch { return {}; } })();
const markSeen = (k) => { seen[k] = 1; try { localStorage.setItem('hp-coach', JSON.stringify(seen)); } catch { /* egal */ } };

// Begriffe antippen: das erste Vorkommen jedes Fachworts wird zum Knopf; Antippen zeigt eine kurze Erklärung (nur Deutsch)
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GL_RE = new RegExp('(?<![\\p{L}\\-])(' + Object.keys(GLOSSARY).sort((a, b) => b.length - a.length).map(esc).join('|') + ")(?![\\p{L}\\-'])", 'u');
let glPop = null;
function glossify(root) {
  if (lang().code !== 'de') return;
  const seenW = new Set(), nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode; if (!n.parentElement.closest('button,h2,.ar,.k,svg,.rt-days')) nodes.push(n); }
  for (let n of nodes) for (let guard = 0; guard < 8; guard++) {
    const m = n.nodeValue.match(GL_RE); if (!m) break;
    const rest = n.splitText(m.index), after = rest.splitText(m[1].length);
    if (!seenW.has(m[1])) { seenW.add(m[1]); const b = document.createElement('button'); b.type = 'button'; b.className = 'gl'; b.dataset.g = m[1]; b.textContent = m[1]; rest.replaceWith(b); }
    n = after;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('.gl');
  if (!b) { if (glPop && !glPop.hidden) glPop.hidden = true; return; }
  e.stopPropagation(); e.preventDefault();
  if (!glPop) { glPop = document.createElement('div'); glPop.id = 'glPop'; glPop.setAttribute('role', 'status'); document.body.appendChild(glPop); }
  glPop.innerHTML = ''; const h = document.createElement('b'); h.textContent = b.dataset.g; glPop.append(h, ' – ' + GLOSSARY[b.dataset.g]); glPop.hidden = false;
}, true);

// Alles, was der Spieler als Text/Knopf sieht.
export function createUI() {
  const el = {
    day: $('day'), title: $('title'), dots: $('dots'), counter: $('counter'), info: $('info'), actions: $('actions'),
    hold: $('hold'), toast: $('toast'), fade: $('fade'), panel: $('panel'), prompt: $('prompt'), hint: $('hint'),
    goal: $('goal'), goalArrow: $('goalArrow'), goalText: $('goalText'), stick: $('stick'),
    panelToggle: $('panelToggle'), auto: $('autoBtn'), fast: $('fastBtn'),
    choice: $('choice'), choiceQ: $('choiceQ'), choiceOpts: $('choiceOpts'), choiceFb: $('choiceFb'),
    mission: $('mission'), learn: $('learn'), learnCard: $('learnCard'), coach: $('coach'), coachText: $('coachText'),
  };
  let toastTimer = null, hintTimer = null, promptFn = null, promptKey = '';
  let rawInfo = null, rawGoal = null, rawCounter = null, goalName = null; // zuletzt gesetzte (deutsche) Texte – angezeigt wird ggf. die Übersetzung

  // Höhe des unteren Panels als CSS-Variable, damit Joystick und Aktionsknopf darüber sitzen
  const hud = document.getElementById('hud');
  // Höhen von HUD und Zielpfeil → Infokarte sitzt direkt darunter
  const layout = () => {
    const root = document.documentElement.style;
    root.setProperty('--hudH', hud.offsetHeight + 'px');
    root.setProperty('--stackH', (hud.offsetHeight + (el.goal.hidden ? 0 : el.goal.offsetHeight + 4)) + 'px');
    const hasActions = el.actions.childElementCount > 0;
    el.panel.classList.toggle('has-actions', hasActions);
    el.panel.classList.toggle('empty', !hasActions && !el.info.textContent.trim());
    // „mehr“ nur zeigen, wenn der Text länger ist als die kompakte Karte
    const body = el.panel.querySelector('.panel-body');
    // Zugeklappt: nur eine Zeile (Aufgabe). Ohne Aufgabe (z. B. Endbildschirm) wird der Text gezeigt.
    const collapsed = el.panel.classList.contains('collapsed');
    el.panel.classList.toggle('no-mission', el.mission.hidden);
    el.panelToggle.hidden = collapsed;
    el.panelToggle.textContent = 'zuklappen ▴';
    void body;
    // Unterkante der Infokarte → Aktionsknopf/Hinweise darunter (nicht mitten im Text)
    const pb = el.panel.hidden || el.panel.classList.contains('empty') ? 0 : el.panel.getBoundingClientRect().bottom;
    root.setProperty('--panelB', Math.round(pb) + 'px');
  };
  // Infokarte antippen: auf-/zuklappen (nicht beim Tippen auf Knöpfe)
  el.panel.addEventListener('click', (e) => {
    // Knöpfe nie als „Karte antippen“ werten – auch nicht, wenn der Knopf beim Klick schon ersetzt wurde (z. B. Aussteigen)
    if (e.target.closest('#actions button') || e.target.closest('button') || !e.target.isConnected) return;
    el.panel.classList.toggle('collapsed'); el.panel.classList.remove('unread'); layout(); manualOpen = !el.panel.classList.contains('collapsed') ? performance.now() : 0;
  });
  // Automatisch zuklappen, sobald man sich bewegt (Joystick, Tasten, Halten) – die Karte soll die Figur nicht verdecken.
  // Wer die Karte selbst aufklappt, hat 6 s Ruhe, dann klappt sie beim Gehen wieder zu.
  let manualOpen = 0, moveT = 0;
  const autoCollapse = (input, dt) => {
    const moving = Math.hypot(input.move.x, input.move.y) > 0.2 || input.holding;
    const now = performance.now(); if (!moving) moveT = 0; else if (!moveT) moveT = now; // Echtzeit (auch bei wenigen Bildern pro Sekunde)
    if (moveT && now - moveT > 1200 && !el.panel.classList.contains('collapsed') && performance.now() - manualOpen > 6000) { el.panel.classList.add('collapsed'); layout(); }
  };
  const ro = new ResizeObserver(layout); ro.observe(hud); ro.observe(el.panel);
  window.addEventListener('resize', layout);

  el.prompt.addEventListener('click', () => { if (!seen.prompt) { markSeen('prompt'); ui.coach(null); } const f = promptFn; if (f) f(); });
  el.hold.addEventListener('pointerdown', () => { if (!seen.hold) { markSeen('hold'); ui.coach(null); } });
  window.addEventListener('keydown', (e) => {
    if ((e.code === 'Enter' || e.code === 'KeyF') && !el.prompt.hidden && el.choice.hidden) { e.preventDefault(); el.prompt.click(); }
  });

  const ui = {
    el,
    station(index, total, st) {
      el.day.textContent = st.day;
      el.title.textContent = st.title;
      el.dots.innerHTML = '';
      for (let i = 0; i < total; i++) {
        const d = document.createElement('i');
        if (i < index) d.className = 'done'; else if (i === index) d.className = 'now';
        el.dots.appendChild(d);
      }
    },
    // Neuer Text: Karte bleibt klein, ein Punkt zeigt „neu“. Antippen öffnet sie.
    info(html) {
      if (rawInfo !== html) {
        rawInfo = html; el.info.innerHTML = html; if (html && el.panel.classList.contains('collapsed')) el.panel.classList.add('unread');
        // Abspielknopf an arabischen Gebeten, wenn eine Aufnahme vorhanden ist (automatisch abspielen, wenn eingestellt)
        el.info.querySelectorAll('.ar[data-audio]').forEach((a) => hasAudio(a.dataset.audio).then((ok) => {
          if (!ok || !a.isConnected) return;
          const b = document.createElement('button'); b.type = 'button'; b.className = 'play'; b.setAttribute('aria-label', 'Anhören'); b.textContent = '▶';
          b.onclick = (e) => { e.stopPropagation(); playAudio(a.dataset.audio); }; a.prepend(b);
          if (settings.recite) playAudio(a.dataset.audio, null, { auto: true });
        }));
        glossify(el.info);
      }
      layout();
    },
    get counterRaw() { return rawCounter; },
    counter(text) { const t = text || ''; if (rawCounter !== t) { rawCounter = t; el.counter.textContent = t; } },
    // items: [{ label, onClick, kind: 'primary' | 'sunnah' | '' }]
    actions(items = []) {
      el.actions.innerHTML = '';
      for (const it of items) {
        const b = document.createElement('button');
        b.type = 'button';
        if (it.icon && ICONS[it.icon]) { // kleiner runder Symbol-Knopf ohne Text (Name als Tooltip/Vorlesen)
          b.innerHTML = ICONS[it.icon]; b.setAttribute('aria-label', it.label.replace(/^\P{L}+/u, '')); b.title = b.getAttribute('aria-label');
          b.className = 'ico' + (it.kind ? ' ' + it.kind : '');
        } else {
          b.textContent = it.label;
          if (it.kind) b.className = it.kind;
        }
        b.addEventListener('click', it.onClick);
        el.actions.appendChild(b);
      }
      layout();
    },
    // Halte-Knopf: für Handlungen, die Zeit brauchen (Gebet, Dua, Schlafen). label=null blendet aus.
    // Fortschritt beim Gedrückthalten: Zahl über dem Halte-Knopf und Ring um den Knopf (p = 0…1, null = aus)
    holdPct(p) {
      if (!el.holdPct) { el.holdPct = document.createElement('div'); el.holdPct.id = 'holdPct'; document.body.appendChild(el.holdPct); }
      const on = p != null && !el.hold.hidden;
      el.holdPct.hidden = !on;
      if (on) { const v = Math.round(Math.min(1, p) * 100); el.holdPct.textContent = v + ' %'; el.hold.style.setProperty('--p', v + '%'); }
      else el.hold.style.removeProperty('--p');
    },
    hold(label) {
      if (!label) ui.holdPct(null);
      el.hold.hidden = !label; if (label) el.hold.textContent = label.replace(/^Halten: /, 'Halten:\n');
      document.body.classList.toggle('has-hold', !!label);
      if (label && !seen.hold) ui.coach(TEXT.coach.hold, 'hold', '👇');
      else if (!label && el.coach.className === 'hold') ui.coach(null);
    },
    // Autopilot-Knopf (optional): show=false blendet aus. onToggle(on) wird beim Antippen gerufen.
    auto(show, on = false, onToggle = null) {
      el.auto.hidden = !show;
      if (!show) return;
      el.auto.classList.toggle('on', on);
      el.auto.textContent = on ? '⏸ Selbst gehen' : '▶ Autopilot';
      if (onToggle) el.auto.onclick = () => onToggle();
    },
    // Schnell-gehen-Knopf (Tawaf, Sa'i): show=false blendet aus
    fast(show, on = false, onToggle = null) {
      el.fast.hidden = !show; document.body.classList.toggle('fast', !!(show && on));
      if (!show) return;
      el.fast.classList.toggle('on', on); el.fast.textContent = on ? '⏩ Schnell: an' : '⏩ Schnell';
      if (onToggle) el.fast.onclick = () => onToggle();
    },
    // Aktionsknopf vor Ort. Gleicher key → kein Neuaufbau (verhindert Flackern im Frame-Loop).
    prompt(label, fn, { sunnah = false, key = label, tone = '' } = {}) {
      if (!label) { if (!el.prompt.hidden) { el.prompt.hidden = true; promptKey = ''; promptFn = null; if (el.coach.className === 'prompt') ui.coach(null); } return; }
      promptFn = fn;
      if (promptKey === key && !el.prompt.hidden) return;
      promptKey = key;
      if (!seen.prompt) ui.coach(TEXT.coach.prompt, 'prompt', '👇');
      el.prompt.textContent = label;
      el.prompt.classList.toggle('sunnah', sunnah);
      el.prompt.dataset.tone = tone; // Farbcode des Randleuchtens: gold benutzen, green kaufen/verdienen, blue fahren
      el.prompt.hidden = false;
    },
    // Ziel-Anzeige: Text + Pfeilwinkel (Radiant, 0 = geradeaus, positiv = rechts)
    goal(text, angle = null) {
      if (!text) { rawGoal = null; goalName = null; if (!el.goal.hidden) { el.goal.hidden = true; layout(); } return; }
      if (el.goal.hidden) { el.goal.hidden = false; layout(); }
      if (rawGoal !== text) {
        rawGoal = text; el.goalText.textContent = text;
        // Minimale Sprachnavigation: nur das neue Ziel ansagen (ohne Meterangabe), nicht bei jeder Entfernungsänderung
        const name = text.split(' · ')[0];
        if (name !== goalName) { goalName = name; speak(name, { interrupt: false }); } // deutscher Quelltext → Aufnahme in der gewählten Sprache
      }
      el.goalArrow.style.display = angle == null ? 'none' : '';
      if (angle != null) el.goalArrow.style.transform = `rotate(${angle - Math.PI / 2}rad)`;
    },
    hint(text, ms = 2600) {
      el.hint.textContent = text; el.hint.hidden = false;
      clearTimeout(hintTimer); hintTimer = setTimeout(() => (el.hint.hidden = true), ms);
    },
    toast(text, ms = 1800) {
      el.toast.textContent = text; el.toast.hidden = false;
      clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.toast.hidden = true), ms);
    },
    // Wissensfrage. options: [{ html, ok: bool, why: 'Erklärung' }]. Falsche Antworten werden erklärt, nicht bestraft.
    choice(question, options, { done = 'Weiter' } = {}) {
      return new Promise((resolve) => {
        el.choiceQ.innerHTML = question;
        el.choiceOpts.innerHTML = '';
        el.choiceFb.innerHTML = '';
        el.choiceFb.hidden = true;
        el.choice.hidden = false;
        let tries = 0;
        options.forEach((o) => {
          const b = document.createElement('button');
          b.type = 'button'; b.innerHTML = o.html;
          b.addEventListener('click', () => {
            tries++;
            el.choiceFb.hidden = false;
            el.choiceFb.innerHTML = o.why || (o.ok ? 'Richtig.' : 'Nicht ganz – versuch es noch einmal.');
            if (o.ok) {
              b.className = 'ok';
              [...el.choiceOpts.children].forEach((c) => { if (c !== b) { c.disabled = true; c.classList.add('done'); } });
              const go = document.createElement('button');
              go.type = 'button'; go.className = 'primary'; go.textContent = done; go.style.marginTop = '10px';
              go.addEventListener('click', () => { el.choice.hidden = true; resolve({ ...o, tries }); });
              el.choiceFb.appendChild(document.createElement('br'));
              el.choiceFb.appendChild(go);
              go.focus();
            } else {
              b.className = 'no'; b.disabled = true;
            }
          });
          el.choiceOpts.appendChild(b);
        });
      });
    },
    // Reihenfolge-Rätsel: Teile in der richtigen Reihenfolge antippen.
    order(question, parts) {
      return new Promise((resolve) => {
        el.choiceQ.innerHTML = question;
        el.choiceOpts.innerHTML = '';
        el.choiceFb.hidden = false;
        el.choiceFb.innerHTML = '';
        el.choice.hidden = false;
        let next = 0;
        const shuffled = parts.map((p, i) => ({ p, i })).sort(() => Math.random() - 0.5);
        if (shuffled.every((s, k) => s.i === k)) shuffled.reverse();
        for (const s of shuffled) {
          const b = document.createElement('button');
          b.type = 'button'; b.innerHTML = s.p;
          b.addEventListener('click', () => {
            if (s.i === next) {
              b.className = 'ok'; b.disabled = true; next++;
              el.choiceFb.innerHTML += (next > 1 ? ' · ' : '') + s.p.replace(/<[^>]+>/g, ' ');
              if (next === parts.length) {
                const go = document.createElement('button');
                go.type = 'button'; go.className = 'primary'; go.textContent = 'Weiter'; go.style.marginTop = '10px'; go.style.display = 'block';
                go.addEventListener('click', () => { el.choice.hidden = true; resolve(); });
                el.choiceFb.appendChild(go);
              }
            } else { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); setTimeout(() => b.classList.remove('no'), 400); }
          });
          el.choiceOpts.appendChild(b);
        }
      });
    },
    fade(on) { el.fade.classList.toggle('on', on); return new Promise((r) => setTimeout(r, 470)); },
    prayer(p) { const a = AUDIO.get(p); return `<div class="ar"${a ? ` data-audio="${a}"` : ''}>${p.ar}</div><p class="tr">${p.tr}</p><p>${p.de}</p>`; },
    // Aufgabenliste: tasks [{t, s}], state: Array 'open' | 'ok' | 'skip'. Zeigt die aktuelle Aufgabe oben in der Infokarte.
    mission(tasks, state) {
      if (!tasks) { el.mission.hidden = true; el.mission.innerHTML = ''; el.panel.querySelector('.task-list')?.remove(); layout(); return; } // auch die aufgeklappte Liste entfernen
      const curAny = state.findIndex((x) => x === 'open');
      const doneN = state.filter((x) => x !== 'open').length;
      const now = curAny < 0 ? 'Alles erledigt ✓' : tasks[curAny].t + (tasks[curAny].s ? ' (Sunnah)' : '');
      el.mission.hidden = false;
      el.mission.innerHTML = `<span class="tag">Aufgabe</span><span>${now}</span><span class="n">${doneN}/${tasks.length} <i class="more">▾</i></span>`;
      let list = el.panel.querySelector('.task-list');
      if (!list) { list = document.createElement('ol'); list.className = 'task-list'; el.mission.after(list); }
      list.innerHTML = tasks.map((t, i) => `<li class="${state[i] === 'ok' ? 'ok' : state[i] === 'skip' ? 'skip' : i === curAny ? 'now' : ''}">${state[i] === 'ok' ? '✓' : state[i] === 'skip' ? '–' : i === curAny ? '▶' : '○'} ${t.t}${t.s ? ' <span class="s">Sunnah</span>' : ''}</li>`).join('');
      layout();
    },
    // Lernkarte vor der Station: Worum geht es? Warum? Aufgaben, Wusstest du?
    learnIntro(L, idx, total, st) {
      return new Promise((resolve) => {
        // Hintergrund mit Quelle: in anderen Sprachen nur, wenn eine Übersetzung da ist
        const X = LEARN_PLUS[idx], bg = X && (lang().code === 'de' || tr(X.bg) !== X.bg) ? X.bg : '';
        const what = bg && X.merge ? `<p>${L.what}</p><p>${L.why}</p>` : `<p>${L.what}</p>`;
        const why = bg ? `${X.merge ? '' : `<p>${L.why}</p>`}<p>${bg}</p>${X.src ? `<p class="src">${X.src}</p>` : ''}` : `<p>${L.why}</p>`;
        el.learnCard.innerHTML = `${idx === 0 && L.hello ? `<p class="hello">${L.hello} Schön, dass du dabei bist.</p>` : ''}<div class="k">Station ${idx + 1} von ${total} · ${st.day}</div><h2>${st.title}</h2>
          ${routeMap(idx)}
          ${L.context ? `<div class="fact" style="margin:0 0 6px"><b>So ordnet sich diese Station ein:</b> ${L.context}</div>` : ''}
          <h3>Worum geht es?</h3>${what}
          <h3>Warum?</h3>${why}
          <h3>Deine Aufgaben</h3><ol>${L.tasks.map((t) => `<li>${t.t}${t.s ? ' <span class="s">· Sunnah (freiwillig)</span>' : ''}</li>`).join('')}</ol>
          <div class="fact"><b>Wusstest du?</b> ${L.fact}</div>
          <button class="primary go" type="button">Los geht's</button>`;
        glossify(el.learnCard);
        el.learn.hidden = false;
        const go = el.learnCard.querySelector('.go');
        go.addEventListener('click', () => { el.learn.hidden = true; resolve(); });
        el.learnCard.scrollTop = 0;
      });
    },
    // Lernkarte nach der Station: Zusammenfassung + eine Quizfrage. Gibt true zurück, wenn beim ersten Versuch richtig.
    learnRecap(L, st) {
      return new Promise((resolve) => {
        el.learnCard.innerHTML = `<div class="k">Geschafft · ${st.title} ✓</div><h2>${L.well || 'Gut gemacht!'}</h2><p>Das hast du gelernt:</p>
          <ul>${L.recap.map((r) => `<li>${r}</li>`).join('')}</ul>
          <h3>Quiz</h3><p><b>${L.quiz.q}</b></p><div class="quiz"></div><p class="fb" hidden></p>`;
        glossify(el.learnCard.querySelector('ul'));
        el.learn.hidden = false;
        el.learnCard.scrollTop = 0;
        const box = el.learnCard.querySelector('.quiz'), fb = el.learnCard.querySelector('.fb');
        let tries = 0;
        [...L.quiz.o].sort(() => Math.random() - 0.5).forEach((o) => {
          const b = document.createElement('button'); b.type = 'button'; b.innerHTML = o.html;
          b.addEventListener('click', () => {
            tries++; fb.hidden = false; fb.textContent = o.why;
            if (!o.ok) { b.className = 'no'; b.disabled = true; return; }
            b.className = 'ok';
            [...box.children].forEach((c) => (c.disabled = true));
            const go = document.createElement('button'); go.type = 'button'; go.className = 'primary go'; go.textContent = 'Weiter zur nächsten Station';
            go.addEventListener('click', () => { el.learn.hidden = true; resolve(tries === 1); });
            el.learnCard.appendChild(go); go.scrollIntoView({ block: 'nearest' });
          });
          box.appendChild(b);
        });
      });
    },
    // Stationsauswahl (über die Rauten oben): gibt den Index zurück oder null (abbrechen)
    chooser(stations, current, done) {
      return new Promise((resolve) => {
        el.learnCard.innerHTML = `<div class="k">Station wählen</div><h2>Deine Pilgerfahrt</h2>
          ${current < 12 ? routeMap(Math.max(0, current)) : routeMap(12)}
          <p class="small">Empfohlen ist die Reihenfolge – jede Station baut auf der vorherigen auf. Du kannst aber gezielt eine Station üben.</p>
          <div class="st-list">${stations.map((s, i) => `<button type="button" data-i="${i}" class="${i === current ? 'now' : ''} ${done.includes(i) ? 'done' : ''}"><b>${i + 1}.</b> ${s.title}<span class="d">${s.day}</span></button>`).join('')}</div>
          <button class="go" type="button">Zurück zur Station</button>`;
        el.learn.hidden = false; el.learnCard.scrollTop = 0;
        el.learnCard.querySelector('.go').addEventListener('click', () => { el.learn.hidden = true; resolve(null); });
        el.learnCard.querySelectorAll('.st-list button').forEach((b) => b.addEventListener('click', () => { el.learn.hidden = true; resolve(+b.dataset.i); }));
      });
    },
    // Zeigehinweis (Steuerungs-Training). where: 'stick' | 'look' | 'hold' | 'prompt' | 'center'
    coach(text, where = 'center', hand = '👆') {
      if (!text) { el.coach.hidden = true; return; }
      el.coach.className = where; el.coachText.textContent = text;
      el.coach.querySelector('#coachHand').textContent = hand;
      el.coach.hidden = false;
    },
    reset() {
      ui.mission(null); ui.coach(null); el.learn.hidden = true;
      ui.info(''); ui.actions([]); ui.hold(null); ui.counter(''); ui.prompt(null); ui.goal(null); ui.auto(false); ui.fast(false);
      el.hint.hidden = true; el.choice.hidden = true; el.stick.classList.remove('off');
    },
  };
  ui.autoCollapse = autoCollapse;
  return ui;
}
