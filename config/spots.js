// ─────────────────────────────────────────────────────────────
//  조사 장소 5곳 — 「유엔 특별보고관: 하시마(군함도) 현지 방문 조사」
//  장소·해설·자료 카드는 이 파일만 고치면 화면과 AI 해설자에 함께 반영됩니다.
//
//  원칙
//   - '공통 확인 사실' 상자: 양국 정부·국제기구 문서로 확인되는 사실만 넣습니다. (재단 연구서·관광 안내는 넣지 않음)
//   - 🇰🇷 한국 측 / 🇯🇵 일본 측 카드: 각 정부 공식 문서 + 팀이 지정한 자료(동북아역사재단 / 일본 공공 관광 안내)
//   - 원문은 고치지 않고 그대로 인용합니다. 'meaning' 은 수업용 번역입니다.
//   - check: 'snippet' 은 검색 스니펫·팀 문서로만 확인한 카드(원문 페이지 미열람) → 화면에 '원문 재확인 필요' 표시
//   - lead: 해설자가 말풍선으로 먼저 말하는 핵심 2~3문장. 그 측 카드에 있는 사실만 씁니다.
//   - leadSources: lead 문장이 실제로 나온 카드(cite). 패널의 '📎 출처' 한 줄과 말풍선 끝 '— 출처: 기관'에 씁니다.
//   - ko: 화면에 쓰는 장소 이름(한국어), about: 짧은 설명. ja·yomi 는 참고용 데이터로만 두고 화면에는 쓰지 않습니다
//     (역사·일본어 융합 수업이지만 장소 이름까지 일본어로 읽게 하지 않음 — 일본어는 섬 이름 '하시마(端島)'와 원문 비교에만).
//   - map: 3D 지도 좌표(x 동쪽+, z 남쪽+, 단위 약 4m)와 눈높이 시선 방향(yaw, 0=북쪽, 90=동쪽)
//  학생 질문에 답하는 AI 해설자(lib/guide.js)는 그 장소의 공통 확인 사실 + 그 측 카드만 근거로 답합니다.
// ─────────────────────────────────────────────────────────────

export const SOURCE_TYPES = {
  doc: { icon: '📜', label: '공문서' },
  survey: { icon: '📊', label: '정부 조사보고서' },
  testimony: { icon: '🗣️', label: '증언(구술)' },
  intl: { icon: '🌐', label: '국제기구 결정' },
  third: { icon: '🌐', label: '제3자 자료' },
  research: { icon: '📚', label: '연구서(공공기관)' },
  tour: { icon: '🧭', label: '관광 안내(공공기관)' },
  std: { icon: '⚖️', label: '국제 인권 기준' },
};

// 카드의 '누구의 입장' 기본값 (카드에 stance 가 있으면 그것을 씀)
export const STANCES = {
  fact: '공통 확인 사실 (양측 공식 문서·국제기구)',
  kr: '한국 측 (정부·공공기관)',
  jp: '일본 측 (정부·공공기관)',
  third: '제3자 (어느 정부의 공식 입장도 아님)',
};

