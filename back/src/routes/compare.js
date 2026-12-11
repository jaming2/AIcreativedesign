import { Router } from 'express'
import { z } from 'zod'
import { query, tx } from '../db.js'
import { badRequest } from '../lib/errors.js'
import { saveFile, removeStored, sha256, readStored } from '../lib/storage.js'
import { assertQuota, findVersion, versionDtos, versionParagraphs } from '../repo.js'
import { MERGEABLE_EXTS, extractDocument } from '../services/extract.js'
import { writeHwpx } from '../services/hwpx.js'
import { resolve, summarize, threeWay } from '../services/merge.js'
import { extractTxt, writeTxt } from '../services/txt.js'
import { createVersion } from './versions.js'

export const compareRouter = Router({ mergeParams: true })

const refs = z.object({
  a: z.string().trim().min(1),
  b: z.string().trim().min(1),
  base: z.string().trim().min(1).optional(),
})

const readable = (v) => v.extract_status === 'done' || v.extract_status === 'empty'

async function load(req, { a, b, base }) {
  const db = { query }
  const [A, B] = [await findVersion(db, req.project.id, a), await findVersion(db, req.project.id, b)]
  if (A.id === B.id) throw badRequest('서로 다른 두 버전을 골라 주세요.', 'same_version')
  for (const v of [A, B]) if (!readable(v)) throw badRequest(`${v.label} 은(는) 본문을 읽을 수 없는 형식(.${v.ext})이라 비교할 수 없습니다. 한글에서 .hwpx 로 저장해 올려 주세요.`, 'not_readable')

  const parentsOf = async (v) => (await query('SELECT parent_id FROM version_parents WHERE version_id = $1', [v.id])).rows.map((r) => r.parent_id)
  const [pa, pb] = [await parentsOf(A), await parentsOf(B)]
  let baseRow = base ? await findVersion(db, req.project.id, base) : null
  // 기준 버전을 따로 고르지 않으면, 두 버전이 같은 한 버전에서 갈라졌을 때 그 버전을 쓴다
  if (!baseRow && pa.length === 1 && pb.length === 1 && pa[0] === pb[0]) {
    baseRow = (await query('SELECT * FROM versions WHERE id = $1', [pa[0]])).rows[0]
  }
  const siblings = Boolean(baseRow) && pa.includes(baseRow.id) && pb.includes(baseRow.id)
  let reason = null
  if (!baseRow) reason = 'no_common_base'
  else if (!siblings) reason = 'not_siblings'
  else if (A.ext !== B.ext || !MERGEABLE_EXTS.includes(A.ext)) reason = 'format_not_mergeable'
  else if (baseRow.extract_status === 'unsupported') reason = 'format_not_mergeable'
  return { A, B, baseRow, canMerge: reason === null, reason }
}

const REASONS = {
  no_common_base: '두 버전이 같은 원본에서 갈라져 나온 것이 아니라서 비교만 할 수 있습니다.',
  not_siblings: '고른 원본이 두 버전의 바로 이전 버전이 아니라서 비교만 할 수 있습니다.',
  format_not_mergeable: '합치기는 같은 형식의 .hwpx, .txt, .md 파일만 할 수 있습니다.',
}

