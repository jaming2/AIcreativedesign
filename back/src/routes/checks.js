import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { config } from '../config.js'
import { query } from '../db.js'
import { badRequest, notFound } from '../lib/errors.js'
import { isUuid } from '../middleware/auth.js'
import { findVersion, versionParagraphs } from '../repo.js'
import { aiConfigId, aiConfigured, askAi } from '../services/ai.js'
import { runBasicChecks } from '../services/checks.js'

// 제출 점검: 코드 검사와 AI 점검을 같은 표(check_results)에 저장하고 source 로만 구분한다.
// 그래서 AI 가 꺼져 있어도 같은 화면이 동작한다.
export const versionChecksRouter = Router({ mergeParams: true })
export const checksRouter = Router({ mergeParams: true })

const dto = (r, label) => ({
  id: r.id,
  version: label,
  runId: r.run_id,
  source: r.source,
  kind: r.kind,
  status: r.status,
  detail: r.detail,
  paraIndex: r.para_idx == null ? null : r.para_idx + 1, // 화면용 1부터
  review: r.review,
  aiConfig: r.ai_config,
  createdAt: r.created_at,
})

async function save(db, { projectId, versionId, userId, source, items, aiConfig = null }) {
  const runId = randomUUID()
  const out = []
  for (const it of items) {
    const { rows } = await db.query(
      `INSERT INTO check_results (project_id, version_id, run_id, source, kind, status, detail, para_idx, ai_config, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [projectId, versionId, runId, source, it.kind, it.status ?? 'warn', it.detail, it.paraIdx ?? null, aiConfig, userId],
    )
    out.push(rows[0])
  }
  return out
}

// 이 버전의 가장 최근 점검 결과 (source 별로 마지막 실행분)
versionChecksRouter.get('/', async (req, res) => {
  const v = await findVersion({ query }, req.project.id, req.params.label)
  const latest = async (source) => {
    const { rows } = await query(
      `SELECT * FROM check_results WHERE version_id = $1 AND source = $2
         AND run_id = (SELECT run_id FROM check_results WHERE version_id = $1 AND source = $2 ORDER BY created_at DESC LIMIT 1)
       ORDER BY created_at, id`,
      [v.id, source],
    )
    return rows.map((r) => dto(r, v.label))
  }
  res.json({ version: v.label, basic: await latest('code'), ai: await latest('ai') })
})

const basicBody = z.object({
  filenameRule: z.string().trim().max(100).optional(), // 예: 과제명_학번_이름
  allowedExts: z.array(z.string().trim().max(10)).max(10).optional(), // 예: ['hwpx', 'pdf']
  minChars: z.number().int().min(1).max(1000000).optional(), // 분량 조건 (공백 포함 글자 수)
  maxChars: z.number().int().min(1).max(1000000).optional(),
})

versionChecksRouter.post('/basic', async (req, res) => {
  const body = basicBody.parse(req.body ?? {})
  const v = await findVersion({ query }, req.project.id, req.params.label)
  const paragraphs = v.extract_status === 'done' ? await versionParagraphs({ query }, v.id) : []
  const { rows: attachments } = await query('SELECT name, ext FROM attachments WHERE version_id = $1 ORDER BY created_at', [v.id])
  const items = runBasicChecks({ originalName: v.original_name, ext: v.ext, paragraphs, attachments, ...body })
  if (items.length === 0) throw badRequest('점검할 조건을 하나 이상 입력해 주세요. (파일 이름 형식, 허용 형식)', 'no_rules')
  const rows = await save({ query }, { projectId: req.project.id, versionId: v.id, userId: req.user.id, source: 'code', items })
  res.status(201).json({ version: v.label, results: rows.map((r) => dto(r, v.label)) })
})

const aiBody = z.object({ condition: z.string().trim().min(1, '과제 조건을 입력해 주세요.').max(2000, '과제 조건은 2,000자까지입니다.') })

// AI 점검. 실패하거나 하루 한도를 넘으면 에러 대신 skipped 로 알려 주고, 코드 검사 결과만 쓰게 한다.
versionChecksRouter.post('/ai', async (req, res) => {
  const body = aiBody.parse(req.body)
  if (!req.project.ai_enabled) throw badRequest('이 프로젝트는 외부 AI 사용이 꺼져 있습니다.', 'ai_disabled')
  const v = await findVersion({ query }, req.project.id, req.params.label)
  if (v.extract_status !== 'done') throw badRequest('본문을 읽을 수 있는 .hwpx, .txt, .md 버전만 AI 로 점검할 수 있습니다.', 'not_readable')
  if (!aiConfigured()) return res.json({ status: 'skipped', reason: 'not_configured', message: 'AI 점검이 아직 설정되지 않았습니다.', results: [] })

  // 하루 한도: 호출 전에 먼저 센다 (동시에 눌러도 한도를 넘지 않도록 한 번의 UPDATE 로 처리)
  const used = await query(
    `INSERT INTO ai_usage (user_id, day, count) VALUES ($1, current_date, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET count = ai_usage.count + 1 WHERE ai_usage.count < $2
     RETURNING count`,
    [req.user.id, config.ai.dailyLimit],
  )
  if (used.rowCount === 0) return res.json({ status: 'skipped', reason: 'daily_limit', message: `오늘 AI 점검 횟수(${config.ai.dailyLimit}회)를 모두 썼습니다.`, results: [] })

  let findings
  try {
    findings = await askAi(await versionParagraphs({ query }, v.id), body.condition)
  } catch (e) {
    console.error('AI 점검 실패:', e.message)
    return res.json({ status: 'skipped', reason: 'error', message: 'AI 점검에 실패했습니다. 기본 점검 결과만 확인해 주세요.', results: [] })
  }
  const rows = await save({ query }, { projectId: req.project.id, versionId: v.id, userId: req.user.id, source: 'ai', items: findings, aiConfig: aiConfigId() })
  res.status(201).json({ status: 'done', version: v.label, results: rows.map((r) => dto(r, v.label)), remainingToday: config.ai.dailyLimit - used.rows[0].count })
})

// 지적이 맞는지 사람이 확인한 결과를 남긴다
checksRouter.patch('/:id', async (req, res) => {
  if (!isUuid(req.params.id)) throw notFound('점검 결과를 찾을 수 없습니다.')
  const { review } = z.object({ review: z.enum(['unreviewed', 'confirmed', 'rejected']) }).parse(req.body)
  const r = await query(
    `UPDATE check_results c SET review = $3 FROM versions v
      WHERE c.id = $1 AND c.project_id = $2 AND v.id = c.version_id RETURNING c.*, v.label`,
    [req.params.id, req.project.id, review],
  )
  if (!r.rows[0]) throw notFound('점검 결과를 찾을 수 없습니다.')
  res.json({ result: dto(r.rows[0], r.rows[0].label) })
})
