import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { config } from './config.js'
import { query } from './db.js'
import { errorHandler, notFoundHandler } from './middleware/error.js'
import { authRouter, meRouter } from './routes/auth.js'
import { compareRouter } from './routes/compare.js'
import { checksRouter, versionChecksRouter } from './routes/checks.js'
import { feedbackRouter, versionFeedbackRouter } from './routes/feedback.js'
import { filesRouter } from './routes/files.js'
import { invitesRouter, projectScoped, projectsRouter } from './routes/projects.js'
import { attachmentsRouter, versionsRouter } from './routes/versions.js'
import { isUuid } from './middleware/auth.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1) // 배포 환경의 프록시(Nginx, 로드밸런서) 뒤에서 실제 접속자 IP 를 읽는다
  app.use(helmet())
  app.use(cors({ origin: config.corsOrigins }))
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', async (_req, res) => {
    await query('SELECT 1')
    res.json({ ok: true })
  })

  // 로그인·가입 무차별 대입 방지 (테스트에서는 RATE_LIMIT=off)
  if (process.env.RATE_LIMIT !== 'off') {
    app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'rate_limited', message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' } } }))
  }

  app.use('/api/auth', authRouter)
  app.use('/api/me', meRouter)
  app.use('/api/projects', projectsRouter)
  app.use('/api/invites', invitesRouter)

  // 프로젝트 안의 기능들: /api/projects/:pid/... (로그인 + 구성원 확인은 projectScoped 에서 이미 처리)
  projectScoped.use('/versions', versionsRouter)
  projectScoped.use('/versions/:label/feedback', versionFeedbackRouter)
  projectScoped.use('/versions/:label/checks', versionChecksRouter)
  projectScoped.use('/attachments', attachmentsRouter)
  projectScoped.use('/compare', compareRouter)
  projectScoped.use('/feedback', feedbackRouter)
  projectScoped.use('/checks', checksRouter)
  projectScoped.use('/files', filesRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

export { isUuid }
