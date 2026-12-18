import { api, session, $, el, fill, toast, fmtTime, noFlags, markDemoSite } from './common.js';

markDemoSite();
import { buildPaste, mergeField, reportDocument, reportText } from './paste.js';

if (!session.token) location.replace('index.html');

const call = (path, opts = {}) => api(path, { ...opts, token: session.token }).catch((err) => {
  if (err.status === 401) { session.clear(); location.replace('index.html'); }
  throw err;
});

$('#logout').addEventListener('click', () => { session.clear(); location.href = 'index.html'; });

const data = await call('/api/mission');
const { mission, route: places = [] } = data;
$('#who').replaceChildren(el('span', { class: 'who-label', text: '특별보고관 ' }), data.me.id);

const NUM = '①②③④⑤⑥⑦⑧⑨';
const link = (url, text) => el('a', { href: url, target: '_blank', rel: 'noopener', text });

// 문장 속 비교할 표현만 <mark> 로 강조 (판단은 학생이)
function marked(text, mark) {
  const i = mark ? text.indexOf(mark) : -1;
  if (i < 0) return [text];
  return [text.slice(0, i), el('mark', { text: mark }), text.slice(i + mark.length)];
}

function renderCompare(c) {
  $('#cmp-title').textContent = c.title;
  $('#cmp-ctx').textContent = c.context;
  $('#cmp-rows').replaceChildren(...c.rows.map((r) => el('li', { class: `cmp-row ${r.lang}` },
    el('div', { class: 'cmp-head' },
      el('span', { class: 'cmp-label', text: r.label }),
      el('span', { class: 'cmp-src' }, link(r.source.url, `출처: ${r.source.org} ↗`))),
    el('p', { class: `cmp-text${r.short ? ' has-short' : ''}`, lang: r.lang },
      el('span', { class: 'full' }, ...marked(r.text, r.mark)),
      r.short && el('span', { class: 'short' }, ...marked(r.short, r.mark))),
    r.meaning && el('p', { class: 'cmp-meaning' },
      el('b', { text: r.lang === 'ja' ? '우리말 직역 ' : '우리말 뜻 ' }), ...marked(r.meaning, r.mark)),
    r.meaningNote && el('p', { class: 'cmp-note', text: `※ ${r.meaningNote}` }),
    r.words && el('details', { class: 'words' },
      el('summary', { text: '📖 낱말 도움' }),
      el('ul', {}, ...r.words.map(([w, yomi, ko]) => el('li', {}, el('b', { lang: r.lang, text: w }), yomi ? ` (${yomi}) ${ko}` : ` — ${ko}`)))))));
  $('#cmp-q').textContent = `💭 ${c.question}`;
  $('#cmp-interpret').replaceChildren(
    el('p', { class: 'hint', text: '두 정부의 설명을 각자의 주장 그대로 옮겼습니다. 어느 쪽이 맞는지는 특별보고관이 자료로 판단합니다.' }),
    ...(c.interpret ?? []).map((x) => el('div', { class: `claim ${x.side}` },
      el('b', { text: x.who }), el('p', { text: x.text }), link(x.source.url, `출처: ${x.source.org} ↗`))));
}

// 설정 문장의 **…** 만 굵게(<strong>) — innerHTML 을 쓰지 않습니다.
const rich = (text) => String(text).split('**').map((part, i) => (i % 2 ? el('strong', { text: part }) : part));

function renderBrief() {
  const b = mission.briefing;
  $('#brief-no').textContent = `MISSION · ${mission.code}`;
  $('#brief-title').replaceChildren(`특별보고관 ${data.me.id} 님은`, el('br'), '하시마(端島, 군함도)에 파견되었습니다.');
  $('#brief-route').replaceChildren(...places.map((p, i) => el('li', {},
    el('span', { class: 'n', text: NUM[i] ?? p.id }),
    el('span', { class: 'nm', text: p.ko }))));
  $('#why-summary').replaceChildren(el('span', { class: 'why-label', text: '한 줄 요약' }), ...rich(b.why.summary));
  $('#why-paras').replaceChildren(...b.why.paragraphs.map((t) => el('p', {}, ...rich(t))));
  $('#why-todo').replaceChildren(...b.why.todo.map((t) => el('li', {}, ...rich(t))));
  $('#brief-rules').replaceChildren(...b.rules.map((r, i) =>
    el('li', {}, el('span', { class: 'icon', 'aria-hidden': 'true', text: r.icon }),
      el('div', {}, el('b', { text: `${NUM[i]} ${r.title}` }), r.text))));
  $('#brief-sdg').textContent = b.sdg;
  $('#brief-roleplay').textContent = mission.roleplay;
  if (data.myCode) $('#brief-roleplay').after(el('p', { class: 'my-code' }, '🔑 내 재입장 번호 ', el('b', { text: data.myCode }), ' — 같은 별명으로 다시 들어올 때 필요해요.'));
  renderBackground(b.background);
}

// ── 📌 배경 팝업 — 2015년 등재 결정 · 일본 정부 대표 발언 · 약속한 후속조치 ──
function renderBackground(bg) {
  $('#bg-title').textContent = bg.title;
  $('#bg-steps').replaceChildren(...bg.steps.map((s, i) => el('li', {},
    el('span', { class: 'n', 'aria-hidden': 'true', text: String(i + 1) }),
    el('div', {},
      el('b', { text: s.title }),
      el('p', { text: s.text }),
      el('p', { class: 'bg-src' }, ...s.sources.flatMap((x, j) => [j ? ' · ' : '', link(x.url, `출처: ${x.org} ↗`)]))))));
  renderCompare(bg.compare);
}
renderBrief();

const BG = { seen: Boolean(data.me.backgroundSeen), auto: false };
const bgDialog = $('#bg-dialog');
function openBackground() {
  if (bgDialog.open) return;
  bgDialog.showModal();
  bgDialog.querySelector('.bg-inner').scrollTop = 0;
  $('#bg-title').focus({ preventScroll: true });
}
$('#bg-open').addEventListener('click', openBackground);
$('#bg-ok').addEventListener('click', () => bgDialog.close());
bgDialog.addEventListener('click', (e) => { if (e.target === bgDialog) bgDialog.close(); });
bgDialog.addEventListener('close', () => {
  if (BG.seen) return;
  BG.seen = true;
  call('/api/seen', { method: 'POST', body: { key: 'spot1' } }).catch(() => {});
});

