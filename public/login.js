import { api, session, $, markDemoSite } from './common.js';

markDemoSite();
import { checkNickname } from './nickname.js';

const msg = $('#msg');
const show = (text) => { msg.textContent = text; };
const nick = $('#nick');
const enter = $('#student-form button[type=submit]');
const isGroup = () => document.querySelector('input[name=mode]:checked').value === 'group';
// 별명 칸이 비어 있으면 입장 버튼을 끕니다(모둠 입장은 항상 가능).
const syncEnter = () => { enter.disabled = !isGroup() && !nick.value.trim(); };

function selectTab(teacher) {
  $('#tab-student').setAttribute('aria-selected', String(!teacher));
  $('#tab-teacher').setAttribute('aria-selected', String(teacher));
  $('#student-form').hidden = teacher;
  $('#teacher-form').hidden = !teacher;
  show('');
}
$('#tab-student').addEventListener('click', () => selectTab(false));
$('#tab-teacher').addEventListener('click', () => selectTab(true));
if (location.hash === '#teacher') selectTab(true);

for (const radio of document.querySelectorAll('input[name=mode]'))
  radio.addEventListener('change', () => {
    const group = isGroup();
    $('#by-nick').hidden = group;
    $('#nick-hint').hidden = group;
    $('#by-group').hidden = !group;
    $('#group-hint').hidden = !group;
    show('');
    syncEnter();
  });
nick.addEventListener('input', () => { show(''); syncEnter(); });
addEventListener('pageshow', syncEnter);
syncEnter();

const info = await api('/api/info').catch(() => null);
const maxGroup = info?.ids?.maxGroup ?? 10;
for (let i = 1; i <= maxGroup; i++) $('#grp').append(new Option(`${i}모둠`, i));
if (info && !info.teacherLogin) {
  $('#teacher-off').hidden = false;
  $('#teacher-form button').disabled = true;
  $('#pw').disabled = true;
}

$('#student-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  let body;
  if (isGroup()) body = { id: `G${$('#grp').value}` };
  else {
    const r = checkNickname(nick.value);
    if (r.error) { show(r.error); nick.focus(); return; }
    nick.value = r.name;
    body = { nickname: r.name };
  }
  if (!$('#code-row').hidden && $('#code').value.trim()) body.code = $('#code').value.trim();
  try {
    const data = await api('/api/login/student', { method: 'POST', body });
    session.setStudent(data.token, data.id);
    if (data.newCode) {
      // 처음 입장(또는 번호가 없던 예전 기록): 번호를 한 번 크게 보여 주고 확인을 받은 뒤 입장
      $('#code-big').textContent = data.code;
      $('#student-form').hidden = true;
      $('#code-panel').hidden = false;
      $('#code-ok').focus();
      return;
    }
    location.href = 'student.html#brief';
  } catch (err) {
    show(err.message);
    if (err.data?.needCode) {
      $('#code-row').hidden = false;
      $('#code-hint').hidden = false;
      $('#code').focus();
    }
  }
});
$('#code-ok').addEventListener('click', () => { location.href = 'student.html#brief'; });
// 별명·모둠을 바꾸면 번호 칸은 다시 숨김
const hideCode = () => { $('#code-row').hidden = true; $('#code-hint').hidden = true; $('#code').value = ''; };
nick.addEventListener('change', hideCode);
$('#grp').addEventListener('change', hideCode);

$('#teacher-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const data = await api('/api/login/teacher', { method: 'POST', body: { password: $('#pw').value } });
    session.setTeacher(data.token);
    location.href = 'teacher.html';
  } catch (err) { show(err.message); $('#pw').select(); }
});
