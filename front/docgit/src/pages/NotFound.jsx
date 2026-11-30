import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="notfound">
      <div>
        <b>404</b>
        <p className="muted" style={{ margin: '12px 0 24px' }}>찾는 페이지가 없거나, 열람 권한이 없는 프로젝트입니다.</p>
        <Link to="/projects" className="btn primary">프로젝트로 돌아가기</Link>
      </div>
    </div>
  )
}
