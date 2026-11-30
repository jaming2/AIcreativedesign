export function Loading({ text = '불러오는 중입니다' }) {
  return <div className="empty muted">{text}…</div>
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="note err" role="alert">
      {error.message}
      {onRetry && <button className="btn sm" style={{ marginLeft: 12 }} onClick={onRetry}>다시 시도</button>}
    </div>
  )
}
