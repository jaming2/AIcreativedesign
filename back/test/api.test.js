import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import './setup.js'
import { makeHwpx, signup, startServer } from './helpers.js'

let api
let config
before(async () => {
  api = await startServer()
  ;({ config } = await import('../src/config.js'))
})
after(() => api.close())

const txt = (...paras) => ({ data: Buffer.from(paras.join('\n\n'), 'utf8'), name: 'report.txt', type: 'text/plain' })
const bearer = (u) => ({ token: u.token })

describe('인증', () => {
  test('상태 확인', async () => {
    const r = await api.request('GET', '/api/health')
    assert.equal(r.status, 200)
  })

  test('가입 → 로그인 → 내 정보 / 잘못된 입력은 막는다', async () => {
    const u = await signup(api, '홍길동')
    assert.ok(u.token)
    const me = await api.request('GET', '/api/me', bearer(u))
    assert.equal(me.body.user.username, u.username)
    assert.equal((await api.request('GET', '/api/me')).status, 401)
    assert.equal((await api.request('GET', '/api/me', { token: 'garbage' })).status, 401)

    const ok = await api.request('POST', '/api/auth/login', { json: { username: u.username.toUpperCase(), password: 'password123' } })
    assert.equal(ok.status, 200, '아이디는 대소문자를 구분하지 않는다')
    const bad = await api.request('POST', '/api/auth/login', { json: { username: u.username, password: 'wrong-password' } })
    assert.equal(bad.status, 401)
    assert.equal(bad.body.error.code, 'unauthorized')

    const dup = await api.request('POST', '/api/auth/signup', { json: { name: 'x', username: u.username, email: 'other@example.com', password: 'password123' } })
    assert.equal(dup.status, 409)
    const short = await api.request('POST', '/api/auth/signup', { json: { name: 'x', username: 'ab', email: 'a@b.com', password: '1234' } })
    assert.equal(short.status, 400)
    assert.equal(short.body.error.code, 'validation')
  })

  test('비밀번호 찾기: 아이디가 없어도 같은 응답, 링크로 재설정', async () => {
    const u = await signup(api, '재설정')
    const none = await api.request('POST', '/api/auth/forgot', { json: { username: 'nobody_here', email: 'nobody@example.com' } })
    assert.equal(none.status, 202)

    const logs = []
    const orig = console.log
    console.log = (...a) => logs.push(a.join(' '))
    const real = await api.request('POST', '/api/auth/forgot', { json: { username: u.username, email: u.email } })
    console.log = orig
    assert.equal(real.status, 202)
    const token = /token=([0-9a-f]+)/.exec(logs.join('\n'))?.[1]
    assert.ok(token, '재설정 링크가 만들어져야 한다')

    const reset = await api.request('POST', '/api/auth/reset', { json: { token, password: 'new-password-1' } })
    assert.equal(reset.status, 200)
    assert.equal((await api.request('POST', '/api/auth/reset', { json: { token, password: 'new-password-2' } })).status, 400, '한 번 쓴 링크는 다시 쓸 수 없다')
    const login = await api.request('POST', '/api/auth/login', { json: { username: u.username, password: 'new-password-1' } })
    assert.equal(login.status, 200)
  })
})

