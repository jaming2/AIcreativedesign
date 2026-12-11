import { useState } from 'react'
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'
import Paragraphs from '../components/Paragraphs.jsx'
import { rowLabel, where } from '../lib/compare.js'

export default function Merge() {
  const { base, pid, reloadProject } = useOutletContext()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const a = params.get('a'), b = params.get('b'), orig = params.get('base')
  const qs = `a=${encodeURIComponent(a ?? '')}&b=${encodeURIComponent(b ?? '')}${orig ? `&base=${encodeURIComponent(orig)}` : ''}`
  const cmp = useLoad(() => (a && b ? api.get(`/projects/${pid}/compare?${qs}`) : Promise.resolve(null)), [pid, a, b, orig])

  // { [행 id]: { pick: 'a' | 'b' | 'manual', text } }
  const [sel, setSel] = useState({})
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)

  if (!a || !b) {
    return <div className="empty box">합칠 버전이 정해지지 않았습니다. <Link to={`${base}/compare`} className="btn sm ghost">비교·합치기로</Link></div>
  }
  if (cmp.error) return <ErrorNote error={cmp.error} onRetry={cmp.reload} />
  if (cmp.loading && !cmp.data) return <Loading />

  const r = cmp.data
  if (!r.canMerge) {
    return (
      <>
        <PageHead title="수정본 합치기" />
        <div className="note warn">{r.reason?.message ?? '합칠 수 없는 조합입니다.'}</div>
        <p style={{ marginTop: 16 }}><Link to={`${base}/compare`} className="btn">돌아가기</Link></p>
      </>
    )
  }

  const conflicts = r.rows.filter((x) => x.kind === 'conflict')
  const autos = r.rows.filter((x) => ['a', 'b', 'same'].includes(x.kind))
  const resolved = (row) => sel[row.id] && (sel[row.id].pick !== 'manual' || sel[row.id].text.trim())
  const left = conflicts.filter((row) => !resolved(row)).length

  const pick = (row, p) => setSel((s) => ({ ...s, [row.id]: { pick: p, text: p === 'manual' ? (s[row.id]?.text ?? row.a.join('\n\n')) : '' } }))
  const fill = (row, items) => setSel((s) => ({ ...s, [row.id]: { pick: 'manual', text: items.join('\n\n') } }))

  const save = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const choices = Object.fromEntries(conflicts.map((row) => [row.id, { pick: sel[row.id].pick, ...(sel[row.id].pick === 'manual' ? { text: sel[row.id].text } : {}) }]))
      const res = await api.post(`/projects/${pid}/compare/merge`, { a: r.a, b: r.b, base: r.base, choices })
      reloadProject()
      nav(`${base}/versions/${res.version.label}`)
    } catch (e) {
      setProblem(e)
      setBusy(false)
    }
  }

  return (
    <>
      <div className="crumb"><Link to={`${base}/compare`}>비교·합치기</Link> / 문단 고르기</div>
      <PageHead title="수정본 합치기" desc={`${r.a}와 ${r.b}를 하나로 합칩니다. 서로 다르게 고친 문단만 직접 고르면 됩니다.`} />

      <div className="section">
        <div className="row between">
          <h2>직접 골라야 하는 문단</h2>
          <span className={`tag ${left ? 'warn' : 'ok'}`}>{left ? `남은 문단 ${left}개` : '모두 골랐어요'}</span>
        </div>
        {conflicts.length === 0 && <div className="empty box">직접 고를 문단이 없습니다.</div>}
        {conflicts.map((row) => {
          const s = sel[row.id]
          return (
            <div key={row.id} className="cblock box">
              <div className="box-head"><h3>{where(row)}</h3></div>
              <div className="tri">
                <div><h4>원본 · {r.base}</h4><Paragraphs items={row.base} base={row.base} muted /></div>
                <div><h4>수정본 1 · {r.a}</h4><Paragraphs items={row.a} base={row.base} /></div>
                <div><h4>수정본 2 · {r.b}</h4><Paragraphs items={row.b} base={row.base} /></div>
              </div>
              <div className="choices">
                <span className="small muted" style={{ marginRight: 4 }}>합친 문서에 넣을 내용</span>
                {[['a', '수정본 1'], ['b', '수정본 2'], ...(row.manualAllowed ? [['manual', '직접 쓰기']] : [])].map(([k, label]) => (
                  <button key={k} type="button" className={`pill ${s?.pick === k ? 'on' : ''}`} onClick={() => pick(row, k)}>{label}</button>
                ))}
                {!row.manualAllowed && <span className="small muted">표·그림이 든 문단은 둘 중에서만 고를 수 있습니다.</span>}
              </div>
              {s?.pick === 'manual' && (
                <div className="manual">
                  <textarea className="textarea" rows={3} value={s.text} onChange={(e) => setSel((p) => ({ ...p, [row.id]: { pick: 'manual', text: e.target.value } }))} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <button type="button" className="btn sm" onClick={() => fill(row, row.a)}>수정본 1 내용 넣기</button>
                    <button type="button" className="btn sm" onClick={() => fill(row, row.b)}>수정본 2 내용 넣기</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="section">
        <h2 style={{ marginBottom: 14 }}>자동으로 합쳐지는 문단</h2>
        <div className="box">
          {autos.length === 0 && <div className="empty">자동으로 합쳐지는 문단이 없습니다.</div>}
          {autos.map((row) => (
            <div key={row.id} className="prow">
              <span className="pid" style={{ whiteSpace: 'normal' }}>{where(row)}</span>
              <div><Paragraphs items={row.result} base={row.base} /></div>
              <span className="tag blue" style={{ alignSelf: 'start', justifySelf: 'end', whiteSpace: 'nowrap' }}>{rowLabel(row)}</span>
            </div>
          ))}
        </div>
      </div>

      <ErrorNote error={problem} />
      <div className="sticky-bar">
        <span className="muted">직접 고른 문단 {conflicts.length - left} / {conflicts.length}</span>
        <div className="row">
          <Link to={`${base}/compare`} className="btn">취소</Link>
          <button className="btn primary" disabled={left > 0 || busy} onClick={save}>{busy ? '저장하는 중…' : '합친 버전 저장'}</button>
        </div>
      </div>
    </>
  )
}
