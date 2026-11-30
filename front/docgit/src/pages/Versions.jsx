import { Link, useOutletContext } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import VersionGraph from '../components/VersionGraph.jsx'
import { useLoad } from '../hooks.js'
import { layoutVersions } from '../lib/layout.js'

export default function Versions() {
  const { base, pid } = useOutletContext()
  const { data, error, loading, reload } = useLoad(() => api.get(`/projects/${pid}/versions`), [pid])
  const items = data ? layoutVersions(data.versions) : []

  return (
    <>
      <PageHead title="버전 기록" desc="문서를 올릴 때마다 새 버전이 쌓입니다. 버전을 누르면 내용을 볼 수 있습니다.">
        <Link to={`${base}/compare`} className="btn">비교·합치기</Link>
        <Link to={`${base}/versions/new`} className="btn primary">새 버전 올리기</Link>
      </PageHead>
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data && <Loading />}
      {data && items.length === 0 && (
        <div className="empty box">
          <p>아직 올린 문서가 없습니다.</p>
          <Link to={`${base}/versions/new`} className="btn primary" style={{ marginTop: 16 }}>첫 문서 올리기</Link>
        </div>
      )}
      {items.length > 0 && <VersionGraph items={items} base={base} />}
    </>
  )
}
