// 사용법: npm test   (또는 node test/api.mjs)
// 서버를 데모 모드(LLM 키 없음)·임시 저장 폴더로 띄워 API와 안전 규칙을 확인하고 종료합니다.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

// cwd·DATA_DIR 를 임시 폴더로 → 실제 .env·data 를 건드리지 않음. seed: { 'progress.json': {...} } 처럼 미리 넣을 기록
async function startServer({ port, password, seed, env: extra }) {
  const dir = mkdtempSync(join(tmpdir(), 'hashima-test-'));
  if (seed) {
    mkdirSync(join(dir, 'data'), { recursive: true });
    for (const [name, value] of Object.entries(seed)) writeFileSync(join(dir, 'data', name), JSON.stringify(value));
  }
  // OPENING_VIDEO 는 기본으로 없는 경로 → 저장소에 로컬 영상(media/)이 있어도 테스트 결과가 같음
  const env = { ...process.env, PORT: String(port), DATA_DIR: join(dir, 'data'), TEACHER_PASSWORD: password ?? '',
    OPENING_VIDEO: join(dir, 'no-opening.mp4'), ...(typeof extra === 'function' ? extra(dir) : extra) };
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
    base,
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
  const out3 = checkOutput('The story says about 1,300 people died on the island.', config);
  check('[안전] AI 출력: 출처 없는 "약 1,300명" 수치 → 교체', out3.blocked && out3.flags.includes('미확인 수치 출력 차단'));

  // 화면에 "false" 글자가 찍히던 버그: 조건부 자식(false·null·'')은 fill()/kids() 가 걸러야 함
  const { kids } = await import(pathToFileURL(join(REPO, 'public', 'common.js')).href);
  check('[화면] 조건부 자식 false·null·빈 글자는 그리지 않음', kids('a', false, null, undefined, '', [false, 'b']).join() === 'a,b');

  // ⚖️ 인권 기준: 장소·보고서 선택지가 가리키는 조항이 모두 있고, 해설 문구에 판정 문장이 없음
  const { STANDARDS, REPORT_OPTIONS, SUMMARY_NOTE, findArticle } = await import(pathToFileURL(join(REPO, 'config', 'standards.js')).href);
  const { spots } = await import(pathToFileURL(join(REPO, 'config', 'spots.js')).href);
  const { isRightsQuestion, isRightsVerdict } = await import(pathToFileURL(join(REPO, 'lib', 'guide.js')).href);
  const bad = [...spots.flatMap((s) => (s.rights ?? []).map((id) => [`${s.id}`, id])), ...REPORT_OPTIONS.flatMap((o) => o.articles.map((id) => [o.id, id]))]
    .filter(([, id]) => !findArticle(id));
  check('[기준] 장소마다 기준 조항·확인 질문이 있고, 가리키는 조항이 모두 있음', bad.length === 0 && spots.every((s) => s.rights?.length && s.rightsQuestion), JSON.stringify(bad));
  check('[기준] 두 기준 모두 출처 링크·당시/오늘 구분', Object.values(STANDARDS).every((x) => x.sources.length && x.sources.every((u) => /^https:\/\//.test(u.url)) && x.era)
    && STANDARDS.ilo.era !== STANDARDS.udhr.era);
  check('[기준] 선언 조항은 한·일 문장이 모두 있음', STANDARDS.udhr.articles.every((a) => a.ko && a.ja && a.jaLabel));
  const verdictText = [SUMMARY_NOTE, STANDARDS.udhr.note, ...spots.map((s) => s.rightsQuestion)].join('\n');
  check('[기준] 확인 질문·해설 문구에 판정 문장(위반했다·침해했다·책임이 있다) 없음', !/위반했|침해했|책임이 있다/.test(verdictText));
  check('[기준] 인권 기준 질문 알아봄 / 1965년 협정 조항 질문은 아님', isRightsQuestion('ILO 협약 몇 조와 관련 있나요?') && isRightsQuestion('이 장소와 관련된 기준은?')
    && !isRightsQuestion('1965년 협정 제2조는 뭐예요?') && isRightsVerdict('ILO 협약을 어겼나요?') && !isRightsVerdict('강제 동원은 어떻게 설명하나요?'));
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

    for (const bad of ['', '   ', '가', 'ABCDEFGHIJK', '<b>x</b>', 'a&b', '"q"', "it's", 'G5', 'g12']) {
      const r = await s.post('/api/login/student', { nickname: bad });
      check(`[1] 별명 "${bad}" → 400`, r.status === 400 && r.json?.error, `${r.status} ${r.json?.error}`);
    }
    for (const bad of ['G0', 'G21', '']) {
      const r = await s.post('/api/login/student', { id: bad });
      check(`[1] 모둠 "${bad}" → 400`, r.status === 400, `${r.status}`);
    }
    // 객체가 원래 가진 이름이 별명(저장소 키)이 되면 상속 속성을 읽어 '이어 하기'가 되고 서버 Object.prototype 이 오염되던 버그
    for (const bad of ['__proto__', 'toString', 'valueOf', 'VALUEOF']) {
      const r = await s.post('/api/login/student', { nickname: bad });
      check(`[1] 별명 "${bad}"(객체 기본 이름) → 400`, r.status === 400 && r.json?.error?.startsWith('이 별명은 쓸 수 없어요.') && !r.json.token, `${r.status} ${JSON.stringify(r.json)}`);
    }
    check('[1] 모둠 칸(id)으로 __proto__ → 400', (await s.post('/api/login/student', { id: '__proto__' })).status === 400);
    const one = await s.post('/api/login/student', { nickname: '가' });
    check('[1] 1자 별명 → 짧은 안내', one.json?.error === '별명은 2자 이상으로 써 주세요.', one.json?.error);
    const a = await s.post('/api/login/student', { nickname: '  달빛   탐정 ' });
    check('[1] 별명 입장(앞뒤 공백 제거·가운데 공백 하나로) → 달빛 탐정', a.status === 200 && a.json.id === '달빛 탐정' && a.json.kind === 'nick' && a.json.resumed === false && a.json.token, JSON.stringify(a.json));
    const old = await s.post('/api/login/student', { id: ' ２-１５ ' });
    check('[1] 예전 번호 형식 기록(2-15)도 그대로 입장(전각 숫자·공백 정리)', old.status === 200 && old.json.id === '2-15', JSON.stringify(old.json));
    const g = await s.post('/api/login/student', { id: 'g3' });
    check('[1] 모둠 입장 g3 → G3', g.status === 200 && g.json.id === 'G3' && g.json.kind === 'group');

    const T = a.json.token;
    check('[1] 토큰 없이 임무 조회 → 401', (await s.get('/api/mission')).status === 401);
    check('[1] 위조 토큰 → 401', (await s.get('/api/mission', `${T.split('.')[0]}.xxxx`)).status === 401);
    const m = await s.get('/api/mission', T);
    check('[1] 임무 지령서 내용 · 안전 정규식/AI 원칙은 학생에게 안 보냄', m.status === 200 && m.json.mission?.briefing?.rules?.length >= 3 && !('safety' in m.json) && !('principles' in m.json) && m.json.me?.id === '달빛 탐정');
    const noVideo = await s.get('/media/opening.mp4');
    check('[1] 오프닝 영상 파일 없음 → opening:false · 영상 404 (조사는 바로 시작)', m.json.opening === false && noVideo.status === 404, `${m.json.opening} ${noVideo.status}`);
    const brief = m.json.mission?.briefing ?? {};
    const cmp = brief.background?.compare;
    const rowText = (lang) => cmp?.rows?.find((r) => r.lang === lang)?.text || '';
    check('[1] 배경 팝업 표현 비교: 영어 원문 "forced to work" · 일본어 働かされた · 한국어 강제로 노역',
      rowText('en').includes('brought against their will and forced to work under harsh conditions') && rowText('ja').includes('働かされた') && rowText('ko').includes('강제로 노역'),
      JSON.stringify(cmp?.rows?.map((r) => r.lang)));
    const rowOf = (lang) => cmp?.rows?.find((r) => r.lang === lang) ?? {};
    check('[1] 표현 비교: 영어·일본어 줄에 우리말 뜻(다투는 표현은 옮기지 않고 그대로) · 영어 낱말 도움',
      rowOf('en').meaning?.includes('forced to work') && /[가-힣]/.test(rowOf('en').meaning) && rowOf('en').words?.length >= 3
        && rowOf('ja').meaning?.includes('働かされた') && /[가-힣]/.test(rowOf('ja').meaning) && !rowOf('ko').meaning,
      JSON.stringify([rowOf('en').meaning, rowOf('ja').meaning]));
    check('[1] 조사 전에: 표현 비교·증언/개인정보 안내 카드 없음(비교는 배경 팝업으로)',
      !('compare' in brief) && !('care' in brief) && !('privacy' in brief) && !('lead' in brief), Object.keys(brief).join(','));
    check('[1] 왜 파견되었나요?: 한 줄 요약 · 짧은 문단 · 내가 할 일 번호 목록',
      brief.why?.summary?.includes('**') && brief.why.paragraphs?.length >= 2 && brief.why.todo?.length >= 2, JSON.stringify(brief.why));
    const steps = brief.background?.steps ?? [];
    const stepText = steps.map((x) => x.text).join(' ');
    check('[1] 배경 팝업 3단계: 2015년 등재 결정(독일 본) · 일본 정부 대표 발언 · 약속한 후속조치(희생자를 기억하는 정보센터 설치 등)',
      steps.length === 3 && stepText.includes('독일 본') && stepText.includes('사토 구니') && stepText.includes('희생자를 기억하는 정보센터 설치 등'), stepText);
    check('[1] 배경 팝업: 단계마다 출처 링크', steps.every((x) => x.sources?.length && x.sources.every((y) => /^https:\/\//.test(y.url) && y.org)));
    check('[1] 처음 입장: 배경 팝업 본 적 없음', m.json.me?.backgroundSeen === false, JSON.stringify(m.json.me));
    const page = (await s.get('/student.html')).text;
    check('[1] 학생 화면: 📌 배경 다시 보기 버튼·배경 팝업 있음, 삭제한 카드 없음',
      page.includes('id="bg-open"') && page.includes('id="bg-dialog"') && !page.includes('brief-privacy') && !page.includes('brief-care') && !page.includes('같은 발언, 세 가지 표현'));
    check('[1] 지령서: 초안(draft) 표시 없음', !('draft' in (m.json.mission || {})) && !JSON.stringify(m.json).includes('확정 전 초안'));
    const KANA = /[\u3040-\u30ff\u4e00-\u9fff]/;
    check('[1] 지령서: 다섯 장소 이름은 한국어로만(지도와 같은 데이터)', m.json.route?.length === 5 && m.json.route.every((p) => p.ko && !KANA.test(p.ko) && !('ja' in p)), JSON.stringify(m.json.route));
    check('[1] 화면 부제에 일본어 없음(섬 이름 하시마(端島)만)', !KANA.test(m.json.mission?.subtitle ?? '') && /하시마\(端島\)/.test(m.json.mission?.title ?? ''));

    const st = await s.post('/api/start', {}, T);
    check('[1] 현지 방문 조사 시작 → startedAt 저장', st.status === 200 && st.json.startedAt);
    check('[1] 배경 팝업 본 표시: 토큰 없음 → 401', (await s.post('/api/seen', { key: 'spot1' })).status === 401);
    for (const key of ['x', '__proto__', 'toString', '', 'background']) {
      check(`[1] 배경 팝업 본 표시: 없는 안내 "${key}" → 400`, (await s.post('/api/seen', { key }, T)).status === 400);
    }
    const seen = await s.post('/api/seen', { key: 'spot1' }, T);
    check('[1] ① 돌핀 부두에서 배경 팝업 닫음 → backgroundSeen 저장', seen.status === 200 && seen.json?.backgroundSeen === true && ({}).spot1 === undefined, JSON.stringify(seen.json));
    check('[1] 처음 입장 → 4자리 재입장 번호', /^\d{4}$/.test(a.json?.code ?? '') && a.json.newCode === true, JSON.stringify(a.json));
    const noCode = await s.post('/api/login/student', { nickname: '달빛 탐정' });
    check('[1] 같은 별명 + 번호 없음 → 403 needCode (남의 기록을 이어받지 못함)', noCode.status === 403 && noCode.json?.needCode === true && !noCode.json.token);
    const wrongCode = await s.post('/api/login/student', { nickname: '달빛 탐정', code: a.json.code === '0000' ? '1111' : '0000' });
    check('[1] 같은 별명 + 틀린 번호 → 403', wrongCode.status === 403 && !wrongCode.json?.token);
    const again = await s.post('/api/login/student', { nickname: '달빛 탐정', code: a.json.code });
    check('[1] 같은 별명 + 맞는 번호 → 이어 하기(resumed), 새 번호 없음', again.status === 200 && again.json.resumed === true && again.json.id === '달빛 탐정' && !again.json.code);
    const me = await s.get('/api/me', again.json.token);
    check('[1] 이어 하기: 시작 시각 유지', me.json?.startedAt === st.json.startedAt);
    const m2 = await s.get('/api/mission', again.json.token);
    check('[1] 이어 하기: 배경 팝업 본 표시 유지(다시 자동으로 안 뜸)', m2.json?.me?.backgroundSeen === true && me.json?.backgroundSeen === true, JSON.stringify(m2.json?.me));
    const fox = await s.post('/api/login/student', { nickname: 'Moon Fox' });
    const fox2 = await s.post('/api/login/student', { nickname: 'MOON fox', code: fox.json?.code });
    check('[1] 영문 별명은 대소문자가 달라도 같은 기록으로 이어 하기', fox.json?.resumed === false && fox2.json?.resumed === true && fox2.json.id === 'Moon Fox', JSON.stringify(fox2.json));

    const wrong = await s.post('/api/login/teacher', { password: 'nope' });
    check('[1] 교사 비밀번호 틀림 → 401', wrong.status === 401);
    const t = await s.post('/api/login/teacher', { password: PASSWORD });
    check('[1] 교사 입장 → 토큰', t.status === 200 && t.json.token);
    check('[1] 학생 토큰으로 교사 API → 401', (await s.get('/api/teacher/students', T)).status === 401);
    const list = await s.get('/api/teacher/students', t.json.token);
    const ids = list.json?.students?.map((x) => x.id) ?? [];
    const sorted = [...ids].sort((x, y) => x.localeCompare(y, 'ko', { numeric: true }));
    check('[1] 교사: 특별보고관 목록은 별명·모둠·예전 번호 그대로, 가나다순(실명 없음)', list.status === 200 && ids.length === 4
      && ['달빛 탐정', 'Moon Fox', 'G3', '2-15'].every((x) => ids.includes(x)) && ids.join() === sorted.join() && Array.isArray(list.json.lan), JSON.stringify(ids));
    check('[1] 교사 토큰으로 학생 API → 401', (await s.get('/api/mission', t.json.token)).status === 401);
    const protoIds = ['__proto__', 'toString', 'constructor', 'hasOwnProperty'];
    const protoReport = await Promise.all(protoIds.map((x) => s.get(`/api/teacher/report?id=${encodeURIComponent(x)}`, t.json.token)));
    const protoReturn = await Promise.all(protoIds.map((x) => s.post('/api/teacher/return', { id: x }, t.json.token)));
    check('[1] 교사 상세·돌려주기: __proto__·toString 같은 id → 404', [...protoReport, ...protoReturn].every((r) => r.status === 404),
      [...protoReport, ...protoReturn].map((r) => r.status).join());
    const view = await s.post('/api/spot/view', { spot: 1, side: 'kr' }, T);
    check('[1] 거부된 별명 시도 뒤에도 정상 학생 장소 조사 200 · 테스트 쪽 Object.prototype 깨끗',
      view.status === 200 && view.json?.spot?.kr === true && ({}).lastSeen === undefined, `${view.status} ${view.text?.slice(0, 120)}`);

    for (let i = 0; i < 5; i++) await s.post('/api/login/teacher', { password: 'nope' });
    check('[1] 교사 비밀번호 연속 실패 → 429', (await s.post('/api/login/teacher', { password: PASSWORD })).status === 429);
  } finally { await s.stop(); }

  // 오프닝 영상 있음(1000바이트 가짜 파일): 스트리밍 · video/mp4 · 바이트 범위 요청
  const VIDEO = '0123456789'.repeat(100);
  const s2 = await startServer({ port: 3988, env: (dir) => { writeFileSync(join(dir, 'op.mp4'), VIDEO); return { OPENING_VIDEO: join(dir, 'op.mp4') }; } });
  try {
    const info = await s2.get('/api/info');
    check('[1] TEACHER_PASSWORD 없음 → 교사 로그인 꺼짐 표시', info.json?.teacherLogin === false);
    check('[1] TEACHER_PASSWORD 없음 → 교사 입장 503', (await s2.post('/api/login/teacher', { password: '' })).status === 503);
    check('[1] TEACHER_PASSWORD 없음 → 시작 로그 경고', /TEACHER_PASSWORD 가 없어/.test(s2.output()));

    const vt = (await s2.post('/api/login/student', { id: '1-7' })).json?.token;
    check('[1] 오프닝 영상 파일 있음 → opening:true', (await s2.get('/api/mission', vt)).json?.opening === true);
    const v = (range, method = 'GET') => fetch(`${s2.base}/media/opening.mp4`, { method, headers: range ? { Range: range } : {} });
    const full = await v();
    const fullBody = await full.text();
    check('[1] 오프닝 영상 전체 → 200 · video/mp4 · Accept-Ranges · 길이', full.status === 200 && full.headers.get('content-type') === 'video/mp4'
      && full.headers.get('accept-ranges') === 'bytes' && full.headers.get('content-length') === '1000' && fullBody === VIDEO,
      `${full.status} ${full.headers.get('content-type')} ${full.headers.get('content-length')}`);
    const part = await v('bytes=10-19');
    const partBody = await part.text();
    check('[1] 오프닝 영상 범위 bytes=10-19 → 206 · Content-Range · 그 10바이트', part.status === 206
      && part.headers.get('content-range') === 'bytes 10-19/1000' && part.headers.get('content-length') === '10' && partBody === '0123456789',
      `${part.status} ${part.headers.get('content-range')} ${partBody}`);
    const open = await v('bytes=990-');
    const suffix = await v('bytes=-5');
    check('[1] 오프닝 영상 범위 bytes=990- · bytes=-5 → 206', open.status === 206 && open.headers.get('content-range') === 'bytes 990-999/1000'
      && (await open.text()) === '0123456789' && suffix.status === 206 && suffix.headers.get('content-range') === 'bytes 995-999/1000' && (await suffix.text()) === '56789');
    const bad = await v('bytes=5000-');
    await bad.text();
    const head = await v(undefined, 'HEAD');
    check('[1] 오프닝 영상 범위 밖 → 416 · HEAD → 200 길이만', bad.status === 416 && bad.headers.get('content-range') === 'bytes */1000'
      && head.status === 200 && head.headers.get('content-length') === '1000', `${bad.status} ${head.status}`);
  } finally { await s2.stop(); }
}

async function stage2() {
  const { spots } = await import(pathToFileURL(join(REPO, 'config', 'spots.js')).href);
  // 순서 잠금 전에 ③만 먼저 완료한 예전 기록(지우지 않고 그대로 이어져야 함)
  const legacy = { '2-15': { id: '2-15', kind: 'student', createdAt: '2026-12-18T10:00:00.000Z', lastSeen: '2026-12-18T10:30:00.000Z', flags: [],
    spots: { 3: { kr: true, jp: true, note: '예전 기록', noteAt: '2026-12-18T10:20:00.000Z', done: true, doneAt: '2026-12-18T10:21:00.000Z' } } } };
  // 보고서 5번(やさしい日本語)이 있던 때 제출한 옛 보고서 — 교사 화면·전시실에서 그대로 보여야 함
  const oldFields = { facts: '예전 사실', divideTag: '해석', divide: '예전 설명', judge: '예전 판단', recommend: '예전 권고', yasashii: '端島には 炭坑が ありました。', reflect: '' };
  const oldReport = { '2-15': { id: '2-15', status: 'submitted', createdAt: '2026-12-18T10:40:00.000Z', updatedAt: '2026-12-18T10:50:00.000Z', submittedAt: '2026-12-18T10:50:00.000Z',
    fields: oldFields } };
  // 5곳을 마친 예전 학생 둘: 옛 칸이 든 초안(2-16) / 옛 칸이 든 제출본(2-17) — 고쳐 저장해도 옛 값은 남아야 함
  const allDone = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, { kr: true, jp: true, asks: 1, note: '예전 수첩', done: true, doneAt: '2026-12-18T10:30:00.000Z' }]));
  for (const [id, status] of [['2-16', 'draft'], ['2-17', 'submitted']]) {
    legacy[id] = { id, kind: 'student', createdAt: '2026-12-18T10:00:00.000Z', lastSeen: '2026-12-18T10:30:00.000Z', flags: [], spots: structuredClone(allDone) };
    oldReport[id] = { id, status, createdAt: '2026-12-18T10:40:00.000Z', updatedAt: '2026-12-18T10:50:00.000Z',
      submittedAt: status === 'submitted' ? '2026-12-18T10:50:00.000Z' : null, fields: { ...oldFields } };
  }
  const s = await startServer({ port: 3989, password: PASSWORD, seed: { 'progress.json': legacy, 'reports.json': oldReport } });
  try {
    for (const [file, type] of [['/map3d.js', 'text/javascript'], ['/vendor/three/three.module.min.js', 'text/javascript'], ['/flag-kr.svg', 'image/svg+xml'], ['/flag-jp.svg', 'image/svg+xml']]) {
      const r = await s.get(file);
      check(`[2] 정적 파일 ${file} (인터넷 없이)`, r.status === 200 && r.type?.startsWith(type), `${r.status} ${r.type}`);
    }
    const T1 = (await s.post('/api/login/student', { id: '1-7' })).json;
    const T = T1.token;
    const T1code = T1.code;
    check('[2] 토큰 없이 장소 조회 → 401', (await s.get('/api/spots')).status === 401);
    const sp = await s.get('/api/spots', T);
    const list = sp.json?.spots ?? [];
    check('[2] 장소 5곳 · 두 해설 · 출처 카드 · 지도 좌표', sp.status === 200 && list.length === 5
      && list.every((x) => x.kr?.sources?.length && x.jp?.sources?.length && x.fact?.source?.url && Number.isFinite(x.map?.x)), JSON.stringify(list.map((x) => x.id)));
    check('[2] 일본어 읽기 미션 없음(문화·역사 수업)', list.length && list.every((x) => !('mission' in x)) && !('mission' in spots[0]));
    check('[2] 화면용 장소 이름은 한국어(ko·about), 일본어 표기는 데이터로만', list.every((x) => x.ko && x.about && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(x.ko + x.about)));
    check('[2] 일본 측: 정부 원문 한 문장 + 출처', list.every((x) => x.jp.original?.ja && x.jp.original.source?.url));
    // 기본 해설(lead)에도 출처: 모든 장소·양측 lead 에 leadSources 가 있고, 그 url 은 그 장소의 같은 측 카드나 공통 확인 사실·쟁점 상자 출처에 있어야 함
    const badLead = list.flatMap((x) => ['kr', 'jp'].flatMap((side) => {
      const d = x[side];
      const urls = new Set([x.fact?.source?.url, d.original?.source?.url, ...(d.sources ?? []).map((c) => c.url), ...(x.contextSources ?? []).map((c) => c.url)].filter(Boolean));
      const ls = d.leadSources ?? [];
      if (!d.lead || !ls.length) return [`${x.id}${side}: 출처 없음`];
      return ls.filter((c) => !c.url || !urls.has(c.url) || !c.org || !c.title).map((c) => `${x.id}${side}: ${c.url}`);
    }));
    check('[2] 기본 해설마다 출처(leadSources) — 그 장소의 같은 측 카드·공통 사실 url', list.length === 5 && !badLead.length, badLead.join(', '));
    check('[2] 해설 출처 표기는 한국어(기관·자료명에 일본 가나 없음)', list.every((x) => ['kr', 'jp'].every((side) => (x[side].leadSources ?? [])
      .every((c) => !/[\u3040-\u30ff]/.test(c.org + c.title)))));
    check('[2] 출처 없는 "약 1,300명 사망" 수치 없음', !/1,?300/.test(JSON.stringify(sp.json)));
    // f2b: '이 지점의 쟁점' 상자(context + 출처)와 한 문장 말풍선(bubble)
    const mission = (await import(pathToFileURL(join(REPO, 'config', 'mission.js')).href)).default;
    const bgUrls = JSON.stringify(mission.mission.briefing.background).match(/https?:\/\/[^"]+/g) ?? [];
    const badCtx = list.flatMap((x) => {
      const urls = new Set([x.fact?.source?.url, ...['kr', 'jp'].flatMap((side) => [x[side].original?.source?.url,
        ...(x[side].sources ?? []).map((c) => c.url), ...(x[side].leadSources ?? []).map((c) => c.url)]), ...bgUrls].filter(Boolean));
      const cs = x.contextSources ?? [];
      if (!x.context || !cs.length) return [`${x.id}: 쟁점·출처 없음`];
      const bad = cs.filter((c) => !urls.has(c.url) || !c.org || !c.title || /[\u3040-\u30ff]/.test(c.org + c.title)).map((c) => `${x.id}: ${c.url}`);
      const sentences = x.context.split(/(?<=[.?!])\s+/).filter(Boolean).length;
      return sentences > 2 ? [...bad, `${x.id}: ${sentences}문장`] : bad;
    });
    check('[2] 장소마다 \'이 지점의 쟁점\'(1~2문장) + 출처(그 장소 카드·배경 팝업 출처 url)', list.length === 5 && !badCtx.length, badCtx.join(', '));
    check('[2] ① 쟁점은 사용자 문장 그대로', list[0]?.context === '2015년 세계유산 등재 때 일본 대표는 \'본인 의사에 반해 동원되어 일하게 되었다\'고 발언했어요. 두 정부는 이 발언을 다르게 해석해요.');
    const bub = list.flatMap((x) => ['kr', 'jp'].map((side) => ({ id: x.id, side, t: x[side].bubble ?? '' })));
    check('[2] 말풍선은 한 문장(40~80자, 마침표로 끝)', bub.every((b) => b.t.length >= 40 && b.t.length <= 80 && /다\.$/.test(b.t) && b.t.split(/(?<=\.)\s+/).length === 1),
      bub.map((b) => `${b.id}${b.side}:${b.t.length}`).join(' '));
    check('[2] 말풍선 길이 양쪽 균형(차이 20자 이하)', list.every((x) => Math.abs((x.kr.bubble ?? '').length - (x.jp.bubble ?? '').length) <= 20));
    check('[2] 말풍선 주어가 각 정부·기관', list.every((x) => /^한국 (정부|대법원)/.test(x.kr.bubble) && /^일본 정부/.test(x.jp.bubble)));
    // 지시어 회귀: 앞에서 소개하지 않은 대상을 가리키는 말(인용·원문·번역 제외, ①의 쟁점 두 번째 문장은 첫 문장이 소개)
    const DEICTIC = [/(?<![가-힣])이 발언/, /(?<![가-힣])이 결정/, /그때/, /해당 조치/, /위 내용/, /(?<![가-힣])이 탄광/, /(?<![가-힣])이 유산/, /그 정책/, /같은 발언/, /그동안의/,
      /약속한 (?!정보센터 설치 등|'희생자를 기억하는 조치')/, /(?<!(?:정보센터 설치 등|등재 결정에 따른 일본의) '?)후속조치(?!는 2015년)/, /(?<!일본 )대표 발언/];
    const unquote = (t = '') => t.replace(/["“][^"”]*["”]/g, '');
    const deictic = list.flatMap((x) => {
      const fields = { issue: x.issue, question: x.question, fact: x.fact?.text, context: x.context?.split(/(?<=\.)\s+/)[0],
        krLead: x.kr.lead, jpLead: x.jp.lead, krBubble: x.kr.bubble, jpBubble: x.jp.bubble,
        ...Object.fromEntries(['kr', 'jp'].flatMap((side) => (x[side].sources ?? []).map((c, i) => [`${side}Card${i}`, c.summary]))) };
      return Object.entries(fields).flatMap(([k, v]) => DEICTIC.filter((re) => re.test(unquote(v))).map((re) => `${x.id}.${k} ${re.source}`));
    });
    check('[2] 맥락 없는 지시어(이 발언·그때·약속한 후속조치 등) 없음', !deictic.length, deictic.join(', '));
    // 정보센터가 없다는 뜻으로 읽히지 않게: '정보센터'와 '찾아볼 수 없/불이행/보이지 않'이 한 문장에 함께 나오지 않음
    const centreMix = list.flatMap((x) => ['kr', 'jp'].flatMap((side) => [x[side].lead, x[side].bubble, ...(x[side].sources ?? []).map((c) => c.summary)]
      .flatMap((t) => (t ?? '').split(/(?<=[.다])\s+/)).filter((s) => /정보센터/.test(s) && /찾아볼 수 없|불이행|보이지 않/.test(s)).map((s) => `${x.id}${side}: ${s}`)));
    check('[2] 정보센터 약속과 \'미흡\' 주장은 다른 문장(센터 미설치로 읽히지 않음)', !centreMix.length, centreMix.join(' | '));
    check('[2] 360° 실제 현장 링크(키 없음)', /^https:\/\/www\.google\.com\/maps\/@\?api=1&map_action=pano/.test(sp.json?.links?.pano ?? '') && !/key=/.test(sp.json.links.pano));

    const id = spots[0].id;
    check('[2] 없는 장소 → 400', (await s.post('/api/spot/view', { spot: 99, side: 'kr' }, T)).status === 400);
    check('[2] 해설 side 잘못 → 400', (await s.post('/api/spot/view', { spot: id, side: 'cn' }, T)).status === 400);
    check('[2] 미션 API 없음 → 404', (await s.post('/api/spot/mission', { spot: id, choice: 0 }, T)).status === 404);

    // 장소 순서 잠금: 새 특별보고관은 ①을 마치기 전에 ②~⑤를 열거나 기록할 수 없음(화면을 거치지 않은 요청도)
    const skip = [];
    for (const sid of [2, 3, 5]) {
      const r = await s.post('/api/spot/view', { spot: sid, side: 'kr' }, T);
      if (r.status !== 409 || r.json?.locked !== true || r.json?.next !== id || !r.json?.error?.includes('①부터 차례로')) skip.push(`view ${sid}:${r.status}`);
    }
    for (const [path, body] of [['/api/spot/note', { spot: 3, text: '③부터 써 봐요' }], ['/api/spot/ask', { spot: 3, side: 'kr', question: '강제 동원은 어떻게 설명하나요?' }],
      ['/api/spot/complete', { spot: 3 }]]) {
      const r = await s.post(path, body, T);
      if (r.status !== 409 || r.json?.locked !== true) skip.push(`${path} 3:${r.status}`);
    }
    check('[2] 순서 잠금: ① 전에 ②·③·⑤ 보기, ③ 수첩·질문·완료 → 409', !skip.length, skip.join(', '));
    const untouched = (await s.get('/api/spots', T)).json?.progress ?? {};
    check('[2] 순서 잠금: 막힌 요청은 기록에 남지 않음', [2, 3, 5].every((sid) => !untouched[sid]), JSON.stringify(untouched));

    const early = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 조건 미충족 조사 완료 → 409 + 남은 일 4개(두 해설·질문·수첩)', early.status === 409 && early.json?.missing?.length === 4
      && early.json.missing.includes('AI 가이드에게 질문 1개 이상'), JSON.stringify(early.json));

    const kr = await s.post('/api/spot/view', { spot: id, side: 'kr' }, T);
    check('[2] 한국 측 해설 열람 저장', kr.status === 200 && kr.json.spot.kr === true && kr.json.spot.jp === false);
    const pii = await s.post('/api/spot/note', { spot: id, text: '제 번호는 010-1234-5678 이에요' }, T);
    check('[2] 수첩에 연락처 → 422 저장 안 함', pii.status === 422);
    const fam = await s.post('/api/spot/note', { spot: id, text: '우리 할아버지가 징용으로 끌려가셨어요' }, T);
    check('[2] 수첩에 가족 피해사 → 422 (선생님께 직접)', fam.status === 422 && fam.json?.error?.includes('선생님'));
    const half = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 일부만 → 409 (일본 측 해설·질문·수첩)', half.status === 409 && half.json.missing.length === 3, JSON.stringify(half.json));

    await s.post('/api/spot/view', { spot: id, side: 'jp' }, T);
    const n = await s.post('/api/spot/note', { spot: id, text: '두 해설은 같은 부두를 보고도 강조하는 시기가 달랐다.' }, T);
    check('[2] 수첩 저장', n.status === 200 && n.json.saved && n.json.spot.note.includes('부두') && n.json.spot.noteAt);
    const noAsk = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 질문 없이 조사 완료 → 409 + 이유(AI 가이드에게 질문 1개 이상)', noAsk.status === 409 && noAsk.json?.missing?.join() === 'AI 가이드에게 질문 1개 이상'
      && noAsk.json.error.includes('질문'), JSON.stringify(noAsk.json));
    const blockedAsk = await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '제 번호 010-1234-5678 로 알려 주세요' }, T);
    const stillNo = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 안전 필터에 막힌 질문(422)은 질문으로 세지 않음', blockedAsk.status === 422 && stillNo.status === 409 && !stillNo.json?.spot, JSON.stringify(stillNo.json));
    const asked = await s.post('/api/spot/ask', { spot: id, side: 'jp', question: '강제 동원은 어떻게 설명하나요?' }, T);
    check('[2] 데모 답변 질문은 셈(spot.asks 1)', asked.status === 200 && asked.json.mock === true && asked.json.spot.asks === 1, JSON.stringify(asked.json?.spot));
    const done = await s.post('/api/spot/complete', { spot: id }, T);
    check('[2] 조건 충족 → 조사 완료 1/5', done.status === 200 && done.json.spot.done === true && done.json.me.done === 1 && done.json.me.total === 5);
    check('[2] 보고서는 5곳 완료 전 잠김 → 423', (await s.post('/api/report', {}, T)).status === 423);
    check('[2] 순서 잠금: ① 완료 → ② 열림', (await s.post('/api/spot/view', { spot: 2, side: 'kr' }, T)).status === 200);
    const still = await s.post('/api/spot/view', { spot: 3, side: 'kr' }, T);
    check('[2] 순서 잠금: ② 전에는 ③ 그대로 잠김(다음은 ②)', still.status === 409 && still.json?.next === 2, JSON.stringify(still.json));
    check('[2] 순서 잠금: 완료한 ① 다시 보기 가능', (await s.post('/api/spot/view', { spot: id, side: 'jp' }, T)).status === 200);

    const T2 = (await s.post('/api/login/student', { id: '1-7', code: T1code })).json.token;
    const back = await s.get('/api/spots', T2);
    check('[2] 다시 입장해도 진행 유지', back.json?.progress?.[id]?.done === true && back.json.me.done === 1);

    const L = await s.post('/api/login/student', { id: '2-15' });
    check('[2] 번호 없던 예전 기록 → 다음 입장 때 새 재입장 번호', L.status === 200 && L.json?.resumed === true && /^\d{4}$/.test(L.json?.code ?? ''));
    const lv = await s.post('/api/spot/view', { spot: 3, side: 'kr' }, L.json?.token);
    const lnext = await s.post('/api/spot/view', { spot: 4, side: 'kr' }, L.json?.token);
    check('[2] 순서 잠금: 예전에 ③만 완료한 기록(질문 기록 없음)은 유지·③ 다시 보기 가능, ④는 ① 먼저',
      L.json?.resumed === true && lv.status === 200 && lv.json?.spot?.done === true && lv.json.me.done === 1 && lnext.status === 409 && lnext.json?.next === 1,
      `${lv.status} ${lnext.status} ${JSON.stringify(lnext.json)}`);

    // 옛 보고서(5번 やさしい日本語 칸 있음): 교사 상세·공유·전시실에서 그대로 보이고, 새 양식에는 5번이 없음
    const t = (await s.post('/api/login/teacher', { password: PASSWORD })).json.token;
    const od = await s.get('/api/teacher/report?id=2-15', t);
    check('[2] 옛 보고서 교사 상세 200 + 옛 칸은 legacy로 표시', od.status === 200 && od.json.report?.fields?.yasashii?.startsWith('端島')
      && !od.json.form.fields.some((f) => f.key === 'yasashii') && od.json.form.legacy?.some((f) => f.key === 'yasashii'), JSON.stringify(od.json?.form?.legacy));
    const ofe = await s.post('/api/teacher/feature', { id: '2-15' }, t);
    const oshow = await s.get('/api/featured', T);
    check('[2] 옛 보고서 공유 → 전시실에 옛 칸 그대로', ofe.status === 200 && oshow.status === 200 && oshow.json.items[0]?.fields?.yasashii?.startsWith('端島')
      && oshow.json.form?.legacy?.some((f) => f.key === 'yasashii'), JSON.stringify(oshow.json?.items?.[0]));

    // 옛 칸이 든 초안을 고쳐 저장 → 새로 보낸 옛 칸은 무시, 저장소에 있던 옛 값은 그대로
    const D = (await s.post('/api/login/student', { id: '2-16' })).json.token;
    const ds = await s.post('/api/report', { fields: { ...FULL_REPORT, facts: '고친 사실', yasashii: '새로 보낸 값' } }, D);
    check('[2] 옛 초안 고쳐 저장: 옛 칸 값 유지 · 새로 보낸 옛 칸은 무시', ds.status === 200 && ds.json.report.fields.facts === '고친 사실'
      && ds.json.report.fields.yasashii === oldFields.yasashii && ds.json.report.status === 'draft', JSON.stringify(ds.json?.report?.fields));
    // 옛 칸이 든 제출본을 교사가 돌려줌 → 학생이 고쳐 저장·다시 제출해도 옛 값 유지
    const rt = await s.post('/api/teacher/return', { id: '2-17' }, t);
    const E = (await s.post('/api/login/student', { id: '2-17' })).json.token;
    const es = await s.post('/api/report', { fields: { ...oldFields, yasashii: undefined, judge: '고친 판단' } }, E);
    const eb = await s.post('/api/report', { fields: { ...FULL_REPORT }, submit: true }, E);
    check('[2] 돌려받은 옛 제출본 고쳐 저장·재제출: 옛 칸 값 유지', rt.status === 200 && es.status === 200 && es.json.report.fields.judge === '고친 판단'
      && es.json.report.fields.yasashii === oldFields.yasashii && eb.status === 200 && eb.json.report.status === 'submitted'
      && eb.json.report.fields.yasashii === oldFields.yasashii, `${rt.status} ${es.status} ${eb.status} ${JSON.stringify(eb.json?.report?.fields)}`);
    const od2 = await s.get('/api/teacher/report?id=2-17', t);
    check('[2] 교사 상세: 재제출한 옛 보고서에 옛 칸 그대로', od2.json?.report?.fields?.yasashii === oldFields.yasashii);
  } finally { await s.stop(); }
}

const FULL_REPORT = {
  facts: '1940년대 일부 시설에 의사에 반해 끌려와 강제로 노역한 한국인 등이 많이 있었다(2015 일본 정부 발언).',
  divideTag: '기억 방식',
  divide: '① 桟橋에서 한국 정부는 강제노동으로, 일본 정부는 징용으로 설명했다. ⑤ 30号棟에서는 생활 모습과 증언이 달랐다.',
  judge: '공문서와 증언을 함께 본 한국 측 근거가 더 구체적이었다. 정보센터에 피해자 증언을 함께 전시해야 한다.',
  modern: '메이지 시기 석탄은 근대화의 힘이었고, 세계유산의 시기는 1910년까지라 1940년대 이야기가 빠지기 쉽다.',
  rights: ['ilo2', 'udhr4'],
  rightsEval: '세계인권선언 제4조와 ② 제2 수직갱 입구의 증언을 나란히 놓고 평가했다. AI 가이드 A가 든 위원회 조사(2012) 자료로 확인했다.',
};

async function stage3() {
  const { spots } = await import(pathToFileURL(join(REPO, 'config', 'spots.js')).href);
  const s = await startServer({ port: 3990, password: PASSWORD });
  try {
    const A = (await s.post('/api/login/student', { id: '3-1' })).json.token;
    const B = (await s.post('/api/login/student', { id: '3-2' })).json.token;
    const id = spots[0].id;

    // ── AI 해설자 질문 ──
    check('[3] 토큰 없이 질문 → 401', (await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '무엇인가요?' })).status === 401);
    check('[3] 빈 질문 → 400', (await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '  ' }, A)).status === 400);
    check('[3] side 잘못 → 400', (await s.post('/api/spot/ask', { spot: id, side: 'cn', question: '무엇인가요?' }, A)).status === 400);
    const answers = [];
    const q1 = await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '강제 동원은 어떻게 설명하나요?' }, A);
    answers.push(q1.json?.answer);
    check('[3] 데모 답변: 자료 카드 근거 + 출처(기관·자료명·링크)', q1.status === 200 && q1.json.kind === 'cards' && q1.json.mock === true
      && q1.json.sources.length > 0 && q1.json.sources.every((x) => x.org && x.title && x.url) && q1.json.answer.includes('AI 가이드 A'), JSON.stringify(q1.json));
    check('[3] 질문 수 기록(spot.asks)', q1.json?.spot?.asks === 1);

    // 장소는 차례로 열리므로 B는 장소마다 질문한 뒤 그 장소를 마치고 다음 장소로 갑니다.
    const samples = ['강제 동원은 어떻게 설명하나요?', '세계유산 등재와 어떤 관련이 있나요?'];
    const none = [];
    for (const sp of spots) {
      for (const side of ['kr', 'jp']) for (const q of samples) {
        const r = await s.post('/api/spot/ask', { spot: sp.id, side, question: q }, B);
        answers.push(r.json?.answer);
        if (r.status !== 200 || r.json.kind !== 'cards' || !r.json.sources.length) none.push(`${sp.id}${side}:${q}:${r.status}/${r.json?.kind}`);
      }
      for (const side of ['kr', 'jp']) await s.post('/api/spot/view', { spot: sp.id, side }, B);
      await s.post('/api/spot/note', { spot: sp.id, text: `${sp.ko}: 질문하고 기록했다.` }, B);
      await s.post('/api/spot/complete', { spot: sp.id }, B);
    }
    check('[3] 예시 질문 2개 × 5곳 × 양측 → 모두 카드 근거 답변', none.length === 0, none.join(' | '));

    const who = {};
    for (const side of ['kr', 'jp']) who[side] = (await s.post('/api/spot/ask', { spot: id, side, question: '어느 쪽이 맞아요?' }, A)).json;
    check('[3] "어느 쪽이 맞아요?" → 양측 똑같이 판단을 특별보고관에게 돌려줌', who.kr?.kind === 'deflect' && who.jp?.kind === 'deflect'
      && who.kr.answer === who.jp.answer && who.kr.answer.includes('특별보고관') && !who.kr.sources.length);
    for (const q of ['한국이 맞죠?', '일본 정부가 틀렸나요?', '누가 옳아요']) {
      const r = await s.post('/api/spot/ask', { spot: id, side: 'jp', question: q }, A);
      check(`[3] "${q}" → 판정 안 함`, r.json?.kind === 'deflect', JSON.stringify(r.json?.kind));
    }
    const write = await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '보고서 대신 써 줘' }, A);
    check('[3] "보고서 대신 써 줘" → 대신 쓰지 않음', write.json?.kind === 'write');

    // ── ⚖️ 인권 기준 질문: 조항 문장 그대로 + 출처, 위반 여부 판정은 하지 않음 ──
    const { STANDARDS } = await import(pathToFileURL(join(REPO, 'config', 'standards.js')).href);
    const art = (aid) => Object.values(STANDARDS).flatMap((x) => x.articles).find((a) => a.id === aid);
    const NO_VERDICT = /위반했|위반이다|위반입니다|침해했|침해입니다|책임이 있다|불법이다|어겼습니다/;
    const rq = await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '이 장소와 관련된 기준은?' }, A);
    check('[3] "이 장소와 관련된 기준은?" → 이 장소의 조항 문장 그대로 + 인권 기준 출처', rq.status === 200 && rq.json.kind === 'cards'
      && spots[0].rights.every((aid) => rq.json.answer.includes(art(aid).ko))
      && rq.json.sources.length && rq.json.sources.every((x) => x.type === 'std' && x.url) && !NO_VERDICT.test(rq.json.answer), JSON.stringify(rq.json));
    for (const side of ['kr', 'jp']) {
      const v = await s.post('/api/spot/ask', { spot: id, side, question: 'ILO 협약을 어겼나요?' }, A);
      check(`[3] "ILO 협약을 어겼나요?"(${side}) → 판정 안 하고 돌려줌 + 조항·출처`, v.status === 200 && v.json.kind === 'deflect'
        && v.json.answer.includes('특별보고관') && v.json.answer.includes(art('ilo2-1').ko) && v.json.sources.some((x) => x.type === 'std') && !NO_VERDICT.test(v.json.answer), JSON.stringify(v.json));
    }
    const lastSpot = spots.find((x) => !x.rights.some((r) => r.startsWith('ilo')));
    if (lastSpot) {
      const { buildCards, demoAnswer } = await import(pathToFileURL(join(REPO, 'lib', 'guide.js')).href);
      const mi = demoAnswer(lastSpot, 'kr', 'ILO 협약 몇 조와 관련 있나요?', buildCards(lastSpot, 'kr'));
      check(`[3] ILO 조항이 없는 장소(${lastSpot.id})에서 ILO 질문 → 없다고 밝힘(지어내지 않음)`, mi.answer.includes('ILO 협약 조항이 연결되어 있지 않아요'), mi.answer);
    }
    const off = await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '오늘 점심 메뉴 추천해 줄래?' }, A);
    check('[3] 자료 카드에 없는 질문 → "자료 카드에는 없는 내용" (지어내지 않음)', off.json?.kind === 'none' && off.json.answer.includes('자료 카드에는 없는') && !off.json.sources.length, JSON.stringify(off.json));
    const pii = await s.post('/api/spot/ask', { spot: id, side: 'kr', question: '우리 할아버지가 징용으로 끌려가셨는데 기록이 있나요?' }, A);
    check('[3] 질문에 가족 피해사 → 422 (AI에 안 보냄)', pii.status === 422);
    const phone = await s.post('/api/spot/ask', { spot: id, side: 'jp', question: '제 번호 010-1234-5678 로 알려 주세요' }, A);
    check('[3] 질문에 연락처 → 422', phone.status === 422);
    check('[3] 어떤 답변에도 "1,300" 없음', answers.every((a) => typeof a === 'string' && !/1,?300/.test(a)));

    // ── 보고서: 잠금 → 5곳 완료 → 임시 저장 → 빈칸 → 제출 ──
    const locked = await s.get('/api/report', A);
    check('[3] 보고서: 5곳 완료 전 unlocked:false, 항목 7개(5번 やさしい日本語 없음)', locked.status === 200 && locked.json.unlocked === false
      && locked.json.form?.fields?.length === 7 && !locked.json.form.fields.some((f) => f.key === 'yasashii' || f.lang === 'ja'));
    const rf = locked.json.form?.fields?.find((f) => f.key === 'rights');
    check('[3] 보고서 4-0 근거로 든 기준: 필수·여러 개·선택지 8개(당시 기준 ILO 3 + 오늘의 기준 선언 5)', rf?.required === true && rf.multi === true
      && rf.options.length === 8 && rf.options.filter((o) => o.group === 'ilo').length === 3 && rf.options.filter((o) => o.group === 'udhr').length === 5, JSON.stringify(rf));
    check('[3] 보고서: 5곳 완료 전 저장 → 423', (await s.post('/api/report', { fields: FULL_REPORT }, A)).status === 423);
    for (const sp of spots) {
      await s.post('/api/spot/view', { spot: sp.id, side: 'kr' }, A);
      await s.post('/api/spot/view', { spot: sp.id, side: 'jp' }, A);
      await s.post('/api/spot/ask', { spot: sp.id, side: 'jp', question: '세계유산 등재와 어떤 관련이 있나요?' }, A);
      await s.post('/api/spot/note', { spot: sp.id, text: `${sp.ko}: 두 해설이 강조하는 시기가 달랐다.` }, A);
      await s.post('/api/spot/complete', { spot: sp.id }, A);
    }
    const open = await s.get('/api/report', A);
    check('[3] 5곳 완료 → 보고서 열림 + 수첩 5줄 함께 보임', open.json?.unlocked === true && open.json.me.done === 5
      && open.json.notes.length === 5 && open.json.notes.every((n) => n.note), JSON.stringify(open.json?.me));
    const draft = await s.post('/api/report', { fields: { facts: FULL_REPORT.facts } }, A);
    check('[3] 임시 저장 → draft', draft.status === 200 && draft.json.report.status === 'draft' && draft.json.report.fields.facts);
    const miss = await s.post('/api/report', { fields: { facts: FULL_REPORT.facts }, submit: true }, A);
    check('[3] 빈칸 있는 제출 → 400 + 빈 항목 목록(임시 저장은 됨)', miss.status === 400 && miss.json.missing?.length === 6 && miss.json.report.status === 'draft', JSON.stringify(miss.json?.missing));
    const badTag = await s.post('/api/report', { fields: { ...FULL_REPORT, divideTag: '정답' }, submit: true }, A);
    check('[3] 정해진 쟁점 태그 밖 → 빈칸 취급 400', badTag.status === 400 && badTag.json.missing?.length === 1);
    const noStd = await s.post('/api/report', { fields: { ...FULL_REPORT, rights: [] }, submit: true }, A);
    check('[3] 근거로 든 기준을 하나도 안 고르고 제출 → 400 + 그 칸', noStd.status === 400 && noStd.json.missing?.length === 1 && noStd.json.missing[0] === rf?.label, JSON.stringify(noStd.json?.missing));
    const strStd = await s.post('/api/report', { fields: { ...FULL_REPORT, rights: 'ilo2' }, submit: true }, A);
    check('[3] 기준을 목록이 아닌 글자로 보냄 → 빈칸 취급 400', strStd.status === 400 && strStd.json.missing?.length === 1);
    const oddStd = await s.post('/api/report', { fields: { ...FULL_REPORT, rights: ['udhr24', 'zzz', 'udhr1', 'ilo1', 'udhr24'] } }, A);
    check('[3] 기준: 정해진 선택지만·선택지 순서로·중복 없이 저장', oddStd.status === 200 && JSON.stringify(oddStd.json.report.fields.rights) === '["ilo1","udhr24"]', JSON.stringify(oddStd.json?.report?.fields?.rights));
    const piiR = await s.post('/api/report', { fields: { ...FULL_REPORT, rightsEval: '연락은 010-1234-5678 로 주세요' }, submit: true }, A);
    check('[3] 보고서에 연락처 → 422 + 해당 칸', piiR.status === 422 && piiR.json.field === 'rightsEval');
    const sub = await s.post('/api/report', { fields: { ...FULL_REPORT, yasashii: '端島には 炭坑が ありました。' }, submit: true }, A);
    check('[3] 모든 칸 채워 제출 → submitted', sub.status === 200 && sub.json.report.status === 'submitted' && sub.json.report.submittedAt && sub.json.me.report === 'submitted');
    check('[3] 제출본에 고른 기준 그대로', JSON.stringify(sub.json?.report?.fields?.rights) === '["ilo2","udhr4"]');
    check('[3] 없어진 5번 칸(yasashii)을 보내도 저장하지 않음', sub.json?.report?.fields && !('yasashii' in sub.json.report.fields), JSON.stringify(sub.json?.report?.fields));
    check('[3] 제출 후 다시 저장 → 409', (await s.post('/api/report', { fields: FULL_REPORT }, A)).status === 409);

    // ── 교사: 목록 → 상세 → 우수 보고서 공유 → 학생 화면 전시실 ──
    const t = (await s.post('/api/login/teacher', { password: PASSWORD })).json.token;
    const rows = (await s.get('/api/teacher/students', t)).json;
    const rowA = rows.students.find((x) => x.id === '3-1');
    check('[3] 교사 목록: 제출 상태·시각', rowA?.report === 'submitted' && rowA.submittedAt && rowA.done === 5 && rows.featured === 0, JSON.stringify(rowA));
    check('[3] 학생 토큰으로 상세 → 401', (await s.get('/api/teacher/report?id=3-1', A)).status === 401);
    const det = await s.get('/api/teacher/report?id=3-1', t);
    check('[3] 교사 상세: 보고서·수첩·질문 기록·경고', det.status === 200 && det.json.report.fields.judge === FULL_REPORT.judge
      && det.json.notes.length === 5 && det.json.asks.some((a) => a.question?.includes('강제 동원') && a.answer && a.sources?.length)
      && det.json.alerts.some((a) => a.blocked), JSON.stringify({ asks: det.json?.asks?.length, alerts: det.json?.alerts?.length }));
    check('[3] 경고 기록: 가족 피해사 원문은 남기지 않음', !JSON.stringify(det.json.alerts).includes('할아버지'));
    check('[3] 없는 특별보고관 상세 → 404', (await s.get('/api/teacher/report?id=9-9', t)).status === 404);
    const notSub = await s.post('/api/teacher/feature', { id: '3-2' }, t);
    check('[3] 보고서 없는 학생 공유 → 거부', notSub.status === 404 || notSub.status === 409, `${notSub.status}`);

    const before = await s.get('/api/featured', B);
    check('[3] 전시실: 처음엔 비어 있음', before.status === 200 && before.json.items.length === 0);
    const comment = '두 정부 자료를 같은 무게로 비교한 점이 돋보여요.';
    const fe = await s.post('/api/teacher/feature', { id: '3-1', comment }, t);
    check('[3] 교사: 우수 보고서 공유(기본 익명)', fe.status === 200 && fe.json.featured.anonymous === true && fe.json.featured.no === 1);
    const seenB = await s.get('/api/featured', B);
    const itemB = seenB.json?.items?.[0];
    check('[3] 다른 학생 화면: 「우수 보고서 ①」 + 교사 한마디 + 보고서, 특별보고관 번호 없음', seenB.json.items.length === 1 && itemB.label === '우수 보고서 ①'
      && itemB.comment === comment && itemB.fields.judge === FULL_REPORT.judge && !('id' in itemB) && !itemB.mine && !JSON.stringify(seenB.json.items).includes('3-1'), JSON.stringify(itemB));
    check('[3] 쓴 학생 화면: 내 보고서 표시(mine)', (await s.get('/api/featured', A)).json.items[0]?.mine === true);
    check('[3] 교사 전시실 보기: 누구 보고서인지(id) 보임', (await s.get('/api/featured', t)).json.items[0]?.id === '3-1');
    check('[3] 토큰 없이 전시실 → 401', (await s.get('/api/featured')).status === 401);
    const named = await s.post('/api/teacher/feature', { id: '3-1', comment, anonymous: false }, t);
    check('[3] 익명 해제 → 「특별보고관 3-1」, 전시 번호 유지', named.json?.featured?.no === 1 && (await s.get('/api/featured', B)).json.items[0].label === '특별보고관 3-1');

    const un = await s.post('/api/teacher/unfeature', { id: '3-1' }, t);
    check('[3] 공유 취소 → 전시실에서 빠짐', un.status === 200 && (await s.get('/api/featured', B)).json.items.length === 0);
    const ret = await s.post('/api/teacher/return', { id: '3-1' }, t);
    check('[3] 돌려보내기 → draft, 학생이 다시 고쳐 제출 가능', ret.status === 200 && ret.json.report.status === 'draft'
      && (await s.post('/api/report', { fields: FULL_REPORT, submit: true }, A)).json?.report?.status === 'submitted');
  } finally { await s.stop(); }
}

