import JSZip from 'jszip'

/**
 * .hwpx = zip 안에 Contents/sectionN.xml 이 들어 있는 형식이다.
 * 본문 문단은 <hp:p> 요소이고, 표 안의 문단은 <hp:p> 안에 또 <hp:p> 로 들어 있다.
 * 여기서는 가장 바깥 문단만 "한 문단"으로 본다.
 *
 * 합치기는 정규식·문자열 조작으로 문단 글자만 바꾼다. (서식 보존 한계는 docs 참고)
 */
const SECTION = /^Contents\/section(\d+)\.xml$/

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'" }
const decodeXml = (s) =>
  s.replace(/&(?:lt|gt|amp|quot|apos);/g, (m) => ENTITIES[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// 가장 바깥 <hp:p> 들의 구간을 찾는다
function topLevelParagraphs(xml) {
  const re = /<hp:p(?=[\s>/])[^>]*?(\/?)>|<\/hp:p>/g
  const spans = []
  let depth = 0
  let start = -1
  let m
  while ((m = re.exec(xml))) {
    if (m[0] === '</hp:p>') {
      depth--
      if (depth === 0) spans.push([start, m.index + m[0].length])
    } else if (m[1] === '/') {
      if (depth === 0) spans.push([m.index, m.index + m[0].length]) // <hp:p ... /> 한 줄짜리
    } else {
      if (depth === 0) start = m.index
      depth++
    }
  }
  return spans
}

/**
 * <hp:ctrl> 안에는 머리말·꼬리말·각주·미주처럼 "본문이 아닌 글"이 들어 있다. (설계서 2-3: 바탕 파일 것을 유지)
 * 본문 글자를 읽거나 바꾸기 전에 잠시 빼 두었다가, 쓸 때 그대로 되돌려 놓는다.
 */
function stashControls(xml) {
  const re = /<hp:ctrl(?=[\s>/])[^>]*?(\/?)>|<\/hp:ctrl>/g
  const controls = []
  let body = ''
  let depth = 0
  let start = 0
  let pos = 0
  let m
  const put = (from, to) => {
    body += xml.slice(pos, from) + `<!--ctrl:${controls.length}-->`
    controls.push(xml.slice(from, to))
    pos = to
  }
  while ((m = re.exec(xml))) {
    if (m[0] === '</hp:ctrl>') {
      if (--depth === 0) put(start, m.index + m[0].length)
    } else if (m[1] === '/') {
      if (depth === 0) put(m.index, m.index + m[0].length)
    } else if (depth++ === 0) start = m.index
  }
  body += xml.slice(pos)
  const restore = (t) => t.replace(/<!--ctrl:(\d+)-->/g, (_, i) => controls[Number(i)])
  return { body, controls, restore }
}

// 문단 첫머리에 있어야 하는 쪽 설정(단·머리말·꼬리말). 각주처럼 문장에 딸린 것은 제외한다.
const PAGE_CONTROL = /^<hp:ctrl[^>]*>\s*<hp:(colPr|header|footer)\b/

// 글자 모양이 두 가지 이상이거나 각주가 달린 문단은, 글자를 바꾸면 모양·위치가 달라질 수 있다
function needsFormatCheck(xml) {
  const { body, controls } = stashControls(xml)
  const shapes = new Set()
  for (const run of body.matchAll(/<hp:run\b[^>]*?charPrIDRef="(\d+)"[^>]*?(?<!\/)>([\s\S]*?)<\/hp:run>/g)) {
    if (/<hp:t(\s[^>]*)?>[\s\S]*?[^\s<][\s\S]*?<\/hp:t>/.test(run[2])) shapes.add(run[1])
  }
  return shapes.size > 1 || controls.some((c) => /<hp:(footNote|endNote)\b/.test(c))
}

function describe(source) {
  const chunk = stashControls(source).body
  const isTable = chunk.includes('<hp:tbl')
  const isImage = !isTable && /<hp:(pic|ole|container)\b/.test(chunk)
  const parts = []
  chunk.replace(/<hp:t(?:\s[^>]*)?>([\s\S]*?)<\/hp:t>/g, (_, inner) => {
    parts.push(decodeXml(inner.replace(/<hp:lineBreak\s*\/>/g, '\n').replace(/<hp:tab\b[^>]*\/>/g, '\t').replace(/<[^>]+>/g, '')))
    return ''
  })
  let text = parts.join(isTable ? ' ' : '').trim()
  if (isImage) text = text ? `[그림] ${text}` : '[그림]'
  return { kind: isTable ? 'table' : isImage ? 'image' : 'text', text }
}

/** hwpx 파일을 읽어 문단 목록을 만든다. 원본 XML 조각도 함께 들고 있어 나중에 다시 쓸 수 있다. */
export async function parseHwpx(buf) {
  const zip = await JSZip.loadAsync(buf)
  const names = Object.keys(zip.files)
    .filter((n) => SECTION.test(n))
    .sort((a, b) => Number(SECTION.exec(a)[1]) - Number(SECTION.exec(b)[1]))
  if (names.length === 0) throw new Error('hwpx 본문(Contents/section0.xml)을 찾을 수 없습니다.')

  const sections = []
  const items = [] // 화면에 보이는 문단들 (빈 줄은 앞 문단의 trail 로 붙는다)
  for (const name of names) {
    const xml = await zip.file(name).async('string')
    const spans = topLevelParagraphs(xml)
    const section = { name, prefix: xml, suffix: '', index: sections.length }
    if (spans.length > 0) {
      section.prefix = xml.slice(0, spans[0][0])
      section.suffix = xml.slice(spans[spans.length - 1][1])
      let last = null
      spans.forEach(([s, e], i) => {
        const chunk = xml.slice(s, i + 1 < spans.length ? spans[i + 1][0] : e)
        const d = describe(chunk)
        const filler = d.kind === 'text' && d.text === '' && !chunk.includes('<hp:secPr')
        if (filler && last) last.trail += chunk
        else if (filler) section.prefix += chunk // 맨 앞의 빈 줄은 머리 부분으로
        else {
          last = { xml: chunk, trail: '', section: section.index, ...d }
          items.push(last)
        }
      })
    }
    sections.push(section)
  }
  return { zip, sections, items }
}

export async function extractHwpx(buf) {
  const doc = await parseHwpx(buf)
  return { paragraphs: doc.items.map(({ kind, text }) => ({ kind, text })), meta: {} }
}

// 문단 XML 의 글자만 바꾼다. 글자 모양은 문단의 첫 글자 모양으로 통일된다.
// stripControls: 다른 문단의 서식을 빌려 새 문단을 만들 때는 쪽 설정·머리말·각주를 복제하지 않는다
function withText(source, text, { stripControls }) {
  const { body: xml, restore } = stashControls(source.replace(/<hp:linesegarray[\s\S]*?<\/hp:linesegarray>/g, '')) // 줄 배치 캐시는 한글이 다시 계산한다
  let out = xml
  if (stripControls) out = out.replace(/<!--ctrl:\d+-->/g, '').replace(/<hp:secPr[\s\S]*?<\/hp:secPr>/g, '')
  const body = text.split('\n').map(escapeXml).join('<hp:lineBreak/>')
  let placed = false
  out = out.replace(/<hp:t(\s[^>]*)?>[\s\S]*?<\/hp:t>|<hp:t(\s[^>]*)?\/>/g, (_, a1, a2) => {
    if (placed) return ''
    placed = true
    return `<hp:t${a1 ?? a2 ?? ''}>${body}</hp:t>`
  })
  if (!placed) {
    if (/<hp:run\b[^>]*\/>/.test(out)) out = out.replace(/(<hp:run\b[^>]*?)\/>/, `$1><hp:t>${body}</hp:t></hp:run>`)
    else out = out.replace(/(<hp:run\b[^>]*>)/, `$1<hp:t>${body}</hp:t>`)
  }
  return restore(out)
}

// 새 문단이 서식을 빌릴 "글 문단"을 찾는다. 표·그림 문단을 빌리면 표가 복제되므로 앞쪽, 없으면 뒤쪽의 글 문단을 쓴다
function textTemplate(items, i) {
  for (let k = i ?? 0; k >= 0; k--) if (items[k]?.kind === 'text') return k
  for (let k = (i ?? 0) + 1; k < items.length; k++) if (items[k].kind === 'text') return k
  return null
}

// 수정본 2에서 가져온 그림은 파일(BinData)과 목록(content.hpf)까지 함께 옮겨야 한글에서 열린다
async function imageImporter(A, B) {
  const manifest = async (doc) => (await doc.zip.file('Contents/content.hpf')?.async('string')) ?? ''
  const itemsOf = (hpf) =>
    new Map(
      [...hpf.matchAll(/<opf:item\b[^>]*>/g)].map(([tag]) => {
        const attr = (n) => new RegExp(`\\s${n}="([^"]*)"`).exec(tag)?.[1]
        return [attr('id'), { tag, href: attr('href') }]
      }),
    )
  let aHpf = await manifest(A)
  const aItems = itemsOf(aHpf)
  const bItems = B ? itemsOf(await manifest(B)) : new Map()
  const moved = new Map()
  let seq = 0

  async function move(id) {
    if (moved.has(id)) return moved.get(id)
    const from = bItems.get(id)
    const data = from?.href && (await B.zip.file(from.href)?.async('nodebuffer'))
    if (!data) return id
    const mine = aItems.get(id)
    let to = id
    if (!mine || !(await A.zip.file(mine.href)?.async('nodebuffer'))?.equals(data)) {
      while (aItems.has(to)) to = `${id}_b${++seq}`
      const href = from.href.replace(/[^/]+(?=\.[^./]+$)/, to)
      A.zip.file(href, data)
      const tag = from.tag.replace(`id="${id}"`, `id="${to}"`).replace(`href="${from.href}"`, `href="${href}"`)
      aHpf = aHpf.replace('</opf:manifest>', `${tag}</opf:manifest>`)
      A.zip.file('Contents/content.hpf', aHpf)
      aItems.set(to, { tag, href })
    }
    moved.set(id, to)
    return to
  }

  return async (xml) => {
    for (const [, id] of [...xml.matchAll(/binaryItemIDRef="([^"]+)"/g)]) {
      const to = await move(id)
      if (to !== id) xml = xml.replaceAll(`binaryItemIDRef="${id}"`, `binaryItemIDRef="${to}"`)
    }
    return xml
  }
}

/**
 * 합친 결과를 A 파일 바탕으로 다시 쓴다.
 * result: [{ text, kind, a, b, tpl }]  a/b 는 그 문단이 A/B 의 몇 번째 문단에서 왔는지(없으면 null), tpl 은 서식을 빌릴 A 문단
 * report.formatCheck 에는 "서식 확인 필요" 문단의 번호(1부터)가 담긴다
 */
export async function writeHwpx(aBuf, bBuf, result, report = {}) {
  const A = await parseHwpx(aBuf)
  const B = bBuf ? await parseHwpx(bBuf) : null
  const importImages = await imageImporter(A, B)
  const used = new Set()
  const fromA = new Set(result.map((r) => r.a).filter((a) => a != null))
  const bySection = A.sections.map(() => [])
  report.formatCheck = []

  for (const [n, r] of result.entries()) {
    const useB = r.kind !== 'text' && r.a == null && r.b != null && B
    let t = r.tpl ?? r.a
    if (r.kind === 'text' && A.items[t]?.kind !== 'text') t = textTemplate(A.items, t)
    const src = useB ? B.items[r.b] : A.items[t]
    if (!src) continue
    const secIdx = useB ? Math.min(B.items[r.b].section, A.sections.length - 1) : src.section
    let xml
    if (useB) {
      xml = await importImages(src.xml + src.trail)
    } else if (r.kind !== 'text') {
      xml = src.xml + src.trail
      used.add(t)
    } else if (r.a != null && r.a === t && src.text === r.text && !used.has(t)) {
      xml = src.xml + src.trail
      used.add(t)
    } else {
      // 이 문단 자리를 이어받으면 각주·빈 줄을 함께 가져오고, 서식만 빌리는 새 문단이면 가져오지 않는다
      const owner = !used.has(t) && (r.a === t || !fromA.has(t))
      xml = withText(src.xml, r.text, { stripControls: !owner }) + (owner ? src.trail : '')
      if (owner) used.add(t)
      if (needsFormatCheck(src.xml)) report.formatCheck.push(n + 1)
    }
    bySection[secIdx].push(xml)
  }

  // 구역 첫머리의 쪽 설정(secPr·머리말)이 든 문단이 결과에서 빠졌다면, 첫 문단에 옮겨 붙여 파일이 깨지지 않게 한다
  A.sections.forEach((s, i) => {
    const out = bySection[i]
    const holder = A.items.find((it) => it.section === i && it.xml.includes('<hp:secPr'))
    if (holder && out.length > 0 && !out.some((x) => x.includes('<hp:secPr'))) {
      const sec = /<hp:secPr[\s\S]*?<\/hp:secPr>/.exec(holder.xml)?.[0]
      const page = stashControls(holder.xml).controls.filter((c) => PAGE_CONTROL.test(c)).join('')
      if (sec) out[0] = out[0].replace(/(<hp:run\b[^>]*>)/, (m) => m + sec + page)
    }
  })

  const zip = A.zip
  A.sections.forEach((s, i) => zip.file(s.name, s.prefix + bySection[i].join('') + s.suffix))
  if (zip.file('mimetype')) zip.file('mimetype', await zip.file('mimetype').async('string'), { compression: 'STORE' })
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}
