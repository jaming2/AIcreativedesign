import { useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'
import { fmtDate, fmtSize } from '../lib/format.js'

export default function Settings() {
  const { pid, project, usage, reloadProject } = useOutletContext()
  const nav = useNavigate()
  const owner = project.role === 'owner'
  const members = useLoad(() => api.get(`/projects/${pid}/members`), [pid])
  const link = useLoad(() => (owner ? api.get(`/projects/${pid}/invite-link`) : Promise.resolve(null)), [pid, owner])
  const [username, setUsername] = useState('')
  const [notice, setNotice] = useState(null)
  const [copied, setCopied] = useState(false)
  const [problem, setProblem] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const run = async (fn) => {
    setProblem(null)
    setNotice(null)
    try { await fn() } catch (e) { setProblem(e) }
  }

  // 방법 1: 아이디로 초대
  const invite = (e) => {
    e.preventDefault()
    return run(async () => {
      const r = await api.post(`/projects/${pid}/members`, { username: username.trim() })
      setNotice(`${r.member.name}(@${r.member.username})님을 구성원으로 추가했습니다.`)
      setUsername('')
      members.reload()
      reloadProject()
    })
  }

  // 방법 2: 초대 링크 (받은 사람이 로그인한 뒤 "참여하기"를 누르면 구성원이 된다)
  const url = link.data?.link ? `${window.location.origin}/join/${link.data.link.token}` : null
  const makeLink = () => run(async () => {
    await api.post(`/projects/${pid}/invite-link`, {})
    setCopied(false)
    link.reload()
  })
  const stopLink = () => run(async () => {
    await api.del(`/projects/${pid}/invite-link`)
    setCopied(false)
    link.reload()
  })
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // 클립보드를 쓸 수 없는 환경이면 입력칸을 선택해 직접 복사하게 한다
      document.getElementById('invite-url')?.select()
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const kick = (m) => run(async () => {
    await api.del(`/projects/${pid}/members/${m.id}`)
    members.reload()
    reloadProject()
  })
  const toggleAi = (value) => run(async () => {
    await api.patch(`/projects/${pid}`, { aiEnabled: value })
    reloadProject()
  })
  const remove = () => run(async () => {
    await api.del(`/projects/${pid}`)
    nav('/projects', { replace: true })
  })

  const percent = Math.min(100, Math.round((usage.usedBytes / usage.quotaBytes) * 100))

  return (
    <>
      <PageHead title="구성원·설정" desc="함께 쓰는 사람과 프로젝트 설정을 관리합니다." />
      <ErrorNote error={problem} />
      {notice && <div className="note" style={{ marginBottom: 16 }}>{notice}</div>}

      <div className="section">
        <div className="box">
          <div className="box-head"><h3>구성원 {members.data?.members.length ?? ''}명</h3></div>
          {members.loading && !members.data && <Loading />}
          <ErrorNote error={members.error} onRetry={members.reload} />
          {members.data && (
            <table className="table">
              <tbody>
                {members.data.members.map((m) => (
                  <tr key={m.id}>
                    <td style={{ width: 52 }}><span className="avatar">{m.name.slice(0, 2)}</span></td>
                    <td><b>{m.name}</b> <span className="faint">@{m.username}</span></td>
                    <td><span className={`tag ${m.role === 'owner' ? 'blue' : ''}`}>{m.role === 'owner' ? '팀장' : '팀원'}</span></td>
                    <td className="right">{owner && m.role !== 'owner' && <button className="btn sm danger" onClick={() => kick(m)}>내보내기</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {owner && (
        <div className="section">
          <div className="box">
            <div className="box-head"><h3>구성원 초대</h3></div>
            <div className="invite">
              <form className="invite-part" onSubmit={invite}>
                <label className="field" style={{ marginTop: 0 }}>
                  <span>아이디로 초대</span>
                  <div className="row">
                    <input className="input" name="inviteUsername" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="초대할 사람의 아이디" autoComplete="off" />
                    <button className="btn primary" disabled={!username.trim()}>초대</button>
                  </div>
                </label>
              </form>

              <div className="invite-part">
                <div className="field" style={{ marginTop: 0 }}>
                  <span>초대 링크로 초대</span>
                  {url ? (
                    <>
                      <div className="row">
                        <input id="invite-url" className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
                        <button className="btn primary" type="button" onClick={copy}>{copied ? '복사했습니다' : '복사'}</button>
                      </div>
                      <div className="row between wrap" style={{ marginTop: 10 }}>
                        <span className="faint small">{fmtDate(link.data.link.expiresAt)}까지 유효 · 링크를 받은 사람이 로그인한 뒤 참여할 수 있습니다</span>
                        <span className="row" style={{ gap: 6 }}>
                          <button className="btn sm" type="button" onClick={makeLink}>새 링크 만들기</button>
                          <button className="btn sm danger" type="button" onClick={stopLink}>링크 끄기</button>
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="row">
                      <button className="btn" type="button" onClick={makeLink}>초대 링크 만들기</button>
                      <span className="faint small">링크는 7일 동안 쓸 수 있습니다</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="section">
        <div className="box">
          <div className="box-head"><h3>AI 점검</h3></div>
          <div style={{ padding: 16 }}>
            <label className="check">
              <input type="checkbox" checked={project.aiEnabled} disabled={!owner} onChange={(e) => toggleAi(e.target.checked)} />
              <div>
                <b>AI 점검 사용</b>
                <div className="muted small">켜면 문서 내용이 외부 AI 서비스로 전송됩니다.{!owner && ' (팀장만 바꿀 수 있습니다)'}</div>
              </div>
            </label>
          </div>
        </div>
      </div>

      <div className="section">
        <div className="box">
          <div className="box-head"><h3>저장 공간</h3><span className="muted small">{fmtSize(usage.usedBytes)} / {fmtSize(usage.quotaBytes)}</span></div>
          <div style={{ padding: 16 }}>
            <div className="bar"><i style={{ width: `${percent}%` }} /></div>
          </div>
        </div>
      </div>

      {owner && (
        <div className="section">
          <div className="box">
            <div className="box-head"><h3>프로젝트 삭제</h3></div>
            <div className="row between" style={{ padding: 16 }}>
              <span className="muted">모든 버전·첨부·의견이 삭제되며 복구할 수 없습니다.</span>
              {confirmDelete ? (
                <span className="row">
                  <button className="btn sm" onClick={() => setConfirmDelete(false)}>취소</button>
                  <button className="btn sm primary" onClick={remove}>정말 삭제</button>
                </span>
              ) : (
                <button className="btn danger" onClick={() => setConfirmDelete(true)}>프로젝트 삭제</button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
