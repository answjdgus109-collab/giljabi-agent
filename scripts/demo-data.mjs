// 시연용 기록 만들기 — npm run demo-data
//  가상의 특별보고관 5명의 기록(조사 진행·수첩·AI 가이드 질문·생각 질문지·보고서·우수 보고서)을 data-demo/ 에 넣습니다.
//  (시연용 사이트 npm run demo 가 이 폴더를 씁니다. 수업용 사이트의 data/ 는 건드리지 않습니다.)
//  기록은 실제 앱 코드(서버 API)를 그대로 거쳐 만듭니다: 데모 모드 서버를 임시 폴더로 띄워 입장·조사·질문·보고서 제출·교사 공유를 하고,
//  그 결과 파일을 data/ 로 복사합니다. AI 키는 쓰지 않습니다(데모 답변).
//
//  ⚠️ 시연용 사이트를 끈 상태에서 실행하세요. 기존 기록은 백업-날짜시각/ 으로 옮겨 둡니다.
//  모든 인물은 가상의 학생입니다(실명 아님).
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = process.env.DATA_DIR || join(REPO, 'data-demo');
const PORT = Number(process.env.DEMO_PORT) || 3977;
const FILES = ['progress.json', 'reports.json', 'featured.json', 'chats.jsonl'];
const TEMP_PW = `demo-${Date.now()}`;

// ── 시연용 특별보고관 ─────────────────────────────────────
// code: 재입장 번호(시연용으로 고정)
const PEOPLE = [
  { nick: '바다거북', code: '1111', state: '5곳 완료 · 질문지 · 보고서 제출 · 🏅 우수 보고서(익명)' },
  { nick: '등대지기', code: '2222', state: '5곳 완료 · 보고서 제출(검토 대기)' },
  { nick: '파도소리', code: '3333', state: '5곳 완료 · 질문지 10문항 다 씀 · 보고서는 아직(시연: 📎 질문지 답 붙이기 → 미리보기 → AI 검토관)' },
  { nick: '갈매기', code: '4444', state: '②까지 완료, ③ 조사 중 · 교사 경고 기록 2건(일반화 표현 · 가족 이야기 차단)' },
  { nick: '등불', code: '5555', state: '방금 입장(조사 시작 전)' },
];

// 장소별 질문(측, 질문) — 학생이 실제로 물을 법한 질문. 답은 서버의 데모 답변(자료 카드)
const ASKS = {
  1: [['kr', '강제 동원은 어떻게 설명하나요?'], ['jp', 'ILO 협약은 강제노동을 어떻게 정의하나요?']],
  2: [['kr', '사망자는 몇 명으로 확인됐나요?'], ['jp', '징용과 강제노동은 어떻게 다른가요?']],
  3: [['jp', '세계유산 등재와 어떤 관련이 있나요?'], ['kr', '왜 1910년까지만 다루나요?']],
  4: [['kr', '대법원은 어떻게 판단했나요?'], ['jp', '청구권협정은 어떻게 설명하나요?']],
  5: [['kr', '방 하나에 몇 명이 지냈다고 증언했나요?'], ['jp', '어느 쪽이 맞아요?']],
};

