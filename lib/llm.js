// OpenAI 호환 Chat Completions API 호출 (기본: Google Gemini 무료 등급, gemini-2.5-flash).
// 키(LLM_API_KEY)가 없으면 호출하지 않고 null 을 돌려줍니다 → lib/guide.js 가 자료 카드에서 고르는 데모 답변을 씁니다.

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta/openai';
const DEFAULT_MODEL = 'gemini-2.5-flash';

export function llmInfo() {
  const live = Boolean(process.env.LLM_API_KEY);
  return { mode: live ? 'live' : 'demo', model: live ? process.env.LLM_MODEL || DEFAULT_MODEL : null };
}

// 성공하면 { text }, 키가 없으면 null, 실패하면 { error } 를 돌려줍니다(예외를 던지지 않음).
export async function complete(systemPrompt, messages, { temperature = 0.3, timeoutMs = 25000 } = {}) {
  const key = process.env.LLM_API_KEY;
  if (!key) return null;
  const base = (process.env.LLM_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || DEFAULT_MODEL,
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature,
        max_tokens: Number(process.env.LLM_MAX_TOKENS) || 2000,
      }),
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`LLM ${res.status}: ${raw.slice(0, 200)}`);
    const text = JSON.parse(raw).choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('빈 응답');
    return { text };
  } catch (err) {
    return { error: err.name === 'AbortError' ? '시간 초과' : err.message };
  } finally {
    clearTimeout(timer);
  }
}
