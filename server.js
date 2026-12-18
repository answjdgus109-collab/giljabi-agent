import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { createReadStream, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { extname, join, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomInt, timingSafeEqual, createHash } from 'node:crypto';

import config from './config/mission.js';
import { STANDARDS, SUMMARY_NOTE } from './config/standards.js';
import { THINKING } from './config/thinking.js';
import { DEMO_REPORT } from './config/demo.js';
import { reportText } from './public/paste.js';
import { spots, publicSpots, spotById, SOURCE_TYPES, STANCES, TESTIMONY_CARE, PANO_URL, ARTS_STORY_URL } from './config/spots.js';
import { createStore } from './lib/store.js';
import { createAuth } from './lib/auth.js';
import { checkInput, checkOutput, maskPII, alertTypes } from './lib/safety.js';
import { llmInfo, complete } from './lib/llm.js';
import { reviewReport } from './lib/review.js';
import { askGuide } from './lib/guide.js';

try { process.loadEnvFile(); } catch { /* .env 없으면 데모 모드 */ }
if (!process.env.LLM_API_KEY && process.env.GEMINI_API_KEY) process.env.LLM_API_KEY = process.env.GEMINI_API_KEY;

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;
// 교사 비밀번호는 코드에 기본값을 두지 않습니다. (TEACHER_PIN 은 이전 버전 .env 호환용)
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || process.env.TEACHER_PIN || '';
// 🎬 시연용 사이트(npm run demo)면 화면에 '시연용' 표시
const DEMO_SITE = process.env.DEMO_SITE === '1';
// 시연용 사이트에서는 장소를 몇 곳만 마쳐도 보고서가 열립니다(기본 1곳). 수업용 사이트는 다섯 곳 모두.
const REPORT_AFTER = DEMO_SITE ? Math.max(1, Number(process.env.DEMO_REPORT_AFTER) || 1) : Infinity;

const store = createStore(process.env.DATA_DIR || join(ROOT, 'data'));
const auth = createAuth({ secret: store.secret(), ids: config.ids, teacherPassword: TEACHER_PASSWORD });
// 🎬 오프닝 영상: 저장소에 올리지 않는 로컬 파일(.gitignore 의 media/). 없으면 영상 없이 바로 조사 맵으로 갑니다.
const OPENING_VIDEO = process.env.OPENING_VIDEO || join(ROOT, 'media', 'opening.mp4');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};

function send(res, status, body, headers = {}) {
  const isText = typeof body === 'string';
  res.writeHead(status, {
    'Content-Type': isText ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isText ? body : JSON.stringify(body));
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 50_000) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('invalid json'), { status: 400 }); }
}

const fail = (status, message) => Object.assign(new Error(message), { status });
const cleanText = (v, max) => String(v ?? '').trim().slice(0, max);
const now = () => new Date().toISOString();

// ── 진행 상황 ─────────────────────────────────────────
// 저장소 키는 별명이라 'toString'·'__proto__' 같은 상속 속성으로 읽히지 않게 자기 키만 봅니다.
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);
const allProgress = () => store.get('progress.json', {});
const progressOf = (id) => own(allProgress(), id);
const updateProgress = (id, fn) => store.update('progress.json', {}, (all) => { if (Object.hasOwn(all, id)) fn(all[id]); });

const allReports = () => store.get('reports.json', {});
const reportOf = (id) => own(allReports(), id);
const allFeatured = () => store.get('featured.json', []);

function summary(p) {
  const done = spots.filter((s) => p.spots?.[s.id]?.done).length;
  return { id: p.id, kind: p.kind, startedAt: p.startedAt ?? null, lastSeen: p.lastSeen,
    done, total: spots.length, reportUnlocked: done === spots.length || done >= REPORT_AFTER, reportAfter: Math.min(REPORT_AFTER, spots.length), openAfterFirst: DEMO_SITE, flags: p.flags ?? [],
    backgroundSeen: Boolean(p.seen?.spot1),
    report: reportOf(p.id)?.status ?? null };
}

// 배경 팝업은 ① 돌핀 부두를 처음 열 때 한 번 뜹니다(spot1). 본 기록은 별명에 남겨 같은 별명이면 다시 자동으로 띄우지 않습니다.
const SEEN_KEYS = ['spot1'];
async function markSeen(req, res) {
  const user = requireRole(req, 'student');
  const { key } = await readJson(req);
  if (!SEEN_KEYS.includes(key)) throw fail(400, '없는 안내입니다.');
  await updateProgress(user.id, (p) => { p.seen ??= {}; p.seen[key] ??= now(); p.lastSeen = now(); });
  send(res, 200, summary(progressOf(user.id)));
}

