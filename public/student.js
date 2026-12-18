import { api, session, $, el, toast, fmtTime } from './common.js';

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

// ── ③ 조사 맵 ───────────────────────────────────────────
// 지도는 학생이 끌어서 둘러봅니다. 카메라가 스스로 움직이는 건 핀을 눌렀을 때와 해설자가 말할 때뿐입니다.
const M = { data: null, map: null, current: null, ready: null, dirty: false, fallback: false };
const SIDE = {
  kr: { flag: 'flag-kr.svg', title: '한국 정부 입장 해설', who: '한국 측 공식 입장 해설자', original: '📌 한국 측 원문' },
  jp: { flag: 'flag-jp.svg', title: '일본 정부 입장 해설', who: '일본 측 공식 입장 해설자', original: '📌 일본 정부 원문 한 문장' },
};
const WIDE = matchMedia('(min-width: 900px)');
const num = (id) => NUM[id - 1] ?? String(id);
const spotOf = (id) => M.data.spots.find((s) => s.id === id);
const stateOf = (id) => M.data.progress[id] ?? {};
const doneIds = () => M.data.spots.filter((s) => stateOf(s.id).done).map((s) => s.id);

function missingOf(st) {
  return [
    !st.kr && '한국 측 해설 듣기',
    !st.jp && '일본 측 해설 듣기',
    !st.mission?.correct && '🗾 일본어 미션',
    !st.note?.trim() && '📝 수첩 1줄 이상',
  ].filter(Boolean);
}

async function initMap() {
  M.ready ??= (async () => {
    M.data = await call('/api/spots');
    M.data.progress ??= {};
    try {
      const mod = await import('./map3d.js');
      if (mod.hasWebGL()) M.map = mod.createMap({ container: $('#scene'), layer: $('#labels'), spots: M.data.spots, onPin: openSpot });
    } catch (err) { console.warn('3D 지도를 불러오지 못해 목록으로 보여 줍니다.', err); }
    M.fallback = !M.map;
    $('#map').classList.toggle('no-3d', M.fallback);
    renderProgress(); setPlace(); setHint();
  })().catch((err) => { M.ready = null; throw err; });
  return M.ready;
}

function renderProgress() {
  const { me } = M.data;
  $('#prog-text').textContent = `조사 ${me.done}/${me.total}`;
  $('#prog-bar').style.width = `${(me.done / me.total) * 100}%`;
  const btn = $('#report-btn');
  btn.disabled = !me.reportUnlocked;
  btn.textContent = me.reportUnlocked ? '📁 보고서 쓰기' : '📁 보고서 🔒';
  btn.title = me.reportUnlocked ? '' : `${me.total}곳을 모두 조사하면 열려요`;
  renderChips();
  M.map?.setDone(doneIds());
  if (M.fallback) renderFallback();
}

// 진행 칩: 아직 → ?, 지금 장소·완료 → 이름 (완료는 초록)
function renderChips() {
  $('#chips').replaceChildren(...M.data.spots.map((s) => {
    const st = stateOf(s.id);
    const here = M.current === s.id;
    return el('li', {}, el('button', {
      type: 'button', class: `chip${st.done ? ' done' : ''}${here ? ' current' : ''}`,
      'aria-label': `${s.id}번 ${s.ko}${st.done ? ' — 조사 완료' : ''}`, 'aria-current': here ? 'true' : null,
      onclick: () => openSpot(s.id),
    },
    el('span', { class: 'n', text: st.done ? '✓' : String(s.id) }),
    el('span', { class: 'nm', lang: st.done || here ? 'ja' : null, text: st.done || here ? s.ja : '?' })));
  }));
}

function renderFallback() {
  $('#fallback').hidden = false;
  $('#fallback-list').replaceChildren(...M.data.spots.map((s) => el('button', {
    type: 'button', class: `fb-spot${stateOf(s.id).done ? ' done' : ''}`, onclick: () => openSpot(s.id),
  }, el('b', { text: stateOf(s.id).done ? '✓' : num(s.id) }), el('span', { lang: 'ja', text: s.ja }), el('small', { text: s.ko }))));
}

