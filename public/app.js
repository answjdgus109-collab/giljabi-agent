const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

const app = {
  config: null,
  group: 1,
  nickname: '',
  agentId: null,
  hintLevel: 1,
  activeStage: 'all',
  threads: {}, // agentId -> [{role, content, id, level, mock}]
  busy: false,
};

async function api(path, body) {
  const res = await fetch(path, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), 2500);
}

const agent = () => app.config.agents.find((a) => a.id === app.agentId);
const isOpen = (a) => app.activeStage === 'all' || app.activeStage === a.stage;
const goalText = (a) => (a.goal ? `목표 ${a.goal}` : '전체 목표');
const stageName = (id) => app.config.stages.find((s) => s.id === id)?.name ?? '';

// ── 입장 ────────────────────────────────────────────
async function init() {
  app.config = await api('/api/config');
  const { lesson, groups } = app.config;
  $('#join-title').textContent = lesson.title;
  $('#join-topic').textContent = `${lesson.subject} · ${lesson.target}`;
  for (let i = 1; i <= groups; i++) $('#group').append(new Option(`${i}모둠`, i));

  const saved = JSON.parse(sessionStorage.getItem('giljabi') || 'null');
  if (saved) { app.group = saved.group; app.nickname = saved.nickname; enter(); }

  $('#join-btn').addEventListener('click', () => {
    app.group = Number($('#group').value);
    app.nickname = $('#nickname').value.trim().slice(0, 12) || `${app.group}모둠`;
    sessionStorage.setItem('giljabi', JSON.stringify({ group: app.group, nickname: app.nickname }));
    enter();
  });
}

function enter() {
  $('#join').classList.add('hidden');
  $('#main').classList.remove('hidden');
  const { lesson, llm } = app.config;
  $('#lesson-title').textContent = lesson.title;
  $('#lesson-meta').textContent = `${lesson.subject} · ${lesson.target} · ${lesson.period}`;
  $('#me-label').textContent = `${app.group}모둠 · ${app.nickname}`;
  const badge = $('#mode-badge');
  badge.textContent = llm.mode === 'live' ? 'AI 연결됨' : '데모 모드';
  badge.classList.toggle('demo', llm.mode !== 'live');

  renderLevels();
  app.agentId = app.config.agents[0].id;
  renderAll();
  pollState();
  setInterval(pollState, 4000);
}

async function pollState() {
  try {
    const { activeStage } = await api('/api/state');
    if (activeStage !== app.activeStage) {
      app.activeStage = activeStage;
      const opened = app.config.agents.find((a) => a.stage === activeStage);
      if (opened) { app.agentId = opened.id; toast(`선생님이 「${opened.name}」 단계를 열었어요`); }
      renderAll();
    }
  } catch { /* 일시적 연결 끊김은 무시 */ }
}

// ── 렌더링 ──────────────────────────────────────────
function renderAll() {
  renderFlow();
  renderAgents();
  renderChat();
}

function renderFlow() {
  const flow = $('#flow');
  flow.replaceChildren();
  for (const s of app.config.stages) {
    const step = el('div', 'step');
    if (s.agent === app.agentId) step.classList.add('current');
    if (app.activeStage === s.id) step.classList.add('active');
    step.append(el('b', null, s.name), el('span', null, `${s.title} · ${s.minutes}분`),
      el('small', null, s.agent ? `● AI ${s.ai}` : '○ AI 개입 없음'));
    flow.append(step);
  }
}

function renderAgents() {
  const box = $('#agents');
  box.replaceChildren();
  for (const a of app.config.agents) {
    const btn = el('button', 'agent-card');
    btn.type = 'button';
    if (a.id === app.agentId) btn.classList.add('selected');
    if (!isOpen(a)) btn.classList.add('closed');
    btn.append(el('span', 'agent-no', a.no), el('span', 'agent-icon', a.icon));
    const txt = el('span', 'agent-txt');
    txt.append(el('b', null, a.name), el('small', null, `${stageName(a.stage)} · ${goalText(a)}${isOpen(a) ? '' : ' · 🔒'}`));
    btn.append(txt);
    btn.addEventListener('click', () => { app.agentId = a.id; renderAll(); });
    box.append(btn);
  }
}