const addFlags = (id, flags) => (flags.length ? updateProgress(id, (p) => { p.flags.push(...flags); }) : null);

// ── 장소 조사 ───────────────────────────────────────────
// 장소별 기록: { kr, jp (해설 열람), note, noteAt, asks, done, doneAt }
// 조사 완료 조건: 한국 측 해설 + 일본 측 해설 + 해설자에게 질문 1개 이상(어느 쪽이든) + 보고관 수첩 1줄
// 질문은 안전 필터를 통과해 답을 받은 것만 셉니다(데모 답변 포함). 이미 완료한 기록은 그대로 둡니다.
const NOTE_MAX = 1000;
const QUESTION_MAX = 300;
const spotState = (p, id) => (p.spots[id] ??= { kr: false, jp: false, note: '', done: false });

function missingFor(st) {
  const missing = [];
  if (!st?.kr) missing.push('한국 측 해설 보기');
  if (!st?.jp) missing.push('일본 측 해설 보기');
  if (!(st?.asks > 0)) missing.push('AI 가이드에게 질문 1개 이상');
  if (!st?.note?.trim()) missing.push('보고관 수첩 1줄 이상');
  return missing;
}

// 실제 AI 모드에서 무료 API 한도를 지키려고 같은 특별보고관의 연속 질문 간격을 둡니다.
const lastAsk = new Map();
const ASK_GAP_MS = 3000;

function spotFrom(body) {
  const spot = spotById(body.spot);
  if (!spot) throw fail(400, '없는 조사 장소입니다.');
  return spot;
}

// 장소는 ①부터 차례로 엽니다. 앞 장소를 마치지 않았으면 그 장소를 돌려줍니다.
// 이미 완료한 장소는 언제든 다시 볼 수 있습니다(잠금 전에 순서 없이 완료한 기록도 그대로 둠).
function blockingSpot(p, spot) {
  if (p?.spots?.[spot.id]?.done) return null;
  // 시연용 사이트: ①을 마치면 나머지 장소가 모두 열림
  if (DEMO_SITE && p?.spots?.[spots[0].id]?.done) return null;
  for (const s of spots) {
    if (s.id === spot.id) return null;
    if (!p?.spots?.[s.id]?.done) return s;
  }
  return null;
}