// ── 📜 인권 기준 서랍 — 탭 2개(당시 기준 · ILO 1930 / 오늘의 기준 · 세계인권선언 1948). 오늘의 기준에서만 [한국어 | 日本語] ──
const STD = { all: data.rightsStandards ?? {}, tab: 'ilo', lang: 'ko', hl: [], dialog: $('#std-dialog') };
const SUMMARY_NOTE = data.rightsSummaryNote ?? '';
const findArt = (id) => {
  for (const inst of Object.values(STD.all)) {
    const a = inst.articles.find((x) => x.id === id);
    if (a) return { inst, a };
  }
  return null;
};
function renderStd() {
  const insts = Object.values(STD.all);
  fill($('#std-tabs'), insts.map((inst) => el('button', {
    type: 'button', role: 'tab', class: `std-tab ${inst.tone}`, id: `std-tab-${inst.id}`, 'aria-controls': 'std-panel',
    'aria-selected': String(inst.id === STD.tab), tabindex: inst.id === STD.tab ? '0' : '-1',
    onclick: () => { STD.tab = inst.id; renderStd(); $(`#std-tab-${inst.id}`).focus(); },
  }, el('span', { class: `std-tag ${inst.tone}`, text: inst.era }), el('span', { class: 'std-tab-name', text: inst.name }))));
  const inst = STD.all[STD.tab];
  if (!inst) return;
  const ja = STD.lang === 'ja' && inst.langs.includes('ja');
  $('#std-panel').setAttribute('aria-labelledby', `std-tab-${inst.id}`);
  fill($('#std-panel'),
    el('p', { class: `std-note ${inst.tone}`, text: inst.note }),
    inst.langs.length > 1 && el('div', { class: 'std-lang', role: 'group', 'aria-label': '조항 언어' },
      [['ko', '한국어'], ['ja', '日本語']].map(([k, t]) => el('button', { type: 'button', class: STD.lang === k ? 'on' : '', 'aria-pressed': String(STD.lang === k), text: t,
        onclick: () => { STD.lang = k; renderStd(); } }))),
    el('ol', { class: 'std-articles' }, inst.articles.map((a) => el('li', { id: `std-${a.id}`, class: STD.hl.includes(a.id) ? 'hl' : '' },
      el('span', { class: `std-tag ${inst.tone}`, text: ja ? a.jaLabel : a.label }),
      el('p', { lang: ja ? 'ja' : 'ko', text: ja ? a.ja : a.ko }),
      a.summary && el('p', { class: 'std-summary', text: SUMMARY_NOTE })))),
    inst.words && el('details', { class: 'words' }, el('summary', { text: '📖 낱말 도움' }),
      el('ul', {}, inst.words.map(([w, yomi, ko]) => el('li', {}, el('b', { lang: 'ja', text: w }), ` (${yomi}) ${ko}`)))),
    el('p', { class: 'std-src' }, inst.sources.flatMap((x, j) => [j ? ' · ' : null, link(x.url, `출처: ${x.org} — ${x.title} ↗`)])));
}
// 탭 방향키 이동(←/→)
$('#std-tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const ids = Object.keys(STD.all);
  const i = ids.indexOf(STD.tab);
  STD.tab = ids[(i + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
  renderStd();
  $(`#std-tab-${STD.tab}`).focus();
  e.preventDefault();
});
// tab: 열 탭, hl: 이 장소와 관련된 조항 id(밑줄 표시)
function openStd(tab, hl = []) {
  if (tab && STD.all[tab]) STD.tab = tab;
  STD.hl = hl;
  renderStd();
  if (!STD.dialog.open) STD.dialog.showModal();
  STD.dialog.querySelector('.bg-inner').scrollTop = 0;
  const first = hl.map((id) => document.getElementById(`std-${id}`)).find(Boolean);
  if (first) first.scrollIntoView({ block: 'center' });
  $('#std-title').focus({ preventScroll: true });
}
$('#std-open').addEventListener('click', () => openStd());
$('#std-ok').addEventListener('click', () => STD.dialog.close());
$('#std-x').addEventListener('click', () => STD.dialog.close());
STD.dialog.addEventListener('click', (e) => { if (e.target === STD.dialog) STD.dialog.close(); });

// ── 🎬 오프닝 영상 — '조사 시작'을 누른 그 클릭으로 재생(소리 포함). 막히면 ▶ 버튼, 끝나거나 건너뛰면 조사 맵 ──
const OP = { dialog: $('#opening'), video: $('#opening-video'), play: $('#opening-play') };
if (data.opening) OP.video.src = '/media/opening.mp4';
function playOpening() {
  const { dialog, video, play } = OP;
  if (!data.opening || video.error) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => { if (dialog.open) dialog.close(); };
    dialog.addEventListener('close', () => { video.pause(); video.onended = video.onerror = null; resolve(); }, { once: true });
    video.onended = finish;
    video.onerror = finish;
    play.hidden = true;
    dialog.showModal();
    try { video.currentTime = 0; } catch { /* 아직 메타데이터 없음 */ }
    video.play().catch((err) => {
      if (err?.name === 'NotSupportedError' || video.error) return finish();
      play.hidden = false;
      play.focus();
    });
  });
}
function resumeOpening() {
  OP.play.hidden = true;
  OP.video.play().catch(() => { OP.play.hidden = false; });
}
OP.play.addEventListener('click', resumeOpening);
OP.video.addEventListener('click', () => { if (OP.video.paused) resumeOpening(); });
$('#opening-skip').addEventListener('click', () => OP.dialog.close());

$('#start').addEventListener('click', async () => {
  const started = call('/api/start', { method: 'POST' });
  started.catch(() => {});
  try { await playOpening(); await started; location.hash = '#map'; }
  catch (err) { toast(err.message, 'error'); }
});

// ── ③ 조사 맵 ───────────────────────────────────────────
// 지도는 학생이 끌어서 둘러봅니다. 카메라가 스스로 움직이는 건 핀을 눌렀을 때와 해설자가 말할 때뿐입니다.
const M = { data: null, map: null, current: null, ready: null, dirty: false, fallback: false, asks: {}, askSide: 'kr', asking: false, view: 'photo' };
const SIDE = {
  kr: { flag: 'flag-kr.svg', title: '가이드 A · 한국 정부', who: 'AI 가이드 A · 한국 정부 공식 입장', original: '📌 한국 측 원문' },
  jp: { flag: 'flag-jp.svg', title: '가이드 B · 일본 정부', who: 'AI 가이드 B · 일본 정부 공식 입장', original: '📌 일본 정부 원문 한 문장' },
};
const WIDE = matchMedia('(min-width: 900px)');
const NARROW = matchMedia('(max-width: 760px)');
const num = (id) => NUM[id - 1] ?? String(id);
const spotOf = (id) => M.data.spots.find((s) => s.id === id);
const stateOf = (id) => M.data.progress[id] ?? {};
const doneIds = () => M.data.spots.filter((s) => stateOf(s.id).done).map((s) => s.id);
// 장소는 ①부터 차례로 열립니다(서버와 같은 규칙). 완료한 장소는 언제든 다시 볼 수 있어요.
function blockerOf(id) {
  if (stateOf(id).done) return null;
  // 시연용 사이트: ①을 마치면 나머지 장소가 모두 열림(서버와 같음)
  if (M.data.me?.openAfterFirst && stateOf(M.data.spots[0].id).done) return null;
  for (const s of M.data.spots) {
    if (s.id === id) return null;
    if (!stateOf(s.id).done) return s;
  }
  return null;
}
const lockedIds = () => M.data.spots.filter((s) => blockerOf(s.id)).map((s) => s.id);
const lockMessage = (b) => `①부터 차례로 조사해요. 먼저 ${num(b.id)} ${b.ko} 조사를 마치세요.`;

// 조사 완료 조건(서버와 같음): 두 해설 보기 + 해설자에게 질문 1개 이상 + 수첩 1줄
function missingOf(st) {
  return [
    !st.kr && '한국 측 해설 보기',
    !st.jp && '일본 측 해설 보기',
    !(st.asks > 0) && '💬 AI 가이드에게 질문 1개',
    !st.note?.trim() && '📝 수첩 1줄',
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
    renderProgress(); setPlace();
  })().catch((err) => { M.ready = null; throw err; });
  return M.ready;
}

function renderProgress() {
  const { me } = M.data;
  $('#prog-text').textContent = `조사 ${me.done}/${me.total}`;
  $('#prog-bar').style.width = `${(me.done / me.total) * 100}%`;
  const btn = $('#report-btn');
  btn.disabled = !me.reportUnlocked;
  btn.textContent = !me.reportUnlocked ? '📁 보고서 🔒' : me.report === 'submitted' ? '📁 보고서 ✓' : '📁 보고서 쓰기';
  btn.title = me.reportUnlocked ? '' : (me.reportAfter < me.total ? `시연용: ${me.reportAfter}곳을 조사하면 열려요` : `${me.total}곳을 모두 조사하면 열려요`);
  renderChips();
  M.map?.setDone(doneIds(), lockedIds());
  if (M.fallback) renderFallback();
}

// 진행 칩: 아직 → ?, 지금 장소·완료 → 이름 (완료는 초록), 앞 장소를 마치지 않은 장소 → 🔒 흐리게
function renderChips() {
  $('#chips').replaceChildren(...M.data.spots.map((s) => {
    const st = stateOf(s.id);
    const here = M.current === s.id;
    const locked = Boolean(blockerOf(s.id));
    return el('li', {}, el('button', {
      type: 'button', class: `chip${st.done ? ' done' : ''}${here ? ' current' : ''}${locked ? ' locked' : ''}`,
      'aria-label': `${s.id}번 ${s.ko}${st.done ? ' — 조사 완료' : locked ? ' — 잠김(앞 장소를 먼저 조사)' : ''}`,
      'aria-current': here ? 'true' : null, 'aria-disabled': locked ? 'true' : null,
      title: locked ? lockMessage(blockerOf(s.id)) : null,
      onclick: () => openSpot(s.id),
    },
    el('span', { class: 'n', text: st.done ? '✓' : locked ? '🔒' : String(s.id) }),
    el('span', { class: 'nm', text: st.done || here ? s.ko : '?' })));
  }));
}

function renderFallback() {
  $('#fallback').hidden = false;
  $('#fallback-list').replaceChildren(...M.data.spots.map((s) => {
    const locked = Boolean(blockerOf(s.id));
    return el('button', {
      type: 'button', class: `fb-spot${stateOf(s.id).done ? ' done' : ''}${locked ? ' locked' : ''}`,
      'aria-disabled': locked ? 'true' : null, onclick: () => openSpot(s.id),
    }, el('b', { text: stateOf(s.id).done ? '✓' : locked ? '🔒' : num(s.id) }), el('span', { text: s.ko }),
    el('small', { text: locked ? lockMessage(blockerOf(s.id)) : s.about }));
  }));
}