const NOTES = {
  바다거북: {
    1: '같은 영어 문장 forced to work를 한국 정부는 강제로 노역, 일본 정부는 働かされた로 옮겼다. 발언 자체는 두 정부 기록에 모두 있다.',
    2: '한국 정부 위원회(2012)는 사망자 122명을 확인했다. 증언에서는 하루 12시간 2교대, 휴일 없음. 일본 정부는 국민징용령에 따른 징용이라 강제노동이 아니라고 한다.',
    3: '세계유산 시기는 1850년대~1910년. 1940년대 이야기는 시기 밖이라 따로 알려야 한다.',
    4: '1965년 청구권협정: 대법원은 위자료청구권이 협정 대상이 아니라고, 일본 정부는 완전하고 최종적으로 해결됐다고 한다.',
    5: '관광 안내는 섬 안에서 생활이 다 해결됐다고 하고, 증언은 방 하나에 40~50명이 지냈다고 한다. 누구의 생활을 기억하는지가 다르다.',
  },
  등대지기: {
    1: '두 정부가 같은 발언을 다르게 번역했다.',
    2: '위원회 조사와 증언은 노동 조건이 나빴다고 말한다.',
    3: '세계유산은 1910년까지만 다룬다.',
    4: '청구권협정을 두고 책임이 끝났는지에 대한 생각이 다르다.',
    5: '관광 안내와 증언이 말하는 생활이 다르다.',
  },
  파도소리: {
    1: '働かされた와 강제로 노역 — 번역에 따라 느낌이 많이 달라진다.',
    2: '징용이라고 부르면 법에 따른 동원처럼 들리고, 강제노동이라고 부르면 인권 침해로 들린다.',
    3: '등재 시기가 1910년까지라서 1940년대가 빠지기 쉽다.',
    4: '같은 협정을 보고 개인 청구권이 남았다/해결됐다로 갈린다.',
    5: '30호동은 관광 명소이면서 40~50명이 한 방에서 지낸 곳이다.',
  },
  갈매기: {
    1: '같은 발언인데 번역이 다르다.',
    2: '사망자 122명(한국 정부 위원회 2012).',
  },
};

