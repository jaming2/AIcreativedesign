-- 초대 방식 변경: 이메일 초대(invitations)를 없애고, 아이디로 바로 추가 + 초대 링크 두 가지로 한다.
DROP TABLE invitations;

-- 프로젝트마다 활성 초대 링크는 하나. 새로 만들면 이전 링크는 못 쓰게 된다. 팀장이 끄거나 만료되면 사용할 수 없다.
CREATE TABLE invite_links (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  token      text NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