// 위 바 하나에 '지금 어디 · 다음에 할 일'을 함께 보여 줍니다. (장소 안의 할 일은 패널의 ①②③ 단계 표시)
function setPlace() {
  const s = M.current && spotOf(M.current);
  $('#place-ja').textContent = s ? `${num(s.id)} ${s.ko}` : '하시마(端島) · 군함도';
  let ko;
  if (s) ko = s.about;
  else {
    const next = M.data.spots.find((x) => !stateOf(x.id).done);
    ko = next ? `${M.fallback ? '목록에서' : '끌어서 둘러보고 핀을 눌러'} ${num(next.id)} ${next.ko}부터 조사하세요`
      : '다섯 곳 조사 완료 — 📁 보고서를 쓸 차례예요';
  }
  $('#place-ko').textContent = ko;
  const ov = $('#overview-btn');
  ov.classList.toggle('active', !s);
  ov.setAttribute('aria-pressed', String(!s));
}

function openSpot(id) {
  const s = spotOf(id);
  if (!s) return;
  const before = blockerOf(id);
  if (before) { toast(`🔒 ${lockMessage(before)}`, 'error'); return; }
  M.current = id;
  M.dirty = false;
  M.map?.flyTo(id);
  photoQuiet(); renderSpotTitle(s);
  setPlace(); renderChips(); renderSheet(s); syncSpotView();
  // ① 돌핀 부두를 처음 열면 2015년 등재·일본 대표 발언 배경 팝업을 띄웁니다(본 적 있는 별명은 다시 띄우지 않음).
  if (id === M.data.spots[0].id && !BG.seen && !BG.auto) { BG.auto = true; openBackground(); }
}

function closeSpot() {
  if (M.current == null) return;
  M.current = null;
  $('#sheet').hidden = true;
  M.map?.overview();
  photoQuiet();
  setPlace(); renderChips(); syncSpotView();
}

// 장소 화면은 사진 보기가 기본(하시마 전경 — 장소별 사진 아님). 왼쪽 아래 버튼으로 3D 모형 보기와 바꿉니다.
// 섬 전체(핀 고르기)는 언제나 3D입니다. 3D를 못 띄우는 기기는 사진 보기만 씁니다.
function syncSpotView() {
  const inSpot = M.current != null;
  const photo = inSpot && (M.view === 'photo' || !M.map);
  $('#map').classList.toggle('photo-view', photo);
  for (const id of ['#photo', '#guides', '#spot-title', '#photo-credit']) $(id).hidden = !photo;
  $('#view-bar').hidden = !inSpot;
  const t = $('#view-toggle');
  t.hidden = !M.map;
  t.textContent = photo ? '🧭 3D 모형으로 보기' : '📷 사진으로 보기';
  updateInset();
}

function renderSpotTitle(s) {
  fill($('#st-ja'), `${num(s.id)} `, el('span', { lang: 'ja', text: `${s.ja} · ${s.yomi}` }));
  $('#st-ko').textContent = s.ko;
  $('#st-pill').textContent = `이 장소의 쟁점 · ${s.tag}`;
}

// 사진 보기의 말풍선: 말하는 쪽 표식 위에만 띄우고 황동색 빛 테두리를 줍니다.
function photoSay(side, text, src) {
  for (const x of ['kr', 'jp']) {
    const b = $(`#bubble-${x}`);
    if (x === side) fill(b, el('span', { class: 'bubble-text', text }), src && el('span', { class: 'bubble-src', text: `— 출처: ${src}` }));
    b.hidden = x !== side;
    $(`#guide-${x}`).classList.toggle('speaking', x === side);
  }
}

function photoQuiet() {
  for (const x of ['kr', 'jp']) {
    $(`#bubble-${x}`).hidden = true;
    $(`#guide-${x}`).classList.remove('speaking');
  }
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
  const hudB = hud ? Math.round(hud.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top) : 0;
  wrap.style.setProperty('--hud-b', `${hudB}px`);
  wrap.style.setProperty('--inset-r', `${right}px`);
  wrap.style.setProperty('--inset-b', `${bottom}px`);
  // 휴대폰은 보기 전환 버튼이 위 바 바로 아래에 붙으므로 그만큼 3D 화면 위쪽을 더 비웁니다.
  const bar = $('#view-bar');
  const top = hudB + (NARROW.matches && !bar.hidden ? bar.offsetHeight + 8 : 0);
  // 사진 보기: 남은 높이에 맞춰 장소 제목 → 말풍선 줄 수 → 말풍선 → 표식 순서로 줄입니다(잘리거나 겹치지 않게).
  const free = wrap.clientHeight - bottom - top;
  const [full, compact, marks] = NARROW.matches ? [240, 170, 95] : [350, 280, 170];
  wrap.classList.toggle('tight', !NARROW.matches && free < 470);
  const guides = $('#guides');
  guides.classList.toggle('compact', free < full);
  guides.classList.toggle('tiny', free < compact);
  guides.classList.toggle('gone', free < marks);
  // 알림(토스트)은 위 바 바로 아래, 패널을 피한 3D 화면 가운데에 뜹니다(다른 안내를 가리지 않게).
  const root = document.documentElement.style;
  if (hud) root.setProperty('--toast-top', `${Math.round(hud.getBoundingClientRect().bottom + 10)}px`);
  root.setProperty('--toast-shift', `${Math.round(right / 2)}px`);
  M.map?.setInset({ top, right, bottom });
}
new ResizeObserver(updateInset).observe($('#sheet'));
new ResizeObserver(updateInset).observe($('#map .hud'));
new ResizeObserver(updateInset).observe($('#view-bar'));
new ResizeObserver(updateInset).observe($('#map'));
WIDE.addEventListener('change', updateInset);
NARROW.addEventListener('change', updateInset);

function setCollapsed(collapsed) {
  $('#sheet').classList.toggle('collapsed', collapsed);
  const t = $('#sheet-toggle');
  t.setAttribute('aria-expanded', String(!collapsed));
  t.textContent = collapsed ? '▴ 펼치기' : '▾ 접기';
  updateInset();
}

// ── 장소 패널 ──
// 한 장소의 흐름: ① 두 해설 보기 → ② 해설자에게 질문(필수, 1개 이상) → ③ 수첩 한 줄 쓰고 조사 완료
// 공통 확인 사실·원문·자료 카드·제3자 자료는 맨 아래 '근거 자료 보기' 하나에 접어 둡니다.
// 외국어 원문은 한국어 뜻을 먼저 보이고, 원문은 그 아래에 작게 붙입니다.
const LANG_NAME = { ja: '일본어', en: '영어' };
const quoteBlock = (text, lang, meaning) => el('blockquote', { class: 'quote' },
  meaning && lang !== 'ko'
    ? [el('p', { class: 'meaning-first', text: meaning }),
      el('p', { class: 'orig small' }, el('span', { class: 'orig-label', text: `${LANG_NAME[lang] ?? ''} 원문 ` }), el('span', { lang, text }))]
    : el('p', { class: 'orig', lang, text }));

const typeOf = (t) => M.data.types[t] ?? { icon: '📄', label: '자료' };

// 자료 카드 '세부 정보': 자료명 / 만든 곳 / 날짜 / 유형 / 누구의 입장 / 원문 링크
function sourceMeta(c, side) {
  const t = typeOf(c.type);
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
  const t = typeOf(c.type);
  return el('article', { class: `src-card ${side}${c.care ? ' testimony' : ''}` },
    c.care && el('p', { class: 'care', role: 'note', text: `💬 ${M.data.care}` }),
    el('p', { class: 'src-line' }, el('span', { class: 'type', text: `${t.icon} ${t.label}` }), ' · ', c.org),
    c.quote && quoteBlock(c.quote, c.lang, c.meaning),
    c.summary && el('p', { class: 'summary', text: c.summary }),
    c.note && el('p', { class: 'src-note', text: `※ ${c.note}` }),
    sourceMeta(c, side));
}

