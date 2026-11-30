import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { query, tx } from '../db.js'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js'
import { removeStored } from '../lib/storage.js'
import { isUuid, requireAuth, requireMember, requireOwner } from '../middleware/auth.js'
import { projectUsage } from '../repo.js'

export const projectsRouter = Router()
projectsRouter.use(requireAuth)

// 프로젝트를 만들 때는 이름(과 AI 사용 여부)만 받는다. 구성원 초대는 만든 뒤 구성원·설정에서 한다.
const create = z.object({
  name: z.string().trim().min(1).max(60),
  aiEnabled: z.boolean().default(true),
})
const patch = z.object({ name: z.string().trim().min(1).max(60).optional(), aiEnabled: z.boolean().optional() })

const dto = (p) => ({
  id: p.id,
  name: p.name,
  role: p.role,
  aiEnabled: p.ai_enabled,
  createdAt: p.created_at,
  updatedAt: p.updated_at,
  memberCount: p.member_count,
  versionCount: p.version_count,
  openFeedback: p.open_feedback,
})

const LIST_SQL = `
  SELECT p.id, p.name, p.ai_enabled, p.created_at, p.updated_at, m.role,
         (SELECT count(*) FROM project_members x WHERE x.project_id = p.id) AS member_count,
         (SELECT count(*) FROM versions v WHERE v.project_id = p.id) AS version_count,
         (SELECT count(*) FROM feedback f WHERE f.project_id = p.id AND f.state = 'open') AS open_feedback
    FROM project_members m JOIN projects p ON p.id = m.project_id`

projectsRouter.get('/', async (req, res) => {
  const { rows } = await query(`${LIST_SQL} WHERE m.user_id = $1 ORDER BY p.updated_at DESC`, [req.user.id])
  res.json({ projects: rows.map(dto) })
})

projectsRouter.post('/', async (req, res) => {
  const body = create.parse(req.body)
  const id = await tx(async (c) => {
    const { rows } = await c.query('INSERT INTO projects (name, owner_id, ai_enabled) VALUES ($1, $2, $3) RETURNING id', [body.name, req.user.id, body.aiEnabled])
    await c.query("INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'owner')", [rows[0].id, req.user.id])
    return rows[0].id
  })
  const { rows } = await query(`${LIST_SQL} WHERE m.user_id = $1 AND p.id = $2`, [req.user.id, id])
  res.status(201).json({ project: dto(rows[0]) })
})

const scoped = Router({ mergeParams: true })
projectsRouter.use('/:pid', requireMember, scoped)

scoped.get('/', async (req, res) => {
  const { rows } = await query(`${LIST_SQL} WHERE m.user_id = $1 AND p.id = $2`, [req.user.id, req.project.id])
  res.json({ project: dto(rows[0]), usage: await projectUsage({ query }, req.project.id) })
})

scoped.patch('/', requireOwner, async (req, res) => {
  const body = patch.parse(req.body)
  if (body.name === undefined && body.aiEnabled === undefined) throw badRequest('바꿀 값이 없습니다.')
  await query('UPDATE projects SET name = COALESCE($2, name), ai_enabled = COALESCE($3, ai_enabled), updated_at = now() WHERE id = $1', [req.project.id, body.name ?? null, body.aiEnabled ?? null])
  const { rows } = await query(`${LIST_SQL} WHERE m.user_id = $1 AND p.id = $2`, [req.user.id, req.project.id])
  res.json({ project: dto(rows[0]) })
})

scoped.delete('/', requireOwner, async (req, res) => {
  const keys = (
    await query(
      `SELECT storage_key FROM versions WHERE project_id = $1
       UNION SELECT storage_key FROM attachments WHERE project_id = $1
       UNION SELECT storage_key FROM project_files WHERE project_id = $1`,
      [req.project.id],
    )
  ).rows.map((r) => r.storage_key)
  await query('DELETE FROM projects WHERE id = $1', [req.project.id]) // 하위 기록은 모두 함께 지워진다
  await Promise.all(keys.map((k) => removeStored(k).catch(() => {})))
  res.status(204).end()
})

