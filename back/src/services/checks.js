/**
 * 코드로 하는 점검 (파일명 규칙, 허용 형식, 개인정보 형태, 분량, 숫자 일관성).
 * 규칙과 셈으로 대조할 수 있는 일이라 AI 를 쓰지 않는다. 결과는 항상 같다.
 * 결과 항목: { kind, status: 'pass' | 'fail' | 'warn', detail, paraIdx }  (paraIdx 는 0부터, 없으면 null)
 */
const PII_PATTERNS = [
  { kind: '주민등록번호', re: /(?<!\d)(\d{6})[- ]?([1-4])\d{6}(?!\d)/g, show: (m) => `${m[1]}-${m[2]}******` },
  { kind: '전화번호', re: /(?<!\d)(01[016789])[- ]?(\d{3,4})[- ]?(\d{4})(?!\d)/g, show: (m) => `${m[1]}-****-${m[3]}` },
]

// 외부 AI 로 내보내기 전에 개인정보 형태의 글자를 가린다
export function maskPii(text) {
  return PII_PATTERNS.reduce((t, p) => t.replace(p.re, `[${p.kind}]`), text)
}

export function checkFileName(originalName, rule) {
  if (!rule?.trim()) return null
  const base = originalName.replace(/\.[^.]+$/, '')
  const want = rule.trim().split('_')
  const got = base.split('_').filter(Boolean)
  // 규칙의 “학번” 자리에는 숫자가 와야 한다
  const ok = got.length === want.length && !/\s/.test(base) && want.every((w, i) => !w.includes('학번') || /^\d{6,10}$/.test(got[i]))
  return {
    kind: '파일명',
    status: ok ? 'pass' : 'fail',
    detail: ok ? `파일명이 규칙 “${rule}”에 맞습니다.` : `규칙 “${rule}”과 다릅니다. (${originalName})`,
    paraIdx: null,
  }
}

export function checkExtension(ext, allowed) {
  const list = (allowed ?? []).map((e) => e.replace(/^\./, '').toLowerCase()).filter(Boolean)
  if (list.length === 0) return null
  const ok = list.includes(ext.toLowerCase())
  return {
    kind: '허용 형식',
    status: ok ? 'pass' : 'fail',
    detail: ok ? `.${ext} 는 허용 형식입니다.` : `.${ext} 는 허용 형식이 아닙니다. (허용: ${list.map((e) => '.' + e).join(', ')})`,
    paraIdx: null,
  }
}

export function checkPersonalInfo(paragraphs) {
  const found = []
  paragraphs.forEach((p, i) => {
    for (const pat of PII_PATTERNS) {
      for (const m of p.text.matchAll(pat.re)) {
        found.push({ kind: '개인정보', status: 'fail', detail: `${pat.kind} 형태의 글자가 있습니다. ${pat.show(m)}`, paraIdx: i })
      }
    }
  })
  return found.length ? found : [{ kind: '개인정보', status: 'pass', detail: '주민등록번호·전화번호 형태의 글자가 없습니다.', paraIdx: null }]
}

// 같은 단위의 숫자가 문서 안에서 서로 다르게 쓰이면 확인하라고 알려 준다 (예: 42명 / 58명)
export function checkNumbers(paragraphs) {
  const byUnit = new Map()
  paragraphs.forEach((p, i) => {
    for (const m of p.text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(명|개|건|회|쪽|페이지|원|점|%)/g)) {
      const unit = m[2]
      if (!byUnit.has(unit)) byUnit.set(unit, new Map())
      const values = byUnit.get(unit)
      if (!values.has(m[1])) values.set(m[1], i)
    }
  })
  const out = []
  for (const [unit, values] of byUnit) {
    if (values.size > 1) {
      const list = [...values].map(([v, i]) => `${v}${unit}(${i + 1}문단)`).join(', ')
      out.push({ kind: '숫자 일관성', status: 'warn', detail: `“${unit}” 단위 숫자가 서로 다릅니다: ${list}`, paraIdx: [...values.values()][0] })
    }
  }
  return out.length ? out : [{ kind: '숫자 일관성', status: 'pass', detail: '같은 단위의 숫자가 서로 어긋나지 않습니다.', paraIdx: null }]
}

// 분량: 글자 수는 저장하지 않고 볼 때마다 센다. 기준은 공백 포함 글자 수
export function checkLength(paragraphs, { minChars, maxChars } = {}) {
  if (!minChars && !maxChars) return null
  const total = paragraphs.reduce((n, p) => n + [...p.text].length, 0)
  const noSpace = paragraphs.reduce((n, p) => n + [...p.text.replace(/\s/g, '')].length, 0)
  const ok = (!minChars || total >= minChars) && (!maxChars || total <= maxChars)
  const range = `${minChars ? `${minChars}자 이상` : ''}${minChars && maxChars ? ' ' : ''}${maxChars ? `${maxChars}자 이하` : ''}`
  return {
    kind: '분량',
    status: ok ? 'pass' : 'fail',
    detail: `본문 ${total}자(공백 제외 ${noSpace}자), 문단 ${paragraphs.length}개. 조건 “${range}”(공백 포함)${ok ? '에 맞습니다.' : '을 벗어났습니다.'}`,
    paraIdx: null,
  }
}

export function runBasicChecks({ originalName, ext, paragraphs, filenameRule, allowedExts, minChars, maxChars, attachments = [] }) {
  const out = []
  const name = checkFileName(originalName, filenameRule)
  if (name) out.push(name)
  const extension = checkExtension(ext, allowedExts)
  if (extension) out.push(extension)
  // 이 버전에 붙인 제출용 PDF 도 파일명·형식을 확인한다
  for (const a of attachments.filter((x) => x.ext === 'pdf')) {
    for (const r of [checkFileName(a.name, filenameRule), checkExtension(a.ext, allowedExts)]) {
      if (r) out.push({ ...r, detail: `[첨부 ${a.name}] ${r.detail}` })
    }
  }
  if (paragraphs.length > 0) {
    const length = checkLength(paragraphs, { minChars, maxChars })
    if (length) out.push(length)
    out.push(...checkPersonalInfo(paragraphs), ...checkNumbers(paragraphs))
  }
  return out
}
