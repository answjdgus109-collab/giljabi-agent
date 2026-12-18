import { api, session, $, el, fmtTime } from './common.js';

if (!session.teacher) location.replace('index.html#teacher');

$('#logout').addEventListener('click', () => { session.clear(); location.href = 'index.html#teacher'; });

const call = (path, opts = {}) => api(path, { ...opts, token: session.teacher }).catch((err) => {
  if (err.status === 401) { session.clear(); location.replace('index.html#teacher'); }
  throw err;
});

function flagBadges(flags, alertFlags) {
  if (!flags?.length) return '-';
  const counts = {};
  for (const f of flags) counts[f] = (counts[f] ?? 0) + 1;
  return Object.entries(counts).map(([f, n]) =>
    el('span', { class: `badge${alertFlags.includes(f) ? ' alert' : ''}`, text: `${f}${n > 1 ? ` ×${n}` : ''}` }));
}

async function refresh() {
  const data = await call('/api/teacher/students');
  const lan = data.lan.length ? data.lan : [location.origin];
  $('#lan').replaceChildren('같은 Wi-Fi의 학생 기기에서 ', ...lan.flatMap((u, i) => [i ? ' · ' : '', el('span', { class: 'lan', text: u })]), ' 로 접속합니다.');
  const total = data.total ?? 0;
  const done = data.students.filter((s) => total && s.done === total).length;
  $('#summary').textContent = `조사관 ${data.students.length}명${total ? ` · 완료 ${done}` : ''} · AI ${data.llm.mode === 'live' ? data.llm.model : '데모 모드'}`;
  $('#rows').replaceChildren(...(data.students.length ? data.students.map((s) => el('tr', {},
    el('td', {}, el('b', { text: s.id })),
    el('td', { text: fmtTime(s.startedAt) }),
    el('td', { text: fmtTime(s.lastSeen) }),
    el('td', { text: total ? `${s.done ?? 0}/${total}` : '-' }),
    el('td', {}, flagBadges(s.flags, data.alertFlags)),
  )) : [el('tr', {}, el('td', { colspan: 5, class: 'empty', text: '아직 입장한 조사관이 없어요.' }))]));
}

await refresh();
setInterval(() => refresh().catch(() => {}), 5000);
