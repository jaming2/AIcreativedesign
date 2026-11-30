// 응답 형식은 항상 { error: { code, message } } 로 통일한다
export class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const badRequest = (message, code = 'bad_request') => new HttpError(400, code, message)
export const unauthorized = (message = '로그인이 필요합니다.') => new HttpError(401, 'unauthorized', message)
export const forbidden = (message = '권한이 없습니다.') => new HttpError(403, 'forbidden', message)
export const notFound = (message = '찾을 수 없습니다.') => new HttpError(404, 'not_found', message)
export const conflict = (message, code = 'conflict') => new HttpError(409, code, message)
export const tooLarge = (message, code = 'too_large') => new HttpError(413, code, message)
