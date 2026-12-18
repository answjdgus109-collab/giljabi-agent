const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

let pin = sessionStorage.getItem('giljabi-pin') || '';
let config = null;
let lastData = null;

async function teacherApi(path, body) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-teacher-pin': pin, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw Object.assign(new Error('PIN이 올바르지 않아요.'), { auth: true });
  if (!res.ok) throw new Error(`요청 실패 (${res.status})`);
  return res;
}

const agentName = (id) => config.agents.find((a) => a.id === id)?.name ?? id;
const time = (iso) => new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

async function login() {
  pin = $('#pin').value.trim() || pin;
  try {
    config = await (await fetch('/api/config')).json();
    await refresh();
    sessionStorage.setItem('giljabi-pin', pin);
    $('#login').classList.add('hidden');
    $('#dash').classList.remove('hidden');
    $('#lesson-title').textContent = config.lesson.title;
    for (let i = 1; i <= config.groups; i++) $('#filter').append(new Option(`${i}모둠`, i));
    $('#filter').addEventListener('change', () => lastData && renderLogs(lastData.logs));
    setInterval(() => refresh().catch(() => {}), 3000);
  } catch (err) {
    alert(err.message);
  }
}

async function refresh() {
  const data = await (await teacherApi('/api/teacher/data')).json();
  lastData = data;
  $('#llm').textContent = data.llm.mode === 'live' ? `AI 연결됨 · ${data.llm.model}` : '데모 모드 (.env에 LLM_API_KEY를 넣으면 실제 AI 연결)';
  renderStages(data.activeStage);
  renderJoin(data.lan);
  renderStats(data.stats);
  renderFlags(data.logs);
  renderLogs(data.logs);
}

function renderStages(active) {
  const box = $('#stage-btns');
  box.replaceChildren();
  const options = [{ id: 'all', name: '전체 열기', sub: '시연·자유 탐구' },
    ...config.stages.map((s) => ({ id: s.id, name: s.name, sub: s.agent ? `${agentName(s.agent)} · ${s.minutes}분` : `AI 없음 · ${s.minutes}분` }))];
  for (const o of options) {
    const b = el('button');
    b.type = 'button';
    if (o.id === active) b.classList.add('on');
    b.append(el('b', null, o.name), el('small', null, o.sub));
    b.addEventListener('click', async () => {
      await teacherApi('/api/teacher/stage', { stage: o.id });
      refresh();
    });
    box.append(b);
  }
}

let joinKey = '';
function renderJoin(lan) {
  const url = lan[0] || location.origin;
  if (joinKey === url) return;
  joinKey = url;
  const box = $('#join-info');
  box.replaceChildren();
  const qr = el('img');
  qr.alt = '학생 접속 QR';
  qr.src = `https://api.qrserver.com/v1/create-qr-code/?size=264x264&data=${encodeURIComponent(url)}`;
  qr.onerror = () => qr.remove();
  const list = el('ul');
  list.append(el('li', null, '같은 Wi-Fi에서 아래 주소로 접속'));
  for (const u of lan.length ? lan : [location.origin]) {
    const li = el('li');
    li.append(el('code', null, u));
    list.append(li);
  }
  list.append(el('li', null, '모둠 번호 + 닉네임(실명 ✕)으로 입장'));
  box.append(qr, list);
}

function renderStats(stats) {
  const body = $('#stats');
  body.replaceChildren();
  if (!stats.length) {
    const tr = el('tr');
    const td = el('td', 'muted', '아직 대화가 없어요.');
    td.colSpan = 8;
    tr.append(td);
    body.append(tr);
    return;
  }
  for (const g of stats) {
    const total = g.levels[1] + g.levels[2] + g.levels[3];
    const bar = el('div', 'bar');
    for (const lv of [1, 2, 3]) {
      const seg = el('i');
      seg.style.width = total ? `${(g.levels[lv] / total) * 100}%` : '0';
      bar.append(seg);
    }
    bar.title = '초록: 스스로 · 보라: 단서 · 주황: 선택지';
    const tr = el('tr');
    const cells = [`${g.group}모둠`, g.student, g.ai, g.levels[1], g.levels[2], g.levels[3]];
    for (const c of cells) tr.append(el('td', null, c));
    const barTd = el('td');
    barTd.append(bar);
    tr.append(barTd, el('td', g.flags ? 'warn' : null, g.flags || '-'));
    body.append(tr);
  }
}

function logItem(log) {
  const li = el('li', log.role);
  const head = el('div', 'log-head');
  const who = log.role === 'ai' ? '🤖 AI' : log.role === 'report' ? '🚩 신고' : `🙋 ${log.nickname || '학생'}`;
  head.append(el('span', null, time(log.time)), el('span', null, `${log.group}모둠`), el('span', null, who),
    el('span', null, agentName(log.agentId)));
  if (log.role === 'student' && log.hintLevel) head.append(el('span', null, ['', '🤔', '💡', '☑️'][log.hintLevel]));
  if (log.mock) head.append(el('span', null, '데모'));
  for (const f of log.flags) head.append(el('span', 'flag', f));
  li.append(head, el('div', 'log-text', log.text));
  return li;
}

function renderFlags(logs) {
  const box = $('#flags');
  box.replaceChildren();
  const flagged = logs.filter((l) => l.flags.length).slice(-30).reverse();
  if (!flagged.length) box.append(el('li', 'muted', '확인이 필요한 기록이 없어요. 👍'));
  for (const l of flagged) box.append(logItem(l));
}

function renderLogs(logs) {
  const box = $('#logs');
  const g = Number($('#filter').value);
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren();
  for (const l of logs.filter((x) => !g || x.group === g).slice(-80)) box.append(logItem(l));
  if (atBottom) box.scrollTop = box.scrollHeight;
}

$('#export').addEventListener('click', async (e) => {
  e.preventDefault();
  const blob = await (await teacherApi('/api/teacher/export')).blob();
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = `길잡이_대화기록_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$('#login-btn').addEventListener('click', login);
$('#pin').addEventListener('keydown', (e) => e.key === 'Enter' && login());
if (pin) login();
