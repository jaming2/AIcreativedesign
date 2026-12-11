import { useEffect, useRef, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'
import { fmtDate, paraRange } from '../lib/format.js'

const TONE = { open: 'warn', done: 'ok', dismissed: '' }
const LABEL = { open: '미반영', done: '반영 완료', dismissed: '반영 안 함' }

// 문단 글 안에서 의견이 달린 부분을 찾아 표시할 조각으로 나눈다
function pieces(text, para, items) {
  const found = items
    .filter((f) => f.quote && f.paraFrom === para && f.paraTo === para && text.includes(f.quote))
    .map((f) => ({ f, at: text.indexOf(f.quote) }))
    .sort((a, b) => a.at - b.at)
  const out = []
  let pos = 0
  for (const { f, at } of found) {
    if (at < pos) continue
    if (at > pos) out.push({ text: text.slice(pos, at) })
    out.push({ text: f.quote, id: f.id })
    pos = at + f.quote.length
  }
  if (pos < text.length) out.push({ text: text.slice(pos) })
  return out
}

// 긴 의견은 4줄까지만 보여 주고 "더 보기"로 펼친다 (글자 수 제한이 없어서 카드가 끝없이 길어지는 것을 막는다)
function Body({ text }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 280 || text.split(/\r?\n/).length > 5
  return (
    <>
      <p style={{ whiteSpace: 'pre-wrap' }} className={long && !open ? 'clamp4' : undefined}>{text}</p>
      {long && <button type="button" className="btn sm ghost" style={{ padding: 0, height: 'auto', marginTop: 4 }} onClick={() => setOpen(!open)}>{open ? '접기' : '더 보기'}</button>}
    </>
  )
}

export default function Feedback() {
  const { pid, reloadProject } = useOutletContext()
  const [params] = useSearchParams()
  const vers = useLoad(() => api.get(`/projects/${pid}/versions`), [pid])
  const fb = useLoad(() => api.get(`/projects/${pid}/feedback`), [pid])

  const [picked, setPicked] = useState(params.get('v'))
  const versions = vers.data?.versions ?? []
  const version = versions.some((v) => v.label === picked) ? picked : (versions[0]?.label ?? null)
  const detail = useLoad(() => (version ? api.get(`/projects/${pid}/versions/${version}`) : Promise.resolve(null)), [pid, version])

  const [scope, setScope] = useState('this')
  const [filter, setFilter] = useState('all')
  const [draft, setDraft] = useState(null) // { quote, paraFrom, paraTo }
  const [float, setFloat] = useState(null) // 드래그한 곳 위에 뜨는 "의견 달기" 버튼
  const [text, setText] = useState('')
  const [active, setActive] = useState(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const [doneIn, setDoneIn] = useState({}) // 의견별 '반영한 버전' 선택값
  const docRef = useRef(null)
  const floatRef = useRef(null)

  // 다른 곳을 누르면 떠 있는 버튼을 닫는다
  useEffect(() => {
    const close = (e) => { if (!floatRef.current?.contains(e.target)) setFloat(null) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  if (vers.error) return <ErrorNote error={vers.error} onRetry={vers.reload} />
  if (vers.loading && !vers.data) return <Loading />
  if (versions.length === 0) {
    return (
      <>
        <PageHead title="피드백" />
        <div className="empty box">의견을 남기려면 먼저 문서를 올려 주세요.</div>
      </>
    )
  }

  const all = fb.data?.feedback ?? []
  const here = all.filter((f) => f.version === version)
  const open = all.filter((f) => f.state === 'open').length
  const shown = (scope === 'this' ? here : all).filter((f) => filter === 'all' || f.state === filter)
  const paras = detail.data?.paragraphs ?? []
  const ver = versions.find((v) => v.label === version)

  const changeVersion = (v) => { setPicked(v); setDraft(null); setFloat(null); setActive(null) }

  const onSelect = () => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed) return
    const quote = sel.toString().trim()
    if (!quote) return
    const rowOf = (n) => (n?.nodeType === 3 ? n.parentElement : n)?.closest?.('[data-para]')
    const a = rowOf(sel.anchorNode), b = rowOf(sel.focusNode)
    if (!a || !b || !docRef.current?.contains(a) || !docRef.current.contains(b)) return
    const na = Number(a.dataset.para), nb = Number(b.dataset.para)
    const r = sel.getRangeAt(0).getBoundingClientRect()
    const box = docRef.current.getBoundingClientRect()
    const x = Math.min(Math.max(r.left + r.width / 2 - box.left, 56), box.width - 56)
    setFloat({ x, y: r.top - box.top, quote, paraFrom: Math.min(na, nb), paraTo: Math.max(na, nb) })
  }

  const startDraft = (d) => {
    setDraft(d)
    setFloat(null)
    setText('')
    setProblem(null)
    window.getSelection()?.removeAllRanges()
  }

  const refresh = () => { fb.reload(); reloadProject() }

  const add = async (e) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    try {
      await api.post(`/projects/${pid}/versions/${version}/feedback`, {
        ...(draft.paraFrom != null ? { paraFrom: draft.paraFrom, paraTo: draft.paraTo } : {}),
        quote: draft.quote ?? '',
        body: text.trim(),
      })
      setDraft(null)
      setText('')
      refresh()
    } catch (err) {
      setProblem(err)
    }
    setBusy(false)
  }

  // 어느 버전에서 반영했는지 고른다. 처음 값은 가장 최근 버전
  const doneVersion = (f) => doneIn[f.id] ?? versions[0].label

  const setState = async (f, state) => {
    setProblem(null)
    try {
      await api.patch(`/projects/${pid}/feedback/${f.id}`, { state, ...(state === 'done' ? { doneInVersion: doneVersion(f) } : {}) })
      refresh()
    } catch (err) {
      setProblem(err)
    }
  }

  const pickMark = (id) => {
    setActive(id)
    setScope('this')
    document.getElementById(`fb-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <>
      <PageHead title="피드백" desc="버전을 고르고, 의견을 달 부분을 드래그해 보세요." />

      <div className="fbgrid">
        <div className="box doc" ref={docRef} onMouseUp={onSelect} onTouchEnd={() => setTimeout(onSelect, 50)}>
          <div className="box-head">
            <label className="vpick">
              <span>버전</span>
              <select className="select" value={version} onChange={(e) => changeVersion(e.target.value)}>
                {versions.map((v) => <option key={v.label} value={v.label}>{v.label} · {v.title || v.originalName}</option>)}
              </select>
            </label>
            <span className="muted small">{ver?.originalName} · 문단 {paras.length}개</span>
          </div>
          {detail.loading && !detail.data && <Loading />}
          {detail.data && paras.length === 0 && <div className="empty">이 버전은 본문을 읽을 수 없어 의견을 달 수 없습니다. (.hwp는 한글에서 .hwpx로 저장해 올려 주세요)</div>}
          {paras.map((p) => (
            <div key={p.index} className="docrow" data-para={p.index}>
              <span className="ln">{p.index}</span>
              <p className="tx">
                {pieces(p.text, p.index, here).map((s, k) => s.id
                  ? <mark key={k} className={`fbmark ${active === s.id ? 'on' : ''}`} onClick={() => pickMark(s.id)}>{s.text}</mark>
                  : <span key={k}>{s.text}</span>)}
              </p>
            </div>
          ))}
          {float && (
            <div ref={floatRef} className="float" style={{ left: float.x, top: float.y }}>
              <button className="btn sm primary" onClick={() => startDraft(float)}>의견 달기</button>
            </div>
          )}
        </div>

        <div className="fbside">
          {draft ? (
            <form className="box" onSubmit={add}>
              <div className="box-head"><h3>{paraRange(draft.paraFrom, draft.paraTo)}에 의견 남기기</h3></div>
              <div style={{ padding: 16 }}>
                {draft.quote && <blockquote className="quote">{draft.quote}</blockquote>}
                <textarea className="textarea" rows={4} autoFocus required value={text} onChange={(e) => setText(e.target.value)} placeholder="의견을 입력하세요" />
                <ErrorNote error={problem} />
                <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn sm" onClick={() => setDraft(null)}>취소</button>
                  <button className="btn primary sm" disabled={!text.trim() || busy}>{busy ? '등록 중…' : '의견 등록'}</button>
                </div>
              </div>
            </form>
          ) : (
            <div className="box">
              <div className="row between" style={{ padding: 16 }}>
                <span className="muted">문서 전체에 대한 의견이 있나요?</span>
                <button className="btn sm" onClick={() => startDraft({ paraFrom: null, paraTo: null, quote: '' })}>전체 의견 쓰기</button>
              </div>
            </div>
          )}

          <div className="fbhead">
            <h2>의견 {shown.length}개{open > 0 && <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}> · 미반영 {open}</span>}</h2>
            <div className="seg">
              <button className={scope === 'this' ? 'on' : ''} onClick={() => setScope('this')}>이 버전</button>
              <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>모든 버전</button>
            </div>
          </div>
          <div className="seg" style={{ marginBottom: 12 }}>
            {[['all', '전체'], ['open', '미반영'], ['done', '반영 완료'], ['dismissed', '반영 안 함']].map(([k, label]) => (
              <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{label}</button>
            ))}
          </div>

          {!draft && <ErrorNote error={problem} />}
          <ErrorNote error={fb.error} onRetry={fb.reload} />
          <div className="box">
            {fb.data && shown.length === 0 && <div className="empty">{scope === 'this' ? '이 버전에는 아직 의견이 없습니다.' : '해당하는 의견이 없습니다.'}</div>}
            {shown.map((f) => (
              <div
                key={f.id} id={`fb-${f.id}`} className={`fbi ${f.state !== 'open' ? 'done' : ''} ${active === f.id ? 'on' : ''}`}
                onMouseEnter={() => setActive(f.id)} onMouseLeave={() => setActive(null)}
              >
                <div className="where">
                  <span className={`tag ${TONE[f.state]}`}>{LABEL[f.state]}{f.doneInVersion ? ` · ${f.doneInVersion}에 반영` : ''}</span>
                  {scope === 'all' && <span className="tag blue">{f.version}</span>}
                  <span className="tag">{paraRange(f.paraFrom, f.paraTo)}</span>
                </div>
                {f.quote && <blockquote className="quote">{f.quote}</blockquote>}
                <Body text={f.body} />
                <div className="fbmeta">
                  <span className="faint small">{f.createdBy.username} · {fmtDate(f.createdAt)}</span>
                  {f.state === 'open' ? (
                    <span className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <select className="select" aria-label="반영한 버전" title="반영한 버전" style={{ width: 90 }} value={doneVersion(f)} onChange={(e) => setDoneIn((m) => ({ ...m, [f.id]: e.target.value }))}>
                        {versions.map((v) => <option key={v.label} value={v.label}>{v.label}</option>)}
                      </select>
                      <button className="btn sm" onClick={() => setState(f, 'dismissed')}>반영 안 함</button>
                      <button className="btn sm primary" onClick={() => setState(f, 'done')}>반영 완료</button>
                    </span>
                  ) : (
                    <button className="btn sm ghost" onClick={() => setState(f, 'open')}>다시 미반영으로</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
