# docgit 백엔드 가이드

> 문서 버전 관리·작성 보조 웹사이트의 서버(API)와 DB를 쓰고, 돌리고, 배포하는 방법을 정리한 문서입니다.
> 이 문서만 보고 처음부터 끝까지 따라 할 수 있게 썼습니다.

## 1. 한눈에 보기

| 항목 | 내용 |
|---|---|
| 언어·실행환경 | Node.js 22 이상 (JavaScript) |
| 웹 프레임워크 | Express 5 |
| DB | PostgreSQL 16 (Docker로 실행) |
| 파일 저장 | 서버 디스크 (`storage/` 폴더, Docker에서는 볼륨) |
| 로그인 | 아이디·비밀번호 → JWT 토큰 (헤더 `Authorization: Bearer 토큰`) |
| 기본 주소 | API `http://localhost:4000` / DB `localhost:5432` |
| 코드 위치 | `back/` 폴더 |

폴더 구조

```
back/
├─ src/
│  ├─ index.js          서버 시작 (DB 구조 자동 맞춤 → 서버 켜기)
│  ├─ app.js            주소(라우트) 연결
│  ├─ config.js         환경변수 읽기
│  ├─ db.js, migrate.js DB 연결, DB 구조 적용
│  ├─ routes/           API (auth, projects, versions, compare, feedback, files, checks)
│  ├─ services/         문서 처리 (hwpx, txt, 합치기 알고리즘, 점검, AI, PDF)
│  ├─ middleware/       로그인 확인, 오류 처리, 파일 업로드
│  └─ lib/              저장소, 버전 이름 붙이기, 오류 모양
├─ db/migrations/       DB 구조를 만드는 SQL (001_init.sql ...)
├─ test/                자동 시험 (42개)
├─ docker-compose.yml   DB(+API) 실행 설정
├─ Dockerfile           API 이미지 만드는 법
└─ .env.example         설정값 견본
```

## 2. 왜 이렇게 골랐나

**Node.js + Express**
- 프런트(React)와 같은 JavaScript라서 한 사람이 양쪽을 다룰 수 있고, 도구도 `npm` 하나로 통일됩니다.
- `.hwpx`가 "zip 안의 XML"이라서 JSZip으로 바로 읽고 쓸 수 있습니다. 한글 문서 합치기에 별도 프로그램이 필요 없습니다.
- 배포가 쉽습니다. Docker 이미지 하나로 어떤 서버·클라우드에도 올릴 수 있습니다.
- 대안으로 Python(FastAPI), Java(Spring)도 가능하지만, 이 프로젝트는 AI 모델을 직접 만들지 않고 외부 AI를 호출만 하므로 Python의 장점이 크지 않습니다. Spring은 학습·설정 부담이 큽니다.

**PostgreSQL**
- 버전이 "이전 버전 0~2개"로 이어지는 구조(그래프), 여러 표를 한 번에 저장하는 트랜잭션, 같은 파일 판단용 유일 값 등 관계형 DB가 잘 맞습니다.
- 무료이고 거의 모든 클라우드가 관리형 서비스로 제공합니다. 나중에 로컬 Docker DB를 클라우드 DB로 바꿀 때 `DATABASE_URL` 한 줄만 바꾸면 됩니다.

**ORM 없이 SQL 직접 사용**
- 쿼리가 눈에 보여서 발표·시연 때 설명하기 쉽고, DB 구조 파일(`db/migrations`)이 곧 설계서가 됩니다.

**설정은 전부 환경변수**
- 로컬·시험·운영에서 코드는 그대로이고 값만 바뀝니다. 배포할 때 가장 실수가 적은 방식입니다.

**AI는 필요한 곳에만**
- 합치기 판정, 문단 비교, 파일명·개인정보·숫자 점검은 모두 일반 코드입니다. 같은 입력이면 항상 같은 결과가 나옵니다.
- 과제 조건 충족·용어 통일·구조 제안만 외부 AI(Gemini 또는 Claude)에 맡기고, 키가 없거나 실패하면 "미실시"로 남기고 나머지는 그대로 동작합니다.

## 3. 처음 실행하기 (Windows)

준비물: Node.js 22.12 이상, Docker Desktop(실행 중이어야 함)

```powershell
cd back

# 1) 설정 파일 만들기 (처음 한 번)
copy .env.example .env

# 2) 패키지 설치 (처음 한 번)
npm install

# 3) DB 켜기 (Docker)
docker compose up -d db

# 4) 서버 켜기 (코드를 고치면 자동으로 다시 시작)
npm run dev
```

서버가 켜질 때 DB 표가 자동으로 만들어집니다. 정상이면 이렇게 보입니다.

```
migrated: 001_init.sql
docgit-api listening on :4000 (development)
```

확인: 브라우저에서 `http://localhost:4000/api/health` → `{"ok":true}`

DB와 서버를 모두 Docker로 켜고 싶다면

