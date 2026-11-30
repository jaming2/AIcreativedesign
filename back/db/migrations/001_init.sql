-- docgit 초기 DB 구조
-- 모든 기록은 파일명·제목과 별도인 ID(uuid)로 연결한다. 화면에 보이는 V1, V2-A 같은 이름은 versions.label.

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL,
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_key ON users (lower(username));
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE password_resets (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);

CREATE TABLE projects (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  owner_id   uuid NOT NULL REFERENCES users(id),
  ai_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 초대받은 사람만 문서를 열 수 있다
CREATE TABLE project_members (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

-- 아직 가입하지 않은 사람에게 보낸 초대. 가입하면 자동으로 구성원이 된다.
CREATE TABLE invitations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  email      text NOT NULL,
  invited_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX invitations_project_email_key ON invitations (project_id, lower(email));

CREATE TABLE versions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label          text NOT NULL,               -- V1, V2-A, V3 ... (프로젝트 안에서 겹치지 않음)
  title          text NOT NULL DEFAULT '',
  kind           text NOT NULL CHECK (kind IN ('first', 'revision', 'merge', 'revert')),
  original_name  text NOT NULL,
  ext            text NOT NULL,
  size_bytes     bigint NOT NULL,
  content_hash   text NOT NULL,               -- 파일 내용이 같은지 비교하는 값(sha256)
  storage_key    text NOT NULL,
  extract_status text NOT NULL CHECK (extract_status IN ('done', 'empty', 'unsupported')),
  created_by     uuid NOT NULL REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, label)
);
CREATE INDEX versions_project_idx ON versions (project_id, created_at DESC);

-- 이전 버전: 첫 버전 0개, 일반 버전 1개, 합친 버전 2개
CREATE TABLE version_parents (
  version_id uuid NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  parent_id  uuid NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  position   smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (version_id, parent_id)
);

-- 버전 안의 문단. 파일에서 추출해 저장한다.
CREATE TABLE paragraphs (
  version_id uuid NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  idx        int  NOT NULL,                   -- 0부터 시작. 화면에는 idx+1 문단으로 보인다
  kind       text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'table', 'image')),
  text       text NOT NULL,
  PRIMARY KEY (version_id, idx)
);

-- 합치기 기록: 어떤 문단을 어떻게 처리했는지
CREATE TABLE merge_records (
  version_id uuid PRIMARY KEY REFERENCES versions(id) ON DELETE CASCADE,
  base_id    uuid NOT NULL REFERENCES versions(id),
  a_id       uuid NOT NULL REFERENCES versions(id),
  b_id       uuid NOT NULL REFERENCES versions(id),
  log        jsonb NOT NULL
);

-- 버전에 붙이는 발표자료(.pptx)·제출본(.pdf). 읽기 전용.
CREATE TABLE attachments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  name       text NOT NULL,
  ext        text NOT NULL,
  size_bytes bigint NOT NULL,
  storage_key text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 의견. 본문에서 드래그한 글(quote)과 문단 범위를 함께 저장한다.
CREATE TABLE feedback (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  para_from  int,                             -- 1부터 시작하는 문단 번호. 문서 전체 의견이면 NULL
  para_to    int,
  quote      text NOT NULL DEFAULT '',
  body       text NOT NULL,
  state      text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'done', 'dismissed')),
  done_in_version_id uuid REFERENCES versions(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((para_from IS NULL) = (para_to IS NULL)),
  CHECK (para_from IS NULL OR (para_from >= 1 AND para_to >= para_from))
);
CREATE INDEX feedback_project_idx ON feedback (project_id, created_at DESC);

-- 사진·참고 파일 (자료 보관)
CREATE TABLE project_files (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       text NOT NULL,
  category   text NOT NULL CHECK (category IN ('photo', 'reference')),
  mime       text NOT NULL,
  size_bytes bigint NOT NULL,
  storage_key text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 코드 검사와 AI 점검 결과. 같은 표에 저장하고 source 로만 구분한다.
-- version_id 를 함께 남겨, 새 버전이 올라오면 "V3 기준 결과"로 표시할 수 있다.
CREATE TABLE check_results (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  run_id     uuid NOT NULL,
  source     text NOT NULL CHECK (source IN ('code', 'ai')),
  kind       text NOT NULL,
  status     text NOT NULL CHECK (status IN ('pass', 'fail', 'warn')),
  detail     text NOT NULL,
  para_idx   int,                             -- 근거 문단(0부터). 파일 전체에 대한 결과면 NULL
  review     text NOT NULL DEFAULT 'unreviewed' CHECK (review IN ('unreviewed', 'confirmed', 'rejected')),
  ai_config  text,                            -- 사용한 AI 모델과 질문 방식 번호 (어떤 설정에서 나온 결과인지 추적)
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX check_results_version_idx ON check_results (version_id, created_at DESC);

-- 하루 AI 호출 횟수 제한용
CREATE TABLE ai_usage (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     date NOT NULL,
  count   int  NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
