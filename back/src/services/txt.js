// .txt / .md : 빈 줄로 구분된 덩어리를 한 문단으로 본다. 빈 줄이 없으면 한 줄이 한 문단이다.
function decode(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '')
  } catch {
    // 한글 윈도우 메모장의 옛 저장 방식(CP949)
    return new TextDecoder('euc-kr').decode(buf)
  }
}

export function extractTxt(buf) {
  const text = decode(buf).replace(/\r\n?/g, '\n')
  let sep = '\n\n'
  let parts = text.split(/\n[ \t]*\n/).map((s) => s.trim()).filter(Boolean)
  if (parts.length <= 1 && text.includes('\n')) {
    parts = text.split('\n').map((s) => s.trim()).filter(Boolean)
    sep = '\n'
  }
  return { paragraphs: parts.map((t) => ({ kind: 'text', text: t })), meta: { sep } }
}

// 합친 결과는 항상 UTF-8 로 저장한다
export const writeTxt = (items, sep = '\n\n') => Buffer.from(items.map((p) => p.text).join(sep) + '\n', 'utf8')
