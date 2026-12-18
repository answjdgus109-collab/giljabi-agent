// 🔍 AI 검토관 — 특별보고관 보고서를 평가기준 4개(사실 · 근대화 연결 · 인권 평가 · 논리 구조)에 비추어 읽고,
// 빈 곳·약한 곳을 '질문으로만' 최대 3개 짚습니다.
//  - 학생 문장을 고쳐 쓰거나, 대신 쓸 문장·예시 문장을 주거나, 누가 옳은지 판정하지 않습니다.
//  - 서버가 모델 응답을 검사합니다: 질문 3개 이하 · 줄마다 질문 · 학생 글 15자 이상을 그대로 옮기지 않음 · 새 문단 없음.
//    어기면 아래 규칙으로 만든 기본 질문으로 바꿉니다. 키가 없거나 연결이 안 되면 기본 질문(데모)을 씁니다.

export const REVIEW_CRITERIA = [
  'Ⅰ 연대기적 사실에 오류가 없다',
  'Ⅱ 일본의 근대화와 하시마를 연결 지어 설명한다',
  'Ⅲ 하시마를 인권적 측면에서 평가한다',
  'Ⅳ·Ⅴ 분석 내용이 논리 구조를 가지고 서술되어 있다',
];

const MAX_Q = 3;
const COPY_LIMIT = 15;

export function reviewSystemPrompt() {
  return [
    '너는 「유엔 특별보고관: 하시마(군함도) 현지 방문 조사」 수업의 AI 검토관이다. 고등학생 특별보고관이 직접 쓴 보고서를 읽는다.',
    '',
    '[평가기준]',
    ...REVIEW_CRITERIA.map((c) => `- ${c}`),
    '',
    '[해야 할 일]',
    `- 평가기준에 비추어 비어 있거나 약한 곳을 찾아, 학생이 스스로 더 생각하게 하는 질문을 최대 ${MAX_Q}개 한다.`,
    '- 질문마다 어느 장(Ⅰ~Ⅴ)에 대한 질문인지 밝힌다. 예: "Ⅴ의 판단을 받쳐 주는 근거는 몇 가지인가요?"',
    '',
    '[하지 않을 일]',
    '- 학생 문장을 고쳐 쓰거나, 대신 쓸 문장·예시 문장·모범 답안을 주지 않는다.',
    '- 누가 옳은지, 어느 정부의 주장이 맞는지 판정하지 않는다.',
    '- 학생 글을 길게 따라 쓰지 않는다(10자 넘게 인용하지 않는다).',
    '- 새로운 사실·수치를 알려 주지 않는다.',
    '',
    '[답하는 형식]',
    `- 질문만 한 줄에 하나씩, 최대 ${MAX_Q}줄. 줄마다 "- "로 시작하고 물음표로 끝낸다. 다른 말(인사·설명·칭찬)은 쓰지 않는다.`,
  ].join('\n');
}

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// 학생 글을 15자 이상 그대로 옮겼는지
export function copiesStudent(output, studentTexts) {
  const out = norm(output);
  for (const t of studentTexts.map(norm)) {
    for (let i = 0; i + COPY_LIMIT <= t.length; i++) {
      if (out.includes(t.slice(i, i + COPY_LIMIT))) return true;
    }
  }
  return false;
}

// 모델 응답 검사. 통과하면 질문 목록, 어기면 null
export function parseReview(raw, studentTexts) {
  const lines = String(raw ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const questions = [];
  for (const line of lines) {
    const q = line.replace(/^([-•*·]|\d+[.)])\s*/, '').trim();
    if (!/[?？]$/.test(q)) return null;          // 질문이 아닌 줄(설명·새 문단)
    if (q.length > 160) return null;             // 문단처럼 긴 줄
    if (/예시\s?문장|모범\s?답|이렇게\s?(써|고쳐|바꿔)|다음과\s?같이\s?(써|고쳐)/.test(q)) return null;
    questions.push(q);
  }
  if (questions.length > MAX_Q) return null;
  if (copiesStudent(questions.join(' '), studentTexts)) return null;
  return questions;
}

const has = (text, re) => re.test(String(text ?? ''));
const empty = (v) => (Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim());

