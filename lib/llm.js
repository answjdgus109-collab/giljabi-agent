// OpenAI 호환 Chat Completions API 호출. 키가 없거나 호출이 실패하면 데모 응답으로 대체합니다.

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
const DEFAULT_MODEL = 'gemini-2.5-flash';

const MOCK = {
  coach: {
    1: ['좋은 출발이에요! 노트 ①의 문제에서 "언제, 무엇이" 남는지 관찰 기록으로 말할 수 있나요?',
      '그 원인이라고 생각한 근거는 관찰 기록의 어느 부분인가요?',
      '이 문제는 우리 모둠이 직접 바꿀 수 있는 범위일까요, 아니면 더 좁혀야 할까요?'],
    2: ['💡 좋은 문제 정의에는 "원인에 대한 추측"이 들어가요. 노트 ①에서 원인은 어디에 있나요?'],
    3: ['문제를 어느 방향으로 좁혀 볼까요? ① 특정 메뉴 ② 특정 시간·상황 ③ 배식 양 — 하나를 고르고 관찰 근거도 말해 주세요.'],
  },
  evidence: {
    1: ['그 생각은 어느 자료 카드의 몇 번째 문장에서 찾았나요?', '이 일본의 방법이 우리 학교에서도 통할까요? 왜 그렇게 생각하나요?',
      '우리 학교 급식과 같은 점은 무엇이고, 다른 점은 무엇인가요?'],
    2: ['💡 「てまえ」는 한자로 手前(손 앞)이라고 써요. 진열대에서 "손 앞"은 어디일까요?'],
    3: ['R1 「てまえどり」는 무엇을 고르라는 뜻일까요? ① 앞쪽 상품 ② 뒤쪽 상품 ③ 싼 상품 — 고른 이유와 근거 단어를 말해 주세요.'],
  },
  persona: {
    1: ['へえ、いい アイデア ですね！どうして そう おもいますか？', 'えっ、もう いちど おねがいします。だれが しますか？',
      'わたしの がっこうは きゅうしょくが ありません。おべんとう です。かんこくの きゅうしょくは どう ですか？'],
    2: ['すごい！いつ しますか？\n💡 힌트: いつ = 언제'],
    3: ['いいですね！どうして ですか？\n☑️ 표현 선택지: ① 〜から です ② 〜と おもいます ③ もったいない から です'],
  },
  reflect: {
    1: ['일본의 食品ロス 줄이기 문화에서 새로 알게 된 점과 우리와 다른 점은 무엇인가요?',
      'AI 도움을 받은 순간은 언제였고, AI 말 중 동의하지 않았던 것이 있었나요?',
      '내일 급식에서 실천할 한 가지는 무엇인가요?'],
    2: ['💡 오늘 탐구 노트 ①~③을 다시 읽어 보세요. 처음 생각과 달라진 점이 있나요?'],
    3: ['오늘 가장 가까운 것은? ① 스스로 해결했다 ② 단서를 받고 해결했다 ③ 선택지를 보고 해결했다 — 그렇게 고른 이유는?'],
  },
};

export function llmInfo() {
  const live = Boolean(process.env.LLM_API_KEY);
  return { mode: live ? 'live' : 'demo', model: live ? process.env.LLM_MODEL || DEFAULT_MODEL : null };
}

const MOCK_REFUSE = {
  persona: 'ごめんね、こたえは いえないよ。みなさんの かんがえを おしえて！\n(정답 대신 여러분의 생각을 일본어로 들려주세요.)',
  default: '정답을 알려 주면 여러분이 생각할 기회가 사라져요. 지금까지 생각한 것을 한 문장으로 말해 줄래요? 막히면 아래에서 💡 단서나 ☑️ 선택지를 골라 보세요.',
};

function mockReply(agentId, level, answerRequest) {
  if (answerRequest) return MOCK_REFUSE[agentId] || MOCK_REFUSE.default;
  const list = MOCK[agentId]?.[level] || MOCK[agentId]?.[1] || ['좋아요. 조금 더 자세히 말해 줄래요?'];
  return list[Math.floor(Math.random() * list.length)];
}

export async function chat(systemPrompt, messages, { agentId, hintLevel, answerRequest = false }) {
  const key = process.env.LLM_API_KEY;
  if (!key) return { text: mockReply(agentId, hintLevel, answerRequest), mock: true };

  const base = (process.env.LLM_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || DEFAULT_MODEL,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature: 0.6,
        max_tokens: Number(process.env.LLM_MAX_TOKENS) || 2000,
      }),
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`LLM ${res.status}: ${raw.slice(0, 200)}`);
    const text = JSON.parse(raw).choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('빈 응답');
    return { text };
  } catch (err) {
    return { text: mockReply(agentId, hintLevel, answerRequest), mock: true, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}
