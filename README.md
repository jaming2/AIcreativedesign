# docgit — 문서 버전 관리·작성 보조 웹사이트

팀원이 나눠 고친 `.hwpx` · `.txt` · `.md` 문서를 **문단 단위로 비교해 하나로 합치고**, 이력·되돌리기·피드백·제출 점검까지 이어서 하는 웹 앱입니다.
(인공지능창의설계 개인 프로젝트 · 12263414 전민재)

## 배포 주소

**<https://aicreativedesign.vercel.app>** — 설치 없이 가입해서 바로 써 볼 수 있습니다.

- 화면은 Vercel, API 서버는 Render(<https://docgit-api.onrender.com>), DB는 Neon의 무료 플랜입니다. 올린 파일은 DB에 저장합니다.
- 15분 동안 요청이 없으면 서버가 잠들어, 첫 요청은 1분 가까이 걸릴 수 있습니다.
- 시험용이므로 개인정보가 있는 실제 문서는 올리지 마세요. 예시 파일은 [`samples/`](samples)에 있습니다.
- 아래의 설치는 내 컴퓨터에서 직접 실행할 때만 필요합니다. zip으로 받았다면 `git clone` 대신 압축을 풀고 `docgit` 폴더에서 시작하세요.

## 필요한 것

- [Node.js](https://nodejs.org) 22.12 이상
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — PostgreSQL을 띄우는 데 씁니다. **켜 둔 상태**여야 합니다.
  - Docker 대신 직접 설치한 PostgreSQL 16을 써도 됩니다. `back/.env`의 `DATABASE_URL`만 바꾸세요.

## 실행하기

```bash
git clone https://github.com/jaming2/AIcreativedesign.git
cd AIcreativedesign
```

터미널 1 — DB와 서버

```bash
cd back
npm install
docker compose up -d --wait db
npm run dev
```

터미널 2 — 화면

```bash
cd front/docgit
npm install
npm run dev
```

브라우저에서 터미널 2에 나온 주소(보통 <http://localhost:5173>)를 엽니다. DB 표는 서버가 켜질 때 자동으로 만들어집니다.

설정을 바꾸려면 `back/.env.example`을 `back/.env`로 복사해 고칩니다. 바꾸지 않아도 실행됩니다.

### 자주 막히는 곳

| 증상 | 해결 |
|---|---|
| `failed to connect to the docker API` | Docker Desktop을 먼저 켭니다. |
| `port is already allocated` (5432) | `back/.env`에 `DB_PORT=5433`을 적고 `DATABASE_URL`의 포트도 `5433`으로 바꿉니다. |
| 화면에 "서버에 연결할 수 없습니다" | 터미널 1의 서버가 켜져 있는지 확인합니다. |

## 핵심 기능 확인하기 (예시 입력)

`samples/` 폴더에 한글 2022에서 만든 시험 파일이 있습니다. (머리말·각주·표 포함. `.txt` 버전도 있습니다.)

1. **가입하기** → **새 프로젝트**
2. **새 버전 올리기**: `samples/V1.hwpx` → `V1`
3. 다시 올리기: `samples/V2-A.hwpx` (이어지는 버전 `V1`) → `V2`
4. 다시 올리기: `samples/V2-B.hwpx` (이어지는 버전을 **`V1`로 선택**) → `V2-B` (앞의 것은 `V2-A`로 바뀜)
5. **비교·합치기**: 자동으로 합쳐지는 문단 2개, 직접 골라야 하는 문단 1개(3문단)
6. **문단 고르러 가기** → **직접 쓰기**에 `설문은 10월 1일부터 10일까지 온라인으로 진행했으며, 응답자는 58명이다.` → **합친 버전 저장** → `V3`
7. `V3`에서 **원본 내려받기** → 한글에서 열기

## AI 점검 켜기 (선택, 무료 키 가능)

1. <https://aistudio.google.com> 에서 API 키를 만듭니다.
2. `back/.env.example`을 `back/.env`로 복사하고 `GEMINI_API_KEY=` 뒤에 키를 붙여 넣습니다.
3. 서버를 다시 켭니다. **제출 점검 → AI 점검**에 과제 조건을 입력합니다.

문서 본문과 과제 조건이 Google로 전송되며, 무료 등급은 그 내용이 서비스 개선에 쓰일 수 있습니다. 개인 문서 대신 `samples/`로 시험하세요. Claude를 쓰려면 `ANTHROPIC_API_KEY`를 대신 넣습니다. 실제 호출은 Gemini(`gemini-flash-lite-latest`)로만 확인했습니다.

## 시험

```bash
cd back
docker compose up -d --wait db
npm test          # 42개
```

## 지원 범위

| 형식 | 보관·이력 | 비교 | 합치기 |
|---|---|---|---|
| `.hwpx` `.txt` `.md` | O | O | O |
| `.docx` | O | O | X |
| `.hwp` | O | X | X |
| `.pdf` `.pptx` | 버전에 첨부 | X | X |

- 표는 셀 단위가 아니라 표 전체를, 그림은 내용 비교 없이 추가·삭제를 다룹니다.
- 고쳐진 문단의 글자 모양은 첫 글자 모양으로 통일될 수 있고, 각주 위치는 문단 끝으로 갈 수 있습니다(화면에 "서식 확인 필요" 표시).
- AI 점검은 API 키를 넣었을 때만 동작합니다(아래 "AI 점검 켜기"). 없으면 "미실시"로 남고 나머지는 그대로 동작합니다.
- 비밀번호 재설정 링크는 메일 대신 서버 실행 창에 출력됩니다.
- 기본 설정은 내 컴퓨터에서 시험하는 용도입니다. 인터넷에 공개하려면 [배포 체크리스트](back/docs/NOTION_백엔드_가이드.md)를 먼저 따르세요.

## 폴더

```
back/          API 서버 (Node.js, Express, PostgreSQL) — 상세: back/docs/
front/docgit/  화면 (React, Vite)
samples/       확인용 예시 문서
```

## 사용한 외부 자료

Express, React, React Router, Vite, PostgreSQL(공식 Docker 이미지), pg, zod, jsonwebtoken, bcryptjs, multer, helmet, cors, express-rate-limit, JSZip, PDFKit (각 패키지의 오픈소스 라이선스), 글꼴 [Pretendard](https://github.com/orioncactus/pretendard) (SIL OFL 1.1). 개발에는 AI 코딩 도구(Claude Code)를 사용했습니다.
