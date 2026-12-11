// 모든 설정은 환경변수로 받는다 (배포 환경마다 값만 바꾸면 되도록)
const env = process.env
const int = (v, d) => (v === undefined || v === '' ? d : Number(v))
const isProd = env.NODE_ENV === 'production'

if (isProd && !env.JWT_SECRET) {
  throw new Error('운영 환경에서는 JWT_SECRET 환경변수가 반드시 필요합니다.')
}

export const config = {
  env: env.NODE_ENV ?? 'development',
  isProd,
  port: int(env.PORT, 4000),
  databaseUrl: env.DATABASE_URL ?? 'postgres://docgit:docgit@localhost:5432/docgit',
  runMigrations: env.RUN_MIGRATIONS !== 'false', // 서버 시작 시 DB 구조를 자동으로 맞춘다
  jwtSecret: env.JWT_SECRET ?? 'dev-only-secret-change-me',
  jwtExpiresIn: env.JWT_EXPIRES_IN ?? '7d',
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
  appUrl: env.APP_URL ?? 'http://localhost:5173', // 비밀번호 재설정 링크 등에 쓰는 프런트 주소
  storageDir: env.STORAGE_DIR ?? './storage',
  maxFileMb: int(env.MAX_FILE_MB, 20),
  projectQuotaMb: int(env.PROJECT_QUOTA_MB, 200),
  // GEMINI_API_KEY 가 있으면 Gemini, 아니면 Claude(ANTHROPIC_API_KEY)를 쓴다
  ai: {
    provider: env.GEMINI_API_KEY ? 'gemini' : 'anthropic',
    apiKey: env.GEMINI_API_KEY || env.ANTHROPIC_API_KEY || '',
    model: env.AI_MODEL || (env.GEMINI_API_KEY ? 'gemini-flash-lite-latest' : 'claude-haiku-5-5'),
    dailyLimit: int(env.AI_DAILY_LIMIT, 5),
    timeoutMs: int(env.AI_TIMEOUT_MS, 30000),
  },
}
