// 히어로 아래를 가로지르는 커밋 그래프 띠. 정점은 격자에 맞추지 않고 제각각의 간격으로 둔다.
const W = 1440
const CY = 112
const LANE_H = 32

// 본줄(lane 0)의 커밋 x 좌표
const TRUNK = [24, 118, 252, 340, 458, 560, 690, 790, 902, 1010, 1110, 1215, 1320, 1416]

// lane: 줄(0이 본줄, 음수는 위, 양수는 아래) / from·to: 갈라져 나온 커밋, 합쳐지는 커밋 / xs: 이 갈래의 커밋 x
const BRANCHES = [
  { id: 'a', lane: -1, from: 't1', xs: [214, 330], to: 't4' },
  { id: 'b', lane: 1, from: 't2', xs: [372, 462], to: 't5' },
  { id: 'c', lane: -1, from: 't5', xs: [668, 770, 846], to: 't9' },
  { id: 'd', lane: -2, from: 'c0', xs: [748], to: 'c2' },
  { id: 'e', lane: 1, from: 't7', xs: [872, 1030], to: 't10' },
  { id: 'g', lane: 2, from: 'e0', xs: [940], to: 'e1' },
  { id: 'f', lane: -1, from: 't10', xs: [1246, 1340], to: 't13' },
]

function build() {
  const at = new Map()
  const nodes = []
  const edges = []
  const put = (id, lane, x) => {
    const n = { id, lane, x, y: CY + lane * LANE_H }
    at.set(id, n)
    nodes.push(n)
    return n
  }
  TRUNK.forEach((x, i) => put(`t${i}`, 0, x))
  for (let i = 1; i < TRUNK.length; i++) edges.push({ a: at.get(`t${i - 1}`), b: at.get(`t${i}`), trunk: true })
  const hubs = new Set()
  BRANCHES.forEach(({ id, lane, from, xs, to }) => {
    const pts = xs.map((x, i) => put(`${id}${i}`, lane, x))
    edges.push({ a: at.get(from), b: pts[0] })
    for (let i = 1; i < pts.length; i++) edges.push({ a: pts[i - 1], b: pts[i] })
    edges.push({ a: pts[pts.length - 1], b: at.get(to) })
    hubs.add(to)
  })
  return { nodes, edges, hubs }
}

const curve = (a, b) => {
  if (a.lane === b.lane) return `M${a.x} ${a.y}L${b.x} ${b.y}`
  const m = (a.x + b.x) / 2
  return `M${a.x} ${a.y}C${m} ${a.y} ${m} ${b.y} ${b.x} ${b.y}`
}

const G = build()

export default function GraphBackdrop() {
  return (
    <div className="gstrip" aria-hidden="true">
      <svg viewBox={`0 ${CY - 80} ${W} 160`} preserveAspectRatio="xMidYMid slice">
        <g fill="none" strokeWidth="2">
          {G.edges.map((e, i) => (
            <path
              key={i} d={curve(e.a, e.b)} pathLength="1" className={`gl ${e.trunk ? 'trunk' : ''}`}
              style={{ '--d': `${(Math.max(e.a.x, e.b.x) / W) * 2 + (e.trunk ? 0 : 0.15)}s` }}
            />
          ))}
        </g>
        {G.nodes.map((n) => (
          <circle
            key={n.id} cx={n.x} cy={n.y} r={G.hubs.has(n.id) ? 5 : 4}
            className={`gn ${G.hubs.has(n.id) ? 'hub' : ''}`}
            style={{ '--d': `${(n.x / W) * 2 + 0.3}s` }}
          />
        ))}
      </svg>
    </div>
  )
}