```powershell
docker compose up -d --build     # 켜기
docker compose logs -f api       # 서버 로그 보기
docker compose down              # 끄기 (데이터는 남음)
```

## 4. DB 다루기 (Docker)

### 4-1. 켜고 끄기

| 하고 싶은 일 | 명령 |
|---|---|
| DB만 켜기 | `docker compose up -d db` |
| 상태 보기 | `docker compose ps` |
| 끄기 (데이터 유지) | `docker compose down` |
| DB 로그 보기 | `docker compose logs db` |

### 4-2. DB 안을 직접 들여다보기

```powershell
docker compose exec db psql -U docgit -d docgit
```

들어가서 쓰는 명령

```sql
\dt                              -- 표 목록
\d versions                      -- 표 구조 보기
SELECT label, title, kind FROM versions;
SELECT count(*) FROM users;
\q                               -- 나가기
```

GUI 도구(DBeaver, TablePlus 등)로 볼 때 접속 정보: 호스트 `localhost`, 포트 `5432`, DB `docgit`, 사용자 `docgit`, 비밀번호 `docgit`

> 다른 프로그램이 이미 5432번 포트를 쓰고 있으면 `.env`에 `DB_PORT=5433`을 적고 `DATABASE_URL`의 포트도 `5433`으로 바꾸세요.

### 4-3. DB 초기화 (처음 상태로 되돌리기)

**데이터만 비우고 싶을 때 (표는 유지)**

```powershell
docker compose exec db psql -U docgit -d docgit -c "TRUNCATE users CASCADE"
```

사용자를 지우면 프로젝트·버전·의견 등이 모두 함께 지워집니다. 업로드된 파일은 `storage/` 폴더(또는 Docker 볼륨)에서 따로 지워야 합니다.

**DB를 통째로 새로 만들고 싶을 때**

```powershell
docker compose exec db psql -U docgit -d postgres -c "DROP DATABASE docgit WITH (FORCE)"
docker compose exec db psql -U docgit -d postgres -c "CREATE DATABASE docgit"
cd back
npm run migrate                  # 표 다시 만들기
```

**Docker 볼륨까지 전부 지우고 완전히 처음부터 (DB와 업로드 파일 모두 삭제됨, 되돌릴 수 없음)**

```powershell
docker compose down -v
docker compose up -d db
npm run migrate
```

### 4-4. 백업과 복원

```powershell
# 백업: DB 안에서 파일을 만든 뒤 내 컴퓨터로 복사 (한글이 깨지지 않는 방법)
docker compose exec -T db sh -c "pg_dump -U docgit docgit > /tmp/backup.sql"
docker compose cp db:/tmp/backup.sql ./backup.sql

# 복원: 비어 있는 DB(표가 없는 상태)에 넣기 -- 4-3의 "DB를 통째로 새로 만들기" 직후에 하세요
docker compose cp ./backup.sql db:/tmp/backup.sql
docker compose exec -T db sh -c "psql -U docgit -d docgit -q -f /tmp/backup.sql"
```

> PowerShell에서 `pg_dump ... > backup.sql`처럼 `>`로 저장하면 파일이 UTF-16으로 저장되어 한글이 깨집니다. 위처럼 DB 안에서 만든 파일을 복사하세요.

업로드한 파일도 함께 보관해야 합니다. Docker로 실행했다면 `docker volume ls`에서 `docgit_storage` 볼륨이 파일이 저장된 곳입니다.

### 4-5. DB 구조를 바꾸고 싶을 때 (마이그레이션)

표나 칸을 추가·수정할 때는 **기존 SQL 파일을 고치지 말고** 새 파일을 추가합니다.

1. `db/migrations/002_이름.sql` 파일을 만듭니다. (번호가 이름 순서대로 한 번씩만 적용됩니다.)
2. 예: `ALTER TABLE projects ADD COLUMN description text;`
3. `npm run migrate`를 실행하거나 서버를 다시 켜면 적용됩니다.

적용된 파일 목록은 `schema_migrations` 표에서 확인할 수 있습니다.

### 4-6. 표 설명

| 표 | 하는 일 |
|---|---|
| `users` | 사용자 (아이디, 이름, 이메일, 암호화된 비밀번호) |
| `password_resets` | 비밀번호 재설정 링크 (1시간 유효, 한 번만 사용) |
| `projects` | 프로젝트 (이름, 팀장, AI 사용 여부) |
| `project_members` | 구성원 (프로젝트–사용자, 팀장/팀원) — 초대받은 사람만 문서를 열 수 있음 |
| `invite_links` | 초대 링크 (프로젝트당 하나, 7일 유효, 새로 만들면 이전 링크는 못 씀) |
| `versions` | 버전 (이름 V1·V2-A, 원본 파일 정보, 내용 확인값, 올린 사람·시각) |
| `version_parents` | 이전 버전 연결 (첫 버전 0개, 일반 버전 1개, 합친 버전 2개) |
| `paragraphs` | 버전의 문단 (파일에서 추출한 글) |
| `merge_records` | 합치기 기록 (어떤 문단을 자동/직접 처리했는지) |
| `attachments` | 버전에 붙인 발표자료(.pptx)·제출본(.pdf), PDF 변환본 |
| `feedback` | 의견 (드래그한 글, 문단 범위, 반영 상태, 반영한 버전) |
| `project_files` | 자료 보관 (사진·참고 파일) |
| `check_results` | 점검 결과 (코드 점검·AI 점검 같은 표, 어느 버전 기준인지, 확인 상태) |
| `ai_usage` | 하루 AI 호출 횟수 |

