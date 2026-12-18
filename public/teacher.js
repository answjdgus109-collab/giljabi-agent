import { api, session, $, el, fill, toast, fmtTime, noFlags, markDemoSite } from './common.js';

markDemoSite();

if (!session.teacher) location.replace('index.html#teacher');

$('#logout').addEventListener('click', () => { session.clear(); location.href = 'index.html#teacher'; });

const call = (path, opts = {}) => api(path, { ...opts, token: session.teacher }).catch((err) => {
  if (err.status === 401) { session.clear(); location.replace('index.html#teacher'); }
  throw err;
});

const NUM = '①②③④⑤⑥⑦⑧⑨';
const SIDE = { kr: 'AI 가이드 A · 한국 측', jp: 'AI 가이드 B · 일본 측' };
const T = { selected: null, alertFlags: [] };

function flagBadges(flags) {
  if (!flags?.length) return '-';
  const counts = {};
  for (const f of flags) counts[f] = (counts[f] ?? 0) + 1;
  return Object.entries(counts).map(([f, n]) =>
    el('span', { class: `badge${T.alertFlags.includes(f) ? ' alert' : ''}`, text: `${f}${n > 1 ? ` ×${n}` : ''}` }));
}

function reportBadge(s) {
  if (s.report === 'submitted') return el('span', { class: 'badge ok', text: `📤 제출 ${fmtTime(s.submittedAt)}` });
  if (s.report === 'draft') return el('span', { class: 'badge', text: '✏️ 작성 중' });
  return el('span', { class: 'badge', text: s.reportUnlocked ? '열림 · 아직 안 씀' : '🔒' });
}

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

// ── 진행 상황 표 ──
async function refresh() {
  const data = await call('/api/teacher/students');
  T.alertFlags = data.alertFlags;
  const lan = data.lan.length ? data.lan : [location.origin];
  fill($('#lan'), '같은 Wi-Fi의 학생 기기에서 ', ...lan.flatMap((u, i) => [i ? ' · ' : null, el('span', { class: 'lan', text: u })]), ' 로 접속합니다.');
  const total = data.total ?? 0;
  const done = data.students.filter((s) => total && s.done === total).length;
  const submitted = data.students.filter((s) => s.report === 'submitted').length;
  $('#summary').textContent = `특별보고관 ${data.students.length}명 · 완료 ${done} · 제출 ${submitted} · 우수 ${data.featured}`
    + ` · AI ${data.llm.mode === 'live' ? data.llm.model : '데모 모드'}`;
  fill($('#rows'), data.students.length ? data.students.map((s) => el('tr', { class: T.selected === s.id ? 'selected' : null },
    el('td', {}, el('b', { text: s.id }), s.code && el('small', { class: 'code-tag', title: '재입장 번호(잊은 학생에게 알려 주세요)', text: ` 🔑${s.code}` })),
    el('td', { text: total ? `${s.done ?? 0}/${total}` : '-' }),
    el('td', {}, reportBadge(s)),
    el('td', {}, flagBadges(s.flags)),
    el('td', { text: s.featured ? '🏅' : '' }),
    el('td', {}, el('button', { type: 'button', class: 'btn ghost small', text: '보기', onclick: () => openDetail(s.id) })),
  )) : el('tr', {}, el('td', { colspan: 6, class: 'empty', text: '아직 입장한 특별보고관이 없어요.' })));
  if (T.selected && !document.activeElement?.closest('#detail')) {
    const row = data.students.find((s) => s.id === T.selected);
    if (row && row.report !== T.detailStatus) await openDetail(T.selected, false);
  }
}

