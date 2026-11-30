import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote } from '../components/Status.jsx'

// 프로젝트를 만들 때는 이름만 정한다. 구성원 초대와 AI 사용 여부는 만든 뒤 구성원·설정에서 정한다.
export default function NewProject() {
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { project } = await api.post('/projects', { name: name.trim() })
      nav(`/projects/${project.id}/versions`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <div className="page narrow">
      <PageHead title="새 프로젝트" />
      <form onSubmit={submit}>
        <label className="field">
          <span>프로젝트 이름</span>
          <input className="input" required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 팀 프로젝트 보고서" />
        </label>
        {error && <div style={{ marginTop: 16 }}><ErrorNote error={error} /></div>}
        <div className="row" style={{ marginTop: 28 }}>
          <button className="btn primary" disabled={busy || !name.trim()}>{busy ? '만드는 중…' : '프로젝트 만들기'}</button>
          <Link to="/projects" className="btn">취소</Link>
        </div>
      </form>
    </div>
  )
}