## 5. 환경변수 (`.env`)

| 이름 | 기본값 | 설명 |
|---|---|---|
| `NODE_ENV` | development | 운영에서는 `production` |
| `PORT` | 4000 | 서버 포트 |
| `DATABASE_URL` | postgres://docgit:docgit@localhost:5432/docgit | DB 주소 |
| `RUN_MIGRATIONS` | true | 서버 시작 시 DB 구조 자동 적용 (끄려면 `false`) |
| `JWT_SECRET` | 개발용 값 | **운영에서는 필수**. 길고 무작위인 값 (`openssl rand -hex 32`) |
| `JWT_EXPIRES_IN` | 7d | 로그인 유지 기간 |
| `CORS_ORIGINS` | http://localhost:5173 | 프런트 주소 (쉼표로 여러 개) |
| `APP_URL` | http://localhost:5173 | 비밀번호 재설정 링크에 들어갈 프런트 주소 |
| `STORAGE_DIR` | ./storage | 업로드 파일 저장 폴더 |
| `MAX_FILE_MB` | 20 | 파일 1개 최대 크기 |
| `PROJECT_QUOTA_MB` | 200 | 프로젝트당 저장 공간 한도 |
| `GEMINI_API_KEY` | (비움) | 있으면 Gemini 로 AI 점검 (우선) |
| `ANTHROPIC_API_KEY` | (비움) | Gemini 키가 없을 때 Claude 로 점검. 둘 다 없으면 "미실시" |
| `AI_MODEL` | Gemini: gemini-flash-lite-latest / Claude: claude-haiku-5-5 | AI 점검에 쓸 모델 |
| `AI_DAILY_LIMIT` | 5 | 1인 하루 AI 점검 횟수 |

## 6. API 명세

### 6-1. 공통 규칙

- 기본 주소: `/api`
- 요청·응답은 JSON입니다. 파일 올리기만 `multipart/form-data`입니다.
- 로그인이 필요한 API는 헤더에 `Authorization: Bearer 토큰`을 붙입니다.
- 프로젝트 안의 모든 API(`/api/projects/:pid/...`)는 **구성원만** 쓸 수 있습니다. 구성원이 아니면 프로젝트가 있는지 알려 주지 않고 `404`를 돌려줍니다.
- `:pid`는 프로젝트 ID(UUID), `:label`은 화면에 보이는 버전 이름(`V1`, `V2-A`, `V3` ...)입니다.
- 문단 번호는 화면용으로 **1부터** 시작합니다. (`paraFrom`, `paraTo`, `paraIndex`, `index`)
- 시각은 ISO 형식(UTC)으로 내려갑니다. 화면에서 한국 시간으로 바꿔 보여 주세요.

실패했을 때 응답 모양은 항상 같습니다.

```json
{ "error": { "code": "unresolved_conflicts", "message": "아직 고르지 않은 충돌이 1개 있습니다." } }
```

| HTTP | code 예시 | 뜻 |
|---|---|---|
| 400 | `validation`, `parent_required`, `unresolved_conflicts`, `unsupported_type`, `unreadable_file`, `not_readable`, `unsupported_conversion`, `ai_disabled`, `same_version`, `manual_not_allowed`, `paragraph_out_of_range`, `no_common_base` | 입력이 올바르지 않음 / 할 수 없는 조합 |
| 401 | `unauthorized`, `rate_limited(429)` | 로그인 필요·만료 / 요청 과다 |
| 403 | `forbidden` | 권한 없음 (예: 팀장만 가능) |
| 404 | `not_found` | 없음 (구성원이 아닌 프로젝트 포함) |
| 409 | `conflict`, `duplicate`, `already_member` | 이미 있음 |
| 413 | `file_too_large`, `quota_exceeded` | 파일이 크거나 저장 공간이 가득 참 |
| 500 | `internal` | 서버 문제 |

### 6-2. 로그인·가입

| 메서드 | 주소 | 로그인 | 설명 |
|---|---|---|---|
| POST | `/auth/signup` | X | 가입 |
| POST | `/auth/login` | X | 로그인 (아이디는 대소문자 구분 안 함) |
| POST | `/auth/forgot` | X | 비밀번호 재설정 링크 요청 (항상 202, 가입 여부는 알려 주지 않음) |
| POST | `/auth/reset` | X | 링크의 토큰으로 새 비밀번호 설정 |
| GET | `/me` | O | 내 정보 |

