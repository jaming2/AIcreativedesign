import { Router } from 'express'
import { z } from 'zod'
import { query, tx } from '../db.js'
import { badRequest, notFound } from '../lib/errors.js'
import { nextLabel } from '../lib/labels.js'
import { readStored, removeStored, saveFile, sha256, filePath } from '../lib/storage.js'
import { extOf, fileName, requireFile, upload } from '../middleware/upload.js'
import { assertQuota, findVersion, insertParagraphs, touchProject, versionDtos, versionParagraphs } from '../repo.js'
import { ATTACHMENT_EXTS, DOCUMENT_EXTS, extractDocument } from '../services/extract.js'
import { paragraphsToPdf } from '../services/pdf.js'
import { isUuid } from '../middleware/auth.js'

export const versionsRouter = Router({ mergeParams: true })

// 설치 경로에 점(.)으로 시작하는 폴더가 있어도 내려받을 수 있게 한다 (경로는 서버가 만든 값만 쓴다)
const DOWNLOAD = { dotfiles: 'allow' }

// 새 버전을 DB 에 기록한다 (이름 정하기 + 이전 버전 연결 + 문단 저장). 반드시 트랜잭션 안에서 호출.
export async function createVersion(c, { projectId, userId, kind, title, file, extracted, parentRows }) {
  const { label, rename } = await nextLabel(c, projectId, parentRows.map((p) => p.label))
  if (rename) await c.query('UPDATE versions SET label = $1 WHERE id = $2', [rename.to, rename.id])
  const { rows } = await c.query(
    `INSERT INTO versions (project_id, label, title, kind, original_name, ext, size_bytes, content_hash, storage_key, extract_status, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [projectId, label, title, kind, file.name, file.ext, file.size, file.hash, file.key, extracted.status, userId],
  )
  const v = rows[0]
  for (const [i, p] of parentRows.entries()) {
    await c.query('INSERT INTO version_parents (version_id, parent_id, position) VALUES ($1, $2, $3)', [v.id, p.id, i])
  }
  await insertParagraphs(c, v.id, extracted.paragraphs)
  await touchProject(c, projectId)
  return v
}

versionsRouter.get('/', async (req, res) => {
  const { rows } = await query('SELECT * FROM versions WHERE project_id = $1 ORDER BY created_at DESC, label DESC', [req.project.id])
  res.json({ versions: await versionDtos({ query }, rows) })
})

// 문서 새 버전 올리기. 이전 버전은 0개(첫 버전) 또는 1개. 2개짜리(합친 버전)는 합치기에서만 만들어진다.
const uploadBody = z.object({
  parent: z.string().trim().max(20).optional(),
  title: z.string().trim().max(80).optional(),
})

versionsRouter.post('/', upload.single('file'), async (req, res) => {
  const file = requireFile(req)
  const body = uploadBody.parse(req.body)
  const name = fileName(file)
  const ext = extOf(name)
  if (!DOCUMENT_EXTS.includes(ext)) throw badRequest(`올릴 수 있는 문서 형식: ${DOCUMENT_EXTS.map((e) => '.' + e).join(' ')}  (.pdf .pptx 는 버전에 첨부로 올려 주세요)`, 'unsupported_type')
  await assertQuota({ query }, req.project.id, file.size)

  const parent = body.parent ? await findVersion({ query }, req.project.id, body.parent) : null
  const hash = sha256(file.buffer)
  // 파일명이 같아도 내용이 다르면 새 버전, 내용이 이전 버전과 똑같으면 새 버전을 만들지 않고 기존 버전을 쓴다
  if (parent && parent.content_hash === hash) {
    const [dto] = await versionDtos({ query }, [parent])
    return res.status(200).json({ version: dto, duplicated: true })
  }

  let extracted
  try {
    extracted = await extractDocument(ext, file.buffer)
  } catch (e) {
    throw badRequest(`파일을 읽을 수 없습니다. 파일이 손상되었거나 형식이 올바르지 않습니다. (${e.message})`, 'unreadable_file')
  }

  const key = await saveFile(file.buffer, `.${ext}`)
  try {
    const version = await tx((c) =>
      createVersion(c, {
        projectId: req.project.id,
        userId: req.user.id,
        kind: parent ? 'revision' : 'first',
        title: body.title ?? '',
        file: { name, ext, size: file.size, hash, key },
        extracted,
        parentRows: parent ? [parent] : [],
      }),
    )
    const [dto] = await versionDtos({ query }, [version])
    res.status(201).json({ version: dto, duplicated: false })
  } catch (e) {
    await removeStored(key).catch(() => {})
    throw e
  }
})

const one = Router({ mergeParams: true })
versionsRouter.use('/:label', one)

one.get('/', async (req, res) => {
  const v = await findVersion({ query }, req.project.id, req.params.label)
  const [dto] = await versionDtos({ query }, [v])
  const paras = await versionParagraphs({ query }, v.id)
  const [children, merge, fb] = await Promise.all([
    query('SELECT c.label FROM version_parents vp JOIN versions c ON c.id = vp.version_id WHERE vp.parent_id = $1 ORDER BY c.created_at', [v.id]),
    query('SELECT m.log, b.label AS base, a.label AS a, bb.label AS b FROM merge_records m JOIN versions b ON b.id = m.base_id JOIN versions a ON a.id = m.a_id JOIN versions bb ON bb.id = m.b_id WHERE m.version_id = $1', [v.id]),
    query("SELECT count(*) FILTER (WHERE state = 'open') AS open, count(*) AS total FROM feedback WHERE version_id = $1", [v.id]),
  ])
  res.json({
    version: dto,
    children: children.rows.map((r) => r.label),
    paragraphs: paras.map((p) => ({ index: p.idx + 1, kind: p.kind, text: p.text })),
    merge: merge.rows[0] ? { base: merge.rows[0].base, a: merge.rows[0].a, b: merge.rows[0].b, log: merge.rows[0].log } : null,
    feedback: { open: fb.rows[0].open, total: fb.rows[0].total },
  })
})

one.get('/file', async (req, res) => {
  const v = await findVersion({ query }, req.project.id, req.params.label)
  res.download(filePath(v.storage_key), v.original_name, DOWNLOAD)
})

// 이 버전의 내용으로 되돌린다: 기존 버전은 지우지 않고, 같은 내용의 새 버전을 만든다.
one.post('/revert', async (req, res) => {
  const target = await findVersion({ query }, req.project.id, req.params.label)
  const latest = (await query('SELECT * FROM versions WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1', [req.project.id])).rows[0]
  const { parent } = z.object({ parent: z.string().trim().max(20).optional() }).parse(req.body ?? {})
  const from = parent ? await findVersion({ query }, req.project.id, parent) : latest
  await assertQuota({ query }, req.project.id, target.size_bytes)
  const paras = await versionParagraphs({ query }, target.id)
  const version = await tx((c) =>
    createVersion(c, {
      projectId: req.project.id,
      userId: req.user.id,
      kind: 'revert',
      title: `${target.label} 로 되돌림`,
      file: { name: target.original_name, ext: target.ext, size: target.size_bytes, hash: target.content_hash, key: target.storage_key },
      extracted: { status: target.extract_status, paragraphs: paras },
      parentRows: [from],
    }),
  )
  const [dto] = await versionDtos({ query }, [version])
  res.status(201).json({ version: dto })
})

// 발표 PPT·제출 PDF 를 이 버전에 읽기 전용으로 붙인다
one.post('/attachments', upload.single('file'), async (req, res) => {
  const file = requireFile(req)
  const v = await findVersion({ query }, req.project.id, req.params.label)
  const name = fileName(file)
  const ext = extOf(name)
  if (!ATTACHMENT_EXTS.includes(ext)) throw badRequest('첨부는 .pdf, .pptx 만 올릴 수 있습니다.', 'unsupported_type')
  await assertQuota({ query }, req.project.id, file.size)
  const key = await saveFile(file.buffer, `.${ext}`)
  const { rows } = await query(
    'INSERT INTO attachments (project_id, version_id, name, ext, size_bytes, storage_key, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, name, ext, size_bytes, created_at',
    [req.project.id, v.id, name, ext, file.size, key, req.user.id],
  )
  await touchProject({ query }, req.project.id)
  res.status(201).json({ attachment: { id: rows[0].id, name, ext, sizeBytes: file.size, createdAt: rows[0].created_at } })
})

// .txt / .md 를 PDF 로 바꿔 이 버전의 첨부로 저장한다 (.hwpx 는 한글에서 PDF 로 저장해 첨부하도록 안내)
one.post('/convert', async (req, res) => {
  z.object({ format: z.literal('pdf').default('pdf') }).parse(req.body ?? {})
  const v = await findVersion({ query }, req.project.id, req.params.label)
  if (!['txt', 'md'].includes(v.ext)) {
    throw badRequest('서버에서 PDF 로 바꿀 수 있는 형식은 .txt, .md 입니다. .hwpx 는 한글에서 PDF 로 저장한 뒤 이 버전에 첨부해 주세요.', 'unsupported_conversion')
  }
  const paras = await versionParagraphs({ query }, v.id)
  const pdf = await paragraphsToPdf(paras, { title: v.original_name })
  await assertQuota({ query }, req.project.id, pdf.length)
  const name = v.original_name.replace(/\.[^.]+$/, '') + '.pdf'
  const key = await saveFile(pdf, '.pdf')
  const { rows } = await query(
    'INSERT INTO attachments (project_id, version_id, name, ext, size_bytes, storage_key, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, created_at',
    [req.project.id, v.id, name, 'pdf', pdf.length, key, req.user.id],
  )
  res.status(201).json({ attachment: { id: rows[0].id, name, ext: 'pdf', sizeBytes: pdf.length, createdAt: rows[0].created_at } })
})

export const attachmentsRouter = Router({ mergeParams: true })
attachmentsRouter.get('/:id/download', async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('첨부를 찾을 수 없습니다.')
  const { rows } = await query('SELECT name, storage_key FROM attachments WHERE id = $1 AND project_id = $2', [req.params.id, req.project.id])
  if (!rows[0]) throw notFound('첨부를 찾을 수 없습니다.')
  res.download(filePath(rows[0].storage_key), rows[0].name, DOWNLOAD)
})

export { readStored }
