// OpenAI 호환 Chat Completions API 호출. 키가 없거나 호출이 실패하면 데모 응답으로 대체합니다.

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
const DEFAULT_MODEL = 'gemini-2.5-flash';

const MOCK = {
  coach: {
    1: ['좋은 출발이에요! 이 질문은 한 단어로 답이 끝날까요, 아니면 더 탐구할 거리가 있을까요?',
      '그 질문을 떠올린 이유가 궁금해요. 어떤 장면을 보고 생각했나요?'],
    2: ['💡 질문에 "왜" 또는 "어떻게"를 넣으면 탐구할 거리가 늘어나요. 어디에 넣어 볼까요?'],
    3: ['어느 방향으로 다듬고 싶나요? ① 원인을 묻는 질문 ② 비교하는 질문 ③ 해결 방법을 묻는 질문 — 하나를 고르고 이유도 말해 주세요.'],
  },
  evidence: {
    1: ['그 자료는 누가, 언제 발표한 것인가요?', '이 근거가 주장을 충분히 뒷받침한다고 생각한 이유는 무엇인가요?'],
    2: ['💡 같은 내용을 다른 출처에서도 찾을 수 있는지 확인해 보면 좋아요. 어디에서 찾아볼 수 있을까요?'],
    3: ['이 자료를 어떻게 확인해 볼까요? ① 공공기관 자료와 비교 ② 발표 날짜 확인 ③ 다른 기사와 비교 — 고른 방법과 이유를 알려 주세요.'],
  },
  persona: {
    1: ['へえ、おもしろい ですね！どうして そう おもいますか？', 'えっ、もう いちど おねがいします。だれが しますか？'],
    2: ['いい アイデア ですね！いつ しますか？\n💡 힌트: いつ = 언제'],
    3: ['すごい！どうして ですか？\n☑️ 표현 선택지: ① 〜から です ② 〜ので ③ 〜と おもいます'],
  },
  reflect: {
    1: ['오늘 활동에서 새로 알게 된 점은 무엇인가요?', '어려웠던 순간은 언제였고, 어떻게 해결했나요?'],
    2: ['💡 AI에게 도움을 받았던 순간을 떠올려 보세요. 그때 왜 도움이 필요했나요?'],
    3: ['다음 중 오늘 가장 가까운 것은? ① 스스로 해결했다 ② 단서를 받고 해결했다 ③ 선택지를 보고 해결했다 — 그렇게 고른 이유는?'],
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
