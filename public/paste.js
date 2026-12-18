// 생각 질문지 → 보고서 붙이기, 보고서 미리보기·복사 글 만들기.
// AI를 쓰지 않는 정해진 규칙입니다. 학생이 쓴 글자는 한 글자도 바꾸지 않습니다(앞뒤 빈칸만 정리).
// 브라우저(student.js)와 테스트(test/api.mjs)가 같은 파일을 씁니다.

const trimmed = (v) => (typeof v === 'string' ? v.trim() : '');

// 질문 하나의 답 → 문단 하나. '근거' 칸은 문단 끝에 (근거: …)로, 나머지 칸은 질문지 순서대로 이어 붙입니다.
export function paragraphOf(question, answer = {}) {
  const main = question.parts.filter((p) => p.key !== 'basis').map((p) => trimmed(answer[p.key])).filter(Boolean);
  const basis = question.parts.some((p) => p.key === 'basis') ? trimmed(answer.basis) : '';
  if (!main.length && !basis) return '';
  return [...main, basis ? `(근거: ${basis})` : ''].filter(Boolean).join(' ');
}

// { 보고서 칸 key: 붙일 글 } — 답이 하나도 없는 칸은 빠집니다. 빈 답은 건너뜁니다.
export function buildPaste(thinking, answers = {}) {
  const byNo = new Map(thinking.questions.map((q) => [q.no, q]));
  const out = {};
  for (const [field, nos] of Object.entries(thinking.paste)) {
    const paras = nos.map((no) => paragraphOf(byNo.get(no), answers[no] ?? answers[String(no)])).filter(Boolean);
    if (paras.length) out[field] = paras.join('\n\n');
  }
  return out;
}

// 이미 쓴 칸에 붙일 때: 'replace' 덮어쓰기 / 'append' 뒤에 붙이기
export function mergeField(existing, pasted, mode) {
  const before = trimmed(existing);
  if (!before || mode === 'replace') return pasted;
  return `${before}\n\n${pasted}`;
}

const splitParas = (text) => String(text ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

// 미리보기용 문서 구조: 장(Ⅰ~Ⅴ)마다 고른 칸(기준·쟁점)과 번호 붙은 문단
export function reportDocument(form, fields = {}) {
  const order = Object.keys(form.sections ?? {});
  let n = 0;
  return order.map((id) => {
    const items = [];
    for (const f of form.fields.filter((x) => x.section === id)) {
      const v = fields[f.key];
      if (f.multi) {
        const ids = Array.isArray(v) ? v : [];
        items.push({ kind: 'list', label: f.label.replace(/^[\d-]+\.\s*/, ''), values: ids.map((x) => f.options.find((o) => o.id === x)?.label ?? x) });
      } else if (f.tags) {
        items.push({ kind: 'tag', label: f.label.replace(/^[\d-]+\.\s*/, ''), values: v ? [v] : [] });
      } else {
        for (const text of splitParas(v)) items.push({ kind: 'para', n: ++n, text });
      }
    }
    return { id, title: form.sections[id], items };
  });
}

// 복사용 글(3차시 패들렛 익명 업로드) — 특별보고관 이름(별명)은 넣지 않습니다.
export function reportText(form, fields = {}) {
  const lines = [form.title, ''];
  for (const sec of reportDocument(form, fields)) {
    lines.push(`${sec.id}. ${sec.title}`);
    for (const it of sec.items) {
      if (it.kind === 'para') lines.push(`${it.n}. ${it.text}`);
      else lines.push(`· ${it.label}: ${it.values.length ? it.values.join(', ') : '—'}`);
    }
    lines.push('');
  }
  lines.push('본 보고서는 특별보고관이 직접 작성하였다.');
  return lines.join('\n');
}
