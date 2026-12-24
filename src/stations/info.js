import { ENDING, KAABA_INSIDE, BALLOON, CONGRATS, MECCA_CITY, TEXT } from '../content/hajj.js';
import { routeMap } from '../core/route.js';
import { buildKaaba } from '../world/kaaba.js';
import { buildHaram } from '../world/haram.js';
import { SUNNAH_LIST } from '../core/kit.js';
import { progressStore, unlockStore } from '../core/progress.js';

// Platzhalter für Stationen, die noch nicht gebaut sind: zeigt Text und Schritte, dann "Weiter".
// Claude Code ersetzt jede Station durch eine eigene Datei (siehe CLAUDE.md).
export function create(ctx, st) {
  const { ui, sky, engine } = ctx;
  sky.setHour(st.hour ?? 14);
  let i = 0;
  const steps = st.steps || [];
  const show = () => {
    ui.info(`<p>${st.intro}</p><p class="tr">Diese Station ist noch in Arbeit.</p>`);
    if (i < steps.length) ui.actions([{ label: steps[i], kind: 'primary', onClick: () => { ui.toast(steps[i] + ' ✓'); i++; show(); } }]);
    else ui.actions([{ label: 'Weiter', kind: 'primary', onClick: ctx.next }]);
  };
  show();
  let t = 0;
  return { update(dt) { t += dt; engine.camera.position.set(Math.cos(t * 0.03) * 40, 25, Math.sin(t * 0.03) * 40); engine.camera.lookAt(0, 0, 0); } };
}

export function ending(ctx) {
  const { ui, sky, engine } = ctx;
  sky.setHour(5.9);
  sky.state.artificial = 1;
  buildKaaba(engine.world);
  const { glow } = buildHaram(engine.world);
  ui.el.day.textContent = 'Abgeschlossen';
  ui.el.title.textContent = 'Hadsch mabrur';
  const pf = ctx.profile || {};
  const nDone = progressStore.get().done.length;
  ui.goal(null); ui.hold(null);
  ui.el.stick.classList.add('off');
  const done = SUNNAH_LIST.filter(([k]) => ctx.progress.sunnah.has(k));
  ui.counter(`Sunnah: ${done.length} von ${SUNNAH_LIST.length}`);
  ui.el.panel.classList.remove('collapsed');
  const kaabaOk = unlockStore.kaabaPending();
  const code = ctx.newCode || (unlockStore.unlocked() ? unlockStore.lastCode() : '');
  const cityOk = unlockStore.cityAllowed();
  ui.info(`${ui.prayer(ENDING)}
    <div class="cert"><div class="k">Urkunde</div><b>${pf.name || 'Du'}</b>${pf.age ? ` (${pf.age >= 18 ? '18+' : pf.age} Jahre)` : ''} ${pf.name ? 'hat' : 'hast'} ${nDone >= 12 ? 'alle 12 Stationen' : `${nDone} von 12 Stationen`} des Hadsch geschafft.${code ? `<span class="code">Dein Code für die Straßen von Mekka und Medina: <b>${code}</b><br>Schreib ihn dir auf – damit kannst du sie auch auf einem anderen Gerät freischalten.</span>` : ''}</div>
    ${kaabaOk ? `<p><button type="button" class="primary" id="toKaaba">🕋 ${KAABA_INSIDE.enter}</button></p>` : ''}
    ${cityOk ? `<p><button type="button" class="primary" id="toCity">🕌 ${MECCA_CITY.enter}</button></p>` : '<p class="tr">🔒 Die Straßen von Mekka und Medina kannst du nach einem erfolgreich abgeschlossenen Hadsch immer spielen.</p>'}
    ${ctx.progress.quizN ? `<p><b>Quiz:</b> ${ctx.progress.quizOk} von ${ctx.progress.quizN} Fragen beim ersten Versuch richtig ${ctx.progress.quizOk === ctx.progress.quizN ? '– hervorragend!' : ''}</p>` : ''}
    ${ctx.progress.wrong?.size ? `<p><button type="button" id="practice">📝 ${ctx.progress.wrong.size === 1 ? 'Eine Frage' : ctx.progress.wrong.size + ' Fragen'} nochmal üben</button></p>` : ''}
    ${routeMap(12)}
    <ul class="sunnah-list">${SUNNAH_LIST.map(([k, label]) => `<li class="${ctx.progress.sunnah.has(k) ? 'ok' : ''}">${ctx.progress.sunnah.has(k) ? '✓' : '○'} ${label}</li>`).join('')}</ul>
    <p class="tr">Gezählt wird nur, was du wirklich getan hast – Sunnah ist freiwillig.</p>`);
  // Glückwunsch-Fenster (nur einmal pro Sitzung, direkt nach dem Hadsch)
  if (!ctx.congratsShown) {
    ctx.congratsShown = true;
    const $ = (id) => document.getElementById(id), box = $('congrats');
    $('cgTitle').textContent = CONGRATS.title;
    $('cgHadithAr').textContent = CONGRATS.hadith.ar; $('cgHadithDe').textContent = CONGRATS.hadith.de; $('cgHadithSrc').textContent = CONGRATS.hadith.src;
    $('cgDuaAr').textContent = CONGRATS.dua.ar; $('cgDuaDe').textContent = CONGRATS.dua.de; $('cgWish').textContent = CONGRATS.wish;
    $('cgSurprise').textContent = '🎁 ' + CONGRATS.surprise; $('cgLater').textContent = CONGRATS.later;
    $('cgSurprise').onclick = () => { box.hidden = true; ctx.reward?.(); };
    $('cgSurprise').style.display = kaabaOk ? '' : 'none';
    $('cgLater').onclick = () => { box.hidden = true; };
    box.hidden = false;
  }
  document.getElementById('practice')?.addEventListener('click', async (e) => { // Fragen, die beim ersten Versuch falsch waren, noch einmal
    const btn = e.currentTarget;
    for (const i of [...ctx.progress.wrong]) { const q = TEXT.learn[i].quiz, r = await ui.choice(q.q, [...q.o].sort(() => Math.random() - 0.5)); if (r.tries === 1) ctx.progress.wrong.delete(i); }
    const n = ctx.progress.wrong.size; ui.toast(n ? `Noch ${n} zum Üben` : 'Alles richtig – sehr gut!', 2400);
    if (n) btn.textContent = `📝 ${n === 1 ? 'Eine Frage' : n + ' Fragen'} nochmal üben`; else btn.remove();
  });
  document.getElementById('toKaaba')?.addEventListener('click', () => ctx.reward?.());
  document.getElementById('toCity')?.addEventListener('click', () => ctx.city?.());
  ui.actions([
    kaabaOk && { label: '🕋 ' + KAABA_INSIDE.enter, kind: 'primary', onClick: () => ctx.reward?.() },
    cityOk && { label: '🕌 ' + MECCA_CITY.enter, kind: kaabaOk ? undefined : 'primary', onClick: () => ctx.city?.() },
    { label: 'Nochmal spielen', onClick: () => location.reload() },
  ].filter(Boolean));
  let t = 0;
  return {
    update(dt) {
      t += dt;
      for (const m of glow) m.emissiveIntensity = sky.art * 0.55;
      engine.camera.position.set(Math.cos(t * 0.04) * 60, 24, Math.sin(t * 0.04) * 60);
      engine.camera.lookAt(0, 8, 0);
    },
  };
}
