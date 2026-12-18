// 기록 비우기 — npm run reset (수업용 사이트 data/) / npm run reset:demo (시연용 사이트 data-demo/)
//  지우지 않고 백업-날짜시각/ 폴더로 옮깁니다. ⚠️ 그 사이트의 서버를 끈 상태에서 실행하세요.
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = process.argv.includes('--demo') ? join(REPO, 'data-demo') : (process.env.DATA_DIR || join(REPO, 'data'));
const FILES = ['progress.json', 'reports.json', 'featured.json', 'chats.jsonl'];
const found = FILES.filter((f) => existsSync(join(TARGET, f)));
if (!found.length) { console.log(`비울 기록이 없어요 (${TARGET}).`); process.exit(0); }
const d = new Date();
const two = (n) => String(n).padStart(2, '0');
const backup = join(TARGET, `백업-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`);
mkdirSync(backup, { recursive: true });
for (const f of found) renameSync(join(TARGET, f), join(backup, f));
console.log(`✅ 기록을 비웠어요 (${TARGET}). 이전 기록은 ${backup} 에 있어요.`);
