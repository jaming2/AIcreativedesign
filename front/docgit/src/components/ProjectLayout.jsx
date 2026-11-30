import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { useLoad } from '../hooks.js'
import { ErrorNote, Loading } from './Status.jsx'
import NotFound from '../pages/NotFound.jsx'

export default function ProjectLayout() {
  const { pid } = useParams()
  const { data, error, loading, reload } = useLoad(() => api.get(`/projects/${pid}`), [pid])

  if (error?.status === 404) return <NotFound />
  if (error) return <div className="pmain"><ErrorNote error={error} onRetry={reload} /></div>
  if (loading && !data) return <div className="pmain"><Loading /></div>

  const { project, usage } = data
  const base = `/projects/${pid}`
  const tabs = [
    { to: `${base}/versions`, label: '버전 기록' },
    { to: `${base}/compare`, label: '비교·합치기' },
    { to: `${base}/feedback`, label: '피드백', n: project.openFeedback },
    { to: `${base}/check`, label: '제출 점검' },
    { to: `${base}/files`, label: '자료 보관' },
    { to: `${base}/settings`, label: '구성원·설정' },
  ]

  return (
    <>
      <div className="rhead">
        <div className="rhead-in">
          <div className="rtitle">
            <Link to="/projects" className="owner">프로젝트</Link>
            <span className="sep">/</span>
            <b>{project.name}</b>
            <span className="tag">{project.role === 'owner' ? '팀장' : '팀원'}</span>
          </div>
          <nav className="rtabs">
            {tabs.map((t) => (
              <NavLink key={t.to} to={t.to}>
                {t.label}
                {t.n ? <span className="count" title={`미반영 의견 ${t.n}개`}>{t.n}</span> : null}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
      <main className="pmain">
        <Outlet context={{ project, usage, base, pid, reloadProject: reload }} />
      </main>
    </>
  )
}
