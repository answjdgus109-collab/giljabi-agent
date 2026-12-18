import http from 'node:http';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

import config from './config/mission.js';
import { createStore } from './lib/store.js';
import { createAuth } from './lib/auth.js';
import { checkInput, maskPII, alertTypes } from './lib/safety.js';
import { llmInfo } from './lib/llm.js';

try { process.loadEnvFile(); } catch { /* .env 없으면 데모 모드 */ }
if (!process.env.LLM_API_KEY && process.env.GEMINI_API_KEY) process.env.LLM_API_KEY = process.env.GEMINI_API_KEY;

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;
// 교사 비밀번호는 코드에 기본값을 두지 않습니다. (TEACHER_PIN 은 이전 버전 .env 호환용)
const TEACHER_PASSWORD = process.env.TEACHER_PASSWORD || process.env.TEACHER_PIN || '';

const store = createStore(process.env.DATA_DIR || join(ROOT, 'data'));
const auth = createAuth({ secret: store.secret(), ids: config.ids, teacherPassword: TEACHER_PASSWORD });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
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
const allProgress = () => store.get('progress.json', {});
const progressOf = (id) => allProgress()[id];
const updateProgress = (id, fn) => store.update('progress.json', {}, (all) => { fn(all[id]); });

function summary(p) {
  return { id: p.id, kind: p.kind, startedAt: p.startedAt ?? null, lastSeen: p.lastSeen,
    flags: p.flags ?? [] };
}

function logEvent(entry) {
  store.append('chats.jsonl', { id: randomUUID(), time: now(), flags: [], ...entry });
}

// ── 입장 ─────────────────────────────────────────────
function requireRole(req, role) {
  const user = auth.fromRequest(req);
  if (!user || user.role !== role) throw fail(401, role === 'teacher' ? '교사 로그인이 필요합니다.' : '조사관 번호로 다시 입장해 주세요.');
  if (role === 'student' && !progressOf(user.id)) throw fail(401, '조사관 번호로 다시 입장해 주세요.');
  return user;
}

async function loginStudent(req, res) {
  const body = await readJson(req);
  const parsed = auth.parseStudentId(body.id);
  if (!parsed) return send(res, 400, { error: '조사관 번호는 반-번호(예: 2-15) 또는 모둠(예: G3)만 쓸 수 있어요. 이름은 입력하지 않아요.' });
  const resumed = Boolean(progressOf(parsed.id));
  await store.update('progress.json', {}, (all) => {
    all[parsed.id] ??= { id: parsed.id, kind: parsed.kind, createdAt: now(), spots: {}, flags: [] };
    all[parsed.id].lastSeen = now();
  });
  send(res, 200, { token: auth.issue({ role: 'student', id: parsed.id }), id: parsed.id, kind: parsed.kind, resumed });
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
  return { ...rest, alertFlags: alertTypes(config), llm: llmInfo() };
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
  const { pathname } = new URL(req.url, 'http://localhost');
  const route = `${req.method} ${pathname}`;
  try {
    switch (route) {
      case 'GET /api/info':
        return send(res, 200, { title: config.mission.title, subtitle: config.mission.subtitle,
          teacherLogin: auth.teacherEnabled, ids: config.ids, llm: llmInfo() });
      case 'POST /api/login/student': return await loginStudent(req, res);
      case 'POST /api/login/teacher': return await loginTeacher(req, res);
      case 'GET /api/mission': {
        const user = requireRole(req, 'student');
        return send(res, 200, { ...publicMission(), me: summary(progressOf(user.id)) });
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
      case 'GET /api/teacher/students': {
        requireRole(req, 'teacher');
        const list = Object.values(allProgress()).map(summary).sort((a, b) => a.id.localeCompare(b.id, 'ko', { numeric: true }));
        return send(res, 200, { students: list, alertFlags: alertTypes(config), llm: llmInfo(), lan: lanUrls() });
      }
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
  console.log(`\n🇺🇳 ${config.mission.title} — 서버 실행 중`);
  console.log(`   이 컴퓨터: http://localhost:${PORT}`);
  for (const url of lanUrls()) console.log(`   같은 Wi-Fi 학생 기기: ${url}`);
  console.log(`   교사 화면: 첫 화면에서 [교사] 선택`);
  if (!auth.teacherEnabled) console.warn('   ⚠️  .env 에 TEACHER_PASSWORD 가 없어 교사 로그인이 꺼져 있습니다. (.env.example 참고)');
  console.log(`   AI 모드: ${info.mode === 'live' ? `실제 AI (${info.model})` : '데모 모드 (.env 에 LLM_API_KEY 없음)'}\n`);
});