// 패널 맨 위 단계 표시 (예전의 화면 아래 '다음 할 일' 바를 대신함)
function steps(s) {
  const st = stateOf(s.id);
  const heard = [st.kr, st.jp].filter(Boolean).length;
  const items = [
    { n: '①', text: `두 해설 보기 ${heard}/2`, ok: heard === 2 },
    { n: '②', text: st.asks ? `질문 ${st.asks}번` : 'AI 가이드에게 질문 1개', ok: st.asks > 0 },
    { n: '③', text: st.done ? '조사 완료' : '수첩 한 줄 → 조사 완료', ok: Boolean(st.done) },
  ];
  const cur = st.done ? -1 : heard < 2 ? 0 : !(st.asks > 0) ? 1 : 2;
  return el('ol', { class: 'steps', id: 'steps', 'aria-label': '이 장소에서 할 일' },
    ...items.map((x, i) => el('li', {
      class: [x.ok && 'ok', i === cur && 'now'].filter(Boolean).join(' '),
      'aria-current': i === cur ? 'step' : null,
    }, el('b', { text: x.ok ? '✓' : x.n }), el('span', { text: x.text }))));
}

// 해설 바로 아래 '📎 출처: 기관 · 자료명 (날짜) ↗' 한 줄(새 탭). 말풍선에는 기관 이름만 짧게 붙입니다.
const citeLabel = (c) => `${c.org} · ${c.title}${c.date ? ` (${c.date})` : ''} ↗`;
const orgsOf = (list = []) => [...new Set(list.map((c) => noFlags(c.org)))].join(' · ');
const srcLine = (list = []) => (list.length ? el('p', { class: 'lead-src' }, el('span', { text: '📎 출처: ' }),
  list.flatMap((c, i) => [i ? ' / ' : null, link(c.url, citeLabel(c))])) : null);
const leadSrc = (d) => srcLine(d.leadSources);

// 패널 맨 위 '이 지점의 쟁점': 누가·언제·무엇을 말했고 무엇이 쟁점인지(판정 없이). 2015년 일을 말하는 장소는 배경 팝업으로 바로 갑니다.
const contextBox = (s) => (s.context ? el('section', { class: 'box context', 'aria-label': '이 지점의 쟁점' },
  el('h3', { text: '📍 이 지점의 쟁점' }), el('p', { text: s.context }), srcLine(s.contextSources),
  /2015년/.test(s.context) && el('button', { type: 'button', class: 'btn ghost small ctx-bg', onclick: openBackground,
    text: '📌 2015년 등재 결정·일본 대표 발언 자세히 보기' })) : null);

// 해설 카드: 제목 옆 [해설 보기] → 본 뒤에는 작은 테두리 [↻ 다시 보기]. 해설은 3줄만 보이고 '더 보기 ›'로 펼침(출처 줄은 펼쳤을 때만)
const viewBtn = (btn, side, heard) => {
  btn.className = heard ? `btn small outline again ${side}` : `btn small listen ${side}`;
  btn.textContent = heard ? '↻ 다시 보기' : '해설 보기';
};

function sideBox(s, side) {
  const info = SIDE[side];
  const d = s[side];
  const heard = Boolean(stateOf(s.id)[side]);
  const n = d.leadSources?.length ?? 0;
  const more = el('button', { type: 'button', class: 'more', 'aria-expanded': 'false', text: '더 보기 ›',
    onclick: () => {
      const open = lead.classList.toggle('open');
      more.textContent = open ? '접기 ‹' : '더 보기 ›';
      more.setAttribute('aria-expanded', String(open));
    } });
  const lead = el('div', { class: 'lead-wrap', hidden: !heard },
    el('p', { class: 'lead', text: d.lead }), leadSrc(d),
    el('p', { class: 'lead-foot' }, el('span', { text: n ? `근거 자료 ${n}개` : '' }), more));
  const btn = el('button', { type: 'button', onclick: () => listen(s, side, btn, lead) });
  viewBtn(btn, side, heard);
  return el('section', { class: `box side ${side}${heard ? ' heard' : ''}` },
    el('div', { class: 'side-head' },
      el('img', { class: 'flag', src: info.flag, alt: '' }),
      el('h3', { text: info.title }),
      btn),
    lead);
}

async function listen(s, side, btn, lead) {
  lead.hidden = false;
  viewBtn(btn, side, true);
  btn.closest('.side')?.classList.add('heard');
  M.map?.say(side, s[side].bubble ?? s[side].lead, orgsOf(s[side].leadSources));
  photoSay(side, s[side].bubble ?? s[side].lead, orgsOf(s[side].leadSources));
  if (stateOf(s.id)[side]) return;
  try { applyResult(s.id, await call('/api/spot/view', { method: 'POST', body: { spot: s.id, side } })); }
  catch (err) { toast(err.message, 'error'); }
}

// 📜 이 장소와 관련된 인권 기준(config/spots.js rights) — 조항 문장 그대로 + 확인할 질문. 판정하지 않음
function rightsBox(s) {
  const list = (s.rights ?? []).map(findArt).filter(Boolean);
  if (!list.length) return null;
  const insts = [...new Set(list.map((x) => x.inst))];
  return el('details', { class: 'box rights' },
    el('summary', {}, el('b', { text: '📜 이 장소와 관련된 인권 기준' }),
      el('span', { class: 'rights-tags' }, insts.map((inst) => el('span', { class: `std-tag ${inst.tone}`, text: `${inst.era} · ${inst.short}` })))),
    s.rightsQuestion && el('p', { class: 'rights-q', text: `💭 ${s.rightsQuestion}` }),
    insts.map((inst) => el('div', { class: 'rights-inst' },
      el('ul', { class: 'rights-list' }, list.filter((x) => x.inst === inst).map(({ a }) => el('li', {},
        el('span', { class: `std-tag ${inst.tone}`, text: `${inst.short} ${a.label}` }),
        el('p', { text: a.ko }),
        a.summary && el('p', { class: 'std-summary', text: SUMMARY_NOTE })))),
      el('p', { class: 'rights-note', text: inst.note }))),
    el('p', { class: 'rights-foot' },
      el('small', { text: '두 정부의 자료와 나란히 놓고 확인할 거리예요. 판단은 특별보고관이 자료로 해요.' }),
      el('button', { type: 'button', class: 'btn ghost small', text: '📜 인권 기준 서랍에서 보기',
        onclick: () => openStd(list[0].inst.id, list.map((x) => x.a.id)) })));
}

// ② AI 해설자에게 질문: 그 장소·그 측 자료 카드만 근거로 답하고 출처를 붙입니다(서버 lib/guide.js).
const SAMPLES = ['강제 동원은 어떻게 설명하나요?', '세계유산 등재와 어떤 관련이 있나요?', '어느 쪽이 맞아요?'];

