import { Link } from 'react-router-dom'
import { fmtDate } from '../lib/format.js'

const ROW = 76
const X = (lane) => 24 + lane * 22
const Y = (i) => i * ROW + ROW / 2

// 버전 트리: 줄(lane)과 이전 버전(parents)으로 선을 긋는다. items 는 layoutVersions 를 거친 배열(최신이 먼저).
export default function VersionGraph({ items, base }) {
  const index = Object.fromEntries(items.map((v, i) => [v.label, i]))
  const lanes = Object.fromEntries(items.map((v) => [v.label, v.lane]))
  const isMerge = (v) => v.parents.length === 2
  const width = 48 + Math.max(0, ...items.map((v) => v.lane)) * 22

  const edges = items.flatMap((v, i) =>
    v.parents.filter((p) => p in index).map((p) => {
      const j = index[p]
      const x1 = X(v.lane), y1 = Y(i), x2 = X(lanes[p]), y2 = Y(j)
      const d = x1 === x2
        ? `M${x1} ${y1}V${y2}`
        : `M${x1} ${y1}C${x1} ${y1 + 30} ${x2} ${y2 - 30} ${x2} ${y2}`
      return <path key={v.label + p} d={d} stroke={lanes[p] || v.lane ? '#8aa5e6' : '#2457d6'} strokeWidth="2" fill="none" />
    }),
  )

  return (
    <div className="vtree box">
      <svg width={width} height={items.length * ROW}>
        {edges}
        {items.map((v, i) => (
          <circle key={v.label} cx={X(v.lane)} cy={Y(i)} r={isMerge(v) ? 6 : 5} fill={isMerge(v) ? '#2457d6' : '#fff'} stroke="#2457d6" strokeWidth="2" />
        ))}
      </svg>
      {items.map((v) => (
        <Link key={v.label} to={`${base}/versions/${v.label}`} className="vrow" style={{ paddingLeft: width }}>
          <span className="vid">{v.label}</span>
          <div className="vmain">
            <div className="vtitle">{v.title || v.originalName}</div>
            <div className="vmeta">
              <span>{v.createdBy?.username}</span>
              <span>{fmtDate(v.createdAt)}</span>
              <span>{v.originalName}</span>
              {v.parents.length === 1 && <span>{v.parents[0]}에서 이어짐</span>}
              {v.parents.length === 2 && <span>{v.parents.join(' + ')} 합침</span>}
            </div>
          </div>
          <div className="vatt">
            {v.attachments.map((a) => (
              <span key={a.id} className="tag blue">{a.ext.toUpperCase()}</span>
            ))}
          </div>
          {isMerge(v) && <span className="tag">합친 버전</span>}
          {v.kind === 'revert' && <span className="tag">되돌림</span>}
        </Link>
      ))}
    </div>
  )
}
