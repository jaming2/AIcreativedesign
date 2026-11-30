import { Link } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'
import { fmtDate } from '../lib/format.js'

export default function Projects() {
  const { data, error, loading, reload } = useLoad(() => api.get('/projects'), [])

  return (
    <div className="page">
      <PageHead title="프로젝트">
        <Link to="/projects/new" className="btn primary">새 프로젝트</Link>
      </PageHead>

      <ErrorNote error={error} onRetry={reload} />
      {loading && !data && <Loading />}
      {data && data.projects.length === 0 && (
        <div className="empty box">
          <p>아직 프로젝트가 없습니다.</p>
          <Link to="/projects/new" className="btn primary" style={{ marginTop: 16 }}>첫 프로젝트 만들기</Link>
        </div>
      )}
      {data && data.projects.length > 0 && (
        <ul className="plist">
          {data.projects.map((p) => (
            <li key={p.id}>
              <Link to={`/projects/${p.id}/versions`}>
                <h3 style={{ fontSize: 16 }}>{p.name}</h3>
                <div className="meta">
                  <span>{p.role === 'owner' ? '팀장' : '팀원'}</span>
                  <span>구성원 {p.memberCount}명</span>
                  <span>버전 {p.versionCount}개</span>
                  <span>마지막 저장 {fmtDate(p.updatedAt)}</span>
                </div>
              </Link>
              <div>
                {p.openFeedback > 0
                  ? <Link to={`/projects/${p.id}/feedback`} className="tag warn">미반영 의견 {p.openFeedback}</Link>
                  : <span className="tag ok">모두 반영됨</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
