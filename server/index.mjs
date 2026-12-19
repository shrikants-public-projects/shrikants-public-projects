import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { date, demoDate, draftSchema, interactionInput } from '../shared/schema.mjs'
import { openDatabase, practiceHistory, reset, settings, transaction } from './db.mjs'
import { assertCurrent, generateDraft, historyHash, installFixtures, liveConfig, refreshInsight, suggestCapture } from './insights.mjs'
import { acceptCapture, emailInput, ignoreCapture, importSample, ingestEmail, ingestCall, listCaptures } from './captures.mjs'
import { createAudio } from './audio.mjs'
import { createBridge } from './bridge.mjs'
import { changePracticeImage,imageBodyLimit } from './practice-images.mjs'
import { createGmail } from './gmail.mjs'
import { actionUpdate, directory, draftFor, findAction, findPractice, practiceView, RequestError, requireLocal,
  saveDraft, saveInteraction, setActionState, snapshot } from './crm.mjs'

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp':'image/webp', '.woff2': 'font/woff2', '.wav': 'audio/wav' }
const allowedHost = /^(?:localhost|127\.0\.0\.1|\[::1\]):(\d+)$/
const allowedOrigin = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(?:3001|5173)$/
const consentSchema = z.strictObject({ consent: z.literal(true) })

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(payload))
}
async function body(req,limit=24_000) {
  requireLocal(req.headers['content-type']?.split(';')[0] === 'application/json', 415, 'Send JSON data.')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    requireLocal(size <= limit, 413, 'Request is too large.')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks, size).toString('utf8')) }
  catch { throw new RequestError(400, 'Invalid JSON.') }
}
async function api(db, gmail, audio, bridge, req, path, input) {
  const method = req.method
  if (method === 'GET' && path === '/api/snapshot') { gmail.touch(); return snapshot(db) }
  if (method === 'GET' && path === '/api/captures') { gmail.touch(); return { captures:listCaptures(db), gmail:gmail.status() } }
  const current = settings(db)
  const sourceRoute=/^\/api\/captures\/([a-f0-9-]+)\/source$/.exec(path)
  if(method==='GET' && sourceRoute) {
    const source=db.prepare("SELECT subject,body,kind FROM captures WHERE id=? AND status='accepted' AND source_date<=?").get(sourceRoute[1],current.day)
    requireLocal(source,404,'Source not available on this demo date.')
    return {...source,segments:db.prepare('SELECT segment_id,start_ms,end_ms,text FROM capture_segments WHERE capture_id=? ORDER BY segment_id').all(sourceRoute[1])}
  }
  if (method === 'GET' && path === '/api/practices') return snapshot(db).practices
  const practiceRoute = /^\/api\/practices\/(cust_\d+)$/.exec(path)
  if (method === 'GET' && practiceRoute) return practiceView(db, findPractice(db, practiceRoute[1]), current.day)
  if (method !== 'GET') requireLocal(req.headers['x-rounds-generation'] === current.generation, 409, 'The demo changed. Reload to continue.')
  const imageRoute=/^\/api\/practices\/(cust_\d+)\/image$/.exec(path)
  if(method==='POST'&&imageRoute){changePracticeImage(db,imageRoute[1],input);return snapshot(db)}
  const captureResponse = (message) => ({captures:listCaptures(db),gmail:gmail.status(),snapshot:snapshot(db),message})
  if(method==='GET'&&path==='/api/audio/status')return {ready:audio.ready()}
  if(method==='POST'&&path==='/api/call-sessions')return audio.create(input)
  const sessionRoute=/^\/api\/call-sessions\/([a-f0-9-]+)\/(resume|cancel|retry|status)$/.exec(path)
  if(method==='GET'&&sessionRoute?.[2]==='status')return audio.status(sessionRoute[1])
  if(method==='POST'&&sessionRoute&&sessionRoute[2]!=='status')return audio[sessionRoute[2]](sessionRoute[1])
  if(method==='POST'&&path==='/api/captures/call') {
    const result=ingestCall(db,input);return captureResponse(result.duplicate?'Call already imported.':'Call ready to review.')
  }
  if(method==='GET'&&path==='/api/bridge')return {clients:bridge.list(),requests:bridge.requests()}
  if(method==='POST'&&path==='/api/bridge/connect')return bridge.create(input)
  if(method==='POST'&&path==='/api/bridge/revoke')return bridge.revoke(z.object({id:z.uuid()}).parse(input).id)
  if(method==='POST'&&path==='/api/bridge/decision')return bridge.decide(input)
  if(method==='POST'&&path==='/api/bridge/grant')return bridge.grant(input)
  if(method==='POST'&&path==='/api/bridge/revoke-grant')return bridge.revokeGrant(z.strictObject({id:z.uuid()}).parse(input).id)
  const reviewRoute=/^\/api\/captures\/([a-f0-9-]+)\/(excerpt|proposals)$/.exec(path)
  if(method==='GET'&&reviewRoute)return reviewRoute[2]==='excerpt'?bridge.preview(reviewRoute[1]):bridge.proposals(reviewRoute[1])
  if (method === 'POST' && path === '/api/captures/import') {
    const result=ingestEmail(db,emailInput.parse(input))
    return captureResponse(result.duplicate?'Email already seen.':'Email ready to review.')
  }
  if (method === 'POST' && path === '/api/captures/sample') {
    z.strictObject({}).parse(input)
    const result=importSample(db)
    return captureResponse(result.duplicate?'Sample already seen.':'Sample ready to review.')
  }
  const captureRoute=/^\/api\/captures\/([a-f0-9-]+)\/(accept|ignore)$/.exec(path)
  if(method==='POST' && captureRoute) {
    if(captureRoute[2]==='accept') acceptCapture(db,captureRoute[1],input)
    else { z.strictObject({}).parse(input); ignoreCapture(db,captureRoute[1]) }
    return captureResponse('Import '+(captureRoute[2]==='accept'?'saved.':'ignored.'))
  }
  if(method==='POST' && path==='/api/captures/suggest') {
    const {practiceId,text}=z.strictObject({practiceId:z.string(),text:z.string().trim().min(1).max(18000),consent:z.literal(true)}).parse(input)
    const config=liveConfig(); requireLocal(config,503,'AI is not configured.')
    const result=await suggestCapture(findPractice(db,practiceId),text,config,directory(db),current.day)
    requireLocal(settings(db).generation===current.generation,409,'The demo changed. Try again.')
    return result
  }
  if(method==='POST' && path==='/api/gmail/connect') {
    const {returnOrigin}=z.strictObject({returnOrigin:z.string(),synthetic:z.literal(true)}).parse(input)
    return {url:gmail.begin(returnOrigin)}
  }
  if(method==='POST' && path==='/api/gmail/start') {
    const {label,auto}=z.strictObject({label:z.string(),auto:z.boolean()}).parse(input)
    gmail.start(label,auto); const result=await gmail.sync()
    return captureResponse(result.lastResult||'Sync interrupted.')
  }
  if(method==='POST' && path==='/api/gmail/sync') { const result=await gmail.sync(); return captureResponse(result.lastResult||'Sync interrupted.') }
  if(method==='POST' && path==='/api/gmail/older') { const result=await gmail.sync(true); return captureResponse(result.lastResult||'Historical import interrupted.') }
  if(method==='POST' && path==='/api/gmail/stop') { gmail.stop(); return captureResponse('Sync paused.') }
  if(method==='POST' && path==='/api/gmail/disconnect') { gmail.disconnect(); return captureResponse('Gmail disconnected.') }
  if (method === 'POST' && path === '/api/interactions') {
    saveInteraction(db, interactionInput.parse(input))
    return snapshot(db)
  }
  if (method === 'POST' && path === '/api/date') {
    const { day } = z.strictObject({ day: demoDate }).parse(input)
    if (day !== current.day) {audio.reset();bridge.reset();db.prepare('UPDATE settings SET day = ?, generation = ? WHERE id = 1').run(day, randomUUID())}
    return snapshot(db)
  }
  if (method === 'POST' && path === '/api/reset') {
    z.strictObject({ confirm: z.literal(true) }).parse(input)
    gmail.disconnect()
    audio.reset();bridge.reset()
    reset(db, undefined, installFixtures)
    return snapshot(db)
  }
  const draftRoute = /^\/api\/practices\/(cust_\d+)\/actions\/([^/]+)\/(draft|state|regenerate)$/.exec(path)
  if (draftRoute) {
    const [, id, key, operation] = draftRoute
    if (operation === 'draft' && method === 'GET') return draftFor(db, id, key)
    if (operation === 'draft' && method === 'PUT') {
      saveDraft(db, id, key, draftSchema.parse(input))
      return snapshot(db)
    }
    if (operation === 'state' && method === 'PUT') {
      const state = actionUpdate.parse(input)
      setActionState(db, id, key, state.status, state.until === null ? null : date.parse(state.until))
      return snapshot(db)
    }
    if (operation === 'regenerate' && method === 'POST') {
      consentSchema.parse(input)
      const config = liveConfig()
      requireLocal(config, 503, 'AI is unavailable. Your existing draft is still available.')
      const [practice, action] = findAction(db, id, key)
      requireLocal(action.canDraft, 400, 'This recommendation does not have an email draft.')
      const history = practiceHistory(db, id, current.day)
      const draft = await generateDraft(practice, history, action, config, directory(db))
      assertCurrent(db, id, current.day, current.generation, historyHash(history.events))
      findAction(db, id, key)
      return draft
    }
  }
  const insightRoute = /^\/api\/practices\/(cust_\d+)\/refresh$/.exec(path)
  if (method === 'POST' && insightRoute) {
    consentSchema.parse(input)
    const config = liveConfig()
    requireLocal(config, 503, 'AI is unavailable. Existing insights are still available.')
    await refreshInsight(db, findPractice(db, insightRoute[1]), current.day, current.generation, directory(db), config)
    return snapshot(db)
  }
  throw new RequestError(404, 'Route not found.')
}