가입 요청

```json
{ "name": "홍길동", "username": "gildong_1", "email": "a@example.com", "password": "8자이상" }
```

- `username`: 영문·숫자·밑줄 4~20자 / `password`: 8~72자
- 응답 `201`: `{ "token": "...", "user": { "id", "username", "name", "email" } }`


로그인 요청 `{ "username": "gildong_1", "password": "..." }` → 응답 `200` 가입과 같은 모양, 틀리면 `401`

비밀번호 재설정: `POST /auth/forgot {username, email}` → 메일로 `APP_URL/reset-password?token=...` 링크 발송 → `POST /auth/reset {token, password}`
(현재 메일 발송은 서버 로그에 출력하는 자리표시입니다. 배포 전에 `src/lib/mail.js`를 실제 메일 발송으로 바꿔야 합니다.)

### 6-3. 프로젝트·구성원

| 메서드 | 주소 | 권한 | 설명 |
|---|---|---|---|
| GET | `/projects` | 로그인 | 내 프로젝트 목록 |
| POST | `/projects` | 로그인 | 만들기 `{ name, aiEnabled? }` (초대는 만든 뒤 따로) |
| GET | `/projects/:pid` | 구성원 | 상세 + 저장 공간 사용량 |
| PATCH | `/projects/:pid` | 팀장 | 이름·AI 사용 여부 변경 `{ name?, aiEnabled? }` |
| DELETE | `/projects/:pid` | 팀장 | 삭제 (버전·파일·의견 모두 삭제, `204`) |
| GET | `/projects/:pid/members` | 구성원 | 구성원 목록 |
| POST | `/projects/:pid/members` | 팀장 | **아이디로 초대** `{ username }` → 바로 구성원이 됨 (`@` 붙여도 되고 대소문자 구분 안 함) |
| DELETE | `/projects/:pid/members/:userId` | 팀장 | 내보내기 (팀장은 불가) |
| GET | `/projects/:pid/invite-link` | 팀장 | 지금 쓸 수 있는 초대 링크 `{ link: { token, expiresAt } 또는 null }` |
| POST | `/projects/:pid/invite-link` | 팀장 | **초대 링크 만들기** (이미 있으면 새로 바꿈, 이전 링크는 바로 무효) |
| DELETE | `/projects/:pid/invite-link` | 팀장 | 링크 끄기 |
| GET | `/invites/:token` | 로그인 | 링크로 들어온 사람에게 프로젝트 이름·인원 보여 주기 `{ project, alreadyMember, projectId }` |
| POST | `/invites/:token/accept` | 로그인 | **참여하기** → 구성원이 됨 `{ projectId }` (이미 구성원이어도 같은 응답) |

초대 방법 두 가지
- 아이디로 초대: 이미 가입한 사람의 아이디를 입력하면 바로 구성원이 됩니다. 없는 아이디면 `404`, 이미 구성원이면 `409 already_member`
- 초대 링크: 팀장이 링크를 만들어 공유하면, 받은 사람이 **로그인한 뒤** `참여하기`를 눌러 구성원이 됩니다. 링크 주소는 프런트가 `프런트주소/join/토큰`으로 만듭니다. 없는 링크·만료된 링크·꺼진 링크는 모두 같은 `404`(구분해서 알려 주지 않음)
- 로그인하지 않은 사람이 링크를 열면 로그인(또는 가입) 화면으로 갔다가 끝나면 그 링크로 돌아옵니다.

프로젝트 항목 모양

```json
{ "id": "uuid", "name": "팀 프로젝트 보고서", "role": "owner", "aiEnabled": true,
  "memberCount": 3, "versionCount": 4, "openFeedback": 2,
  "createdAt": "...", "updatedAt": "..." }
```

`GET /projects/:pid`의 `usage`: `{ "usedBytes": 1234, "quotaBytes": 209715200 }` → 구성원·설정 화면의 저장 공간 막대에 사용

