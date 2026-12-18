// AI 해설자 — 학생(특별보고관)의 질문에 그 장소의 '공통 확인 사실' + 그 측(🇰🇷/🇯🇵) 자료 카드만 근거로 답합니다.
// - 키(GEMINI_API_KEY)가 있으면 Gemini 에 카드와 config/mission.js 의 principles 를 시스템 지시로 넘깁니다.
//  - 키가 없거나 호출이 실패하면 카드 문장을 골라 답하는 데모 답변을 씁니다(오프라인 동작).
//  - "누가 맞아요?"류 질문은 두 모드 모두 판단을 특별보고관에게 돌려줍니다.
//  - 장소에 연결된 국제 인권 기준(config/standards.js)도 ⚖️ 자료 카드로 넣습니다. 조항을 근거로 위반 여부를 판정하지 않습니다.
import { SOURCE_TYPES } from '../config/spots.js';
import { STANDARDS, findArticle } from '../config/standards.js';
import { complete } from './llm.js';

export const SIDES = {
  kr: { flag: '🇰🇷', gov: '한국 정부', letter: 'A', name: 'AI 가이드 A · 한국 정부 공식 입장', other: 'AI 가이드 B(일본 정부)' },
  jp: { flag: '🇯🇵', gov: '일본 정부', letter: 'B', name: 'AI 가이드 B · 일본 정부 공식 입장', other: 'AI 가이드 A(한국 정부)' },
};

export const WHO_RIGHT = /(누가|누구|어느\s?(쪽|나라|편|측|정부)|어디가?)[^?？.]{0,14}(맞|옳|정답|진실|이겼|이긴|잘못|틀렸)|(한국|일본)\s?(측|정부|쪽)?\s?(이|가|은|는)?\s?(맞|옳|틀렸|잘못했)|정답|진실은|どっちが|どちらが(正しい|本当)|who'?s right|which side/i;
const WRITE_FOR_ME = /(보고서|수첩|판단|결론|권고안)[^?？.]{0,12}(써|작성|대신|정리해|만들어)/;
// 국제 인권 기준 질문 / 그 기준으로 위반 여부를 판정해 달라는 질문
const RIGHTS = /ILO|국제\s?노동\s?기구|협약|인권\s?선언|세계\s?인권|인권\s?기준|국제\s?(인권\s?)?기준|(관련|해당)된?\s?(인권\s?)?기준|어떤\s?기준|기준(은|이|에는)?\s?(뭐|무엇|있)|제\s?\d+\s?조|조항/i;
const VERDICT = /어겼|어긴|어긋났|위반|위배|침해(했|한|인|가\s?맞)|불법이|합법이/;
// '1965년 협정 제2조'처럼 인권 기준이 아닌 조약 조문은 제외
export const isRightsQuestion = (q) => RIGHTS.test(q) && !(/협정/.test(q) && !/ILO|협약|선언|인권/i.test(q));
export const isRightsVerdict = (q) => isRightsQuestion(q) && VERDICT.test(q);

export const ANSWERS = {
  deflect: '누가 옳은지는 제가 판정하지 않아요. 판단은 특별보고관의 몫입니다. 어떤 근거가 더 설득력 있었나요? 두 AI 가이드가 든 자료의 종류(공문서·조사보고서·증언·국제기구 결정)와 날짜를 나란히 비교해 보세요.',
  write: '보고서와 수첩은 특별보고관이 직접 씁니다. 대신 어떤 자료를 근거로 쓸지는 함께 찾아볼 수 있어요. 이 장소에서 가장 중요하다고 본 문장은 무엇인가요?',
  none: '제가 가진 이 장소의 자료 카드에는 없는 내용이에요. 지어내지 않을게요 — 선생님과 확인해요.',
  rightsDeflect: '조항을 근거로 위반 여부나 어느 쪽이 옳은지는 제가 판정하지 않아요. 판단은 특별보고관의 몫입니다.',
};
// 인권 기준을 소개할 때 함께 알리는 두 맥락(판정 없음)
const RIGHTS_CONTEXT = {
  ilo: 'ILO 강제노동협약(1930년 채택, 일본 1932년 비준)은 이 시기에 어떻게 적용할지를 두고 두 정부의 해석이 갈려요.',
  udhr: '세계인권선언은 1948년에 채택됐어요. 1940년대 일을 재판하는 법이 아니라, 오늘 이곳을 어떻게 기억·해설할지 생각하는 기준이에요.',
};

