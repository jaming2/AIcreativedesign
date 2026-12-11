import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'

const TONE = { pass: 'ok', fail: 'bad', warn: 'warn' }
const LABEL = { pass: '통과', fail: '문제 있음', warn: '확인 필요' }

const place = (r) => (r.paraIndex ? `${r.paraIndex}문단` : '파일')

function VersionPick({ versions, value, onChange, width }) {
  return (
    <label className="field" style={{ margin: 0, width }}>
      <span>점검할 버전</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {versions.map((v) => <option key={v.label} value={v.label}>{v.label} · {v.title || v.originalName}</option>)}
      </select>
    </label>
  )
}

function Basic({ pid, versions, label, setLabel }) {
  const [rule, setRule] = useState('과제명_학번_이름')
  const [exts, setExts] = useState('hwpx, pdf')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const saved = useLoad(() => api.get(`/projects/${pid}/versions/${label}/checks`), [pid, label])
  const [fresh, setFresh] = useState(null) // 이번에 실행한 결과 { label, items }
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)

  const run = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const allowedExts = exts.split(/[\s,;]+/).map((x) => x.replace(/^\./, '')).filter(Boolean)
      const r = await api.post(`/projects/${pid}/versions/${label}/checks/basic`, { filenameRule: rule.trim() || undefined, allowedExts: allowedExts.length ? allowedExts : undefined, minChars: Number(min) || undefined, maxChars: Number(max) || undefined })
      setFresh({ label, items: r.results })
    } catch (e) {
      setProblem(e)
    }
    setBusy(false)
  }
  const results = fresh?.label === label ? fresh.items : (saved.data?.basic ?? [])

  return (
    <div className="stack">
      <div className="box">
        <div className="box-head"><h3>점검할 내용</h3></div>
        <div style={{ padding: 16 }} className="row wrap">
          <label className="field grow" style={{ margin: 0 }}>
            <span>파일 이름 형식</span>
            <input className="input" value={rule} onChange={(e) => setRule(e.target.value)} placeholder="예: 과제명_학번_이름" />
          </label>
          <label className="field" style={{ margin: 0, width: 200 }}>
            <span>제출할 수 있는 파일 형식</span>
            <input className="input" value={exts} onChange={(e) => setExts(e.target.value)} placeholder="예: hwpx, pdf" />
          </label>
          <label className="field" style={{ margin: 0, width: 110 }}>
            <span>최소 글자 수</span>
            <input className="input" type="number" min="1" value={min} onChange={(e) => setMin(e.target.value)} placeholder="선택" />
          </label>
          <label className="field" style={{ margin: 0, width: 110 }}>
            <span>최대 글자 수</span>
            <input className="input" type="number" min="1" value={max} onChange={(e) => setMax(e.target.value)} placeholder="선택" />
          </label>
          <VersionPick versions={versions} value={label} onChange={setLabel} width={220} />
          <button className="btn primary" style={{ alignSelf: 'flex-end' }} onClick={run} disabled={busy}>{busy ? '점검 중…' : '점검하기'}</button>
        </div>
      </div>
      <ErrorNote error={problem} />
      <ErrorNote error={saved.error} onRetry={saved.reload} />
      {results.length > 0 && (
        <div className="box">
          <div className="box-head"><h3>점검 결과</h3><span className="tag">{label} 기준</span></div>
          <ul className="rlist">
            {results.map((c) => (
              <li key={c.id}>
                <span className="kind">{c.kind}</span>
                <div><p>{c.detail}</p><div className="ev">확인한 곳: {place(c)}</div></div>
                <span className={`tag ${TONE[c.status]}`}>{LABEL[c.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Ai({ pid, versions, label, setLabel, project }) {
  const [cond, setCond] = useState('')
  const saved = useLoad(() => api.get(`/projects/${pid}/versions/${label}/checks`), [pid, label])
  const [fresh, setFresh] = useState(null) // { label, items } 또는 { label, skipped }
  const [reviews, setReviews] = useState({})
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)

  const run = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await api.post(`/projects/${pid}/versions/${label}/checks/ai`, { condition: cond.trim() })
      setFresh(r.status === 'skipped' ? { label, skipped: r.message } : { label, items: r.results })
    } catch (e) {
      setProblem(e)
    }
    setBusy(false)
  }
  const review = async (id, value) => {
    setProblem(null)
    try {
      await api.patch(`/projects/${pid}/checks/${id}`, { review: value })
      setReviews((m) => ({ ...m, [id]: value }))
    } catch (e) {
      setProblem(e)
    }
  }
  const items = fresh?.label === label && fresh.items ? fresh.items : (saved.data?.ai ?? [])

  if (!project.aiEnabled) {
    return <div className="note warn">이 프로젝트는 외부 AI 사용이 꺼져 있습니다. 구성원·설정에서 켤 수 있습니다.</div>
  }

  return (
    <div className="stack">
      <div className="box">
        <div className="box-head"><h3>과제 조건 붙여 넣기</h3></div>
        <div style={{ padding: 16 }}>
          <textarea className="textarea" rows={4} maxLength={2000} value={cond} onChange={(e) => setCond(e.target.value)} placeholder="교수님이 공지한 과제 조건을 붙여 넣으세요. 예: 조사 방법과 한계를 서술할 것, A4 5쪽 이내" />
          <div className="row between wrap" style={{ marginTop: 10 }}>
            <VersionPick versions={versions} value={label} onChange={setLabel} width={260} />
            <div className="row">
              <span className="faint small">{cond.length} / 2,000자</span>
              <button className="btn primary" disabled={!cond.trim() || busy} onClick={run}>{busy ? '점검 중…' : 'AI로 점검하기'}</button>
            </div>
          </div>
        </div>
      </div>
      <div className="note">문서 본문과 과제 조건이 외부 AI(Google Gemini 또는 Claude)로 전송됩니다. 주민등록번호·전화번호 형태의 글자는 가려서 보냅니다. 무료 등급 키는 보낸 내용이 AI 제공사의 서비스 개선에 쓰일 수 있습니다.</div>
      <ErrorNote error={problem} />
      {fresh?.label === label && fresh.skipped && <div className="note warn">{fresh.skipped} 기본 점검 결과만 확인해 주세요.</div>}

      {items.length > 0 && (
        <div className="box">
          <div className="box-head"><h3>AI가 찾은 내용 {items.length}건</h3><span className="muted small">내용이 맞는지 확인해 주세요</span></div>
          <ul className="rlist">
            {items.map((c) => {
              const r = reviews[c.id] ?? c.review
              return (
                <li key={c.id}>
                  <span className="kind">{c.kind}</span>
                  <div><p>{c.detail}</p><div className="ev">근거: {place(c)}</div></div>
                  <div className="row" style={{ gap: 6 }}>
                    {r === 'unreviewed' ? (
                      <>
                        <button className="btn sm" onClick={() => review(c.id, 'confirmed')}>맞음</button>
                        <button className="btn sm" onClick={() => review(c.id, 'rejected')}>틀림</button>
                      </>
                    ) : (
                      <span className={`tag ${r === 'confirmed' ? 'ok' : ''}`}>{r === 'confirmed' ? '맞음' : '틀림'}</span>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

function Convert({ pid, base, versions, label, setLabel }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const [done, setDone] = useState(null)

  const run = async () => {
    setBusy(true)
    setProblem(null)
    setDone(null)
    try {
      const r = await api.post(`/projects/${pid}/versions/${label}/convert`, { format: 'pdf' })
      setDone({ label, name: r.attachment.name })
    } catch (e) {
      setProblem(e)
    }
    setBusy(false)
  }

  return (
    <div className="stack">
      <div className="box">
        <div className="box-head"><h3>PDF로 변환</h3></div>
        <div style={{ padding: 16 }} className="row wrap">
          <div className="grow"><VersionPick versions={versions} value={label} onChange={setLabel} /></div>
          <button className="btn primary" style={{ alignSelf: 'flex-end' }} onClick={run} disabled={busy}>{busy ? '변환 중…' : 'PDF로 변환'}</button>
        </div>
      </div>
      <div className="note warn">.txt, .md만 변환할 수 있습니다. .hwpx는 한글에서 PDF로 저장한 뒤 해당 버전에 첨부해 주세요.</div>
      <ErrorNote error={problem} />
      {done && (
        <div className="note">
          {done.name} 파일을 만들어 {done.label}에 첨부했습니다. <Link to={`${base}/versions/${done.label}`} style={{ color: 'var(--blue)', fontWeight: 600 }}>{done.label}에서 내려받기</Link>
        </div>
      )}
    </div>
  )
}

export default function Check() {
  const { pid, base, project } = useOutletContext()
  const vers = useLoad(() => api.get(`/projects/${pid}/versions`), [pid])
  const [tab, setTab] = useState('code')
  const [picked, setPicked] = useState(null)

  if (vers.error) return <ErrorNote error={vers.error} onRetry={vers.reload} />
  if (vers.loading && !vers.data) return <Loading />
  const versions = vers.data.versions
  const label = versions.some((v) => v.label === picked) ? picked : versions[0]?.label

  return (
    <>
      <PageHead title="제출 점검" desc="제출하기 전에 파일 이름, 개인정보, 과제 조건을 확인합니다." />
      {versions.length === 0 ? (
        <div className="empty box">점검하려면 먼저 문서를 올려 주세요.</div>
      ) : (
        <>
          <div className="tabs">
            <button className={tab === 'code' ? 'on' : ''} onClick={() => setTab('code')}>기본 점검</button>
            <button className={tab === 'ai' ? 'on' : ''} onClick={() => setTab('ai')}>AI 점검</button>
            <button className={tab === 'conv' ? 'on' : ''} onClick={() => setTab('conv')}>PDF 변환</button>
          </div>
          {tab === 'code' && <Basic pid={pid} versions={versions} label={label} setLabel={setPicked} />}
          {tab === 'ai' && <Ai pid={pid} versions={versions} label={label} setLabel={setPicked} project={project} />}
          {tab === 'conv' && <Convert pid={pid} base={base} versions={versions} label={label} setLabel={setPicked} />}
        </>
      )}
    </>
  )
}