### 6-4. 버전

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/projects/:pid/versions` | 버전 목록 (최신순). 버전 트리는 `parents`로 그립니다. |
| POST | `/projects/:pid/versions` | 문서 올리기 (multipart) |
| GET | `/projects/:pid/versions/:label` | 상세 (본문 문단, 첨부, 합치기 기록, 의견 수) |
| GET | `/projects/:pid/versions/:label/file` | 원본 파일 내려받기 |
| POST | `/projects/:pid/versions/:label/revert` | 이 버전 내용으로 되돌리기 (새 버전 생성) |
| POST | `/projects/:pid/versions/:label/attachments` | 발표자료·제출본 첨부 (multipart, .pdf .pptx) |
| POST | `/projects/:pid/versions/:label/convert` | `.txt` `.md` → PDF 변환 후 첨부로 저장 `{ format: "pdf" }` |
| GET | `/projects/:pid/attachments/:id/download` | 첨부 내려받기 |

**문서 올리기** 폼 필드: `file`(필수), `parent`(이전 버전 이름, 첫 버전이면 생략), `title`(설명, 선택)

- 올릴 수 있는 형식: `.hwpx .hwp .txt .md .docx` / 20MB 이하
- 이전 버전은 0개(첫 버전) 또는 1개입니다. 프로젝트에 버전이 이미 있는데 `parent`를 생략하면 `400 parent_required`
- 내용이 `parent`와 완전히 같으면 새 버전을 만들지 않고 `200 { duplicated: true }`로 기존 버전을 돌려줍니다. (파일명이 같아도 내용이 다르면 새 버전)
- 이름 붙이기: V1 → V2 → V3 ... 같은 번호가 생기면 `-A`, `-B`가 붙고 먼저 있던 것도 `V2-A`로 바뀝니다. **이름은 바뀔 수 있으니 저장해 둘 ID는 `id`(UUID)를 쓰세요.**
- 응답 `201`: `{ "version": {...}, "duplicated": false }`

버전 항목 모양

```json
{ "id": "uuid", "label": "V3", "title": "V2-A와 V2-B 합침", "kind": "merge",
  "originalName": "report_합침.hwpx", "ext": "hwpx", "sizeBytes": 412000,
  "extractStatus": "done", "createdAt": "...",
  "createdBy": { "id": "uuid", "username": "gildong_1", "name": "홍길동" },
  "parents": ["V2-A", "V2-B"],
  "attachments": [ { "id": "uuid", "name": "제출본_v3.pdf", "ext": "pdf", "sizeBytes": 1100000, "createdAt": "..." } ] }
```

- `kind`: `first`(첫 버전) / `revision`(수정본) / `merge`(합친 버전) / `revert`(되돌림)
- `extractStatus`: `done`(본문 읽음) / `empty`(본문 없음) / `unsupported`(추출 불가 형식, .hwp)

**상세** 응답: `{ version, children: ["V4"], paragraphs: [{ index, kind, text }], merge: { base, a, b, log } | null, feedback: { open, total } }`
(`kind`: `text` / `table` / `image`)

**되돌리기** `POST .../versions/V2-A/revert` (본문 `{ "parent": "V3" }` 선택) → 새 버전 `201`. 기존 버전은 지워지지 않고, 지금까지의 마지막 버전(또는 `parent`)에서 이어지는 같은 내용의 새 버전이 생깁니다.

### 6-5. 비교·합치기

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/projects/:pid/compare?a=V2-A&b=V2-B&base=V1` | 문단별 판정 (`base`는 생략 가능) |
| POST | `/projects/:pid/compare/merge` | 합쳐서 새 버전으로 저장 |

비교 응답

```json
{
  "mode": "three_way",            // 출처가 다르면 "pair" (비교만)
  "base": "V1", "a": "V2-A", "b": "V2-B",
  "canMerge": true,
  "reason": null,                 // 합칠 수 없으면 { code, message }
  "summary": { "keep": 2, "auto": 2, "conflict": 1 },
  "rows": [
    { "id": 0, "kind": "keep",     "baseStart": 1, "baseEnd": 1, "base": ["..."], "result": ["..."] },
    { "id": 1, "kind": "a",        "baseStart": 2, "baseEnd": 2, "base": ["..."], "result": ["수정된 문단"] },
    { "id": 2, "kind": "conflict", "baseStart": 3, "baseEnd": 3, "base": ["..."], "a": ["A안"], "b": ["B안"], "manualAllowed": true },
    { "id": 4, "kind": "b",        "baseStart": 5, "baseEnd": 5, "base": ["..."], "result": ["수정된 문단"] }
  ]
}
```

- `kind`: `keep`(그대로) / `a` / `b`(한쪽만 수정, 자동 반영) / `same`(같은 내용으로 수정) / `conflict`(충돌, 직접 선택) / `changed`(`pair` 모드에서 바뀐 곳)
- `baseStart`는 원본의 문단 번호(1부터)입니다. 문단이 새로 끼어든 경우 `baseEnd < baseStart`이고 `base`가 빈 배열입니다.
- 합칠 수 있는 조건: 두 버전이 **같은 한 버전에서 바로 갈라져 나왔고**, 같은 형식의 `.hwpx` `.txt` `.md`일 때만 `canMerge: true`입니다. 아니면 `reason.code`가 `no_common_base` / `not_siblings` / `format_not_mergeable`입니다.
- 같은 두 버전은 몇 번을 비교해도 결과가 같습니다. (AI를 쓰지 않음)

합치기 요청

```json
{
  "a": "V2-A", "b": "V2-B", "title": "합침(선택)",
  "choices": {
    "2": { "pick": "manual", "text": "직접 쓴 문단" }     // "a" | "b" | "manual"
  }
}
```

