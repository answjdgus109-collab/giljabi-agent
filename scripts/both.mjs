// 수업용 사이트(3000) + 시연용 사이트(3001)를 한 번에 켭니다 — npm run both. 끌 때는 Ctrl+C.
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const kids = [
  spawn(process.execPath, [join(REPO, 'server.js')], { cwd: REPO, stdio: 'inherit' }),
  spawn(process.execPath, [join(REPO, 'scripts', 'demo-server.mjs')], { cwd: REPO, stdio: 'inherit' }),
];
const stop = () => { for (const k of kids) k.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const k of kids) k.on('exit', (code) => { if (code) { console.error(`서버 하나가 멈췄어요(코드 ${code}).`); stop(); } });