function renderLevels() {
  const fs = $('#levels');
  for (const h of app.config.hintLevels) {
    const label = el('label', 'level');
    const input = el('input');
    Object.assign(input, { type: 'radio', name: 'level', value: h.level, checked: h.level === 1 });
    input.addEventListener('change', () => { app.hintLevel = h.level; });
    label.title = h.desc;
    label.append(input, el('span', null, `${h.icon} ${h.label}`));
    fs.append(label);
  }
}

function setLevel(level) {
  app.hintLevel = level;
  const radio = document.querySelector(`input[name="level"][value="${level}"]`);
  if (radio) radio.checked = true;
}

function renderChat() {
  const a = agent();
  const head = $('#agent-head');
  head.replaceChildren();
  head.append(el('span', 'agent-icon big', a.icon));
  const info = el('div');
  const lessonGoal = a.goal ? app.config.lesson.goals[a.goal - 1] : '오늘의 학습 목표 전체 돌아보기';
  info.append(el('h2', null, `${a.no} ${a.name}${a.personaName ? ` 「${a.personaName}」` : ''}`),
    el('p', 'muted', a.summary),
    el('p', 'goal', `🎯 ${goalText(a)}: ${lessonGoal}  ·  📝 활동: ${a.activity}`));
  head.append(info);

  const thread = (app.threads[a.id] ??= [{ role: 'assistant', content: a.greeting, greeting: true }]);
  const box = $('#messages');
  box.replaceChildren();
  for (const m of thread) box.append(renderMessage(m, a));
  box.scrollTop = box.scrollHeight;

  const open = isOpen(a);
  $('#locked').classList.toggle('hidden', open);
  $('#composer').classList.toggle('disabled', !open);
  for (const c of $('#composer').querySelectorAll('textarea, button, input')) c.disabled = !open || app.busy;
  $('#input').placeholder = a.lang === 'ja'
    ? 'にほんごで かいて みよう！(Enter 보내기)'
    : '내 생각을 적어 보세요 (Enter 보내기 · Shift+Enter 줄바꿈)';
}

function renderMessage(m, a) {
  const row = el('div', `msg ${m.role === 'user' ? 'me' : 'ai'}${m.blocked ? ' blocked' : ''}`);
  const bubble = el('div', 'bubble', m.content);
  row.append(bubble);
  const meta = el('div', 'meta');
  if (m.role === 'user' && m.level) {
    const h = app.config.hintLevels.find((x) => x.level === m.level);
    meta.append(el('span', null, `${h.icon} ${h.label}`));
  }
  if (m.role === 'assistant' && !m.blocked) {
    if (m.mock) meta.append(el('span', 'tag', '데모 응답'));
    const speak = el('button', 'mini', '🔊');
    speak.title = '읽어 주기';
    speak.addEventListener('click', () => say(m.content, a.lang));
    meta.append(speak);
    if (!m.greeting) {
      const report = el('button', 'mini', m.reported ? '🚩 신고됨' : '🚩 신고');
      report.disabled = Boolean(m.reported);
      report.addEventListener('click', () => reportMessage(m, a));
      meta.append(report);
    }
  }
  if (meta.childNodes.length) row.append(meta);
  return row;
}

