export default function StepTitle({ n, title, hint }) {
  return (
    <div className="stephead">
      <span className="stepno">{n}</span>
      <div>
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
    </div>
  )
}