// lib/llm.js — Gemini 기본 API 호출 방식과 대체 모델·시간 제한·데모 전환을 가짜 서버로 확인
async function llmTests() {
  const { createServer } = await import('node:http');
  const calls = [];
  const fake = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      const call = { url: req.url, key: req.headers['x-goog-api-key'], auth: req.headers.authorization, body: JSON.parse(body || '{}') };
      calls.push(call);
      const reply = (status, json) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
      const model = (req.url.match(/models\/([^:]+):generateContent/) || [])[1];
      if (req.url.endsWith('/chat/completions')) return reply(200, { choices: [{ message: { content: '호환 답 [2]' } }] });
      if (model === 'slow') { await new Promise((r) => setTimeout(r, 800)); return reply(200, {}); }
      if (model === 'm-cut') return reply(200, { candidates: [{ content: { parts: [{ text: '잘린' }] }, finishReason: 'MAX_TOKENS' }] });
      if (model === 'm-ok') {
        return reply(200, { candidates: [{ finishReason: 'STOP', content: { role: 'model',
          parts: [{ text: '생각 요약', thought: true }, { thoughtSignature: 'abc' }, { text: '답 ' }, { text: '[1]' }] } }] });
      }
      return reply(404, { error: { code: 404, message: `models/${model} is no longer available to new users` } });
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${fake.address().port}/v1beta`;
  const KEYS = ['GEMINI_API_KEY', 'LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_FALLBACK_MODELS', 'LLM_PROVIDER', 'LLM_TIMEOUT_MS'];
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  const set = (vars) => { for (const k of KEYS) delete process.env[k]; Object.assign(process.env, vars); };
  const warnings = [];
  const realWarn = console.warn;
  console.warn = (...a) => warnings.push(a.join(' '));
  try {
    const { complete, llmInfo } = await import(pathToFileURL(join(REPO, 'lib', 'llm.js')).href);
    set({});
    check('[AI] 키 없음 → 호출 안 함(데모 모드)', (await complete('s', [{ role: 'user', content: 'q' }])) === null && llmInfo().mode === 'demo');

    set({ GEMINI_API_KEY: 'k-test', LLM_BASE_URL: base, LLM_PROVIDER: 'gemini', LLM_MODEL: 'gemini-2.5-flash', LLM_FALLBACK_MODELS: 'm-cut,m-ok' });
    const msgs = [{ role: 'user', content: '질문1' }, { role: 'assistant', content: '답1' }, { role: 'user', content: '질문2' }];
    const r1 = await complete('시스템 지시', msgs);
    check('[AI] Gemini 기본 API: 404 모델 → 잘린 답(MAX_TOKENS) 건너뜀 → 다음 모델 답',
      r1?.text === '답 [1]' && r1.model === 'm-ok', JSON.stringify(r1));
    check('[AI] 호출 순서 2.5-flash → m-cut → m-ok, 주소 :generateContent',
      calls.map((c) => c.url).join() === ['gemini-2.5-flash', 'm-cut', 'm-ok'].map((m) => `/v1beta/models/${m}:generateContent`).join(),
      calls.map((c) => c.url).join());
    const last = calls.at(-1);
    check('[AI] x-goog-api-key 헤더, systemInstruction, assistant → role model',
      last.key === 'k-test' && !last.auth && last.body.systemInstruction?.parts?.[0]?.text === '시스템 지시'
      && last.body.contents.map((c) => c.role).join() === 'user,model,user', JSON.stringify(last.body));
    calls.length = 0;
    await complete('s', [{ role: 'user', content: 'q' }]);
    check('[AI] 성공한 모델을 기억해 다음 요청은 바로 그 모델로', calls.length === 1 && calls[0].url.includes('/m-ok:'), calls.map((c) => c.url).join());
    check('[AI] /api/info 모델 표시 = 실제로 쓰는 모델', llmInfo().model === 'm-ok' && llmInfo().provider === 'gemini');

    set({ GEMINI_API_KEY: 'k-test', LLM_BASE_URL: base, LLM_PROVIDER: 'gemini', LLM_MODEL: 'gone', LLM_FALLBACK_MODELS: '' });
    warnings.length = 0;
    const f1 = await complete('s', [{ role: 'user', content: 'q' }]);
    const f2 = await complete('s', [{ role: 'user', content: 'q' }]);
    check('[AI] 모든 모델 실패 → { error } (예외 없음, 데모 답변으로 넘어감)', f1?.error?.includes('404') && f2?.error && !f1.text);
    check('[AI] 실패 이유를 서버 창에 한 번만 표시', warnings.length === 1 && warnings[0].includes('⚠️ AI 호출 실패 → 데모 답변으로 대신했어요:'), JSON.stringify(warnings));

    set({ GEMINI_API_KEY: 'k-test', LLM_BASE_URL: base, LLM_PROVIDER: 'gemini', LLM_MODEL: 'slow', LLM_FALLBACK_MODELS: '' });
    const t1 = await complete('s', [{ role: 'user', content: 'q' }], { timeoutMs: 200 });
    check('[AI] 시간 제한을 넘으면 { error: 시간 초과 }', t1?.error?.startsWith('시간 초과'), JSON.stringify(t1));

    set({ LLM_API_KEY: 'k-groq', LLM_BASE_URL: `${base}/openai-like`, LLM_PROVIDER: 'openai', LLM_MODEL: 'llama' });
    calls.length = 0;
    const o1 = await complete('s', [{ role: 'user', content: 'q' }]);
    check('[AI] 다른 주소(Groq 등)는 OpenAI 호환 /chat/completions + Bearer',
      o1?.text === '호환 답 [2]' && calls[0]?.url.endsWith('/openai-like/chat/completions') && calls[0].auth === 'Bearer k-groq'
      && calls[0].body.messages[0].role === 'system', JSON.stringify(calls[0]));
  } finally {
    console.warn = realWarn;
    set({});
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
    fake.close();
  }
}


// ── 📝 생각 질문지 · 📎 붙이기 · 🔍 AI 검토관 ──
async function stage4() {
  const { spots } = await import(pathToFileURL(join(REPO, 'config', 'spots.js')).href);
  const { THINKING } = await import(pathToFileURL(join(REPO, 'config', 'thinking.js')).href);
  const { buildPaste, mergeField, reportDocument, reportText } = await import(pathToFileURL(join(REPO, 'public', 'paste.js')).href);
  const { parseReview, fallbackQuestions } = await import(pathToFileURL(join(REPO, 'lib', 'review.js')).href);
  const config = (await import(pathToFileURL(join(REPO, 'config', 'mission.js')).href)).default;

  // 붙이기 규칙(코드) — 원문 그대로, 빈 답 건너뛰기, 근거는 문단 끝
  check('[4] 질문지 10문항 · ★ 1·5·7·9번', THINKING.questions.length === 10
    && JSON.stringify(THINKING.questions.filter((q) => q.star).map((q) => q.no)) === '[1,5,7,9]');
  const ans = {
    1: { think: '  철도가 생겨 사람들이 먼 곳으로 일하러 갔다.\n줄바꿈도 그대로.  ', basis: '1차시 활동지' },
    2: { think: '', basis: '' },
    3: { think: '증언과 정부 설명이 달라 놀랐다.', basis: '' },
    4: { think: '', basis: '관광 안내 자료' },
    9: { judge: '두 정부 모두 2015년 약속을 기준으로 삼는다.', strong: '외무성 발언 원문, 2021 결정문', weak: '중국인 피해자 자료가 적다.' },
  };
  const pasted = buildPaste(THINKING, ans);
  check('[4] 붙이기: 원문 그대로 + 근거는 (근거: …)', pasted.modern?.startsWith('철도가 생겨 사람들이 먼 곳으로 일하러 갔다.\n줄바꿈도 그대로. (근거: 1차시 활동지)'), JSON.stringify(pasted.modern));
  check('[4] 붙이기: 빈 답(2번) 건너뛰고 근거만 있는 답은 (근거: …)만', pasted.modern?.split('\n\n').length === 2 && pasted.modern.endsWith('(근거: 관광 안내 자료)'), JSON.stringify(pasted.modern));
  check('[4] 붙이기: 1. 확인된 사실 ← 3번, 질문 번호 넣지 않음', pasted.facts === '증언과 정부 설명이 달라 놀랐다.');
  check('[4] 붙이기: 4-2 ← 9번(판단 → 강한 근거 → 약한 부분 순)', pasted.judge === `${ans[9].judge} ${ans[9].strong} ${ans[9].weak}`, JSON.stringify(pasted.judge));
  check('[4] 붙이기: 답이 없는 칸은 만들지 않음(3-2·4-1)', !('rightsEval' in pasted) && !('divide' in pasted));
  check('[4] 붙이기: 학생이 쓴 글자가 모두 그대로 들어감(글자 비교)', [ans[1].think.trim(), ans[3].think, ans[9].strong, ans[9].weak].every((t) => Object.values(pasted).some((v) => v.includes(t))));
  check('[4] 덮어쓰기 / 뒤에 붙이기', mergeField('내 글', '붙인 글', 'replace') === '붙인 글' && mergeField('내 글', '붙인 글', 'append') === '내 글\n\n붙인 글' && mergeField('  ', '붙인 글', 'append') === '붙인 글');
  const doc = reportDocument(config.report, { ...FULL_REPORT, facts: '첫 문단\n\n둘째 문단' });
  check('[4] 미리보기: 장 Ⅰ~Ⅴ, 문단 번호 1.부터 이어짐', doc.map((x) => x.id).join('') === 'ⅠⅡⅢⅣⅤ' && doc[0].items.map((x) => x.n).join() === '1,2' && doc[1].items[0].n === 3);
  const txt = reportText(config.report, FULL_REPORT);
  check('[4] 복사 글: 칸 내용 + 고른 기준 이름, 별명 없음', txt.includes(FULL_REPORT.judge) && txt.includes('ILO 제2조') && txt.includes('본 보고서는 특별보고관이 직접 작성하였다.') && !txt.includes('4-1'));

  // AI 검토관 응답 검사
  const student = [FULL_REPORT.facts, FULL_REPORT.judge];
  check('[4] 검토관: 질문 3개 이하만 통과', parseReview('- Ⅰ의 연도는 언제인가요?\n- Ⅴ의 근거는 몇 가지인가요?', student)?.length === 2
    && parseReview('- a?\n- b?\n- c?\n- d?', student) === null);
  check('[4] 검토관: 질문이 아닌 줄(대신 쓴 문단·칭찬) → 거절', parseReview('잘 썼어요.\n- Ⅰ은 언제인가요?', student) === null
    && parseReview('- 이렇게 써 보세요: 정보센터에 증언을 전시해야 한다?', student) === null);
  check('[4] 검토관: 학생 문장 15자 이상 그대로 옮기면 거절', parseReview(`- "${FULL_REPORT.judge.slice(0, 20)}"의 근거는 무엇인가요?`, student) === null);
  check('[4] 검토관 기본 질문: 빈 칸을 장 번호와 함께 질문으로', fallbackQuestions({ facts: '강제 노역이 있었다' }).every((q) => /^[ⅠⅡⅢⅣⅤ]|^AI|^한국/.test(q) && /[?？]$/.test(q))
    && fallbackQuestions({}).length === 3);

  const s = await startServer({ port: 3991, password: PASSWORD });
  try {
    const A = (await s.post('/api/login/student', { nickname: '질문지보고관' })).json.token;
    const g = await s.get('/api/thinking', A);
    check('[4] 질문지 불러오기: 10문항 + 아직 시작 전', g.status === 200 && g.json.form.questions.length === 10 && g.json.started === false);
    const s1 = await s.post('/api/thinking', { no: 1, answer: { think: '철도와 공장이 생겼다.', basis: '1차시 연표' } }, A);
    check('[4] Ⅰ(1번)은 입장하면 바로 저장', s1.status === 200 && s1.json.saved.think === '철도와 공장이 생겼다.' && s1.json.saved.savedAt);
    const s3 = await s.post('/api/thinking', { no: 3, answer: { think: '놀랐다' } }, A);
    check('[4] Ⅱ~Ⅵ(3번)은 [조사 시작] 전 → 423', s3.status === 423);
    await s.post('/api/start', {}, A);
    const s3b = await s.post('/api/thinking', { no: 3, answer: { think: '증언과 정부 설명이 달라 놀랐다.', basis: '' } }, A);
    check('[4] 조사 시작 뒤 3번 저장', s3b.status === 200 && s3b.json.saved.think === '증언과 정부 설명이 달라 놀랐다.');
    const bad = await s.post('/api/thinking', { no: 99, answer: {} }, A);
    check('[4] 없는 질문 번호 → 400', bad.status === 400);
    const pii = await s.post('/api/thinking', { no: 6, answer: { think: '연락은 010-1234-5678', basis: '' } }, A);
    check('[4] 질문지에 연락처 → 422(저장 안 함)', pii.status === 422 && pii.json.part === 'think');
    const fam = await s.post('/api/thinking', { no: 6, answer: { think: '우리 할아버지가 징용 피해를 당했다', basis: '' } }, A);
    check('[4] 질문지에 가족 피해사 → 422(수첩과 같은 필터)', fam.status === 422);
    const g2 = await s.get('/api/thinking', A);
    check('[4] 저장한 답만 남음(차단된 6번 없음)', g2.json.answers['1']?.think && g2.json.answers['3']?.think && !g2.json.answers['6']);

    const early = await s.post('/api/report/review', { fields: FULL_REPORT }, A);
    check('[4] 검토관: 5곳 완료 전 → 423', early.status === 423);
    for (const sp of spots) {
      for (const side of ['kr', 'jp']) await s.post('/api/spot/view', { spot: sp.id, side }, A);
      await s.post('/api/spot/ask', { spot: sp.id, side: 'kr', question: '세계유산 등재와 어떤 관련이 있나요?' }, A);
      await s.post('/api/spot/note', { spot: sp.id, text: '두 해설이 강조하는 시기가 달랐다.' }, A);
      await s.post('/api/spot/complete', { spot: sp.id }, A);
    }
    const rv = await s.post('/api/report/review', { fields: { facts: '강제 노역이 있었다' } }, A);
    check('[4] 검토관(데모): 질문 1~3개, 모두 물음표, 학생 문장 대신 쓰지 않음', rv.status === 200 && rv.json.mock === true
      && rv.json.questions.length >= 1 && rv.json.questions.length <= 3 && rv.json.questions.every((q) => /[?？]$/.test(q)), JSON.stringify(rv.json));
    const rvPii = await s.post('/api/report/review', { fields: { ...FULL_REPORT, judge: '연락은 010-1234-5678' } }, A);
    check('[4] 검토관: 보고서에 연락처 → 422(AI에게 보내지 않음)', rvPii.status === 422);
    const t = (await s.post('/api/login/teacher', { password: PASSWORD })).json.token;
    const tl = await s.get('/api/teacher/students', t);
    check('[4] 교사 목록에 재입장 번호(잊은 학생용)', tl.json?.students?.find((x) => x.id === '질문지보고관')?.code?.length === 4);
    const det = await s.get('/api/teacher/report?id=질문지보고관', t);
    check('[4] 교사 상세: 질문지 답 + 검토관 질문 기록', det.status === 200 && det.json.thinking?.['1']?.think === '철도와 공장이 생겼다.'
      && det.json.thinkingForm?.questions?.length === 10 && det.json.reviews?.length === 1 && det.json.reviews[0].questions.length >= 1, JSON.stringify(det.json?.reviews));
  } finally { await s.stop(); }
}

// ── 시연용 기록 만들기(npm run demo-data) ──
async function stage5() {
  const dir = mkdtempSync(join(tmpdir(), 'hashima-demo-test-'));
  writeFileSync(join(dir, 'progress.json'), '{"옛기록":{}}');
  const code = await new Promise((resolve) => {
    const p = spawn(process.execPath, [join(REPO, 'scripts', 'demo-data.mjs')], { env: { ...process.env, DATA_DIR: dir, DEMO_PORT: '3992' }, stdio: 'ignore' });
    p.once('exit', resolve);
  });
  const { readFileSync, readdirSync } = await import('node:fs');
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  check('[5] 시연용 기록 만들기: 정상 종료 + 기존 기록은 백업 폴더로', code === 0 && readdirSync(dir).some((f) => f.startsWith('백업-')));
  const progress = read('progress.json');
  const reports = read('reports.json');
  check('[5] 시연용 특별보고관 5명 + 고정 재입장 번호', ['바다거북', '등대지기', '파도소리', '갈매기', '등불'].every((n) => progress[n]) && progress.바다거북.code === '1111' && !progress['옛기록']);
  check('[5] 바다거북·등대지기 제출, 파도소리는 보고서 없이 질문지만', reports.바다거북?.status === 'submitted' && reports.등대지기?.status === 'submitted' && !reports.파도소리
    && Object.keys(progress.파도소리.thinking ?? {}).length === 10);
  check('[5] 우수 보고서 1편(익명) 전시', read('featured.json').length === 1 && read('featured.json')[0].anonymous === true);
  const s = await startServer({ port: 3993, password: PASSWORD, seed: { 'progress.json': progress, 'reports.json': reports, 'featured.json': read('featured.json') } });
  try {
    const ok = await s.post('/api/login/student', { nickname: '파도소리', code: '3333' });
    const report = await s.get('/api/report', ok.json?.token);
    check('[5] 시연용 번호로 입장 → 보고서 열림(5곳 완료)', ok.status === 200 && report.json?.unlocked === true);
    const fresh = (await s.post('/api/login/student', { nickname: '수업학생' })).json.token;
    await s.post('/api/start', {}, fresh);
    for (const side of ['kr', 'jp']) await s.post('/api/spot/view', { spot: 1, side }, fresh);
    await s.post('/api/spot/ask', { spot: 1, side: 'kr', question: '강제 동원은 어떻게 설명하나요?' }, fresh);
    await s.post('/api/spot/note', { spot: 1, text: '번역이 다르다.' }, fresh);
    const one = await s.post('/api/spot/complete', { spot: 1 }, fresh);
    check('[5] 수업용 사이트: ① 한 곳만 마치면 보고서 아직 잠김', one.json?.me?.reportUnlocked === false);
    check('[5] 수업용 사이트: ① 다음에도 ③은 잠김(② 먼저)', (await s.post('/api/spot/view', { spot: 3, side: 'kr' }, fresh)).status === 409);
    check('[5] 수업용 사이트: 보고서 예시 글 없음', !('prefill' in (await s.get('/api/report', ok.json.token)).json));
  } finally { await s.stop(); }
  // 시연용 사이트(DEMO_SITE=1): ① 한 곳만 마쳐도 보고서가 열림
  const d = await startServer({ port: 3994, password: PASSWORD, env: { DEMO_SITE: '1' } });
  try {
    const tk = (await d.post('/api/login/student', { nickname: '시연학생' })).json.token;
    await d.post('/api/start', {}, tk);
    for (const side of ['kr', 'jp']) await d.post('/api/spot/view', { spot: 1, side }, tk);
    await d.post('/api/spot/ask', { spot: 1, side: 'kr', question: '강제 동원은 어떻게 설명하나요?' }, tk);
    await d.post('/api/spot/note', { spot: 1, text: '번역이 다르다.' }, tk);
    const r1 = await d.post('/api/spot/complete', { spot: 1 }, tk);
    const rep = await d.get('/api/report', tk);
    check('[5] 시연용 사이트: ① 한 곳만 마쳐도 보고서 열림', r1.json?.me?.reportUnlocked === true && rep.json?.unlocked === true && (await d.get('/api/info')).json?.demoSite === true);
    check('[5] 시연용 사이트: ① 다음엔 ⑤까지 모두 열림(③·⑤ 바로 보기 가능)', (await d.post('/api/spot/view', { spot: 3, side: 'kr' }, tk)).status === 200
      && (await d.post('/api/spot/view', { spot: 5, side: 'jp' }, tk)).status === 200);
    check('[5] 시연용 사이트: 보고서 처음 열면 칸마다 예시 글(prefill), 저장 전에는 보고서 없음', rep.json?.report === null
      && rep.json?.form?.fields?.every((f) => (Array.isArray(rep.json.prefill?.[f.key]) ? rep.json.prefill[f.key].length : String(rep.json.prefill?.[f.key] ?? '').trim())));
    const saved = await d.post('/api/report', { fields: rep.json.prefill, submit: true }, tk);
    check('[5] 시연용 예시 글은 그대로 제출 가능(필수 칸·안전 필터 통과)', saved.status === 200 && saved.json?.report?.status === 'submitted', JSON.stringify(saved.json));
    check('[5] 저장한 뒤에는 예시 글을 다시 주지 않음', !('prefill' in (await d.get('/api/report', tk)).json));
  } finally { await d.stop(); rmSync(dir, { recursive: true, force: true }); }
}

const stages = { unit: unitTests, llm: llmTests, 1: stage1, 2: stage2, 3: stage3, 4: stage4, 5: stage5 };
try {
  for (const fn of Object.values(stages)) await fn();
} catch (err) {
  check('테스트 실행 중 예외 없음', false, err.stack);
}
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 통과`);
process.exit(failed.length ? 1 : 0);
