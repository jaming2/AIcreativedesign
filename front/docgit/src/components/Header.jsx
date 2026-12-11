import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import Logo from './Logo.jsx'

const PUBLIC = ['/', '/login', '/signup', '/find-password', '/reset-password']

export default function Header() {
  const { pathname } = useLocation()
  const isPublic = PUBLIC.includes(pathname)
  const { user, logout } = useAuth()
  const nav = useNavigate()
  const out = () => { logout(); nav('/') }
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 4)
    f()
    window.addEventListener('scroll', f, { passive: true })
    return () => window.removeEventListener('scroll', f)
  }, [])

  return (
    <header className={`topbar ${scrolled ? 'scrolled' : ''}`}>
      <div className="topbar-inner">
        <Link to={user && !isPublic ? '/projects' : '/'} className="logo">
          <Logo /> docgit
        </Link>
        {user && !isPublic && (
          <nav className="topnav">
            <NavLink to="/projects">프로젝트</NavLink>
            <NavLink to="/guide">사용 안내</NavLink>
          </nav>
        )}
        <div className="topbar-right">
          {!user ? (
            <>
              <Link to="/login" className="btn sm">로그인</Link>
              <Link to="/signup" className="btn sm primary">시작하기</Link>
            </>
          ) : (
            <>
              {isPublic && <Link to="/projects" className="btn sm primary">프로젝트로 이동</Link>}
              <span className="muted small">{user.name}</span>
              <span className="avatar">{user.name.slice(0, 2)}</span>
              <button className="btn sm ghost" onClick={out}>로그아웃</button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