describe('프로젝트와 구성원', () => {
  test('만들기·목록·권한', async () => {
    const owner = await signup(api, '팀장')
    const member = await signup(api, '팀원')
    const outsider = await signup(api, '외부인')

    const created = await api.request('POST', '/api/projects', { ...bearer(owner), json: { name: '팀 프로젝트 보고서' } })
    assert.equal(created.status, 201)
    const pid = created.body.project.id
    assert.equal(created.body.project.role, 'owner')
    assert.equal(created.body.project.memberCount, 1, '만들 때는 팀장 혼자')

    assert.equal((await api.request('GET', `/api/projects/${pid}`, bearer(outsider))).status, 404, '구성원이 아니면 프로젝트가 있는지도 알려 주지 않는다')
    assert.equal((await api.request('GET', `/api/projects/${pid}/versions`, bearer(outsider))).status, 404)
    assert.equal((await api.request('GET', `/api/projects/${pid}`, { token: undefined })).status, 401)
    assert.equal((await api.request('GET', '/api/projects/not-a-uuid', bearer(owner))).status, 404)

    const added = await api.request('POST', `/api/projects/${pid}/members`, { ...bearer(owner), json: { username: member.username } })
    assert.equal(added.status, 201)
    assert.equal((await api.request('GET', '/api/projects', bearer(member))).body.projects[0].role, 'member')

    assert.equal((await api.request('PATCH', `/api/projects/${pid}`, { ...bearer(member), json: { name: '바꾸기' } })).status, 403)
    const patched = await api.request('PATCH', `/api/projects/${pid}`, { ...bearer(owner), json: { name: '새 이름', aiEnabled: false } })
    assert.equal(patched.body.project.name, '새 이름')
    assert.equal(patched.body.project.aiEnabled, false)
  })

  test('아이디로 초대: 바로 구성원이 되고, 없는 아이디·중복·권한은 막는다', async () => {
    const owner = await signup(api, '팀장')
    const member = await signup(api, '팀원')
    const other = await signup(api, '다른이')
    const pid = (await api.request('POST', '/api/projects', { ...bearer(owner), json: { name: '아이디 초대' } })).body.project.id
    const url = `/api/projects/${pid}/members`

    const ok = await api.request('POST', url, { ...bearer(owner), json: { username: `@${member.username.toUpperCase()}` } })
    assert.equal(ok.status, 201, '@ 를 붙이거나 대소문자가 달라도 찾는다')
    assert.equal(ok.body.member.username, member.username)

    const none = await api.request('POST', url, { ...bearer(owner), json: { username: 'nobody_here_1' } })
    assert.equal(none.status, 404)
    assert.match(none.body.error.message, /가입한 사람이 없습니다/)
    assert.equal((await api.request('POST', url, { ...bearer(owner), json: { username: member.username } })).status, 409, '이미 구성원')
    assert.equal((await api.request('POST', url, { ...bearer(owner), json: { username: '' } })).status, 400)
    assert.equal((await api.request('POST', url, { ...bearer(member), json: { username: other.username } })).status, 403, '팀원은 초대할 수 없다')

    const list = await api.request('GET', url, bearer(member))
    assert.equal(list.body.members.length, 2)
    assert.ok(!('invitations' in list.body), '이메일 초대 목록은 없다')

    assert.equal((await api.request('DELETE', `${url}/${owner.user.id}`, bearer(owner))).status, 403, '팀장은 내보낼 수 없다')
    assert.equal((await api.request('DELETE', `${url}/${member.user.id}`, bearer(member))).status, 403, '팀원은 내보낼 수 없다')
    assert.equal((await api.request('DELETE', `${url}/${member.user.id}`, bearer(owner))).status, 204)
    assert.equal((await api.request('GET', `/api/projects/${pid}`, bearer(member))).status, 404)
  })

  test('초대 링크: 만들기 → 로그인한 사람이 참여 / 만료·끄기·새로 만들기·권한', async () => {
    const owner = await signup(api, '팀장')
    const guest = await signup(api, '손님')
    const guest2 = await signup(api, '손님2')
    const pid = (await api.request('POST', '/api/projects', { ...bearer(owner), json: { name: '링크 초대' } })).body.project.id
    const link = `/api/projects/${pid}/invite-link`

    assert.equal((await api.request('GET', link, bearer(owner))).body.link, null, '처음에는 링크가 없다')
    assert.equal((await api.request('POST', link, bearer(guest))).status, 404, '구성원이 아니면 링크를 만들 수 없다')

    const made = await api.request('POST', link, bearer(owner))
    assert.equal(made.status, 201)
    const token = made.body.link.token
    assert.ok(token.length >= 30, '추측할 수 없는 긴 값')
    const days = (new Date(made.body.link.expiresAt) - Date.now()) / 86400000
    assert.ok(days > 6.9 && days <= 7, '7일 유효')

    // 링크로 참여한 팀원은 링크를 만들거나 볼 수 없다
    assert.equal((await api.request('POST', `/api/invites/${token}/accept`, bearer(guest))).status, 200)
    assert.equal((await api.request('GET', link, bearer(guest))).status, 403)
    assert.equal((await api.request('POST', link, bearer(guest))).status, 403)

    // 로그인하지 않으면 링크를 쓸 수 없다
    assert.equal((await api.request('GET', `/api/invites/${token}`)).status, 401)

    // 참여 전에는 프로젝트 이름과 인원만 보여 주고, 이미 구성원이면 알려 준다
    const preview = await api.request('GET', `/api/invites/${token}`, bearer(guest2))
    assert.equal(preview.body.project.name, '링크 초대')
    assert.equal(preview.body.project.memberCount, 2)
    assert.equal(preview.body.alreadyMember, false)
    assert.equal(preview.body.projectId, null, '참여하기 전에는 프로젝트 ID 를 알려 주지 않는다')
    assert.equal((await api.request('GET', `/api/invites/${token}`, bearer(guest))).body.alreadyMember, true)

    const joined = await api.request('POST', `/api/invites/${token}/accept`, bearer(guest2))
    assert.equal(joined.body.projectId, pid)
    assert.equal((await api.request('GET', `/api/projects/${pid}`, bearer(guest2))).status, 200)
    assert.equal((await api.request('POST', `/api/invites/${token}/accept`, bearer(guest2))).status, 200, '두 번 눌러도 문제없다')
    assert.equal((await api.request('GET', `/api/projects/${pid}/members`, bearer(owner))).body.members.length, 3)

    // 새 링크를 만들면 이전 링크는 못 쓴다
    const again = await api.request('POST', link, bearer(owner))
    assert.notEqual(again.body.link.token, token)
    const stranger = await signup(api, '낯선이')
    const old = await api.request('POST', `/api/invites/${token}/accept`, bearer(stranger))
    assert.equal(old.status, 404)
    assert.match(old.body.error.message, /유효하지 않거나 만료/)

    // 만료된 링크
    const { query } = await import('../src/db.js')
    await query("UPDATE invite_links SET expires_at = now() - interval '1 minute' WHERE project_id = $1", [pid])
    assert.equal((await api.request('POST', `/api/invites/${again.body.link.token}/accept`, bearer(stranger))).status, 404)
    assert.equal((await api.request('GET', link, bearer(owner))).body.link, null, '만료된 링크는 없는 것으로 본다')

    // 끄기
    const third = await api.request('POST', link, bearer(owner))
    assert.equal((await api.request('DELETE', link, bearer(owner))).status, 204)
    assert.equal((await api.request('POST', `/api/invites/${third.body.link.token}/accept`, bearer(stranger))).status, 404)
    assert.equal((await api.request('GET', `/api/projects/${pid}`, bearer(stranger))).status, 404, '링크로 참여하지 못한 사람은 여전히 볼 수 없다')
  })

  test('프로젝트를 지우면 초대 링크도 함께 사라진다', async () => {
    const owner = await signup(api, '팀장')
    const pid = (await api.request('POST', '/api/projects', { ...bearer(owner), json: { name: '삭제 시험' } })).body.project.id
    const token = (await api.request('POST', `/api/projects/${pid}/invite-link`, bearer(owner))).body.link.token
    await api.request('DELETE', `/api/projects/${pid}`, bearer(owner))
    assert.equal((await api.request('GET', `/api/invites/${token}`, bearer(owner))).status, 404)
  })
})

