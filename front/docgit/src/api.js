// 서버(API) 호출을 한곳에 모은다. 로그인 토큰은 자동으로 붙는다.
const BASE = import.meta.env.VITE_API_URL ?? ''
const TOKEN_KEY = 'docgit.token'
const USER_KEY = 'docgit.user'

export const session = {
  token() {
    try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
  },
  user() {
    try { return this.token() ? JSON.parse(localStorage.getItem(USER_KEY)) : null } catch { return null }
  },
  save({ token, user }) {
    try { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)) } catch { /* 저장 불가 환경 */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY) } catch { /* 저장 불가 환경 */ }
  },
}

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const OFFLINE = '서버에 연결할 수 없습니다. 서버가 켜져 있는지 확인해 주세요.'

async function toError(res) {
  const data = await res.json().catch(() => null)
  if (data?.error?.message) return new ApiError(res.status, data.error.code ?? 'error', data.error.message)
  // 서버가 정해진 형식으로 답하지 않았다 = 서버가 꺼져 있거나 중간(프록시)에서 막힌 경우가 대부분이다
  if ([502, 503, 504].includes(res.status)) return new ApiError(0, 'network', OFFLINE)
  return new ApiError(res.status, 'error', `요청에 실패했습니다. (오류 ${res.status})`)
}

async function request(method, path, { json, form, raw } = {}) {
  const headers = {}
  const token = session.token()
  if (token) headers.authorization = `Bearer ${token}`
  let body
  if (form) body = form
  else if (json !== undefined) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(json)
  }

  let res
  try {
    res = await fetch(`${BASE}/api${path}`, { method, headers, body })
  } catch {
    throw new ApiError(0, 'network', OFFLINE)
  }
  if (!res.ok) {
    const err = await toError(res)
    // 로그인한 상태에서 만료·변조된 토큰이면 로그인 화면으로 보낸다
    if (res.status === 401 && token) window.dispatchEvent(new Event('docgit:unauthorized'))
    throw err
  }
  if (raw) return res
  if (res.status === 204) return null
  return res.json()
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, json) => request('POST', path, { json }),
  patch: (path, json) => request('PATCH', path, { json }),
  del: (path, json) => request('DELETE', path, { json }),
  upload: (path, form) => request('POST', path, { form }),

  // 로그인이 필요한 파일은 링크로 바로 받을 수 없어서, 내려받은 뒤 저장 창을 띄운다
  async download(path, filename) {
    const res = await request('GET', path, { raw: true })
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}
