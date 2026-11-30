import PDFDocument from 'pdfkit'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

// .txt / .md 를 PDF 로 바꾼다. 한글이 깨지지 않도록 Pretendard 글꼴(OFL 라이선스)을 문서에 넣는다.
const require = createRequire(import.meta.url)
let fonts
function loadFonts() {
  if (!fonts) {
    // WOFF2 는 PDF 에 글꼴을 넣는 과정에서 오류가 나므로 TTF 파일을 쓴다
    const dir = require.resolve('pretendard/dist/public/static/alternative/Pretendard-Regular.ttf').replace('Pretendard-Regular.ttf', '')
    fonts = { regular: readFileSync(dir + 'Pretendard-Regular.ttf'), bold: readFileSync(dir + 'Pretendard-Bold.ttf') }
  }
  return fonts
}

/** paragraphs: [{ text }]  → PDF Buffer */
export function paragraphsToPdf(paragraphs, { title = '' } = {}) {
  const f = loadFonts()
  const doc = new PDFDocument({ size: 'A4', margins: { top: 72, bottom: 72, left: 72, right: 72 }, info: { Title: title } })
  doc.registerFont('R', f.regular)
  doc.registerFont('B', f.bold)
  const chunks = []
  doc.on('data', (c) => chunks.push(c))
  const done = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.font('R').fontSize(11)
  for (const p of paragraphs) {
    const heading = /^(#{1,3})\s+(.*)$/.exec(p.text) // .md 제목만 간단히 처리
    if (heading) doc.font('B').fontSize(16 - heading[1].length * 2).text(heading[2], { paragraphGap: 8 }).font('R').fontSize(11)
    else doc.text(p.text, { lineGap: 4, paragraphGap: 10, align: 'left' })
  }
  doc.end()
  return done
}
