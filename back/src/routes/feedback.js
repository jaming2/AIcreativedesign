import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db.js'
import { badRequest, forbidden, notFound } from '../lib/errors.js'
import { isUuid } from '../middleware/auth.js'
import { findVersion, touchProject } from '../repo.js'

// 의견: 본문에서 드래그해 고른 글(quote)과 문단 범위를 함께 저장한다. 글자 수 제한은 두지 않는다(넘치는 입력만 막는 한도).
export const feedbackRouter = Router({ mergeParams: true })
export const versionFeedbackRouter = Router({ mergeParams: true })

const STATES = ['open', 'done', 'dismissed']
const MAX_TEXT = 20000

const dto = (r) => ({
  id: r.id,
  version: r.version_label,
  paraFrom: r.para_from,
  paraTo: r.para_to,
  quote: r.quote,
  body: r.body,
  state: r.state,
  doneInVersion: r.done_label ?? null,
  createdBy: { id: r.user_id, username: r.username, name: r.user_name },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

const SELECT = `
  SELECT f.*, v.label AS version_label, d.label AS done_label, u.id AS user_id, u.username, u.name AS user_name
    FROM feedback f
    JOIN versions v ON v.id = f.version_id
    LEFT JOIN versions d ON d.id = f.done_in_version_id
    JOIN users u ON u.id = f.created_by`

// 프로젝트 전체 의견 (버전·상태로 거를 수 있다)
feedbackRouter.get('/', async (req, res) => {
  const q = z.object({ version: z.string().optional(), state: z.enum(STATES).optional() }).parse(req.query)
  const { rows } = await query(
    `${SELECT} WHERE f.project_id = $1 AND ($2::text IS NULL OR v.label = $2) AND ($3::text IS NULL OR f.state = $3)
      ORDER BY f.created_at DESC`,
    [req.project.id, q.version ?? null, q.state ?? null],
  )
  res.json({ feedback: rows.map(dto), open: rows.filter((r) => r.state === 'open').length })
})

const create = z
  .object({
    paraFrom: z.number().int().min(1).nullable().optional(),
    paraTo: z.number().int().min(1).nullable().optional(),
    quote: z.string().max(MAX_TEXT).default(''),
    body: z.string().trim().min(1, '의견을 입력해 주세요.').max(MAX_TEXT),
  })
  .refine((v) => (v.paraFrom == null) === (v.paraTo == null), { message: 'paraFrom 과 paraTo 는 함께 보내야 합니다.' })
  .refine((v) => v.paraFrom == null || v.paraTo >= v.paraFrom, { message: 'paraTo 는 paraFrom 보다 작을 수 없습니다.' })

versionFeedbackRouter.post('/', async (req, res) => {
  const body = create.parse(req.body)
  const v = await findVersion({ query }, req.project.id, req.params.label)
  if (body.paraTo != null) {
    const { rows } = await query('SELECT count(*) AS n FROM paragraphs WHERE version_id = $1', [v.id])
    if (body.paraTo > rows[0].n) throw badRequest(`이 버전은 ${rows[0].n}문단까지 있습니다.`, 'paragraph_out_of_range')
  }
  const ins = await query(
    'INSERT INTO feedback (project_id, version_id, para_from, para_to, quote, body, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [req.project.id, v.id, body.paraFrom ?? null, body.paraTo ?? null, body.quote, body.body, req.user.id],
  )
  await touchProject({ query }, req.project.id)
  const { rows } = await query(`${SELECT} WHERE f.id = $1`, [ins.rows[0].id])
  res.status(201).json({ feedback: dto(rows[0]) })
})

versionFeedbackRouter.get('/', async (req, res) => {
  const v = await findVersion({ query }, req.project.id, req.params.label)
  const { rows } = await query(`${SELECT} WHERE f.version_id = $1 ORDER BY f.para_from NULLS FIRST, f.created_at`, [v.id])
  res.json({ feedback: rows.map(dto) })
})

const patch = z.object({
  state: z.enum(STATES).optional(),
  doneInVersion: z.string().trim().max(20).optional(), // 반영한 버전. 반영 완료로 바꿀 때 함께 보낸다
  body: z.string().trim().min(1).max(MAX_TEXT).optional(),
})

feedbackRouter.patch('/:id', async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('의견을 찾을 수 없습니다.')
  const body = patch.parse(req.body)
  const { rows } = await query('SELECT * FROM feedback WHERE id = $1 AND project_id = $2', [req.params.id, req.project.id])
  const f = rows[0]
  if (!f) throw notFound('의견을 찾을 수 없습니다.')
  if (body.body !== undefined && f.created_by !== req.user.id) throw forbidden('내가 쓴 의견만 고칠 수 있습니다.')

  let doneIn = f.done_in_version_id
  if (body.state === 'done') doneIn = body.doneInVersion ? (await findVersion({ query }, req.project.id, body.doneInVersion)).id : f.version_id
  else if (body.state) doneIn = null // 미반영·반영 안 함으로 바꾸면 반영한 버전 기록은 지운다

  await query('UPDATE feedback SET state = COALESCE($2, state), body = COALESCE($3, body), done_in_version_id = $4, updated_at = now() WHERE id = $1', [f.id, body.state ?? null, body.body ?? null, doneIn])
  await touchProject({ query }, req.project.id)
  const updated = await query(`${SELECT} WHERE f.id = $1`, [f.id])
  res.json({ feedback: dto(updated.rows[0]) })
})

feedbackRouter.delete('/:id', async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('의견을 찾을 수 없습니다.')
  const { rows } = await query('SELECT created_by FROM feedback WHERE id = $1 AND project_id = $2', [req.params.id, req.project.id])
  if (!rows[0]) throw notFound('의견을 찾을 수 없습니다.')
  if (rows[0].created_by !== req.user.id && req.project.role !== 'owner') throw forbidden('내가 쓴 의견만 지울 수 있습니다.')
  await query('DELETE FROM feedback WHERE id = $1', [req.params.id])
  res.status(204).end()
})
