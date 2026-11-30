import JSZip from 'jszip'

// 시험용 서버를 임의 포트로 띄우고, 요청을 보내는 작은 도구
export async function startServer() {
  const { createApp } = await import('../src/app.js')
  const { migrate } = await import('../src/migrate.js')
  await migrate(() => {})
  const server = createApp().listen(0)
  await new Promise((r) => server.once('listening', r))
  const base = `http://127.0.0.1:${server.address().port}`

  async function request(method, path, { token, json, files, fields } = {}) {
    const headers = {}
    if (token) headers.authorization = `Bearer ${token}`
    let body
    if (files || fields) {
      body = new FormData()
      for (const [k, v] of Object.entries(fields ?? {})) body.append(k, v)
      for (const [k, f] of Object.entries(files ?? {})) body.append(k, new Blob([f.data], { type: f.type ?? 'application/octet-stream' }), f.name)
    } else if (json !== undefined) {
      headers['content-type'] = 'application/json'
      body = JSON.stringify(json)
    }
    const res = await fetch(base + path, { method, headers, body })
    const buf = Buffer.from(await res.arrayBuffer())
    let data = null
    if ((res.headers.get('content-type') ?? '').includes('json')) data = JSON.parse(buf.toString('utf8'))
    return { status: res.status, body: data, raw: buf, headers: res.headers }
  }

  const close = async () => {
    await new Promise((r) => server.close(r))
    const { pool } = await import('../src/db.js')
    await pool.end()
  }
  return { request, close }
}

let counter = 0
export async function signup(api, name = 'user') {
  counter++
  const username = `user${counter}_${Date.now() % 1000000}` // 아이디는 영문·숫자·밑줄만 쓸 수 있다
  const r = await api.request('POST', '/api/auth/signup', { json: { name, username, email: `${username}@example.com`, password: 'password123' } })
  if (r.status !== 201) throw new Error('signup failed: ' + JSON.stringify(r.body))
  return { token: r.body.token, user: r.body.user, username, email: `${username}@example.com` }
}

// 한글 hwpx 와 같은 구조(zip 안의 Contents/section0.xml)로 만든 시험용 파일
const NS = 'xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph"'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const para = (text, id) =>
  `<hp:p id="${id}" paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:t>${esc(text)}</hp:t></hp:run><hp:linesegarray><hp:lineseg textpos="0" vertpos="0"/></hp:linesegarray></hp:p>`

/** items: 문자열(일반 문단) | { table: '셀 글자' } | { empty: true } */
export async function makeHwpx(items) {
  let id = 1
  const body = items
    .map((it) => {
      if (typeof it === 'string') return para(it, id++)
      if (it.empty) return `<hp:p id="${id++}" paraPrIDRef="0"><hp:run charPrIDRef="0"/></hp:p>`
      return `<hp:p id="${id++}" paraPrIDRef="0"><hp:run charPrIDRef="0"><hp:tbl><hp:tr><hp:tc><hp:subList>${para(it.table, 900 + id)}</hp:subList></hp:tc></hp:tr></hp:tbl></hp:run></hp:p>`
    })
    .join('')
  // 첫 문단에는 쪽 설정(secPr)이 들어 있다 (실제 한글 파일과 같은 모양)
  const first = body.replace('<hp:run charPrIDRef="0">', '<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL"><hp:pagePr landscape="WIDELY" width="59528"/></hp:secPr>')
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><hs:sec ${NS}>${first}</hs:sec>`
  const zip = new JSZip()
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' })
  zip.file('Contents/header.xml', '<hh:head xmlns:hh="x"/>')
  zip.file('Contents/section0.xml', xml)
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

export async function sectionXml(buf) {
  const zip = await JSZip.loadAsync(buf)
  return zip.file('Contents/section0.xml').async('string')
}