function setPlace() {
  const s = M.current && spotOf(M.current);
  $('#place-ja').textContent = s ? `${num(s.id)} ${s.ja}` : '端島 · 軍艦島';
  $('#place-ko').textContent = s ? s.ko : '섬 전체 — 조사할 장소를 고르세요';
  $('#overview-btn').hidden = !s;
}

// 화면 아래 '다음에 할 일' 한 줄
function setHint() {
  let text;
  if (M.current == null) {
    const next = M.data.spots.find((s) => !stateOf(s.id).done);
    text = next
      ? `${M.fallback ? '목록에서' : '끌어서 360° 둘러보고, 번호 핀을 눌러'} ${num(next.id)} 「${next.ja}」부터 조사해 보세요.`
      : '다섯 곳 조사를 모두 마쳤어요. 📁 보고서를 쓸 차례예요.';
  } else {
    const st = stateOf(M.current);
    const miss = missingOf(st);
    text = st.done ? '조사 완료! 🗺️ 섬 전체 보기에서 다음 장소로 가세요.'
      : miss.length ? `다음 할 일: ${miss[0]}` : '조건을 모두 채웠어요. [✅ 조사 완료]를 누르세요.';
  }
  $('#hint').textContent = text;
}

function openSpot(id) {
  const s = spotOf(id);
  if (!s) return;
  M.current = id;
  M.dirty = false;
  M.map?.flyTo(id);
  setPlace(); renderChips(); renderSheet(s); setHint();
}

function closeSpot() {
  M.current = null;
  $('#sheet').hidden = true;
  M.map?.overview();
  setPlace(); renderChips(); setHint(); updateInset();
}

// 넓은 화면은 오른쪽 패널, 좁은 화면은 아래 카드. 가려지는 만큼 3D 화면 중심을 옮깁니다.
function updateInset() {
  const sheet = $('#sheet');
  let right = 0; let bottom = 0;
  if (!sheet.hidden) {
    if (WIDE.matches) right = sheet.offsetWidth + 20;
    else bottom = sheet.offsetHeight;
  }
  const wrap = $('#map');
  const hud = wrap.querySelector('.hud');
  const top = hud ? Math.round(hud.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top) : 0;
  wrap.style.setProperty('--inset-r', `${right}px`);
  wrap.style.setProperty('--inset-b', `${bottom}px`);
  M.map?.setInset({ top, right, bottom });
}
new ResizeObserver(updateInset).observe($('#sheet'));
new ResizeObserver(updateInset).observe($('#map .hud'));
WIDE.addEventListener('change', updateInset);

function setCollapsed(collapsed) {
  $('#sheet').classList.toggle('collapsed', collapsed);
  const t = $('#sheet-toggle');
  t.setAttribute('aria-expanded', String(!collapsed));
  t.textContent = collapsed ? '▴ 펼치기' : '▾ 접기';
  updateInset();
}

// ── 장소 패널 ──
const quoteBlock = (text, lang, meaning) => el('blockquote', { class: 'quote' },
  el('p', { class: 'orig', lang, text }),
  meaning && el('p', { class: 'meaning', text: `뜻: ${meaning}` }));

// 자료 카드 '세부 정보': 자료명 / 만든 곳 / 날짜 / 유형 / 누구의 입장 / 원문 링크
function sourceMeta(c, side) {
  const t = M.data.types[c.type] ?? { icon: '📄', label: '자료' };
  const altLabel = c.alt?.includes('/ko/') ? '한국어판 ↗' : '관련 페이지 ↗';
  return el('details', { class: 'src-meta' },
    el('summary', {}, `${t.icon} 세부 정보 `, c.check === 'snippet' && el('span', { class: 'badge warn', text: '원문 재확인 필요' })),
    el('dl', {},
      el('dt', { text: '자료명' }), el('dd', { text: c.title }),
      el('dt', { text: '만든 곳' }), el('dd', { text: c.org }),
      el('dt', { text: '날짜' }), el('dd', { text: c.date }),
      el('dt', { text: '유형' }), el('dd', { text: `${t.icon} ${t.label}` }),
      el('dt', { text: '누구의 입장' }), el('dd', { text: c.stance ?? M.data.stances[side] ?? '' }),
      el('dt', { text: '원문' }), el('dd', {}, link(c.url, '원문 열기 ↗'),
        c.alt && [' · ', link(c.alt, altLabel)], c.archive && [' · ', link(c.archive, '보관본 ↗')])));
}

