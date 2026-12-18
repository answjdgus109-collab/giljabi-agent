import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { appendFileSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

import lesson from './config/lesson.js';
import { buildSystemPrompt } from './lib/prompt.js';
import { checkInput, checkOutput, maskPII, alertTypes } from './lib/safety.js';
import { chat, llmInfo } from './lib/llm.js';

try { process.loadEnvFile(); } catch { /* .env 없으면 데모 모드 */ }

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
const DATA = join(ROOT, 'data');
const LOG_FILE = join(DATA, 'logs.jsonl');
const PORT = Number(process.env.PORT) || 3000;
const TEACHER_PIN = process.env.TEACHER_PIN || '1234';
const MAX_HISTORY = 12;

mkdirSync(DATA, { recursive: true });

const state = { activeStage: 'all', logs: [], notebooks: {} };
const JUDGMENTS = { agree: '👍 동의', disagree: '✋ 반박', unsure: '🤔 모르겠음' };

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function record(entry) {
  const item = { id: randomUUID(), time: new Date().toISOString(), flags: [], ...entry };
  state.logs.push(item);
  appendFileSync(LOG_FILE, JSON.stringify(item) + '\n');
  return item;
}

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

const isTeacher = (req) => req.headers['x-teacher-pin'] === TEACHER_PIN;
const agentById = (id) => lesson.agents.find((a) => a.id === id);
const stageOpen = (agent) => state.activeStage === 'all' || state.activeStage === agent.stage;
const cleanText = (v, max) => String(v ?? '').trim().slice(0, max);
const groupOf = (v) => Math.max(1, Math.min(lesson.groups, Number(v) || 1));
const notebookOf = (group) => (state.notebooks[group] ??= {});

const REDACTED = '[민감 개인정보 — 원문은 저장하지 않았어요. 학생과 직접 이야기해 주세요]';

// 학생 화면에는 시스템 프롬프트·데모 응답·안전 규칙(정규식)을 보내지 않습니다.
function publicConfig() {
  const agents = lesson.agents.map(({ prompt, demo, ...rest }) => rest);
  const { safety, ...lessonInfo } = lesson.lesson;
  return { team: lesson.team, lesson: lessonInfo, stages: lesson.stages, agents,
    notebook: lesson.notebook || [], resources: lesson.resources || [],
    hintLevels: lesson.hintLevels, groups: lesson.groups, alertFlags: alertTypes(lesson), llm: llmInfo() };
}

function stats() {
  const byGroup = {};
  const row = (group) => (byGroup[group] ??= { group, student: 0, ai: 0, levels: { 1: 0, 2: 0, 3: 0 }, flags: 0,
    judge: { agree: 0, disagree: 0, unsure: 0 }, notes: 0 });
  for (const log of state.logs) {
    if (log.role === 'note') { row(log.group).flags += log.flags.length; continue; }
    const g = row(log.group);
    if (log.role === 'student') { g.student++; if (log.hintLevel) g.levels[log.hintLevel]++; }
    if (log.role === 'ai') { g.ai++; if (log.judgment) g.judge[log.judgment]++; }
    g.flags += log.flags.length;
  }
  for (const [group, note] of Object.entries(state.notebooks))
    row(Number(group)).notes = Object.values(note).filter((n) => n.text).length;
  return Object.values(byGroup).sort((a, b) => a.group - b.group);
}

async function handleChat(req, res) {
  const body = await readJson(req);
  const agent = agentById(body.agentId);
  if (!agent) return send(res, 400, { error: '알 수 없는 기능입니다.' });
  if (!stageOpen(agent)) return send(res, 403, { error: '선생님이 아직 이 단계를 열지 않았어요.' });

  const group = groupOf(body.group);
  const notebook = notebookOf(group);
  if (agent.requireNote && !notebook[agent.requireNote]?.text) {
    const field = lesson.notebook.find((f) => f.id === agent.requireNote);
    return send(res, 409, { error: `먼저 탐구 노트 「${field?.label ?? agent.requireNote}」에 우리 모둠 생각을 적고 저장해 주세요.` });
  }
  const nickname = cleanText(body.nickname, 12);
  const hintLevel = [1, 2, 3].includes(Number(body.hintLevel)) ? Number(body.hintLevel) : 1;
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, content: cleanText(m.content, 1000) }));
  const last = history.at(-1);
  if (!last || last.role !== 'user' || !last.content) return send(res, 400, { error: '메시지를 입력해 주세요.' });

  const base = { group, nickname, agentId: agent.id, hintLevel };
  const input = checkInput(last.content, lesson);
  record({ ...base, role: 'student', text: input.redact ? REDACTED : maskPII(last.content), flags: input.flags });
  if (input.blocked) return send(res, 200, { blocked: true, reply: input.message, flags: input.flags });

  const system = buildSystemPrompt(lesson, agent, hintLevel, Object.fromEntries(
    Object.entries(notebook).map(([k, v]) => [k, { text: v.text }])));
  const result = await chat(system, history, { agent, hintLevel, answerRequest: input.flags.includes('정답 요청'), flags: input.flags });
  const output = checkOutput(result.text, lesson);
  const flags = [...output.flags];
  if (result.error) flags.push('AI 연결 오류');
  // 차단된 응답은 학생에게 안전 문구로 바꿔 보여 주고, 교사 기록에는 원문을 남겨 검토하게 합니다.
  const reply = output.replace ?? result.text;
  const saved = record({ ...base, role: 'ai', text: result.text, flags, mock: Boolean(result.mock), error: result.error,
    ...(output.replace ? { shown: reply } : {}) });
  if (result.error) console.warn('[LLM]', result.error);
  send(res, 200, { reply, id: saved.id, mock: Boolean(result.mock), flags: input.flags, hidden: Boolean(output.replace) });
}