async function spotAction(req, res, action) {
  const user = requireRole(req, 'student');
  const body = await readJson(req);
  const spot = spotFrom(body);
  const before = blockingSpot(progressOf(user.id), spot);
  if (before) {
    return send(res, 409, { error: `①부터 차례로 조사해요. 먼저 ${CIRCLED[spots.indexOf(before)]} ${before.ko} 조사를 마치세요.`,
      locked: true, next: before.id });
  }
  let reply = {};

  if (action === 'view') {
    const side = body.side;
    if (side !== 'kr' && side !== 'jp') throw fail(400, 'side 는 kr 또는 jp 입니다.');
    await updateProgress(user.id, (p) => { spotState(p, spot.id)[side] = true; p.lastSeen = now(); });
    logEvent({ who: user.id, role: 'view', spot: spot.id, side });
  }

  if (action === 'ask') {
    const side = body.side;
    if (side !== 'kr' && side !== 'jp') throw fail(400, 'side 는 kr 또는 jp 입니다.');
    const question = cleanText(body.question, QUESTION_MAX);
    if (!question) throw fail(400, '질문을 입력해 주세요.');
    if (llmInfo().mode === 'live') {
      const wait = ASK_GAP_MS - (Date.now() - (lastAsk.get(user.id) ?? 0));
      if (wait > 0) return send(res, 429, { error: `잠깐만요. ${Math.ceil(wait / 1000)}초 뒤에 다시 질문해 주세요.` });
      lastAsk.set(user.id, Date.now());
    }
    const check = checkInput(question, config);
    const inFlags = check.flags.filter((f) => f !== '정답 요청');
    if (check.blocked) {
      await addFlags(user.id, inFlags);
      logEvent({ who: user.id, role: 'ask', spot: spot.id, side, flags: check.flags, blocked: true,
        question: check.redact ? '[민감 정보라 기록하지 않음]' : maskPII(question) });
      return send(res, 422, { error: check.message.replace('AI에게', 'AI 가이드에게'), flags: check.flags });
    }
    const result = await askGuide({ spot, side, question, principles: config.principles });
    const out = checkOutput(result.answer, config);
    // '긴 응답'은 모델(실제 AI) 답의 품질 점검용 — 자료 카드에서 정해진 대로 만든 답(데모·인권 기준 조항 안내)에는 붙이지 않음
    if (result.kind !== 'live') out.flags = out.flags.filter((f) => f !== '긴 응답');
    const answer = out.blocked ? out.replace : result.answer;
    const sources = out.blocked ? [] : result.sources;
    await addFlags(user.id, [...inFlags, ...(out.blocked ? out.flags : [])]);
    await updateProgress(user.id, (p) => { const st = spotState(p, spot.id); st.asks = (st.asks ?? 0) + 1; p.lastSeen = now(); });
    logEvent({ who: user.id, role: 'ask', spot: spot.id, side, question: maskPII(question), answer,
      sources: sources.map((s) => s.org), mock: result.mock, kind: result.kind,
      flags: [...check.flags, ...out.flags], ...(result.error ? { error: result.error } : {}) });
    reply = { side, answer, sources, mock: result.mock, kind: out.blocked ? 'blocked' : result.kind };
  }

  if (action === 'note') {
    const text = cleanText(body.text, NOTE_MAX);
    const check = text ? checkInput(text, config) : { blocked: false, flags: [] };
    const flags = check.flags.filter((f) => f !== '정답 요청');
    if (flags.length) await updateProgress(user.id, (p) => { p.flags.push(...flags); });
    logEvent({ who: user.id, role: 'note', spot: spot.id, flags, blocked: check.blocked,
      text: check.redact ? '[민감 정보라 기록하지 않음]' : maskPII(text) });
    if (check.blocked)
      return send(res, 422, { error: check.message.replace('AI에게 보내지 않았어요', '수첩에 저장하지 않았어요'), flags });
    await updateProgress(user.id, (p) => {
      const st = spotState(p, spot.id);
      st.note = text; st.noteAt = now(); p.lastSeen = now();
    });
    reply = { saved: true, flags };
  }

  if (action === 'complete') {
    const missing = missingFor(progressOf(user.id).spots?.[spot.id]);
    if (missing.length) return send(res, 409, { error: `아직 조사가 끝나지 않았어요: ${missing.join(', ')}`, missing });
    await updateProgress(user.id, (p) => {
      const st = spotState(p, spot.id);
      st.done = true; st.doneAt ??= now(); p.lastSeen = now();
    });
    logEvent({ who: user.id, role: 'complete', spot: spot.id });
  }

  const p = progressOf(user.id);
  send(res, 200, { ...reply, spot: p.spots[spot.id], me: summary(p) });
}

function logEvent(entry) {
  store.append('chats.jsonl', { id: randomUUID(), time: now(), flags: [], ...entry });
}

// ── 특별보고관 보고서 · 우수 보고서 ─────────────────────────────
// reports.json: { [id]: { id, fields, status: 'draft'|'submitted', createdAt, updatedAt, submittedAt } }
// featured.json: [{ no, id, anonymous, comment, fields, featuredAt }]  (선정 시점 보고서 사본)
const reportNotes = (p) => spots.map((s) => ({ id: s.id, ko: s.ko, note: p.spots?.[s.id]?.note ?? '' }));
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

function getReport(req, res) {
  const user = requireRole(req, 'student');
  const p = progressOf(user.id);
  const me = summary(p);
  const report = reportOf(user.id) ?? null;
  send(res, 200, { unlocked: me.reportUnlocked, me, form: config.report,
    report, notes: reportNotes(p), ...(DEMO_SITE && !report ? { prefill: DEMO_REPORT } : {}) });
}

