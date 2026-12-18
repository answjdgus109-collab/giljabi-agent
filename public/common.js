// 학생·교사 화면 공통 도우미
const KEY = { token: 'hashima.token', id: 'hashima.id', teacher: 'hashima.teacher' };

export const session = {
  get token() { return sessionStorage.getItem(KEY.token); },
  get id() { return sessionStorage.getItem(KEY.id); },
  get teacher() { return sessionStorage.getItem(KEY.teacher); },
  setStudent(token, id) { sessionStorage.setItem(KEY.token, token); sessionStorage.setItem(KEY.id, id); },
  setTeacher(token) { sessionStorage.setItem(KEY.teacher, token); },
  clear() { Object.values(KEY).forEach((k) => sessionStorage.removeItem(k)); },
};

export async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok) throw Object.assign(new Error(data.error || `요청 실패 (${res.status})`), { status: res.status, data });
  return data;
}

export const $ = (sel, root = document) => root.querySelector(sel);

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c.nodeType ? c : document.createTextNode(String(c)));
  return node;
}

// node.replaceChildren 는 false·undefined 를 "false" 글자로 찍습니다. 조건부 자식은 이 함수로 채웁니다.
export const kids = (...children) => children.flat().filter((c) => c != null && c !== false && c !== '');
export function fill(node, ...children) {
  node.replaceChildren(...kids(...children));
  return node;
}

export function toast(message, kind = '') {
  let box = document.getElementById('toast');
  if (!box) {
    box = el('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  box.textContent = message;
  box.className = `show ${kind}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.className = ''; }, 3200);
}

export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '-');

// Windows 는 국기 이모지(🇰🇷 🇯🇵)를 'KR' 'JP' 글자로 그립니다. 화면에는 국기 그림(img)을 따로 쓰므로 글 속 국기는 뺍니다.
export const noFlags = (s) => String(s ?? '').replace(/\p{RI}{2}\s?/gu, '');

// 🎬 시연용 사이트(npm run demo)면 화면 구석에 '시연용' 표시 — 수업용 사이트와 헷갈리지 않게
export async function markDemoSite() {
  try {
    const res = await fetch('/api/info');
    const info = await res.json();
    if (!info.demoSite) return;
    document.title = `[시연용] ${document.title}`;
    document.body.append(el('div', { class: 'demo-site-badge', title: '기록이 data-demo/ 에 저장되는 시연용 사이트예요', text: '🎬 시연용 사이트' }));
  } catch { /* 표시만 못 함 */ }
}
