import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { config } from '../config.js'

// 파일 저장소. 지금은 서버 디스크에 저장하고, 나중에 S3 같은 곳으로 옮길 때는 이 파일만 바꾸면 된다.
const root = () => path.resolve(config.storageDir)

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

export async function saveFile(buffer, ext = '') {
  const d = new Date()
  const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}${ext}`
  const full = path.join(root(), key)
  await mkdir(path.dirname(full), { recursive: true })
  await writeFile(full, buffer)
  return key
}

// key 는 서버가 만든 값만 쓰지만, 혹시 모를 경로 탈출을 한 번 더 막는다
export function filePath(key) {
  const full = path.resolve(root(), key)
  if (!full.startsWith(root() + path.sep)) throw new Error('잘못된 저장 경로')
  return full
}

export const readStored = (key) => readFile(filePath(key))
export const removeStored = (key) => rm(filePath(key), { force: true })
