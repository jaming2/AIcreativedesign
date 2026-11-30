import multer from 'multer'
import { config } from '../config.js'
import { badRequest } from '../lib/errors.js'

// 파일은 메모리로 받아 검사한 뒤 저장소에 쓴다 (20MB 이하라 부담이 없다)
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxFileMb * 1024 * 1024, files: 1 },
})

// multer 는 한글 파일명을 latin1 로 잘못 읽으므로 UTF-8 로 되돌린다
export const fileName = (file) => {
  const fixed = Buffer.from(file.originalname, 'latin1').toString('utf8')
  return (fixed.includes('�') ? file.originalname : fixed).replace(/[\\/\0]/g, '_').slice(0, 200)
}

export const extOf = (name) => (/\.([A-Za-z0-9]+)$/.exec(name)?.[1] ?? '').toLowerCase()

export function requireFile(req) {
  if (!req.file) throw badRequest('파일을 선택해 주세요.', 'file_required')
  return req.file
}
