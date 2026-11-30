import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { config } from '../config.js'
import { query, tx } from '../db.js'
import { badRequest, unauthorized } from '../lib/errors.js'
import { sendMail } from '../lib/mail.js'
import { requireAuth, signToken } from '../middleware/auth.js'

export const authRouter = Router()

const signup = z.object({
  name: z.string().trim().min(1).max(30),
  username: z.string().regex(/^[A-Za-z0-9_]{4,20}$/, '영문, 숫자, 밑줄(_) 4~20자'),
  email: z.email().max(120),
  password: z.string().min(8, '8자 이상').max(72),
})
const login = z.object({ username: z.string().min(1), password: z.string().min(1) })
const forgot = z.object({ username: z.string().min(1), email: z.email() })
const reset = z.object({ token: z.string().min(10), password: z.string().min(8, '8자 이상').max(72) })

const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, email: u.email })
const sha = (s) => createHash('sha256').update(s).digest('hex')

authRouter.post('/signup', async (req, res) => {
  const body = signup.parse(req.body)
  const hash = await bcrypt.hash(body.password, 10)
  const user = await tx(async (c) => {
    const { rows } = await c.query(
      'INSERT INTO users (username, name, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, username, name, email',
      [body.username, body.name, body.email, hash],
    )
    return rows[0]
  })
  res.status(201).json({ token: signToken(user), user: publicUser(user) })
})

authRouter.post('/login', async (req, res) => {
  const body = login.parse(req.body)
  const { rows } = await query('SELECT * FROM users WHERE lower(username) = lower($1)', [body.username])
  const ok = rows[0] && (await bcrypt.compare(body.password, rows[0].password_hash))
  if (!ok) throw unauthorized('아이디 또는 비밀번호가 올바르지 않습니다.') // 어느 쪽이 틀렸는지는 알려 주지 않는다
  res.json({ token: signToken(rows[0]), user: publicUser(rows[0]) })
})

// 아이디가 있든 없든 같은 응답을 준다 (가입된 아이디를 알아내지 못하게)
authRouter.post('/forgot', async (req, res) => {
  const body = forgot.parse(req.body)
  const { rows } = await query('SELECT id, email FROM users WHERE lower(username) = lower($1) AND lower(email) = lower($2)', [body.username, body.email])
  if (rows[0]) {
    const token = randomBytes(32).toString('hex')
    await query("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [rows[0].id, sha(token)])
    await sendMail({
      to: rows[0].email,
      subject: '[docgit] 비밀번호 재설정',
      text: `아래 링크에서 1시간 안에 새 비밀번호를 정해 주세요.\n${config.appUrl}/reset-password?token=${token}`,
    })
  }
  res.status(202).json({ ok: true })
})

authRouter.post('/reset', async (req, res) => {
  const body = reset.parse(req.body)
  const hash = await bcrypt.hash(body.password, 10)
  const done = await tx(async (c) => {
    const { rows } = await c.query(
      `UPDATE password_resets SET used_at = now()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
      [sha(body.token)],
    )
    if (!rows[0]) return false
    await c.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, rows[0].user_id])
    return true
  })
  if (!done) throw badRequest('링크가 만료되었거나 이미 사용되었습니다.', 'invalid_token')
  res.json({ ok: true })
})

export const meRouter = Router()
meRouter.get('/', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }))