async function saveReport(req, res) {
  const user = requireRole(req, 'student');
  const body = await readJson(req);
  const me = summary(progressOf(user.id));
  if (!me.reportUnlocked) return send(res, 423, { error: `${me.reportAfter}곳을 조사해야 보고서를 쓸 수 있어요. (지금 ${me.done}/${me.total})`, me });
  if (reportOf(user.id)?.status === 'submitted')
    return send(res, 409, { error: '이미 제출한 보고서예요. 고치려면 선생님께 수정 요청을 부탁하세요.', me });

  const fields = {};
  const flags = [];
  for (const f of config.report.fields) {
    const raw = body.fields?.[f.key];
    if (f.tags) { fields[f.key] = f.tags.includes(raw) ? raw : ''; continue; }
    // 여러 개 고르는 칸: 선택지에 있는 id 만, 중복 없이, 선택지 순서대로
    if (f.multi) { const picked = Array.isArray(raw) ? raw : []; fields[f.key] = f.options.map((o) => o.id).filter((id) => picked.includes(id)); continue; }
    const text = cleanText(raw, f.max);
    if (text) {
      const check = checkInput(text, config);
      if (check.blocked) {
        await addFlags(user.id, check.flags);
        logEvent({ who: user.id, role: 'report', field: f.key, flags: check.flags, blocked: true,
          text: check.redact ? '[민감 정보라 기록하지 않음]' : maskPII(text) });
        return send(res, 422, { field: f.key, flags: check.flags,
          error: `「${f.label}」 — ${check.message.replace('AI에게 보내지 않았어요', '저장하지 않았어요')}` });
      }
      flags.push(...check.flags.filter((x) => x !== '정답 요청'));
    }
    fields[f.key] = text;
  }
  const isEmpty = (v) => (Array.isArray(v) ? v.length === 0 : !v);
  const missing = config.report.fields.filter((f) => f.required && isEmpty(fields[f.key])).map((f) => f.label);
  const submit = Boolean(body.submit) && missing.length === 0;

  await store.update('reports.json', {}, (all) => {
    const prev = own(all, user.id);
    // 지금 양식에 없는 옛 칸(예: 5번 yasashii)은 요청으로는 받지 않지만, 저장소에 이미 있던 값은 지우지 않음
    const current = new Set(config.report.fields.map((f) => f.key));
    const kept = Object.entries(prev?.fields ?? {}).filter(([k]) => !current.has(k));
    all[user.id] = { id: user.id, fields: { ...Object.fromEntries(kept), ...fields }, status: submit ? 'submitted' : 'draft',
      createdAt: prev?.createdAt ?? now(), updatedAt: now(), submittedAt: submit ? now() : null };
  });
  await addFlags(user.id, flags);
  await updateProgress(user.id, (p) => { p.lastSeen = now(); });
  logEvent({ who: user.id, role: 'report', status: submit ? 'submitted' : 'draft', flags });

  const report = reportOf(user.id);
  if (body.submit && missing.length)
    return send(res, 400, { error: `아직 비어 있는 항목이 있어요: ${missing.join(', ')} (임시 저장은 됐어요)`, missing, report });
  send(res, 200, { report, me: summary(progressOf(user.id)) });
}

function getFeatured(req, res) {
  const user = auth.fromRequest(req);
  if (!user) throw fail(401, '먼저 입장해 주세요.');
  const items = [...allFeatured()].sort((a, b) => a.no - b.no).map((f) => ({
    no: f.no,
    label: f.anonymous ? `우수 보고서 ${CIRCLED[f.no - 1] ?? f.no}` : `특별보고관 ${f.id}`,
    fields: f.fields, comment: f.comment, featuredAt: f.featuredAt, anonymous: f.anonymous,
    ...(user.role === 'teacher' ? { id: f.id } : {}),
    ...(user.role === 'student' && user.id === f.id ? { mine: true } : {}),
  }));
  send(res, 200, { items, form: config.report });
}

function teacherRow(p) {
  const r = reportOf(p.id);
  return { ...summary(p), code: p.code ?? null, submittedAt: r?.submittedAt ?? null, featured: allFeatured().some((f) => f.id === p.id) };
}

function teacherReport(req, res, query) {
  requireRole(req, 'teacher');
  const id = String(query.get('id') ?? '');
  const p = progressOf(id);
  if (!p) throw fail(404, '없는 특별보고관입니다.');
  const events = store.readLines('chats.jsonl', 5000).filter((e) => e.who === id);
  send(res, 200, {
    student: teacherRow(p), form: config.report, report: reportOf(id) ?? null, notes: reportNotes(p),
    asks: events.filter((e) => e.role === 'ask').slice(-60),
    reviews: events.filter((e) => e.role === 'review' && e.questions).slice(-10),
    thinking: p.thinking ?? {}, thinkingForm: THINKING,
    alerts: events.filter((e) => e.blocked || e.flags?.length).slice(-30),
    featured: allFeatured().find((f) => f.id === id) ?? null,
  });
}

