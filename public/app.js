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
  notebook: {}, // fieldId -> {text, by, time} (모둠 공유)
  noteRefs: {}, // fieldId -> {box, area, meta}
  dirty: new Set(),
  busy: false,
};

async function api(path, body) {
  const res = await fetch(path, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `요청 실패 (${res.status})`), { status: res.status });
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
const noteField = (id) => app.config.notebook.find((f) => f.id === id);
const needsNote = (a) => Boolean(a.requireNote && !app.notebook[a.requireNote]?.text);
const JUDGE = [
  { id: 'agree', label: '👍 동의' },
  { id: 'disagree', label: '✋ 반박' },
  { id: 'unsure', label: '🤔 모르겠음' },
];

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
  buildNotebook();
  renderResources();
  app.agentId = app.config.agents[0].id;
  renderAll();
  pollState();
  setInterval(pollState, 4000);
}

async function pollState() {
  try {
    const { activeStage, notebook } = await api(`/api/state?group=${app.group}`);
    if (notebook && JSON.stringify(notebook) !== JSON.stringify(app.notebook)) {
      app.notebook = notebook;
      updateNotebook();
      if (!app.busy) renderChat();
    }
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
  updateNotebook();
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
  const gate = open && needsNote(a);
  $('#locked').classList.toggle('hidden', open);
  const needNote = $('#need-note');
  needNote.classList.toggle('hidden', !gate);
  if (gate) needNote.textContent = `✍️ AI보다 우리 생각이 먼저! 오른쪽 탐구 노트 「${noteField(a.requireNote)?.label}」을 먼저 쓰고 저장하면 대화할 수 있어요.`;
  const usable = open && !gate;
  $('#composer').classList.toggle('disabled', !usable);
  for (const c of $('#composer').querySelectorAll('textarea, button, input')) c.disabled = !usable || app.busy;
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
  if (m.role === 'assistant' && a.judge && m.id && !m.blocked) {
    const judge = el('div', 'judge');
    judge.append(el('span', null, '이 말에 대한 내 판단:'));
    for (const j of JUDGE) {
      const b = el('button', `mini${m.judgment === j.id ? ' on' : ''}`, j.label);
      b.type = 'button';
      b.addEventListener('click', () => judgeMessage(m, j.id));
      judge.append(b);
    }
    row.append(judge);
  }
  return row;
}

// ── 탐구 노트 · 자료 카드 ───────────────────────────
function buildNotebook() {
  const box = $('#notebook');
  box.replaceChildren();
  for (const f of app.config.notebook) {
    const item = el('div', 'note');
    const head = el('div', 'note-head');
    head.append(el('b', null, f.label), el('small', 'muted', stageName(f.stage)));
    const area = el('textarea');
    area.rows = 3;
    area.maxLength = 600;
    area.placeholder = f.placeholder;
    area.addEventListener('input', () => { app.dirty.add(f.id); item.classList.add('dirty'); });
    const foot = el('div', 'note-foot');
    const meta = el('small', 'muted', '');
    const save = el('button', 'mini', '💾 저장');
    save.type = 'button';
    save.addEventListener('click', () => saveNote(f, area, save));
    foot.append(meta, save);
    item.append(head, area, foot);
    box.append(item);
    app.noteRefs[f.id] = { item, area, meta };
  }
}

function updateNotebook() {
  const current = agent()?.stage;
  for (const f of app.config.notebook) {
    const ref = app.noteRefs[f.id];
    if (!ref) continue;
    const note = app.notebook[f.id];
    ref.item.classList.toggle('current', f.stage === current);
    if (!app.dirty.has(f.id) && document.activeElement !== ref.area) ref.area.value = note?.text ?? '';
    ref.meta.textContent = note?.text
      ? `✅ ${note.by || '모둠'} · ${new Date(note.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 저장`
      : '아직 안 썼어요';
  }
}

async function saveNote(f, area, btn) {
  const text = area.value.trim();
  if (!text) return toast('먼저 우리 모둠 생각을 적어 주세요.');
  btn.disabled = true;
  try {
    const { note, flags = [] } = await api('/api/notebook', { group: app.group, nickname: app.nickname, field: f.id, text });
    app.notebook[f.id] = note;
    app.dirty.delete(f.id);
    app.noteRefs[f.id].item.classList.remove('dirty');
    updateNotebook();
    renderChat();
    toast(flags.includes('역사 부정 표현')
      ? '저장했어요. 이 문장이 자료 카드 R1·R4와 맞는지 모둠에서 함께 확인해 보세요.'
      : flags.includes('일반화 표현')
        ? '저장했어요. "모두·전부" 대신 누구의 어떤 주장·행동인지 구체적으로 써 보면 어떨까요?'
        : '탐구 노트를 저장했어요. 모둠 친구들 화면에도 보여요.');
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; }
}

function renderResources() {
  const box = $('#resources');
  box.replaceChildren();
  for (const r of app.config.resources) {
    const lang = r.lang || 'ja';
    const body = r.text ?? r.ja ?? '';
    const card = el('details', 'res');
    const sum = el('summary');
    sum.append(el('b', null, r.id), el('span', null, ` ${r.title}`));
    const text = el('p', lang === 'ja' ? 'res-ja' : 'res-text', body);
    text.lang = lang;
    card.append(sum, text);
    if (r.note) card.append(el('p', 'res-note', r.note));
    if (lang !== 'en') {
      const tools = el('div', 'res-tools');
      const speak = el('button', 'mini', '🔊 듣기');
      speak.type = 'button';
      speak.addEventListener('click', () => say(body, lang));
      tools.append(speak);
      card.append(tools);
    }
    if (r.words) {
      const words = el('details', 'res-words');
      words.append(el('summary', null, '💡 단어 힌트'), el('p', null, r.words));
      card.append(words);
    }
    const src = el('small', 'muted', `출처: ${r.source}`);
    if (r.url) {
      const a = el('a', null, ' 원문 보기 ↗');
      a.href = r.url;
      a.target = '_blank';
      a.rel = 'noopener';
      src.append(a);
    }
    card.append(src);
    box.append(card);
  }
}

// ── 대화 ────────────────────────────────────────────
async function sendMessage(e) {
  e?.preventDefault();
  const a = agent();
  const text = $('#input').value.trim();
  if (!text || app.busy || !isOpen(a) || needsNote(a)) return;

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
    } else if (data.hidden) {
      // 안전 규칙에 걸려 숨긴 AI 응답 → 안내 문구만 보이고 다음 대화 맥락에는 넣지 않음
      thread.push({ role: 'assistant', content: data.reply, blocked: true });
    } else {
      thread.push({ role: 'assistant', content: data.reply, id: data.id, mock: data.mock });
      if (a.lang === 'ja' && $('#auto-voice')?.checked) say(data.reply, 'ja');
    }
  } catch (err) {
    if (err.status === 409) {
      // 탐구 노트가 비어 있음(다른 기기와 동기화 지연 등) → 메시지를 되돌리고 노트부터 쓰게 안내
      thread.pop();
      $('#input').value = text;
      toast(err.message);
      pollState();
    } else {
      thread.push({ role: 'assistant', content: `⚠️ ${err.message}`, blocked: true });
    }
  } finally {
    app.busy = false;
    setLevel(1); // 다음 질문은 다시 '스스로 생각하기'부터
    renderChat();
    $('#input').focus();
  }
}

async function judgeMessage(m, judgment) {
  try {
    await api('/api/judge', { group: app.group, messageId: m.id, judgment });
    m.judgment = judgment;
    renderChat();
    if (judgment === 'disagree') {
      $('#input').value = '제 생각은 달라요. 왜냐하면 ';
      $('#input').focus();
    }
  } catch (err) { toast(err.message); }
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
  lines.push('■ 우리 모둠 탐구 노트');
  for (const f of app.config.notebook) lines.push(`${f.label}: ${app.notebook[f.id]?.text ?? '(안 씀)'}`);
  lines.push('');
  for (const a of app.config.agents) {
    const thread = (app.threads[a.id] || []).filter((m) => !m.greeting);
    if (!thread.length) continue;
    lines.push(`■ ${a.no} ${a.name}`);
    for (const m of thread) {
      const lv = m.level ? ` [${app.config.hintLevels.find((h) => h.level === m.level).label}]` : '';
      const jd = m.judgment ? ` (내 판단: ${JUDGE.find((j) => j.id === m.judgment).label})` : '';
      lines.push(`${m.role === 'user' ? '나' : 'AI'}${lv}: ${m.content}${jd}`);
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