describe('버전 기록·비교·합치기', () => {
  let owner, pid
  const up = (name, extra = {}) => api.request('POST', `/api/projects/${pid}/versions`, extra)

  before(async () => {
    owner = await signup(api, '작성자')
    pid = (await api.request('POST', '/api/projects', { ...bearer(owner), json: { name: '합치기 시험' } })).body.project.id
  })

  const V = (label) => `/api/projects/${pid}/versions/${label}`
  const upload = (file, parent, title) => api.request('POST', `/api/projects/${pid}/versions`, { ...bearer(owner), files: { file }, fields: { ...(parent ? { parent } : {}), ...(title ? { title } : {}) } })

  test('첫 버전·이전 버전 규칙·이름 붙이기·같은 내용 판단', async () => {
    const base = ['본 보고서는 조사 결과를 정리한 것이다.', '조사 대상은 2학년 학생이다.', '설문은 10월 1일부터 7일까지 진행했으며, 응답자는 42명이다.', '파일 관리가 가장 큰 불편이었다.', '따라서 도구가 필요하다.']
    const v1 = await upload(txt(...base), null, '초안')
    assert.equal(v1.status, 201)
    assert.equal(v1.body.version.label, 'V1')
    assert.equal(v1.body.version.kind, 'first')
    assert.deepEqual(v1.body.version.parents, [])

    const second = await upload(txt('다른 내용'), null)
    assert.equal(second.status, 400, '첫 버전은 프로젝트가 비어 있을 때만 만들 수 있다')
    assert.equal(second.body.error.code, 'parent_required')

    const same = await upload(txt(...base), 'V1')
    assert.equal(same.status, 200)
    assert.equal(same.body.duplicated, true, '이전 버전과 내용이 같으면 새 버전을 만들지 않는다')
    assert.equal(same.body.version.label, 'V1')

    const a = await upload(txt(base[0], '조사 대상은 2학년 학생이며, 표본은 학과별로 추출했다.', '설문은 10월 1일부터 7일까지 온라인으로 진행했으며, 응답자는 42명이다.', base[3], base[4]), 'V1', '조사 방법 보강')
    assert.equal(a.body.version.label, 'V2')
    const b = await upload({ ...txt(base[0], base[1], '설문은 10월 1일부터 10일까지 진행했으며, 응답자는 58명이다.', base[3], '따라서 도구가 꼭 필요하다.'), name: '보고서_수정본.txt' }, 'V1', '기간 정정')
    assert.equal(b.body.version.label, 'V2-B', '같은 번호가 생기면 -B')
    assert.equal(b.body.version.originalName, '보고서_수정본.txt', '한글 파일명이 깨지지 않는다')

    const list = await api.request('GET', `/api/projects/${pid}/versions`, bearer(owner))
    assert.deepEqual(list.body.versions.map((v) => v.label).sort(), ['V1', 'V2-A', 'V2-B'], '먼저 있던 V2 는 V2-A 로 바뀐다')
    assert.deepEqual(list.body.versions.find((v) => v.label === 'V2-A').parents, ['V1'])

    assert.equal((await upload({ data: Buffer.from('x'), name: 'a.exe' }, 'V1')).status, 400)
    assert.equal((await upload({ data: Buffer.from('x'), name: 'slides.pptx' }, 'V1')).status, 400, '.pptx 는 첨부로만')
    assert.equal((await upload(txt('x'), 'V99')).status, 404)
    assert.equal((await api.request('POST', `/api/projects/${pid}/versions`, bearer(owner))).status, 400, '파일이 없으면 막는다')
  })

  test('비교: 같은 버전에서 갈라진 두 버전 → 문단별 판정', async () => {
    const r = await api.request('GET', `/api/projects/${pid}/compare?a=V2-A&b=V2-B`, bearer(owner))
    assert.equal(r.status, 200)
    assert.equal(r.body.mode, 'three_way')
    assert.equal(r.body.base, 'V1', '기준 버전은 자동으로 찾는다')
    assert.equal(r.body.canMerge, true)
    assert.deepEqual(r.body.summary, { keep: 2, auto: 2, conflict: 1 })
    assert.deepEqual(r.body.rows.map((x) => x.kind), ['keep', 'a', 'conflict', 'keep', 'b'])
    const conflict = r.body.rows.find((x) => x.kind === 'conflict')
    assert.equal(conflict.baseStart, 3, '화면에는 3문단으로 보인다')
    assert.equal(conflict.a.length, 1)
    assert.equal(conflict.b.length, 1)
    assert.equal(conflict.manualAllowed, true)

    // 같은 두 버전은 몇 번을 비교해도 결과가 같다
    const again = await api.request('GET', `/api/projects/${pid}/compare?a=V2-A&b=V2-B`, bearer(owner))
    assert.deepEqual(again.body, r.body)

    assert.equal((await api.request('GET', `/api/projects/${pid}/compare?a=V2-A&b=V2-A`, bearer(owner))).status, 400)
  })

  test('합치기: 충돌이 남으면 저장 불가 → 직접 입력으로 풀면 V3 로 저장', async () => {
    const url = `/api/projects/${pid}/compare/merge`
    const none = await api.request('POST', url, { ...bearer(owner), json: { a: 'V2-A', b: 'V2-B' } })
    assert.equal(none.status, 400)
    assert.equal(none.body.error.code, 'unresolved_conflicts')

    const empty = await api.request('POST', url, { ...bearer(owner), json: { a: 'V2-A', b: 'V2-B', choices: { 2: { pick: 'manual', text: '  ' } } } })
    assert.equal(empty.status, 400)

    const done = await api.request('POST', url, {
      ...bearer(owner),
      json: { a: 'V2-A', b: 'V2-B', choices: { 2: { pick: 'manual', text: '설문은 10월 1일부터 10일까지 온라인으로 진행했으며, 응답자는 58명이다.' } } },
    })
    assert.equal(done.status, 201)
    assert.equal(done.body.version.label, 'V3')
    assert.equal(done.body.version.kind, 'merge')
    assert.deepEqual(done.body.version.parents, ['V2-A', 'V2-B'])
    assert.deepEqual(done.body.log.map((l) => l.how), ['auto_a', 'manual', 'auto_b'], '합치기 기록이 남는다')

    const detail = await api.request('GET', V('V3'), bearer(owner))
    assert.deepEqual(detail.body.paragraphs.map((p) => p.text), [
      '본 보고서는 조사 결과를 정리한 것이다.',
      '조사 대상은 2학년 학생이며, 표본은 학과별로 추출했다.',
      '설문은 10월 1일부터 10일까지 온라인으로 진행했으며, 응답자는 58명이다.',
      '파일 관리가 가장 큰 불편이었다.',
      '따라서 도구가 꼭 필요하다.',
    ])
    assert.deepEqual(detail.body.merge, { base: 'V1', a: 'V2-A', b: 'V2-B', log: done.body.log })
    const file = await api.request('GET', `${V('V3')}/file`, bearer(owner))
    assert.equal(file.status, 200)
    assert.ok(file.raw.toString('utf8').includes('58명'))
    assert.match(file.headers.get('content-disposition'), /^attachment/)
    // 파일은 서버 디스크가 아니라 DB 에 남는다 (재배포해도 사라지지 않게)
    const { query } = await import('../src/db.js')
    const stored = await query('SELECT count(*) AS n FROM stored_files s JOIN versions v ON v.storage_key = s.key WHERE v.project_id = $1', [pid])
    assert.ok(stored.rows[0].n >= 4)

    // 비교 대상이 갈라진 버전이 아니면 비교만 된다
    const pair = await api.request('GET', `/api/projects/${pid}/compare?a=V1&b=V3`, bearer(owner))
    assert.equal(pair.body.mode, 'pair')
    assert.equal(pair.body.canMerge, false)
    const noMerge = await api.request('POST', `/api/projects/${pid}/compare/merge`, { ...bearer(owner), json: { a: 'V1', b: 'V3' } })
    assert.equal(noMerge.status, 400)
  })

  test('되돌리기: 기존 버전을 지우지 않고 같은 내용의 새 버전이 생긴다', async () => {
    const r = await api.request('POST', `${V('V2-A')}/revert`, bearer(owner))
    assert.equal(r.status, 201)
    assert.equal(r.body.version.label, 'V4')
    assert.equal(r.body.version.kind, 'revert')
    assert.deepEqual(r.body.version.parents, ['V3'], '지금까지의 마지막 버전에서 이어진다')
    const v4 = await api.request('GET', V('V4'), bearer(owner))
    const v2a = await api.request('GET', V('V2-A'), bearer(owner))
    assert.deepEqual(v4.body.paragraphs, v2a.body.paragraphs)
    assert.equal((await api.request('GET', V('V3'), bearer(owner))).status, 200, 'V3 는 그대로 남아 있다')
  })

  test('첨부(PPT·PDF)와 PDF 변환', async () => {
    const pdf = { data: Buffer.from('%PDF-1.4 test'), name: '제출본.pdf', type: 'application/pdf' }
    const att = await api.request('POST', `${V('V3')}/attachments`, { ...bearer(owner), files: { file: pdf } })
    assert.equal(att.status, 201)
    assert.equal(att.body.attachment.name, '제출본.pdf')
    assert.equal((await api.request('POST', `${V('V3')}/attachments`, { ...bearer(owner), files: { file: txt('x') } })).status, 400)

    const detail = await api.request('GET', V('V3'), bearer(owner))
    assert.equal(detail.body.version.attachments.length, 1)
    const dl = await api.request('GET', `/api/projects/${pid}/attachments/${att.body.attachment.id}/download`, bearer(owner))
    assert.equal(dl.status, 200)
    assert.equal(dl.raw.toString(), '%PDF-1.4 test')

    // txt 는 서버에서 PDF 로 변환해 첨부로 저장
    const conv = await api.request('POST', `${V('V3')}/convert`, { ...bearer(owner), json: { format: 'pdf' } })
    assert.equal(conv.status, 201)
    assert.equal(conv.body.attachment.name, 'report_합침.pdf')
    const made = await api.request('GET', `/api/projects/${pid}/attachments/${conv.body.attachment.id}/download`, bearer(owner))
    assert.equal(made.raw.subarray(0, 5).toString(), '%PDF-')
  })

  test('저장 공간 한도를 넘으면 새 파일을 받지 않는다', async () => {
    const before = config.projectQuotaMb
    config.projectQuotaMb = 0.0001 // 약 100바이트
    const r = await upload(txt('용량이 가득 찬 뒤에 올리는 파일입니다.'.repeat(20)), 'V4')
    config.projectQuotaMb = before
    assert.equal(r.status, 413)
    assert.equal(r.body.error.code, 'quota_exceeded')
  })

  test('20MB 가 넘는 파일은 받지 않는다', async () => {
    const r = await upload({ data: Buffer.alloc(config.maxFileMb * 1024 * 1024 + 1024, 97), name: 'big.txt' }, 'V4')
    assert.equal(r.status, 413)
  })
})