function sourceCard(c, side) {
  const t = M.data.types[c.type] ?? { icon: '📄', label: '자료' };
  return el('article', { class: `src-card ${side}${c.care ? ' testimony' : ''}` },
    c.care && el('p', { class: 'care', role: 'note', text: `💬 ${M.data.care}` }),
    el('p', { class: 'src-line' }, el('span', { class: 'type', text: `${t.icon} ${t.label}` }), ' · ', c.org),
    c.quote && quoteBlock(c.quote, c.lang, c.meaning),
    c.summary && el('p', { class: 'summary', text: c.summary }),
    c.note && el('p', { class: 'src-note', text: `※ ${c.note}` }),
    sourceMeta(c, side));
}

function checklist(s) {
  const st = stateOf(s.id);
  const items = [['한국 측 해설', st.kr], ['일본 측 해설', st.jp], ['🗾 미션', st.mission?.correct], ['📝 수첩', st.note?.trim()]];
  return el('ul', { class: 'checklist', id: 'checklist', 'aria-label': '조사 완료 조건' },
    ...items.map(([label, ok]) => el('li', { class: ok ? 'ok' : '', text: `${ok ? '✓' : '○'} ${label}` })),
    st.done && el('li', { class: 'ok done', text: '✅ 조사 완료' }));
}

function missionBox(s) {
  const m = s.mission;
  const st = stateOf(s.id);
  const solved = Boolean(st.mission?.correct);
  const result = el('p', { class: 'mission-result', 'aria-live': 'polite', text: solved ? '✓ 정답! 현장 표지를 읽었어요.' : '' });
  const box = el('section', { class: `box mission${solved ? ' solved' : ''}` },
    el('h3', {}, '🗾 일본어 현장 미션 ', el('small', { lang: 'ja', text: '現地ミッション' })),
    el('p', { class: 'clue', lang: 'ja', text: m.ja }),
    el('p', { class: 'clue-ko', text: m.ko }),
    el('div', { class: 'choices', role: 'group', 'aria-label': '보기' }, ...m.choices.map((c, i) => {
      const [ja, ko] = c.split(' — ');
      return el('button', {
        type: 'button', class: `choice${solved && st.mission.choice === i ? ' right' : ''}`, disabled: solved,
        onclick: (e) => answer(s, i, e.currentTarget, box),
      }, el('b', { lang: 'ja', text: ja }), ko && el('span', { class: 'm', text: ko }));
    })),
    result);
  return box;
}

async function answer(s, i, btn, box) {
  try {
    const r = await call('/api/spot/mission', { method: 'POST', body: { spot: s.id, choice: i } });
    const result = box.querySelector('.mission-result');
    if (r.correct) {
      box.classList.add('solved');
      box.querySelectorAll('.choice').forEach((b) => { b.disabled = true; });
      btn.classList.add('right');
      result.textContent = '✓ 정답! 현장 표지를 읽었어요.';
    } else {
      btn.classList.add('wrong');
      btn.disabled = true;
      result.textContent = `💡 다시 생각해 보세요. ${r.hint ?? ''}`;
    }
    applyResult(s.id, r);
  } catch (err) { toast(err.message, 'error'); }
}

function factBox(s) {
  const f = s.fact;
  return el('section', { class: 'box fact' },
    el('h3', { text: '✅ 공통 확인 사실' }),
    el('p', { text: f.text }),
    f.quote && quoteBlock(f.quote, f.lang, f.meaning),
    sourceMeta(f.source, 'fact'));
}

