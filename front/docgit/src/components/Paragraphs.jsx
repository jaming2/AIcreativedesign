import { Diff } from './diff.jsx'

// 비교 결과의 문단들. 바뀐 단어는 파란색으로 표시한다.
export default function Paragraphs({ items, base, muted }) {
  if (items.length === 0) return <p className="muted">(삭제됨)</p>
  return items.map((t, i) => (
    <p key={i} className={muted ? 'muted' : undefined}>
      {muted ? t : <Diff base={base.length === items.length ? base[i] : base.join(' ')} text={t} />}
    </p>
  ))
}