async function teacherFeature(req, res, action) {
  requireRole(req, 'teacher');
  const body = await readJson(req);
  const id = String(body.id ?? '');
  if (action === 'unfeature') {
    await store.update('featured.json', [], (list) => list.filter((f) => f.id !== id));
    logEvent({ who: 'teacher', role: 'unfeature', target: id });
    return send(res, 200, { ok: true });
  }
  const report = reportOf(id);
  if (!report) throw fail(404, '보고서가 없습니다.');
  if (action === 'return') {
    await store.update('reports.json', {}, (all) => { all[id].status = 'draft'; all[id].submittedAt = null; });
    logEvent({ who: 'teacher', role: 'return', target: id });
    return send(res, 200, { report: reportOf(id) });
  }
  if (report.status !== 'submitted') return send(res, 409, { error: '제출된 보고서만 우수 보고서로 공유할 수 있어요.' });
  const comment = cleanText(body.comment, 300);
  if (comment) {
    const check = checkInput(comment, config);
    if (check.blocked) return send(res, 422, { error: check.message.replace('AI에게 보내지 않았어요', '공유하지 않았어요') });
  }
  const anonymous = body.anonymous !== false;
  await store.update('featured.json', [], (list) => {
    const prev = list.find((f) => f.id === id);
    const entry = { no: prev?.no ?? list.reduce((m, f) => Math.max(m, f.no), 0) + 1, id, anonymous, comment,
      fields: report.fields, featuredAt: now() };
    return [...list.filter((f) => f.id !== id), entry];
  });
  logEvent({ who: 'teacher', role: 'feature', target: id, anonymous });
  send(res, 200, { featured: allFeatured().find((f) => f.id === id) });
}


// ── 📝 생각 질문지 ─────────────────────────────────────
// progress.json 의 p.thinking = { [번호]: { 칸key: 글, savedAt } }. Ⅰ은 입장하면 바로, 나머지는 [조사 시작] 뒤에 씁니다.
const questionOf = (no) => THINKING.questions.find((q) => q.no === no);
const sectionOf = (no) => THINKING.sections.find((sec) => sec.questions.includes(no));
const thinkingOpen = (p, no) => sectionOf(no)?.open === 'login' || Boolean(p?.startedAt);

function getThinking(req, res) {
  const user = requireRole(req, 'student');
  const p = progressOf(user.id);
  send(res, 200, { form: THINKING, answers: p.thinking ?? {}, started: Boolean(p.startedAt) });
}

async function saveThinking(req, res) {
  const user = requireRole(req, 'student');
  const body = await readJson(req);
  const q = questionOf(Number(body.no));
  if (!q) throw fail(400, '없는 질문입니다.');
  if (!thinkingOpen(progressOf(user.id), q.no))
    return send(res, 423, { error: '이 질문은 [현지 방문 조사 시작]을 누른 뒤에 열려요.' });
  const answer = {};
  const flags = [];
  for (const part of q.parts) {
    const text = cleanText(body.answer?.[part.key], THINKING.maxPart);
    if (text) {
      const check = checkInput(text, config);
      if (check.blocked) {
        await addFlags(user.id, check.flags);
        logEvent({ who: user.id, role: 'thinking', no: q.no, part: part.key, flags: check.flags, blocked: true,
          text: check.redact ? '[민감 정보라 기록하지 않음]' : maskPII(text) });
        return send(res, 422, { part: part.key, flags: check.flags,
          error: `${q.no}번 「${part.label}」 — ${check.message.replace('AI에게 보내지 않았어요', '저장하지 않았어요')}` });
      }
      flags.push(...check.flags.filter((x) => x !== '정답 요청'));
    }
    answer[part.key] = text;
  }
  await updateProgress(user.id, (p) => { p.thinking ??= {}; p.thinking[q.no] = { ...answer, savedAt: now() }; p.lastSeen = now(); });
  await addFlags(user.id, flags);
  if (flags.length) logEvent({ who: user.id, role: 'thinking', no: q.no, flags });
  send(res, 200, { no: q.no, saved: progressOf(user.id).thinking[q.no] });
}