describe('.hwpx 합치기', () => {
  test('표·빈 줄이 든 한글 문서를 문단 단위로 합친다', async () => {
    const u = await signup(api, 'hwpx')
    const pid = (await api.request('POST', '/api/projects', { ...bearer(u), json: { name: '한글 문서' } })).body.project.id
    const send = (buf, parent) => api.request('POST', `/api/projects/${pid}/versions`, { ...bearer(u), files: { file: { data: buf, name: 'report.hwpx' } }, fields: parent ? { parent } : {} })

    const base = ['제목', '첫 문단입니다.', { empty: true }, '둘째 문단입니다.', { table: '표 안의 글' }, '마지막 문단입니다.']
    const v1 = await send(await makeHwpx(base))
    assert.equal(v1.status, 201)
    const detail = await api.request('GET', `/api/projects/${pid}/versions/V1`, bearer(u))
    assert.deepEqual(detail.body.paragraphs.map((p) => [p.kind, p.text]), [['text', '제목'], ['text', '첫 문단입니다.'], ['text', '둘째 문단입니다.'], ['table', '표 안의 글'], ['text', '마지막 문단입니다.']])

    const a = await send(await makeHwpx(['제목', '첫 문단입니다. (A가 고침)', { empty: true }, '둘째 문단입니다.', { table: '표 안의 글' }, '마지막 문단입니다.']), 'V1')
    const b = await send(await makeHwpx(['제목', '첫 문단입니다.', { empty: true }, '둘째 문단입니다. (B가 고침)', { table: '표 안의 글' }, '마지막 문단입니다.', '새로 넣은 문단']), 'V1')
    assert.equal(a.body.version.label, 'V2', '올릴 때는 V2 였다가')
    assert.equal(b.body.version.label, 'V2-B', '같은 번호가 생기면 먼저 있던 것은 V2-A 로 바뀐다')

    const cmp = await api.request('GET', `/api/projects/${pid}/compare?a=V2-A&b=V2-B`, bearer(u))
    assert.deepEqual(cmp.body.summary, { keep: 3, auto: 3, conflict: 0 })
    assert.equal(cmp.body.canMerge, true)

    const merged = await api.request('POST', `/api/projects/${pid}/compare/merge`, { ...bearer(u), json: { a: 'V2-A', b: 'V2-B' } })
    assert.equal(merged.status, 201)
    assert.equal(merged.body.version.ext, 'hwpx')
    const v3 = await api.request('GET', `/api/projects/${pid}/versions/V3`, bearer(u))
    assert.deepEqual(v3.body.paragraphs.map((p) => p.text), ['제목', '첫 문단입니다. (A가 고침)', '둘째 문단입니다. (B가 고침)', '표 안의 글', '마지막 문단입니다.', '새로 넣은 문단'])

    // 합친 파일을 받아 다시 올려도 읽힌다 (한글에서 열 수 있는 구조가 유지됨)
    const file = await api.request('GET', `/api/projects/${pid}/versions/V3/file`, bearer(u))
    const again = await send(file.raw, 'V3')
    assert.equal(again.status, 200, '내용이 같으니 새 버전이 생기지 않는다')
    const xml = file.raw.toString('latin1')
    assert.ok(xml.startsWith('PK'), 'zip 파일')

    // .hwpx 는 서버에서 PDF 로 바꾸지 않는다
    const conv = await api.request('POST', `/api/projects/${pid}/versions/V3/convert`, { ...bearer(u), json: {} })
    assert.equal(conv.status, 400)
    assert.equal(conv.body.error.code, 'unsupported_conversion')

    // 손상된 파일은 거절한다
    const broken = await api.request('POST', `/api/projects/${pid}/versions`, { ...bearer(u), files: { file: { data: Buffer.from('not a zip'), name: 'broken.hwpx' } }, fields: { parent: 'V3' } })
    assert.equal(broken.status, 400)
    assert.equal(broken.body.error.code, 'unreadable_file')
  })

  test('.hwp 는 보관·이력만 되고 합치기는 안 된다', async () => {
    const u = await signup(api, 'hwp')
    const pid = (await api.request('POST', '/api/projects', { ...bearer(u), json: { name: 'hwp' } })).body.project.id
    const r = await api.request('POST', `/api/projects/${pid}/versions`, { ...bearer(u), files: { file: { data: Buffer.from('HWP Document File'), name: '옛문서.hwp' } } })
    assert.equal(r.status, 201)
    assert.equal(r.body.version.extractStatus, 'unsupported')
    const v2 = await api.request('POST', `/api/projects/${pid}/versions`, { ...bearer(u), files: { file: { data: Buffer.from('HWP Document File 2'), name: '옛문서2.hwp' } }, fields: { parent: 'V1' } })
    const cmp = await api.request('GET', `/api/projects/${pid}/compare?a=V1&b=${v2.body.version.label}`, bearer(u))
    assert.equal(cmp.status, 400)
    assert.equal(cmp.body.error.code, 'not_readable')
  })
})

