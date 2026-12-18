// 군함도(하시마) 3D 지도 — Three.js 기본 도형으로 직접 만든 모형입니다. (사진·투어사 지도·3D 모델 복제 없음)
// 카메라: 직접 만든 구면좌표(yaw/pitch/dist). 학생이 끌 때만 돌아가고, 자동 회전·자동 이동은 없습니다.
//   - 섬 전체: 끌면 섬 주위를 수평 360° 회전, 휠·핀치로 거리 조절, 이동(pan) 없음
//   - 장소: 눈높이 1인칭으로 제자리에서 360° 둘러보기, 휠·핀치로 시야각 조절
//   - 해설자가 말하면 약 0.6초 동안 그쪽으로 시선을 돌립니다(학생이 끌기 시작하면 즉시 멈춤).
import * as THREE from 'three';

const DEG = Math.PI / 180;
const GROUND = 3; // 섬 지면 높이 (1 단위 ≈ 4 m)
const EYE = 0.55;
const AVATAR_DIST = 2.1;
const AVATAR_SPREAD = 35 * DEG;
const FLY_MS = 800;
const LOOK_MS = 600;

// 섬: 어둡고 낡은 콘크리트(빛바랜 회갈색), 해설자 표식: 한국 측 #3e5c8a · 일본 측 #8a4b3e, 장소 표시: 먹색
const C = {
  sky: 0xc9d4dc, sea: 0x22374f, ground: 0x58544e, wall: 0x8c8c88, rock: 0x4a463f,
  concrete: [0x7b7d7d, 0x86847f, 0x6f716f, 0x8b877f], old: 0x5c544b, brick: 0x7d4636, pier: 0x878b8c,
  marker: 0x1b2230, kr: 0x3e5c8a, jp: 0x8a4b3e, pole: 0xd8d2c6, base: 0x1b2230,
};
const POLE = 0.42; // 해설자 표식을 세운 막대 높이

// 남북으로 긴 섬 윤곽 (x 동쪽+, z 남쪽+)
const OUTLINE = [[-6, -62], [6, -60], [13, -48], [18, -30], [21, -8], [21, 14], [19, 36], [14, 52], [6, 62], [-6, 64],
  [-15, 56], [-20, 36], [-21, 10], [-20, -16], [-16, -40], [-12, -54]];

// [x, z, 폭(x), 깊이(z), 높이, 종류] — 서쪽·북쪽에 빽빽한 아파트, 동쪽에 탄광 시설 터
const BUILDINGS = [
  [-3, -52, 14, 6, 9, 'apt'], [9, -43, 5, 12, 9, 'apt'], [-13, -40, 5, 10, 8, 'apt'], [-14, -26, 5, 12, 9, 'apt'],
  [-16, -10, 5, 12, 10, 'apt'], [-16, 6, 5, 10, 8, 'apt'], [-16, 20, 5, 12, 9, 'apt'], [-15, 33, 6, 9, 7, 'apt'],
  [-7, 28, 5, 6, 6, 'apt'], [-7, -24, 5, 8, 7, 'apt'], [2, -30, 6, 8, 6, 'apt'], [4, -14, 5, 8, 5, 'apt'],
  [-9, 57, 4, 4, 4, 'apt'], [5, 2, 4, 6, 3, 'apt'], [-6, 14, 4, 5, 5, 'apt'],
  [-12, 46, 5, 7, 5.5, 'old'], // 30号棟 (1916)
  [14, -20, 5, 10, 2, 'ruin'], [15, 2, 4, 6, 1.5, 'brick'], [9, 32, 4, 5, 1.5, 'ruin'],
  // 第二竪坑 터 (벽돌 벽 일부)
  [7, 13.5, 4, 0.6, 1.2, 'brick'], [7, 18.5, 4, 0.6, 1.2, 'brick'], [5, 16, 0.6, 5, 1.2, 'brick'],
  // 総合事務所 터 (벽돌 벽)
  [-2, 37.5, 5, 0.6, 2, 'brick'], [-2, 42.5, 5, 0.6, 2, 'brick'], [-4.5, 40, 0.6, 5, 2, 'brick'], [0.5, 39, 0.6, 2.4, 2, 'brick'],
];

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