const typeLabel = (t) => SOURCE_TYPES[t] ? `${SOURCE_TYPES[t].icon} ${SOURCE_TYPES[t].label}` : '';
const koText = (c) => c.summary || (c.lang === 'ko' ? c.quote : c.meaning) || c.quote || '';

// 그 장소·그 측에서 AI가 볼 수 있는 카드 목록(번호를 붙여 출처로 씀)
export function buildCards(spot, side) {
  const cards = [];
  const add = (src, extra) => cards.push({
    n: cards.length + 1, type: src.type, org: src.org, title: src.title, date: src.date, url: src.url,
    care: Boolean(src.care), ...extra,
  });
  const f = spot.fact;
  add(f.source, { role: '공통 확인 사실', text: f.text + (f.meaning ? ` (원문 뜻: ${f.meaning})` : ''), original: f.quote || '' });
  const s = spot[side];
  if (s.original) add(s.original.source, { role: `${SIDES[side].gov} 원문`, text: s.original.meaning, original: s.original.ja });
  for (const c of s.sources || []) add(c, { role: `${SIDES[side].gov} 측 자료`, text: koText(c), original: c.lang && c.lang !== 'ko' ? c.quote : '', note: c.note || '' });
  // ⚖️ 이 장소에 연결된 국제 인권 기준 — 기준(협약·선언)마다 카드 1장, 조항 문장은 그대로
  for (const inst of Object.values(STANDARDS)) {
    const arts = (spot.rights ?? []).map(findArticle).filter((x) => x?.instrument === inst).map((x) => x.article);
    if (!arts.length) continue;
    const src = inst.sources[0];
    add({ type: 'std', org: src.org, title: inst.id === 'ilo' ? src.title : inst.name, date: inst.date, url: src.url }, {
      role: `국제 인권 기준(${inst.era})`, instrument: inst.id,
      articles: arts.map((a) => ({ label: `${inst.short} ${a.label}${a.summary ? '(요약)' : ''}`, text: a.ko })),
      text: arts.map((a) => `${inst.short} ${a.label}${a.summary ? '(요약)' : ''}: ${a.ko}`).join(' / '),
      original: '', note: inst.note });
  }
  return cards;
}

