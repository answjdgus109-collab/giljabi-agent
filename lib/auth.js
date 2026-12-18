// 입장(로그인) — 학생은 별명 또는 모둠, 교사는 .env 의 TEACHER_PASSWORD 로 들어옵니다.
//  토큰 = base64url(내용).서명(HMAC) → 서버 재시작 후에도 유지, 서버 메모리에 세션을 두지 않음
import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import { checkNickname } from '../public/nickname.js';

const b64 = (s) => Buffer.from(s).toString('base64url');
const TOKEN_DAYS = 2;

export function createAuth({ secret, ids, teacherPassword }) {
  const sign = (body) => createHmac('sha256', secret).update(body).digest('base64url');

  function issue(payload) {
    const body = b64(JSON.stringify({ ...payload, exp: Date.now() + TOKEN_DAYS * 86_400_000 }));
    return `${body}.${sign(body)}`;
  }

  function verify(token) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const expected = Buffer.from(sign(body));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return data.exp > Date.now() ? data : null;
    } catch { return null; }
  }

  // 별명 입장: public/nickname.js 규칙. → { id, kind: 'nick' } 또는 { error }
  function parseNickname(raw) {
    const r = checkNickname(raw);
    return r.error ? r : { id: r.name, kind: 'nick' };
  }

  // 모둠 입장: 'G3'. 그 밖의 값은 별명 규칙으로 봅니다(예전 '2-15' 기록도 같은 값으로 이어짐).
  function parseStudentId(raw) {
    const m = String(raw ?? '').normalize('NFKC').trim().match(/^G\s*(\d{1,2})$/i);
    if (!m) return parseNickname(raw);
    const g = Number(m[1]);
    return g >= 1 && g <= ids.maxGroup ? { id: `G${g}`, kind: 'group' } : { error: `모둠은 G1~G${ids.maxGroup}만 있어요.` };
  }

  const hash = (v) => createHash('sha256').update(String(v)).digest();
  const teacherEnabled = Boolean(teacherPassword);
  const checkPassword = (given) => teacherEnabled && timingSafeEqual(hash(given), hash(teacherPassword));

  // 교사 비밀번호 무차별 대입 방지: IP별 1분에 5회 실패까지
  const failures = new Map();
  function tooManyFailures(ip) {
    const now = Date.now();
    const list = (failures.get(ip) ?? []).filter((t) => now - t < 60_000);
    failures.set(ip, list);
    return list.length >= 5;
  }
  const recordFailure = (ip) => failures.set(ip, [...(failures.get(ip) ?? []), Date.now()]);

  function fromRequest(req) {
    const header = req.headers.authorization || '';
    return verify(header.startsWith('Bearer ') ? header.slice(7) : '');
  }

  return { issue, verify, parseStudentId, parseNickname, teacherEnabled, checkPassword, tooManyFailures, recordFailure, fromRequest };
}