// ── 🔍 AI 검토관 — 보고서를 읽고 빈 곳·약한 곳을 '질문으로만' 짚습니다(최대 3개). 고쳐 쓰거나 대신 쓰지 않습니다. ──
const lastReview = new Map();
async function reviewAction(req, res) {
  const user = requireRole(req, 'student');
  const body = await readJson(req);
  const me = summary(progressOf(user.id));
  if (!me.reportUnlocked) return send(res, 423, { error: `${me.reportAfter}곳을 조사해야 보고서를 검토받을 수 있어요.` });
  if (llmInfo().mode === 'live') {
    const wait = ASK_GAP_MS * 2 - (Date.now() - (lastReview.get(user.id) ?? 0));
    if (wait > 0) return send(res, 429, { error: `잠깐만요. ${Math.ceil(wait / 1000)}초 뒤에 다시 검토를 받으세요.` });
    lastReview.set(user.id, Date.now());
  }
  const fields = {};
  for (const f of config.report.fields) {
    const raw = body.fields?.[f.key];
    fields[f.key] = f.multi ? (Array.isArray(raw) ? f.options.map((o) => o.id).filter((id) => raw.includes(id)) : [])
      : f.tags ? (f.tags.includes(raw) ? raw : '') : cleanText(raw, f.max);
  }
  const text = reportText(config.report, fields);
  const check = checkInput(text, config);
  if (check.blocked) {
    await addFlags(user.id, check.flags);
    logEvent({ who: user.id, role: 'review', flags: check.flags, blocked: true });
    return send(res, 422, { error: check.message.replace('AI에게 보내지 않았어요', 'AI 검토관에게 보내지 않았어요'), flags: check.flags });
  }
  const r = await reviewReport({ form: config.report, fields, text, complete });
  const outFlags = [];
  const questions = r.questions.map((q) => {
    const out = checkOutput(q, config);
    if (out.blocked) outFlags.push(...out.flags);
    return out.blocked ? null : q;
  }).filter(Boolean);
  const final = questions.length ? questions : r.fallback;
  await addFlags(user.id, outFlags);
  logEvent({ who: user.id, role: 'review', questions: final, mock: r.mock, replaced: r.replaced, flags: outFlags,
    ...(r.error ? { error: r.error } : {}) });
  send(res, 200, { questions: final, mock: r.mock, replaced: r.replaced });
}

// ── 입장 ─────────────────────────────────────────────
const AGAIN = '별명으로 다시 입장해 주세요.';
function requireRole(req, role) {
  const user = auth.fromRequest(req);
  if (!user || user.role !== role) throw fail(401, role === 'teacher' ? '교사 로그인이 필요합니다.' : AGAIN);
  if (role === 'student' && !progressOf(user.id)) throw fail(401, AGAIN);
  return user;
}

// 학생 입장: { nickname } (별명) 또는 { id } (모둠 'G3'), 다시 들어올 때는 { code } (4자리 재입장 번호).
//  처음 입장하면 재입장 번호를 만들어 한 번 보여 줍니다. 같은 별명(영문 대소문자 무시)으로 다시 들어오려면 그 번호가 있어야 합니다.
//  → 다른 학생이 내 별명을 쳐서 내 조사·보고서를 이어받을 수 없습니다. 잊은 학생은 교사 화면에서 번호를 확인합니다.
//  번호가 없던 예전 기록(재입장 번호 도입 전)은 다음 입장 때 새 번호를 받습니다.
const newCode = () => String(randomInt(0, 10000)).padStart(4, '0');
const sha = (v) => createHash('sha256').update(String(v)).digest();
const sameCode = (a, b) => timingSafeEqual(sha(a), sha(b));
async function loginStudent(req, res) {
  const body = await readJson(req);
  const parsed = body.nickname !== undefined ? auth.parseNickname(body.nickname) : auth.parseStudentId(body.id);
  if (parsed.error) return send(res, 400, { error: parsed.error });
  if (parsed.kind === 'nick' && checkInput(parsed.id, config).blocked)
    return send(res, 400, { error: '이 별명은 쓸 수 없어요. 다른 별명을 써 주세요.' });
  const all = allProgress();
  const key = Object.hasOwn(all, parsed.id) ? parsed.id : Object.keys(all).find((k) => k.toLowerCase() === parsed.id.toLowerCase());
  const existing = key ? all[key] : null;
  const ip = `code:${req.socket.remoteAddress}`;
  if (existing?.code) {
    const given = String(body.code ?? '').normalize('NFKC').replace(/\s/g, '');
    const who = parsed.kind === 'group' ? '모둠' : '별명';
    if (!given) return send(res, 403, { needCode: true, error: `이미 쓰고 있는 ${who}이에요. 처음 입장할 때 받은 재입장 번호 4자리를 넣거나, 다른 ${who}을 쓰세요.` });
    if (auth.tooManyFailures(ip)) return send(res, 429, { needCode: true, error: '재입장 번호를 여러 번 틀렸어요. 1분 뒤 다시 해 보거나 선생님께 번호를 물어보세요.' });
    if (!sameCode(given, existing.code)) {
      auth.recordFailure(ip);
      return send(res, 403, { needCode: true, error: '재입장 번호가 맞지 않아요. 잊었으면 선생님께 물어보세요.' });
    }
  }
  let id = key ?? parsed.id;
  let code = null;
  let taken = false;
  await store.update('progress.json', {}, (list) => {
    // 같은 순간에 다른 학생이 같은 별명을 먼저 만든 경우
    if (!key && Object.hasOwn(list, id)) { taken = true; return; }
    list[id] ??= { id, kind: parsed.kind, createdAt: now(), spots: {}, flags: [] };
    if (!list[id].code) { code = newCode(); list[id].code = code; }
    list[id].lastSeen = now();
  });
  if (taken) return send(res, 403, { needCode: true, error: '방금 다른 특별보고관이 같은 별명으로 입장했어요. 다른 별명을 써 주세요.' });
  send(res, 200, { token: auth.issue({ role: 'student', id }), id, kind: progressOf(id).kind, resumed: Boolean(key),
    ...(code ? { code, newCode: true } : {}) });
}