// 말풍선에는 완결된 한 문장만: 출처 번호·안내 문구를 빼고 첫 문장(12자 미만 맞장구는 건너뜀). 자르거나 두 문장을 합치지 않음 — 전체 답은 패널에서.
// 자료 카드 목록으로 답한 경우에는 그 가이드 쪽 자료 줄을 먼저 씁니다. 공통 확인 사실만 있으면 "공통 확인 사실:"로 시작해
// 한국 측 가이드가 일본 외무성의 말을 하는 것처럼 보이지 않게 합니다.
function bubbleText(answer) {
  let t = noFlags(answer).replace(/^\(실제 피해자[^)]*\)\s*/, '');
  const bullets = t.split('\n').filter((l) => /^\s*•/.test(l));
  if (bullets.length) {
    const own = bullets.find((l) => !l.includes('(공통 확인 사실)')) ?? bullets[0];
    t = own.replace(/^\s*•\s*(\[\d+\]\s*)?/, '').replace(/^[^:：\n]{1,40}\(공통 확인 사실\)\s*[:：]\s*/, '공통 확인 사실: ');
  } else {
    t = t.replace(/^.*?(해설자|공식 입장\))(로서 자료 카드로만 답할게요|예요)\.\s*/, '');
  }
  t = t.replace(/\s*\[\d+\]/g, '').replace(/\s*\n\s*/g, ' ').trim();
  const sentences = t.split(/(?<=[.?!？！]["'”’」)]*)\s+|(?<=。["'”’」)]*)/).map((x) => x.trim()).filter(Boolean);
  return sentences.find((x) => x.length >= 12) ?? sentences[0] ?? t;
}

function sourceChip(c) {
  const t = typeOf(c.type);
  return el('li', {}, el('a', { href: c.url, target: '_blank', rel: 'noopener', title: `${c.title} (${c.date}) — ${c.role}`,
    text: `[${c.n}] ${t.icon} ${c.org}` }));
}

function qaItem(x) {
  const info = SIDE[x.side];
  return el('li', { class: `qa ${x.side}` },
    el('p', { class: 'q' }, el('b', { text: '🕵️ 나 → ' }), el('img', { class: 'flag', src: info.flag, alt: '' }), ' ', x.q),
    el('div', { class: `a${x.pending ? ' pending' : ''}${x.kind === 'blocked' ? ' blocked' : ''}` },
      el('p', { class: 'who' }, info.who,
        x.mock && el('span', { class: 'badge demo', title: 'AI 키가 없어 자료 카드 문장을 골라 답하는 데모 모드예요', text: '데모' }),
        x.kind === 'deflect' && el('span', { class: 'badge', text: '판단은 특별보고관에게' })),
      el('p', { class: 'text', text: x.pending ? '자료 카드를 찾는 중…' : noFlags(x.answer) }),
      x.sources?.length > 0 && el('ul', { class: 'cite', 'aria-label': '근거로 쓴 자료' }, ...x.sources.map(sourceChip))));
}

function askBox(s) {
  M.asks[s.id] ??= [];
  const input = el('input', { type: 'text', id: 'ask-input', maxlength: 300, autocomplete: 'off', enterkeyhint: 'send',
    placeholder: '예: 이 장소에서 강제 동원은 어떻게 설명하나요?', 'aria-label': 'AI 가이드에게 질문' });
  const form = el('form', { class: 'ask', onsubmit: (e) => { e.preventDefault(); ask(s, input.value, form); } },
    input, el('button', { class: 'btn small', type: 'submit', text: '질문' }));
  const segs = ['kr', 'jp'].map((side) => el('button', {
    type: 'button', class: `seg ${side}`, 'data-side': side, 'aria-pressed': String(M.askSide === side),
    onclick: () => { M.askSide = side; segs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === side))); },
  }, el('img', { class: 'flag', src: SIDE[side].flag, alt: '' }), side === 'kr' ? 'A · 한국 측에게' : 'B · 일본 측에게'));
  return el('section', { class: 'box ask-box' },
    el('h3', {}, '💬 ② AI 가이드에게 질문 ', el('small', { text: '필수 · 1개 이상 · 자료 카드에 있는 내용만 출처와 함께 답해요' })),
    el('div', { class: 'seg-group', role: 'group', 'aria-label': '누구에게 물을까요?' }, ...segs),
    el('div', { class: 'samples', 'aria-label': '질문 예시' },
      ...SAMPLES.map((q, i) => el('button', { type: 'button', class: i === 2 ? 'sample key' : 'sample', text: q, onclick: () => ask(s, q, form) }))),
    form,
    el('ol', { class: 'qa-log', id: 'qa-log', 'aria-live': 'polite' }, ...M.asks[s.id].map(qaItem)),
    el('p', { class: 'hint', text: 'AI 가이드는 누가 옳은지 판정하지 않아요. 답이 이상하면 📂 근거 자료에서 직접 확인하세요.' }));
}

async function ask(s, text, form) {
  const q = text.trim();
  if (!q) { toast('질문을 입력해 주세요.'); return; }
  if (M.asking) return;
  M.asking = true;
  const side = M.askSide;
  const item = { side, q, pending: true };
  let li = qaItem(item);
  $('#qa-log')?.append(li);
  li.scrollIntoView({ block: 'nearest' });
  const controls = form.parentElement.querySelectorAll('input, button');
  controls.forEach((c) => { c.disabled = true; });
  try {
    const r = await call('/api/spot/ask', { method: 'POST', body: { spot: s.id, side, question: q } });
    Object.assign(item, { pending: false, answer: r.answer, sources: r.sources, mock: r.mock, kind: r.kind });
    M.asks[s.id].push(item);
    form.querySelector('input').value = '';
    if (M.current === s.id) {
      M.map?.say(side, bubbleText(r.answer), orgsOf(r.sources));
      photoSay(side, bubbleText(r.answer), orgsOf(r.sources));
    }
    const fresh = qaItem(item);
    li.replaceWith(fresh); li = fresh;
    li.scrollIntoView({ block: 'nearest' });
    applyResult(s.id, r);
  } catch (err) {
    li.remove();
    toast(err.message, 'error');
  } finally {
    M.asking = false;
    controls.forEach((c) => { c.disabled = false; });
  }
}

