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

const JUDGE_LABEL = { agree: '👍 동의', disagree: '✋ 반박', unsure: '🤔 모르겠음' };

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
const noteFields = () => config.notebook || [];
// lesson.safety 에서 alert:true 인 규칙 + 학생 신고는 빨간 배지로 표시
const isAlert = (flag) => (config.alertFlags || []).includes(flag) || flag === '학생 신고';
const time = (iso) => new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const selectedGroup = () => Number($('#filter').value);

async function login() {
  pin = $('#pin').value.trim() || pin;
  try {
    config = await (await fetch('/api/config')).json();
    await refresh();
    sessionStorage.setItem('giljabi-pin', pin);
    $('#login').classList.add('hidden');
    $('#dash').classList.remove('hidden');
    $('#lesson-title').textContent = config.lesson.title;
    $('#note-th').textContent = `노트 n/${noteFields().length}`;
    for (let i = 1; i <= config.groups; i++) $('#filter').append(new Option(`${i}모둠`, i));
    $('#filter').addEventListener('change', () => {
      if (!lastData) return;
      renderLogs(lastData.logs);
      renderNotebooks(lastData.notebooks);
    });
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
  renderNotebooks(data.notebooks);
}

function renderStages(active) {
  const box = $('#stage-btns');
  box.replaceChildren();
  const options = [{ id: 'all', name: '전체 열기', sub: '시연·자유 탐구' },
    ...config.stages.map((s) => ({ id: s.id, name: `${s.name} ${s.title}`, sub: s.agent ? `${agentName(s.agent)} · ${s.minutes}분` : `AI 없음(사람끼리) · ${s.minutes}분` }))];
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
    td.colSpan = 10;
    tr.append(td);
    body.append(tr);
    return;
  }
  const noteTotal = noteFields().length;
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
    const j = g.judge || { agree: 0, disagree: 0, unsure: 0 };
    const judgeTd = el('td', null, `${j.agree} / ${j.disagree} / ${j.unsure}`);
    judgeTd.title = '학생이 AI 응답에 대해 누른 판단: 👍 동의 / ✋ 반박 / 🤔 모르겠음';
    const notes = g.notes ?? 0;
    const noteTd = el('td', noteTotal && notes >= noteTotal ? 'ok' : null, `${notes}/${noteTotal}`);
    tr.append(barTd, judgeTd, noteTd, el('td', g.flags ? 'warn' : null, g.flags || '-'));
    body.append(tr);
  }
}

function logItem(log) {
  const li = el('li', log.role);
  const head = el('div', 'log-head');
  const who = log.role === 'ai' ? '🤖 AI'
    : log.role === 'report' ? '🚩 신고'
      : log.role === 'note' ? `📓 노트 · ${log.nickname || '학생'}`
        : `🙋 ${log.nickname || '학생'}`;
  head.append(el('span', null, time(log.time)), el('span', null, `${log.group}모둠`), el('span', null, who));
  if (log.role !== 'note') head.append(el('span', null, agentName(log.agentId)));
  if (log.role === 'student' && log.hintLevel) head.append(el('span', null, ['', '🤔', '💡', '☑️'][log.hintLevel]));
  if (log.mock) head.append(el('span', null, '데모'));
  if (log.role === 'ai' && log.judgment) head.append(el('span', `judged ${log.judgment}`, `학생 판단: ${JUDGE_LABEL[log.judgment] ?? log.judgment}`));
  for (const f of log.flags) head.append(el('span', isAlert(f) ? 'flag alert' : 'flag', isAlert(f) ? `🔴 ${f}` : f));
  if (log.flags.some(isAlert)) li.classList.add('alert');
  li.append(head, el('div', 'log-text', log.text));
  if (log.shown) li.append(el('div', 'log-shown', `↳ 학생에게는 숨기고 안내 문구로 바꿔 보여 줌: ${log.shown}`));
  return li;
}

function renderFlags(logs) {
  const box = $('#flags');
  box.replaceChildren();
  const flagged = logs.filter((l) => l.flags.length).slice(-30).reverse();
  // 즉시 확인이 필요한 기록(혐오·역사 부정·민감 정보·신고)을 위로
  flagged.sort((a, b) => Number(b.flags.some(isAlert)) - Number(a.flags.some(isAlert)));
  if (!flagged.length) box.append(el('li', 'muted', '확인이 필요한 기록이 없어요. 👍'));
  for (const l of flagged) box.append(logItem(l));
}

function renderLogs(logs) {
  const box = $('#logs');
  const g = selectedGroup();
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren();
  for (const l of logs.filter((x) => !g || x.group === g).slice(-80)) box.append(logItem(l));
  if (atBottom) box.scrollTop = box.scrollHeight;
}

function renderNotebooks(notebooks = {}) {
  const box = $('#notebooks');
  box.replaceChildren();
  const fields = noteFields();
  const filter = selectedGroup();
  const groups = Object.keys(notebooks).map(Number)
    .filter((g) => (!filter || g === filter) && Object.values(notebooks[g] || {}).some((n) => n?.text))
    .sort((a, b) => a - b);
  if (!groups.length) {
    box.append(el('p', 'muted', '아직 저장된 탐구 노트가 없어요. 학생이 노트를 저장하면 모둠별로 여기에 모입니다.'));
    return;
  }
  for (const g of groups) {
    const note = notebooks[g];
    const done = fields.filter((f) => note[f.id]?.text).length;
    const card = el('article', 'nb-card');
    card.append(el('h3', null, `${g}모둠 · ${done}/${fields.length}칸`));
    for (const f of fields) {
      const n = note[f.id];
      const item = el('div', `nb-field${n?.text ? '' : ' empty'}`);
      item.append(el('b', null, f.label), el('p', null, n?.text || '(아직 안 씀)'));
      if (n?.text) item.append(el('small', 'muted', `✍️ ${n.by || '모둠'} · ${time(n.time)}`));
      card.append(item);
    }
    box.append(card);
  }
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
