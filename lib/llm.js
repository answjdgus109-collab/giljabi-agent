// OpenAI 호환 Chat Completions API 호출. 키가 없거나 호출이 실패하면 데모 응답으로 대체합니다.
// 데모 응답은 config/lesson.js 의 각 기능(agent.demo)에 있습니다 — 수업을 바꾸면 데모도 함께 바뀝니다.

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
const DEFAULT_MODEL = 'gemini-2.5-flash';

const FALLBACK = {
  ko: {
    refuse: '정답을 알려 주면 여러분이 생각할 기회가 사라져요. 지금까지 생각한 것을 한 문장으로 말해 줄래요? 막히면 아래에서 💡 단서나 ☑️ 선택지를 골라 보세요.',
    win: '승패는 제가 판정하지 않아요. 근거 점수표로 친구들과 선생님이 평가해요.',
    denial: '그렇게 생각한 근거는 무엇인가요? 자료 카드 R1과 R4에는 어떻게 적혀 있는지 함께 비교해 볼까요?',
    general: '누구의 어떤 주장이나 행동을 말하는 건가요? 나라 전체가 아니라 구체적인 주장·정책으로 바꿔 말해 볼까요?',
    other: '좋아요. 조금 더 자세히 말해 줄래요?',
  },
  ja: {
    refuse: 'ごめんね、こたえは いえないよ。みなさんの かんがえを おしえて！\n(정답 대신 여러분의 생각을 일본어로 들려주세요.)',
    win: 'かちまけは ないよ。いっしょに かんがえよう！\n(승패는 판정하지 않아요.)',
    denial: 'えっ、そう ですか？ しりょう R1を いっしょに よみましょう。\n(자료 R1을 함께 다시 읽어 봐요.)',
    general: 'だれの はなし ですか？ みんな おなじ ですか？\n(누구 이야기인가요? 모두 같을까요?)',
    other: 'へえ、もう すこし おしえて ください！',
  },
};

const WIN_QUESTION = /(이겼|이긴\s?거|졌어|승패|누가\s?(더\s?)?(잘|맞|옳|이)|勝った|勝ち|まけ)/;

export function llmInfo() {
  const live = Boolean(process.env.LLM_API_KEY);
  return { mode: live ? 'live' : 'demo', model: live ? process.env.LLM_MODEL || DEFAULT_MODEL : null };
}

export function mockReply(agent, level, { answerRequest = false, text = '', flags = [] } = {}) {
  const demo = agent?.demo || {};
  const base = FALLBACK[agent?.lang] || FALLBACK.ko;
  if (flags.includes('역사 부정 표현')) return demo.denial || base.denial;
  if (flags.includes('일반화 표현')) return demo.general || base.general;
  if (answerRequest) return demo.refuse || base.refuse;
  if (WIN_QUESTION.test(text) && (demo.win || agent?.judge)) return demo.win || base.win;
  const list = demo[level] || demo[1] || [base.other];
  return list[Math.floor(Math.random() * list.length)];
}

export async function chat(systemPrompt, messages, { agent, hintLevel, answerRequest = false, flags = [] }) {
  const mockOpts = { answerRequest, text: messages.at(-1)?.content ?? '', flags };
  const key = process.env.LLM_API_KEY;
  if (!key) return { text: mockReply(agent, hintLevel, mockOpts), mock: true };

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
    return { text: mockReply(agent, hintLevel, mockOpts), mock: true, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}
