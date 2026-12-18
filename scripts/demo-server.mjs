// 🎬 시연용 사이트 — npm run demo → http://localhost:3001
//  수업용 사이트(npm start, http://localhost:3000, 기록 data/)와 따로, 기록을 data-demo/ 에 둡니다.
//  data-demo/ 가 비어 있으면 시연용 기록(npm run demo-data)을 먼저 만듭니다.
//  교사 비밀번호·AI 키·오프닝 영상은 수업용 사이트와 같은 .env · media/ 를 씁니다.
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(REPO, 'data-demo');
process.env.DATA_DIR = DATA;
process.env.PORT = process.env.DEMO_SITE_PORT || '3001';
process.env.DEMO_SITE = '1';

if (!existsSync(join(DATA, 'progress.json'))) {
  console.log('🎬 시연용 기록이 없어서 먼저 만들어요…');
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'demo-data.mjs')], { stdio: 'inherit', env: { ...process.env, DATA_DIR: DATA } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
await import('../server.js');
