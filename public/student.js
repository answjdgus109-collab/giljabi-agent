import { api, session, $, el, toast } from './common.js';

if (!session.token) location.replace('index.html');

const call = (path, opts = {}) => api(path, { ...opts, token: session.token }).catch((err) => {
  if (err.status === 401) { session.clear(); location.replace('index.html'); }
  throw err;
});

$('#logout').addEventListener('click', () => { session.clear(); location.href = 'index.html'; });

const data = await call('/api/mission');
const { mission, route: places = [] } = data;
$('#who').textContent = `조사관 ${data.me.id}`;

const NUM = '①②③④⑤⑥⑦⑧⑨';
const link = (url, text) => el('a', { href: url, target: '_blank', rel: 'noopener', text });

// 문장 속 비교할 표현만 <mark> 로 강조 (판단은 학생이)
function marked(text, mark) {
  const i = mark ? text.indexOf(mark) : -1;
  if (i < 0) return [text];
  return [text.slice(0, i), el('mark', { text: mark }), text.slice(i + mark.length)];
}

function renderCompare(c) {
  $('#cmp-title').textContent = `🔍 ${c.title}`;
  $('#cmp-ctx').textContent = c.context;
  $('#cmp-rows').replaceChildren(...c.rows.map((r) => el('li', { class: `cmp-row ${r.lang}` },
    el('div', { class: 'cmp-head' },
      el('span', { class: 'cmp-label', text: r.label }),
      el('span', { class: 'cmp-src' }, link(r.source.url, `출처: ${r.source.org} ↗`))),
    el('p', { class: `cmp-text${r.short ? ' has-short' : ''}`, lang: r.lang },
      el('span', { class: 'full' }, ...marked(r.text, r.mark)),
      r.short && el('span', { class: 'short' }, ...marked(r.short, r.mark))),
    r.words && el('details', { class: 'words' },
      el('summary', { text: '📖 낱말 도움' }),
      el('ul', {}, ...r.words.map(([w, yomi, ko]) => el('li', {}, el('b', { lang: 'ja', text: w }), ` (${yomi}) ${ko}`)))))));
  $('#cmp-q').textContent = `💭 ${c.question}`;
  $('#cmp-interpret').replaceChildren(
    el('p', { class: 'hint', text: '두 정부의 설명을 각자의 주장 그대로 옮겼습니다. 어느 쪽이 맞는지는 조사관이 자료로 판단합니다.' }),
    ...(c.interpret ?? []).map((x) => el('div', { class: `claim ${x.side}` },
      el('b', { text: x.who }), el('p', { text: x.text }), link(x.source.url, `출처: ${x.source.org} ↗`))));
}

function renderBrief() {
  const b = mission.briefing;
  $('#brief-no').textContent = `No. ${mission.code}`;
  $('#brief-lead').replaceChildren(...b.lead.map((t) => el('p', { text: t })));
  if (b.compare) renderCompare(b.compare);
  $('#brief-route').replaceChildren(...places.map((p, i) => el('li', {},
    el('span', { class: 'n', text: NUM[i] ?? p.id }),
    el('span', { class: 'ja', lang: 'ja', title: p.yomi, text: p.ja }),
    el('span', { class: 'ko', text: p.ko.replace(/\s*\(.*\)$/, '') }))));
  $('#brief-why').replaceChildren(...b.why.map((t) => el('p', { text: t })));
  $('#brief-purpose').textContent = b.purpose;
  $('#brief-rules').replaceChildren(...b.rules.map((r, i) =>
    el('li', {}, el('span', { class: 'icon', 'aria-hidden': 'true', text: r.icon }),
      el('div', {}, el('b', { text: `${NUM[i]} ${r.title}` }), r.text))));
  $('#brief-sdg').textContent = b.sdg;
  $('#brief-care').textContent = `💬 ${b.care}`;
  $('#brief-privacy').textContent = `🔒 ${b.privacy}`;
  $('#brief-roleplay').textContent = mission.roleplay;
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