- `choices`의 키는 충돌 행의 `id`입니다. 충돌이 하나라도 남아 있으면 `400 unresolved_conflicts`로 저장되지 않습니다.
- 표·그림이 든 충돌 문단은 `manual`을 쓸 수 없습니다 (`manualAllowed: false`). `a` 또는 `b` 전체 중에서 고릅니다.
- 결과는 `a` 버전의 파일을 바탕으로 만들고, 새 버전(`kind: merge`, 이전 버전 2개)과 합치기 기록 `log`를 돌려줍니다 (`201`).
- `.hwpx`를 합칠 때 글자 모양·각주 위치가 달라질 수 있는 문단은 `log`에 `{ "how": "format_check", "para": 3 }`으로 남습니다. 화면에는 “서식 확인 필요”로 표시합니다.
- `log` 예: `[{ "row": 1, "baseStart": 1, "how": "auto_a" }, { "row": 2, "how": "manual" }, { "row": 4, "how": "auto_b" }]`

### 6-6. 피드백 (의견)

의견은 본문에서 드래그한 글(`quote`)과 문단 범위를 함께 저장합니다. 글자 수 제한은 없습니다. (한 번에 최대 2만 자까지만 막습니다.)

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/projects/:pid/feedback?version=V3&state=open` | 프로젝트 전체 의견 (거르기 선택) |
| GET | `/projects/:pid/versions/:label/feedback` | 한 버전의 의견 |
| POST | `/projects/:pid/versions/:label/feedback` | 의견 쓰기 |
| PATCH | `/projects/:pid/feedback/:id` | 상태 변경 / 내용 수정 |
| DELETE | `/projects/:pid/feedback/:id` | 삭제 (쓴 사람 또는 팀장) |

의견 쓰기

```json
{ "paraFrom": 3, "paraTo": 3, "quote": "응답자는 42명이다", "body": "비율 설명도 확인해 주세요." }
```

- 문서 전체에 대한 의견이면 `paraFrom`, `paraTo`, `quote`를 생략합니다.
- 상태: `open`(미반영) / `done`(반영 완료) / `dismissed`(반영 안 함)
- 상태 변경 `{ "state": "done", "doneInVersion": "V3" }` — 반영한 버전이 기록됩니다. 다시 `open`으로 바꾸면 기록이 지워집니다.
- 내용(`body`) 수정은 쓴 사람만 가능합니다.

의견 항목 모양

```json
{ "id": "uuid", "version": "V3", "paraFrom": 3, "paraTo": 3, "quote": "응답자는 42명이다",
  "body": "...", "state": "open", "doneInVersion": null,
  "createdBy": { "id": "uuid", "username": "...", "name": "..." }, "createdAt": "...", "updatedAt": "..." }
```

### 6-7. 자료 보관

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/projects/:pid/files` | 목록 |
| POST | `/projects/:pid/files` | 올리기 (multipart `file`, 20MB 이하) |
| GET | `/projects/:pid/files/:id/download` | 내려받기 (항상 다운로드로만 내려줌) |
| DELETE | `/projects/:pid/files/:id` | 삭제 (올린 사람 또는 팀장) |

- 이미지는 `category: "photo"`, 그 밖은 `"reference"`로 자동 분류됩니다. 실행 파일(.exe .bat .sh 등)은 올릴 수 없습니다.

### 6-8. 제출 점검

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/projects/:pid/versions/:label/checks` | 이 버전의 가장 최근 결과 `{ basic: [...], ai: [...] }` |
| POST | `/projects/:pid/versions/:label/checks/basic` | 기본 점검 실행 (코드) |
| POST | `/projects/:pid/versions/:label/checks/ai` | AI 점검 실행 |
| PATCH | `/projects/:pid/checks/:id` | 지적이 맞는지 확인 `{ "review": 값 }` (`confirmed` / `rejected` / `unreviewed`) |

기본 점검 요청 `{ "filenameRule": "과제명_학번_이름", "allowedExts": ["hwpx", "pdf"] }` (둘 다 선택)
- 파일 이름 형식 확인(`_`로 나눈 칸 수, “학번” 자리는 숫자), 허용 형식 확인. 버전에 첨부한 `.pdf`도 같은 규칙으로 확인
- 분량 조건 `minChars` `maxChars`(선택, 공백 포함 글자 수)
- 주민등록번호·전화번호 형태의 글자 찾기 (결과에는 가려서 표시: `010-****-5678`)
- 같은 단위 숫자가 문서 안에서 서로 다른지 확인 (예: 42명 / 58명)

AI 점검 요청 `{ "condition": "과제 조건 글 (1~2,000자)" }`
- 외부 AI에는 문단 번호·본문과 과제 조건만 보내고, 주민등록번호·전화번호 형태의 글자는 가려서 보냅니다.
- 없는 문단 번호를 가리키는 지적은 버립니다. 본문은 절대 자동으로 고치지 않습니다.
- 실패하거나 하루 한도를 넘기거나 키가 없으면 에러 대신 `200 { "status": "skipped", "reason": "not_configured" | "daily_limit" | "error" }`를 돌려줍니다. 이때는 기본 점검 결과만 보여 주면 됩니다.
- 성공: `201 { "status": "done", "results": [...], "remainingToday": 4 }`
- 프로젝트에서 외부 AI를 끄면(`aiEnabled: false`) `400 ai_disabled`

점검 결과 항목 모양

```json
{ "id": "uuid", "version": "V3", "source": "code", "kind": "개인정보",
  "status": "fail", "detail": "전화번호 형태의 글자가 있습니다. 010-****-5678",
  "paraIndex": 4, "review": "unreviewed", "aiConfig": null, "createdAt": "..." }