async function loginTeacher(req, res) {
  const body = await readJson(req);
  if (!auth.teacherEnabled)
    return send(res, 503, { error: '서버 .env 에 TEACHER_PASSWORD 가 없어 교사 로그인이 꺼져 있어요. .env.example 을 참고해 설정한 뒤 서버를 다시 켜 주세요.' });
  const ip = req.socket.remoteAddress;
  if (auth.tooManyFailures(ip)) return send(res, 429, { error: '비밀번호를 여러 번 틀렸어요. 1분 뒤 다시 시도해 주세요.' });
  if (!auth.checkPassword(String(body.password ?? ''))) {
    auth.recordFailure(ip);
    return send(res, 401, { error: '비밀번호가 올바르지 않습니다.' });
  }
  send(res, 200, { token: auth.issue({ role: 'teacher', id: 'teacher' }) });
}

// 학생 화면용 임무 정보(안전 규칙 정규식·AI 원칙은 보내지 않음)
function publicMission() {
  const { safety, principles, ...rest } = config;
  // 지령서의 장소 칩은 3D 지도와 같은 데이터(config/spots.js)에서 가져옵니다. 화면에는 한국어 이름만 씁니다.
  const route = spots.map(({ id, ko, about }) => ({ id, ko, about }));
  // 📜 인권 기준 서랍·장소 카드용 조항(config/standards.js)
  return { ...rest, route, rightsStandards: STANDARDS, rightsSummaryNote: SUMMARY_NOTE, alertFlags: alertTypes(config), llm: llmInfo() };
}

// ── 🎬 오프닝 영상 — 파일 전체를 메모리에 올리지 않고 스트리밍, 바이트 범위(Range) 요청 지원 ──
function openingSize() {
  try { const st = statSync(OPENING_VIDEO); return st.isFile() ? st.size : 0; } catch { return 0; }
}

function serveOpening(req, res) {
  const size = openingSize();
  if (!size) return send(res, 404, 'not found');
  const head = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const stream = (opts) => {
    if (req.method === 'HEAD') return res.end();
    // 브라우저는 범위 요청을 자주 중간에 끊습니다 — pipeline 이 그때 파일 스트림도 닫습니다.
    pipeline(createReadStream(OPENING_VIDEO, opts), res, () => {});
  };
  const range = req.headers.range;
  if (!range) {
    res.writeHead(200, { ...head, 'Content-Length': size });
    return stream();
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = NaN;
  let end = size - 1;
  if (m && m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), size - 1); }
  else if (m && m[2]) start = Math.max(0, size - Number(m[2]));
  if (!Number.isFinite(start) || start >= size || start > end) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Cache-Control': 'no-store' });
    return res.end();
  }
  res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  return stream({ start, end });
}

