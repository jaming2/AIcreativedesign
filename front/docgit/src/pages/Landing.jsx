import { useEffect } from 'react'
import { useAuth } from '../auth.jsx'
import { Link } from 'react-router-dom'
import GraphBackdrop from '../components/GraphBackdrop.jsx'
import HeroTree from '../components/HeroTree.jsx'

const formats = [
  ['.hwpx', '○', '○', '○', '○', '합친 결과도 .hwpx로 저장'],
  ['.txt .md', '○', '○', '○', '○', '서식이 없어 가장 안정적'],
  ['.hwp', '○', '읽기만', '×', '파일명', '.hwpx로 저장해 올리기'],
  ['.docx', '○', '○', '×', '○', '공동 편집은 워드 기능 사용'],
  ['.pdf .pptx', '첨부', '×', '×', 'PDF만', '버전에 첨부해 보관'],
]

export default function Landing() {
  const { user } = useAuth()
  useEffect(() => {
    const els = document.querySelectorAll('[data-reveal]')
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } })
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' })
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [])

  return (
    <>
      <section className="hero-wrap">
        <div className="hero">
          <div>
            <h1>
              ‘최종_진짜’ 대신,<br />
              <em>버전</em>으로 문서를 관리하세요
            </h1>
            <p className="lead">
              팀원이 나눠 고친 한글·텍스트 문서를 문단 단위로 비교해 하나로 합칩니다. 누가 무엇을 고쳤는지 이력이 남고, 잘못되면 언제든 되돌릴 수 있습니다.
            </p>
            <div className="actions">
              {user
                ? <Link to="/projects" className="btn primary lg">프로젝트로 이동</Link>
                : <Link to="/signup" className="btn primary lg">시작하기</Link>}
            </div>
          </div>

          <div className="hero-card">
            <div className="titlebar"><span>팀 프로젝트 보고서</span><span>버전 7개</span></div>
            <HeroTree />
          </div>
        </div>
        <GraphBackdrop />
      </section>

      <section className="band" id="features">
        <div className="lwrap">
          <div className="sechead" data-reveal>
            <div className="eyebrow">주요 기능</div>
            <h2>문서 작업에 필요한 것을 한곳에서</h2>
            <p>파일을 버전별로 모으고, 각자 고친 내용을 합치고, 제출 전 점검까지 이어서 합니다.</p>
          </div>
          <div className="cols3">
            <div data-reveal style={{ '--d': '0.00s' }}>
              <span className="no">01</span>
              <h3>문서·자료 보관과 버전 관리</h3>
              <p>문서와 사진, 참고 파일을 프로젝트별로 모으고 변경 이력을 남깁니다. 두 버전을 비교해 각자 고친 내용을 합칩니다.</p>
            </div>
            <div data-reveal style={{ '--d': '0.12s' }}>
              <span className="no">02</span>
              <h3>피드백 관리와 제출 준비</h3>
              <p>받은 의견을 버전과 문단에 남기고 반영 여부를 체크합니다. 파일명·형식·개인정보 형태를 제출 전에 확인합니다.</p>
            </div>
            <div data-reveal style={{ '--d': '0.24s' }}>
              <span className="no">03</span>
              <h3>AI 문서 점검</h3>
              <p>과제 조건 충족, 용어, 구조를 점검해 고칠 곳을 제안합니다. 본문은 자동으로 바뀌지 않고 근거 문단이 함께 표시됩니다.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lwrap">
        <div className="mgrid">
          <div className="sechead" data-reveal style={{ marginBottom: 0 }}>
            <div className="eyebrow">합치기</div>
            <h2>같은 문단을 다르게 고쳐도 안전하게</h2>
            <p>서로 겹치지 않은 수정은 자동으로 반영하고, 서로 다르게 고친 문단만 나란히 보여 드립니다. 어떤 내용을 쓸지는 직접 고릅니다.</p>
          </div>
          <div className="mdemo" data-reveal>
            <div className="mcol">
              <div className="mcard">
                <div className="mhead"><b>V2-A</b><span className="faint">3문단</span></div>
                <p>설문은 10월 1일부터 7일까지 <span className="mk" style={{ '--d': '.7s' }}>온라인으로</span> 진행했으며, 응답자는 42명이다.</p>
              </div>
              <div className="mcard">
                <div className="mhead"><b>V2-B</b><span className="faint">3문단</span></div>
                <p>설문은 10월 1일부터 <span className="mk" style={{ '--d': '1s' }}>10일까지</span> 진행했으며, 응답자는 <span className="mk" style={{ '--d': '1.2s' }}>58명이다.</span></p>
              </div>
            </div>
            <div className="marrow" aria-hidden="true">
              <span className="mtag conflict">충돌</span>
              <svg width="40" height="24" viewBox="0 0 40 24"><path d="M2 12h34M28 4l8 8-8 8" fill="none" stroke="#2457d6" strokeWidth="2" /></svg>
            </div>
            <div className="mcard result">
              <div className="mhead"><b>V3</b><span className="mtag ok">직접 선택</span></div>
              <p>설문은 10월 1일부터 <span className="mk" style={{ '--d': '2.6s' }}>10일까지 온라인으로</span> 진행했으며, 응답자는 <span className="mk" style={{ '--d': '2.9s' }}>58명이다.</span></p>
            </div>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="lwrap">
        <div className="sechead" data-reveal>
          <div className="eyebrow">사용 흐름</div>
          <h2>두 명이 나눠 고친 뒤 합치는 경우</h2>
        </div>
        <ol className="steps">
          <li data-reveal style={{ '--d': '0.00s' }}><div><b>프로젝트를 만들고 팀원을 초대합니다</b><span>초대한 사람만 문서를 열 수 있습니다.</span></div></li>
          <li data-reveal style={{ '--d': '0.06s' }}><div><b>초안을 올리면 V1이 됩니다</b><span>원본 파일과 함께 본문이 문단 목록으로 저장됩니다.</span></div></li>
          <li data-reveal style={{ '--d': '0.12s' }}><div><b>각자 고친 파일을 V2-A, V2-B로 올립니다</b><span>두 버전 모두 V1에서 출발한 버전이어야 합칠 수 있습니다.</span></div></li>
          <li data-reveal style={{ '--d': '0.18s' }}><div><b>문단마다 ‘그대로 / 한쪽만 수정 / 서로 다르게 수정’을 가립니다</b><span>서로 다르게 고친 문단만 나란히 보고 어떤 내용을 쓸지 고릅니다.</span></div></li>
          <li data-reveal style={{ '--d': '0.24s' }}><div><b>새 버전 V3로 저장하고 의견을 받습니다</b><span>제출 전 점검을 돌리고, 발표 PPT·제출 PDF는 V3에 첨부합니다.</span></div></li>
          <li data-reveal style={{ '--d': '0.30s' }}><div><b>결과가 잘못되면 이전 버전으로 되돌립니다</b><span>기록은 지워지지 않고 같은 내용의 새 버전이 만들어집니다.</span></div></li>
        </ol>
        </div>
      </section>

      <section>
        <div className="lwrap">
          <div className="sechead" data-reveal>
            <div className="eyebrow">지원 형식</div>
            <h2>합치기는 .hwpx와 .txt 부터</h2>
            <p>본문을 문단 단위로 읽고 다시 쓸 수 있는 형식에 집중했습니다. 표·그림은 변경 여부만 알려 주고, 전체를 A·B 중에서 고릅니다.</p>
          </div>
          <div className="table-wrap" data-reveal style={{ background: '#fff' }}>
            <table className="table">
              <thead>
                <tr><th>형식</th><th>보관·이력</th><th>비교</th><th>합치기</th><th>제출 점검</th><th>비고</th></tr>
              </thead>
              <tbody>
                {formats.map((r) => (
                  <tr key={r[0]}>
                    <td><b>{r[0]}</b></td>
                    {r.slice(1, 5).map((c, i) => <td key={i}>{c}</td>)}
                    <td className="muted">{r[5]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <footer className="footer">docgit · 인공지능창의설계 과제 · 12263414 전민재</footer>
    </>
  )
}
