// 특별보고관 별명 규칙 — 입장 화면(public/login.js)과 서버(lib/auth.js)가 함께 씁니다.
//  NFKC → 앞뒤 공백 제거 → 가운데 연속 공백은 하나로 → 2~10자
//  쓸 수 있는 글자: 한글·가나·한자·영문·숫자·공백·_ - ·  ('G3'처럼 모둠 번호와 같은 별명은 받지 않음)
export const NICK_MIN = 2;
export const NICK_MAX = 10;

const NICK_CHARS = /^[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー・A-Za-z0-9 _\-·]+$/u;
// 별명은 서버 저장소의 키가 되므로 객체가 원래 가진 이름(__proto__·toString·valueOf 등)은 받지 않음(대소문자 무시)
const RESERVED = new Set(Object.getOwnPropertyNames(Object.prototype).map((k) => k.toLowerCase()));

export const normalizeNickname = (raw) => String(raw ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');

export function checkNickname(raw) {
  const name = normalizeNickname(raw);
  const length = [...name].length;
  if (!length) return { error: '별명을 입력해 주세요.' };
  if (length < NICK_MIN) return { error: `별명은 ${NICK_MIN}자 이상으로 써 주세요.` };
  if (length > NICK_MAX) return { error: `별명은 ${NICK_MAX}자까지 쓸 수 있어요.` };
  if (/^G\d+$/i.test(name)) return { error: '모둠 번호(G3 등)와 같은 별명은 쓸 수 없어요.' };
  if (!NICK_CHARS.test(name)) return { error: '별명에는 한글·일본어·한자·영문·숫자·공백과 _ - · 만 쓸 수 있어요.' };
  if (RESERVED.has(name.toLowerCase())) return { error: '이 별명은 쓸 수 없어요. 다른 별명을 써 주세요.' };
  return { name };
}
