import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { api, session } from './api.js'

const Ctx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => session.user())
  const [manual, setManual] = useState(false) // 내가 직접 로그아웃했는가 (만료로 풀린 것과 구분)

  const expire = useCallback(() => {
    session.clear()
    setUser(null)
    setManual(false)
  }, [])
  const logout = useCallback(() => {
    session.clear()
    setUser(null)
    setManual(true)
  }, [])

  // 서버가 "로그인이 만료됐다"고 하면 자동으로 로그아웃한다
  useEffect(() => {
    window.addEventListener('docgit:unauthorized', expire)
    return () => window.removeEventListener('docgit:unauthorized', expire)
  }, [expire])

  const start = (r) => {
    session.save(r)
    setUser(r.user)
    setManual(false)
  }
  const login = async (username, password) => start(await api.post('/auth/login', { username, password }))
  const signup = async (body) => start(await api.post('/auth/signup', body))

  return <Ctx.Provider value={{ user, login, signup, logout, manual }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(Ctx)

export function RequireAuth() {
  const { user, manual } = useAuth()
  const loc = useLocation()
  // 직접 로그아웃하면 홈으로, 로그인이 만료됐거나 처음부터 로그인하지 않았으면 로그인 화면으로
  if (!user) return manual ? <Navigate to="/" replace /> : <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <Outlet />
}