function windowTexture() {
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 32;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 32, 32);
  g.fillStyle = 'rgba(58, 50, 42, .22)'; g.fillRect(10, 21, 12, 7); // 창 아래 빗물 얼룩
  g.fillStyle = '#383c42'; g.fillRect(9, 9, 14, 13);
  g.fillStyle = '#cdc8be'; g.fillRect(0, 28, 32, 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 해설자 표식: 사진 보기의 .g-mark와 같은 그림(측 색 원 + 흰 테두리 + 흰 '공식 입장 문서' 아이콘).
// 말하는 쪽은 바깥에 황동색 빛 테두리를 더 그립니다. 원 크기는 두 상태 모두 같습니다.
const DOC_ICON = ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M8.5 12.5h7M8.5 16h7'];
const MARK_R = 44 / 128; // 텍스처 한 변 대비 흰 테두리 원의 반지름
function markerTexture(color, speaking) {
  const S = 128; const c = S / 2;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  const disc = (r, fill) => { g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  if (speaking) {
    const glow = g.createRadialGradient(c, c, 46, c, c, 63);
    glow.addColorStop(0, 'rgba(200, 150, 62, .8)');
    glow.addColorStop(1, 'rgba(200, 150, 62, 0)');
    disc(63, glow);
    disc(50, '#c8963e');
  }
  disc(44, '#ffffff');
  disc(39, `#${color.toString(16).padStart(6, '0')}`);
  g.save();
  g.translate(c - 21, c - 21);
  g.scale(42 / 24, 42 / 24);
  g.strokeStyle = '#ffffff'; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const d of DOC_ICON) g.stroke(new Path2D(d));
  g.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMap({ container, layer, spots, onPin }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const canvas = renderer.domElement;
  canvas.className = 'scene-canvas';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '군함도 3D 지도. 끌어서 360도로 둘러볼 수 있어요.');
  container.append(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.sky);
  scene.fog = new THREE.Fog(C.sky, 240, 560);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1500);
  scene.add(new THREE.HemisphereLight(0xeef2f5, 0x3a4552, 2.2));
  const sun = new THREE.DirectionalLight(0xfff3e2, 1.8);
  sun.position.set(-80, 120, 60);
  scene.add(sun);

  const mats = new Map();
  const mat = (color) => mats.get(color) ?? mats.set(color, new THREE.MeshLambertMaterial({ color })).get(color);

  // 바다·섬·방파제
  const sea = new THREE.Mesh(new THREE.CircleGeometry(900, 48), mat(C.sea));
  sea.rotation.x = -Math.PI / 2;
  scene.add(sea);
  const toShape = (s) => OUTLINE.map(([x, z]) => new THREE.Vector2(x * s, -z * s));
  const extrude = (shape, depth, color) => {
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), mat(color));
    m.rotation.x = -Math.PI / 2;
    m.position.y = -1;
    scene.add(m);
    return m;
  };
  extrude(new THREE.Shape(toShape(1)), GROUND + 1, C.ground);
  const wall = new THREE.Shape(toShape(1));
  wall.holes.push(new THREE.Path(toShape(0.93).reverse()));
  extrude(wall, GROUND + 2.4, C.wall);

  // 가운데 암반 언덕과 그 위의 3号棟
  const hill = new THREE.Mesh(new THREE.CylinderGeometry(5, 11, 7, 9), mat(C.rock));
  hill.position.set(-6, GROUND + 3.5, -4);
  scene.add(hill);

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(unit);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x30353c, transparent: true, opacity: 0.35 });
  const winTex = windowTexture();
  function box(x, z, w, d, h, kind, y0 = GROUND) {
    let material;
    if (kind === 'apt' || kind === 'old') {
      const color = kind === 'old' ? C.old : C.concrete[Math.abs(Math.round(x * 3 + z)) % C.concrete.length];
      const side = (a) => {
        const t = winTex.clone();
        t.needsUpdate = true;
        t.repeat.set(Math.max(1, Math.round(a / 1.4)), Math.max(1, Math.round(h / 1.1)));
        return new THREE.MeshLambertMaterial({ color, map: t });
      };
      const xs = side(d); const zs = side(w); const roof = mat(color);
      material = [xs, xs, roof, roof, zs, zs];
    } else {
      material = mat(kind === 'brick' ? C.brick : kind === 'pier' ? C.pier : C.concrete[2]);
    }
    const m = new THREE.Mesh(unit, material);
    m.scale.set(w, h, d);
    m.position.set(x, y0 + h / 2, z);
    m.add(new THREE.LineSegments(edges, edgeMat));
    scene.add(m);
    return m;
  }
  for (const b of BUILDINGS) box(...b);
  box(-6, -4, 4, 8, 4, 'apt', GROUND + 7); // 3号棟 (언덕 위)
  // ドルフィン桟橋 (동쪽 바다로 뻗은 부두)
  box(25, 30, 12, 3, 1.2, 'pier', GROUND - 1.2);
  const dolphin = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 4, 10), mat(C.pier));
  dolphin.position.set(32, GROUND - 1.5, 30);
  scene.add(dolphin);

  // 장소 표시(바닥 원)와 지도 핀(HTML)
  const markerMat = new THREE.MeshBasicMaterial({ color: C.marker, transparent: true, opacity: 0.75 });
  const pins = spots.map((s) => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 20), markerMat);
    disc.position.set(s.map.x, GROUND + 0.04, s.map.z);
    scene.add(disc);
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pin';
    el.setAttribute('aria-label', `${s.id}번 장소 ${s.ko}로 이동`);
    const ring = document.createElement('span'); ring.className = 'ring';
    const num = document.createElement('span'); num.className = 'num'; num.textContent = String(s.id);
    const name = document.createElement('span'); name.className = 'name'; name.textContent = s.ko;
    el.append(ring, num, name);
    el.addEventListener('click', () => onPin?.(s.id));
    layer.append(el);
    return { s, el, pos: new THREE.Vector3(s.map.x, GROUND + 2.6, s.map.z) };
  });

  // 해설자 표식: 작은 막대 위에 세운 둥근 표식(크기·모양 동일, 색만 다름). 표식은 늘 카메라를 향합니다.
  const sides = {
    kr: { color: C.kr, flag: 'flag-kr.svg', label: 'AI 가이드 A · 한국 정부 공식 입장' },
    jp: { color: C.jp, flag: 'flag-jp.svg', label: 'AI 가이드 B · 일본 정부 공식 입장' },
  };
  const avatars = {};
  const poleGeo = new THREE.CylinderGeometry(0.022, 0.022, POLE, 8);
  const baseGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.03, 16);
  for (const [key, info] of Object.entries(sides)) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, mat(C.pole));
    pole.position.y = POLE / 2;
    const base = new THREE.Mesh(baseGeo, mat(C.base));
    base.position.y = 0.015;
    const tex = { idle: markerTexture(info.color, false), talk: markerTexture(info.color, true) };
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.idle, transparent: true, depthWrite: false }));
    g.add(base, pole, sprite);
    g.visible = false;
    scene.add(g);
    const tag = document.createElement('div');
    tag.className = `avatar-tag ${key}`;
    tag.hidden = true;
    const flag = document.createElement('img'); flag.src = info.flag; flag.alt = '';
    const name = document.createElement('b'); name.append(flag, info.label);
    const bubble = document.createElement('p'); bubble.className = 'bubble';
    tag.append(name, bubble);
    layer.append(tag);
    avatars[key] = { g, sprite, tex, tag, bubble, anchor: new THREE.Vector3() };
  }
  // 표식 크기: 넓은 화면에서 사진 보기 표식(72px)과 비슷하게, 휴대폰에서는 조금 작게. 이름표는 표식 바로 위에 붙습니다.
  const markScale = () => (container.clientWidth < 760 ? 0.3 : 0.36);
  function sizeMarks() {
    const s = markScale();
    for (const a of Object.values(avatars)) {
      a.sprite.scale.set(s, s, 1);
      a.sprite.position.y = POLE + s * MARK_R;
      a.anchor.copy(a.g.position);
      a.anchor.y += POLE + s * 0.78 + 0.03;
    }
  }
  // 두 표식이 패널을 뺀 빈 화면 안에 함께 보이도록(사진 보기의 28%·72%처럼) 벌림 각도를 화면 폭에 맞춥니다.
  let here = null;
  let aimed = false; // 도착한 뒤 학생이 아직 시선을 움직이지 않았는지
  let reach = { dist: AVATAR_DIST, pitch: -0.04 };
  const focal = () => container.clientHeight / 2 / Math.tan((62 * DEG) / 2);
  function spreadAngle() {
    const w = container.clientWidth - inset.right;
    if (w <= 0 || !container.clientHeight) return AVATAR_SPREAD;
    return Math.min(AVATAR_SPREAD, Math.atan((w * 0.25) / focal()));
  }
  // 이름표 위끝~받침이 위 바와 아래 패널 사이 빈 곳 가운데에 다 들어오도록 거리와 고개 각도를 정합니다(좁으면 조금 물러섭니다).
  function fitReach() {
    const h = container.clientHeight;
    const free = h - inset.bottom - inset.top;
    if (!h || free < 80) return { dist: AVATAR_DIST, pitch: -0.04 };
    const f = focal(); const yc = (h - inset.bottom) / 2; const ym = inset.top + free / 2;
    const s = markScale(); const tagH = 26;
    const ha = POLE + s * 0.78 + 0.03 - EYE;
    const want = (2 * (yc - ym) - tagH) / f;
    for (let d = AVATAR_DIST; ; d += 0.1) {
      const ta = Math.atan2(ha, d); const tb = Math.atan2(-EYE, d);
      let lo = -0.6; let hi = 0.45;
      for (let i = 0; i < 30; i++) {
        const p = (lo + hi) / 2;
        if (Math.tan(ta - p) + Math.tan(tb - p) > want) lo = p; else hi = p;
      }
      const p = (lo + hi) / 2;
      const span = f * (Math.tan(ta - p) - Math.tan(tb - p)) + tagH;
      if (span <= free * 0.9 || d >= 4.2) return { dist: d, pitch: p };
    }
  }
  function placeAvatars() {
    reach = fitReach();
    if (here) {
      const yaw = here.map.yaw * DEG; const sp = spreadAngle();
      for (const [key, sign] of [['kr', -1], ['jp', 1]]) {
        const a = yaw + sign * sp;
        avatars[key].g.position.set(here.map.x + Math.sin(a) * reach.dist, GROUND, here.map.z - Math.cos(a) * reach.dist);
      }
      if (aimed && anim?.kind === 'fly') anim.to.pitch = reach.pitch;
      else if (aimed && !anim) view.pitch = reach.pitch;
    }
    sizeMarks();
  }

  // ── 카메라 상태 ────────────────────────────────
  // 가로 화면: 섬을 옆에서(긴 쪽이 가로). 세로 화면(휴대폰·태블릿): 남쪽에서 바라봐 섬을 세로로 세우고 폭에 맞춤.
  const portrait = () => camera.aspect < 0.85;
  const home = () => (portrait()
    ? { target: new THREE.Vector3(12, GROUND, 8), yaw: 0 }
    : { target: new THREE.Vector3(0, GROUND, 2), yaw: -80 * DEG });
  const view = { target: new THREE.Vector3(0, GROUND, 2), yaw: -80 * DEG, pitch: -0.6, dist: 150, fov: 50 };
  const inset = { top: 0, right: 0, bottom: 0 };
  let mode = 'overview';
  let anim = null;
  let dirty = true;
  const dir = new THREE.Vector3();

  const fitDist = () => {
    const hfov = 2 * Math.atan(Math.tan((50 * DEG) / 2) * Math.max(0.3, camera.aspect));
    if (portrait()) return Math.min(360, Math.max(40 / Math.tan(hfov / 2), 48 / Math.tan(25 * DEG)));
    return Math.min(360, Math.max(110, 72 / Math.tan(hfov / 2)));
  };
  const limits = () => (mode === 'overview'
    ? { pitch: [-1.3, -0.18], dist: [fitDist() * 0.5, fitDist() * 1.6] }
    : { pitch: [-0.6, 0.45], fov: [35, 75] });
  const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));

  function apply() {
    const cp = Math.cos(view.pitch);
    dir.set(Math.sin(view.yaw) * cp, Math.sin(view.pitch), -Math.cos(view.yaw) * cp);
    camera.position.copy(view.target).addScaledVector(dir, -view.dist);
    camera.lookAt(camera.position.clone().add(dir));
    if (camera.fov !== view.fov) { camera.fov = view.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  function setView(v) {
    view.target.copy(v.target); view.yaw = v.yaw; view.pitch = v.pitch; view.dist = v.dist; view.fov = v.fov;
    dirty = true;
  }
  function animateTo(to, ms, kind) {
    const from = { target: view.target.clone(), yaw: view.yaw, pitch: view.pitch, dist: view.dist, fov: view.fov };
    const goal = { ...from, ...to };
    const turn = ((((goal.yaw - from.yaw) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    goal.yaw = from.yaw + turn;
    if (reduced || ms <= 0) { anim = null; setView(goal); return; }
    anim = { from, to: goal, t0: performance.now(), ms, kind };
    dirty = true;
  }
  function stepAnim(now) {
    const { from, to, t0, ms } = anim;
    const t = Math.min(1, (now - t0) / ms);
    const k = ease(t);
    view.target.lerpVectors(from.target, to.target, k);
    view.yaw = from.yaw + (to.yaw - from.yaw) * k;
    view.pitch = from.pitch + (to.pitch - from.pitch) * k;
    view.dist = Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * k);
    view.fov = from.fov + (to.fov - from.fov) * k;
    if (t >= 1) anim = null;
  }
  // 학생이 조작하면: 시선 이동은 즉시 멈추고, 장소 이동은 바로 도착시킵니다.
  function interrupt() {
    aimed = false;
    if (!anim) return;
    if (anim.kind === 'fly') setView(anim.to);
    anim = null;
  }

  // ── 끌기·휠·핀치 ──────────────────────────────
  const pointers = new Map();
  let pinch = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    interrupt();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) pinch = pinchDist();
  });
  const pinchDist = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x; const dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 1) {
      const lim = limits();
      if (mode === 'overview') {
        view.yaw += dx * 0.006;
        view.pitch = clamp(view.pitch - dy * 0.004, lim.pitch);
      } else {
        const k = (view.fov * DEG) / Math.max(200, canvas.clientHeight);
        view.yaw -= dx * k * 1.2;
        view.pitch = clamp(view.pitch + dy * k, lim.pitch);
      }
      dirty = true;
    } else if (pointers.size === 2) {
      const d = pinchDist();
      if (pinch) zoom((pinch - d) * 4);
      pinch = d;
    }
  });
  const release = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = 0; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); interrupt(); zoom(e.deltaY); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { rotate(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { rotate(1); e.preventDefault(); }
  });
  function zoom(delta) {
    const lim = limits();
    if (mode === 'overview') view.dist = clamp(view.dist * Math.exp(delta * 0.0012), lim.dist);
    else view.fov = clamp(view.fov * Math.exp(delta * 0.0008), lim.fov);
    dirty = true;
  }

  // ── 화면 크기 ─────────────────────────────────
  function resize() {
    const w = container.clientWidth; const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (inset.right || inset.bottom) camera.setViewOffset(w, h, inset.right / 2, inset.bottom / 2, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (mode === 'overview' && !anim) view.dist = clamp(view.dist, limits().dist);
    placeAvatars();
    dirty = true;
  }
  new ResizeObserver(resize).observe(container);

  // ── HTML 라벨 투영 ────────────────────────────
  const tmp = new THREE.Vector3();
  function place(el, pos, w, h, minY = -Infinity) {
    tmp.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    if (tmp.z > -0.2) { el.style.visibility = 'hidden'; return; }
    tmp.applyMatrix4(camera.projectionMatrix);
    const x = ((tmp.x + 1) / 2) * w; const y = Math.max(minY, ((1 - tmp.y) / 2) * h);
    const off = x < -60 || x > w + 60 || y < -60 || y > h + 60;
    el.style.visibility = off ? 'hidden' : '';
    if (!off) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  // 위 바와 아래 시트 사이 빈 곳이 좁으면 말풍선을 작게(2줄) 줄여 해설자 몸·이름표가 보이게
  const compact = (h) => h - inset.bottom - inset.top < 400;
  function updateLabels() {
    const w = container.clientWidth; const h = container.clientHeight;
    const flying = anim?.kind === 'fly';
    for (const p of pins) {
      p.el.hidden = mode !== 'overview' || flying;
      if (!p.el.hidden) place(p.el, p.pos, w, h);
    }
    for (const a of Object.values(avatars)) {
      a.tag.hidden = mode === 'overview' || flying;
      a.tag.classList.toggle('compact', compact(h));
      if (!a.tag.hidden) place(a.tag, a.anchor, w, h, inset.top + a.tag.offsetHeight + 4);
    }
  }

  let stopped = false;
  function frame(now) {
    if (stopped) return;
    requestAnimationFrame(frame);
    if (anim) { stepAnim(now); dirty = true; }
    if (!dirty) return;
    dirty = false;
    apply();
    renderer.render(scene, camera);
    updateLabels();
  }
  resize();
  setView({ ...home(), pitch: -0.6, dist: fitDist(), fov: 50 });
  requestAnimationFrame(frame);

  // ── 바깥에서 쓰는 기능 ─────────────────────────
  function quiet() {
    for (const a of Object.values(avatars)) {
      a.bubble.textContent = '';
      a.tag.classList.remove('speaking');
      a.sprite.material.map = a.tex.idle;
    }
    dirty = true;
  }
  function flyTo(id) {
    const s = spots.find((x) => x.id === id);
    if (!s) return;
    mode = id;
    here = s;
    aimed = true;
    quiet();
    const yaw = s.map.yaw * DEG;
    placeAvatars();
    for (const av of Object.values(avatars)) av.g.visible = true;
    animateTo({ target: new THREE.Vector3(s.map.x, GROUND + EYE, s.map.z), yaw, pitch: reach.pitch, dist: 0.01, fov: 62 }, FLY_MS, 'fly');
  }
  function overview() {
    mode = 'overview';
    here = null;
    quiet();
    for (const a of Object.values(avatars)) a.g.visible = false;
    animateTo({ target: home().target, pitch: -0.6, dist: fitDist(), fov: 50 }, FLY_MS, 'fly');
  }
  // 해설자 이름표가 위 바 바로 아래(빈 곳의 윗부분)에 오도록 고개 각도를 계산
  function gazePitch(av, flat) {
    const h = container.clientHeight;
    const free = h - inset.bottom - inset.top;
    if (!h || free < 80) return -0.06;
    const tagH = av.tag.offsetHeight || 40;
    const yt = Math.min(h - inset.bottom - 30, inset.top + tagH + 16);
    const yc = (h - inset.bottom) / 2;
    const fov = anim?.kind === 'fly' ? anim.to.fov : view.fov;
    const f = h / 2 / Math.tan((fov * DEG) / 2);
    const elev = Math.atan2(av.anchor.y - view.target.y, flat);
    return clamp(elev - Math.atan((yc - yt) / f), limits().pitch);
  }
  function lookAt(side) {
    if (mode === 'overview') return;
    aimed = false;
    const av = avatars[side];
    const dx = av.g.position.x - view.target.x; const dz = av.g.position.z - view.target.z;
    const yaw = Math.atan2(dx, -dz);
    animateTo({ yaw, pitch: gazePitch(av, Math.hypot(dx, dz)) }, LOOK_MS, 'look');
  }
  // src: 말풍선 끝에 붙이는 짧은 출처('— 출처: 기관'). 본문은 줄 수를 제한해도 출처 줄은 항상 보입니다.
  function say(side, text, src = '') {
    if (mode === 'overview') return;
    quiet();
    const av = avatars[side];
    const body = document.createElement('span'); body.className = 'bubble-text'; body.textContent = text;
    av.bubble.append(body);
    if (src) {
      const cite = document.createElement('span'); cite.className = 'bubble-src'; cite.textContent = `— 출처: ${src}`;
      cite.title = cite.textContent;
      av.bubble.append(cite);
    }
    av.tag.classList.add('speaking');
    av.sprite.material.map = av.tex.talk;
    dirty = true;
    lookAt(side);
  }
  function rotate(step) {
    if (anim?.kind === 'fly') interrupt();
    aimed = false;
    animateTo({ yaw: view.yaw + step * (mode === 'overview' ? -30 : 30) * DEG }, reduced ? 0 : 400, 'look');
  }
  function setDone(doneIds, lockedIds = []) {
    for (const p of pins) {
      const done = doneIds.includes(p.s.id);
      const locked = lockedIds.includes(p.s.id);
      p.el.classList.toggle('done', done);
      p.el.classList.toggle('locked', locked);
      p.el.setAttribute('aria-disabled', String(locked));
      p.el.setAttribute('aria-label', `${p.s.id}번 장소 ${p.s.ko}${locked ? ' — 잠김(앞 장소를 먼저 조사)' : '로 이동'}`);
      p.el.querySelector('.num').textContent = done ? '✓' : locked ? '🔒' : String(p.s.id);
    }
  }
  function setInset(next) {
    inset.top = next.top ?? 0;
    inset.right = next.right ?? 0;
    inset.bottom = next.bottom ?? 0;
    resize();
  }

  return { flyTo, overview, lookAt, say, rotate, setDone, setInset, get mode() { return mode; },
    stop() { stopped = true; renderer.dispose(); } };
}
