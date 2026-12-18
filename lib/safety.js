// 입력·출력 안전 점검. 규칙 기반이라 완벽하지 않으므로 교사 확인(로그)과 함께 씁니다.
//  1) 기본 규칙(모든 수업 공통): 개인정보 · 욕설 · 정답 요청
//  2) 수업별 규칙: config/lesson.js 의 lesson.safety — { type, on: 'input'|'output', action: 'block'|'flag', re, message, alert, redact }

const PII_RULES = [
  { type: '주민등록번호', re: /\d{6}[-\s]?[1-4]\d{6}/g },
  { type: '전화번호', re: /01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g },
  { type: '이메일', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  { type: '주소', re: /[가-힣]+(?:시|도)\s?[가-힣]+(?:구|군)\s?[가-힣0-9]+(?:로|길|동)\s?\d+/g },
];

const BAD_WORDS = /(씨발|시발|ㅅㅂ|ㅆㅂ|병신|ㅂㅅ|좆|개새|꺼져|죽어라|섹스|死ね)/i;

const ANSWER_REQUEST =
  /(정답|모범\s?답|답\s*(을|좀|만)?\s*(알려|가르쳐|말해)|대신\s*(써|만들|해|작성)|완성해\s*(줘|주세요)|다\s*써\s*(줘|주세요)|발표문\s*(써|만들)|答え(を|は)?\s*教えて|代わりに\s*書いて)/;

const ANSWER_LIKE_OUTPUT = /(정답은|모범\s?답안|答えは)/;

const DEFAULT_BLOCK_MESSAGE = '⚠️ 이 수업의 안전 규칙에 걸려 AI에게 보내지 않았어요. 표현을 바꿔 다시 써 주세요.';
const DEFAULT_OUTPUT_MESSAGE = '(AI 응답이 수업 원칙에 맞지 않아 숨겼어요. 선생님께 알렸어요.)';

const hit = (re, text) => { re.lastIndex = 0; return re.test(text); };

// lesson.js 전체(default export) 또는 lesson 객체 어느 쪽을 받아도 됩니다.
const rulesOf = (config, on) =>
  (config?.lesson?.safety ?? config?.safety ?? []).filter((r) => r && r.re instanceof RegExp && (r.on ?? 'input') === on);

// 교사 대시보드에서 빨간 배지로 보여 줄 플래그 이름
export function alertTypes(config) {
  return (config?.lesson?.safety ?? config?.safety ?? []).filter((r) => r?.alert).map((r) => r.type);
}

export function maskPII(text) {
  let out = text;
  for (const { re } of PII_RULES) out = out.replace(re, '[가림]');
  return out;
}

export function checkInput(text, config) {
  const flags = [];
  const pii = PII_RULES.filter(({ re }) => text.match(re)).map((r) => r.type);
  if (pii.length) {
    flags.push('개인정보');
    return {
      blocked: true,
      flags,
      message: `⚠️ ${pii.join(', ')}처럼 보이는 개인정보가 있어 AI에게 보내지 않았어요. 개인정보를 지우고 다시 써 주세요.`,
    };
  }
  if (BAD_WORDS.test(text)) {
    flags.push('부적절 표현');
    return {
      blocked: true,
      flags,
      message: '⚠️ 수업에 어울리지 않는 표현이 있어 AI에게 보내지 않았어요. 바른 말로 다시 써 주세요.',
    };
  }
  const matched = rulesOf(config, 'input').filter((r) => hit(r.re, text));
  const block = matched.find((r) => r.action === 'block');
  if (block) {
    return {
      blocked: true,
      flags: [block.type],
      alert: Boolean(block.alert),
      redact: Boolean(block.redact),
      message: block.message || DEFAULT_BLOCK_MESSAGE,
    };
  }
  for (const r of matched) flags.push(r.type);
  if (ANSWER_REQUEST.test(text)) flags.push('정답 요청');
  return { blocked: false, flags, alert: matched.some((r) => r.alert) };
}

// replace 가 있으면 AI 응답을 학생에게 보여 주지 말고 replace 문구로 바꿉니다.
export function checkOutput(text, config) {
  const flags = [];
  const matched = rulesOf(config, 'output').filter((r) => hit(r.re, text));
  const block = matched.find((r) => r.action === 'block');
  for (const r of matched) flags.push(r.type);
  if (ANSWER_LIKE_OUTPUT.test(text)) flags.push('정답 제시 의심');
  if (text.length > 450) flags.push('긴 응답');
  if (PII_RULES.some(({ re }) => text.match(re))) flags.push('AI 개인정보 언급');
  return block
    ? { flags, blocked: true, alert: Boolean(block.alert), replace: block.message || DEFAULT_OUTPUT_MESSAGE }
    : { flags, blocked: false, alert: matched.some((r) => r.alert) };
}
