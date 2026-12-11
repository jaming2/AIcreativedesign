import PageHead from '../components/PageHead.jsx'

const rows = [
  ['같은 원본에서 갈라진 두 수정본', '문단마다 ‘그대로 / 한쪽만 수정 / 서로 다르게 수정’을 가려 합칩니다.'],
  ['출처가 다른 두 파일', '비교만 할 수 있고 합치지는 않습니다.'],
  ['문장·글자 단위', '자동으로 합치지 않고 바뀐 글자만 강조합니다. 서로 다르게 고친 문단은 직접 쓰거나 한쪽을 골라 정합니다.'],
  ['표·그림', '변경 여부만 알리고 표·그림 전체를 수정본 1·2 중에서 고릅니다.'],
  ['글자 모양', '바뀐 문단은 첫 글자 모양으로 통일될 수 있어 ‘서식 확인 필요’로 표시됩니다.'],
  ['머리말·각주·쪽 여백', '수정본 1의 것을 그대로 씁니다. 각주가 달린 문단을 고쳐 합치면 각주 위치가 문단 끝으로 갈 수 있어 ‘서식 확인 필요’로 표시됩니다.'],
  ['.hwp', '보관만 됩니다(본문을 읽지 못함). 한글에서 .hwpx로 저장해 올리면 비교·합치기를 할 수 있습니다.'],
  ['.docx', '비교는 되지만 합치기는 하지 않습니다. 공동 편집은 워드 기능을 쓰세요.'],
]

export default function Guide() {
  return (
    <div className="page narrow">
      <PageHead title="사용 안내" desc="합치기가 하는 일과 하지 않는 일입니다." />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>대상</th><th>처리</th></tr></thead>
          <tbody>
            {rows.map(([a, b]) => (
              <tr key={a}><td style={{ whiteSpace: 'nowrap' }}><b>{a}</b></td><td>{b}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="note" style={{ marginTop: 20 }}>
        AI는 점검과 제안에만 쓰이며, 합치기 판정과 본문 수정에는 쓰이지 않습니다. AI 제안은 글로만 보이고 파일에는 들어가지 않습니다.
      </div>
    </div>
  )
}
