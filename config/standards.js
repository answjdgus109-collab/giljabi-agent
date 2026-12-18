// ─────────────────────────────────────────────────────────────
//  국제 인권 기준 — 화면 위 바 「📜 인권 기준」 서랍 · 장소 카드의 관련 조항 · AI 해설자 자료 카드 · 보고서 '4-0. 근거로 든 기준'
//  이 파일 하나만 고치면 네 곳에 함께 반영됩니다.
//
//  원칙
//   - 조항 문장은 출처의 번역문을 고치지 않고 그대로 옮깁니다. 요약한 조항만 summary: true 로 표시합니다.
//   - 당시 기준(ILO 강제노동협약 제29호, 1930)과 오늘의 기준(세계인권선언, 1948)을 나눠 보여 줍니다.
//   - "어느 나라가 위반했다" 같은 판정 문장은 넣지 않습니다. 판단은 특별보고관(학생)이 자료로 합니다.
//   - 장소별 관련 조항은 config/spots.js 의 rights(조항 id 목록)로 고릅니다.
// ─────────────────────────────────────────────────────────────

export const SUMMARY_NOTE = '※ 요약입니다. 전문은 출처 링크에서 확인하세요.';

export const STANDARDS = {
  ilo: {
    id: 'ilo',
    era: '당시 기준',
    name: 'ILO 강제노동협약(제29호, 1930)',
    short: 'ILO 제29호',
    tab: '당시 기준 · ILO 강제노동협약(제29호, 1930)',
    tone: 'gray',
    date: '1930',
    langs: ['ko'],
    note: '1930년 국제노동기구(ILO)가 채택한 협약입니다. 일본은 1932년에 비준했습니다. 이 협약을 이 시기에 어떻게 적용할지는 해석이 갈립니다. 일본 정부는 전쟁 중 자국민 징용은 강제노동이 아니라는 입장이고, ILO 전문가위원회(1999)는 강제노동에 해당한다고 보았습니다. 판단은 특별보고관이 자료로 합니다.',
    sources: [
      { org: '국가인권위원회', title: 'ILO 강제노동협약(제29호) 국문 번역', url: 'https://uhr.humanrights.go.kr/pub/uhrstd/pair/line/992', lang: 'ko' },
    ],
    articles: [
      { id: 'ilo1-1', label: '제1조 1항',
        ko: '이 협약을 비준하는 국제노동기구 회원국은 가능한 한 조속히 모든 형태의 강제 또는 의무 노동의 사용을 금지할 것을 약속한다.' },
      { id: 'ilo2-1', label: '제2조 1항',
        ko: '이 협약의 목적상 강제 또는 의무 노동은 어떤 사람이 처벌의 위협하에서 강요받았거나 자발적으로 제공하지 않은 모든 노동이나 서비스를 의미한다.' },
      { id: 'ilo2-2d', label: '제2조 2항 라목', summary: true,
        ko: '전쟁이나 재해 같은 \'긴급한 경우\'에 부과되는 노동은 이 협약의 강제 노동에서 제외된다.' },
      { id: 'ilo4-1', label: '제4조 1항',
        ko: '권한 있는 기관은 민간인, 민간회사 또는 민간단체의 이익을 위해 강제 또는 의무 노동을 부과하거나 이를 허가하지 않는다.' },
    ],
  },
  udhr: {
    id: 'udhr',
    era: '오늘의 기준',
    name: '세계인권선언(1948)',
    short: '세계인권선언',
    tab: '오늘의 기준 · 세계인권선언(1948)',
    tone: 'brass',
    date: '1948',
    langs: ['ko', 'ja'],
    note: '세계인권선언은 1948년에 채택되었습니다. 1940년대 일을 재판하는 법이 아니라, 오늘 우리가 이곳을 어떻게 기억하고 해설할지 생각하는 기준으로 읽어요.',
    sources: [
      { org: '국가인권위원회', title: '세계인권선언', url: 'https://uhr.humanrights.go.kr/pub/uhrstd/pair/line/177', lang: 'ko' },
      { org: '일본 외무성', title: '世界人権宣言 仮訳文 1', url: 'https://www.mofa.go.jp/mofaj/gaiko/udhr/1b_001.html', lang: 'ja' },
      { org: '일본 외무성', title: '世界人権宣言 仮訳文 2', url: 'https://www.mofa.go.jp/mofaj/gaiko/udhr/1b_002.html', lang: 'ja' },
    ],
    articles: [
      { id: 'udhr3', label: '제3조', jaLabel: '第3条',
        ko: '모든 사람은 생명과 신체의 자유와 안전에 대한 권리를 가진다.',
        ja: 'すべて人は、生命、自由及び身体の安全に対する権利を有する。' },
      { id: 'udhr4', label: '제4조', jaLabel: '第4条',
        ko: '어느 누구도 노예상태 또는 예속상태에 놓여지지 아니한다. 모든 형태의 노예제도와 노예매매는 금지된다.',
        ja: '何人も、奴隷にされ、又は苦役に服することはない。奴隷制度及び奴隷売買は、いかなる形においても禁止する。' },
      { id: 'udhr5', label: '제5조', jaLabel: '第5条',
        ko: '어느 누구도 고문, 또는 잔혹하거나 비인도적이거나 굴욕적인 처우 또는 형벌을 받지 아니한다.',
        ja: '何人も、拷問又は残虐な、非人道的な若しくは屈辱的な取扱若しくは刑罰を受けることはない。' },
      { id: 'udhr13-1', label: '제13조 1항', jaLabel: '第13条1',
        ko: '모든 사람은 자국내에서 이동 및 거주의 자유에 대한 권리를 가진다.',
        ja: 'すべて人は、各国の境界内において自由に移転及び居住する権利を有する。' },
      { id: 'udhr13-2', label: '제13조 2항', jaLabel: '第13条2',
        ko: '모든 사람은 자국을 포함하여 어떠한 나라를 떠날 권리와 또한 자국으로 돌아올 권리를 가진다.',
        ja: 'すべて人は、自国その他いずれの国をも立ち去り、及び自国に帰る権利を有する。' },
      { id: 'udhr24', label: '제24조', jaLabel: '第24条',
        ko: '모든 사람은 노동시간의 합리적 제한과 정기적인 유급휴가를 포함하여 휴식과 여가의 권리를 가진다.',
        ja: 'すべて人は、労働時間の合理的な制限及び定期的な有給休暇を含む休息及び余暇をもつ権利を有する。' },
    ],
    // 낱말 도움 [일본어, 읽기, 한국어 뜻]
    words: [
      ['奴隷', 'どれい', '노예'],
      ['苦役', 'くえき', '고된 노역'],
      ['拷問', 'ごうもん', '고문'],
      ['移転', 'いてん', '이전·이주'],
      ['休息', 'きゅうそく', '휴식'],
      ['余暇', 'よか', '여가'],
    ],
  },
};

