const dtf = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

// 서버는 UTC 로 주므로 한국 시간으로 바꿔 보여 준다
export function fmtDate(iso) {
  if (!iso) return ''
  const p = Object.fromEntries(dtf.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

export function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// 문단 범위를 화면에 보이는 말로
export function paraRange(from, to) {
  if (from == null) return '문서 전체'
  return from === to ? `${from}문단` : `${from}~${to}문단`
}
