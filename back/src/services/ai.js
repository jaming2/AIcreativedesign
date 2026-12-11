import { config } from '../config.js'
import { maskPii } from './checks.js'

/**
 * AI 문서 점검: 문장의 뜻을 읽어야 하는 점검(과제 조건 충족, 용어 통일, 구조)만 맡긴다.
 * - 외부로는 문단 번호·본문과 과제 조건만 보내고, 개인정보 형태의 글자는 가려서 보낸다.
 * - 답은 "지적 + 문단 번호" 모양으로만 받고, 없는 문단 번호를 가리키는 지적은 버린다.
 * - 본문을 고쳐 쓰지 않는다. 제안은 글로만 돌려준다.
 */
export const PROMPT_VERSION = 'P1' // 질문 방식을 바꾸면 올린다. 결과가 달라졌을 때 원인을 찾는 데 쓴다.

const SYSTEM = `당신은 한국어 과제·보고서 점검 도우미입니다. 주어진 문서와 과제 조건만 근거로 점검하세요.
점검 종류는 "과제 조건", "용어 통일", "구조" 세 가지뿐입니다.
- 과제 조건: 조건에 적힌 내용을 문서가 빠뜨렸거나 어긴 곳
- 용어 통일: 같은 뜻인데 서로 다른 용어로 섞여 쓰인 곳
- 구조: 흐름이나 순서가 어색해 고치면 좋은 곳
반드시 JSON 배열만 출력하세요. 다른 글은 쓰지 마세요.
각 원소 형식: {"kind": "과제 조건|용어 통일|구조", "detail": "무엇이 문제이고 어떻게 고치면 좋은지 한두 문장", "paragraph": 근거가 되는 문단 번호(정수)}
문서를 대신 써 주거나 고친 문장을 출력하지 마세요. 문제가 없으면 []을 출력하세요.`

export const aiConfigId = () => `${config.ai.model}/${PROMPT_VERSION}`

export function buildUserMessage(paragraphs, condition) {
  const body = paragraphs.map((p, i) => `[${i + 1}] ${maskPii(p.text)}`).join('\n')
  return `# 과제 조건\n${maskPii(condition)}\n\n# 문서 (문단 번호 포함)\n${body}`
}

const KINDS = new Set(['과제 조건', '용어 통일', '구조'])

/** 모델의 답에서 쓸 수 있는 지적만 골라낸다. paragraphCount: 실제 문단 수 */
export function parseAiAnswer(text, paragraphCount) {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end < start) return []
  let raw
  try {
    raw = JSON.parse(text.slice(start, end + 1))
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const out = []
  for (const r of raw) {
    const n = Number(r?.paragraph)
    if (!Number.isInteger(n) || n < 1 || n > paragraphCount) continue // 없는 문단을 가리키는 지적은 버린다
    if (typeof r.detail !== 'string' || !r.detail.trim()) continue
    out.push({ kind: KINDS.has(r.kind) ? r.kind : '구조', detail: r.detail.trim().slice(0, 600), paraIdx: n - 1 })
  }
  return out
}

export const aiConfigured = () => Boolean(config.ai.apiKey)

// 제공사마다 다른 것은 주소·요청 모양·답을 꺼내는 곳뿐이다. 보내는 내용과 답 검사는 같다.
const PROVIDERS = {
  anthropic: {
    request: (user) => ({
      url: 'https://api.anthropic.com/v1/messages',
      headers: { 'x-api-key': config.ai.apiKey, 'anthropic-version': '2023-06-01' },
      body: { model: config.ai.model, max_tokens: 1500, system: SYSTEM, messages: [{ role: 'user', content: user }] },
    }),
    text: (data) => (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join(''),
  },
  gemini: {
    request: (user) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.ai.model)}:generateContent`,
      headers: { 'x-goog-api-key': config.ai.apiKey }, // 키는 주소가 아니라 헤더로 보낸다 (기록에 남지 않게)
      body: {
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        // 점검에는 긴 추론이 필요 없어, 기다리는 시간을 줄이도록 낮춘다
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'low' } },
      },
    }),
    text: (data) => {
      const c = data.candidates?.[0]
      // 답이 중간에 끊기면 "지적 없음"으로 오해하지 않도록 실패로 처리한다
      if (!c || (c.finishReason && c.finishReason !== 'STOP')) throw new Error(`AI 답변이 완성되지 않음 (${c?.finishReason ?? '빈 답'})`)
      return (c.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('')
    },
  },
}

export async function askAi(paragraphs, condition, fetchImpl = fetch) {
  const provider = PROVIDERS[config.ai.provider]
  const { url, headers, body } = provider.request(buildUserMessage(paragraphs, condition))
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.ai.timeoutMs),
  })
  if (!res.ok) throw new Error(`AI 응답 오류 (${res.status})`)
  return parseAiAnswer(provider.text(await res.json()), paragraphs.length)
}
