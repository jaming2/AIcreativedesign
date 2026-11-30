import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { query } from '../db.js'
import { forbidden, notFound, unauthorized } from '../lib/errors.js'

export const signToken = (user) => jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn })

// 요청 헤더  Authorization: Bearer <토큰>  으로 로그인 여부를 확인한다
export async function requireAuth(req, _res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')
  if (!m) throw unauthorized()
  let payload
  try {
    payload = jwt.verify(m[1], config.jwtSecret)
  } catch {
    throw unauthorized('로그인이 만료되었습니다. 다시 로그인해 주세요.')
  }
  const { rows } = await query('SELECT id, username, name, email FROM users WHERE id = $1', [payload.sub])
  if (!rows[0]) throw unauthorized()
  req.user = rows[0]
  next()
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// 프로젝트 구성원만 통과. 구성원이 아니면 프로젝트가 있는지조차 알려 주지 않는다(404)
export async function requireMember(req, _res, next) {
  const { pid } = req.params
  if (!UUID.test(pid)) throw notFound('프로젝트를 찾을 수 없습니다.')
  const { rows } = await query(
    `SELECT p.id, p.name, p.owner_id, p.ai_enabled, m.role
       FROM projects p JOIN project_members m ON m.project_id = p.id AND m.user_id = $2
      WHERE p.id = $1`,
    [pid, req.user.id],
  )
  if (!rows[0]) throw notFound('프로젝트를 찾을 수 없습니다.')
  req.project = rows[0]
  next()
}

export function requireOwner(req, _res, next) {
  if (req.project.role !== 'owner') throw forbidden('팀장만 할 수 있습니다.')
  next()
}

export const isUuid = (s) => UUID.test(s)