// 보고서 '4-0. 근거로 든 기준' 선택지 — 조항(항) 단위가 아니라 조 단위로 고릅니다. tone: 태그 색(기준의 색을 따름)
export const REPORT_OPTIONS = [
  { id: 'ilo1', label: 'ILO 제1조', group: 'ilo', articles: ['ilo1-1'] },
  { id: 'ilo2', label: 'ILO 제2조', group: 'ilo', articles: ['ilo2-1', 'ilo2-2d'] },
  { id: 'ilo4', label: 'ILO 제4조', group: 'ilo', articles: ['ilo4-1'] },
  { id: 'udhr3', label: '인권선언 제3조', group: 'udhr', articles: ['udhr3'] },
  { id: 'udhr4', label: '인권선언 제4조', group: 'udhr', articles: ['udhr4'] },
  { id: 'udhr5', label: '인권선언 제5조', group: 'udhr', articles: ['udhr5'] },
  { id: 'udhr13', label: '인권선언 제13조', group: 'udhr', articles: ['udhr13-1', 'udhr13-2'] },
  { id: 'udhr24', label: '인권선언 제24조', group: 'udhr', articles: ['udhr24'] },
].map((o) => ({ ...o, tone: STANDARDS[o.group].tone }));

// 조항 id → { instrument, article }
export function findArticle(id) {
  for (const inst of Object.values(STANDARDS)) {
    const article = inst.articles.find((a) => a.id === id);
    if (article) return { instrument: inst, article };
  }
  return null;
}
