-- 올린 파일을 DB 에 저장한다. 서버 디스크는 배포 환경(Render 무료 등)에서 재시작할 때 비워질 수 있다.
CREATE TABLE stored_files (
  key        text PRIMARY KEY,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
