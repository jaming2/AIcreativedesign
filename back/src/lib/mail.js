// 메일 보내기 자리. 지금은 서버 로그에만 남긴다.
// 배포할 때 SMTP(또는 SES·SendGrid 등)로 바꾸면 비밀번호 찾기가 실제 메일로 나간다.
export async function sendMail({ to, subject, text }) {
  console.log(`[mail:stub] to=${to} subject=${subject}\n${text}`)
}