export function createRoundsServer({ db, dist = resolve('dist'), audioOptions, gmailOptions, testOrigin }) {
  transaction(db, () => installFixtures(db))
  const gmail=createGmail(db,gmailOptions),audio=createAudio(db,audioOptions),bridge=createBridge(db,{audio,gmail})
  const ownerToken=randomBytes(32).toString('base64url')
  const owner=req=>req.headers.cookie?.split(/;\s*/).includes('rounds_owner='+ownerToken)
  const permittedOrigin=value=>allowedOrigin.test(value??'')||Boolean(testOrigin&&value===testOrigin&&/^http:\/\/localhost:\d+$/.test(testOrigin))
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    try {
      const hostPort = Number(allowedHost.exec(req.headers.host ?? '')?.[1])
      requireLocal([server.address()?.port, 5173].includes(hostPort), 403, 'Use the local Rounds URL.')
      requireLocal(!req.headers.origin || permittedOrigin(req.headers.origin), 403, 'Origin is not allowed.')
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      if(path==='/mcp'){
        const client=bridge.authenticate(req.headers.authorization)
        requireLocal(client,401,'Agent connection required.')
        if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});res.end();return}
        const response=await bridge.rpc(client,await body(req))
        if(response===null){res.writeHead(202);res.end();return}
        return json(res,200,response)
      }
      requireLocal(!req.headers.authorization,403,'Agent credentials cannot access owner routes.')
      if(path==='/api/owner/session'&&req.method==='POST'){
        requireLocal(req.headers.origin&&permittedOrigin(req.headers.origin)&&req.headers['x-rounds-owner']==='1',403,'Use the Rounds browser.')
        res.setHeader('Set-Cookie','rounds_owner='+ownerToken+'; HttpOnly; SameSite=Strict; Path=/')
        return json(res,200,{ready:true})
      }
      if(path==='/api/events'&&req.method==='GET'){
        requireLocal(owner(req),403,'Browser session required.')
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'})
        let last=''
        const send=()=>{
          const current=settings(db)
          const revision=JSON.stringify([current.generation,db.prepare("SELECT count(*) AS n FROM captures WHERE status='pending'").get().n,db.prepare('SELECT count(*) AS n, max(sequence) AS seq FROM interactions').get(),gmail.status().lastResult,db.prepare('SELECT practice_id,revision FROM practice_images ORDER BY practice_id').all()])
          if(revision!==last){res.write('event: change\ndata: {}\n\n');last=revision}else res.write(': heartbeat\n\n')
          gmail.touch()
        }
        send();const timer=setInterval(send,5000);timer.unref?.();res.on('close',()=>clearInterval(timer));return
      }
      if(path==='/api/gmail/callback' && req.method==='GET') {
        const location=await gmail.finish(new URL(req.url,'http://localhost').searchParams)
        res.writeHead(303,{Location:location,'Cache-Control':'no-store'}); res.end(); return
      }
      if (path.startsWith('/api/')) {
        const imageRoute=/^\/api\/practices\/(cust_\d+)\/image$/.exec(path)
        if(imageRoute||bridge.enabled()||/^\/api\/(bridge|audio|call-sessions)(\/|$)/.test(path)||/\/captures\/[^/]+\/(excerpt|proposals)$/.test(path))
          requireLocal(owner(req),403,'Open Rounds in your browser to manage this connection.')
        if(imageRoute&&req.method==='GET'){
          const row=db.prepare('SELECT data FROM practice_images WHERE practice_id=?').get(imageRoute[1]);requireLocal(row,404,'No practice image.')
          res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});res.end(row.data);return
        }
        if(req.method!=='GET'&&req.headers.origin)requireLocal(permittedOrigin(req.headers.origin),403,'Origin is not allowed.')
        const input = req.method === 'GET' ? null : await body(req,imageRoute?imageBodyLimit:undefined)
        return json(res, 200, await api(db, gmail,audio,bridge, req, path, input))
      }
      requireLocal(req.method === 'GET' || req.method === 'HEAD', 405, 'Method not allowed.')
      const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
      requireLocal(file.startsWith(dist + sep), 404, 'File not found.')
      try {
        const content = await readFile(file)
        res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' })
        res.end(req.method === 'HEAD' ? undefined : content)
      } catch { throw new RequestError(404, 'File not found. Run npm run build for production.') }
    } catch (error) {
      const ai = req.url.includes('/refresh') || req.url.includes('/regenerate') || req.url.includes('/captures/suggest')
      if (error instanceof RequestError) json(res, error.status, { error: error.message })
      else if (error instanceof z.ZodError && !ai) json(res, 400, { error: error.issues[0]?.message ?? 'Invalid input.' })
      else if (ai) json(res, 502, { error: 'AI could not finish. Your prior data is still available. You can retry.' })
      else {
        console.error('Local request failed:', error.code ?? error.name)
        json(res, 500, { error: 'The local request failed. Try again.' })
      }
    }
  })
  server.on('upgrade',(req,socket,head)=>{
    const port=Number(allowedHost.exec(req.headers.host??'')?.[1])
    if(req.url!=='/api/audio/v1'||![server.address()?.port,5173].includes(port)||!permittedOrigin(req.headers.origin)||!owner(req)){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return}
    audio.upgrade(req,socket,head)
  })
  server.on('close',()=>{gmail.disconnect();audio.reset();bridge.reset()})
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const db = openDatabase(process.env.ROUNDS_DB_PATH || undefined)
  const server = createRoundsServer({ db })
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'Port 3001 is already in use.' : 'Could not start Rounds: ' + error.code)
    db.close()
    process.exitCode = 1
  })
  server.listen(3001, 'localhost', () => console.log('Rounds listening at http://localhost:3001'))
}