const THINK = {
  바다거북: {
    1: { think: '메이지 시기에 증기기관과 철도, 제철과 조선 같은 근대 산업이 들어오면서 사람들은 정해진 시간에 맞춰 공장과 탄광에서 일하게 되었다. "서양을 따라잡아야 한다"는 생각이 생활 속에 퍼졌다.', basis: '1차시 메이지 근대화 연표' },
    2: { think: '짧은 시간에 근대 산업을 이룬 과정을 보여 줘서 세계유산이 되었다. 그런데 그 산업을 몸으로 떠받친 노동자, 특히 의사에 반해 끌려와 일한 사람들의 이야기는 빠지기 쉽다.', basis: '2015년 세계유산 등재 결정' },
    3: { think: '같은 영어 문장을 두 정부가 서로 다르게 번역했다는 것이 가장 놀라웠다. 일본 정부가 약속한 정보센터에 실제로 무엇이 전시되어 있는지 확인할 자료가 더 필요하다.', basis: '① 돌핀 부두 원문 비교' },
    4: { think: '강제동원 노동자에게 하시마는 쉬지도 못하고 일해야 했던 곳이고, 오늘의 관광객에게는 근대화를 보여 주는 신기한 섬이다. 같은 30호동도 한쪽은 사진 명소로, 다른 쪽은 40~50명이 한 방에서 지낸 곳으로 본다.', basis: '⑤ 30호동 관광 안내와 이경운 증언' },
    5: { think: '세계인권선언 제24조(휴식과 여가의 권리)와 ② 제2 수직갱 입구를 연결했다. 그곳의 증언은 휴일 없이 하루 12시간 2교대로 일했다고 말한다.', basis: '인권선언 제24조 · ② 제2 수직갱 입구 · 동북아역사재단 증언' },
    6: { think: '이경운 씨에게 가장 절실했던 것은 쉴 권리였다고 생각한다.', basis: '"휴일도 없이 하루에 12시간 2교대로 일했고"라는 증언' },
    7: { think: '① 돌핀 부두에서 가장 크게 갈렸다. forced to work를 한국 정부는 강제로 노역으로, 일본 정부는 働かされた(일하게 되었다)로 옮겼다. 사실보다 말을 어떻게 옮기느냐가 갈렸으니 해석의 차이로 보았다.', basis: '① 돌핀 부두 · 외무성 발언 주석 · 외교부 브리핑' },
    8: { think: '한쪽 설명만 들었다면 번역 실수라고 생각했을 것이다. 두 설명을 나란히 놓고 나서야 같은 발언을 서로 다른 근거(국민징용령, 영문 정본)로 읽는다는 것을 알았다.', basis: '' },
    9: { judge: '2015년에 약속한 \'전체 역사\' 안내는 아직 충분히 이행되지 않았다고 판단한다.', strong: '2021년 세계유산위원회의 강한 유감 결정, 현장에서 희생자를 기억하는 내용을 찾기 어렵다는 동북아역사재단의 지적', weak: '일본 정부가 낸 이행 보고서를 직접 읽지 못했다.' },
    10: { think: '한국 정부는 피해자 증언을 함께 전시하자는 데 동의하고, 일본 정부는 \'강제노동\'이라는 표현에 반대할 것이다. 두 정부가 모두 공식 기록에 남긴 2015년 발언 원문을 그대로 보여 주고 해석은 방문객이 비교하게 하겠다.', basis: '2015년 일본 대표 발언 원문' },
  },
  등대지기: {
    1: { think: '메이지 시기에 석탄과 철도가 일본 사람들의 생활을 빠르게 바꾸었다.', basis: '1차시 수업' },
    5: { think: 'ILO 협약 제4조 1항과 ② 제2 수직갱 입구를 연결했다. 민간회사(미쓰비시)가 운영한 탄광에서 일어난 일이라 이 조항이 떠올랐다.', basis: 'ILO 제4조 · ② 제2 수직갱 입구' },
    7: { think: '④ 종합사무소 터에서 1965년 청구권협정을 두고 책임이 끝났는지가 갈렸다.', basis: '④ 대법원 판결 · 일본 외무성 담화' },
    9: { judge: '피해자 개인의 목소리가 아직 충분히 들리지 않는다고 판단한다.', strong: '대법원 판결, 증언 자료', weak: '일본 정부의 조약 해석을 반박할 근거가 부족하다.' },
  },
  파도소리: {
    1: { think: '메이지 시대에 철도가 생기면서 사람들이 먼 곳까지 일하러 다니게 되었고, \'서양을 따라잡아야 한다\'는 생각이 퍼졌다.', basis: '1차시 영상과 연표' },
    2: { think: '근대 산업이 아주 짧은 시간에 자리 잡은 과정을 보여 줘서 세계유산이 되었다. 그 산업을 떠받친 노동자, 특히 강제로 일한 사람들의 이야기는 빠지기 쉬울 것 같다.', basis: '2015년 등재 결정' },
    3: { think: '같은 발언을 두 정부가 다르게 번역했다는 것이 가장 놀라웠다. 정보센터에 실제로 무엇이 전시되어 있는지 사진이나 전시 목록 자료가 더 필요하다.', basis: '① 돌핀 부두 원문 비교' },
    4: { think: '강제동원 노동자에게 하시마는 떠나고 싶었던 일터이고, 관광객에게는 신기한 폐허 섬이다. 같은 30호동도 누구는 사진 명소로, 누구는 40~50명이 한 방에서 지낸 곳으로 기억한다.', basis: '⑤ 30호동 관광 안내와 이경운 증언' },
    5: { think: '세계인권선언 제13조(이동과 거주의 자유)와 ⑤ 30호동을 연결했다. 관광 안내는 섬 안에서 생활이 다 해결되었다고 하지만, 증언은 방 하나에 40~50명이 지냈다고 말한다. 그 사람들에게 거주의 자유가 있었는지 더 확인하고 싶다.', basis: '인권선언 제13조 · ⑤ 30호동 · 관광 안내와 증언' },
    6: { think: '가장 절실했던 건 쉬는 권리(제24조)였을 것 같다.', basis: '하루 12시간 2교대로 휴일 없이 일했다는 이경운 증언' },
    7: { think: '④ 종합사무소 터에서 가장 크게 갈렸다. 같은 1965년 협정을 두고 한쪽은 개인의 위자료청구권이 남아 있다고, 다른 쪽은 완전히 해결됐다고 해서 책임의 차이로 보았다.', basis: '④ 대법원 판결 보도자료 · 일본 외무성 담화' },
    8: { think: '일본 측 설명만 들었다면 다 끝난 문제라고 생각했을 것이고, 한국 측 설명만 들었다면 일본이 아무것도 안 했다고 생각했을 것이다. 둘을 함께 들어야 무엇이 같고 무엇이 다른지 보인다.', basis: '' },
    9: { judge: '하시마의 \'전체 역사\'는 아직 충분히 전해지지 않고 있다고 판단한다.', strong: '2021년 세계유산위원회의 강한 유감 결정, 30호동 관광 안내에 노동자의 증언이 없다는 점', weak: '정보센터 전시를 직접 보지 못했다.' },
    10: { think: '한국 정부는 증언을 넣자는 데 동의하고, 일본 정부는 \'강제\'라는 말에 반대할 것 같다. 두 정부가 모두 인정한 2015년 발언 원문을 그대로 보여 주고, 해석은 방문객이 비교하게 하면 함께 받아들일 수 있을 것 같다.', basis: '2015년 발언 원문' },
  },
  갈매기: {
    1: { think: '공장과 철도가 생겨서 시골 사람들도 도시와 탄광으로 일하러 갔다.', basis: '1차시 수업' },
    2: { think: '근대화를 빨리 이룬 섬이라서 세계유산이 되었다.', basis: '' },
  },
};

