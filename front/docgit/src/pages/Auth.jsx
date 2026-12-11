import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { ErrorNote } from '../components/Status.jsx'

function AuthShell({ title, desc, children, foot }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <h1>{title}</h1>
        {desc && <p className="muted">{desc}</p>}
        {children}
        <p className="auth-foot">{foot}</p>
      </div>
    </div>
  )
}

// 제출 중 상태와 오류를 함께 다루는 작은 도우미
function useSubmit(fn) {
  const [state, setState] = useState({ busy: false, error: null })
  const run = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: null })
    try {
      await fn(new FormData(e.currentTarget))
      setState({ busy: false, error: null })
    } catch (error) {
      setState({ busy: false, error })
    }
  }
  return [state, run]
}

export function Login() {
  const nav = useNavigate()
  const { user, login } = useAuth()
  const location = useLocation()
  const from = location.state?.from ?? '/projects'
  const [{ busy, error }, submit] = useSubmit(async (f) => {
    await login(f.get('username').trim(), f.get('password'))
    nav(from, { replace: true })
  })
  if (user) return <Navigate to={from} replace />
  return (
    <AuthShell title="로그인" foot={<>계정이 없나요? <Link to="/signup" state={location.state}>가입하기</Link></>}>
      <form onSubmit={submit}>
        <label className="field"><span>아이디</span><input className="input" name="username" required autoComplete="username" /></label>
        <label className="field"><span>비밀번호</span><input className="input" name="password" type="password" required autoComplete="current-password" /></label>
        <div className="auth-foot" style={{ textAlign: 'right', marginTop: 12 }}><Link to="/find-password">비밀번호 찾기</Link></div>
        {error && <div style={{ marginTop: 12 }}><ErrorNote error={error} /></div>}
        <button className="btn primary lg" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
      </form>
    </AuthShell>
  )
}

export function Signup() {
  const nav = useNavigate()
  const { user, signup } = useAuth()
  const location = useLocation()
  const from = location.state?.from ?? '/projects' // 초대 링크로 들어왔다면 가입한 뒤 그 링크로 돌아간다
  const [{ busy, error }, submit] = useSubmit(async (f) => {
    await signup({ name: f.get('name').trim(), username: f.get('username').trim(), email: f.get('email').trim(), password: f.get('password') })
    nav(from, { replace: true })
  })
  if (user) return <Navigate to={from} replace />
  return (
    <AuthShell title="가입하기" foot={<>이미 계정이 있나요? <Link to="/login" state={location.state}>로그인</Link></>}>
      <form onSubmit={submit}>
        <label className="field"><span>이름</span><input className="input" name="name" required maxLength={30} /></label>
        <label className="field">
          <span>아이디</span>
          <input className="input" name="username" required minLength={4} maxLength={20} pattern="[A-Za-z0-9_]{4,20}" placeholder="영문, 숫자 4~20자" autoComplete="username" />
        </label>
        <label className="field">
          <span>이메일</span>
          <input className="input" name="email" type="email" required placeholder="name@example.com" autoComplete="email" />
        </label>
        <label className="field">
          <span>비밀번호</span>
          <input className="input" name="password" type="password" required minLength={8} maxLength={72} placeholder="8자 이상" autoComplete="new-password" />
        </label>
        {error && <div style={{ marginTop: 12 }}><ErrorNote error={error} /></div>}
        <button className="btn primary lg" disabled={busy}>{busy ? '가입 중…' : '가입하기'}</button>
      </form>
    </AuthShell>
  )
}

// 재설정 링크(/reset-password?token=...)로 들어와 새 비밀번호를 정한다
export function ResetPassword() {
  const [params] = useSearchParams()
  const [done, setDone] = useState(false)
  const [{ busy, error }, submit] = useSubmit(async (f) => {
    await api.post('/auth/reset', { token: params.get('token') ?? '', password: f.get('password') })
    setDone(true)
  })
  return (
    <AuthShell title="새 비밀번호 정하기" foot={<Link to="/login">로그인으로 가기</Link>}>
      {done ? <div className="note">비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요.</div> : (
        <form onSubmit={submit}>
          <label className="field"><span>새 비밀번호</span><input className="input" name="password" type="password" required minLength={8} maxLength={72} placeholder="8자 이상" autoComplete="new-password" /></label>
          {error && <div style={{ marginTop: 12 }}><ErrorNote error={error} /></div>}
          <button className="btn primary lg" disabled={busy}>{busy ? '바꾸는 중…' : '비밀번호 바꾸기'}</button>
        </form>
      )}
    </AuthShell>
  )
}

export function FindPassword() {
  const [sent, setSent] = useState(false)
  const [{ busy, error }, submit] = useSubmit(async (f) => {
    await api.post('/auth/forgot', { username: f.get('username').trim(), email: f.get('email').trim() })
    setSent(true)
  })
  return (
    <AuthShell title="비밀번호 찾기" desc="가입한 아이디와 이메일을 입력해 주세요." foot={<Link to="/login">로그인으로 돌아가기</Link>}>
      <form onSubmit={submit}>
        <label className="field"><span>아이디</span><input className="input" name="username" required /></label>
        <label className="field"><span>이메일</span><input className="input" name="email" type="email" required /></label>
        {sent && <div className="note" style={{ marginTop: 16 }}>입력한 정보가 맞다면 재설정 링크를 만들었습니다. 이 버전은 메일 발송이 연결되지 않아, 링크는 서버 실행 창에 표시됩니다.</div>}
        {error && <div style={{ marginTop: 12 }}><ErrorNote error={error} /></div>}
        <button className="btn primary lg" disabled={busy}>{busy ? '보내는 중…' : '재설정 안내 받기'}</button>
      </form>
    </AuthShell>
  )
}
