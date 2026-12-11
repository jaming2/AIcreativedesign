import { Router } from 'express'
import { query } from '../db.js'
import { badRequest, forbidden, notFound } from '../lib/errors.js'
import { filePath, removeStored, saveFile } from '../lib/storage.js'
import { isUuid } from '../middleware/auth.js'
import { extOf, fileName, requireFile, upload } from '../middleware/upload.js'
import { assertQuota, touchProject } from '../repo.js'

// 자료 보관: 사진·참고 파일. 프로젝트 구성원만 보고 내려받을 수 있다.
export const filesRouter = Router({ mergeParams: true })

const BLOCKED = new Set(['exe', 'bat', 'cmd', 'com', 'scr', 'msi', 'ps1', 'sh', 'js', 'jar', 'vbs', 'dll'])

const dto = (r) => ({ id: r.id, name: r.name, category: r.category, mime: r.mime, sizeBytes: r.size_bytes, createdAt: r.created_at, createdBy: { id: r.user_id, username: r.username, name: r.user_name } })
const SELECT = 'SELECT f.*, u.id AS user_id, u.username, u.name AS user_name FROM project_files f JOIN users u ON u.id = f.created_by'

filesRouter.get('/', async (req, res) => {
  const { rows } = await query(`${SELECT} WHERE f.project_id = $1 ORDER BY f.created_at DESC`, [req.project.id])
  res.json({ files: rows.map(dto) })
})

filesRouter.post('/', upload.single('file'), async (req, res) => {
  const file = requireFile(req)
  const name = fileName(file)
  if (BLOCKED.has(extOf(name))) throw badRequest('실행 파일은 올릴 수 없습니다.', 'blocked_type')
  await assertQuota({ query }, req.project.id, file.size)
  const key = await saveFile(file.buffer, extOf(name) ? `.${extOf(name)}` : '')
  const category = file.mimetype.startsWith('image/') ? 'photo' : 'reference'
  const ins = await query(
    'INSERT INTO project_files (project_id, name, category, mime, size_bytes, storage_key, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [req.project.id, name, category, file.mimetype, file.size, key, req.user.id],
  )
  await touchProject({ query }, req.project.id)
  const { rows } = await query(`${SELECT} WHERE f.id = $1`, [ins.rows[0].id])
  res.status(201).json({ file: dto(rows[0]) })
})

async function find(req) {
  if (!isUuid(req.params.id)) throw notFound('파일을 찾을 수 없습니다.')
  const { rows } = await query('SELECT * FROM project_files WHERE id = $1 AND project_id = $2', [req.params.id, req.project.id])
  if (!rows[0]) throw notFound('파일을 찾을 수 없습니다.')
  return rows[0]
}

filesRouter.get('/:id/download', async (req, res) => {
  const f = await find(req)
  res.download(filePath(f.storage_key), f.name, { dotfiles: 'allow' }) // 항상 "다운로드"로만 내려 준다 (브라우저가 파일을 실행하지 않게)
})

filesRouter.delete('/:id', async (req, res) => {
  const f = await find(req)
  if (f.created_by !== req.user.id && req.project.role !== 'owner') throw forbidden('올린 사람이나 팀장만 지울 수 있습니다.')
  await query('DELETE FROM project_files WHERE id = $1', [f.id])
  await removeStored(f.storage_key).catch(() => {})
  res.status(204).end()
})