```

- `source`: `code` / `ai`, `status`: `pass` / `fail` / `warn`, `review`: `unreviewed`(처음 상태) / `confirmed`(맞음) / `rejected`(틀림)
- `paraIndex`: 근거 문단(1부터), 파일 전체에 대한 결과면 `null`
- `aiConfig`: AI 결과를 만든 모델과 질문 방식 번호(예: `claude-haiku-5-5/P1`). 같은 문서인데 결과가 달라지면 이 값으로 원인을 찾습니다.
- 점검 결과는 항상 어느 버전 기준인지(`version`) 함께 내려갑니다. 새 버전이 올라오면 화면에 "V3 기준 결과"처럼 표시하세요.

## 7. 프런트 연결할 때 알아둘 점

화면 값 ↔ API 값 대응

| 화면에 보이는 말 | API 값 |
|---|---|
| 미반영 / 반영 완료 / 반영 안 함 | `open` / `done` / `dismissed` |
| 그대로 / 수정본 1 반영 / 수정본 2 반영 / 같은 수정 / 직접 선택 | `keep` / `a` / `b` / `same` / `conflict` |
| 수정본 / 합친 버전 / 되돌림 | `revision` / `merge` / `revert` |
| 통과 / 불일치·발견 / 확인 필요 | `pass` / `fail` / `warn` |
| 미확인 / 맞음 / 틀림 | `unreviewed` / `confirmed` / `rejected` |
| 합치기 선택 (수정본 1 / 수정본 2 / 직접 쓰기) | `a` / `b` / `manual` |

- 버전 트리의 줄(lane) 배치는 화면에서 `parents`로 계산합니다. 서버는 이전 버전 정보만 줍니다.
- 로그인 토큰은 프런트가 보관하고 모든 요청 헤더에 붙입니다. 서버는 토큰이 만료되면 `401`을 돌려주니, 그때 로그인 화면으로 보내면 됩니다.
- 프런트 개발 서버(`http://localhost:5173`)에서 API를 부르려면 `CORS_ORIGINS`에 그 주소가 들어 있어야 합니다. (기본값에 들어 있음)
- 파일 올리기는 `FormData`로 보내고, 파일 필드 이름은 항상 `file`입니다.

## 7-1. 프런트와 함께 켜기

```powershell
# 터미널 1: DB + 서버
cd back
docker compose up -d db
npm run dev

# 터미널 2: 프런트
cd front/docgit
npm run dev
```

- 프런트 개발 서버는 `/api` 요청을 자동으로 `http://localhost:4000`(서버)으로 전달합니다. 그래서 개발 중에는 따로 설정할 것이 없습니다.
- 5173번 포트를 다른 프로그램이 쓰고 있으면 프런트가 5174, 5175...로 열립니다. 터미널에 나오는 주소로 접속하세요.
- 서버 주소가 다른 곳(예: 배포한 서버)이면 프런트를 만들 때 `VITE_API_URL=https://api.내도메인.com` 환경변수를 넣고 `npm run build` 하세요.
- 로그인 정보는 브라우저에 저장됩니다. 서버가 응답하지 않을 때는 로그아웃되지 않고 "서버에 연결할 수 없습니다"와 "다시 시도" 버튼이 나옵니다.

## 8. 시험 (자동 테스트)

```powershell
cd back
docker compose up -d db      # DB가 켜져 있어야 함
npm test
```

- 시험 전용 DB(`docgit_test`)를 따로 만들어 쓰므로 실제 데이터는 건드리지 않습니다.
- 가입 → 프로젝트 → 업로드 → 비교 → 합치기 → 되돌리기 → 첨부·PDF 변환 → 의견 → 점검 → 삭제까지 42개 시험이 들어 있습니다.

## 9. 배포 가이드

### 9-1. 배포 전에 꼭 바꿀 것 (체크리스트)

- [ ] `JWT_SECRET`을 길고 무작위인 값으로 (설정하지 않으면 운영 모드에서 서버가 시작되지 않습니다)
- [ ] `DB_PASSWORD`(또는 `DATABASE_URL`의 비밀번호)를 기본값 `docgit`이 아닌 값으로
- [ ] `CORS_ORIGINS`, `APP_URL`을 실제 프런트 주소로
- [ ] DB 포트(5432)를 인터넷에 열지 않기 (API 컨테이너만 접근하게)
- [ ] HTTPS 적용 (도메인 + 인증서)
- [ ] 업로드 파일과 DB 백업 계획
- [ ] 비밀번호 찾기 메일: `src/lib/mail.js`를 실제 메일 발송으로 교체
- [ ] AI 점검을 쓰려면 `ANTHROPIC_API_KEY`와 `AI_DAILY_LIMIT` 설정

