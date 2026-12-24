import { LEARN_PLUS, ROUTE_DAYS, STATIONS } from '../content/hajj.js';

// Reisekarte der Pilgerfahrt (SVG): zeigt auf jeder Lernkarte, wo man gerade ist, woher man kommt und welcher Tag ist.
// Schematisch (nicht maßstäblich): Mekka im Westen, Mina, Muzdalifa und Arafat östlich davon, Miqat im Norden bei Medina.
const P = { miqat: [44, 26], mekka: [58, 92], mina: [140, 74], muzdalifa: [206, 92], arafat: [288, 66] };
const NAME = { miqat: 'Miqat', mekka: 'Mekka', mina: 'Mina', muzdalifa: 'Muzdalifa', arafat: 'Arafat' };
const ICON = {
  miqat: '<path d="M-7 5h14M-5 5v-5a5 5 0 0 1 10 0v5M8 5v-13M0-8v3"/>',
  mekka: '<rect x="-7" y="-7" width="14" height="13" fill="#1b1b1b" stroke="none"/><path d="M-7-3h14" stroke="#e6c46e"/>',
  mina: '<path d="M-9 6L0-7 9 6zM0-7v13"/>',
  muzdalifa: '<path d="M4-7a7 7 0 1 0 4 10A6 6 0 0 1 4-7z"/>',
  arafat: '<path d="M-10 6L-2-6l4 5 3-3 5 10zM-2-6v-4"/>',
};
const leg = (a, b) => { const [x1, y1] = P[a], [x2, y2] = P[b], mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.abs(x2 - x1) * 0.1 - (a === 'miqat' || b === 'miqat' ? 0 : 6); return `M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}`; };

// i: aktuelle Station (0…11); i >= 12: ganze Reise geschafft
export function routeMap(i) {
  const n = Math.min(i, LEARN_PLUS.length - 1), cur = LEARN_PLUS[n].place, prev = n > 0 ? LEARN_PLUS[n - 1].place : null, finished = i >= LEARN_PLUS.length;
  const seen = new Set(); let done = '';
  for (let k = 1; k <= n; k++) { const a = LEARN_PLUS[k - 1].place, b = LEARN_PLUS[k].place, id = a + b; if (a === b || seen.has(id)) continue; seen.add(id); done += `<path class="rt-done" d="${leg(a, b)}"/>`; }
  const all = [['miqat', 'mekka'], ['mekka', 'mina'], ['mina', 'arafat'], ['arafat', 'muzdalifa'], ['muzdalifa', 'mina']].map(([a, b]) => `<path class="rt-all" d="${leg(a, b)}"/>`).join('');
  const visited = new Set(LEARN_PLUS.slice(0, n + 1).map((q) => q.place));
  const places = Object.entries(P).map(([k, [x, y]]) => `<g class="rt-p${k === cur && !finished ? ' now' : visited.has(k) ? ' ok' : ''}" transform="translate(${x} ${y})"><circle r="13"/><g class="rt-i">${ICON[k]}</g><text${k === 'miqat' ? ' x="20" y="4" style="text-anchor:start"' : ' y="26"'}>${NAME[k]}</text></g>`).join('');
  const move = !finished && prev && prev !== cur ? `<g class="rt-me"><circle r="5"><animateMotion dur="2.2s" begin="0.3s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1" path="${leg(prev, cur)}"/></circle></g>` : '';
  const day = finished ? 99 : LEARN_PLUS[n].day;
  return `<div class="route" dir="ltr" role="img" aria-label="Reisekarte: ${STATIONS[n].title}"><svg viewBox="0 0 332 124">${all}${done}${places}${move}</svg>
    <div class="rt-days">${ROUTE_DAYS.map((d, k) => `<span class="${k === day ? 'now' : k < day ? 'ok' : ''}">${d}</span>`).join('')}</div></div>`;
}
