/**
 * 버전 트리의 줄(lane) 배치. 서버는 이전 버전(parents)만 주고, 줄은 화면에서 계산한다.
 * - 이전 버전이 아직 그 줄의 맨 끝이면 같은 줄로 이어 간다.
 * - 이미 다른 갈래가 그 줄을 이어 가고 있으면 새 줄로 갈라진다.
 * - 합친 버전은 두 부모 중 왼쪽 줄에 놓이고, 합쳐진 오른쪽 줄은 비워 다시 쓴다.
 * versions: 서버가 준 순서(최신이 먼저) 그대로. 같은 순서로 lane 이 붙은 새 배열을 돌려준다.
 */
export function layoutVersions(versions) {
  const byLabel = new Map(versions.map((v) => [v.label, v]))
  const lane = new Map()
  const tip = [] // tip[줄] = 그 줄의 가장 최근 버전 label
  const free = () => {
    const i = tip.findIndex((t) => t == null)
    return i === -1 ? tip.length : i
  }

  for (const v of [...versions].reverse()) {
    const parents = v.parents.map((l) => byLabel.get(l)).filter(Boolean)
    let l
    if (parents.length === 0) l = free()
    else if (parents.length === 1) {
      const pl = lane.get(parents[0].label)
      l = tip[pl] === parents[0].label ? pl : free()
    } else {
      l = Math.min(...parents.map((p) => lane.get(p.label)))
      for (const p of parents) {
        const pl = lane.get(p.label)
        if (pl !== l && tip[pl] === p.label) tip[pl] = null
      }
    }
    lane.set(v.label, l)
    tip[l] = v.label
  }
  return versions.map((v) => ({ ...v, lane: lane.get(v.label) ?? 0 }))
}

// 같은 원본에서 갈라진 가장 최근의 두 수정본 (비교 화면의 처음 선택값)
export function latestSiblings(versions) {
  const sorted = versions // 최신이 먼저
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j]
      if (a.parents.length === 1 && b.parents.length === 1 && a.parents[0] === b.parents[0]) return { a: b.label, b: a.label, base: a.parents[0] }
    }
  }
  return null
}
