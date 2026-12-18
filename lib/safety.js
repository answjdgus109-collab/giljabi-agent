// 입력·출력 안전 점검. 규칙 기반이라 완벽하지 않으므로 교사 확인(로그)과 함께 씁니다.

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

export function maskPII(text) {
  let out = text;
  for (const { re } of PII_RULES) out = out.replace(re, '[가림]');
  return out;
}

export function checkInput(text) {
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
  if (ANSWER_REQUEST.test(text)) flags.push('정답 요청');
  return { blocked: false, flags };
}

export function checkOutput(text) {
  const flags = [];
  if (ANSWER_LIKE_OUTPUT.test(text)) flags.push('정답 제시 의심');
  if (text.length > 450) flags.push('긴 응답');
  if (PII_RULES.some(({ re }) => text.match(re))) flags.push('AI 개인정보 언급');
  return { flags };
}
