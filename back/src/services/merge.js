import { badRequest } from '../lib/errors.js'

/**
 * 문단 단위 3-way 병합 (설계서 2-2의 판정표). AI 를 쓰지 않으므로 같은 입력이면 항상 같은 결과가 나온다.
 *
 * base: 두 수정본이 시작된 버전의 문단들, a / b: 두 수정본의 문단들. 각 문단은 { kind, text }.
 * 반환 rows 의 kind:
 *   keep      두 쪽 다 그대로
 *   a / b     한쪽만 바뀜 → 바뀐 쪽을 자동 반영
 *   same      양쪽이 같은 내용으로 바뀜 → 자동 반영
 *   conflict  양쪽이 다르게 바뀜 → 사용자가 고른다
 */
const MAX_CELLS = 6_000_000 // 문단 수 곱이 너무 크면 비교를 거부한다 (대기시간 보호)

const keyOf = (p) => p.text

function diff(base, other) {
  const n = base.length
  const m = other.length
  if ((n + 1) * (m + 1) > MAX_CELLS) throw badRequest('문서가 너무 깁니다. 문서를 나눠 올려 주세요.', 'document_too_long')
  const w = m + 1
  const dp = new Int32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = keyOf(base[i]) === keyOf(other[j]) ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1])
    }
  }
  const hunks = []
  const map = new Array(n).fill(-1) // base 의 i 번째 문단이 other 의 몇 번째에 대응하는지
  let i = 0
  let j = 0
  let open = null
  const close = () => {
    if (open) {
      const len = i - open.i
      if (len > 1 && len === j - open.j) {
        // 문단 수가 같은 수정은 "문단 하나하나가 고쳐진 것"으로 본다 (2문단·3문단이 따로 판정되도록)
        for (let k = 0; k < len; k++) hunks.push({ s: open.i + k, e: open.i + k + 1, js: open.j + k, je: open.j + k + 1 })
      } else hunks.push({ s: open.i, e: i, js: open.j, je: j })
    }
    open = null
  }
  while (i < n || j < m) {
    if (i < n && j < m && keyOf(base[i]) === keyOf(other[j])) {
      close()
      map[i] = j
      i++
      j++
      continue
    }
    if (!open) open = { i, j }
    if (j >= m || (i < n && dp[(i + 1) * w + j] >= dp[i * w + j + 1])) i++
    else j++
  }
  close()
  return { hunks, map }
}

// 두 구간이 서로 겹치는가. 바로 이웃한 수정끼리는 겹치지 않는다 (2문단은 A, 3문단은 B가 고친 경우)
function overlaps(x, y) {
  const xi = x.s === x.e
  const yi = y.s === y.e
  if (xi && yi) return x.s === y.s
  if (xi) return y.s < x.s && x.s < y.e
  if (yi) return x.s < y.s && y.s < x.e
  return x.s < y.e && y.s < x.e
}

const same = (x, y) => x.length === y.length && x.every((p, i) => keyOf(p) === keyOf(y[i]))