// ── 보고서 상세 · 우수 보고서 선정 ──
async function openDetail(id, scroll = true) {
  let d;
  try { d = await call(`/api/teacher/report?id=${encodeURIComponent(id)}`); } catch (err) { toast(err.message, 'error'); return; }
  T.selected = id;
  T.detailStatus = d.report?.status ?? null;
  const box = $('#detail');
  const names = Object.fromEntries(d.notes.map((n) => [n.id, `${NUM[n.id - 1] ?? n.id} ${n.ko}`]));
  const submitted = d.report?.status === 'submitted';
  fill(box,
    el('div', { class: 'detail-head' },
      el('h2', {}, `📁 특별보고관 ${id}`, ' ', reportBadge(d.student), d.featured && el('span', { class: 'badge ok', text: '🏅 전시 중' })),
      el('button', { type: 'button', class: 'btn ghost small', text: '닫기', onclick: closeDetail })),
    el('div', { class: 'detail-grid' },
      el('div', {},
        el('h3', { text: '보고서' }),
        d.report ? el('article', { class: 'report-view' }, ...fieldsView(d.form, d.report.fields))
          : el('p', { class: 'empty', text: '아직 보고서를 쓰지 않았어요.' }),
        submitted ? featureBox(id, d) : d.report && el('p', { class: 'hint', text: '제출된 보고서만 우수 보고서로 공유할 수 있어요.' }),
        el('h3', { text: '📝 생각 질문지' }),
        thinkingView(d),
        el('h3', { text: `🔍 AI 검토관의 질문 (${d.reviews?.length ?? 0})` }),
        d.reviews?.length ? el('ol', { class: 'mini-list' }, ...d.reviews.map((r) => el('li', {},
          el('p', { class: 'meta' }, fmtTime(r.time), r.mock && el('span', { class: 'badge', text: '데모' }),
            r.replaced && el('span', { class: 'badge', text: '규칙 질문으로 바꿈' })),
          el('ul', {}, ...r.questions.map((q) => el('li', { text: q }))))))
          : el('p', { class: 'hint', text: '아직 AI 검토를 받지 않았어요.' })),
      el('div', {},
        el('h3', { text: '📝 보고관 수첩' }),
        el('ol', { class: 'mini-list' }, ...d.notes.map((n) => el('li', {},
          el('b', { text: names[n.id] }), el('p', { text: n.note || '(비어 있음)' })))),
        el('h3', { text: `💬 AI 가이드에게 한 질문 (${d.asks.length})` }),
        d.asks.length ? el('ol', { class: 'mini-list asks' }, ...d.asks.map((a) => el('li', {},
          el('p', { class: 'meta' }, `${fmtTime(a.time)} · ${names[a.spot] ?? a.spot} · ${SIDE[a.side] ?? a.side}`,
            a.mock && el('span', { class: 'badge', text: '데모' }),
            a.kind === 'deflect' && el('span', { class: 'badge', text: '판단 돌려줌' }),
            a.blocked && el('span', { class: 'badge alert', text: '차단' })),
          el('p', {}, el('b', { text: 'Q. ' }), a.question ?? ''),
          a.answer && el('p', { class: 'ans' }, el('b', { text: 'A. ' }), noFlags(a.answer)),
          a.sources?.length > 0 && el('p', { class: 'hint', text: `출처: ${a.sources.join(' · ')}` }))))
          : el('p', { class: 'hint', text: '아직 질문하지 않았어요.' }),
        el('h3', { text: `⚠️ 경고 기록 (${d.alerts.length})` }),
        d.alerts.length ? el('ol', { class: 'mini-list' }, ...d.alerts.map((a) => el('li', {},
          el('p', { class: 'meta' }, `${fmtTime(a.time)} · ${a.role}`, ...[flagBadges(a.flags)].flat()),
          el('p', { text: a.question ?? a.text ?? '' }))))
          : el('p', { class: 'hint', text: '경고 없음' }))));
  box.hidden = false;
  if (scroll) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  document.querySelectorAll('#rows tr').forEach((tr) => tr.classList.toggle('selected', tr.querySelector('b')?.textContent === id));
}