// ③ 보고관 수첩 + 조사 완료
function noteBox(s) {
  const st = stateOf(s.id);
  const ta = el('textarea', { id: 'note', rows: 3, maxlength: 1000, 'aria-label': '보고관 수첩',
    placeholder: '확인한 사실, 두 해설에서 갈리는 점, 더 알아볼 것을 내 말로 한 줄 이상 적어요. (이름·연락처는 쓰지 않아요)' });
  ta.value = st.note ?? '';
  const saved = el('span', { class: 'saved', id: 'note-saved', 'aria-live': 'polite', text: st.noteAt ? `저장됨 ${fmtTime(st.noteAt)}` : '' });
  ta.addEventListener('input', () => { M.dirty = true; saved.textContent = '저장 안 됨'; });
  return el('section', { class: 'box note' },
    el('h3', {}, '📝 ③ 보고관 수첩 ', el('small', { text: '내가 직접 씁니다 · AI가 대신 쓰지 않아요' })),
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

// 패널 맨 아래에 고정: 화면의 주요 버튼은 '조사 완료' 하나(꽉 찬 먹색)
function completeRow(s) {
  const st = stateOf(s.id);
  const miss = missingOf(st);
  return el('div', { class: `complete${st.done ? ' done' : ''}`, id: 'complete-row' },
    st.done
      ? el('p', { class: 'done-msg', text: '✅ 조사 완료! 수첩은 계속 고칠 수 있어요. 🗺️ 섬 전체에서 다음 장소로 가세요.' })
      : [el('p', { class: `miss${miss.length ? '' : ' ok'}`, text: miss.length ? `남은 일: ${miss.join(' · ')}` : '조건을 모두 채웠어요!' }),
        el('button', { type: 'button', class: 'btn complete-btn', text: '✅ 조사 완료', onclick: () => complete(s) })]);
}

async function complete(s) {
  if (M.dirty && !(await saveNote(s))) return;
  try {
    const r = await call('/api/spot/complete', { method: 'POST', body: { spot: s.id } });
    applyResult(s.id, r);
    toast(r.me.done === r.me.total ? '🎉 다섯 곳 조사 완료! 이제 📁 보고서를 쓸 수 있어요.'
      : r.me.reportUnlocked ? `✅ ${s.ko} 조사 완료 — 시연용이라 📁 보고서가 바로 열렸어요. (${r.me.done}/${r.me.total})` : `✅ ${s.ko} 조사 완료 (${r.me.done}/${r.me.total})`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
}

// 근거 자료(접힘): 공통 확인 사실 → 한국 측 → 일본 측 → 제3자
function factBox(s) {
  const f = s.fact;
  return el('section', { class: 'box fact' },
    el('h3', { text: '✅ 공통 확인 사실' }),
    el('p', { text: f.text }),
    f.quote && quoteBlock(f.quote, f.lang, f.meaning),
    sourceMeta(f.source, 'fact'));
}

function evidenceSide(s, side) {
  const info = SIDE[side];
  const d = s[side];
  return el('section', { class: `ev-side ${side}` },
    el('h4', {}, el('img', { class: 'flag', src: info.flag, alt: '' }), `${info.title} — 근거`),
    d.original && el('div', { class: 'original' },
      el('p', { class: 'label', text: info.original }),
      quoteBlock(d.original.ja, 'ja', d.original.meaning),
      sourceMeta(d.original.source, side)),
    ...d.sources.map((c) => sourceCard(c, side)));
}

function evidence(s) {
  const count = 1 + ['kr', 'jp'].reduce((n, side) => n + (s[side].original ? 1 : 0) + s[side].sources.length, 0) + (s.third?.length ?? 0);
  return el('details', { class: 'evidence', id: 'evidence' },
    el('summary', {}, '📂 근거 자료 보기 ', el('small', { text: `공통 확인 사실 · 원문 · 자료 ${count}개` })),
    factBox(s),
    evidenceSide(s, 'kr'),
    evidenceSide(s, 'jp'),
    s.third?.length > 0 && el('section', { class: 'ev-side third' },
      el('h4', { text: '🌐 제3자 자료 — 어느 정부의 공식 입장도 아님' }), ...s.third.map((c) => sourceCard(c, 'third'))));
}

// 서버 응답 {spot, me} 로 화면 상태를 맞춥니다 (완료 판정은 서버가 합니다).
function applyResult(id, r) {
  if (r.spot) M.data.progress[id] = r.spot;
  if (r.me) M.data.me = r.me;
  renderProgress();
  if (M.current === id) {
    const s = spotOf(id);
    $('#steps')?.replaceWith(steps(s));
    $('#complete-row')?.replaceWith(completeRow(s));
  }
  setPlace();
}

const panoLink = () => el('a', { class: 'pano-link', href: M.data.links.pano, target: '_blank', rel: 'noopener', hidden: !navigator.onLine,
  title: '새 탭에서 Google 지도 거리뷰로 열립니다 (인터넷 필요)', text: '🌐 실제 현장 360° 보기 ↗' });
const syncOnline = () => document.querySelectorAll('.pano-link').forEach((a) => { a.hidden = !navigator.onLine; });
window.addEventListener('online', syncOnline);
window.addEventListener('offline', syncOnline);

function renderSheet(s) {
  fill($('#sheet-head'),
    el('p', { class: 'tags' }, el('span', { class: 'tag', text: `〔${s.tag}〕` }), s.issue),
    el('h2', { id: 'sheet-title' }, el('span', { class: 'n', text: num(s.id) }), ' ', s.ko),
    el('p', { class: 'ko' }, s.about, ' ', panoLink()));
  const body = fill($('#sheet-body'),
    steps(s),
    contextBox(s),
    el('p', { class: 'step-label' }, el('b', { text: '① 두 해설 보기' }),
      el('small', { text: ' — 각 정부의 공식 입장을 같은 분량으로 소개해요(국민 전체의 대표가 아님). 판단은 특별보고관이 해요.' })),
    el('div', { class: 'sides' }, sideBox(s, 'kr'), sideBox(s, 'jp')),
    rightsBox(s),
    askBox(s),
    noteBox(s),
    evidence(s));
  fill($('#sheet-foot'), completeRow(s));
  $('#sheet').hidden = false;
  body.scrollTop = 0;
  setCollapsed(false);
}

$('#sheet-toggle').addEventListener('click', () => setCollapsed(!$('#sheet').classList.contains('collapsed')));
$('#overview-btn').addEventListener('click', closeSpot);
$('#view-toggle').addEventListener('click', () => { M.view = M.view === 'photo' ? '3d' : 'photo'; syncSpotView(); });
$('#rot-left').addEventListener('click', () => M.map?.rotate(-1));
$('#rot-right').addEventListener('click', () => M.map?.rotate(1));
$('#report-btn').addEventListener('click', () => { location.hash = '#report'; });
window.addEventListener('keydown', (e) => {
  if (bgDialog.open || OP.dialog.open || STD.dialog.open) return;
  if (e.defaultPrevented || $('#map').hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') M.map?.rotate(-1);
  else if (e.key === 'ArrowRight') M.map?.rotate(1);
  else if (e.key === 'Escape' && M.current != null) closeSpot();
});

// ── ④ 특별보고관 보고서 — 학생이 직접 씀. 5곳 완료 시 열림, 제출하면 교사에게 전달 ──
const R = { data: null };

// 지금 항목 + (예전에 쓴 보고서에만 있는) 옛 항목. 값이 있는 칸만 보입니다. 여러 개 고르는 칸(4-0)은 비어 있어도 '—'로 보입니다.
const optOf = (x, id) => x.options?.find((o) => o.id === id);
const fieldValue = (x, v) => {
  if (x.multi) {
    const ids = Array.isArray(v) ? v : v ? [String(v)] : [];
    return el('p', { class: 'rv-std' }, ids.length
      ? ids.map((id) => el('span', { class: `std-tag ${optOf(x, id)?.tone ?? ''}`, text: optOf(x, id)?.label ?? id }))
      : '—');
  }
  return x.tags ? el('span', { class: 'tag', text: `〔${v}〕` }) : el('p', { lang: x.lang, text: v });
};
const fieldsView = (form, fields) => [...form.fields, ...(form.legacy ?? [])].filter((x) => x.multi || fields?.[x.key]).map((x) => el('section', { class: 'rv' },
  el('h4', { text: x.label }), fieldValue(x, fields?.[x.key])));

function notesAside(notes) {
  return el('aside', { class: 'card notes-aside', 'aria-label': '내 보고관 수첩' },
    el('h3', { text: '📝 내 보고관 수첩' }),
    el('p', { class: 'hint', text: '다섯 장소에서 쓴 수첩이에요. 보고서의 근거로 쓰세요.' }),
    el('ol', {}, ...notes.map((n) => el('li', {},
      el('b', {}, `${num(n.id)} ${n.ko}`),
      el('p', { class: n.note ? '' : 'empty', text: n.note || '(비어 있음)' })))));
}

function fieldRow(x, value) {
  const id = `rf-${x.key}`;
  const label = [x.label, x.required ? el('span', { class: 'req', text: ' *' }) : el('small', { text: ' (선택)' })];
  if (x.multi) {
    // 여러 개 고르기 — 당시 기준 / 오늘의 기준 묶음별 체크박스
    const picked = Array.isArray(value) ? value : [];
    const groups = [...new Set(x.options.map((o) => o.group))];
    return el('fieldset', { class: 'rf multi', 'data-key': x.key },
      el('legend', {}, ...label),
      x.hint && el('p', { class: 'rf-hint', text: x.hint }),
      groups.map((g) => el('div', { class: 'std-group' },
        el('p', { class: 'std-group-title' }, el('span', { class: `std-tag ${STD.all[g]?.tone ?? ''}`, text: STD.all[g]?.era ?? g }), ` ${STD.all[g]?.name ?? ''}`),
        el('div', { class: 'tag-choices' }, x.options.filter((o) => o.group === g).map((o) => el('label', { class: 'tag-choice std-choice' },
          el('input', { type: 'checkbox', name: id, value: o.id, checked: picked.includes(o.id),
            onchange: (e) => e.target.closest('.rf').classList.remove('missing') }),
          el('span', { text: o.label })))))),
      el('button', { type: 'button', class: 'btn ghost small', text: '📜 조항 문장 보기', onclick: () => openStd() }));
  }
  if (x.tags) {
    return el('fieldset', { class: 'rf tags', 'data-key': x.key },
      el('legend', {}, ...label),
      el('div', { class: 'tag-choices' }, ...x.tags.map((t) => el('label', { class: 'tag-choice' },
        el('input', { type: 'radio', name: id, value: t, checked: value === t,
          onchange: (e) => e.target.closest('.rf').classList.remove('missing') }),
        el('span', { text: `〔${t}〕` })))));
  }
  // maxlength 대신 글자 수 표시로 알림 — 질문지 답을 붙였을 때 글이 잘리지 않게
  const ta = el('textarea', { id, name: x.key, rows: x.max >= 800 ? 5 : x.max >= 600 ? 4 : 3, lang: x.lang });
  ta.value = value;
  const count = el('span', { class: 'count', text: `${value.length}/${x.max}` });
  ta.addEventListener('input', () => {
    count.textContent = `${ta.value.length}/${x.max}`;
    count.classList.toggle('over', ta.value.length > x.max);
    ta.closest('.rf').classList.remove('missing');
  });
  return el('div', { class: 'rf', 'data-key': x.key },
    el('label', { for: id }, ...label),
    x.hint && el('p', { class: 'rf-hint', text: x.hint }),
    ta, count);
}

function reportForm(d) {
  const vals = d.report?.fields ?? d.prefill ?? {};
  return el('form', { class: 'card report-form', id: 'report-form', novalidate: true,
    onsubmit: (e) => { e.preventDefault(); saveReportForm(true); } },
  el('p', { class: 'report-doc-title', text: d.form.title }),
  el('p', { class: 'notice', text: '✍️ 보고서는 특별보고관이 직접 씁니다. AI 가이드는 대신 써 주지 않아요. 수첩과 근거 자료를 보며 내 말로 쓰세요. (이름·연락처는 쓰지 않아요)' }),
  d.prefill && !d.report && el('p', { class: 'notice demo-prefill', text: '🎬 시연용 사이트라 예시 글이 미리 들어 있어요. 실제 수업에서는 빈 칸에서 시작하고, 학생이 직접 써요. [💾 임시 저장]을 누르기 전까지는 저장되지 않아요.' }),
  el('div', { class: 'paste-row' },
    el('button', { type: 'button', class: 'btn ghost', text: '📎 질문지 답 붙이기', onclick: pasteThinking }),
    el('span', { class: 'hint', text: '📝 생각 질문지에 쓴 내 답을 정해진 칸에 그대로 옮겨요(AI가 고치지 않아요). 붙인 뒤 내 말로 다듬으세요.' })),
  ...d.form.fields.map((x) => fieldRow(x, vals[x.key] ?? '')),
  el('div', { class: 'report-actions' },
    el('button', { type: 'button', class: 'btn ghost', text: '💾 임시 저장', onclick: () => saveReportForm(false) }),
    el('button', { type: 'button', class: 'btn ghost', text: '📄 보고서 미리보기 · 🔍 AI 검토관', onclick: () => openPreview(collectFields(), true) }),
    el('button', { type: 'submit', class: 'btn', text: '📤 선생님께 제출' })));
}

function reportView(d) {
  const mine = G.data?.items.find((x) => x.mine);
  return el('article', { class: 'card report-view' },
    el('p', { class: 'report-doc-title', text: d.form.title }),
    mine && el('p', { class: 'notice ok' }, `🏅 이 보고서가 「${mine.label}」로 전시실에 공유됐어요. `, el('a', { href: '#gallery', text: '전시실 보기 →' })),
    el('p', { class: 'hint', text: '제출한 보고서예요. 고치고 싶으면 선생님께 수정 요청을 부탁하세요.' }),
    el('div', { class: 'report-actions left' },
      el('button', { type: 'button', class: 'btn', text: '📋 보고서 복사 (3차시 패들렛용)', onclick: () => copyReport(d.report.fields) }),
      el('button', { type: 'button', class: 'btn ghost', text: '📄 보고서 미리보기 · 인쇄', onclick: () => openPreview(d.report.fields, false) })),
    el('p', { class: 'hint', text: '복사한 글에는 내 별명이 들어가지 않아요. 패들렛에 익명으로 올리세요.' }),
    ...fieldsView(d.form, d.report.fields));
}

async function renderReport() {
  let d;
  try { d = await call('/api/report'); } catch (err) { toast(err.message, 'error'); return; }
  R.data = d;
  const status = $('#report-status');
  const submitted = d.report?.status === 'submitted';
  status.textContent = !d.unlocked ? '🔒 잠김' : submitted ? `📤 제출 완료 ${fmtTime(d.report.submittedAt)}`
    : d.report ? `💾 임시 저장 ${fmtTime(d.report.updatedAt)}` : '✏️ 작성 중';
  status.className = `badge${submitted ? ' ok' : ''}`;
  if (!d.unlocked) {
    fill($('#report-body'), el('div', { class: 'card locked' },
      el('p', { text: d.me.reportAfter < d.me.total ? `시연용: ${d.me.reportAfter}곳을 조사하면 보고서가 열려요. (지금 ${d.me.done}/${d.me.total})` : `다섯 장소를 모두 조사하면 보고서가 열려요. (지금 ${d.me.done}/${d.me.total})` }),
      el('a', { class: 'btn', href: '#map', text: '🗺️ 조사 맵으로' })));
    return;
  }
  fill($('#report-body'), el('div', { class: 'report-grid' }, submitted ? reportView(d) : reportForm(d), notesAside(d.notes)));
}

function collectFields() {
  const fields = {};
  for (const x of R.data.form.fields) {
    fields[x.key] = x.multi ? [...document.querySelectorAll(`input[name="rf-${x.key}"]:checked`)].map((i) => i.value)
      : x.tags ? ($(`input[name="rf-${x.key}"]:checked`)?.value ?? '') : $(`#rf-${x.key}`).value;
  }
  return fields;
}

function markMissing(keys) {
  document.querySelectorAll('.rf.missing').forEach((n) => n.classList.remove('missing'));
  for (const k of keys) document.querySelector(`.rf[data-key="${k}"]`)?.classList.add('missing');
  document.querySelector('.rf.missing')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function saveReportForm(submit) {
  const fields = collectFields();
  const over = R.data.form.fields.filter((x) => x.max && String(fields[x.key] ?? '').length > x.max);
  if (over.length) {
    toast(`글자 수를 넘은 칸이 있어요: ${over.map((x) => `${x.label}(${x.max}자)`).join(', ')}. 줄여서 다시 저장해 주세요.`, 'error');
    markMissing(over.map((x) => x.key));
    return;
  }
  const isEmpty = (v) => (Array.isArray(v) ? !v.length : !String(v).trim());
  const empty = R.data.form.fields.filter((x) => x.required && isEmpty(fields[x.key])).map((x) => x.key);
  if (submit && !empty.length && !confirm('제출하면 선생님께 전달되고, 선생님이 수정 요청을 하기 전까지 고칠 수 없어요. 제출할까요?')) return;
  try {
    const r = await call('/api/report', { method: 'POST', body: { fields, submit } });
    if (r.me && M.data) M.data.me = r.me;
    toast(submit ? '📤 보고서를 제출했어요! 선생님이 확인할 거예요.' : '💾 임시 저장했어요.', 'ok');
    await renderReport();
    if (M.data) renderProgress();
  } catch (err) {
    toast(err.message, 'error');
    if (err.status === 400 && err.data?.missing) {
      const keys = R.data.form.fields.filter((x) => err.data.missing.includes(x.label)).map((x) => x.key);
      markMissing(keys);
      if (err.data.report) $('#report-status').textContent = `💾 임시 저장 ${fmtTime(err.data.report.updatedAt)}`;
    } else if (err.status === 422 && err.data?.field) markMissing([err.data.field]);
  }
}


// ── 📎 질문지 답 붙이기 · 📄 미리보기 · 🔍 AI 검토관 · 📋 복사 ──
// 붙이기·미리보기·복사 글은 public/paste.js 의 정해진 규칙(코드)으로 만듭니다. AI는 쓰지 않습니다.
function askPasteMode(labels) {
  const dlg = $('#paste-dialog');
  $('#paste-msg').textContent = `${labels.map((l) => `「${l}」`).join(', ')}에 이미 쓴 내용이 있어요. 덮어쓸까요, 내가 쓴 글 뒤에 붙일까요?`;
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); resolve(v); };
    $('#paste-replace').onclick = () => done('replace');
    $('#paste-append').onclick = () => done('append');
    $('#paste-cancel').onclick = () => done(null);
    dlg.onclose = () => resolve(null);
    dlg.showModal();
  });
}

async function pasteThinking() {
  let t;
  try { t = await call('/api/thinking'); } catch (err) { toast(err.message, 'error'); return; }
  const add = buildPaste(t.form, t.answers);
  const keys = Object.keys(add).filter((k) => $(`#rf-${k}`));
  if (!keys.length) { toast('붙일 질문지 답이 아직 없어요. 📝 생각 질문지를 먼저 써 보세요.'); return; }
  const labelOf = (k) => R.data.form.fields.find((x) => x.key === k)?.label ?? k;
  const filled = keys.filter((k) => $(`#rf-${k}`).value.trim());
  const mode = filled.length ? await askPasteMode(filled.map(labelOf)) : 'replace';
  if (!mode) return;
  for (const k of keys) {
    const ta = $(`#rf-${k}`);
    ta.value = mergeField(ta.value, add[k], mode);
    ta.dispatchEvent(new Event('input'));
  }
  toast(`📎 질문지 답을 ${keys.length}칸에 그대로 붙였어요. 이제 내 말로 다듬어 보세요.`, 'ok');
  $(`#rf-${keys[0]}`).scrollIntoView({ block: 'center', behavior: 'smooth' });
}

const PV = { dialog: $('#preview-dialog'), fields: null };
function renderDoc(fields) {
  const form = R.data.form;
  const doc = reportDocument(form, fields);
  fill($('#pv-doc'),
    el('header', { class: 'pv-head' },
      el('p', { class: 'pv-org', text: '유엔 인권이사회 · 특별보고관 보고서' }),
      el('p', { class: 'pv-meta' }, el('span', { text: `문서번호 ${mission.code}-${session.id}` }), el('span', { text: new Date().toLocaleDateString('ko-KR') })),
      el('h2', { class: 'pv-title', text: '하시마(端島) 현지 방문 보고서' }),
      el('p', { class: 'pv-roleplay', text: '수업용 역할극 문서 · 본문은 특별보고관(학생)이 쓴 글 그대로입니다.' })),
    ...doc.map((sec) => el('section', { class: 'pv-sec' },
      el('h3', { text: `${sec.id}. ${sec.title}` }),
      ...(sec.items.length ? sec.items : [{ kind: 'empty' }]).map((it) => (it.kind === 'para'
        ? el('p', { class: 'pv-para' }, el('span', { class: 'pv-n', text: `${it.n}.` }), ' ', it.text)
        : it.kind === 'empty' ? el('p', { class: 'pv-empty', text: '(아직 비어 있음)' })
          : el('p', { class: 'pv-pick' }, el('b', { text: `${it.label}: ` }), it.values.length ? it.values.join(', ') : '—'))))),
    el('p', { class: 'pv-sign', text: '본 보고서는 특별보고관이 직접 작성하였다.' }));
}

function openPreview(fields, canReview) {
  PV.fields = fields;
  renderDoc(fields);
  $('#pv-review').hidden = !canReview;
  $('#pv-review-box').hidden = true;
  PV.dialog.showModal();
  PV.dialog.scrollTop = 0;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* http 주소에서는 막힐 수 있음 */ }
  const ta = el('textarea', { class: 'copy-buf', readonly: true });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
async function copyReport(fields) {
  const ok = await copyText(reportText(R.data.form, fields));
  toast(ok ? '📋 보고서를 복사했어요. 패들렛에 붙여 넣으세요. (별명은 들어가지 않아요)' : '복사가 막혔어요. 미리보기에서 글을 직접 선택해 복사해 주세요.', ok ? 'ok' : 'error');
}

async function reviewPreview() {
  const box = $('#pv-review-box');
  const btn = $('#pv-review');
  btn.disabled = true;
  box.hidden = false;
  fill(box, el('p', { class: 'hint', text: '🔍 AI 검토관이 보고서를 읽는 중…' }));
  try {
    const r = await call('/api/report/review', { method: 'POST', body: { fields: PV.fields } });
    fill(box,
      el('p', { class: 'pv-rv-title' }, '🔍 AI 검토관의 질문 ',
        r.mock && el('span', { class: 'badge demo', title: 'AI 키가 없거나 연결이 안 돼 정해진 규칙으로 만든 질문이에요', text: '데모' })),
      el('ol', {}, ...r.questions.map((q) => el('li', { text: q }))),
      el('p', { class: 'hint', text: '검토관은 질문만 해요. 고쳐 쓰는 건 특별보고관이 직접 해요. 판단이 옳은지 그른지는 정하지 않아요.' }));
  } catch (err) {
    fill(box, el('p', { class: 'notice', text: err.message }));
  } finally { btn.disabled = false; }
}

$('#pv-close').addEventListener('click', () => PV.dialog.close());
$('#pv-copy').addEventListener('click', () => copyReport(PV.fields));
$('#pv-review').addEventListener('click', reviewPreview);
$('#pv-print').addEventListener('click', () => {
  document.body.classList.add('print-preview');
  window.print();
  setTimeout(() => document.body.classList.remove('print-preview'), 500);
});
PV.dialog.addEventListener('click', (e) => { if (e.target === PV.dialog) PV.dialog.close(); });

// ── 📝 생각 질문지 — 입력 후 2초면 자동 저장. 수첩과 같은 안전 필터를 서버가 적용 ──
const T = { data: null, timers: new Map() };

function thinkQ(q, ans) {
  return el('div', { class: `tq${q.star ? ' star' : ''}`, 'data-no': q.no },
    el('p', { class: 'tq-text' }, el('b', { class: 'tq-no', text: String(q.no) }),
      q.star && el('span', { class: 'tq-star', title: '꼭 쓰는 질문', text: '★ 필수' }), ' ', q.text),
    ...q.parts.map((part) => {
      const id = `tq-${q.no}-${part.key}`;
      const ta = el('textarea', { id, rows: part.key === 'basis' || part.key === 'weak' ? 2 : 3, maxlength: T.data.form.maxPart, 'data-part': part.key });
      ta.value = ans[part.key] ?? '';
      ta.addEventListener('input', () => queueThink(q.no));
      return el('div', { class: 'tq-part' }, el('label', { for: id, text: `• ${part.label}` }), ta);
    }),
    el('p', { class: 'tq-saved', id: `tq-saved-${q.no}`, text: ans.savedAt ? `💾 저장됨 ${fmtTime(ans.savedAt)}` : '' }));
}

async function renderThinking() {
  try { T.data = await call('/api/thinking'); } catch (err) { toast(err.message, 'error'); return; }
  const { form, answers, started } = T.data;
  const byNo = new Map(form.questions.map((q) => [q.no, q]));
  $('#think-intro').textContent = form.intro;
  fill($('#think-body'), ...form.sections.map((sec) => {
    const open = sec.open === 'login' || started;
    return el('section', { class: `card think-sec${open ? '' : ' locked'}` },
      el('h3', {}, sec.title, sec.report && el('small', { text: ` · ${sec.report}` })),
      sec.note && el('p', { class: 'hint', text: sec.note }),
      open ? sec.questions.map((no) => thinkQ(byNo.get(no), answers[no] ?? {}))
        : el('p', { class: 'hint locked-msg', text: '🔒 지령서에서 [🚢 현지 방문 조사 시작]을 누르면 열려요.' }));
  }));
  updateThinkStatus();
}

function updateThinkStatus() {
  const { form, answers } = T.data;
  const filled = (q) => q.parts.some((p) => String(answers[q.no]?.[p.key] ?? '').trim());
  const done = form.questions.filter(filled).length;
  const left = form.questions.filter((q) => q.star && !filled(q)).map((q) => q.no);
  const st = $('#think-status');
  st.textContent = `${done}/${form.questions.length}문항 · ${left.length ? `★ ${left.join('·')}번 남음` : '★ 모두 씀'}`;
  st.className = `badge${left.length ? '' : ' ok'}`;
}

function queueThink(no) {
  clearTimeout(T.timers.get(no));
  $(`#tq-saved-${no}`).textContent = '✏️ 입력 중…';
  T.timers.set(no, setTimeout(() => saveThink(no), 2000));
}

async function saveThink(no) {
  T.timers.delete(no);
  const answer = {};
  document.querySelectorAll(`.tq[data-no="${no}"] textarea`).forEach((ta) => { answer[ta.dataset.part] = ta.value; });
  const line = $(`#tq-saved-${no}`);
  try {
    const r = await call('/api/thinking', { method: 'POST', body: { no, answer } });
    T.data.answers[no] = r.saved;
    if (line) { line.textContent = `💾 저장됨 ${fmtTime(r.saved.savedAt)}`; line.classList.remove('err'); }
    updateThinkStatus();
  } catch (err) {
    if (line) { line.textContent = `⚠️ ${err.message}`; line.classList.add('err'); }
    else toast(err.message, 'error');
  }
}

// 다른 화면으로 가기 전에 저장 안 된 답을 바로 저장
function flushThink() {
  for (const [no, timer] of T.timers) { clearTimeout(timer); saveThink(no); }
}
window.addEventListener('beforeunload', flushThink);

// ── 🏅 우수 보고서 전시실 — 교사가 고른 보고서(기본 익명). 15초마다 새로 확인 ──
const G = { count: null, data: null };

function renderGallery() {
  const d = G.data;
  if (!d) return;
  fill($('#gallery-list'), d.items.length
    ? d.items.map((it) => el('article', { class: `exhibit${it.mine ? ' mine' : ''}` },
      el('header', {}, el('b', { text: `🏅 ${it.label}` }), it.mine && el('span', { class: 'badge ok', text: '내 보고서' })),
      it.comment && el('blockquote', { class: 'curator' },
        el('p', { class: 'cl', text: '🖋️ 큐레이터 해설 — 선생님 한마디' }), el('p', { text: it.comment })),
      ...fieldsView(d.form, it.fields)))
    : el('p', { class: 'card empty', text: '아직 전시된 보고서가 없어요. 선생님이 우수 보고서를 고르면 여기에 전시돼요.' }));
}

async function pollFeatured(show = false) {
  try { G.data = await call('/api/featured'); } catch { return; }
  const n = G.data.items.length;
  if (G.count != null && n > G.count) toast('🏅 새 우수 보고서가 전시실에 올라왔어요!', 'ok');
  G.count = n;
  $('#gallery-count').textContent = String(n);
  $('#gallery-link').classList.toggle('has', n > 0);
  if (show || !$('#gallery').hidden) renderGallery();
}
setInterval(() => pollFeatured(), 15000);

const VIEWS = ['brief', 'map', 'think', 'report', 'gallery'];
function route() {
  flushThink();
  const hash = location.hash.slice(1);
  const view = VIEWS.includes(hash) ? hash : 'brief';
  for (const v of VIEWS) $(`#${v}`).hidden = v !== view;
  document.body.dataset.view = view;
  window.scrollTo(0, 0);
  if (view === 'map') initMap().catch((err) => toast(err.message, 'error'));
  if (view === 'report') pollFeatured().finally(renderReport);
  if (view === 'gallery') pollFeatured(true);
  if (view === 'think') renderThinking();
}
window.addEventListener('hashchange', route);
route();
pollFeatured();
