// 시험용 환경: 시험 전용 DB(docgit_test)와 임시 저장 폴더를 쓴다. 실제 데이터에는 손대지 않는다.
import pg from 'pg'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const base = process.env.DATABASE_URL ?? 'postgres://docgit:docgit@localhost:5432/docgit'
const url = new URL(base)
const testDb = 'docgit_test'

const admin = new pg.Client({ connectionString: base })
await admin.connect()
await admin.query(`DROP DATABASE IF EXISTS ${testDb} WITH (FORCE)`)
await admin.query(`CREATE DATABASE ${testDb}`)
await admin.end()

url.pathname = `/${testDb}`
process.env.DATABASE_URL = url.toString()
process.env.STORAGE_DIR = mkdtempSync(path.join(os.tmpdir(), 'docgit-test-'))
process.env.RATE_LIMIT = 'off'
process.env.NODE_ENV = 'test'
process.env.ANTHROPIC_API_KEY = ''
process.env.GEMINI_API_KEY = '' // 시험은 실제 AI 를 부르지 않는다
process.env.AI_MODEL = ''