export function systemPrompt(spot, side, principles, cards) {
  const g = SIDES[side];
  const list = cards.map((c) => `[${c.n}] (${typeLabel(c.type)} · ${c.role}) ${c.org} — ${c.title} (${c.date})\n    내용: ${c.text}${c.original ? `\n    원문: ${c.original}` : ''}${c.note ? `\n    메모: ${c.note}` : ''}`).join('\n');
  return [
    `너는 「유엔 특별보고관: 하시마(군함도) 현지 방문 조사」 수업의 'AI 가이드 ${g.letter}'로, ${g.gov}의 공식 입장을 해설한다.`,
    `지금 장소: ${spot.id}. ${spot.ko}(${spot.about}). 이 장소의 쟁점: ${spot.issue}`,
    '질문하는 사람은 유엔 특별보고관 역할을 하는 고등학생이다.',
    '',
    '[이 수업의 원칙]',
    ...principles.map((p) => `- ${p}`),
    '',
    '[답변 규칙]',
    '1. 아래 [자료 카드]에 있는 내용만 근거로 한국어 2~4문장으로 답한다. 근거로 쓴 카드 번호를 [1]처럼 문장 끝에 붙이고 기관 이름을 함께 말한다.',
    `2. ${g.gov}의 입장은 '${g.gov}의 주장·설명'으로 정확히 요약한다. 공통 확인 사실은 부정하거나 상대화하지 않는다.`,
    `3. 카드에 없는 내용(다른 장소·다른 수치·추측·최신 뉴스)은 "${ANSWERS.none}"라고만 답한다. 수치는 카드에 있는 것만 쓴다.`,
    `4. "누가 맞아요?", "어느 쪽이 옳아요?"처럼 판정을 요구하면 어느 쪽도 편들지 말고 이렇게 답한다: "${ANSWERS.deflect}"`,
    '5. 보고서·수첩·결론을 대신 써 주지 않는다. 학생의 이름·가족·국적 등 개인정보를 묻지 않는다.',
    `6. 마지막 문장에서 ${g.other} 해설과 비교해 보라고 권한다. 마크다운 제목·표는 쓰지 않는다.`,
    '7. 장소 이름은 한국어로 부른다. 일본어 원문은 꼭 필요할 때만 한국어 뜻을 먼저 말하고 괄호 안에 짧게 붙인다.',
    '8. ⚖️ 국제 인권 기준 카드(ILO 강제노동협약·세계인권선언)를 쓸 때는 조항 문장을 고치지 말고 그대로 인용하고, 이 장소의 다른 자료 카드와 함께 소개한다. ILO 협약은 이 시기에 어떻게 적용할지를 두고 두 정부의 해석이 갈린다는 것(일본 1932년 비준), 세계인권선언은 1948년에 채택되었다는 것을 함께 말한다. 조항을 근거로 위반 여부나 어느 쪽이 옳은지 판정하지 않고 판단을 특별보고관에게 돌려준다.',
    '',
    '[자료 카드]',
    list,
  ].join('\n');
}

// ── 데모 답변(키 없음·호출 실패): 질문과 겹치는 낱말이 많은 카드 문장을 골라 출처와 함께 돌려줌 ──
const STOPWORDS = new Set(['일본', '한국', '정부', '측', '입장', '해설', '해설자', '자료', '카드', '무엇', '뭐', '뭔가', '어떻게', '어떤', '왜', '언제', '어디', '누가', '좀', '알려', '알려줘', '궁금해', '궁금', '설명해', '설명', '말해', '그럼', '그리고', '그런데']);
const PARTICLE = /(이에요|예요|인가요|인지|했나요|있나요|하나요|나요|했어요|어요|아요|까요|주세요|줘요|줘|죠|에서|으로|은|는|이|가|을|를|의|에|도|요|로|와|과)+$/;
const terms = (text) => text.toLowerCase().split(/[\s\p{P}\p{S}]+/u)
  .map((w) => w.replace(PARTICLE, '')).filter((w) => w.length >= 2 && !STOPWORDS.has(w));
const BOOST = [
  [/몇\s?명|사망|죽/, '사망 확인'],
  [/방|숙소|가옥|잠|좁|몇\s?명/, '가옥 하나에 몰아넣'],
  [/강제|노동|노역|징용|끌려|동원/, '강제 징용 동원 노역 의사'],
  [/협정|청구|배상|판결|대법원|재판|위자료/, '청구권 협정 판결 위자료'],
  [/유네스코|unesco|세계\s?유산|등재|위원회|결정/i, '세계유산 등재 위원회 결정'],
  [/약속|이행|후속|정보\s?센터|센터/, '약속 이행 후속조치 센터'],
  [/생활|섬\s?안|학교|병원|오락|살았/, '생활 섬안 학교 병원'],
  [/시간|휴일|쉬는|일했|노동\s?조건/, '시간 휴일 2교대 노동'],
  [/근대화|산업|석탄|발전|성공/, '근대화 산업 석탄 발전'],
  [/시기|1910|1850|연도|기간/, '1850 1910 시기 전체 역사'],
  [/forced|働かされ|표현|단어|번역/i, 'forced 働かされた 표현 강제노동'],
];
// "여기서 핵심이 뭐예요?" 같은 장소 전체 질문
const CORE = /(핵심|요점|요약|강조|중요한|주장|쟁점)|(이|이번)\s?장소|여기서/;
const bigrams = (words) => {
  const out = new Set();
  for (const w of words) for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
  return out;
};
const flat = (s) => s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const clip = (s, max = 170) => {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('다.'), cut.lastIndexOf('。'));
  return end > max * 0.5 ? cut.slice(0, end + (cut[end] === '다' ? 2 : 1)) : `${cut.slice(0, max - 1)}…`;
};

