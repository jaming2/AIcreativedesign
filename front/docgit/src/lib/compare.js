export const KIND = {
  keep: ['그대로', ''],
  a: ['수정본 1 반영', 'blue'],
  b: ['수정본 2 반영', 'blue'],
  same: ['같은 수정', 'blue'],
  conflict: ['직접 선택', 'warn'],
  changed: ['바뀜', 'blue'],
}

// 화면에 붙일 이름: 한쪽만(또는 똑같이) 바뀐 문단은 추가·삭제·수정을 구분해 보여 준다
export const rowLabel = (r) => {
  const [label] = KIND[r.kind]
  if (!['a', 'b', 'same', 'changed'].includes(r.kind)) return label
  const how = r.base.length === 0 ? '추가' : r.result.length === 0 ? '삭제' : '수정'
  return `${label} · ${how}`
}

// 비교 결과의 한 줄이 원본 몇 문단에 해당하는지
export const where = (r) =>
  r.baseEnd < r.baseStart ? `새 문단 (${r.baseStart}번째 자리)` : r.baseStart === r.baseEnd ? `${r.baseStart}문단` : `${r.baseStart}~${r.baseEnd}문단`
