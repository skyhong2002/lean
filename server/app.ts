import { loadNews } from './news.ts'
import { content } from './content.ts'
import { community, scaleCommunity, tierCommunity } from './community.ts'
import { liveCoverage } from './liveCoverage.ts'
import { reportPhoto, withThumbnails } from './livePhotos.ts'
import { playDirectory } from './playDirectory.ts'
import { liveReference } from './liveReference.ts'
import { liveVotes, validateLive, validRatings } from './liveVotes.ts'
import { LIVE_DAYS, LIVE_POLICY, type LiveKind } from '../src/liveContract.ts'
import { SubmissionError } from './submissions.ts'
import { createServer, type IncomingMessage } from 'node:http'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { beginGoogle, finishGoogle, type GoogleConfig } from './google.ts'
import { derive, digest, open, random, seal, validDraft } from './privacy.ts'
import { channelAvatars, loadDirectory } from './media.ts'

type Config = {
  origin: string
  database: string
  key: Buffer
  google?: GoogleConfig
  mediaOrigin?: string
  community?: boolean
  tiers?: boolean
  scale?: boolean
  trafficFile?: string
  referenceDir?: string
  localReferencePreview?: boolean
  contentFile?: string
}

class Failure extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Failure(415, '請使用 JSON 格式。')
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > 8192) throw new Failure(413, '提交資料過大。')
    parts.push(part)
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString())
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* invalid JSON */ }
  throw new Failure(400, '請求格式錯誤。')
}

function displayName(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40 || /[\p{Cc}\p{Cf}]/u.test(value))
    throw new Failure(400, '請填寫 1 至 40 字的顯示名稱。')
  return value.trim()
}

