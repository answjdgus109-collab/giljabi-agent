import { api, session, $, el, toast } from './common.js';

if (!session.token) location.replace('index.html');

const call = (path, opts = {}) => api(path, { ...opts, token: session.token }).catch((err) => {
  if (err.status === 401) { session.clear(); location.replace('index.html'); }
  throw err;
});

$('#logout').addEventListener('click', () => { session.clear(); location.href = 'index.html'; });

const data = await call('/api/mission');
const { mission } = data;
$('#who').textContent = `조사관 ${data.me.id}`;

function renderBrief() {
  const b = mission.briefing;
  $('#brief-no').textContent = `No. ${mission.code}`;
  $('#brief-lead').textContent = `조사관 ${data.me.id} 님, 귀하는 UN 인권조사단의 일원으로 하시마(端島, 군함도)에 파견되었습니다.`;
  $('#brief-why').replaceChildren(...b.why.map((t) => el('p', { text: t })));
  $('#brief-purpose').textContent = b.purpose;
  $('#brief-rules').replaceChildren(...b.rules.map((r, i) =>
    el('li', {}, el('span', { class: 'icon', 'aria-hidden': 'true', text: r.icon }),
      el('div', {}, el('b', { text: `${'①②③④⑤'[i]} ${r.title}` }), r.text))));
  $('#brief-sdg').textContent = b.sdg;
  $('#brief-care').textContent = `💬 ${b.care}`;
  $('#brief-privacy').textContent = `🔒 ${b.privacy}`;
  $('#brief-roleplay').replaceChildren(mission.roleplay, ' ', el('span', { class: 'draft-tag', text: mission.draft }));
}
renderBrief();

$('#start').addEventListener('click', async () => {
  try { await call('/api/start', { method: 'POST' }); location.hash = '#map'; }
  catch (err) { toast(err.message, 'error'); }
});

function route() {
  const view = location.hash === '#map' ? 'map' : 'brief';
  $('#brief').hidden = view !== 'brief';
  $('#map').hidden = view !== 'map';
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
