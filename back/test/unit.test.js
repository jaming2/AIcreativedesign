import { test } from 'node:test'
import assert from 'node:assert/strict'
import './setup.js'
import { makeHwpx, sectionXml } from './helpers.js'

const { threeWay, resolve, summarize } = await import('../src/services/merge.js')
const { extractTxt, writeTxt } = await import('../src/services/txt.js')
const { extractHwpx, writeHwpx } = await import('../src/services/hwpx.js')
const checks = await import('../src/services/checks.js')
const ai = await import('../src/services/ai.js')

const P = (...t) => t.map((x) => ({ kind: 'text', text: x }))
const kinds = (rows) => rows.map((r) => `${r.kind}:${r.baseStart}-${r.baseEnd}`).join(' ')

test('합치기 판정: 설계서 사례 (A는 2·3문단, B는 3·5문단을 고침)', () => {
  const base = P('p1', 'p2', 'p3', 'p4', 'p5')
  const rows = threeWay(base, P('p1', 'p2-A', 'p3-A', 'p4', 'p5'), P('p1', 'p2', 'p3-B', 'p4', 'p5-B'))
  assert.equal(kinds(rows), 'keep:0-1 a:1-2 conflict:2-3 keep:3-4 b:4-5')
  assert.deepEqual(summarize(rows), { keep: 2, auto: 2, conflict: 1 })
  const { result } = resolve(rows, { 2: { pick: 'manual', text: 'p3-직접' } })
  assert.deepEqual(result.map((r) => r.text), ['p1', 'p2-A', 'p3-직접', 'p4', 'p5-B'])
})

test('합치기: 충돌이 남아 있으면 저장할 수 없다', () => {
  const rows = threeWay(P('x', 'y'), P('x', 'y1'), P('x', 'y2'))
  assert.throws(() => resolve(rows, {}), (e) => e.code === 'unresolved_conflicts')
  assert.throws(() => resolve(rows, { 1: { pick: 'manual', text: '   ' } }), (e) => e.code === 'unresolved_conflicts')
  assert.deepEqual(resolve(rows, { 1: { pick: 'b' } }).result.map((r) => r.text), ['x', 'y2'])
})

test('합치기: 같은 내용으로 고친 문단은 충돌이 아니다', () => {
  const rows = threeWay(P('a', 'b'), P('a', 'B'), P('a', 'B'))
  assert.equal(kinds(rows), 'keep:0-1 same:1-2')
})

test('합치기: 문단이 끼어들거나 빠져도 같은 문단을 찾는다', () => {
  const base = P('p1', 'p2', 'p3', 'p4')
  const rows = threeWay(base, P('p1', 'NEW', 'p2', 'p3', 'p4'), P('p1', 'p2', 'p4'))
  assert.deepEqual(resolve(rows).result.map((r) => r.text), ['p1', 'NEW', 'p2', 'p4'])
})

test('합치기: 같은 자리에 서로 다른 새 문단을 넣으면 충돌', () => {
  const rows = threeWay(P('a', 'c'), P('a', 'X', 'c'), P('a', 'Y', 'c'))
  assert.equal(rows.filter((r) => r.kind === 'conflict').length, 1)
})

test('합치기: 같은 두 파일은 몇 번을 비교해도 결과가 같다', () => {
  const base = P('1', '2', '3', '4', '5', '6')
  const a = P('1', 'two', '3', '4', 'five', '6')
  const b = P('1', '2', 'three', '4', '5', 'six')
  const first = JSON.stringify(threeWay(base, a, b))
  for (let i = 0; i < 5; i++) assert.equal(JSON.stringify(threeWay(base, a, b)), first)
})

test('txt: 빈 줄 단위 문단 추출과 UTF-8 저장', () => {
  const r = extractTxt(Buffer.from('첫째 문단\n이어지는 줄\n\n둘째 문단\r\n\r\n셋째', 'utf8'))
  assert.deepEqual(r.paragraphs.map((p) => p.text), ['첫째 문단\n이어지는 줄', '둘째 문단', '셋째'])
  assert.equal(writeTxt(r.paragraphs, r.meta.sep).toString('utf8'), '첫째 문단\n이어지는 줄\n\n둘째 문단\n\n셋째\n')
})

test('txt: 빈 줄이 없으면 한 줄이 한 문단', () => {
  const r = extractTxt(Buffer.from('가\n나\n다', 'utf8'))
  assert.equal(r.paragraphs.length, 3)
  assert.equal(r.meta.sep, '\n')
})

test('txt: CP949(옛 한글 메모장) 파일도 읽는다', () => {
  const cp949 = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb]) // "한글"
  assert.equal(extractTxt(cp949).paragraphs[0].text, '한글')
})