// ── 대화 ────────────────────────────────────────────
async function sendMessage(e) {
  e?.preventDefault();
  const a = agent();
  const text = $('#input').value.trim();
  if (!text || app.busy || !isOpen(a)) return;

  const thread = app.threads[a.id];
  thread.push({ role: 'user', content: text, level: app.hintLevel });
  $('#input').value = '';
  app.busy = true;
  renderChat();
  const typing = el('div', 'msg ai typing');
  typing.append(el('div', 'bubble', '생각하는 중…'));
  $('#messages').append(typing);
  $('#messages').scrollTop = $('#messages').scrollHeight;

  try {
    const history = thread.filter((m) => !m.blocked && !m.greeting).map(({ role, content }) => ({ role, content }));
    const data = await api('/api/chat', {
      group: app.group, nickname: app.nickname, agentId: a.id, hintLevel: app.hintLevel, messages: history,
    });
    if (data.blocked) {
      thread.at(-1).blocked = true;
      thread.push({ role: 'assistant', content: data.reply, blocked: true });
    } else {
      thread.push({ role: 'assistant', content: data.reply, id: data.id, mock: data.mock });
      if (a.lang === 'ja' && $('#auto-voice')?.checked) say(data.reply, 'ja');
    }
  } catch (err) {
    thread.push({ role: 'assistant', content: `⚠️ ${err.message}`, blocked: true });
  } finally {
    app.busy = false;
    setLevel(1); // 다음 질문은 다시 '스스로 생각하기'부터
    renderChat();
    $('#input').focus();
  }
}

async function reportMessage(m, a) {
  const reason = prompt('어떤 점이 이상했나요? (예: 정답을 알려 줌, 틀린 내용, 불편한 표현)', '');
  if (reason === null) return;
  try {
    await api('/api/report', { group: app.group, nickname: app.nickname, agentId: a.id, messageId: m.id, text: m.content, reason });
    m.reported = true;
    renderChat();
    toast('선생님께 알렸어요. 고마워요!');
  } catch (err) { toast(err.message); }
}

// ── 음성 ────────────────────────────────────────────
function say(text, lang) {
  if (!('speechSynthesis' in window)) return toast('이 브라우저는 읽어 주기를 지원하지 않아요');
  speechSynthesis.cancel();
  const clean = text.replace(/💡[\s\S]*|☑️[\s\S]*/g, '').replace(/[（(][^）)]*[）)]/g, '');
  const u = new SpeechSynthesisUtterance(clean || text);
  u.lang = lang === 'ja' ? 'ja-JP' : 'ko-KR';
  const voice = speechSynthesis.getVoices().find((v) => v.lang.startsWith(u.lang.slice(0, 2)));
  if (voice) u.voice = voice;
  u.rate = lang === 'ja' ? 0.85 : 1;
  speechSynthesis.speak(u);
}

function setupMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('#mic');
  if (!SR) { mic.title = '이 브라우저는 음성 입력을 지원하지 않아요 (Chrome/Edge 권장)'; mic.classList.add('off'); return; }
  let rec = null;
  mic.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = agent().lang === 'ja' ? 'ja-JP' : 'ko-KR';
    rec.interimResults = false;
    rec.onresult = (ev) => { $('#input').value += ev.results[0][0].transcript; };
    rec.onend = () => { rec = null; mic.classList.remove('rec'); };
    rec.onerror = () => toast('음성 인식에 실패했어요. 다시 시도해 주세요.');
    mic.classList.add('rec');
    rec.start();
  });
}

// ── 기록 저장 ───────────────────────────────────────
function saveLog() {
  const lines = [`[길잡이 AI 탐구 도우미 대화 기록] ${app.group}모둠 · ${app.nickname} · ${new Date().toLocaleString('ko-KR')}`, ''];
  for (const a of app.config.agents) {
    const thread = (app.threads[a.id] || []).filter((m) => !m.greeting);
    if (!thread.length) continue;
    lines.push(`■ ${a.no} ${a.name}`);
    for (const m of thread) {
      const lv = m.level ? ` [${app.config.hintLevels.find((h) => h.level === m.level).label}]` : '';
      lines.push(`${m.role === 'user' ? '나' : 'AI'}${lv}: ${m.content}`);
    }
    lines.push('');
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const link = el('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${app.group}모둠_${app.nickname}_대화기록.txt`;
  link.click();
  URL.revokeObjectURL(link.href);
}

$('#composer').addEventListener('submit', sendMessage);
$('#input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) sendMessage(e);
});
$('#save-log').addEventListener('click', saveLog);
setupMic();
init().catch((err) => { document.body.textContent = `설정을 불러오지 못했어요: ${err.message}`; });
