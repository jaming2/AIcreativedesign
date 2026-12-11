import { useState } from 'react'
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'

export default function UploadVersion() {
  const { base, pid, reloadProject } = useOutletContext()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { data, error, loading } = useLoad(() => api.get(`/projects/${pid}/versions`), [pid])
  const [mode, setMode] = useState(params.get('attach') ? 'att' : 'doc')
  const [file, setFile] = useState(null)
  const [parent, setParent] = useState(null) // null = 기본값(가장 최근 버전)
  const [attachTo, setAttachTo] = useState(params.get('attach'))
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const [notice, setNotice] = useState(null)

  if (error) return <ErrorNote error={error} />
  if (loading && !data) return <Loading />

  const versions = data.versions
  const first = versions.length === 0
  const parentLabel = parent ?? versions[0]?.label ?? ''
  const attachLabel = attachTo ?? versions[0]?.label ?? ''
  const accept = mode === 'doc' ? '.hwpx,.txt,.md,.hwp,.docx' : '.pdf,.pptx'

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    setNotice(null)
    try {
      const form = new FormData()
      form.append('file', file)
      if (mode === 'doc') {
        if (!first) form.append('parent', parentLabel)
        if (title.trim()) form.append('title', title.trim())
        const r = await api.upload(`/projects/${pid}/versions`, form)
        reloadProject()
        if (r.duplicated) {
          setNotice({ label: r.version.label })
          setBusy(false)
          return
        }
        nav(`${base}/versions/${r.version.label}`)
      } else {
        await api.upload(`/projects/${pid}/versions/${attachLabel}/attachments`, form)
        nav(`${base}/versions/${attachLabel}`)
      }
    } catch (err) {
      setProblem(err)
      setBusy(false)
    }
  }

  return (
    <>
      <div className="crumb"><Link to={`${base}/versions`}>버전 기록</Link> / 새 버전</div>
      <PageHead title="새 버전 올리기" desc="파일 크기는 20MB 이하입니다." />

      <form className="stack" style={{ maxWidth: 680 }} onSubmit={submit}>
        {!first && (
          <div className="seg">
            <button type="button" className={mode === 'doc' ? 'on' : ''} onClick={() => { setMode('doc'); setFile(null) }}>문서 새 버전</button>
            <button type="button" className={mode === 'att' ? 'on' : ''} onClick={() => { setMode('att'); setFile(null) }}>발표자료·제출본 첨부</button>
          </div>
        )}

        <label className="drop" style={{ display: 'block', cursor: 'pointer' }}>
          <b>{file ? file.name : '파일을 끌어다 놓거나 클릭해서 선택'}</b>
          <span className="muted small">
            {mode === 'doc' ? '.hwpx  .txt  .md  .docx  .hwp(보관만)' : '.pdf  .pptx — 고른 버전에 붙어 보관됩니다'}
          </span>
          <input type="file" accept={accept} hidden onChange={(e) => setFile(e.target.files[0] ?? null)} />
        </label>

        {mode === 'doc' && !first && (
          <label className="field">
            <span>어느 버전에서 이어지나요</span>
            <select className="select" value={parentLabel} onChange={(e) => setParent(e.target.value)}>
              {versions.map((v) => <option key={v.label} value={v.label}>{v.label} · {v.title || v.originalName}</option>)}
            </select>
          </label>
        )}
        {mode === 'doc' && first && <div className="note">프로젝트의 첫 버전(V1)으로 올라갑니다.</div>}
        {mode === 'att' && (
          <label className="field">
            <span>어느 버전의 결과물인가요</span>
            <select className="select" value={attachLabel} onChange={(e) => setAttachTo(e.target.value)}>
              {versions.map((v) => <option key={v.label} value={v.label}>{v.label} · {v.title || v.originalName}</option>)}
            </select>
          </label>
        )}

        {mode === 'doc' && (
          <label className="field">
            <span>설명 (선택)</span>
            <input className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 조사 방법 보강" />
          </label>
        )}

        {file?.name.toLowerCase().endsWith('.hwp') && (
          <div className="note warn">.hwp는 보관만 되고 본문을 읽지 못합니다. 비교·합치기를 하려면 한글에서 .hwpx로 저장해 올려 주세요.</div>
        )}
        {notice && (
          <div className="note">
            이전 버전과 내용이 같아 새 버전을 만들지 않았습니다. <Link to={`${base}/versions/${notice.label}`} style={{ color: 'var(--blue)', fontWeight: 600 }}>{notice.label} 보기</Link>
          </div>
        )}
        <ErrorNote error={problem} />

        <div className="row">
          <button className="btn primary" disabled={!file || busy}>{busy ? '올리는 중…' : '올리기'}</button>
          <Link to={`${base}/versions`} className="btn">취소</Link>
        </div>
      </form>
    </>
  )
}