function sideBox(s, side) {
  const info = SIDE[side];
  const d = s[side];
  const heard = Boolean(stateOf(s.id)[side]);
  const content = el('div', { class: 'side-content', hidden: !heard },
    el('p', { class: 'lead', text: d.lead }),
    d.original && el('div', { class: 'original' },
      el('p', { class: 'label', text: info.original }),
      quoteBlock(d.original.ja, 'ja', d.original.meaning),
      sourceMeta(d.original.source, side)),
    ...d.sources.map((c) => sourceCard(c, side)),
    el('form', { class: 'ask', onsubmit: (e) => e.preventDefault() },
      el('input', { type: 'text', disabled: true, placeholder: '해설자에게 질문하기 — 3단계에서 연결', 'aria-label': `${info.who}에게 질문 (3단계에서 연결)` }),
      el('button', { class: 'btn small', type: 'submit', disabled: true, text: '질문' })));
  const btn = el('button', { type: 'button', class: `btn listen ${side}`, onclick: () => listen(s, side, btn, content),
    text: heard ? '🔊 다시 듣기' : '🔊 해설 듣기' });
  return el('section', { class: `box side ${side}` },
    el('h3', {}, el('img', { class: 'flag', src: info.flag, alt: '' }), info.title),
    btn, content);
}

async function listen(s, side, btn, content) {
  content.hidden = false;
  btn.textContent = '🔊 다시 듣기';
  M.map?.say(side, s[side].lead);
  if (stateOf(s.id)[side]) return;
  try { applyResult(s.id, await call('/api/spot/view', { method: 'POST', body: { spot: s.id, side } })); }
  catch (err) { toast(err.message, 'error'); }
}

function noteBox(s) {
  const st = stateOf(s.id);
  const ta = el('textarea', { id: 'note', rows: 4, maxlength: 1000, 'aria-label': '조사관 수첩',
    placeholder: '확인한 사실, 두 해설에서 갈리는 점, 더 알아볼 것을 내 말로 적어요. (이름·연락처는 쓰지 않아요)' });
  ta.value = st.note ?? '';
  const saved = el('span', { class: 'saved', id: 'note-saved', 'aria-live': 'polite', text: st.noteAt ? `저장됨 ${fmtTime(st.noteAt)}` : '' });
  ta.addEventListener('input', () => { M.dirty = true; saved.textContent = '저장 안 됨'; });
  return el('section', { class: 'box note' },
    el('h3', {}, '📝 조사관 수첩 ', el('small', { text: '내가 직접 씁니다 · AI가 대신 쓰지 않아요' })),
    el('p', { class: 'question', text: `💭 ${s.question}` }),
    ta,
    el('div', { class: 'note-actions' },
      el('button', { type: 'button', class: 'btn ghost small', text: '💾 수첩 저장', onclick: () => saveNote(s) }), saved));
}

async function saveNote(s) {
  try {
    const r = await call('/api/spot/note', { method: 'POST', body: { spot: s.id, text: $('#note').value } });
    M.dirty = false;
    applyResult(s.id, r);
    $('#note-saved').textContent = `저장됨 ${fmtTime(r.spot.noteAt)}`;
    return true;
  } catch (err) { toast(err.message, 'error'); return false; }
}

function completeBox(s) {
  const st = stateOf(s.id);
  const miss = missingOf(st);
  return el('section', { class: `box complete${st.done ? ' done' : ''}`, id: 'complete-box' },
    st.done
      ? el('p', { class: 'done-msg', text: '✅ 이 장소의 조사를 마쳤어요. 수첩은 계속 고칠 수 있어요.' })
      : [el('p', { class: `miss${miss.length ? '' : ' ok'}`, text: miss.length ? `남은 일: ${miss.join(' · ')}` : '조사 조건을 모두 채웠어요!' }),
        el('button', { type: 'button', class: 'btn', text: '✅ 조사 완료', onclick: () => complete(s) })]);
}

