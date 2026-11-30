import { badRequest } from './errors.js'

const numberOf = (label) => Number(/^V(\d+)/.exec(label)?.[1] ?? 0)

/**
 * 새 버전의 이름(V1, V2-A, V3 ...)을 정한다. 반드시 트랜잭션 안에서 호출한다.
 * - 이전 버전이 없으면 V1 (프로젝트에 버전이 하나도 없을 때만 가능)
 * - 있으면 이전 버전 번호 중 가장 큰 값 + 1
 * - 같은 번호가 이미 있으면 -A, -B 를 붙인다 (이미 있던 V2 는 V2-A 로 바뀐다)
 * 반환: { label, rename: { id, to } | null }
 */
export async function nextLabel(client, projectId, parentLabels) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [projectId])
  const { rows } = await client.query('SELECT id, label FROM versions WHERE project_id = $1', [projectId])

  if (parentLabels.length === 0) {
    if (rows.length > 0) throw badRequest('이전 버전을 선택해 주세요. 첫 버전은 프로젝트에 버전이 없을 때만 만들 수 있습니다.', 'parent_required')
    return { label: 'V1', rename: null }
  }

  const n = Math.max(...parentLabels.map(numberOf)) + 1
  const same = rows.filter((r) => new RegExp(`^V${n}(-[A-Z])?$`).test(r.label))
  if (same.length === 0) return { label: `V${n}`, rename: null }

  const plain = same.find((r) => r.label === `V${n}`)
  const used = new Set(same.map((r) => r.label))
  if (plain) {
    used.delete(plain.label)
    used.add(`V${n}-A`)
  }
  let code = 65
  while (used.has(`V${n}-${String.fromCharCode(code)}`)) code++
  if (code > 90) throw badRequest('같은 번호의 갈래가 너무 많습니다.', 'too_many_branches')
  return { label: `V${n}-${String.fromCharCode(code)}`, rename: plain ? { id: plain.id, to: `V${n}-A` } : null }
}