async function handleReport(req, res) {
  const body = await readJson(req);
  const group = Number(body.group) || 0;
  const target = state.logs.find((l) => l.id === body.messageId);
  if (target && !target.flags.includes('학생 신고')) target.flags.push('학생 신고');
  record({ group, nickname: cleanText(body.nickname, 12), agentId: cleanText(body.agentId, 20), role: 'report',
    text: `신고: ${cleanText(body.reason, 200) || '부적절한 응답'} ▸ "${cleanText(target?.text ?? body.text, 300)}"`,
    flags: ['학생 신고'] });
  send(res, 200, { ok: true });
}

async function handleNotebook(req, res) {
  const body = await readJson(req);
  const field = (lesson.notebook || []).find((f) => f.id === body.field);
  if (!field) return send(res, 400, { error: '알 수 없는 노트 칸입니다.' });
  const group = groupOf(body.group);
  const nickname = cleanText(body.nickname, 12);
  const text = cleanText(body.text, 600);
  const input = checkInput(text, lesson);
  if (input.blocked) {
    // 혐오·민감 정보처럼 교사 알림이 필요한 차단은 기록에 남깁니다(노트에는 저장하지 않음).
    if (input.alert) record({ group, nickname, agentId: field.id, role: 'note',
      text: `${field.label} (저장 차단)\n${input.redact ? REDACTED : maskPII(text)}`, flags: input.flags });
    return send(res, 422, { error: input.message, flags: input.flags });
  }
  const note = { text, by: nickname, time: new Date().toISOString() };
  notebookOf(group)[field.id] = note;
  record({ group, nickname, agentId: field.id, role: 'note', text: `${field.label}\n${text}`, flags: input.flags.filter((f) => f !== '정답 요청') });
  send(res, 200, { ok: true, note, flags: input.flags });
}

async function handleJudge(req, res) {
  const body = await readJson(req);
  if (!JUDGMENTS[body.judgment]) return send(res, 400, { error: '알 수 없는 판단입니다.' });
  const target = state.logs.find((l) => l.id === body.messageId && l.role === 'ai');
  if (!target) return send(res, 404, { error: '응답을 찾을 수 없어요.' });
  target.judgment = body.judgment;
  send(res, 200, { ok: true });
}

function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['시간', '모둠', '닉네임', '기능', '역할', '지원단계', '내용', '학생 판단', '표시'];
  const lines = rows.map((r) => [r.time, r.group, r.nickname, agentById(r.agentId)?.name ?? r.agentId,
    r.role, r.hintLevel ?? '', r.text, JUDGMENTS[r.judgment] ?? '', r.flags.join('|')].map(esc).join(','));
  return '\uFEFF' + [head.map(esc).join(','), ...lines].join('\r\n');
}

async function serveStatic(req, res, pathname) {
  const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    send(res, 404, 'not found');
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && pathname === '/api/config') return send(res, 200, publicConfig());
    if (req.method === 'GET' && pathname === '/api/state') {
      const group = searchParams.get('group');
      return send(res, 200, { activeStage: state.activeStage, notebook: group ? notebookOf(groupOf(group)) : undefined });
    }
    if (req.method === 'POST' && pathname === '/api/chat') return await handleChat(req, res);
    if (req.method === 'POST' && pathname === '/api/report') return await handleReport(req, res);
    if (req.method === 'POST' && pathname === '/api/notebook') return await handleNotebook(req, res);
    if (req.method === 'POST' && pathname === '/api/judge') return await handleJudge(req, res);

    if (pathname.startsWith('/api/teacher/')) {
      if (!isTeacher(req)) return send(res, 401, { error: 'PIN이 올바르지 않습니다.' });
      if (req.method === 'GET' && pathname === '/api/teacher/data')
        return send(res, 200, { activeStage: state.activeStage, stats: stats(), logs: state.logs.slice(-300),
          notebooks: state.notebooks, llm: llmInfo(), lan: lanUrls() });
      if (req.method === 'POST' && pathname === '/api/teacher/stage') {
        const { stage } = await readJson(req);
        if (stage !== 'all' && !lesson.stages.some((s) => s.id === stage)) return send(res, 400, { error: 'bad stage' });
        state.activeStage = stage;
        return send(res, 200, { activeStage: stage });
      }
      if (req.method === 'GET' && pathname === '/api/teacher/export')
        return send(res, 200, toCsv(state.logs), {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="giljabi-logs.csv"',
        });
      return send(res, 404, { error: 'not found' });
    }

    if (req.method === 'GET') return await serveStatic(req, res, decodeURIComponent(pathname));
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
  console.log(`\n🧭 길잡이 AI 에이전트 실행 중`);
  console.log(`   학생: http://localhost:${PORT}`);
  console.log(`   교사: http://localhost:${PORT}/teacher.html  (PIN: ${process.env.TEACHER_PIN ? '설정됨' : '1234 — .env에서 바꾸세요'})`);
  for (const url of lanUrls()) console.log(`   같은 Wi-Fi 기기: ${url}`);
  console.log(`   AI 모드: ${info.mode === 'live' ? `실제 AI (${info.model})` : '데모 모드 (.env에 LLM_API_KEY 없음)'}\n`);
});
