import { readFile, rm } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { config } from '../config.js'
import { query } from '../db.js'
import { notFound } from './errors.js'

// 파일 저장소. 파일 내용은 DB(stored_files)에 둔다. 나중에 S3 같은 곳으로 옮길 때는 이 파일만 바꾸면 된다.
// STORAGE_DIR 은 DB 로 옮기기 전에 디스크에 저장한 파일을 읽을 때만 쓴다.
export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

export async function saveFile(buffer, ext = '') {
  const d = new Date()
  const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}${ext}`
  await query('INSERT INTO stored_files (key, data) VALUES ($1, $2)', [key, buffer])
  return key
}

// key 는 서버가 만든 값만 쓰지만, 혹시 모를 경로 탈출을 한 번 더 막는다
function diskPath(key) {
  const root = path.resolve(config.storageDir)
  const full = path.resolve(root, key)
  if (!full.startsWith(root + path.sep)) throw new Error('잘못된 저장 경로')
  return full
}

export async function readStored(key) {
  const { rows } = await query('SELECT data FROM stored_files WHERE key = $1', [key])
  if (rows[0]) return rows[0].data
  return readFile(diskPath(key)).catch((e) => {
    throw e.code === 'ENOENT' ? notFound('저장된 파일을 찾을 수 없습니다.') : e
  })
}

export async function removeStored(key) {
  await query('DELETE FROM stored_files WHERE key = $1', [key])
  await rm(diskPath(key), { force: true })
}

// 항상 "다운로드"로만 내려 준다 (브라우저가 파일을 실행하지 않게)
export async function sendStored(res, key, name) {
  const data = await readStored(key)
  res.attachment(name).send(data)
}
