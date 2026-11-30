import { createApp } from './app.js'
import { config } from './config.js'
import { pool } from './db.js'
import { migrate } from './migrate.js'

if (config.runMigrations) await migrate() // 서버를 켤 때 DB 구조를 최신으로 맞춘다

const app = createApp()
const server = app.listen(config.port, () => {
  console.log(`docgit-api listening on :${config.port} (${config.env})`)
})

// 배포 환경에서 종료 신호를 받으면 진행 중인 요청을 마무리하고 끈다
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(async () => {
      await pool.end()
      process.exit(0)
    })
  })
}
