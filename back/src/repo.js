import { config } from './config.js'
import { notFound, tooLarge } from './lib/errors.js'

// 여러 경로에서 함께 쓰는 조회 함수들. db 는 pool 이나 트랜잭션 client 둘 다 가능하다.

export async function findVersion(db, projectId, label) {
  const { rows } = await db.query('SELECT * FROM versions WHERE project_id = $1 AND label = $2', [projectId, label])
  if (!rows[0]) throw notFound(`버전 ${label} 을(를) 찾을 수 없습니다.`)
  return rows[0]
}

export async function versionParagraphs(db, versionId) {
  const { rows } = await db.query('SELECT idx, kind, text FROM paragraphs WHERE version_id = $1 ORDER BY idx', [versionId])
  return rows
}

/** 버전 행들을 화면용 모양(이전 버전, 첨부, 올린 사람 포함)으로 바꾼다 */
export async function versionDtos(db, versions) {
  if (versions.length === 0) return []
  const ids = versions.map((v) => v.id)
  const [parents, atts, users] = await Promise.all([
    db.query(
      'SELECT vp.version_id, p.label FROM version_parents vp JOIN versions p ON p.id = vp.parent_id WHERE vp.version_id = ANY($1) ORDER BY vp.position',
      [ids],
    ),
    db.query('SELECT id, version_id, name, ext, size_bytes, created_at FROM attachments WHERE version_id = ANY($1) ORDER BY created_at', [ids]),
    db.query('SELECT id, username, name FROM users WHERE id = ANY($1)', [versions.map((v) => v.created_by)]),
  ])
  const byUser = new Map(users.rows.map((u) => [u.id, u]))
  return versions.map((v) => ({
    id: v.id,
    label: v.label,
    title: v.title,
    kind: v.kind,
    originalName: v.original_name,
    ext: v.ext,
    sizeBytes: v.size_bytes,
    extractStatus: v.extract_status,
    createdAt: v.created_at,
    createdBy: byUser.get(v.created_by) ?? null,
    parents: parents.rows.filter((r) => r.version_id === v.id).map((r) => r.label),
    attachments: atts.rows
      .filter((a) => a.version_id === v.id)
      .map((a) => ({ id: a.id, name: a.name, ext: a.ext, sizeBytes: a.size_bytes, createdAt: a.created_at })),
  }))
}

export async function projectUsage(db, projectId) {
  const { rows } = await db.query(
    `SELECT (SELECT COALESCE(sum(size_bytes), 0) FROM versions WHERE project_id = $1)
          + (SELECT COALESCE(sum(size_bytes), 0) FROM attachments WHERE project_id = $1)
          + (SELECT COALESCE(sum(size_bytes), 0) FROM project_files WHERE project_id = $1) AS used`,
    [projectId],
  )
  return { usedBytes: Number(rows[0].used), quotaBytes: config.projectQuotaMb * 1024 * 1024 }
}

// 프로젝트 저장 용량을 넘으면 새 파일을 받지 않는다
export async function assertQuota(db, projectId, addBytes) {
  const { usedBytes, quotaBytes } = await projectUsage(db, projectId)
  if (usedBytes + addBytes > quotaBytes) {
    throw tooLarge(`프로젝트 저장 공간(${config.projectQuotaMb}MB)이 가득 찼습니다. 오래된 첨부나 자료를 정리해 주세요.`, 'quota_exceeded')
  }
}

export async function insertParagraphs(db, versionId, paragraphs) {
  if (paragraphs.length === 0) return
  await db.query(
    `INSERT INTO paragraphs (version_id, idx, kind, text)
     SELECT $1, t.idx, t.kind, t.text FROM unnest($2::int[], $3::text[], $4::text[]) AS t(idx, kind, text)`,
    [versionId, paragraphs.map((_, i) => i), paragraphs.map((p) => p.kind), paragraphs.map((p) => p.text)],
  )
}

export async function touchProject(db, projectId) {
  await db.query('UPDATE projects SET updated_at = now() WHERE id = $1', [projectId])
}