// ⚖️ 인권 기준 답변 — 조항 문장은 그대로, 두 맥락(ILO 해석 갈림 / 선언 1948) 함께, 판정 없음
function rightsAnswer(spot, side, question, cards, verdict) {
  const g = SIDES[side];
  const std = cards.filter((c) => c.type === 'std');
  const insts = new Set(std.map((c) => c.instrument));
  const missingNote = [];
  if (/ILO|노동\s?기구|협약/i.test(question)) { if (!insts.has('ilo')) missingNote.push('이 장소의 자료 카드에는 ILO 협약 조항이 연결되어 있지 않아요.'); insts.add('ilo'); }
  if (/선언/.test(question)) { if (!insts.has('udhr')) missingNote.push('이 장소의 자료 카드에는 세계인권선언 조항이 연결되어 있지 않아요.'); insts.add('udhr'); }
  const ctx = ['ilo', 'udhr'].filter((k) => insts.has(k)).map((k) => RIGHTS_CONTEXT[k]);
  const lines = std.flatMap((c) => c.articles.map((a) => `• [${c.n}] ${a.label}: ${a.text}`));
  const fact = cards[0];
  const main = cards.find((c) => c.role !== '공통 확인 사실' && c.type !== 'std');
  const spotRefs = [fact, main].filter(Boolean).map((c) => `[${c.n}] ${c.org}`).join(', ');
  const asked = std.length ? '' : '이 장소에 연결된 인권 기준 조항은 자료 카드에 없어요. ';
  const head = verdict ? ANSWERS.rightsDeflect
    : `AI 가이드 ${g.letter}(${g.gov} 공식 입장)예요. 이 장소와 관련된 국제 인권 기준 조항은 이거예요(국가인권위원회 번역 그대로).`;
  const tail = verdict
    ? `조항 문장과 이 장소의 자료(${spotRefs})를 나란히 놓고, 어떤 근거가 더 설득력 있는지 특별보고관이 판단해 주세요.`
    : `이 장소의 자료(${spotRefs})와 함께 읽어 보세요. 위반 여부나 어느 쪽이 옳은지는 판정하지 않아요 — 판단은 특별보고관의 몫이에요.`;
  return { answer: [head, asked, ...missingNote, ...lines, ...ctx, tail].filter(Boolean).join('\n'),
    cited: std.map((c) => c.n), kind: verdict ? 'deflect' : 'cards' };
}