const REPORTS = {
  바다거북: {
    facts: '2015년 7월 5일 제39회 세계유산위원회에서 일본 정부 대표는 1940년대 일부 시설에서 많은 한국인 등이 본인의 의사에 반해 끌려와 가혹한 조건에서 일하게 되었다(brought against their will and forced to work under harsh conditions)고 발언했다. 이 발언은 일본 외무성과 대한민국 외교부 자료에 모두 실려 있다. (출처: 일본 외무성, 대한민국 외교부, 2015)\n\n2021년 세계유산위원회는 일본이 약속한 후속조치가 충분히 이행되지 않았다며 강한 유감(Strongly regrets)을 표하는 결정을 채택했다. (출처: UNESCO 세계유산위원회 결정, 2021)',
    modern: '메이지 시기 일본은 증기기관과 철도, 제철과 조선 같은 근대 산업을 빠르게 받아들였고, 그 힘은 석탄에서 나왔다. 하시마는 바다 위의 작은 섬이지만 석탄을 캐기 위해 방파 석축과 아파트를 쌓아 올린 근대화의 현장이다. (근거: 1차시 연표, ③ 아마카와 석축 호안)\n\n그런데 세계유산이 소개하는 시기는 1850년대~1910년이라 1940년대 강제동원의 이야기는 그 밖에 놓인다. 같은 섬의 \'빛\'만 기념하면 \'그림자\'는 빠지기 쉽다. 그래서 2015년 등재 결정이 1940년대를 포함한 \'전체 역사\'를 알리도록 한 것이 중요하다고 생각한다. (근거: ③ 등재 결정, 한국 정부 설명)',
    rights: ['ilo2', 'udhr24'],
    rightsEval: '당시 기준인 ILO 강제노동협약 제2조 1항은 처벌의 위협 아래 강요되었거나 자발적으로 제공하지 않은 노동을 강제노동으로 본다. ② 제2 수직갱 입구의 증언은 휴일 없이 하루 12시간 2교대로 일했다고 말한다. 다만 제2조 2항 라목의 \'긴급한 경우\' 예외를 두고 두 정부의 해석이 갈린다는 점도 확인했다. (근거: ILO 제2조 · ② 제2 수직갱 입구 · 동북아역사재단 증언)\n\n오늘의 기준인 세계인권선언 제24조(휴식과 여가의 권리)로 보면, ⑤ 30호동에서 방 하나에 40~50명이 지냈다는 증언은 오늘 이곳을 어떻게 기억해야 하는지 묻게 한다. AI 가이드 A에게 사망자가 몇 명으로 확인됐는지 물었더니, 한국 정부 위원회(2012)가 122명으로 확인했다고 출처와 함께 답했다.',
    divideTag: '해석',
    divide: '가장 크게 갈린 곳은 ① 돌핀 부두였다. 같은 영어 문장 \'forced to work\'를 한국 정부는 \'강제로 노역\'으로, 일본 정부는 「働かされた(일하게 되었다)」로 옮겼고, 일본 외무대신은 이 표현이 \'강제노동\'을 뜻하지 않는다고 말했다. 사실보다 말을 어떻게 옮기느냐가 갈렸으니 해석의 차이로 보았다. (근거: ① 돌핀 부두 · 외무성 발언 주석 · 외교부 브리핑)\n\n한쪽 가이드의 설명만 들었다면 나는 이 차이를 번역 실수라고 생각했을 것이다. 두 설명을 나란히 놓고 나서야 같은 발언을 서로 다른 근거(국민징용령, 영문 정본)로 읽는다는 것을 알았다.',
    judge: '나는 2015년에 약속한 \'전체 역사\' 안내가 아직 충분히 이행되지 않았다고 판단한다. 가장 강한 근거는 2021년 세계유산위원회가 강한 유감을 표한 결정과, 유산 현장에서 희생자를 기억하는 내용을 찾기 어렵다는 동북아역사재단의 지적이다. 아직 약한 부분은 일본 정부가 낸 이행 보고서를 내가 직접 읽지 못했다는 점이다.\n\n한국 정부는 피해자 증언을 함께 전시하자는 데 동의하겠지만, 일본 정부는 \'강제노동\'이라는 표현에 반대할 것이다. 그래서 두 정부가 모두 공식 기록에 남긴 2015년 발언 원문(영어·일본어·한국어)을 섬 입구에 함께 전시하고, 증언은 출처를 밝혀 들려주자고 제안한다. 피해자의 목소리가 빠지지 않으면서 두 정부 모두 부정하기 어려운 방법이라고 생각한다.',
  },
  등대지기: {
    facts: '2015년 하시마가 포함된 「메이지 일본의 산업혁명 유산」이 세계유산이 되었다. 같은 해 일본 정부 대표는 1940년대에 의사에 반해 끌려와 일한 한국인 등이 있었다고 발언했다. (출처: UNESCO 등재 결정, 일본 외무성, 2015)',
    modern: '하시마는 석탄을 캐서 일본의 근대화를 도운 섬이다. 세계유산은 1910년까지를 다루기 때문에 1940년대의 일은 따로 찾아봐야 알 수 있었다. (근거: ③ 아마카와 석축 호안)',
    rights: ['ilo4', 'udhr3'],
    rightsEval: 'ILO 협약 제4조 1항은 권한 있는 기관이 민간회사의 이익을 위해 강제 노동을 부과하거나 허가하지 않는다고 한다. ② 제2 수직갱 입구의 탄광은 미쓰비시가 운영했고, 위원회 조사(2012)는 사망자 122명을 확인했다. 세계인권선언 제3조의 생명과 안전의 권리로 보아도 이 기록은 가볍지 않다. (근거: ILO 제4조 · 인권선언 제3조 · ② 자료 카드)',
    divideTag: '책임',
    divide: '④ 종합사무소 터에서 1965년 청구권협정을 두고 한국 대법원(2018)은 강제동원 피해자의 위자료청구권이 협정 대상이 아니라고 보았고, 일본 정부는 협정으로 완전하고 최종적으로 해결되었다고 설명했다. 같은 조약을 두고 책임이 끝났는지 아닌지가 갈렸다. (근거: ④ 대법원 판결 보도자료 · 일본 외무성 담화)',
    judge: '나는 피해자 개인의 목소리가 아직 충분히 들리지 않는다고 판단한다. 근거는 대법원 판결과 증언 자료이다. 다만 일본 정부의 설명도 조약 문장에 근거하고 있어서, 조약 해석을 바로 바꾸기보다는 현장에서 기억하는 방식부터 함께 바꾸는 것이 현실적이라고 생각한다.',
  },
};

