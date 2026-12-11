import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { api } from '../api.js'
import PageHead from '../components/PageHead.jsx'
import StepTitle from '../components/StepTitle.jsx'
import { ErrorNote, Loading } from '../components/Status.jsx'
import Paragraphs from '../components/Paragraphs.jsx'
import { useLoad } from '../hooks.js'
import { KIND, rowLabel, where } from '../lib/compare.js'
import { latestSiblings } from '../lib/layout.js'

export default function Compare() {
  const { base, pid } = useOutletContext()
  const vers = useLoad(() => api.get(`/projects/${pid}/versions`), [pid])
  const [sel, setSel] = useState({ base: '', a: null, b: null })

  const versions = vers.data?.versions ?? []
  const def = latestSiblings(versions)
  const a = sel.a ?? def?.a ?? versions[1]?.label ?? ''
  const b = sel.b ?? def?.b ?? versions[0]?.label ?? ''
  const qs = `a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}${sel.base ? `&base=${encodeURIComponent(sel.base)}` : ''}`
  const cmp = useLoad(
    () => (a && b && a !== b ? api.get(`/projects/${pid}/compare?${qs}`) : Promise.resolve(null)),
    [pid, a, b, sel.base],
  )

  if (vers.error) return <ErrorNote error={vers.error} onRetry={vers.reload} />
  if (vers.loading && !vers.data) return <Loading />

  const options = versions.map((v) => <option key={v.label} value={v.label}>{v.label} · {v.title || v.originalName}</option>)
  const r = cmp.data
  const pair = r?.mode === 'pair'
  const changed = r ? r.rows.filter((x) => x.kind === 'changed').length : 0

  return (
    <>
      <PageHead title="비교·합치기" desc="두 사람이 각자 고친 파일을 하나로 합칩니다." />

      {versions.length < 2 ? (
        <div className="empty box">
          <p>비교하려면 버전이 두 개 이상 필요합니다.</p>
          <Link to={`${base}/versions/new`} className="btn primary" style={{ marginTop: 16 }}>새 버전 올리기</Link>
        </div>
      ) : (
        <>
          <div className="section">
            <StepTitle n={1} title="합칠 버전 고르기" hint="같은 원본에서 시작해 따로 고친 두 수정본을 고릅니다." />
            <div className="picker">
              <label className="field" style={{ marginTop: 0 }}>
                <span>원본 (둘이 시작한 버전)</span>
                <select className="select" value={sel.base} onChange={(e) => setSel({ ...sel, base: e.target.value })}>
                  <option value="">자동으로 찾기</option>
                  {options}
                </select>
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span>수정본 1</span>
                <select className="select" value={a} onChange={(e) => setSel({ ...sel, a: e.target.value })}>{options}</select>
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span>수정본 2</span>
                <select className="select" value={b} onChange={(e) => setSel({ ...sel, b: e.target.value })}>{options}</select>
              </label>
            </div>
          </div>

          {a === b && <div className="note warn">서로 다른 두 버전을 골라 주세요.</div>}
          <ErrorNote error={cmp.error} onRetry={cmp.reload} />
          {cmp.loading && !cmp.data && a !== b && <Loading text="비교하는 중입니다" />}

          {r && (
            <>
              <div className="section">
                <StepTitle n={2} title="바뀐 내용 확인" hint="문단마다 누가 고쳤는지 확인합니다. 바뀐 단어는 파란색으로 표시됩니다." />
                {pair && <div className="note" style={{ marginBottom: 12 }}>{r.reason?.message}</div>}
                <div className="stats" style={pair ? { gridTemplateColumns: 'repeat(2, 1fr)' } : undefined}>
                  <div><b>{r.summary.keep}</b><span>그대로인 문단</span></div>
                  {pair
                    ? <div className="blue"><b>{changed}</b><span>바뀐 부분</span></div>
                    : <>
                      <div className="blue"><b>{r.summary.auto}</b><span>자동으로 합쳐지는 문단</span></div>
                      <div className="warn"><b>{r.summary.conflict}</b><span>직접 골라야 하는 문단</span></div>
                    </>}
                </div>

                <div className="box" style={{ marginTop: 16 }}>
                  {r.rows.length === 0 && <div className="empty">읽을 수 있는 문단이 없습니다.</div>}
                  {r.rows.map((row) => (
                    <div key={row.id} className={`prow ${row.kind === 'conflict' ? 'conflict' : ''}`}>
                      <span className="pid" style={{ whiteSpace: 'normal' }}>{where(row)}</span>
                      <div>
                        {row.kind === 'keep' && <Paragraphs items={row.base} base={row.base} muted />}
                        {['a', 'b', 'same', 'changed'].includes(row.kind) && <Paragraphs items={row.result} base={row.base} />}
                        {row.kind === 'conflict' && (
                          <>
                            <div><span className="tag blue">수정본 1</span><Paragraphs items={row.a} base={row.base} /></div>
                            <div className="ptxt"><span className="tag blue">수정본 2</span><Paragraphs items={row.b} base={row.base} /></div>
                          </>
                        )}
                      </div>
                      <span className={`tag ${KIND[row.kind][1]}`} style={{ alignSelf: 'start', justifySelf: 'end', whiteSpace: 'nowrap' }}>{rowLabel(row)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="section">
                <StepTitle n={3} title="합치기" />
                <div className="box">
                  <div className="row between box-pad" style={{ padding: 20 }}>
                    <p>
                      {!r.canMerge
                        ? r.reason?.message
                        : r.summary.conflict > 0
                          ? <>서로 다르게 고친 문단이 <b>{r.summary.conflict}개</b> 있습니다. 어떤 내용을 쓸지 직접 골라야 합니다.</>
                          : '겹치는 수정이 없어 바로 합칠 수 있습니다.'}
                    </p>
                    {r.canMerge
                      ? <Link to={`${base}/merge?a=${encodeURIComponent(r.a)}&b=${encodeURIComponent(r.b)}&base=${encodeURIComponent(r.base)}`} className="btn primary">{r.summary.conflict > 0 ? '문단 고르러 가기' : '합치기'}</Link>
                      : <button className="btn primary" disabled>합치기</button>}
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}
