import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool, tx } from './db.js'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations')

// db/migrations/*.sql 을 이름 순서대로 한 번씩만 실행한다.
export async function migrate(log = console.log) {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    if (done.has(f)) continue
    const sql = await readFile(path.join(dir, f), 'utf8')
    await tx(async (c) => {
      await c.query(sql)
      await c.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f])
    })
    log(`migrated: ${f}`)
  }
}

// `npm run migrate` 로 직접 실행했을 때
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrate()
    .then(() => { console.log('migrations up to date'); return pool.end() })
    .catch((e) => { console.error(e); process.exit(1) })
}
