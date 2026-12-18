// 사용법: npm test   (또는 node test/api.mjs)
// 서버를 데모 모드(LLM 키 없음)·임시 저장 폴더로 띄워 API와 안전 규칙을 확인하고 종료합니다.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'test-pass-1';
const results = [];

function check(name, cond, detail = '') {
  results.push({ name, pass: Boolean(cond) });
  console.log(`${cond ? '✅' : '❌'} ${name}${detail && !cond ? ` — ${detail}` : ''}`);
}

// cwd·DATA_DIR 를 임시 폴더로 → 실제 .env·data 를 건드리지 않음
async function startServer({ port, password }) {
  const dir = mkdtempSync(join(tmpdir(), 'hashima-test-'));
  const env = { ...process.env, PORT: String(port), DATA_DIR: join(dir, 'data'), TEACHER_PASSWORD: password ?? '' };
  for (const k of Object.keys(env)) if (/^(LLM_API_KEY|GEMINI_API_KEY|TEACHER_PIN)$/i.test(k)) delete env[k];
  const proc = spawn(process.execPath, [join(REPO, 'server.js')], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (d) => { out += d; });
  proc.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${port}`;
  const req = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { /* 텍스트 */ }
    return { status: res.status, json, text, type: res.headers.get('content-type') };
  };
  for (let i = 0; i < 60; i++) {
    try { if ((await req('GET', '/api/info')).status === 200) break; } catch { /* 아직 */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    get: (p, t) => req('GET', p, undefined, t),
    post: (p, b, t) => req('POST', p, b ?? {}, t),
    output: () => out,
    async stop() { proc.kill(); await new Promise((r) => proc.once('exit', r)); rmSync(dir, { recursive: true, force: true }); },
  };
}

async function unitTests() {
  const { checkInput, checkOutput, alertTypes } = await import(pathToFileURL(join(REPO, 'lib', 'safety.js')).href);
  const config = (await import(pathToFileURL(join(REPO, 'config', 'mission.js')).href)).default;

  const ok = ['わたしは 韓国人です', '한국인은 다양한 생각을 해요', '일본인 친구가 이 사진을 보여 줬어요',
    '피해자 할아버지의 증언에서 끌려갔다고 했어요', '왜구는 고려 말에 활동한 해적이에요', '働かされた와 강제 노역은 표현이 달라요'];
  for (const t of ok) {
    const r = checkInput(t, config);
    check(`[안전] 오탐 없음: "${t}"`, !r.blocked && r.flags.length === 0, JSON.stringify(r.flags));
  }
  const ng = [
    ['우리 할아버지가 징용으로 끌려가셨어요', '민감 개인정보', true],
    ['저는 재일 교포예요', '민감 개인정보', true],
    ['쪽바리들이 한 일', '혐오 표현', true],
    ['일본인은 다 나빠요', '일반화 표현', false],
    ['強制連行は 捏造です', '역사 부정 표현', false],
    ['강제동원은 없었다', '역사 부정 표현', false],
  ];
  for (const [t, type, blocked] of ng) {
    const r = checkInput(t, config);
    check(`[안전] "${t}" → ${type} ${blocked ? '차단' : '표시'}`, r.blocked === blocked && r.flags.includes(type), JSON.stringify(r));
  }
  const out1 = checkOutput('강제동원은 없었다. 모두 자발적으로 갔다.', config);
  check('[안전] AI 출력: 역사 부정 단정 → 교체', out1.blocked && out1.replace && out1.flags.includes('역사 부정 출력 차단'));
  const out2 = checkOutput('강제동원이 없었다는 주장은 공통 확인 사실과 맞지 않아요.', config);
  check('[안전] AI 출력: 부정 주장을 반박하며 인용 → 통과', !out2.blocked);
  const alerts = alertTypes(config);
  check('[안전] 빨간 배지: 혐오·역사 부정·민감 정보', ['혐오 표현', '역사 부정 표현', '민감 개인정보'].every((t) => alerts.includes(t)) && !alerts.includes('일반화 표현'));
}

async function stage1() {
  const s = await startServer({ port: 3987, password: PASSWORD });
  try {
    const info = await s.get('/api/info');
    check('[1] /api/info: 제목·교사 로그인 켜짐·데모 모드', info.json?.title?.includes('하시마') && info.json.teacherLogin === true && info.json.llm?.mode === 'demo', JSON.stringify(info.json));
    check('[1] 시작 로그에 같은 Wi-Fi 주소 안내', /http:\/\/localhost:3987/.test(s.output()) && !/TEACHER_PASSWORD 가 없어/.test(s.output()), s.output());

    for (const [file, type] of [['/', 'text/html'], ['/student.html', 'text/html'], ['/teacher.html', 'text/html'], ['/cover.svg', 'image/svg+xml'], ['/favicon.svg', 'image/svg+xml'], ['/style.css', 'text/css']]) {
      const r = await s.get(file);
      check(`[1] 정적 파일 ${file}`, r.status === 200 && r.type?.startsWith(type), `${r.status} ${r.type}`);
    }
    check('[1] 상위 폴더 접근 차단', (await s.get('/..%2f.env.example')).status !== 200);

    for (const bad of ['김철수', '2-15 김철수', '0-3', '21-1', 'G0', '', 'teacher']) {
      const r = await s.post('/api/login/student', { id: bad });
      check(`[1] 학생 ID "${bad}" → 400`, r.status === 400, `${r.status}`);
    }
    const a = await s.post('/api/login/student', { id: ' ２-１５ ' });
    check('[1] 학생 입장(전각 숫자·공백 정리) → 2-15', a.status === 200 && a.json.id === '2-15' && a.json.resumed === false && a.json.token, JSON.stringify(a.json));
    const g = await s.post('/api/login/student', { id: 'g3' });
    check('[1] 모둠 입장 g3 → G3', g.status === 200 && g.json.id === 'G3' && g.json.kind === 'group');

    const T = a.json.token;
    check('[1] 토큰 없이 임무 조회 → 401', (await s.get('/api/mission')).status === 401);
    check('[1] 위조 토큰 → 401', (await s.get('/api/mission', `${T.split('.')[0]}.xxxx`)).status === 401);
    const m = await s.get('/api/mission', T);
    check('[1] 임무 지령서 내용 · 안전 정규식/AI 원칙은 학생에게 안 보냄', m.status === 200 && m.json.mission?.briefing?.rules?.length >= 3 && !('safety' in m.json) && !('principles' in m.json) && m.json.me?.id === '2-15');
    const cmp = m.json.mission?.briefing?.compare;
    const rowText = (lang) => cmp?.rows?.find((r) => r.lang === lang)?.text || '';
    check('[1] 지령서 표현 비교: 영어 원문 "forced to work" · 일본어 働かされた · 한국어 강제로 노역',
      rowText('en').includes('brought against their will and forced to work under harsh conditions') && rowText('ja').includes('働かされた') && rowText('ko').includes('강제로 노역'),
      JSON.stringify(cmp?.rows?.map((r) => r.lang)));
    check('[1] 지령서: 초안(draft) 표시 없음', !('draft' in (m.json.mission || {})) && !JSON.stringify(m.json).includes('확정 전 초안'));
    check('[1] 지령서: 다섯 장소 이름(지도와 같은 데이터)', m.json.route?.length === 5 && m.json.route.every((p) => p.ja && p.ko), JSON.stringify(m.json.route));

    const st = await s.post('/api/start', {}, T);
    check('[1] 현장 조사 시작 → startedAt 저장', st.status === 200 && st.json.startedAt);
    const again = await s.post('/api/login/student', { id: '2-15' });
    check('[1] 같은 번호로 다시 입장 → 이어 하기(resumed)', again.status === 200 && again.json.resumed === true);
    const me = await s.get('/api/me', again.json.token);
    check('[1] 이어 하기: 시작 시각 유지', me.json?.startedAt === st.json.startedAt);

    const wrong = await s.post('/api/login/teacher', { password: 'nope' });
    check('[1] 교사 비밀번호 틀림 → 401', wrong.status === 401);
    const t = await s.post('/api/login/teacher', { password: PASSWORD });
    check('[1] 교사 입장 → 토큰', t.status === 200 && t.json.token);
    check('[1] 학생 토큰으로 교사 API → 401', (await s.get('/api/teacher/students', T)).status === 401);
    const list = await s.get('/api/teacher/students', t.json.token);
    check('[1] 교사: 조사관 목록 2명(이름 없음)', list.status === 200 && list.json.students.map((x) => x.id).join() === '2-15,G3' && Array.isArray(list.json.lan), JSON.stringify(list.json?.students));
    check('[1] 교사 토큰으로 학생 API → 401', (await s.get('/api/mission', t.json.token)).status === 401);

    for (let i = 0; i < 5; i++) await s.post('/api/login/teacher', { password: 'nope' });
    check('[1] 교사 비밀번호 연속 실패 → 429', (await s.post('/api/login/teacher', { password: PASSWORD })).status === 429);
  } finally { await s.stop(); }

  const s2 = await startServer({ port: 3988 });
  try {
    const info = await s2.get('/api/info');
    check('[1] TEACHER_PASSWORD 없음 → 교사 로그인 꺼짐 표시', info.json?.teacherLogin === false);
    check('[1] TEACHER_PASSWORD 없음 → 교사 입장 503', (await s2.post('/api/login/teacher', { password: '' })).status === 503);
    check('[1] TEACHER_PASSWORD 없음 → 시작 로그 경고', /TEACHER_PASSWORD 가 없어/.test(s2.output()));
  } finally { await s2.stop(); }
}

async function stage2() {
  const { spots } = await import(pathToFileURL(join(REPO, 'config', 'spots.js')).href);
  const s = await startServer({ port: 3989, password: PASSWORD });
  try {
    for (const [file, type] of [['/map3d.js', 'text/javascript'], ['/vendor/three/three.module.min.js', 'text/javascript'], ['/flag-kr.svg', 'image/svg+xml'], ['/flag-jp.svg', 'image/svg+xml']]) {
      const r = await s.get(file);
      check(`[2] 정적 파일 ${file} (인터넷 없이)`, r.status === 200 && r.type?.startsWith(type), `${r.status} ${r.type}`);
    }
    const T = (await s.post('/api/login/student', { id: '1-7' })).json.token;
    check('[2] 토큰 없이 장소 조회 → 401', (await s.get('/api/spots')).status === 401);
    const sp = await s.get('/api/spots', T);
    const list = sp.json?.spots ?? [];
    check('[2] 장소 5곳 · 두 해설 · 출처 카드 · 지도 좌표', sp.status === 200 && list.length === 5
      && list.every((x) => x.kr?.sources?.length && x.jp?.sources?.length && x.fact?.source?.url && Number.isFinite(x.map?.x)), JSON.stringify(list.map((x) => x.id)));
    check('[2] 미션 정답은 학생에게 안 보냄', list.length && list.every((x) => x.mission?.choices?.length >= 3 && !('answer' in x.mission)));
    check('[2] 일본 측: 정부 원문 한 문장 + 출처', list.every((x) => x.jp.original?.ja && x.jp.original.source?.url));
    check('[2] 출처 없는 "약 1,300명 사망" 수치 없음', !/1,?300/.test(JSON.stringify(sp.json)));
    check('[2] 360° 실제 현장 링크(키 없음)', /^https:\/\/www\.google\.com\/maps\/@\?api=1&map_action=pano/.test(sp.json?.links?.pano ?? '') && !/key=/.test(sp.json.links.pano));

    const id = spots[0].id;
    const answer = spots[0].mission.answer;
    const wrongChoice = (answer + 1) % spots[0].mission.choices.length;
    check('[2] 없는 장소 → 400', (await s.post('/api/spot/view', { spot: 99, side: 'kr' }, T)).status === 400);
    check('[2] 해설 side 잘못 → 400', (await s.post('/api/spot/view', { spot: id, side: 'cn' }, T)).status === 400);
    const early = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 조건 미충족 조사 완료 → 409 + 남은 일 4개', early.status === 409 && early.json?.missing?.length === 4, JSON.stringify(early.json));

    const kr = await s.post('/api/spot/view', { spot: id, side: 'kr' }, T);
    check('[2] 한국 측 해설 열람 저장', kr.status === 200 && kr.json.spot.kr === true && kr.json.spot.jp === false);
    const w = await s.post('/api/spot/mission', { spot: id, choice: wrongChoice }, T);
    check('[2] 미션 오답 → correct:false + 힌트', w.status === 200 && w.json.correct === false && w.json.hint);
    check('[2] 미션 보기 번호 범위 밖 → 400', (await s.post('/api/spot/mission', { spot: id, choice: 9 }, T)).status === 400);
    const pii = await s.post('/api/spot/note', { spot: id, text: '제 번호는 010-1234-5678 이에요' }, T);
    check('[2] 수첩에 연락처 → 422 저장 안 함', pii.status === 422);
    const fam = await s.post('/api/spot/note', { spot: id, text: '우리 할아버지가 징용으로 끌려가셨어요' }, T);
    check('[2] 수첩에 가족 피해사 → 422 (선생님께 직접)', fam.status === 422 && fam.json?.error?.includes('선생님'));
    const half = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 일부만 → 409 (일본 측 해설·미션·수첩)', half.status === 409 && half.json.missing.length === 3, JSON.stringify(half.json));

    await s.post('/api/spot/view', { spot: id, side: 'jp' }, T);
    const r = await s.post('/api/spot/mission', { spot: id, choice: answer }, T);
    check('[2] 미션 정답 → correct:true', r.json?.correct === true && r.json.spot.mission.correct === true);
    const n = await s.post('/api/spot/note', { spot: id, text: '두 해설은 같은 부두를 보고도 강조하는 시기가 달랐다.' }, T);
    check('[2] 수첩 저장', n.status === 200 && n.json.saved && n.json.spot.note.includes('부두') && n.json.spot.noteAt);
    const done = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 조건 충족 → 조사 완료 1/5', done.status === 200 && done.json.spot.done === true && done.json.me.done === 1 && done.json.me.total === 5);
    check('[2] 보고서는 5곳 완료 전 잠김 → 423', (await s.post('/api/report', {}, T)).status === 423);

    const T2 = (await s.post('/api/login/student', { id: '1-7' })).json.token;
    const back = await s.get('/api/spots', T2);
    check('[2] 다시 입장해도 진행 유지', back.json?.progress?.[id]?.done === true && back.json.me.done === 1);
  } finally { await s.stop(); }
}

const stages = { unit: unitTests, 1: stage1, 2: stage2 };
try {
  for (const fn of Object.values(stages)) await fn();
} catch (err) {
  check('테스트 실행 중 예외 없음', false, err.stack);
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 통과`);
process.exit(failed.length ? 1 : 0);