// ── 정적 파일 ───────────────────────────────────────────
async function serveStatic(req, res, pathname) {
  const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + sep)) return send(res, 403, 'forbidden');
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] || 'application/octet-stream',
      'Cache-Control': file.includes(`${sep}vendor${sep}`) ? 'public, max-age=86400' : 'no-cache',
    });
    res.end(data);
  } catch {
    send(res, 404, 'not found');
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const route = `${req.method} ${pathname}`;
  try {
    switch (route) {
      case 'GET /api/info':
        return send(res, 200, { title: config.mission.title, subtitle: config.mission.subtitle,
          teacherLogin: auth.teacherEnabled, ids: config.ids, llm: llmInfo(), demoSite: DEMO_SITE });
      case 'POST /api/login/student': return await loginStudent(req, res);
      case 'POST /api/login/teacher': return await loginTeacher(req, res);
      case 'GET /api/mission': {
        const user = requireRole(req, 'student');
        return send(res, 200, { ...publicMission(), opening: openingSize() > 0, me: summary(progressOf(user.id)), myCode: progressOf(user.id).code ?? null });
      }
      case 'GET /api/me': {
        const user = requireRole(req, 'student');
        await updateProgress(user.id, (p) => { p.lastSeen = now(); });
        return send(res, 200, summary(progressOf(user.id)));
      }
      case 'POST /api/start': {
        const user = requireRole(req, 'student');
        await updateProgress(user.id, (p) => { p.startedAt ??= now(); p.lastSeen = now(); });
        return send(res, 200, summary(progressOf(user.id)));
      }
      case 'POST /api/seen': return await markSeen(req, res);
      case 'GET /api/spots': {
        const user = requireRole(req, 'student');
        const p = progressOf(user.id);
        return send(res, 200, { spots: publicSpots(), types: SOURCE_TYPES, stances: STANCES, care: TESTIMONY_CARE,
          links: { pano: PANO_URL, story: ARTS_STORY_URL }, progress: p.spots ?? {}, me: summary(p) });
      }
      case 'POST /api/spot/view': return await spotAction(req, res, 'view');
      case 'POST /api/spot/ask': return await spotAction(req, res, 'ask');
      case 'POST /api/spot/note': return await spotAction(req, res, 'note');
      case 'POST /api/spot/complete': return await spotAction(req, res, 'complete');
      case 'GET /api/report': return getReport(req, res);
      case 'POST /api/report': return await saveReport(req, res);
      case 'GET /api/featured': return getFeatured(req, res);
      case 'GET /api/thinking': return getThinking(req, res);
      case 'POST /api/thinking': return await saveThinking(req, res);
      case 'POST /api/report/review': return await reviewAction(req, res);
      case 'GET /api/teacher/students': {
        requireRole(req, 'teacher');
        const list = Object.values(allProgress()).map(teacherRow).sort((a, b) => a.id.localeCompare(b.id, 'ko', { numeric: true }));
        return send(res, 200, { students: list, total: spots.length, alertFlags: alertTypes(config), llm: llmInfo(), lan: lanUrls(),
          featured: allFeatured().length });
      }
      case 'GET /api/teacher/report': return teacherReport(req, res, searchParams);
      case 'POST /api/teacher/feature': return await teacherFeature(req, res, 'feature');
      case 'POST /api/teacher/unfeature': return await teacherFeature(req, res, 'unfeature');
      case 'POST /api/teacher/return': return await teacherFeature(req, res, 'return');
      case 'GET /media/opening.mp4':
      case 'HEAD /media/opening.mp4': return serveOpening(req, res);
    }
    if (pathname.startsWith('/api/')) return send(res, 404, { error: 'not found' });
    if (req.method === 'GET') {
      let path;
      try { path = decodeURIComponent(pathname); } catch { return send(res, 400, 'bad request'); }
      return await serveStatic(req, res, path);
    }
    send(res, 405, 'method not allowed');
  } catch (err) {
    send(res, err.status || 500, { error: err.status ? err.message : '서버 오류가 발생했습니다.' });
    if (!err.status) console.error(err);
  }
});

function lanUrls() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${PORT}`);
}

server.listen(PORT, '0.0.0.0', () => {
  const info = llmInfo();
  console.log(`\n🇺🇳 ${config.mission.title} — ${DEMO_SITE ? '🎬 시연용 사이트(기록 data-demo/)' : '수업용 사이트'} 실행 중`);
  console.log(`   이 컴퓨터: http://localhost:${PORT}`);
  for (const url of lanUrls()) console.log(`   같은 Wi-Fi 학생 기기: ${url}`);
  console.log(`   교사 화면: 첫 화면에서 [교사] 선택`);
  if (!auth.teacherEnabled) console.warn('   ⚠️  .env 에 TEACHER_PASSWORD 가 없어 교사 로그인이 꺼져 있습니다. (.env.example 참고)');
  console.log(`   AI 모드: ${info.mode === 'live' ? `실제 AI (${info.provider === 'gemini' ? 'Gemini 기본 API' : 'OpenAI 호환'} · ${info.model})` : '데모 모드 (.env 에 GEMINI_API_KEY 없음)'}\n`);
});