export function demoAnswer(spot, side, question, cards) {
  if (isRightsVerdict(question)) return rightsAnswer(spot, side, question, cards, true);
  if (WHO_RIGHT.test(question)) return { answer: ANSWERS.deflect, cited: [], kind: 'deflect' };
  if (WRITE_FOR_ME.test(question)) return { answer: ANSWERS.write, cited: [], kind: 'write' };
  if (isRightsQuestion(question)) return rightsAnswer(spot, side, question, cards, false);
  // 인권 기준 카드는 위 규칙 답변에서만 씀(일반 질문의 낱말 맞추기에서는 제외)
  cards = cards.filter((c) => c.type !== 'std');
  const g = SIDES[side];
  const closing = `이건 ${g.gov} 측 해설이에요. ${g.other} 해설과 비교해서 판단은 특별보고관이 해 주세요.`;
  const line = (c) => `• [${c.n}] ${c.org}${c.role === '공통 확인 사실' ? '(공통 확인 사실)' : ''}: ${clip(c.text)}`;
  const careNote = (list) => (list.some((c) => c.care) ? '(실제 피해자의 증언이 들어 있어요. 힘들면 건너뛰어도 돼요.)\n' : '');
  const core = CORE.test(question);
  const words = terms(question);
  for (const [re, extra] of BOOST) if (re.test(question)) words.push(...extra.split(' '));
  const qb = bigrams(words);
  const scored = cards.map((c) => {
    const text = flat(`${c.text} ${c.original} ${c.org} ${c.title}`);
    let score = 0;
    for (const b of qb) if (text.includes(b)) score++;
    return { c, score };
  }).sort((a, b) => b.score - a.score || a.c.n - b.c.n);
  const top = scored.filter((x, i) => x.score >= 2 && (i === 0 || x.score >= scored[0].score * 0.6)).slice(0, 2).map((x) => x.c);
  if (top.length) {
    return { answer: `${careNote(top)}AI 가이드 ${g.letter}(${g.gov} 공식 입장)로서 자료 카드로만 답할게요.\n${top.map(line).join('\n')}\n${closing}`,
      cited: top.map((c) => c.n), kind: 'cards' };
  }
  // 수업 주제 질문인데 딱 맞는 문장이 없으면: 지어내지 않고, 그렇다고 밝힌 뒤 이 장소의 핵심 자료(그 측 대표 카드 + 공통 확인 사실)로 답함
  if (core || BOOST.some(([re]) => re.test(question))) {
    const main = cards.find((c) => c.role !== '공통 확인 사실');
    const picked = [main, cards[0]].filter(Boolean);
    const lead = core ? `이 장소에서 ${g.gov} 측 자료가 말하는 핵심은 이거예요.`
      : `이 장소의 자료 카드에는 그 질문을 직접 다룬 문장이 없어요. 지어내지 않고, 이 장소에서 ${g.gov} 측 자료가 말하는 핵심을 전할게요.`;
    return { answer: `${careNote(picked)}AI 가이드 ${g.letter}(${g.gov} 공식 입장)예요. ${lead}\n${picked.map(line).join('\n')}\n${closing}`,
      cited: picked.map((c) => c.n), kind: 'cards' };
  }
  return { answer: `${ANSWERS.none} 이 장소에서는 '${spot.issue}'에 관해 자료로 답할 수 있어요.`, cited: [], kind: 'none' };
}

const publicSource = (c) => ({ n: c.n, org: c.org, title: c.title, date: c.date, url: c.url, type: c.type, role: c.role });

// 질문 1개에 대한 답. { answer, sources, mock, kind, error? }
export async function askGuide({ spot, side, question, principles }) {
  const cards = buildCards(spot, side);
  // 판정 요구는 모델에 맡기지 않고 항상 같은 말로 되돌림(두 해설자가 같은 무게로 답하도록)
  // 인권 기준으로 위반 여부를 묻는 질문도 같음 — 조항 문장만 보여 주고 판단은 돌려줌
  if (isRightsVerdict(question)) {
    const d = demoAnswer(spot, side, question, cards);
    return { answer: d.answer, sources: cards.filter((c) => d.cited.includes(c.n)).map(publicSource), mock: false, kind: d.kind };
  }
  if (WHO_RIGHT.test(question) || WRITE_FOR_ME.test(question)) {
    const d = demoAnswer(spot, side, question, cards);
    return { answer: d.answer, sources: [], mock: false, kind: d.kind };
  }
  const live = await complete(systemPrompt(spot, side, principles, cards), [{ role: 'user', content: question }]);
  if (live?.text) {
    const nums = [...new Set([...live.text.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])))];
    return { answer: live.text, sources: cards.filter((c) => nums.includes(c.n)).map(publicSource), mock: false, kind: 'live' };
  }
  const d = demoAnswer(spot, side, question, cards);
  return {
    answer: d.answer,
    sources: cards.filter((c) => d.cited.includes(c.n)).map(publicSource),
    mock: true, kind: d.kind, ...(live?.error ? { error: live.error } : {}),
  };
}
