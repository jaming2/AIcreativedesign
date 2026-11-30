import pg from 'pg'
import { config } from './config.js'

// bigint(count 등)를 문자열이 아닌 숫자로 받는다
pg.types.setTypeParser(20, (v) => Number(v))

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 })

export const query = (text, params) => pool.query(text, params)

// 여러 쿼리를 한 묶음으로 실행한다. 중간에 하나라도 실패하면 전부 취소된다.
export async function tx(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