// 생각 질문지 답(학생이 쓴 그대로). 빈 질문은 '—'
function thinkingView(d) {
  const form = d.thinkingForm;
  if (!form) return null;
  const answers = d.thinking ?? {};
  const rows = form.questions.map((q) => {
    const a = answers[q.no] ?? {};
    const parts = q.parts.filter((p) => String(a[p.key] ?? '').trim());
    return el('li', {},
      el('p', { class: 'meta' }, `${q.no}번${q.star ? ' ★' : ''}`, a.savedAt && ` · ${fmtTime(a.savedAt)}`),
      el('p', { class: 'hint', text: q.text }),
      parts.length ? parts.map((p) => el('p', {}, el('b', { text: `${p.label}: ` }), a[p.key])) : el('p', { class: 'empty', text: '—' }));
  });
  return el('ol', { class: 'mini-list thinking' }, ...rows);
}

function featureBox(id, d) {
  const anon = el('input', { type: 'checkbox', id: 'f-anon', checked: d.featured ? d.featured.anonymous : true });
  const comment = el('textarea', { id: 'f-comment', rows: 2, maxlength: 300,
    placeholder: '예: 두 정부 자료를 같은 무게로 비교하고, 판단 근거를 수첩에서 찾아 쓴 점이 돋보여요.' });
  comment.value = d.featured?.comment ?? '';
  return el('div', { class: 'feature-box' },
    el('h3', { text: '🏅 우수 보고서로 공유' }),
    el('label', { class: 'check' }, anon, ' 익명으로 공유 (학생 화면에 「우수 보고서 ①」처럼 표시)'),
    el('label', { for: 'f-comment', class: 'lbl', text: '🖋️ 교사 한마디 (큐레이터 해설, 선택)' }),
    comment,
    el('div', { class: 'report-actions' },
      d.featured && el('button', { type: 'button', class: 'btn ghost', text: '공유 취소', onclick: () => act('unfeature', id) }),
      el('button', { type: 'button', class: 'btn ghost', text: '↩️ 수정 요청', onclick: () => act('return', id) }),
      el('button', { type: 'button', class: 'btn', text: d.featured ? '🏅 다시 공유 (수정)' : '🏅 우수 보고서로 공유',
        onclick: () => act('feature', id, { anonymous: anon.checked, comment: comment.value }) })));
}

async function act(action, id, extra = {}) {
  if (action === 'return' && !confirm(`특별보고관 ${id}에게 보고서 수정을 요청할까요? 학생이 다시 고쳐서 제출할 수 있게 됩니다.`)) return;
  try {
    await call(`/api/teacher/${action}`, { method: 'POST', body: { id, ...extra } });
    toast({ feature: '🏅 학생 화면 전시실에 공유했어요.', unfeature: '공유를 취소했어요.', return: '↩️ 수정을 요청했어요. 학생이 고쳐서 다시 제출할 수 있어요.' }[action], 'ok');
    await openDetail(id, false);
    await Promise.all([refresh(), renderFeatured()]);
  } catch (err) { toast(err.message, 'error'); }
}

function closeDetail() {
  T.selected = null;
  $('#detail').hidden = true;
  document.querySelectorAll('#rows tr.selected').forEach((tr) => tr.classList.remove('selected'));
}

// ── 학생 화면 전시실 미리 보기 ──
async function renderFeatured() {
  const d = await call('/api/featured');
  fill($('#featured'), d.items.length ? d.items.map((it) => el('article', { class: 'exhibit' },
    el('header', {}, el('b', { text: `🏅 ${it.label}` }), el('small', { class: 'hint', text: `특별보고관 ${it.id}${it.anonymous ? ' · 익명 공유' : ''}` })),
    it.comment && el('blockquote', { class: 'curator' },
      el('p', { class: 'cl', text: '🖋️ 큐레이터 해설 — 선생님 한마디' }), el('p', { text: it.comment })),
    ...fieldsView(d.form, it.fields),
    el('div', { class: 'report-actions' },
      el('button', { type: 'button', class: 'btn ghost small', text: '공유 취소', onclick: () => act('unfeature', it.id) }))))
    : el('p', { class: 'empty', text: '아직 공유한 보고서가 없어요. 위 표에서 제출된 보고서를 [보기] → 🏅 공유하세요.' }));
}

await Promise.all([refresh(), renderFeatured()]);
setInterval(() => refresh().catch(() => {}), 5000);
setInterval(() => renderFeatured().catch(() => {}), 15000);