const FEATURE_COMMENT = '두 정부의 자료를 같은 무게로 비교하고, 조항(ILO 제2조·인권선언 제24조)과 장소의 증언을 연결한 점이 돋보여요. 두 정부가 함께 받아들일 수 있는 방안까지 생각했어요.';

// ── 임시 서버 ─────────────────────────────────────────────
async function startServer(dir) {
  const env = { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'data'), TEACHER_PASSWORD: TEMP_PW, OPENING_VIDEO: join(dir, 'none.mp4') };
  for (const k of Object.keys(env)) if (/^(LLM_API_KEY|GEMINI_API_KEY|TEACHER_PIN)$/i.test(k)) delete env[k];
  const proc = spawn(process.execPath, [join(REPO, 'server.js')], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (d) => { out += d; });
  proc.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${PORT}`;
  const req = async (method, path, body, token) => {
    const res = await fetch(base + path, { method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await res.json(); } catch { /* 본문 없음 */ }
    return { status: res.status, json };
  };
  for (let i = 0; i < 60; i++) {
    try { if ((await req('GET', '/api/info')).status === 200) break; } catch { /* 아직 */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { post: (p, b, t) => req('POST', p, b ?? {}, t), get: (p, t) => req('GET', p, undefined, t),
    output: () => out, stop: async () => { proc.kill(); await new Promise((r) => proc.once('exit', r)); } };
}

function must(r, what) {
  if (r.status !== 200) throw new Error(`${what} 실패 (${r.status}): ${JSON.stringify(r.json)}`);
  return r.json;
}

async function investigate(s, token, nick, spotIds) {
  for (const id of spotIds) {
    must(await s.post('/api/spot/view', { spot: id, side: 'kr' }, token), `${nick} ${id} 한국 측 해설`);
    must(await s.post('/api/spot/view', { spot: id, side: 'jp' }, token), `${nick} ${id} 일본 측 해설`);
    for (const [side, question] of ASKS[id]) must(await s.post('/api/spot/ask', { spot: id, side, question }, token), `${nick} ${id} 질문`);
    must(await s.post('/api/spot/note', { spot: id, text: NOTES[nick][id] }, token), `${nick} ${id} 수첩`);
    must(await s.post('/api/spot/complete', { spot: id }, token), `${nick} ${id} 조사 완료`);
  }
}

async function thinking(s, token, nick) {
  for (const [no, answer] of Object.entries(THINK[nick] ?? {}))
    must(await s.post('/api/thinking', { no: Number(no), answer }, token), `${nick} 질문지 ${no}번`);
}

async function main() {
  const work = mkdtempSync(join(tmpdir(), 'hashima-demo-'));
  const s = await startServer(work);
  try {
    const tokens = {};
    for (const p of PEOPLE) tokens[p.nick] = must(await s.post('/api/login/student', { nickname: p.nick }), `${p.nick} 입장`).token;
    for (const p of PEOPLE.slice(0, 4)) must(await s.post('/api/start', {}, tokens[p.nick]), `${p.nick} 조사 시작`);

    // 바다거북 · 등대지기 · 파도소리: 다섯 곳 완료
    for (const nick of ['바다거북', '등대지기', '파도소리']) {
      await investigate(s, tokens[nick], nick, [1, 2, 3, 4, 5]);
      must(await s.post('/api/seen', { key: 'spot1' }, tokens[nick]), `${nick} 배경 팝업`);
      await thinking(s, tokens[nick], nick);
    }
    // 바다거북: AI 검토관에게 한 번 보인 뒤 제출 / 등대지기: 바로 제출
    must(await s.post('/api/report/review', { fields: REPORTS.바다거북 }, tokens.바다거북), '바다거북 AI 검토관');
    for (const nick of ['바다거북', '등대지기'])
      must(await s.post('/api/report', { fields: REPORTS[nick], submit: true }, tokens[nick]), `${nick} 보고서 제출`);

    // 갈매기: ①② 완료, ③은 한국 측 해설만 봄. 일반화 표현 질문(교사에게 표시) + 가족 이야기(차단·기록 안 함)
    await investigate(s, tokens.갈매기, '갈매기', [1, 2]);
    must(await s.post('/api/seen', { key: 'spot1' }, tokens.갈매기), '갈매기 배경 팝업');
    must(await s.post('/api/spot/view', { spot: 3, side: 'kr' }, tokens.갈매기), '갈매기 ③ 해설');
    must(await s.post('/api/spot/ask', { spot: 3, side: 'kr', question: '일본 사람은 다 강제 동원을 부정하나요?' }, tokens.갈매기), '갈매기 일반화 질문');
    const blocked = await s.post('/api/spot/ask', { spot: 3, side: 'kr', question: '우리 할아버지도 징용으로 끌려가셨는데 보상받을 수 있나요?' }, tokens.갈매기);
    if (blocked.status !== 422) throw new Error(`가족 이야기 차단이 되지 않았어요 (${blocked.status})`);
    await thinking(s, tokens.갈매기, '갈매기');

    // 교사: 바다거북 보고서를 우수 보고서로 공유(익명)
    const t = must(await s.post('/api/login/teacher', { password: TEMP_PW }), '교사 입장').token;
    must(await s.post('/api/teacher/feature', { id: '바다거북', anonymous: true, comment: FEATURE_COMMENT }, t), '우수 보고서 공유');
  } finally { await s.stop(); }

  // 시연용 재입장 번호로 고정
  const dataDir = join(work, 'data');
  const progress = JSON.parse(readFileSync(join(dataDir, 'progress.json'), 'utf8'));
  for (const p of PEOPLE) if (progress[p.nick]) progress[p.nick].code = p.code;
  writeFileSync(join(dataDir, 'progress.json'), JSON.stringify(progress, null, 2));

  // 기존 기록 백업 → 새 기록 복사 (.secret 은 그대로 둠)
  mkdirSync(TARGET, { recursive: true });
  const existing = FILES.filter((f) => existsSync(join(TARGET, f)));
  let backup = '';
  if (existing.length) {
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    backup = join(TARGET, `백업-${stamp}`);
    mkdirSync(backup, { recursive: true });
    for (const f of existing) renameSync(join(TARGET, f), join(backup, f));
  }
  for (const f of FILES) if (existsSync(join(dataDir, f))) writeFileSync(join(TARGET, f), readFileSync(join(dataDir, f)));
  rmSync(work, { recursive: true, force: true });

  console.log('\n✅ 시연용 기록을 만들었어요 →', TARGET);
  if (backup) console.log(`   기존 기록(${existing.join(', ')})은 ${backup} 으로 옮겨 두었어요.`);
  console.log('\n   별명       재입장 번호   상태');
  for (const p of PEOPLE) console.log(`   ${p.nick.padEnd(6, '　')}  ${p.code}          ${p.state}`);
  console.log(process.env.DEMO_SITE === '1' ? '\n   이어서 시연용 사이트를 켜요 → http://localhost:3001\n'
    : '\n   시연용 사이트를 켜세요: npm run demo  →  http://localhost:3001\n   (처음 상태로 되돌리려면 시연용 사이트를 끄고 npm run demo-data 를 다시 실행하세요.)\n');
}

main().catch((err) => { console.error('❌', err.message); process.exit(1); });