test('hwpx: 문단·표·빈 줄을 구분해서 읽는다', async () => {
  const buf = await makeHwpx(['제목입니다', '둘째 문단 & <특수>', { empty: true }, { table: '표 안의 글' }, '마지막'])
  const r = await extractHwpx(buf)
  assert.deepEqual(r.paragraphs.map((p) => [p.kind, p.text]), [
    ['text', '제목입니다'],
    ['text', '둘째 문단 & <특수>'],
    ['table', '표 안의 글'],
    ['text', '마지막'],
  ])
})

test('hwpx: 글자를 바꿔 다시 쓰면 다시 읽을 수 있고, 쪽 설정·빈 줄은 보존된다', async () => {
  const a = await makeHwpx(['제목', '둘째', { empty: true }, '셋째'])
  const { result } = resolve(threeWay(P('제목', '둘째', '셋째'), P('제목', '둘째-A', '셋째'), P('제목', '둘째', '셋째')), {})
  const out = await writeHwpx(a, null, result)
  const back = await extractHwpx(out)
  assert.deepEqual(back.paragraphs.map((p) => p.text), ['제목', '둘째-A', '셋째'])
  const xml = await sectionXml(out)
  assert.equal((xml.match(/<hp:secPr/g) ?? []).length, 1, '쪽 설정은 정확히 하나만 있어야 한다')
  // 바뀌지 않은 두 문단(제목, 셋째)은 원래 줄 배치를 유지하고, 글자를 바꾼 문단만 비워 한글이 다시 계산하게 한다
  assert.equal((xml.match(/<hp:linesegarray>/g) ?? []).length, 2)
  assert.ok(xml.startsWith('<?xml'), 'XML 머리말 유지')
})

test('hwpx: 새 문단을 끼워 넣어도 쪽 설정이 복제되지 않는다', async () => {
  const a = await makeHwpx(['제목', '둘째'])
  const base = P('제목', '둘째')
  const { result } = resolve(threeWay(base, P('제목', '둘째'), P('제목', 'B가 넣은 문단', '둘째')), {})
  const out = await writeHwpx(a, null, result)
  const xml = await sectionXml(out)
  assert.equal((xml.match(/<hp:secPr/g) ?? []).length, 1)
  assert.deepEqual((await extractHwpx(out)).paragraphs.map((p) => p.text), ['제목', 'B가 넣은 문단', '둘째'])
})

test('점검: 파일명·형식·개인정보·숫자', () => {
  const paras = [{ text: '응답자는 42명이다. 010-1234-5678' }, { text: '총 58명 참여. 900101-1234567' }]
  const r = checks.runBasicChecks({ originalName: 'report.hwpx', ext: 'hwpx', paragraphs: paras, filenameRule: '과제명_학번_이름', allowedExts: ['.hwpx', '.pdf'] })
  const by = (k) => r.filter((x) => x.kind === k)
  assert.equal(by('파일명')[0].status, 'fail')
  assert.equal(by('허용 형식')[0].status, 'pass')
  assert.equal(by('개인정보').length, 2)
  assert.ok(by('개인정보').every((x) => !x.detail.includes('5678') || x.detail.includes('****')))
  assert.equal(by('숫자 일관성')[0].status, 'warn')
  assert.equal(checks.checkFileName('창의설계_12263414_홍길동.hwpx', '과제명_학번_이름').status, 'pass')
  assert.equal(checks.maskPii('연락처 010-1234-5678'), '연락처 [전화번호]')
})

test('AI 답변 검사: 없는 문단 번호를 가리키는 지적은 버린다', () => {
  const answer = '설명입니다 [{"kind":"과제 조건","detail":"한계 서술이 없음","paragraph":3},{"kind":"구조","detail":"없는 문단","paragraph":99},{"kind":"용어 통일","detail":"","paragraph":1},{"detail":"종류 없음","paragraph":2}]'
  const r = ai.parseAiAnswer(answer, 5)
  assert.deepEqual(r.map((x) => [x.kind, x.paraIdx]), [['과제 조건', 2], ['구조', 1]])
  assert.deepEqual(ai.parseAiAnswer('JSON 아님', 5), [])
})

test('AI 요청: 개인정보 형태의 글자는 가려서 보낸다', () => {
  const msg = ai.buildUserMessage([{ text: '전화 010-1234-5678' }], '조건 900101-1234567')
  assert.ok(!msg.includes('5678') && !msg.includes('1234567'))
  assert.ok(msg.includes('[1] '))
})

test('AI 호출: 응답을 받아 지적만 돌려준다 (가짜 서버)', async () => {
  process.env.ANTHROPIC_API_KEY = 'x'
  const { config } = await import('../src/config.js')
  config.ai.apiKey = 'x'
  const fake = async (_url, opt) => {
    const sent = JSON.parse(opt.body)
    assert.equal(sent.model, config.ai.model)
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: '[{"kind":"구조","detail":"요약 문단 추가","paragraph":2}]' }] }) }
  }
  const r = await ai.askAi([{ text: 'a' }, { text: 'b' }], '조건', fake)
  assert.equal(r.length, 1)
  config.ai.apiKey = ''
})