// 비교 화면: 문단마다 그대로 / 한쪽만 수정 / 같은 수정 / 충돌을 판정해서 돌려준다
compareRouter.get('/', async (req, res) => {
  const q = refs.parse(req.query)
  const { A, B, baseRow, canMerge, reason } = await load(req, q)
  const [pa, pb] = [await versionParagraphs({ query }, A.id), await versionParagraphs({ query }, B.id)]

  let rows
  let mode
  if (baseRow) {
    mode = 'three_way'
    rows = threeWay(await versionParagraphs({ query }, baseRow.id), pa, pb)
  } else {
    mode = 'pair' // 출처가 다른 두 파일: A 를 기준으로 B 에서 바뀐 곳만 보여 준다
    rows = threeWay(pa, pa, pb).map((r) => (r.kind === 'b' ? { ...r, kind: 'changed' } : r))
  }
  const dto = (r) => ({
    id: r.id,
    kind: r.kind,
    baseStart: r.baseStart + 1,
    baseEnd: r.baseEnd,
    base: r.base?.map((p) => p.text) ?? [],
    a: (r.kind === 'conflict' ? r.aItems : r.items).map((p) => p.text),
    b: r.kind === 'conflict' ? r.bItems.map((p) => p.text) : undefined,
    manualAllowed: r.manualAllowed,
  })
  const out = rows.map((r) => {
    if (r.kind === 'conflict') return dto(r)
    // 한쪽만 바뀐 문단은 "바뀐 결과"를 items 로, 원래 문단을 base 로 준다
    const d = dto(r)
    return { ...d, result: r.items.map((p) => p.text), a: undefined, b: undefined }
  })
  res.json({
    mode,
    base: baseRow?.label ?? null,
    a: A.label,
    b: B.label,
    canMerge,
    reason: reason ? { code: reason, message: REASONS[reason] } : null,
    summary: summarize(rows),
    rows: out,
  })
})

const mergeBody = refs.extend({
  title: z.string().trim().max(80).optional(),
  // { [충돌 id]: { pick: 'a' | 'b' | 'manual', text? } }
  choices: z.record(z.string(), z.object({ pick: z.enum(['a', 'b', 'manual']), text: z.string().max(100000).optional() })).default({}),
})

// 합치기: 충돌이 하나라도 남아 있으면 저장되지 않는다. 결과는 먼저 고른 버전(a)의 파일을 바탕으로 만든다.
compareRouter.post('/merge', async (req, res) => {
  const body = mergeBody.parse(req.body)
  const { A, B, baseRow, canMerge, reason } = await load(req, body)
  if (!canMerge) throw badRequest(REASONS[reason] ?? '합칠 수 없는 조합입니다.', reason)

  const [pb0, pa, pb] = [await versionParagraphs({ query }, baseRow.id), await versionParagraphs({ query }, A.id), await versionParagraphs({ query }, B.id)]
  const rows = threeWay(pb0, pa, pb)
  const { result, log } = resolve(rows, body.choices)

  const aBuf = await readStored(A.storage_key)
  let out
  if (A.ext === 'hwpx') {
    const report = {}
    out = await writeHwpx(aBuf, await readStored(B.storage_key), result, report)
    // 설계서 2-3: 글자 모양·각주 위치가 달라질 수 있는 문단은 기록에 남겨 화면에서 알려 준다
    for (const para of report.formatCheck) log.push({ how: 'format_check', para })
  } else out = writeTxt(result, extractTxt(aBuf).meta.sep)
  await assertQuota({ query }, req.project.id, out.length)

  const extracted = await extractDocument(A.ext, out) // 실제로 쓴 파일에서 다시 문단을 읽어 저장한다
  const baseName = A.original_name.replace(/\.[^.]+$/, '')
  const name = `${baseName}_합침.${A.ext}`
  const key = await saveFile(out, `.${A.ext}`)
  try {
    const version = await tx(async (c) => {
      const v = await createVersion(c, {
        projectId: req.project.id,
        userId: req.user.id,
        kind: 'merge',
        title: body.title ?? `${A.label}와 ${B.label} 합침`,
        file: { name, ext: A.ext, size: out.length, hash: sha256(out), key },
        extracted,
        parentRows: [A, B],
      })
      await c.query('INSERT INTO merge_records (version_id, base_id, a_id, b_id, log) VALUES ($1,$2,$3,$4,$5)', [v.id, baseRow.id, A.id, B.id, JSON.stringify(log)])
      return v
    })
    const [dto] = await versionDtos({ query }, [version])
    res.status(201).json({ version: dto, log })
  } catch (e) {
    await removeStored(key).catch(() => {})
    throw e
  }
})
