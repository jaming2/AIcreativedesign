import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'
import { fmtDate, fmtSize } from '../lib/format.js'

export default function Files() {
  const { pid, project, reloadProject } = useOutletContext()
  const { user } = useAuth()
  const { data, error, loading, reload } = useLoad(() => api.get(`/projects/${pid}/files`), [pid])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const input = useRef(null)

  const upload = async (list) => {
    setBusy(true)
    setProblem(null)
    // 파일은 하나씩 올린다. 중간에 실패하면 거기서 멈추고 이유를 보여 준다.
    for (const file of list) {
      try {
        const form = new FormData()
        form.append('file', file)
        await api.upload(`/projects/${pid}/files`, form)
      } catch (e) {
        setProblem(new Error(`${file.name}: ${e.message}`))
        break
      }
    }
    setBusy(false)
    if (input.current) input.current.value = ''
    reload()
    reloadProject()
  }

  const run = async (fn) => {
    setProblem(null)
    try { await fn() } catch (e) { setProblem(e) }
  }
  const remove = (f) => run(async () => {
    await api.del(`/projects/${pid}/files/${f.id}`)
    reload()
  })

  return (
    <>
      <PageHead title="자료 보관" desc="파일당 20MB 이하" />
      <label className="drop" style={{ display: 'block', cursor: 'pointer' }}>
        <b>{busy ? '올리는 중…' : '파일을 끌어다 놓거나 클릭해서 올리기'}</b>
        <span className="muted small">사진, PDF, 참고 문서</span>
        <input ref={input} type="file" multiple hidden disabled={busy} onChange={(e) => upload([...e.target.files])} />
      </label>
      <div style={{ marginTop: 16 }}><ErrorNote error={problem} /></div>
      <ErrorNote error={error} onRetry={reload} />

      <div className="section">
        {loading && !data && <Loading />}
        {data && (
          <>
            <div className="row between"><h2>보관 중인 자료 {data.files.length}개</h2></div>
            {data.files.length === 0 ? (
              <div className="empty box">아직 올린 자료가 없습니다.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>이름</th><th>구분</th><th>크기</th><th>올린 사람</th><th>올린 시각</th><th></th></tr></thead>
                  <tbody>
                    {data.files.map((f) => (
                      <tr key={f.id}>
                        <td><b>{f.name}</b></td>
                        <td><span className="tag">{f.category === 'photo' ? '사진' : '참고 파일'}</span></td>
                        <td className="muted">{fmtSize(f.sizeBytes)}</td>
                        <td>{f.createdBy.username}</td>
                        <td className="muted">{fmtDate(f.createdAt)}</td>
                        <td className="right">
                          <span className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                            <button className="btn sm" onClick={() => run(() => api.download(`/projects/${pid}/files/${f.id}/download`, f.name))}>내려받기</button>
                            {(f.createdBy.id === user.id || project.role === 'owner') && <button className="btn sm danger" onClick={() => remove(f)}>삭제</button>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
