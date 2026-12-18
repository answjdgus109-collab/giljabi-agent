// 저장소 — 교사 PC의 data/ 폴더에 JSON 파일로 저장합니다(외부 클라우드 없음).
//  progress.json  특별보고관별 진행 상황 / reports.json  보고서 / featured.json  우수 보고서 / chats.jsonl  질문·수첩 기록
//  다른 저장 방식(클라우드 DB 등)으로 옮기려면 이 파일의 get/update/append 만 바꾸면 됩니다.
import { mkdirSync, readFileSync, appendFileSync, writeFileSync, existsSync } from 'node:fs';
import { writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createStore(dir) {
  mkdirSync(dir, { recursive: true });
  const cache = new Map();
  const pending = new Map(); // 파일별 쓰기 대기열(동시 요청이 와도 순서대로 한 번씩 씀)

  function get(name, fallback) {
    if (!cache.has(name)) {
      let value = fallback;
      try { value = JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch { /* 처음이면 기본값 */ }
      cache.set(name, value);
    }
    return cache.get(name);
  }

  // 원자적 쓰기: 임시 파일에 쓴 뒤 rename → 쓰는 도중 꺼져도 기존 파일이 깨지지 않음
  async function writeAtomic(name) {
    const file = join(dir, name);
    const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    await writeFile(tmp, JSON.stringify(cache.get(name), null, 2));
    for (let i = 0; ; i++) {
      try { return await rename(tmp, file); } catch (err) {
        // Windows: 백신·탐색기가 파일을 잡고 있으면 잠시 뒤 다시 시도
        if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) { await unlink(tmp).catch(() => {}); throw err; }
        await sleep(30 * (i + 1));
      }
    }
  }

  function flush(name) {
    const prev = pending.get(name) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(() => writeAtomic(name));
    pending.set(name, next);
    next.finally(() => { if (pending.get(name) === next) pending.delete(name); }).catch(() => {});
    return next;
  }

  // fn(현재값) 이 값을 고친 뒤(또는 새 값을 돌려준 뒤) 저장합니다. Node는 한 번에 한 요청만 실행하므로 메모리 변경은 섞이지 않습니다.
  async function update(name, fallback, fn) {
    const current = get(name, fallback);
    const result = fn(current);
    if (result !== undefined && result !== current && typeof result === 'object') cache.set(name, result);
    await flush(name);
    return cache.get(name);
  }

  function append(name, entry) {
    appendFileSync(join(dir, name), JSON.stringify(entry) + '\n');
  }

  function readLines(name, limit = 500) {
    try {
      return readFileSync(join(dir, name), 'utf8').split('\n').filter(Boolean).slice(-limit).map((l) => JSON.parse(l));
    } catch { return []; }
  }

  // 서버 재시작 후에도 로그인 토큰이 유지되도록 data/ 안에 비밀 값을 만들어 둡니다(git 제외).
  function secret() {
    const file = join(dir, '.secret');
    if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'));
    return readFileSync(file, 'utf8').trim();
  }

  const idle = () => Promise.all([...pending.values()].map((p) => p.catch(() => {})));

  return { get, update, append, readLines, secret, idle, dir };
}