// [🌐 실제 현장 360° 보기 ↗] — 새 탭으로만 엽니다(iframe 사용 안 함, API 키 없음). 장소별 좌표를 확인하지 못해 섬 좌표 하나를 씁니다.
export const ISLAND_LATLNG = '32.6276,129.7383';
export const PANO_URL = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ISLAND_LATLNG}`;
export const ARTS_STORY_URL = 'https://artsandculture.google.com/story/explore-the-abandoned-hashima-island/4gUheTCNtrIV7w';

export const TESTIMONY_CARE = '실제 피해자의 증언입니다. 힘들면 건너뛰어도 됩니다.';

// 여러 장소에서 다시 쓰는 출처
const MOFA_2015_STATEMENT = {
  type: 'doc', org: '일본 외무성', title: '제39회 세계유산위원회 일본 대표 발언(잠정 번역)과 주석', date: '2015-07-05',
  url: 'https://www.mofa.go.jp/mofaj/pr_pd/mcc/page3_001285.html',
  archive: 'https://web.archive.org/web/20231006213546/https://www.mofa.go.jp/mofaj/pr_pd/mcc/page3_001285.html',
};
const MOFA_KR_2015 = {
  type: 'doc', org: '대한민국 외교부', title: '보도자료 — 일본 근대산업시설 세계유산 등재 관련', date: '2015-07-05',
  url: 'https://www.mofa.go.kr/www/brd/m_4080/view.do?seq=355510',
};
const KISHIDA_2015 = {
  type: 'doc', org: '일본 외무성', title: '岸田外務大臣臨時会見記録', date: '2015-07-05',
  url: 'https://www.mofa.go.jp/mofaj/press/kaiken/kaiken2_000004.html',
  archive: 'https://web.archive.org/web/20230630065451/https://www.mofa.go.jp/mofaj/press/kaiken/kaiken2_000004.html',
};
const NAHF_BOOK = '동북아역사재단 『일본의 산업유산, 왜곡의 현장과 은폐된 진실』';
const NAHF_1_1 = {
  type: 'research', org: '동북아역사재단', title: `${NAHF_BOOK} 1-1 등재 경위·핵심 메시지`, date: '동북아역사넷',
  url: 'https://contents.nahf.or.kr/item/level.do?levelId=isjs.d_0001_0010', check: 'snippet',
};
const AT_NAGASAKI = {
  type: 'tour', org: '나가사키시 공식 관광 사이트(長崎市公式観光サイト)', title: '端島（軍艦島）', date: '열람 2026-12-18',
  url: 'https://www.at-nagasaki.jp/spot/51797', alt: 'https://www.discover-nagasaki.com/ko/sightseeing/51797',
};
const JNTO = {
  type: 'tour', org: '일본정부관광국(JNTO)', title: 'Hashima (Gunkanjima)', date: '열람 2026-12-18',
  url: 'https://www.japan.travel/en/spot/752/', alt: 'https://www.japan.travel/ko/spot/752/',
};
const UNESCO_2021 = {
  type: 'intl', org: 'UNESCO 세계유산위원회', title: '결정 44 COM 7B.30 (메이지 일본의 산업혁명 유산)', date: '2021-07',
  url: 'https://whc.unesco.org/en/decisions/7748/',
};
const YI_GYEONGUN = {
  type: 'testimony', org: '동북아역사재단(동북아역사넷)', title: '4-2-3 미쓰비시 하시마탄광 — 중국인 이경운(李慶雲) 증언', date: '동북아역사넷',
  url: 'https://contents.nahf.or.kr/item/level.do?levelId=isjs.d_0004_0020_0030', check: 'snippet', care: true,
  quote: '하시마에서는 허름한 목조 가옥에 수용되었는데, 방 하나에 40~50명을 몰아넣었습니다. 휴일도 없이 하루에 12시간 2교대로 일했고, 대규모 출탄(出炭)일에는 더 연장되었습니다.',
  lang: 'ko',
  note: '노동·생활 조건 부분만 발췌했습니다. 원출처(팀 문서 기준, 미확인): 『二戦擄日中国労工口述史2』(斎魯書社, 2005) · 일본 나가사키 시민단체 기록 『軍艦島に耳を澄ませば』(社会評論社, 2011)',
};
const COMMITTEE_2012 = {
  type: 'survey', org: '대일항쟁기강제동원피해조사및국외강제동원희생자등지원위원회', title: '『사망기록을 통해 본 하시마 탄광 강제동원 조선인 사망자 피해실태 기초조사』 (위원회 발표를 보도한 연합뉴스 기사로 확인)', date: '2012',
  url: 'https://www.yna.co.kr/view/AKR20121003093500004',
};
const MUN_GAPJIN = {
  type: 'testimony', org: '동북아역사재단(동북아역사넷)', title: '4-1-4 하시마탄광 — 문갑진 증언(재단 요약 서술)', date: '동북아역사넷',
  url: 'https://contents.nahf.or.kr/item/level.do?levelId=isjs.d_0004_0010_0040_0010', check: 'snippet', care: true,
};
const KAIKEN_2015 = {
  type: 'doc', org: '일본 외무성', title: '外務大臣定例会見記録', date: '2015-07-10',
  url: 'https://www.mofa.go.jp/mofaj/press/kaiken/kaiken4_000242.html', archive: 'https://web.archive.org/web/20240126135025/https://www.mofa.go.jp/mofaj/press/kaiken/kaiken4_000242.html',
};
const SCOURT_2018 = {
  type: 'doc', org: '대한민국 대법원', title: '2018.10.30. 선고 2013다61381 전원합의체 판결 보도자료', date: '2018-10-30',
  url: 'https://www.scourt.go.kr/portal/news/NewsViewAction.work?seqnum=1585&gubun=6',
};
const DANWA_2018 = {
  type: 'doc', org: '일본 외무성', title: '外務大臣談話 (2018)', date: '2018-10-30', url: 'https://www.mofa.go.jp/mofaj/gaiko/bluebook/2019/html/data02.html',
};
const MOFA_KR_2021 = {
  type: 'doc', org: '대한민국 외교부', title: '보도자료 — 제44차 세계유산위원회 결정 관련', date: '2021-07-22', url: 'https://www.mofa.go.kr/www/brd/m_4080/view.do?seq=371381',
};
const YOSHIDA_2021 = {
  type: 'doc', org: '일본 외무성', title: '吉田外務報道官会見記録', date: '2021-07-29', url: 'https://www.mofa.go.jp/mofaj/press/kaiken/kaiken1_000104.html',
};

// 해설(lead) 바로 아래 '📎 출처' 한 줄과 말풍선 끝 '— 출처: 기관'에 쓰는 출처.
// lead 의 각 문장이 실제로 나온 카드(그 측 카드 또는 공통 확인 사실)를 가리킵니다. 화면에는 기관·자료명을 한국어로 씁니다.
// url 은 반드시 그 장소의 같은 측 카드나 공통 확인 사실에 있는 url 이어야 합니다(test/api.mjs 가 검사).
const cite = (src, title, { org = src.org, date = src.date } = {}) => ({ type: src.type, org, title, date, url: src.url });
const NAHF_BOOK_KO = '『일본의 산업유산, 왜곡의 현장과 은폐된 진실』';
const NAGASAKI_KO = { org: '나가사키시 공식 관광 사이트' };

export const spots = [
  {
    id: 1,
    ko: '돌핀 부두', about: '상륙 지점', ja: 'ドルフィン桟橋', yomi: 'どるふぃんさんばし',
    tag: '해석', issue: '2015년 세계유산위원회 일본 대표 발언, 두 정부는 어떻게 읽었나?',
    context: '2015년 세계유산 등재 때 일본 대표는 \'본인 의사에 반해 동원되어 일하게 되었다\'고 발언했어요. 두 정부는 이 발언을 다르게 해석해요.',
    contextSources: [cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언(잠정 번역)'), cite(MOFA_KR_2015, '일본 근대산업시설 세계유산 등재 관련 보도자료'), cite(KISHIDA_2015, '기시다 외무대신 임시 기자회견 기록')],
    fact: {
      text: '2015년 7월 5일 세계유산위원회에서 일본 정부 대표는 다음과 같이 발언했습니다.',
      quote: '日本は，1940年代にいくつかのサイトにおいて，その意思に反して連れて来られ，厳しい環境の下で働かされた多くの朝鮮半島出身者等がいたこと，また，第二次世界大戦中に日本政府としても徴用政策を実施していたことについて理解できるような措置を講じる所存である。',
      lang: 'ja',
      meaning: '일본은 1940년대 일부 시설에서 본인의 의사에 반해 끌려와 혹독한 환경에서 일하게 된(働かされた) 많은 한반도 출신자 등이 있었다는 것, 그리고 제2차 세계대전 중 일본 정부가 징용 정책을 시행했다는 것을 이해할 수 있는 조치를 취할 생각이다. ※ 위원회에서 낭독한 영어 원문은 "brought against their will and forced to work under harsh conditions", 한국 정부 번역은 "본인의 의사에 반하여 동원되어 가혹한 조건하에서 강제로 노역"입니다.',
      source: MOFA_2015_STATEMENT,
    },
    question: '2015년 일본 대표 발언을 두 정부는 각각 어떻게 설명했나요? 「働かされた」와 \'강제로 노역\'은 무엇이 다를까요?',
    // 📜 인권 기준(config/standards.js 조항 id) — 판정 없이 확인할 거리만 묻습니다
    rights: ['ilo2-1', 'ilo2-2d', 'udhr4'],
    rightsQuestion: "'forced to work'를 ILO 2조 1항 정의와 2조 2항 예외에 나란히 놓으면, 두 정부는 각각 어느 조항을 근거로 삼고 있나요?",
    kr: {
      lead: '한국 정부는 2015년 일본 대표 발언으로, 수많은 한국인이 의사에 반해 동원되어 강제로 노역한 역사적 사실이 세계유산 등재 결정문에 반영되었다고 설명합니다. 등재 결정문은 21개 위원국의 컨센서스로 채택되었습니다. 2015년 등재 때 일본은 정보센터 설치 등 희생자를 기억하는 조치를 해석 전략에 넣겠다고 약속했습니다. 동북아역사재단은 일본이 유네스코에 낸 이행경과보고서와 유산 현장에서 희생자를 기억하는 내용을 아직 찾아볼 수 없다고 지적합니다.',
      bubble: '한국 정부는 2015년 일본 대표 발언으로 한국인의 강제 노역 사실이 등재 결정문에 반영되었다고 설명합니다.',
      leadSources: [cite(MOFA_KR_2015, '일본 근대산업시설 세계유산 등재 관련 보도자료'), cite(NAHF_1_1, `${NAHF_BOOK_KO} 1-1`, { date: '' }), cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언(잠정 번역)')],
      sources: [
        { ...MOFA_KR_2015, quote: '…수많은 한국인이 본인의 의사에 반하여 동원되어 가혹한 조건하에서 강제로 노역한 역사적 사실이 반영된 세계유산 등재 결정문을 21개 위원국 컨센서스로 채택', lang: 'ko' },
        { ...NAHF_1_1, summary: '2015년 등재 때 일본이 약속한 \'희생자를 기억하는 조치\'와 관련해, 일본 정부가 유네스코에 낸 두 차례의 이행경과보고서와 유산 현장에서 희생자를 기억하는 내용을 아직 찾아볼 수 없다고 지적합니다. 국제사회의 신뢰로 등재된 만큼 "이제 일본이 성실히 답할 차례"라고 강조합니다. ※ 도쿄 산업유산정보센터와 2021년 세계유산위원회의 평가는 ⑤ 30호동 자료에서 다뤄요.' },
      ],
    },
    jp: {
      lead: '일본 정부는 2015년 세계유산위원회 일본 대표 발언의 \'forced to work(働かされた)\'라는 표현이 \'강제노동\'을 뜻하는 것은 아니라고 설명합니다. 2015년 일본 대표 발언에는 1940년대 의사에 반해 끌려와 일하게 된 사람들이 있었다는 것을 이해할 수 있는 조치를 취하겠다는 내용도 있었습니다. 일본정부관광국(JNTO)은 하시마를 \'산업 발전의 상징\'으로 소개합니다.',
      bubble: '일본 정부는 2015년 일본 대표 발언의 \'forced to work\'가 \'강제노동\'을 뜻하지는 않는다고 설명합니다.',
      leadSources: [cite(KISHIDA_2015, '기시다 외무대신 임시 기자회견 기록'), cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언(잠정 번역)'), cite(JNTO, '하시마(군함도) 관광 안내(영문)')],
      original: { ja: '我が国代表の発言における「forced to work」との表現等は，「強制労働」を意味するものではありません。', meaning: '우리나라 대표 발언에서 \'forced to work\'라는 표현 등은 \'강제노동\'을 의미하는 것이 아닙니다.', source: KISHIDA_2015 },
      sources: [
        { ...JNTO, quote: 'A symbol of industrial development', lang: 'en', meaning: '산업 발전의 상징 (JNTO 영문 안내의 소제목)' },
      ],
    },
    // 제3자 자료: 어느 정부의 공식 입장도 아님. (같은 스토리의 사망자 수 문장은 출처가 없어 싣지 않습니다.)
    third: [
      {
        type: 'third', org: '글: Google Arts & Culture · 자료 제공: National Congress of Industrial Heritage(産業遺産国民会議)', title: 'Explore the Abandoned Hashima Island', date: '열람 2026-12-18',
        url: ARTS_STORY_URL,
        quote: 'conscripted Korean civilians and Chinese prisoners of war were forced to work on the island under increasingly harsh conditions', lang: 'en',
        meaning: '(1930년대~1945년) 징용된 조선인 민간인과 중국인 전쟁포로가 점점 더 가혹해지는 환경에서 섬에서 강제로 일했다',
        note: '페이지 고지: 이 스토리는 자료 제공 기관 등 제3자가 만들었을 수 있으며, Google 의 입장을 대변하지 않을 수 있습니다. 사진은 저작권 때문에 싣지 않고 링크만 둡니다.',
      },
    ],
    map: { x: 28, z: 30, yaw: -90 },
  },
  {
    id: 2,
    ko: '제2 수직갱 입구', about: '제1 견학 광장', ja: '第二竪坑', yomi: 'だいにたてこう',
    tag: '해석', issue: '\'징용\'과 \'강제노동\' — 같은 일을 다르게 부르는 이유',
    context: '1940년대 조선반도에도 국민징용령이 적용되었고, 하시마 탄광에서도 징용된 조선인들이 일했어요. 한국 정부 조사와 증언은 \'강제동원\'이라고 하고, 일본 정부는 국민징용령에 따른 징용이며 \'강제노동\'은 아니라고 설명해요.',
    contextSources: [
      cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언 주석 1'),
      cite(COMMITTEE_2012, '하시마 탄광 조선인 사망자 피해실태 기초조사(연합뉴스 보도)', { org: '대일항쟁기 강제동원 피해조사 위원회' }),
      cite(MUN_GAPJIN, '문갑진 증언(재단 요약)', { org: '동북아역사재단', date: '' }),
      cite(KAIKEN_2015, '외무대신 정례 기자회견 기록'),
    ],
    fact: {
      text: '1940년대 조선반도에도 국민징용령이 적용되어 징용이 이루어졌습니다. 일본 정부도 "그 정책의 성격상 대상자의 의사에 반해 징용된 경우도 있었다"고 설명합니다.',
      quote: '朝鮮半島出身者については当時，朝鮮半島に適用された国民徴用令に基づき徴用が行われ，その政策の性質上，対象者の意思に反し徴用されたこともあったという意味で用いている。',
      lang: 'ja',
      meaning: '조선반도 출신자에 대해서는 당시 조선반도에 적용된 국민징용령에 따라 징용이 이루어졌고, 그 정책의 성격상 대상자의 의사에 반해 징용된 경우도 있었다는 의미로 사용하고 있다.',
      source: { ...MOFA_2015_STATEMENT, title: '일본 대표 발언 주석 1' },
    },
    question: '정부 조사보고서와 증언은 어떤 점이 다른 자료일까요? 일본 측 설명과 나란히 놓으면 무엇이 갈리나요?',
    // 📜 인권 기준(config/standards.js 조항 id) — 판정 없이 확인할 거리만 묻습니다
    rights: ['ilo4-1', 'udhr3', 'udhr5', 'udhr24'],
    rightsQuestion: '이 탄광은 누가 운영했고, 갱내 노동 조건에 대해 두 자료는 각각 무엇을 말하나요?',
    kr: {
      lead: '한국 정부의 대일항쟁기 강제동원 피해조사 위원회(2012)는 하시마 탄광에 강제동원되었다가 사망한 것으로 확인된 조선인을 122명으로 보고, 사망의 1차 원인을 \'강제동원\', 2차 원인을 \'열악한 노동환경\'으로 분석했습니다. 동북아역사재단이 정리한 증언에서 문갑진은 1944년 징용되어 하시마로 옮겨졌고, 사할린보다 하시마의 노동 조건이 더 나빴다고 말했습니다. 중국인 피해자 이경운은 휴일도 없이 하루 12시간 2교대로 일했다고 증언했습니다.',
      bubble: '한국 정부 위원회(2012)는 하시마 탄광에 강제동원되었다가 사망한 조선인을 122명으로 확인했습니다.',
      leadSources: [
        cite(COMMITTEE_2012, '하시마 탄광 조선인 사망자 피해실태 기초조사(연합뉴스 보도)', { org: '대일항쟁기 강제동원 피해조사 위원회' }),
        cite(MUN_GAPJIN, '문갑진 증언(재단 요약)', { org: '동북아역사재단', date: '' }),
        cite(YI_GYEONGUN, '이경운 증언', { org: '동북아역사재단', date: '' }),
      ],
      sources: [
        {
          ...COMMITTEE_2012,
          quote: '이 탄광에 강제동원됐다가 사망한 것으로 확인된 조선인은 122명이다. … 조사 결과 하시마에서 조선인이 사망한 1차 원인은 강제동원이며 2차 원인은 열악한 노동환경이었음이 확인됐다', lang: 'ko',
          note: '동원 규모는 보도마다 연도 표기가 달라(1943~45 약 500~800명 / 1944~45 최대 800명) "최대 800명 추산"까지만 씁니다. 보고서 원문은 미열람.',
        },
        {
          ...MUN_GAPJIN,
          summary: '1918년 경북 달성 출생. 1941년 \'모집\'에 응해 계약 기한·임금도 모른 채 사할린 탄광으로 갔고, 1944년 봄 징용되어 하시마로 전환배치되었습니다. 사할린보다 하시마가 노동 조건이나 식료품 사정이 더 나빴다고 증언했습니다.',
          note: '재단의 요약 서술입니다(본인의 직접 인용 아님). 원출처(팀 문서 기준, 미확인): 『軍艦島に耳を澄ませば』(社会評論社, 2011)',
        },
        { ...YI_GYEONGUN, quote: '휴일도 없이 하루에 12시간 2교대로 일했고, 대규모 출탄(出炭)일에는 더 연장되었습니다.' },
      ],
    },
    jp: {
      lead: '일본 정부는 2015년 세계유산위원회 일본 대표 발언 가운데 국민징용령에 따른 징용을 말한 문구가 \'강제노동\'에는 해당하지 않는다고 설명합니다. 다만 국민징용령에 따른 징용 정책의 성격상 대상자의 의사에 반해 징용된 경우도 있었다고 밝힙니다. 나가사키시 관광 안내는 하시마 석탄이 질이 좋아 일본 근대화에 크게 공헌했다고 소개합니다.',
      bubble: '일본 정부는 국민징용령에 따른 징용을 말한 2015년 일본 대표 발언 문구가 \'강제노동\'은 아니라고 설명합니다.',
      leadSources: [
        cite(KAIKEN_2015, '외무대신 정례 기자회견 기록'),
        cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언 주석 1'),
        cite(AT_NAGASAKI, '하시마(군함도) 관광 안내', NAGASAKI_KO),
      ],
      original: {
        ja: '国民徴用令に基づく対応を述べた日本側のこの声明文中の文言につきましては強制労働には当たらないと考えます。',
        meaning: '국민징용령에 따른 대응을 말한 일본 측 성명문의 문구는 강제노동에 해당하지 않는다고 생각합니다.',
        source: KAIKEN_2015,
      },
      sources: [
        { ...AT_NAGASAKI, quote: '端島炭坑の石炭はとても良質で、隣接する高島炭坑とともに日本の近代化に大きく貢献しました。', lang: 'ja', meaning: '하시마 탄광의 석탄은 매우 질이 좋아, 이웃한 다카시마 탄광과 함께 일본의 근대화에 크게 공헌했습니다.' },
      ],
    },
    map: { x: 12, z: 22, yaw: -40 },
  },
  {
    id: 3,
    ko: '아마카와 석축 호안', about: '메이지 시대 방파 석축', ja: '天川の護岸', yomi: 'あまかわのごがん',
    tag: '기억 방식', issue: '세계유산의 \'시기\'는 왜 1910년에서 끝날까?',
    context: '2015년 세계유산이 된 「메이지 일본의 산업혁명 유산」은 1850년대~1910년의 산업화를 보여 주는 유산이에요. 등재 결정은 각 시설의 \'전체 역사(full history)\'를 이해할 수 있게 하라고 권고했는데, 1940년대를 어떻게 담을지가 쟁점이에요.',
    contextSources: [
      { type: 'intl', org: 'UNESCO 세계유산위원회', title: '등재 결정 39 COM 8B.14', date: '2015', url: 'https://whc.unesco.org/en/decisions/6364/' },
      cite(MOFA_KR_2015, '일본 근대산업시설 세계유산 등재 관련 보도자료'),
      cite(KISHIDA_2015, '기시다 외무대신 임시 기자회견 기록'),
    ],
    fact: {
      text: '2015년 세계유산이 된 「메이지 일본의 산업혁명 유산」은 1850년대~1910년의 일본 산업화를 보여 주는 23개 구성자산이며, 하시마 탄광이 포함됩니다. 2015년 등재 결정은 각 시설의 \'전체 역사(full history)\'를 이해할 수 있는 해설 전략을 준비하라고 권고했습니다.',
      quote: '…allows an understanding of the full history of each site',
      lang: 'en',
      meaning: '…각 시설의 전체 역사를 이해할 수 있게 하는',
      source: { type: 'intl', org: 'UNESCO 세계유산위원회', title: '등재 결정 39 COM 8B.14 · 세계유산 목록 1484', date: '2015', url: 'https://whc.unesco.org/en/decisions/6364/', alt: 'https://whc.unesco.org/en/list/1484' },
    },
    question: '\'근대화 성공\'의 이야기와 \'1940년대 노동\'의 이야기는 같은 장소에서 어떻게 함께 기억될 수 있을까요? 관광 안내문에는 무엇이 있고, 무엇이 없나요?',
    // 📜 인권 기준(config/standards.js 조항 id) — 판정 없이 확인할 거리만 묻습니다
    rights: ['ilo1-1'],
    rightsQuestion: '세계유산의 시기는 1910년까지인데, 그 뒤 1930~40년대에는 어떤 국제 기준이 있었나요?',
    kr: {
      lead: '한국 정부는 일본이 처음에 「메이지 일본의 산업혁명 유산」의 시기를 1850~1910년으로 한정했지만, 2015년 등재 결정에 1940년대를 포함한 \'전체 역사\'를 반영하게 했다고 설명합니다. 동북아역사재단은 \'비서구 최초의 산업화\'라는 성공 신화가 노동자의 인권 침해와 식민지 지배라는 어두운 면을 가린다고 비판합니다.',
      bubble: '한국 정부는 2015년 등재 결정에 1940년대를 포함한 \'전체 역사\'를 반영하게 했다고 설명합니다.',
      leadSources: [cite(MOFA_KR_2015, '일본 근대산업시설 세계유산 등재 관련 보도자료'), cite(NAHF_1_1, `${NAHF_BOOK_KO} 1-1 (유산의 시기·명칭)`, { date: '' })],
      sources: [
        { ...MOFA_KR_2015, quote: '일측이 당초 산업유산등재를 1850-1910년으로 한정했음에도 불구, 등재 결정시 1940년대를 포함시킴으로써 이들 시설의 전체 역사(full history)를 반영토록 함.', lang: 'ko' },
        { ...NAHF_1_1, title: `${NAHF_BOOK} 1-1 (유산의 시기·명칭)`, summary: '대상 시기를 1850년대~1910년으로 정하고 \'비서구 최초의 산업화\'를 강조한 성공 신화가 노동자의 열악한 생활과 인권 침해, 침략 전쟁과 식민지 지배라는 어두운 면을 가린다고 비판합니다.' },
      ],
    },
    jp: {
      lead: '일본 정부는 「메이지 일본의 산업혁명 유산」이 1850년대부터 1910년까지 중공업 산업화에 중심 역할을 한 유산군으로 높이 평가받았다고 설명합니다. 일본정부관광국(JNTO)은 하시마를 \'산업 발전의 상징\'으로, 나가사키시는 \'일본 근대화의 유구로서 세계문화유산에 등록된 인공 섬\'으로 소개합니다.',
      bubble: '일본 정부는 「메이지 일본의 산업혁명 유산」이 1850년대~1910년 산업화의 중심 유산군으로 높이 평가받았다고 설명합니다.',
      leadSources: [cite(KISHIDA_2015, '기시다 외무대신 임시 기자회견 기록'), cite(JNTO, '하시마(군함도) 관광 안내(영문)'), cite(AT_NAGASAKI, '하시마(군함도) 관광 안내', NAGASAKI_KO)],
      original: { ja: '本件は，1850年代から1910年にかけて，…重工業の産業化に中心的役割を担った遺産群として，高く評価されました。', meaning: '이 건은 1850년대부터 1910년에 걸쳐 … 중공업 산업화에 중심적 역할을 담당한 유산군으로서 높이 평가받았습니다.', source: KISHIDA_2015 },
      sources: [
        { ...JNTO, quote: 'A symbol of industrial development', lang: 'en', meaning: '산업 발전의 상징', note: '같은 글의 \'A reverse rags-to-riches tale\'은 \'번영했다가 폐허가 된 이야기\'라는 뜻입니다(무일푼에서 성공했다는 뜻이 아님).' },
        { ...AT_NAGASAKI, quote: '日本近代化の遺構として世界文化遺産に登録された人工の島', lang: 'ja', meaning: '일본 근대화의 유구로서 세계문화유산에 등록된 인공 섬' },
      ],
    },
    map: { x: 13.5, z: 40, yaw: 90 },
  },
  {
    id: 4,
    ko: '종합사무소 터', about: '제2 견학 광장', ja: '総合事務所跡', yomi: 'そうごうじむしょあと',
    tag: '책임', issue: '1965년 협정 이후, 피해자 개인의 청구권은?',
    context: '2018년 10월 30일 한국 대법원은 강제동원 피해자들이 일본 기업에 위자료를 청구한 소송에서 판결을 확정했어요. 두 정부는 2018년 판결과 1965년 한일 청구권협정을 다르게 해석해요.',
    contextSources: [cite(SCOURT_2018, '2013다61381 전원합의체 판결 보도자료'), cite(DANWA_2018, '한국 대법원 판결 확정에 관한 외무대신 담화')],
    fact: {
      text: '1965년 한국과 일본은 청구권협정을 맺었습니다. 2018년 10월 30일 한국 대법원은 강제동원 피해자들이 일본 기업에 위자료를 청구한 소송에서 판결을 확정했습니다. 이 판결에 대한 두 정부의 평가는 다릅니다.',
      source: { type: 'doc', org: '대한민국 대법원 · 일본 외무성', title: '대법원 2013다61381 전원합의체 판결 보도자료 / 外務大臣談話', date: '2018-10-30', url: 'https://www.scourt.go.kr/portal/news/NewsViewAction.work?seqnum=1585&gubun=6' },
    },
    question: '한국 대법원과 일본 정부는 1965년 협정을 각각 어떻게 해석하나요? 판단의 근거가 된 문장을 찾아 수첩에 적어 보세요.',
    // 📜 인권 기준(config/standards.js 조항 id) — 판정 없이 확인할 거리만 묻습니다
    rights: ['ilo4-1'],
    rightsQuestion: "강제 노동을 '부과하거나 허가하지 않을' 책임은 누구에게 있었다고 두 정부는 설명하나요?",
    kr: {
      lead: '한국 대법원은 강제동원 피해자의 위자료청구권이 1965년 청구권협정의 적용 대상에 포함되지 않는다고 판단했습니다(다수의견 7명). 이 청구권을 불법적인 식민지배·침략전쟁과 직결된 일본 기업의 반인도적인 불법행위를 전제로 한 것으로 보았기 때문입니다. 별개의견·반대의견도 있었습니다.',
      bubble: '한국 대법원은 강제동원 피해자의 위자료청구권이 1965년 청구권협정의 적용 대상이 아니라고 판단했습니다.',
      leadSources: [cite(SCOURT_2018, '2013다61381 전원합의체 판결 보도자료')],
      sources: [
        {
          ...SCOURT_2018,
          quote: '…다수의견(7명)은 원고들의 손해배상청구권은 \'일본 정부의 한반도에 대한 불법적인 식민지배 및 침략전쟁의 수행과 직결된 일본 기업의 반인도적인 불법행위를 전제로 하는 강제동원 피해자의 일본 기업에 대한 위자료청구권\'으로서 청구권협정의 적용대상에 포함되지 않는다고 하였습니다.', lang: 'ko',
          note: '별개의견·반대의견도 있었습니다.',
        },
      ],
    },
    jp: {
      lead: '일본 정부는 1965년 협정 제2조에 따라 청구권 문제가 \'완전하고 최종적으로 해결\'되었으며, 어떠한 주장도 할 수 없다고 설명합니다. 그래서 2018년 판결은 협정에 명백히 반하며 결코 받아들일 수 없다는 입장입니다.',
      bubble: '일본 정부는 1965년 청구권협정 제2조로 청구권 문제가 \'완전하고 최종적으로 해결\'되었다고 설명합니다.',
      leadSources: [cite(DANWA_2018, '한국 대법원 판결 확정에 관한 외무대신 담화')],
      original: {
        ja: 'この判決は、日韓請求権協定第2条に明らかに反し、…極めて遺憾であり、断じて受け入れることはできません。',
        meaning: '이 판결은 한일 청구권협정 제2조에 명백히 반하며, … 매우 유감이며 결코 받아들일 수 없습니다.',
        source: { type: 'doc', org: '일본 외무성', title: '大韓民国大法院による日本企業に対する判決確定について（外務大臣談話）— 外交青書2019 資料編', date: '2018-10-30', url: 'https://www.mofa.go.jp/mofaj/gaiko/bluebook/2019/html/data02.html', archive: 'https://web.archive.org/web/20250225122025/https://www.mofa.go.jp/mofaj/gaiko/bluebook/2019/html/data02.html' },
      },
      sources: [
        { ...DANWA_2018,
          quote: '…財産、権利及び利益並びに両締約国及びその国民の間の請求権に関する問題は「完全かつ最終的に解決」されており、いかなる主張もすることはできない（第2条）ことを定めており…', lang: 'ja',
          meaning: '…재산·권리·이익 및 양 체약국과 그 국민 사이의 청구권에 관한 문제는 \'완전하고 최종적으로 해결\'되었으며, 어떠한 주장도 할 수 없다(제2조)고 정하고 있으며…' },
      ],
    },
    map: { x: 2, z: 46, yaw: -34 },
  },
  {
    id: 5,
    ko: '30호동', about: '1916년 아파트, 제3 견학 광장', ja: '30号棟', yomi: 'さんじゅうごうとう',
    tag: '기억 방식', issue: '같은 섬, 누구의 생활을 기억하나?',
    context: '2015년 등재 때 일본은 희생자를 기억하는 정보센터 설치 등 후속조치를 약속했고, 2021년 세계유산위원회는 도쿄 산업유산정보센터를 찾은 UNESCO/ICOMOS 조사단을 환영하며 약속 일부의 이행에는 \'만족\'을, 관련 결정을 아직 충분히 이행하지 않은 점에는 \'강한 유감\'을 함께 표했어요. 하시마 섬의 생활은 관광 안내와 피해자 증언이 서로 다르게 전해요.',
    contextSources: [
      cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언(잠정 번역)'),
      cite(UNESCO_2021, '결정 44 COM 7B.30'),
      cite(AT_NAGASAKI, '하시마(군함도) 관광 안내', NAGASAKI_KO),
      cite(YI_GYEONGUN, '이경운 증언', { org: '동북아역사재단', date: '' }),
    ],
    fact: {
      text: '2021년 세계유산위원회는 2015년 등재 때 일본이 한 약속 가운데 일부를 이행한 점은 \'만족을 가지고 주목\'하면서도, 2015년 등재 결정 등 위원회의 관련 결정을 아직 충분히 이행하지 않은 점에는 \'강한 유감\'을 표했습니다. 두 문장은 2021년 결정문 한 곳에 함께 있습니다.',
      quote: 'Takes note with satisfaction that the State Party has met a number of its commitments… / Strongly regrets however that the State Party has not yet fully implemented the relevant decisions',
      lang: 'en',
      meaning: '당사국이 약속 일부를 이행했음을 만족을 가지고 주목한다… / 그러나 당사국이 관련 결정을 아직 충분히 이행하지 않은 것을 강하게 유감으로 여긴다',
      source: UNESCO_2021,
    },
    question: '「生活の全てを島内で賄うことができた」(관광 안내)와 "방 하나에 40~50명"(증언)을 나란히 읽어 보세요. 같은 섬에서 누구의 생활이 기억되고 있나요?',
    // 📜 인권 기준(config/standards.js 조항 id) — 판정 없이 확인할 거리만 묻습니다
    rights: ['udhr13-1', 'udhr13-2', 'udhr24'],
    rightsQuestion: '섬을 떠나거나 쉴 수 있었는지에 대해 관광 안내와 증언은 각각 무엇을 말하나요?',
    kr: {
      lead: '한국 정부는 2021년 세계유산위원회가 2015년 등재 결정에 따른 일본의 \'후속조치 불이행\'에 강한 유감을 표하고 충실한 이행을 촉구하는 결정을 채택했다고 설명합니다. 후속조치는 2015년 등재 결정이 권고한 \'전체 역사\' 해석 전략과, 2015년 등재 때 일본이 약속한 \'희생자를 기억하는 조치\' 등을 가리킵니다. 동북아역사재단은 \'전체 역사\' 해석 전략이 아직 현장에서 보이지 않는다고 지적합니다. 중국인 피해자 이경운은 허름한 목조 가옥에서 방 하나에 40~50명이 지냈다고 증언했습니다.',
      bubble: '한국 정부는 2021년 세계유산위원회가 2015년 등재 결정에 따른 일본의 \'후속조치 불이행\'에 강한 유감을 표했다고 설명합니다.',
      leadSources: [
        cite(MOFA_KR_2021, '제44차 세계유산위원회 결정 관련 보도자료'),
        cite(MOFA_2015_STATEMENT, '세계유산위원회 일본 대표 발언(잠정 번역)'),
        cite(NAHF_1_1, `${NAHF_BOOK_KO} 1-1`, { date: '' }),
        cite(YI_GYEONGUN, '이경운 증언', { org: '동북아역사재단', date: '' }),
      ],
      sources: [
        { ...MOFA_KR_2021,
          quote: '…후속조치 불이행에 대해 강한 유감을 표명하고, 충실한 이행을 촉구하는 결정문을 컨센서스로 채택', lang: 'ko' },
        { ...NAHF_1_1, summary: '2015년 세계유산위원회가 등재 결정에서 권고한 \'각 시설의 전체 역사를 이해할 수 있는 해석 전략\'이 아직 현장에서 보이지 않는다고 지적합니다.' },
        { ...YI_GYEONGUN, quote: '하시마에서는 허름한 목조 가옥에 수용되었는데, 방 하나에 40~50명을 몰아넣었습니다.' },
      ],
    },
    jp: {
      lead: '일본 정부는 2021년 세계유산위원회 결정이 지금까지 일본이 해 온 노력을 정당하게 평가한 것이라 받아들이며, 2015년 등재 때 일본이 약속한 정보센터 설치 등 후속조치를 포함해 성실히 이행해 왔다는 입장입니다. 나가사키시 관광 안내는 섬 안에 학교·병원·영화관까지 있어 생활의 모든 것을 섬 안에서 해결할 수 있었다고 소개합니다.',
      bubble: '일본 정부는 2021년 세계유산위원회 결정이 지금까지 일본이 해 온 노력을 정당하게 평가한 것이라고 받아들입니다.',
      leadSources: [cite(YOSHIDA_2021, '요시다 외무보도관 기자회견 기록'), cite(AT_NAGASAKI, '하시마(군함도) 관광 안내', NAGASAKI_KO)],
      original: {
        ja: '約束してきた措置を含めて、それらを誠実に履行してきているという認識です。',
        meaning: '약속해 온 조치를 포함해, 그것들을 성실히 이행해 오고 있다고 인식하고 있습니다.',
        source: YOSHIDA_2021,
      },
      sources: [
        { ...YOSHIDA_2021,
          quote: 'これまでの日本の取組を正当に評価していただいたものと…受け止めています。', lang: 'ja', meaning: '그동안의 일본의 노력을 정당하게 평가해 주신 것으로 … 받아들이고 있습니다.' },
        { ...AT_NAGASAKI, quote: '島内には小中学校や病院などを完備、映画館やパチンコホールなどの娯楽施設もあり生活の全てを島内で賄うことができたそうです。', lang: 'ja', meaning: '섬 안에는 초·중학교와 병원 등이 갖춰져 있고 영화관·파친코 등 오락 시설도 있어 생활의 모든 것을 섬 안에서 해결할 수 있었다고 합니다.' },
        { ...UNESCO_2021, quote: 'Welcomes the UNESCO/ICOMOS mission which took place in June 2021 to the Industrial Heritage Information Center (IHIC) in Tokyo', lang: 'en', meaning: '2021년 6월 도쿄 산업유산정보센터(IHIC)에 대한 UNESCO/ICOMOS 조사단 방문을 환영한다 (일본은 2020년 이 센터를 열어 약속 이행의 하나로 설명)', note: '센터 개관(2020)과 운영에 관한 일본 정부 보고서는 스니펫만 확인했습니다.' },
      ],
    },
    map: { x: -6, z: 52, yaw: -45 },
  },
];

export function publicSpots() {
  return spots.map((s) => ({ ...s }));
}

export const spotById = (id) => spots.find((s) => s.id === Number(id));