export function threeWay(base, a, b) {
  const A = diff(base, a)
  const B = diff(base, b)
  const hs = [
    ...A.hunks.map((h) => ({ ...h, side: 'a' })),
    ...B.hunks.map((h) => ({ ...h, side: 'b' })),
  ].sort((p, q) => p.s - q.s || p.e - q.e)

  // 겹치는 수정끼리 묶는다
  const groups = []
  for (const h of hs) {
    const target = groups.find((x) => overlaps(x, h))
    if (target) {
      target.hunks.push(h)
      target.s = Math.min(target.s, h.s)
      target.e = Math.max(target.e, h.e)
    } else groups.push({ s: h.s, e: h.e, hunks: [h] })
  }
  // 묶음이 커지면서 서로 겹치게 된 경우를 다시 합친다
  let merged = true
  while (merged) {
    merged = false
    for (let x = 0; x < groups.length && !merged; x++) {
      for (let y = x + 1; y < groups.length && !merged; y++) {
        if (overlaps(groups[x], groups[y])) {
          groups[x].hunks.push(...groups[y].hunks)
          groups[x].s = Math.min(groups[x].s, groups[y].s)
          groups[x].e = Math.max(groups[x].e, groups[y].e)
          groups.splice(y, 1)
          merged = true
        }
      }
    }
  }
  groups.sort((p, q) => p.s - q.s || p.e - q.e)

  // 한 쪽이 구간 [s, e) 를 어떻게 바꿨는지 (바뀐 문단들 + 그 문단이 원본 파일에서 몇 번째인지)
  const sideOf = (side, g) => {
    const other = side === 'a' ? a : b
    const map = side === 'a' ? A.map : B.map
    const out = []
    let p = g.s
    const list = g.hunks.filter((h) => h.side === side).sort((x, y) => x.s - y.s)
    for (const h of list) {
      for (; p < h.s; p++) out.push({ ...base[p], [side]: map[p], baseIdx: p })
      for (let k = h.js; k < h.je; k++) out.push({ ...other[k], [side]: k })
      p = h.e
    }
    for (; p < g.e; p++) out.push({ ...base[p], [side]: map[p], baseIdx: p })
    return { items: out, touched: list.length > 0 }
  }

  const rows = []
  const pushKeep = (from, to) => {
    for (let k = from; k < to; k++) rows.push({ kind: 'keep', baseStart: k, baseEnd: k + 1, base: [base[k]], items: [{ ...base[k], a: A.map[k], b: B.map[k], tpl: A.map[k] }] })
  }

  let pos = 0
  for (const g of groups) {
    pushKeep(pos, g.s)
    const sa = sideOf('a', g)
    const sb = sideOf('b', g)
    const baseSlice = base.slice(g.s, g.e)
    const row = { baseStart: g.s, baseEnd: g.e, base: baseSlice, aItems: sa.items, bItems: sb.items }
    if (sa.touched && !sb.touched) {
      Object.assign(row, { kind: 'a', items: sa.items.map((p) => ({ ...p, tpl: p.a })) })
    } else if (!sa.touched && sb.touched) {
      // 서식은 A 파일에서 같은 자리에 있던 문단을 따른다
      Object.assign(row, {
        kind: 'b',
        items: sb.items.map((p, k) => ({ ...p, tpl: p.baseIdx != null ? A.map[p.baseIdx] : A.map[g.s + Math.min(k, Math.max(0, g.e - g.s - 1))] })),
      })
    } else if (same(sa.items, sb.items)) {
      Object.assign(row, { kind: 'same', items: sa.items.map((p) => ({ ...p, tpl: p.a })) })
    } else {
      Object.assign(row, {
        kind: 'conflict',
        manualAllowed: [...baseSlice, ...sa.items, ...sb.items].every((p) => p.kind === 'text'), // 표·그림은 A/B 중에서만 고른다
      })
    }
    rows.push(row)
    pos = g.e
  }
  pushKeep(pos, base.length)

  rows.forEach((r, i) => { r.id = i })
  return rows
}

export function summarize(rows) {
  const count = (k) => rows.filter((r) => r.kind === k).length
  return { keep: count('keep'), auto: count('a') + count('b') + count('same'), conflict: count('conflict') }
}

/**
 * 사용자의 선택으로 충돌을 풀어 최종 문단 목록을 만든다.
 * choices: { [rowId]: { pick: 'a' | 'b' | 'manual', text?: string } }
 * 반환: { result: [{ text, kind, a, b, tpl }], log: [...] } — 충돌이 하나라도 남으면 에러
 */
export function resolve(rows, choices = {}) {
  const result = []
  const log = []
  let prevTpl = null
  const idx = (v) => (v == null || v < 0 ? null : v)
  const add = (p) => {
    // 서식을 빌릴 문단이 없는 새 문단은 바로 앞 문단의 서식을 따른다
    const item = { text: p.text, kind: p.kind, a: idx(p.a), b: idx(p.b), tpl: idx(p.tpl) ?? idx(p.a) ?? prevTpl }
    if (item.tpl != null) prevTpl = item.tpl
    result.push(item)
  }
  const unresolved = []
  for (const r of rows) {
    if (r.kind !== 'conflict') {
      r.items.forEach(add)
      if (r.kind !== 'keep') log.push({ row: r.id, baseStart: r.baseStart, how: r.kind === 'same' ? 'same' : `auto_${r.kind}` })
      continue
    }
    const c = choices[r.id] ?? choices[String(r.id)]
    if (!c) { unresolved.push(r.id); continue }
    if (c.pick === 'a') r.aItems.forEach((p) => add({ ...p, tpl: p.a }))
    else if (c.pick === 'b') r.bItems.forEach((p, k) => add({ ...p, tpl: r.aItems[Math.min(k, r.aItems.length - 1)]?.a ?? null }))
    else if (c.pick === 'manual') {
      if (!r.manualAllowed) throw badRequest('표·그림이 든 문단은 직접 쓸 수 없습니다. 수정본 1 또는 2 중에서 골라 주세요.', 'manual_not_allowed')
      if (!c.text?.trim()) { unresolved.push(r.id); continue }
      const first = r.aItems[0]
      add({ kind: 'text', text: c.text.trim(), a: null, b: null, tpl: first?.a ?? null })
    } else throw badRequest(`알 수 없는 선택입니다: ${c.pick}`, 'invalid_pick')
    log.push({ row: r.id, baseStart: r.baseStart, how: c.pick })
  }
  if (unresolved.length) throw badRequest(`아직 고르지 않은 충돌이 ${unresolved.length}개 있습니다.`, 'unresolved_conflicts')
  return { result, log }
}
