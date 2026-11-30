import { ZodError } from 'zod'
import multer from 'multer'
import { config } from '../config.js'
import { HttpError } from '../lib/errors.js'

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: { code: 'not_found', message: '없는 주소입니다.' } })
}

// Express 5 는 async 함수에서 던진 오류도 여기로 보내 준다
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: { code: err.code, message: err.message } })

  if (err instanceof ZodError) {
    const first = err.issues[0]
    const where = first?.path?.join('.') || '입력'
    return res.status(400).json({ error: { code: 'validation', message: `${where}: ${first?.message ?? '값이 올바르지 않습니다.'}`, issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } })
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: { code: 'file_too_large', message: `파일은 ${config.maxFileMb}MB 이하여야 합니다.` } })
    return res.status(400).json({ error: { code: 'upload_error', message: '파일을 올리는 중 문제가 생겼습니다.' } })
  }

  if (err?.code === '23505') return res.status(409).json({ error: { code: 'duplicate', message: '이미 있는 값입니다.' } })
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'invalid_json', message: '요청 본문이 올바른 JSON이 아닙니다.' } })

  console.error(err)
  res.status(500).json({ error: { code: 'internal', message: '서버에서 문제가 생겼습니다.' } })
}