// ---- 구성원 ----
scoped.get('/members', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.username, u.name, u.email, pm.role, pm.joined_at
       FROM project_members pm JOIN users u ON u.id = pm.user_id WHERE pm.project_id = $1
      ORDER BY pm.role DESC, pm.joined_at`,
    [req.project.id],
  )
  res.json({ members: rows.map((r) => ({ id: r.id, username: r.username, name: r.name, email: r.email, role: r.role, joinedAt: r.joined_at })) })
})

// 방법 1: 아이디로 초대 — 가입한 사람의 아이디를 입력하면 바로 구성원이 된다
scoped.post('/members', requireOwner, async (req, res) => {
  const { username } = z.object({ username: z.string().trim().min(1, '아이디를 입력해 주세요.').max(20) }).parse(req.body)
  const { rows } = await query('SELECT id, username, name FROM users WHERE lower(username) = lower($1)', [username.replace(/^@/, '')])
  if (!rows[0]) throw notFound('해당 아이디로 가입한 사람이 없습니다. 아이디를 다시 확인해 주세요.')
  const r = await query("INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING", [req.project.id, rows[0].id])
  if (r.rowCount === 0) throw conflict('이미 구성원입니다.', 'already_member')
  res.status(201).json({ member: { id: rows[0].id, username: rows[0].username, name: rows[0].name } })
})

scoped.delete('/members/:uid', requireOwner, async (req, res) => {
  if (!isUuid(req.params.uid)) throw notFound('구성원을 찾을 수 없습니다.')
  if (req.params.uid === req.project.owner_id) throw forbidden('팀장은 내보낼 수 없습니다.')
  const r = await query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [req.project.id, req.params.uid])
  if (r.rowCount === 0) throw notFound('구성원을 찾을 수 없습니다.')
  res.status(204).end()
})

// 방법 2: 초대 링크 — 링크를 받은 사람이 로그인한 뒤 "참여하기"를 누르면 구성원이 된다 (프로젝트당 하나, 7일 유효)
const LINK_DAYS = 7
const linkDto = (r) => (r ? { token: r.token, expiresAt: r.expires_at, createdAt: r.created_at } : null)

scoped.get('/invite-link', requireOwner, async (req, res) => {
  const { rows } = await query('SELECT * FROM invite_links WHERE project_id = $1 AND expires_at > now()', [req.project.id])
  res.json({ link: linkDto(rows[0]) })
})

// 새로 만들면 이전 링크는 바로 못 쓰게 된다
scoped.post('/invite-link', requireOwner, async (req, res) => {
  const token = randomBytes(24).toString('base64url')
  const { rows } = await query(
    `INSERT INTO invite_links (project_id, token, created_by, expires_at) VALUES ($1, $2, $3, now() + make_interval(days => $4))
     ON CONFLICT (project_id) DO UPDATE SET token = EXCLUDED.token, created_by = EXCLUDED.created_by, created_at = now(), expires_at = EXCLUDED.expires_at
     RETURNING *`,
    [req.project.id, token, req.user.id, LINK_DAYS],
  )
  res.status(201).json({ link: linkDto(rows[0]) })
})

scoped.delete('/invite-link', requireOwner, async (req, res) => {
  await query('DELETE FROM invite_links WHERE project_id = $1', [req.project.id])
  res.status(204).end()
})

// ---- 링크로 들어온 사람 (프로젝트 구성원이 아니어도 로그인만 하면 쓸 수 있다) ----
export const invitesRouter = Router()
invitesRouter.use(requireAuth)

const INVALID = '유효하지 않거나 만료된 초대 링크입니다. 초대한 사람에게 새 링크를 요청해 주세요.'

async function findInvite(token) {
  const { rows } = await query(
    `SELECT l.project_id, p.name,
            (SELECT count(*) FROM project_members m WHERE m.project_id = p.id) AS member_count
       FROM invite_links l JOIN projects p ON p.id = l.project_id
      WHERE l.token = $1 AND l.expires_at > now()`,
    [token],
  )
  if (!rows[0]) throw notFound(INVALID) // 없는 링크와 만료된 링크를 구분해 알려 주지 않는다
  return rows[0]
}

// 참여하기 전에 어떤 프로젝트인지 보여 준다
invitesRouter.get('/:token', async (req, res) => {
  const inv = await findInvite(req.params.token)
  const { rows } = await query('SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2', [inv.project_id, req.user.id])
  const already = rows.length > 0
  res.json({ project: { name: inv.name, memberCount: inv.member_count }, alreadyMember: already, projectId: already ? inv.project_id : null })
})

invitesRouter.post('/:token/accept', async (req, res) => {
  const inv = await findInvite(req.params.token)
  await query("INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING", [inv.project_id, req.user.id])
  res.json({ projectId: inv.project_id }) // 이미 구성원이어도 같은 응답
})

export { scoped as projectScoped }
