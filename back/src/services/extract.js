import JSZip from 'jszip'
import { extractHwpx } from './hwpx.js'
import { extractTxt } from './txt.js'

// 버전으로 올릴 수 있는 문서 형식 / 합치기까지 가능한 형식 / 첨부로만 올리는 형식
export const DOCUMENT_EXTS = ['hwpx', 'hwp', 'txt', 'md', 'docx']
export const MERGEABLE_EXTS = ['hwpx', 'txt', 'md']
export const ATTACHMENT_EXTS = ['pdf', 'pptx']

const decodeXml = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

async function extractDocx(buf) {
  const zip = await JSZip.loadAsync(buf)
  const file = zip.file('word/document.xml')
  if (!file) throw new Error('docx 본문(word/document.xml)을 찾을 수 없습니다.')
  const xml = await file.async('string')
  const paragraphs = []
  for (const m of xml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>/g)) {
    const text = [...m[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((t) => decodeXml(t[1])).join('').trim()
    if (text) paragraphs.push({ kind: 'text', text })
  }
  return { paragraphs, meta: {} }
}

/**
 * 파일에서 문단 목록을 뽑는다.
 * 반환 status: done(추출됨) / empty(본문 없음) / unsupported(추출 불가 형식)
 */
export async function extractDocument(ext, buf) {
  if (ext === 'hwp') return { status: 'unsupported', paragraphs: [], meta: {} } // .hwp 는 한글에서 .hwpx 로 저장해 올리도록 안내
  let r
  if (ext === 'hwpx') r = await extractHwpx(buf)
  else if (ext === 'txt' || ext === 'md') r = extractTxt(buf)
  else if (ext === 'docx') r = await extractDocx(buf)
  else return { status: 'unsupported', paragraphs: [], meta: {} }
  return { status: r.paragraphs.length ? 'done' : 'empty', ...r }
}