async function complete(s) {
  if (M.dirty && !(await saveNote(s))) return;
  try {
    const r = await call('/api/spot/complete', { method: 'POST', body: { spot: s.id } });
    applyResult(s.id, r);
    toast(r.me.reportUnlocked ? '🎉 다섯 곳 조사 완료! 이제 보고서를 쓸 수 있어요.' : `✅ ${s.ja} 조사 완료 (${r.me.done}/${r.me.total})`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
}

// 서버 응답 {spot, me} 로 화면 상태를 맞춥니다 (완료 판정은 서버가 합니다).
function applyResult(id, r) {
  if (r.spot) M.data.progress[id] = r.spot;
  if (r.me) M.data.me = r.me;
  renderProgress();
  if (M.current === id) {
    const s = spotOf(id);
    $('#checklist')?.replaceWith(checklist(s));
    $('#complete-box')?.replaceWith(completeBox(s));
  }
  setHint();
}

const panoLink = () => el('a', { class: 'pano-link', href: M.data.links.pano, target: '_blank', rel: 'noopener', hidden: !navigator.onLine,
  title: '새 탭에서 Google 지도 거리뷰로 열립니다 (인터넷 필요)', text: '🌐 실제 현장 360° 보기 ↗' });
const syncOnline = () => document.querySelectorAll('.pano-link').forEach((a) => { a.hidden = !navigator.onLine; });
window.addEventListener('online', syncOnline);
window.addEventListener('offline', syncOnline);

function renderSheet(s) {
  $('#sheet-head').replaceChildren(
    el('p', { class: 'tags' }, el('span', { class: 'tag', text: `〔${s.tag}〕` }), s.issue),
    el('h2', { id: 'sheet-title' }, el('span', { class: 'n', text: num(s.id) }), ' ', el('span', { lang: 'ja', text: s.ja }),
      ' ', el('small', { lang: 'ja', text: s.yomi })),
    el('p', { class: 'ko' }, s.ko, ' ', panoLink()));
  const body = $('#sheet-body');
  body.replaceChildren(
    checklist(s),
    missionBox(s),
    factBox(s),
    el('p', { class: 'sides-note', text: '두 해설자는 각 정부의 공식 입장을 소개합니다(국민 전체의 대표가 아님). 두 해설의 분량·모양은 똑같이 맞췄어요. 어느 쪽이 맞는지는 조사관이 자료로 판단합니다.' }),
    el('div', { class: 'sides' }, sideBox(s, 'kr'), sideBox(s, 'jp')),
    s.third?.length > 0 && el('section', { class: 'box third' },
      el('h3', { text: '🌐 제3자 자료 — 어느 정부의 공식 입장도 아님' }), ...s.third.map((c) => sourceCard(c, 'third'))),
    noteBox(s),
    completeBox(s));
  $('#sheet').hidden = false;
  body.scrollTop = 0;
  setCollapsed(false);
}

$('#sheet-toggle').addEventListener('click', () => setCollapsed(!$('#sheet').classList.contains('collapsed')));
$('#overview-btn').addEventListener('click', closeSpot);
$('#rot-left').addEventListener('click', () => M.map?.rotate(-1));
$('#rot-right').addEventListener('click', () => M.map?.rotate(1));
$('#report-btn').addEventListener('click', async () => {
  try { await call('/api/report', { method: 'POST' }); } catch (err) { toast(err.message, err.status === 501 ? '' : 'error'); }
});
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || $('#map').hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') M.map?.rotate(-1);
  else if (e.key === 'ArrowRight') M.map?.rotate(1);
  else if (e.key === 'Escape' && M.current != null) closeSpot();
});

function route() {
  const view = location.hash === '#map' ? 'map' : 'brief';
  $('#brief').hidden = view !== 'brief';
  $('#map').hidden = view !== 'map';
  window.scrollTo(0, 0);
  if (view === 'map') initMap().catch((err) => toast(err.message, 'error'));
}
window.addEventListener('hashchange', route);
route();
