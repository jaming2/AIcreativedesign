import { useMemo, useState } from 'react'

// 소개 화면 카드 안의 예시 버전 트리. 위가 최신, 아래가 최초.
const LANE_X = [40, 82]
const ROW = 46
const TOP = 26

const RAW = [
  { id: 'V5', title: 'V4-A와 V4-B 합침', meta: '10월 30일 17:02', lane: 0, parents: ['V4-A', 'V4-B'], now: true },
  { id: 'V4-B', title: '문장 다듬기', meta: '10월 29일 15:31', lane: 1, parents: ['V3'] },
  { id: 'V4-A', title: '표 추가', meta: '10월 28일 19:44', lane: 0, parents: ['V3'] },
  { id: 'V3', title: 'V2-A와 V2-B 합침', meta: '10월 14일 18:22', lane: 0, parents: ['V2-A', 'V2-B'] },
  { id: 'V2-A', title: '조사 방법 보강', meta: '10월 12일 21:08', lane: 0, parents: ['V1'] },
  { id: 'V2-B', title: '설문 기간 정정', meta: '10월 12일 16:45', lane: 1, parents: ['V1'] },
  { id: 'V1', title: '초안', meta: '10월 10일 14:00', lane: 0, parents: [] },
]

// 처음 열 때 한 번 지나가는 빛줄기의 경로(오래된 것 → 최신)
const ROUTES = [
  ['V1', 'V2-A', 'V3', 'V4-A', 'V5'],
  ['V1', 'V2-B', 'V3', 'V4-B', 'V5'],
]

const COMET_START = 2.6
const COMET_DUR = 3.4

const NODES = RAW.map((n, i) => ({ ...n, row: i, x: LANE_X[n.lane], y: TOP + i * ROW }))
const BY_ID = Object.fromEntries(NODES.map((n) => [n.id, n]))
const HEIGHT = TOP * 2 + (NODES.length - 1) * ROW

// 부모(아래) → 자식(위). 갈래 줄은 세로로 곧게 달리고, 갈라지는 곳·합쳐지는 곳 한 칸에서만 꺾는다
const seg = (p, c) => {
  if (p.x === c.x) return `L${c.x} ${c.y}`
  const gap = p.y - c.y
  const bend = (y0, y1, x0, x1) => { const m = (y0 + y1) / 2; return `C${x0} ${m} ${x1} ${m} ${x1} ${y1}` }
  if (gap <= ROW) return bend(p.y, c.y, p.x, c.x)
  if (c.x > p.x) return `${bend(p.y, p.y - ROW, p.x, c.x)}L${c.x} ${c.y}` // 갈라짐
  return `L${p.x} ${c.y + ROW}${bend(c.y + ROW, c.y, p.x, c.x)}` // 합쳐짐
}
const EDGES = NODES.flatMap((c) =>
  c.parents.map((pid) => {
    const p = BY_ID[pid]
    return { from: pid, to: c.id, d: `M${p.x} ${p.y}${seg(p, c)}`, main: p.lane === 0 && c.lane === 0, delay: 0.2 + (NODES.length - 1 - c.row) * 0.14 }
  }),
)

function build() {
  const hit = {}
  const paths = ROUTES.map((ids) => {
    const pts = ids.map((id) => BY_ID[id])
    let d = `M${pts[0].x} ${pts[0].y}`
    const cum = [0]
    for (let i = 1; i < pts.length; i++) {
      d += seg(pts[i - 1], pts[i])
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) * 1.04)
    }
    const total = cum[cum.length - 1]
    ids.forEach((id, i) => {
      const t = COMET_START + (cum[i] / total) * COMET_DUR * 0.92
      hit[id] = Math.min(hit[id] ?? Infinity, t)
    })
    return d
  })
  return { hit, paths }
}

const { hit: HIT, paths: COMET_PATHS } = build()

export default function HeroTree() {
  const [hv, setHv] = useState(null)
  const related = useMemo(() => {
    if (!hv) return null
    const s = new Set([hv])
    EDGES.forEach((e) => { if (e.from === hv) s.add(e.to); if (e.to === hv) s.add(e.from) })
    return s
  }, [hv])

  return (
    <svg
      viewBox={`0 0 440 ${HEIGHT}`} width="100%" preserveAspectRatio="xMinYMid meet" role="img" aria-label="버전 트리 예시"
      className={hv ? 'vt has-hover' : 'vt'}
      style={{ '--cs': `${COMET_START}s`, '--dur': `${COMET_DUR}s`, '--rs': `${COMET_START + COMET_DUR}s` }}
    >
      {EDGES.map((e) => (
        <path
          key={e.from + e.to}
          className={`draw edge ${e.main ? 'main' : ''} ${hv && (e.from === hv || e.to === hv) ? 'rel' : ''}`}
          pathLength="1" d={e.d} fill="none" strokeWidth="2" style={{ '--d': `${e.delay}s`, '--t': '.6s' }}
        />
      ))}
      <g className="flow" aria-hidden="true" fill="none" strokeLinecap="round">
        {COMET_PATHS.map((d) => <path key={d} className="comet" pathLength="1" d={d} />)}
      </g>
      {NODES.map((n) => {
        const filled = n.parents.length > 1 || n.now
        return (
          <g
            key={n.id} tabIndex={0}
            className={`pop vnode ${hv === n.id ? 'on' : ''} ${related && !related.has(n.id) ? 'dim' : ''}`}
            style={{ '--d': `${0.1 + (NODES.length - 1 - n.row) * 0.14}s` }}
            onMouseEnter={() => setHv(n.id)} onMouseLeave={() => setHv(null)}
            onFocus={() => setHv(n.id)} onBlur={() => setHv(null)}
          >
            <rect x="0" y={n.y - ROW / 2} width="440" height={ROW} fill="transparent" />
            {n.now && (
              <>
                <circle className="ring" cx={n.x} cy={n.y} r="6" fill="none" stroke="#2457d6" strokeWidth="2" />
                <circle className="ring r2" cx={n.x} cy={n.y} r="6" fill="none" stroke="#2457d6" strokeWidth="2" />
              </>
            )}
            <circle
              className="dot hit" cx={n.x} cy={n.y} r={filled ? 6 : 5}
              fill={filled ? '#2457d6' : '#fff'} stroke="#2457d6" strokeWidth="2"
              style={{ '--hit': `${HIT[n.id] ?? 99}s`, '--f0': filled ? '#2457d6' : '#fff' }}
            />
            <text x="128" y={n.y + 5} fontSize="14">
              <tspan fontWeight="700" fill="#1f2328">{n.id}</tspan>
              <tspan className="ttl" dx="12">{n.title}</tspan>
            </text>
            <text className="sub" x="128" y={n.y + 21} fontSize="11.5">{n.meta}</text>
          </g>
        )
      })}
    </svg>
  )
}