// 규칙으로 만드는 기본 질문(데모·대체용). 평가기준 순서대로, 장마다 하나씩 먼저 고릅니다.
export function fallbackQuestions(fields) {
  const f = fields ?? {};
  const bySection = [];
  const add = (sec, q) => bySection.push({ sec, q });

  if (empty(f.facts)) add('Ⅰ', 'Ⅰ이 비어 있어요. 두 AI 가이드가 모두 인정한 사실 가운데 보고서의 출발점으로 삼을 사실은 무엇인가요?');
  else {
    if (!has(f.facts, /(18|19|20)\d\d/)) add('Ⅰ', 'Ⅰ의 사실은 언제 있었던 일인가요? 연도를 자료 카드에서 확인해 볼 수 있을까요?');
    if (!has(f.facts, /외무성|외교부|내각관방|유네스코|UNESCO|위원회|재단|정부|증언|자료|발언|결정/i)) add('Ⅰ', 'Ⅰ의 사실은 어느 기관의 어떤 자료에서 확인했나요?');
  }

  if (empty(f.modern)) add('Ⅱ', 'Ⅱ가 비어 있어요. 메이지 시기의 근대화와 하시마는 어떻게 이어져 있나요?');
  else {
    if (!has(f.modern, /메이지|근대|산업|석탄/)) add('Ⅱ', 'Ⅱ에서 메이지 시기 근대화·석탄 산업과 하시마는 어떤 관계인가요?');
    if (!has(f.modern, /1910|1940|40년대|시기/)) add('Ⅱ', 'Ⅱ에서 세계유산이 소개하는 시기(~1910)와 1940년대는 어떻게 다르고, 그 차이는 무엇을 보여 주나요?');
  }

  if (empty(f.rights)) add('Ⅲ', 'Ⅲ의 평가는 어떤 기준(조항)을 근거로 하고 있나요?');
  if (empty(f.rightsEval)) add('Ⅲ', 'Ⅲ이 비어 있어요. 고른 조항과 탐방한 장소의 자료를 나란히 놓으면 무엇이 보이나요?');
  else {
    if (!has(f.rightsEval, /①|②|③|④|⑤|부두|수직갱|호안|사무소|30호동|장소|증언|자료/)) add('Ⅲ', 'Ⅲ에서 고른 조항은 어느 장소의 어떤 자료와 연결되나요?');
    if (!has(f.rightsEval, /가이드|물어|질문|출처|\[\d+\]/)) add('Ⅲ', 'AI 가이드에게 물어서 확인한 것은 무엇이고, 그 출처는 어디였나요?');
  }

  if (empty(f.divide)) add('Ⅳ', 'Ⅳ가 비어 있어요. 두 AI 가이드의 설명이 가장 크게 갈린 장면은 어디였나요?');
  if (empty(f.judge)) add('Ⅴ', 'Ⅴ가 비어 있어요. 특별보고관으로서 나의 판단은 무엇이고, 그 판단을 받쳐 주는 근거는 무엇인가요?');
  else {
    if (!has(f.judge, /근거|때문|자료|증언|조항|결정/) || norm(f.judge).length < 80) add('Ⅴ', 'Ⅴ의 판단을 받쳐 주는 근거는 몇 가지인가요? 다른 장소의 자료로 하나 더 찾을 수 있을까요?');
    if (!has(f.judge, /약한|한계|부족|반대|아직/)) add('Ⅴ', 'Ⅴ의 판단에서 아직 약하다고 느끼는 부분은 무엇인가요?');
    if (!has(f.judge, /정부|양국|두 나라|한국|일본/)) add('Ⅴ', '한국 정부와 일본 정부는 각각 Ⅴ의 판단에서 어떤 점에 동의하고 어떤 점에 반대할까요?');
  }

  const picked = [];
  const seen = new Set();
  for (const x of bySection) if (!seen.has(x.sec) && picked.length < MAX_Q) { picked.push(x.q); seen.add(x.sec); }
  for (const x of bySection) if (picked.length < MAX_Q && !picked.includes(x.q)) picked.push(x.q);
  if (!picked.length) {
    picked.push('보고서에서 가장 설득력 있는 근거는 무엇인가요? 그 근거를 반대 입장의 자료와 나란히 놓으면 어떻게 보이나요?',
      '피해자의 목소리는 보고서의 어느 장에서 들리나요?');
  }
  return picked;
}

// { questions, fallback, mock, replaced, error? }
export async function reviewReport({ form, fields, text, complete }) {
  const fallback = fallbackQuestions(fields);
  const studentTexts = form.fields.filter((f) => !f.multi && !f.tags).map((f) => fields[f.key]).filter(Boolean);
  const live = await complete(reviewSystemPrompt(), [{ role: 'user', content: `[특별보고관 보고서]\n${text}` }], { temperature: 0.2 });
  if (!live?.text) return { questions: fallback, fallback, mock: true, replaced: false, ...(live?.error ? { error: live.error } : {}) };
  const parsed = parseReview(live.text, studentTexts);
  if (!parsed) return { questions: fallback, fallback, mock: false, replaced: true };
  return { questions: parsed, fallback, mock: false, replaced: false };
}
