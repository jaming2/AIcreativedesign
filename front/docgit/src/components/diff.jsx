// 공백 단위로 쪼개 바뀐 부분만 강조한다 (글자 단위 자동 합치기는 하지 않음)
function lcs(a, b) {
  const m = a.length, n = b.length
  const t = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  return t
}

export function Diff({ base, text }) {
  const a = base.split(' '), b = text.split(' ')
  const t = lcs(a, b)
  const out = []
  let i = 0, j = 0
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) { out.push(<span key={j}>{b[j]} </span>); i++; j++ }
    else if (i < a.length && t[i + 1][j] >= t[i][j + 1]) i++
    else { out.push(<mark key={j}>{b[j]}</mark>, ' '); j++ }
  }
  return <>{out}</>
}
