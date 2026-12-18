// 입장(로그인) — 학생은 특별보고관 번호만, 교사는 .env 의 TEACHER_PASSWORD 로 들어옵니다.
//  토큰 = base64url(내용).서명(HMAC) → 서버 재시작 후에도 유지, 서버 메모리에 세션을 두지 않음
import { createHmac, timingSafeEqual, createHash } from 'node:crypto';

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

  // 특별보고관 번호: '2-15'(반-번호) 또는 'G3'(모둠). 그 밖의 글자(이름 등)는 받지 않습니다.
  function parseStudentId(raw) {
    const s = String(raw ?? '').normalize('NFKC').trim().toUpperCase().replace(/\s+/g, '');
    let m = s.match(/^(\d{1,2})-(\d{1,2})$/);
    if (m) {
      const [c, n] = [Number(m[1]), Number(m[2])];
      if (c >= 1 && c <= ids.maxClass && n >= 1 && n <= ids.maxNumber) return { id: `${c}-${n}`, kind: 'class' };
      return null;
    }
    m = s.match(/^G(\d{1,2})$/);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= ids.maxGroup) return { id: `G${Number(m[1])}`, kind: 'group' };
    return null;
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

  return { issue, verify, parseStudentId, teacherEnabled, checkPassword, tooManyFailures, recordFailure, fromRequest };
}
