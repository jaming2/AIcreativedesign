# docgit 백엔드

문서 버전 관리·작성 보조 웹사이트의 API 서버입니다. (Node.js + Express + PostgreSQL)

```powershell
copy .env.example .env      # 처음 한 번
npm install                 # 처음 한 번
docker compose up -d db     # DB 켜기
npm run dev                 # 서버 켜기 → http://localhost:4000/api/health
npm test                    # 자동 시험 (DB가 켜져 있어야 함)
```

실행·DB 초기화·API 명세·배포 방법은 [docs/NOTION_백엔드_가이드.md](docs/NOTION_백엔드_가이드.md)에 모두 정리되어 있습니다. (노션에 그대로 붙여넣을 수 있는 형식)
