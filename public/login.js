import { api, session, $ } from './common.js';

const msg = $('#msg');
const show = (text) => { msg.textContent = text; };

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
    const group = document.querySelector('input[name=mode]:checked').value === 'group';
    $('#by-class').hidden = group;
    $('#by-group').hidden = !group;
  });

const fill = (select, max, unit) => {
  for (let i = 1; i <= max; i++) select.append(new Option(`${i}${unit}`, i));
};

const info = await api('/api/info').catch(() => null);
fill($('#cls'), info?.ids?.maxClass ?? 12, '반');
fill($('#grp'), info?.ids?.maxGroup ?? 10, '모둠');
$('#cls').value = '2';
if (info && !info.teacherLogin) {
  $('#teacher-off').hidden = false;
  $('#teacher-form button').disabled = true;
  $('#pw').disabled = true;
}

$('#student-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const group = document.querySelector('input[name=mode]:checked').value === 'group';
  const id = group ? `G${$('#grp').value}` : `${$('#cls').value}-${$('#num').value.trim()}`;
  if (!group && !$('#num').value.trim()) return show('번호를 입력해 주세요.');
  try {
    const data = await api('/api/login/student', { method: 'POST', body: { id } });
    session.setStudent(data.token, data.id);
    location.href = 'student.html#brief';
  } catch (err) { show(err.message); }
});

$('#teacher-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const data = await api('/api/login/teacher', { method: 'POST', body: { password: $('#pw').value } });
    session.setTeacher(data.token);
    location.href = 'teacher.html';
  } catch (err) { show(err.message); $('#pw').select(); }
});