export function createApp(config: Config) {
  const { origin, key, google } = config
  if (key.length !== 32 || new URL(origin).origin !== origin || (google && google.origin !== origin)) throw Error('Invalid configuration')
  const secure = origin.startsWith('https:')
  const prefix = secure ? '__Host-lean_' : 'lean_'
  const cookie = (name: string, value: string, seconds: number) =>
    prefix + name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + seconds + (secure ? '; Secure' : '')
  const db = new DatabaseSync(config.database)
  db.exec([
    'PRAGMA foreign_keys=ON', 'PRAGMA secure_delete=ON', 'PRAGMA busy_timeout=3000',
    `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT UNIQUE, salt TEXT, secret BLOB, google_id TEXT UNIQUE, name TEXT NOT NULL, theme TEXT NOT NULL DEFAULT 'system')`,
    'CREATE TABLE IF NOT EXISTS key_check (id INTEGER PRIMARY KEY, proof BLOB NOT NULL)',
    'CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS history (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, created TEXT NOT NULL, payload BLOB NOT NULL)',
    'CREATE INDEX IF NOT EXISTS history_owner ON history(user_id, created)',
    `CREATE TABLE IF NOT EXISTS private_cards (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('scale','tiers')),
      version TEXT NOT NULL, saved_at INTEGER NOT NULL, payload BLOB NOT NULL,
      PRIMARY KEY (user_id,kind)
    ) WITHOUT ROWID`,
    'CREATE INDEX IF NOT EXISTS private_cards_saved ON private_cards(saved_at)',
    'CREATE TABLE IF NOT EXISTS flows (binding TEXT PRIMARY KEY, nonce TEXT, verifier TEXT, expires INTEGER NOT NULL)',
  ].join(';\n'))
  // A wrong key must fail before the process can accept new records.
  try {
    const proof = db.prepare('SELECT proof FROM key_check WHERE id=1').get()
    if (proof) {
      if (open(key,'key-check',proof.proof as Uint8Array) !== 'lean') throw Error()
    } else {
      const previous = db.prepare('SELECT id,user_id,payload FROM history LIMIT 1').get()
      if (previous) open(key,String(previous.user_id) + ':' + previous.id,previous.payload as Uint8Array)
      db.prepare('INSERT INTO key_check VALUES(1,?)').run(seal(key,'key-check','lean'))
    }
  } catch {
    db.close()
    throw Error('Cannot verify the answer encryption key for this database')
  }
  const until = (seconds: number) => Date.now() + seconds * 1000
  const cardCutoff = () => Date.now() - LIVE_DAYS * 86_400_000
  const limits = new Map<string, { count: number; expires: number }>()
  function throttle(k: string, max: number) {
    const bucket = limits.get(k)
    if (bucket && bucket.expires > Date.now()) {
      if (++bucket.count > max) throw new Failure(429, '嘗試次數過多，請稍後再試。')
      return
    }
    if (limits.size > 20000) throw new Failure(429, '請稍後再試。')
    limits.set(k, { count: 1, expires: until(600) })
  }
  // Receipt-based surveys remain readable and withdrawable. Only the local
  // research harness may open the previous multi-select survey for testing.
  const research = ['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname)
  const group = community(db,key,research && config.community === true && !config.scale && !config.tiers)
  const tiers = tierCommunity(db,key,false)
  const scale = scaleCommunity(db,key,false)
  const live = liveVotes(db,key,{
    scale: Boolean(google && config.scale), tiers: Boolean(google && config.tiers),
  })
  function cleanup() {
    group.cleanup()
    tiers.cleanup()
    scale.cleanup()
    live.cleanup()
    db.prepare('DELETE FROM private_cards WHERE saved_at<=?').run(cardCutoff())
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    db.prepare('DELETE FROM flows WHERE expires<=?').run(Date.now())
    for (const [k,b] of limits) if (b.expires <= Date.now()) limits.delete(k)
  }
  cleanup()
  const timer = setInterval(cleanup, 600000).unref()
  let computing = 0
  const dummy = random()
  const byId = db.prepare("SELECT id,username,name,theme,CASE WHEN google_id IS NULL THEN 'password' ELSE 'google' END AS provider FROM users WHERE id=?")
  const getNews = config.mediaOrigin && loadNews(config.mediaOrigin)
  const getAvatar = channelAvatars()
  const directorySource = config.mediaOrigin && loadDirectory(config.mediaOrigin)
  async function currentDirectory(fullCatalog = false) {
    if (directorySource) {
      try {
        const data = await directorySource.readDirectory(fullCatalog)
        const validFor = Date.parse(data.generatedAt) + 300000 - Date.now()
        if (validFor > 0) return {...data,validFor}
      } catch { /* The current selection requires both feeds. */ }
    }
    throw new Failure(503, '暫時無法核對網站雷達排行或新文易數名單。')
  }
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req,res) => {
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    const redirect = (location: string) => { res.writeHead(303, { location }); res.end() }
    const readCookie = (name: string) => (req.headers.cookie ?? '').split(';').map(p => p.trim())
      .find(p => p.startsWith(prefix + name + '='))?.slice(prefix.length + name.length + 1) ?? ''
    const current = digest(readCookie('session'))
    function session(id: string) {
      const value = random()
      const seconds = 30 * 86400
      db.prepare('DELETE FROM sessions WHERE hash=?').run(current)
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(value), id, until(seconds))
      res.appendHeader('Set-Cookie',cookie('session',value,seconds))
    }
    try {
      const url = new URL(req.url || '/', origin)
      const path = url.pathname
      const get = req.method === 'GET'
      const post = req.method === 'POST'
      const liveRoute = /^\/api\/live\/(scale|tiers)(\/mine)?$/.exec(path)
      const cardKind = /^\/api\/cards\/(scale|tiers)$/.exec(path)?.[1] as LiveKind | undefined
      const kind = liveRoute?.[1] === 'scale' ? 'scale' : 'tiers'
      const deleting = req.method === 'DELETE' && (liveRoute?.[2] === '/mine' || !!cardKind)
      if (!get && !post && !deleting) throw new Failure(405, '不支援此操作。')
      if ((!get || ((liveRoute || cardKind) && req.headers.origin !== undefined)) && req.headers.origin !== origin)
        throw new Failure(403, '請回到本站操作。')
      if (liveRoute && !liveRoute[2]) {
        if (!get) throw new Failure(405,'不支援此操作。')
        return send(live.read(kind))
      }
      if (get && path === '/api/content') return send(content(config.contentFile))
      if (get && path === '/api/news') {
        if (!getNews) throw new Failure(503, '尚未連接新聞來源。')
        try { return send(await getNews()) }
        catch { throw new Failure(503, '無法取得最新新聞。') }
      }
      if (get && path === '/api/media' && directorySource) return send(await currentDirectory())
      if (get && path === '/api/media/catalog' && directorySource) return send(await currentDirectory(true))
      const ip = digest(String(req.headers['x-lean-client'] || req.socket.remoteAddress || 'local'))
      if (get && path === '/api/live/reference') {
        throttle('reference:' + ip, 180)
        const local = config.localReferencePreview
          ? { origin, host: req.headers.host, remoteAddress: req.socket.remoteAddress } : undefined
        return send({ references: await liveReference(config.referenceDir, local) })
      }
      if (get && path === '/api/play' && directorySource) {
        throttle('play:' + ip, 180)
        const [catalog, ranked] = await Promise.all([
          currentDirectory(true), currentDirectory().catch(() => undefined),
        ])
        return send(await playDirectory(catalog, ranked?.ranking, config.trafficFile))
      }
      if (get && path === '/api/play/reports' && directorySource) {
        const id = url.searchParams.get('media') ?? ''
        const keyword = url.searchParams.get('q') ?? undefined
        throttle('reports:' + ip, 240)
        const groups = await liveCoverage(id, keyword)
        if (keyword !== undefined && !groups.reference) throw new Failure(503,'暫時無法搜尋報導。')
        return send(withThumbnails(id,groups))
      }
      const photo = /^\/media\/report\/([a-f0-9]{64})$/.exec(path)
      if (get && photo && directorySource) {
        throttle('photos:' + ip, 720)
        const image = await reportPhoto(photo[1])
        if (!image) throw new Failure(404,'圖片暫缺。')
        res.writeHead(200, { 'Content-Type': image.type, 'Cache-Control': 'private, max-age=300' })
        return res.end(image.data)
      }
      const avatar = /^\/media\/channels\/([1-9]\d*)\.png$/.exec(path)
      const icon = /^\/media\/([a-z0-9_-]+)\.png$/.exec(path)
      if (get && (avatar || icon) && directorySource) {
        const data = avatar ? await getAvatar(avatar[1]) : await directorySource.image(icon![1],url.searchParams.get('v'))
        if (!data) throw new Failure(404, '圖示暫缺。')
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': avatar ? 'public, max-age=300' : url.searchParams.has('v') ? 'public, max-age=3600' : 'no-store' })
        res.end(data)
        return
      }
      if (get && path === '/auth/google' && google) {
        throttle('oauth:' + ip, 40)
        const flow = beginGoogle(google)
        const browser = random()
        db.prepare('INSERT INTO flows VALUES(?,?,?,?)').run(digest(browser + '.' + flow.state),flow.nonce,flow.verifier,until(600))
        res.setHeader('Set-Cookie',cookie('oauth',browser,600))
        return redirect(flow.url)
      }
      if (get && path === '/auth/google/callback' && google) {
        res.setHeader('Set-Cookie',cookie('oauth','',0))
        const binding = digest(readCookie('oauth') + '.' + url.searchParams.get('state'))
        const flow = db.prepare('DELETE FROM flows WHERE binding=? AND expires>? RETURNING nonce,verifier').get(binding,Date.now())
        if (!flow || url.searchParams.has('error')) return redirect('/previous/#login-error')
        try {
          const account = await finishGoogle(google,url.searchParams.get('code') ?? '',{nonce:String(flow.nonce),verifier:String(flow.verifier)})
          const sub = digest(account.sub)
          const name = account.name.replace(/[\p{Cc}\p{Cf}]/gu,'').slice(0,40).trim() || '讀者'
          db.prepare('INSERT INTO users(id,google_id,name) VALUES(?,?,?) ON CONFLICT(google_id) DO NOTHING').run(randomUUID(),sub,name)
          session(String(db.prepare('SELECT id FROM users WHERE google_id=?').get(sub)!.id))
          return redirect('/previous/#/history')
        } catch { return redirect('/previous/#login-error') }
      }
      const body = post ? await readBody(req) : {}
      if (path === '/api/community' || path === '/api/tiers' || path === '/api/scale') {
        const isPlay = path !== '/api/community'
        const ballot = path === '/api/scale' ? scale : isPlay ? tiers : group
        if (post) {
          const withdrawing = body.action === 'withdraw'
          throttle(path + (withdrawing ? ':withdraw:' : ':submit:') + ip, withdrawing ? 150 : 60)
          // Withdrawal and private history must work even if either source is down.
          if (directorySource && body.action === 'submit') {
            const accepted = ballot.retry(body)
            if (accepted) return send(accepted)
            try {
              const {media} = await currentDirectory(isPlay)
              if (Object.keys(body.answers as object).some(id => !media.some(item=>item.id===id)))
                throw new Failure(400,'作答名單已更新，請回到貢獻頁核對媒體。')
            } catch (error) {
              // A concurrent submission or withdrawal takes precedence over a lookup error.
              const completed = ballot.retry(body)
              if (completed) return send(completed)
              throw error
            }
          }
          return send(ballot.write(body))
        }
        const period = url.searchParams.get('period') ?? ''
        const receipt = String(req.headers['x-lean-receipt'] ?? '')
        const view = url.searchParams.get('view') ?? (isPlay ? null : period)
        const snapshot = ballot.read(period,receipt,view)
        const {current} = snapshot
        return send({...snapshot,current:current && {channel:current.channel,revision:current.revision}})
      }
      const login = path === '/api/login'
      if (post && (login || path === '/api/register')) {
        throttle('password:' + ip, 40)
        const {username,password} = body
        if (typeof username !== 'string' || !/^[a-z0-9_]{3,32}$/.test(username) || typeof password !== 'string' ||
          password.length < 12 || password.length > 128) throw new Failure(400,'帳號或密碼格式不符。')
        if (!login) throttle('register:' + ip, 10)
        throttle('account:' + digest(username) + ':' + ip, 10)
        const row = db.prepare('SELECT id,salt,secret FROM users WHERE username=?').get(username)
        const salt = login ? String(row?.salt ?? dummy) : random()
        if (computing >= 3) throw new Failure(429,'登入服務忙碌中，請稍後再試。')
        computing++
        const hash = await derive(password,salt).finally(() => { computing-- })
        let id: string
        if (login) {
          if (!row || !timingSafeEqual(hash,row.secret as Uint8Array) || !byId.get(row.id))
            throw new Failure(401,'帳號或密碼有誤。')
          id = String(row.id)
        } else {
          id = randomUUID()
          const result = db.prepare('INSERT INTO users(id,username,salt,secret,name) VALUES(?,?,?,?,?) ON CONFLICT(username) DO NOTHING')
            .run(id,username,salt,hash,displayName(body.name))
          if (!result.changes) throw new Failure(409,'這個帳號名稱已有人使用。')
        }
        session(id)
        return send({user:byId.get(id)})
      }
      const findSession = () => db.prepare('SELECT user_id FROM sessions WHERE hash=? AND expires>?').get(current,Date.now())
      const signed = findSession()
      const user = signed ? byId.get(signed.user_id) : null
      if (get && path === '/api/me') return send({user,google:Boolean(google),media:Boolean(config.mediaOrigin)})
      if (!user || user.id !== req.headers['x-lean-user']) throw new Failure(401,'登入狀態已改變，請重新登入。')
      const id = String(user.id)
      // Both submission paths use the same account, catalog and revision checks.
      async function publish(game: LiveKind, answers: Record<string,number>, revision: number, cardVersion?: string) {
        if (!live.active(game)) throw new Failure(403,'目前暫停收件。')
        if (directorySource) {
          const {media} = await currentDirectory(true)
          if (findSession()?.user_id !== id) throw new Failure(401,'登入狀態已改變，請重新登入。')
          if (Object.keys(answers).some(key => !media.some(item=>item.id===key)))
            throw new Failure(400,'媒體名單已更新，請重新核對。')
        }
        if (cardVersion && !db.prepare('SELECT 1 FROM private_cards WHERE user_id=? AND kind=? AND version=?')
          .get(id,game,cardVersion)) throw new Failure(409,'圖卡已變更。')
        return live.write(id,game,revision,answers,cardVersion ? 'card' : 'manual')
      }
      if (cardKind) {
        if (!get) throttle('write:' + id, 250)
        if (deleting) {
          const version = req.headers['x-lean-revision']
          if (typeof version !== 'string' ||
              !db.prepare('DELETE FROM private_cards WHERE user_id=? AND kind=? AND version=?').run(id,cardKind,version).changes)
            throw new Failure(409,'圖卡已變更，請重新開啟「我的圖卡」。')
          return send({card:null})
        }
        const row = db.prepare('SELECT version,saved_at,payload FROM private_cards WHERE user_id=? AND kind=? AND saved_at>?')
          .get(id,cardKind,cardCutoff())
        const binding = (version: string) => ['card',id,cardKind,version].join(':')
        let card = row ? {
          version: String(row.version), savedAt: Number(row.saved_at),
          answers: open(key,binding(String(row.version)),row.payload as Uint8Array),
        } : null
        if (get) return send({card})
        const { answers } = body
        const include = body.publish === LIVE_POLICY
        if (Object.keys(body).length !== (include ? 2 : 1) || !validRatings(answers))
          throw new Failure(400,'請檢查圖卡評分。')
        if (include && user.provider !== 'google') throw new Failure(403,'請使用 Google 帳號登入。')
        const previous = card?.answers
        if (!card || Object.keys(answers).length !== Object.keys(previous).length ||
            Object.entries(answers).some(([media,value]) => previous[media] !== value)) {
          const version = randomUUID()
          const savedAt = Date.now()
          db.prepare(`INSERT INTO private_cards(user_id,kind,version,saved_at,payload) VALUES(?,?,?,?,?)
            ON CONFLICT(user_id,kind) DO UPDATE SET version=excluded.version,saved_at=excluded.saved_at,payload=excluded.payload`)
            .run(id,cardKind,version,savedAt,seal(key,binding(version),answers))
          card = {version,savedAt,answers}
        }
        // A private-only client never opts into statistics. Keep the snapshot
        // available even when the live catalog or submissions are unavailable.
        if (!include) return send({card})
        if (!live.active(cardKind)) return send({card,publication:'paused'})
        try {
          throttle('live:submit:' + id,60)
          await publish(cardKind,answers,live.mine(id,cardKind).revision,card.version)
          return send({card,publication:'included'})
        } catch (error) {
          if (findSession()?.user_id !== id) throw new Failure(401,'登入狀態已改變，請重新登入。')
          if (!(error instanceof Failure || error instanceof SubmissionError)) throw error
          if (error.status === 409) throw error
          return send({card,publication:'failed'})
        }
      }
      if (liveRoute) {
        if (user.provider !== 'google') throw new Failure(403,'請使用 Google 帳號登入。')
        if (get) return send(live.mine(id,kind))
        if (deleting) {
          throttle('live:withdraw:' + id,150)
          const rev = req.headers['x-lean-revision']
          if (typeof rev !== 'string' || !/^\d+$/.test(rev) || !Number.isSafeInteger(Number(rev)))
            throw new Failure(400,'請確認要撤回的版本。')
          return send(live.write(id,kind,Number(rev)))
        }
        throttle('live:submit:' + id,60)
        validateLive(body)
        return send(await publish(kind,body.answers,body.revision))
      }
      if (post) throttle('write:' + id, 250)
      if (post && path === '/api/profile') {
        const theme = body.theme
        if (theme !== 'system' && theme !== 'dark' && theme !== 'light') throw new Failure(400,'顯示模式無效。')
        db.prepare('UPDATE users SET name=?,theme=? WHERE id=?').run(displayName(body.name),theme,id)
        return send({ user: byId.get(id) })
      }
      if (post && (path === '/api/logout' || path === '/api/account/delete')) {
        if (path === '/api/account/delete') {
          if (body.confirm !== 'DELETE') throw new Failure(400,'請確認刪除。')
          db.prepare('DELETE FROM users WHERE id=?').run(id)
        } else db.prepare('DELETE FROM sessions WHERE hash=?').run(current)
        res.setHeader('Set-Cookie',cookie('session','',0))
        return send({user:null})
      }
      if (get && path === '/api/history') {
        const rows = db.prepare('SELECT id,created,payload FROM history WHERE user_id=? ORDER BY created DESC').all(id)
        return send({rows:rows.map(row => ({id:row.id,createdAt:row.created,...open(key,id + ':' + row.id,row.payload as Uint8Array)}))})
      }
      if (post && path === '/api/history') {
        const { period,answers } = body
        if (!validDraft(period,answers)) throw new Failure(400,'請檢查作答內容和觀察期間。')
        if (Number(db.prepare('SELECT count(*) AS n FROM history WHERE user_id=?').get(id)!.n) >= 100)
          throw new Failure(409,'已達 100 筆上限，請先刪除不需要的紀錄。')
        const rowId = randomUUID()
        db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(rowId,id,new Date().toISOString(),seal(key,id + ':' + rowId,{period,answers}))
        return send({id:rowId})
      }
      if (post && path === '/api/history/delete') {
        if (typeof body.id !== 'string' || !db.prepare('DELETE FROM history WHERE id=? AND user_id=?').run(body.id,id).changes)
          throw new Failure(404,'找不到這筆紀錄。')
        return send({ok:true})
      }
      throw new Failure(404,'找不到頁面。')
    } catch (e) {
      if (e instanceof Failure || e instanceof SubmissionError) return send({error:e.message},e.status)
      send({error:'服務暫時無法完成操作，請稍後再試。'},500)
    }
  })
  async function close() {
    clearInterval(timer)
    await new Promise<void>(resolve => server.close(() => resolve()))
    db.close()
  }
  return {server,close}
}
