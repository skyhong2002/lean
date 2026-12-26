import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt } from 'node:crypto'
import { ALL_MEDIA as MEDIA } from '../src/catalog.ts'
import { OPTIONS, observationPeriod } from '../src/model.ts'

export const random = () => randomBytes(32).toString('base64url')
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')

export function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (err, result) => err ? reject(err) : resolve(result))
  })
}

// Bind ciphertext to the account and snapshot so rows cannot be swapped.
export function seal(key: Buffer, binding: string, data: unknown) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(binding))
  const text = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), text])
}

export function open(key: Buffer, binding: string, bytes: Uint8Array) {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(binding))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString())
}

export function validDraft(period: unknown, answers: unknown) {
  if (typeof period !== 'string' || !/^\d{4}\/\d\d\/\d\d – \d{4}\/\d\d\/\d\d$/.test(period)) return false
  const end = new Date(period.slice(-10).replaceAll('/', '-') + 'T00:00:00+08:00')
  if (!Number.isFinite(+end) || +end > Date.now() || observationPeriod(end) !== period) return false
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return false
  const rows = Object.entries(answers)
  return rows.length > 0 && rows.every(([id, choices]) =>
    MEDIA.some(m => m.id === id) && Array.isArray(choices) && choices.length > 0 && choices.length <= 4 &&
    choices.length === new Set(choices).size && choices.every(choice =>
      OPTIONS.some(o => o.id === choice) && (choices.length === 1 || ['blue','green','white','red'].includes(choice))))
}
