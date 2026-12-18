// AI 해설자 답변을 만드는 무료 LLM 호출.
// - Gemini 주소(generativelanguage.googleapis.com)면 Gemini 기본 API(generateContent)를 씁니다.
//   AI Studio 새 키(AQ.…)는 OpenAI 호환 주소에서 거절되기 때문입니다. 예전 키(AIza…)도 그대로 됩니다.
// - Groq 같은 다른 주소는 OpenAI 호환 Chat Completions 로 부릅니다.
// - 키(GEMINI_API_KEY 또는 LLM_API_KEY)가 없으면 호출하지 않고 null → lib/guide.js 가 자료 카드에서 고르는 데모 답변을 씁니다.
// - 실패하면 서버 창에 이유를 한 번 보여 주고 { error } 를 돌려줍니다(예외를 던지지 않음) → 역시 데모 답변으로 대신합니다.

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-2.5-flash';
// 첫 모델이 없어졌거나(404) 잠시 막히면 차례로 시도합니다. LLM_FALLBACK_MODELS 로 바꿀 수 있습니다.
// (2026-12 측정: flash-lite-latest 약 2초, 3.5-flash-lite 약 6초, flash-latest 는 '생각' 때문에 매우 느림 → 맨 뒤)
const DEFAULT_FALLBACKS = 'gemini-flash-lite-latest,gemini-3.5-flash-lite,gemini-flash-latest';
const DEFAULT_TIMEOUT_MS = 20000;
// 다음 모델로 넘어갈 응답: 모델 없음(404), 한도 초과(429), 서버 혼잡(500·503), 출력 한도에 걸려 잘림
const TRY_NEXT = new Set([404, 429, 500, 503, 'MAX_TOKENS']);

const apiKey = () => (process.env.GEMINI_API_KEY || process.env.LLM_API_KEY || '').trim();
const baseUrl = () => (process.env.LLM_BASE_URL || DEFAULT_BASE).trim().replace(/\/+$/, '');
// LLM_PROVIDER=gemini|openai 로 직접 정할 수도 있습니다(시험용 가짜 서버 등). 없으면 주소로 판단합니다.
const isGemini = (base) => {
  const p = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  return p ? p === 'gemini' : /generativelanguage\.googleapis\.com/i.test(base);
};

let workingModel = null; // 한 번 성공한 모델은 기억해서 다음 요청에 바로 씁니다
let lastWarning = '';

function models(base) {
  const first = (process.env.LLM_MODEL || DEFAULT_MODEL).trim();
  const fallbacks = process.env.LLM_FALLBACK_MODELS ?? (isGemini(base) ? DEFAULT_FALLBACKS : '');
  const list = [...new Set([first, ...fallbacks.split(',').map((m) => m.trim()).filter(Boolean)])];
  return workingModel && list.includes(workingModel) ? [workingModel, ...list.filter((m) => m !== workingModel)] : list;
}

export function llmInfo() {
  const live = Boolean(apiKey());
  const base = baseUrl();
  return {
    mode: live ? 'live' : 'demo',
    model: live ? models(base)[0] : null,
    provider: live ? (isGemini(base) ? 'gemini' : 'openai-compatible') : null,
  };
}

function warn(reason) {
  if (reason === lastWarning) return;
  lastWarning = reason;
  console.warn(` ⚠️ AI 호출 실패 → 데모 답변으로 대신했어요: ${reason}`);
}

class HttpError extends Error {
  constructor(status, raw) {
    let msg = raw;
    try { msg = JSON.parse(raw).error?.message || raw; } catch { /* 본문이 JSON 이 아님 */ }
    super(`HTTP ${status} ${String(msg).replace(/\s+/g, ' ').slice(0, 160)}`);
    this.status = status;
  }
}

// Gemini 기본 API: POST {base}/models/{model}:generateContent, 헤더 x-goog-api-key
async function callGemini({ base, key, model, systemPrompt, messages, temperature, maxTokens, signal }) {
  const res = await fetch(`${base.replace(/\/openai$/i, '')}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: messages.filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] })),
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    }),
  });
  const raw = await res.text();
  if (!res.ok) throw new HttpError(res.status, raw);
  const data = JSON.parse(raw);
  if (data.promptFeedback?.blockReason) throw new Error(`요청 차단(${data.promptFeedback.blockReason})`);
  const cand = data.candidates?.[0];
  // 생각 토큰이 출력 한도를 다 써서 잘린 답은 보여 주지 않고 다음 모델(또는 데모 답변)로 넘깁니다
  if (cand?.finishReason === 'MAX_TOKENS') {
    const cut = new Error('출력 한도에 걸려 답이 잘림(MAX_TOKENS)');
    cut.status = 'MAX_TOKENS';
    throw cut;
  }
  // thoughtSignature·생각 요약 같은 글이 아닌 부분은 버리고 글(text)만 이어 붙입니다
  const text = (cand?.content?.parts || []).filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text).join('').trim();
  if (!text) throw new Error(`빈 응답(${cand?.finishReason || '이유 없음'})`);
  return text;
}

// OpenAI 호환 Chat Completions (Groq 등)
async function callOpenAI({ base, key, model, systemPrompt, messages, temperature, maxTokens, signal }) {
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      temperature,
      max_tokens: maxTokens,
    }),
  });
  const raw = await res.text();
  if (!res.ok) throw new HttpError(res.status, raw);
  const text = JSON.parse(raw).choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('빈 응답');
  return text;
}

// 성공하면 { text, model }, 키가 없으면 null, 실패하면 { error } 를 돌려줍니다.
export async function complete(systemPrompt, messages, { temperature = 0.3, timeoutMs } = {}) {
  const key = apiKey();
  if (!key) return null;
  const base = baseUrl();
  const call = isGemini(base) ? callGemini : callOpenAI;
  const limit = timeoutMs ?? (Number(process.env.LLM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS);
  const maxTokens = Number(process.env.LLM_MAX_TOKENS) || 2000;
  // 시간 제한은 요청 하나 전체(대체 모델 시도 포함)에 걸립니다
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), limit);
  const tried = [];
  try {
    for (const model of models(base)) {
      try {
        const text = await call({ base, key, model, systemPrompt, messages, temperature, maxTokens, signal: ctrl.signal });
        workingModel = model;
        lastWarning = '';
        return { text, model };
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        tried.push(`${model}: ${err.message}`);
        if (!TRY_NEXT.has(err.status)) break;
      }
    }
    throw new Error(tried.join(' / ') || '시도할 모델 없음');
  } catch (err) {
    const reason = err.name === 'AbortError'
      ? `시간 초과(${Math.round(limit / 1000)}초)${tried.length ? ` — ${tried.join(' / ')}` : ''}`
      : err.message;
    warn(reason);
    return { error: reason };
  } finally {
    clearTimeout(timer);
  }
}
