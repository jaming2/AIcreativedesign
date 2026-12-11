import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 개발 중에는 /api 요청을 백엔드(4000번)로 넘긴다. 그래서 브라우저에서 CORS 문제가 생기지 않는다.
// 배포할 때는 VITE_API_URL 환경변수에 API 주소를 넣어 빌드한다.
/* global process */
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': { target: process.env.VITE_PROXY_TARGET ?? 'http://localhost:4000', changeOrigin: true } },
  },
})