### 9-2. 방법 A — 서버 한 대에 Docker Compose (가장 쉬움, 추천)

로컬과 똑같이 `docker compose`로 올리는 방식입니다. 업로드 파일이 서버 디스크 볼륨에 그대로 저장되어 코드를 바꿀 필요가 없습니다.

1. 가상서버를 하나 준비합니다. (AWS Lightsail, Oracle Cloud 무료 서버, 네이버 클라우드 등 / 2GB 메모리면 충분)
2. 서버에 Docker를 설치하고 `back/` 폴더를 올립니다. (`git clone` 또는 복사)
3. `.env`에 운영 값을 적습니다. (JWT_SECRET, DB_PASSWORD, CORS_ORIGINS, APP_URL 등)
4. `docker compose up -d --build`
5. HTTPS는 앞에 Caddy를 두면 인증서가 자동으로 발급됩니다. (도메인이 서버 IP를 가리키고 있어야 함)

```
# Caddyfile 예시: api.내도메인.com 으로 오는 요청을 API 컨테이너로 전달
api.내도메인.com {
  reverse_proxy localhost:4000
}
```

프런트는 `npm run build`로 만든 정적 파일을 Vercel, Netlify, Cloudflare Pages 등에 올리면 됩니다. (프런트 환경변수에 API 주소 지정)

### 9-3. 방법 B — 관리형 서비스 (Render, Railway, Fly.io 등)

- API: 이 `Dockerfile`로 웹 서비스를 만들고 환경변수를 입력합니다.
- DB: 같은 서비스의 관리형 PostgreSQL을 만들고 `DATABASE_URL`로 연결합니다. (서버 시작 시 표가 자동으로 만들어짐)
- **주의: 무료 플랜은 서버 디스크가 재시작 때 지워집니다.** 업로드 파일이 사라지므로 아래 중 하나가 필요합니다.
  - 유료 영구 디스크(볼륨)를 붙인다. `STORAGE_DIR`을 그 경로로 지정.
  - 파일 저장소를 S3 호환 서비스(AWS S3, Cloudflare R2)로 바꾼다. 파일 저장 코드가 `src/lib/storage.js` 한 곳에 모여 있어 이 파일만 바꾸면 됩니다.

### 9-4. 운영 중에 알아둘 것

- 서버를 새 버전으로 바꿔도 DB 표는 서버가 켜질 때 자동으로 맞춰집니다 (`db/migrations`에 새 파일을 추가하는 방식).
- 서버가 여러 대로 늘어나면 로그인 시도 제한(메모리 방식)과 파일 저장(서버 디스크)을 공유 방식으로 바꿔야 합니다. 지금 규모(서버 1대)에서는 문제없습니다.
- 상태 확인 주소 `/api/health`를 배포 서비스의 헬스체크에 지정하세요. (Docker 이미지에는 이미 설정되어 있음)

## 10. 지금 알려진 한계

| 항목 | 내용 |
|---|---|
| `.hwp` | 본문을 읽지 못합니다. 보관·이력만 되고, 한글에서 `.hwpx`로 저장해 올리도록 안내합니다. |
| `.hwpx` 합치기 서식 | 글자만 바꾸고 문단 모양은 바탕 파일(수정본 1)을 따릅니다. 바뀐 문단의 글자 모양은 첫 글자 모양으로 통일될 수 있습니다. 새 문단은 앞 문단 모양을 따릅니다. 표·그림은 셀 단위가 아니라 문단 전체를 수정본 1·2 중에서 고릅니다. |
| 실제 한글 파일 시험 | 한글 2022에서 만든 `.hwpx`(머리말·각주·표·그림)를 합친 뒤 한글에서 열어 확인했습니다. 시험 파일은 `samples/`에 있습니다. 다단·글상자·수식 등은 확인하지 않았습니다. |
| `.docx` | 비교만 가능합니다. 합치기는 하지 않습니다(워드의 공동 편집 사용). |
| PDF 변환 | `.txt` `.md`만 서버에서 변환합니다. `.hwpx`는 한글에서 PDF로 저장해 첨부해야 합니다. |
| 메일 | 비밀번호 찾기 메일은 아직 서버 로그에만 출력됩니다. |
| AI 점검 | Gemini 키로 실제 호출을 확인했습니다. Claude 는 가짜 응답으로만 시험했습니다. 지적의 정확도는 체계적으로 평가하지 않았습니다. |
| 로그아웃 | 토큰은 만료 전까지 유효합니다. 프런트에서 토큰을 지우는 방식입니다. |
