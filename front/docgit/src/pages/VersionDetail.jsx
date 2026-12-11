import { useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'
import { fmtDate, fmtSize } from '../lib/format.js'

const KIND = { first: '첫 버전', revision: '수정본', merge: '합친 버전', revert: '되돌림' }
const HOW = {
  auto_a: { auto: true, label: `수정본 1 자동` },
  auto_b: { auto: true, label: `수정본 2 자동` },
  same: { auto: true, label: '같은 수정 자동' },
  a: { label: '수정본 1 선택' },
  b: { label: '수정본 2 선택' },
  manual: { label: '직접 입력' },
}
const READ = { done: '완료', empty: '본문 없음', unsupported: '읽을 수 없는 형식 (.hwp는 한글에서 .hwpx로 저장해 올려 주세요)' }

export default function VersionDetail() {
  const { base, pid } = useOutletContext()
  const { vid: label } = useParams()
  const nav = useNavigate()
  const { data, error, loading, reload } = useLoad(() => api.get(`/projects/${pid}/versions/${label}`), [pid, label])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  if (error?.status === 404) {
    return <div className="empty box">‘{label}’ 버전을 찾을 수 없습니다. <Link to={`${base}/versions`} className="btn sm ghost">버전 기록으로</Link></div>
  }
  if (error) return <ErrorNote error={error} onRetry={reload} />
  if (loading && !data) return <Loading />

  const { version: v, paragraphs, merge, feedback } = data

  const revert = async () => {
    setBusy(true)
    setActionError(null)
    try {
      const r = await api.post(`/projects/${pid}/versions/${label}/revert`, {})
      nav(`${base}/versions/${r.version.label}`)
    } catch (e) {
      setActionError(e)
      setBusy(false)
    }
  }
  const save = (fn) => async () => {
    setActionError(null)
    try { await fn() } catch (e) { setActionError(e) }
  }

  const picks = (merge?.log ?? []).filter((l) => l.how !== 'format_check')
  const formats = (merge?.log ?? []).filter((l) => l.how === 'format_check').map((l) => l.para)
  const autoCount = picks.filter((l) => HOW[l.how]?.auto).length
  const chars = paragraphs.reduce((n, p) => n + [...p.text].length, 0)

  return (
    <>
      <div className="crumb"><Link to={`${base}/versions`}>버전 기록</Link> / {v.label}</div>
      <PageHead title={`${v.label} · ${v.title || v.originalName}`} desc={`${v.createdBy?.username} · ${fmtDate(v.createdAt)}`}>
        <button className="btn" onClick={save(() => api.download(`/projects/${pid}/versions/${label}/file`, v.originalName))}>원본 내려받기</button>
        <Link to={`${base}/feedback?v=${v.label}`} className="btn">이 버전에 의견 남기기</Link>
        <button className="btn danger" onClick={() => setConfirm(true)}>이 버전으로 되돌리기</button>
      </PageHead>

      <ErrorNote error={actionError} />
      {confirm && (
        <div className="note warn" style={{ marginBottom: 20 }}>
          <b>{v.label}와 같은 내용의 새 버전을 만듭니다.</b> 기존 버전은 지워지지 않습니다.
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn sm primary" disabled={busy} onClick={revert}>{busy ? '만드는 중…' : '새 버전 만들기'}</button>
            <button className="btn sm" onClick={() => setConfirm(false)}>취소</button>
          </div>
        </div>
      )}

      <div className="section">
        <div className="box">
          <div className="box-head"><h3>정보</h3></div>
          <table className="table">
            <tbody>
              <tr>
                <th style={{ width: 160 }}>이전 버전</th>
                <td>{v.parents.length ? v.parents.map((p) => <Link key={p} to={`${base}/versions/${p}`} className="tag blue" style={{ marginRight: 6 }}>{p}</Link>) : '없음 (첫 버전)'}</td>
              </tr>
              <tr><th>원본 파일</th><td>{v.originalName} <span className="faint">({fmtSize(v.sizeBytes)})</span></td></tr>
              <tr><th>본문 읽기</th><td>{READ[v.extractStatus]}</td></tr>
              <tr><th>종류</th><td>{KIND[v.kind]}</td></tr>
              {merge && (
                <tr>
                  <th>합치기 기록</th>
                  <td>
                    원본 {merge.base} · {merge.a} + {merge.b} · 자동 {autoCount}건, 직접 선택 {picks.length - autoCount}건
                    <div className="muted small">
                      {picks.map((l) => `원본 ${l.baseStart + 1}문단 ${HOW[l.how]?.label ?? l.how}`).join(', ')}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="section">
        <div className="box">
          <div className="box-head">
            <h3>첨부 파일</h3>
            <Link to={`${base}/versions/new?attach=${v.label}`} className="btn sm">첨부 추가</Link>
          </div>
          {v.attachments.length === 0
            ? <div className="empty">이 버전에 붙은 발표 PPT·제출 PDF가 없습니다.</div>
            : (
              <table className="table att"><tbody>
                {v.attachments.map((a) => (
                  <tr key={a.id}>
                    <td><span className="tag blue">{a.ext.toUpperCase()}</span> &nbsp;{a.name}</td>
                    <td className="faint">{fmtSize(a.sizeBytes)}</td>
                    <td className="right"><button className="btn sm" onClick={save(() => api.download(`/projects/${pid}/attachments/${a.id}/download`, a.name))}>내려받기</button></td>
                  </tr>
                ))}
              </tbody></table>
            )}
        </div>
      </div>

      <div className="section">
        <div className="box">
          <div className="box-head"><h3>본문 (문단 {paragraphs.length}개 · {chars}자)</h3></div>
          {paragraphs.length === 0 && <div className="empty">읽을 수 있는 본문이 없습니다.</div>}
          {paragraphs.map((p) => (
            <div key={p.index} className="prow" style={{ gridTemplateColumns: '52px 1fr' }}>
              <span className="pid">{p.index}문단</span>
              <div>
                <p>{p.text}</p>
                {formats.includes(p.index) && <span className="tag warn">서식 확인 필요</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {feedback.total > 0 && (
        <p className="muted small">이 버전에 달린 의견 {feedback.total}개 · <Link to={`${base}/feedback?v=${v.label}`} style={{ color: 'var(--blue)' }}>피드백에서 보기</Link></p>
      )}
    </>
  )
}
