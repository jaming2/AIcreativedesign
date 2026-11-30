import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api.js'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'

// 초대 링크로 들어온 사람이 보는 화면. 로그인하지 않았다면 로그인한 뒤 이 화면으로 돌아온다.
export default function Join() {
  const { token } = useParams()
  const nav = useNavigate()
  const { data, error, loading, reload } = useLoad(() => api.get(`/invites/${encodeURIComponent(token)}`), [token])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)

  const accept = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await api.post(`/invites/${encodeURIComponent(token)}/accept`, {})
      nav(`/projects/${r.projectId}/versions`, { replace: true })
    } catch (e) {
      setProblem(e)
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        {loading && !data && <Loading />}
        {error?.status === 404 && (
          <>
            <h1>초대 링크를 사용할 수 없습니다</h1>
            <p className="muted" style={{ marginTop: 8 }}>{error.message}</p>
            <Link to="/projects" className="btn lg" style={{ marginTop: 24, width: '100%' }}>프로젝트 목록으로</Link>
          </>
        )}
        {error && error.status !== 404 && <ErrorNote error={error} onRetry={reload} />}
        {data && (
          <>
            <h1>프로젝트에 초대받았습니다</h1>
            <p style={{ marginTop: 16, fontSize: 18, fontWeight: 650 }}>{data.project.name}</p>
            <p className="muted small">구성원 {data.project.memberCount}명</p>
            {data.alreadyMember ? (
              <>
                <div className="note" style={{ marginTop: 20 }}>이미 참여하고 있는 프로젝트입니다.</div>
                <Link to={`/projects/${data.projectId}/versions`} className="btn primary lg" style={{ marginTop: 16, width: '100%' }}>프로젝트 열기</Link>
              </>
            ) : (
              <>
                <div style={{ marginTop: 16 }}><ErrorNote error={problem} /></div>
                <button className="btn primary lg" style={{ marginTop: 16 }} onClick={accept} disabled={busy}>{busy ? '참여하는 중…' : '참여하기'}</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