describe('피드백·자료 보관·점검', () => {
  let owner, member, outsider, pid

  before(async () => {
    owner = await signup(api, '팀장2')
    member = await signup(api, '팀원2')
    outsider = await signup(api, '외부2')
    pid = (await api.request('POST', '/api/projects', { ...bearer(owner), json: { name: '기능 시험' } })).body.project.id
    await api.request('POST', `/api/projects/${pid}/members`, { ...bearer(owner), json: { username: member.username } })
    const text = ['응답자는 42명이다. 연락처 010-1234-5678', '총 58명이 참여했다.', '결론이다.']
    await api.request('POST', `/api/projects/${pid}/versions`, { ...bearer(owner), files: { file: { data: Buffer.from(text.join('\n\n')), name: '과제_20260001_홍길동.txt' } } })
  })

  test('의견: 드래그한 글과 문단 범위, 글자 수 제한 없이 저장 / 반영 처리', async () => {
    const long = '긴 의견입니다. '.repeat(200) // 500자가 훨씬 넘는다
    const r = await api.request('POST', `/api/projects/${pid}/versions/V1/feedback`, { ...bearer(member), json: { paraFrom: 1, paraTo: 2, quote: '응답자는 42명이다', body: long } })
    assert.equal(r.status, 201)
    assert.equal(r.body.feedback.body, long.trim())
    assert.equal(r.body.feedback.state, 'open')
    const id = r.body.feedback.id

    assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/feedback`, { ...bearer(member), json: { paraFrom: 1, paraTo: 9, body: 'x' } })).status, 400, '없는 문단')
    assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/feedback`, { ...bearer(member), json: { paraFrom: 2, paraTo: 1, body: 'x' } })).status, 400)
    assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/feedback`, { ...bearer(member), json: { paraFrom: 2, body: 'x' } })).status, 400)
    assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/feedback`, { ...bearer(outsider), json: { body: 'x' } })).status, 404)

    const whole = await api.request('POST', `/api/projects/${pid}/versions/V1/feedback`, { ...bearer(owner), json: { body: '문서 전체 의견' } })
    assert.equal(whole.body.feedback.paraFrom, null)

    assert.equal((await api.request('GET', `/api/projects`, bearer(owner))).body.projects.find((p) => p.id === pid).openFeedback, 2)

    const done = await api.request('PATCH', `/api/projects/${pid}/feedback/${id}`, { ...bearer(owner), json: { state: 'done', doneInVersion: 'V1' } })
    assert.equal(done.body.feedback.state, 'done')
    assert.equal(done.body.feedback.doneInVersion, 'V1')
    assert.equal((await api.request('PATCH', `/api/projects/${pid}/feedback/${id}`, { ...bearer(owner), json: { body: '남의 의견 고치기' } })).status, 403)
    const reopened = await api.request('PATCH', `/api/projects/${pid}/feedback/${id}`, { ...bearer(owner), json: { state: 'open' } })
    assert.equal(reopened.body.feedback.doneInVersion, null)

    const list = await api.request('GET', `/api/projects/${pid}/feedback?state=open`, bearer(owner))
    assert.equal(list.body.feedback.length, 2)
    assert.equal((await api.request('DELETE', `/api/projects/${pid}/feedback/${id}`, bearer(outsider))).status, 404)
    assert.equal((await api.request('DELETE', `/api/projects/${pid}/feedback/${id}`, bearer(owner))).status, 204, '팀장은 남의 의견도 지울 수 있다')
  })

  test('자료 보관: 구성원만 보고 내려받는다', async () => {
    const photo = { data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]), name: '현장사진.jpg', type: 'image/jpeg' }
    const up = await api.request('POST', `/api/projects/${pid}/files`, { ...bearer(member), files: { file: photo } })
    assert.equal(up.status, 201)
    assert.equal(up.body.file.category, 'photo')
    assert.equal(up.body.file.name, '현장사진.jpg')
    const fid = up.body.file.id

    const list = await api.request('GET', `/api/projects/${pid}/files`, bearer(owner))
    assert.equal(list.body.files.length, 1)
    const dl = await api.request('GET', `/api/projects/${pid}/files/${fid}/download`, bearer(owner))
    assert.equal(dl.status, 200)
    assert.match(dl.headers.get('content-disposition'), /attachment/)
    assert.equal((await api.request('GET', `/api/projects/${pid}/files/${fid}/download`, bearer(outsider))).status, 404)
    assert.equal((await api.request('POST', `/api/projects/${pid}/files`, { ...bearer(owner), files: { file: { data: Buffer.from('x'), name: 'run.exe' } } })).status, 400)
    assert.equal((await api.request('DELETE', `/api/projects/${pid}/files/${fid}`, bearer(outsider))).status, 404)
    assert.equal((await api.request('DELETE', `/api/projects/${pid}/files/${fid}`, bearer(member))).status, 204)
  })

  test('제출 점검: 기본 점검 저장, AI 는 설정이 없으면 미실시', async () => {
    const r = await api.request('POST', `/api/projects/${pid}/versions/V1/checks/basic`, { ...bearer(owner), json: { filenameRule: '과제명_학번_이름', allowedExts: ['pdf'] } })
    assert.equal(r.status, 201)
    const byKind = Object.fromEntries(r.body.results.map((x) => [x.kind, x]))
    assert.equal(byKind['파일명'].status, 'pass')
    assert.equal(byKind['허용 형식'].status, 'fail')
    assert.equal(byKind['개인정보'].paraIndex, 1, '화면용 1부터')
    assert.equal(byKind['숫자 일관성'].status, 'warn')
    // 규칙을 따로 적지 않아도 개인정보·숫자 점검은 돌아간다
    const second = await api.request('POST', `/api/projects/${pid}/versions/V1/checks/basic`, { ...bearer(owner), json: {} })
    assert.equal(second.status, 201)

    const latest = await api.request('GET', `/api/projects/${pid}/versions/V1/checks`, bearer(owner))
    assert.equal(latest.body.basic.length, second.body.results.length, '가장 최근에 실행한 결과를 돌려준다')
    assert.equal(latest.body.basic[0].runId, second.body.results[0].runId)
    assert.deepEqual(latest.body.ai, [])

    const ai = await api.request('POST', `/api/projects/${pid}/versions/V1/checks/ai`, { ...bearer(owner), json: { condition: '조사 한계를 서술할 것' } })
    assert.equal(ai.status, 200)
    assert.equal(ai.body.status, 'skipped')
    assert.equal(ai.body.reason, 'not_configured')
    assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/checks/ai`, { ...bearer(owner), json: { condition: '' } })).status, 400)
    assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/checks/ai`, { ...bearer(owner), json: { condition: 'x'.repeat(2001) } })).status, 400)

    const first = r.body.results[0]
    const review = await api.request('PATCH', `/api/projects/${pid}/checks/${first.id}`, { ...bearer(member), json: { review: 'confirmed' } })
    assert.equal(review.body.result.review, 'confirmed')
  })

  test('AI 점검: 설정이 있으면 지적을 저장하고, 하루 한도를 넘으면 미실시', async () => {
    config.ai.apiKey = 'test-key'
    config.ai.dailyLimit = 1
    const realFetch = globalThis.fetch
    globalThis.fetch = async (url, opt) => {
      if (String(url).startsWith('https://api.anthropic.com')) {
        return { ok: true, json: async () => ({ content: [{ type: 'text', text: '[{"kind":"과제 조건","detail":"조사 한계 서술이 없습니다.","paragraph":3},{"kind":"구조","detail":"없는 문단","paragraph":50}]' }] }) }
      }
      return realFetch(url, opt)
    }
    try {
      const url = `/api/projects/${pid}/versions/V1/checks/ai`
      const done = await api.request('POST', url, { ...bearer(member), json: { condition: '조사 한계를 서술할 것' } })
      assert.equal(done.status, 201)
      assert.equal(done.body.status, 'done')
      assert.equal(done.body.results.length, 1, '없는 문단을 가리키는 지적은 버려진다')
      assert.equal(done.body.results[0].paraIndex, 3)
      assert.equal(done.body.results[0].review, 'unreviewed')
      assert.match(done.body.results[0].aiConfig, /\/P1$/, '어떤 설정으로 만든 결과인지 남는다')

      const limited = await api.request('POST', url, { ...bearer(member), json: { condition: '조사 한계를 서술할 것' } })
      assert.equal(limited.body.status, 'skipped')
      assert.equal(limited.body.reason, 'daily_limit')

      // 프로젝트에서 외부 AI 를 끄면 AI 점검만 꺼진다
      await api.request('PATCH', `/api/projects/${pid}`, { ...bearer(owner), json: { aiEnabled: false } })
      const off = await api.request('POST', url, { ...bearer(owner), json: { condition: '조건' } })
      assert.equal(off.status, 400)
      assert.equal(off.body.error.code, 'ai_disabled')
      assert.equal((await api.request('POST', `/api/projects/${pid}/versions/V1/checks/basic`, { ...bearer(owner), json: { allowedExts: ['txt'] } })).status, 201)
    } finally {
      globalThis.fetch = realFetch
      config.ai.apiKey = ''
      config.ai.dailyLimit = 5
    }
  })

  test('프로젝트 삭제: 하위 기록이 모두 지워진다', async () => {
    assert.equal((await api.request('DELETE', `/api/projects/${pid}`, bearer(member))).status, 403)
    assert.equal((await api.request('DELETE', `/api/projects/${pid}`, bearer(owner))).status, 204)
    assert.equal((await api.request('GET', `/api/projects/${pid}`, bearer(owner))).status, 404)
    const { query } = await import('../src/db.js')
    for (const t of ['versions', 'feedback', 'check_results', 'paragraphs']) {
      const n = (await query(`SELECT count(*) AS n FROM ${t} WHERE ${t === 'paragraphs' ? 'version_id IN (SELECT id FROM versions WHERE project_id = $1)' : 'project_id = $1'}`, [pid])).rows[0].n
      assert.equal(n, 0, `${t} 가 남아 있다`)
    }
  })
})
