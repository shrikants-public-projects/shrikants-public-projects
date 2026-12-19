import { createHash, randomBytes } from 'node:crypto'
import { ingestEmail, autoLog, emailInput } from './captures.mjs'
import { settings, transaction } from './db.mjs'
import { RequestError, requireLocal } from './crm.mjs'

const scope = 'https://www.googleapis.com/auth/gmail.readonly'
const redirect = 'http://localhost:3001/api/gmail/callback'
const digest = value => createHash('sha256').update(value).digest('base64url')
const token = () => randomBytes(32).toString('base64url')
const apiBase = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const interval = 5 * 60_000
class ProviderError extends Error {
  constructor(status) { super('Gmail request failed.'); this.status = status }
}
function header(message, name) {
  return message.payload?.headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value ?? ''
}
function plainParts(part) {
  if (!part || part.filename || part.body?.attachmentId) return []
  if (part.mimeType === 'text/plain' && part.body?.data) return [Buffer.from(part.body.data, 'base64url').toString('utf8')]
  return (part.parts ?? []).flatMap(plainParts)
}
function htmlParts(part) {
  if (!part || part.filename || part.body?.attachmentId) return []
  if(part.mimeType==='text/html'&&part.body?.data) {
    const html=Buffer.from(part.body.data,'base64url').toString('utf8')
    if(html.length>200000)return []
    // Inert conversion only. No DOM, network requests, images or active markup.
    const safe=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|head|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
    return [safe.replace(/<\/?(?:p|div|br|li|tr|h[1-6])\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'')
      .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gi,(_,key)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ','#39':"'"})[key.toLowerCase()]).trim()]
  }
  return (part.parts??[]).flatMap(htmlParts)
}
export function parseGmailMessage(message, label) {
  if (!message.labelIds?.includes(label) || message.labelIds.some(id => ['SENT','DRAFT','SPAM','TRASH'].includes(id))) return null
  const from = header(message,'from')
  const sender = (from.match(/<([^<>]+)>\s*$/)?.[1] ?? from).trim()
  const subject = header(message,'subject').trim()
  const body = plainParts(message.payload).join('\n').trim()||htmlParts(message.payload).join('\n').trim()
  const millis = Number(message.internalDate)
  if (!/^\S+@\S+\.\S+$/.test(sender) || !subject || !body || !message.id || !message.internalDate ||
      !Number.isFinite(millis) || !Number.isFinite(new Date(millis).getTime()) || subject.length > 300 || body.length > 18000) return null
  const parsed=emailInput.safeParse({ sender, subject, body, sourceDate:new Date(millis).toISOString().slice(0,10) })
  return parsed.success ? parsed.data : null
}
export function createGmail(db, { fetcher = fetch, env = process.env } = {}) {
  const configured = Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET)
  let pending, connection, enabled = false, auto = false, label = '', lastSync = null, lastResult = '', running = false
  let revision = 0, timer, failures=0, retryAt=0, lastSeen=0, nextCheck=null
  const touch=()=>{lastSeen=Date.now()}
  const status = () => ({ configured, connected:Boolean(connection), account:connection?.account ?? null,
    labels:connection?.labels ?? [], enabled, auto, label, lastSync, lastResult, running,nextCheck,
    hasOlder:Boolean(connection&&db.prepare('SELECT page_token FROM mail_backfill WHERE account_key=? AND label_id=?').get(connection.key,label)?.page_token) })
  function disconnect() {
    revision++; clearInterval(timer); timer=undefined; pending=undefined; connection=undefined
    enabled=false; auto=false; label=''; running=false; lastSync=null; lastResult=''; failures=0; retryAt=0;nextCheck=null
  }
  async function provider(url, options = {}) {
    const response = await fetcher(url, { ...options, signal:AbortSignal.timeout(15000) })
    if (!response.ok) throw new ProviderError(response.status)
    return response.json()
  }
  function begin(returnOrigin) {
    requireLocal(configured,503,'Set Gmail client ID and secret in the server environment.')
    requireLocal(['http://localhost:3001','http://localhost:5173'].includes(returnOrigin),400,'Invalid local return address.')
    const state=token(), verifier=token()
    pending={ state,verifier,returnOrigin, expires:Date.now()+300000,revision,generation:settings(db).generation }
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id:env.GMAIL_CLIENT_ID, redirect_uri:redirect, response_type:'code', scope,
      state, code_challenge:digest(verifier), code_challenge_method:'S256', access_type:'offline', prompt:'consent',
    })
  }
  async function exchange(values) {
    return provider('https://oauth2.googleapis.com/token', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:env.GMAIL_CLIENT_ID,client_secret:env.GMAIL_CLIENT_SECRET,...values}) })
  }
  async function finish(params) {
    const attempt=pending
    pending=undefined
    requireLocal(attempt && params.get('state')===attempt.state && Date.now()<attempt.expires,400,'Connection expired. Start again in Settings.')
    const code=params.get('code')
    if (!code || params.get('error')) return attempt.returnOrigin+'/?view=settings&mail=cancelled'
    try {
      const auth=await exchange({code,code_verifier:attempt.verifier,redirect_uri:redirect,grant_type:'authorization_code'})
      const headers={Authorization:'Bearer '+auth.access_token}
      const profile=await provider(apiBase+'profile',{headers})
      const labels=await provider(apiBase+'labels',{headers})
      requireLocal(attempt.revision===revision && attempt.generation===settings(db).generation,409,'Connection was cancelled.')
      disconnect()
      connection={account:profile.emailAddress, key:digest(profile.emailAddress.toLowerCase()), labels:(labels.labels??[]).map(({id,name})=>({id,name})),
        access:auth.access_token,refresh:auth.refresh_token,expires:Date.now()+Number(auth.expires_in??3600)*1000}
      return attempt.returnOrigin+'/?view=settings'
    } catch { return attempt.returnOrigin+'/?view=settings&mail=failed' }
  }
  async function get(path, active) {
    if (active.expires < Date.now()+30000) {
      if (!active.refresh) throw new ProviderError(401)
      const auth=await exchange({refresh_token:active.refresh,grant_type:'refresh_token'})
      active.access=auth.access_token; active.expires=Date.now()+Number(auth.expires_in??3600)*1000
    }
    return provider(apiBase+path,{headers:{Authorization:'Bearer '+active.access}})
  }
  async function sync(older=false) {
    requireLocal(connection && enabled,409,'Connect and start sync first.')
    requireLocal(!running,409,'A sync is already running.')
    requireLocal(Date.now()>=retryAt,429,'Wait briefly before retrying Gmail.')
    const active=connection, chosen=label, id=revision, generation=settings(db).generation
    const stillCurrent=()=>id===revision && generation===settings(db).generation && connection===active && enabled
    running=true
    try {
      let cursor=db.prepare('SELECT history_id FROM mail_cursors WHERE account_key=? AND label_id=?').get(active.key,chosen)?.history_id
      let nextCursor, ids=new Set(), olderToken, stale=false, continuation
      if(older){
        const previous=db.prepare('SELECT page_token FROM mail_backfill WHERE account_key=? AND label_id=?').get(active.key,chosen)?.page_token
        requireLocal(previous,409,'No older page is available.')
        const query=new URLSearchParams({labelIds:chosen,maxResults:'25',q:'-in:sent -in:drafts',pageToken:previous})
        const page=await get('messages?'+query,active)
        olderToken=page.nextPageToken??null
        for(const item of page.messages??[])ids.add(item.id)
      } else if (cursor) {
        const progress=db.prepare('SELECT * FROM mail_history_progress WHERE account_key=? AND label_id=?').get(active.key,chosen)
        let pageToken=progress?.start_cursor===cursor?progress.page_token:undefined, pages=0
        try {
          do {
            const query=new URLSearchParams({startHistoryId:cursor,labelId:chosen,maxResults:'100'})
            query.append('historyTypes','messageAdded'); query.append('historyTypes','labelAdded')
            if (pageToken) query.set('pageToken',pageToken)
            const history=await get('history?'+query,active)
            for (const event of history.history??[]) for (const record of [...(event.messagesAdded??[]),...(event.labelsAdded??[])]) ids.add(record.message.id)
            pageToken=history.nextPageToken
            nextCursor=history.historyId
            if (++pages>=10 && pageToken){continuation=pageToken;nextCursor=undefined;break}
            if(!stillCurrent())return status()
          } while(pageToken)
        } catch (error) { if (error.status!==404) throw error; cursor=undefined; ids.clear();stale=true;continuation=undefined }
      }
      if (!cursor&&!older) {
        nextCursor=(await get('profile',active)).historyId
        const query=new URLSearchParams({labelIds:chosen,maxResults:'25',q:'-in:sent -in:drafts'})
        const first=await get('messages?'+query,active)
        olderToken=first.nextPageToken??null
        for (const item of first.messages??[]) ids.add(item.id)
      }
      const items=[]
      let skipped=0
      for (const messageId of ids) {
        if (!stillCurrent()) return status()
        try {
          const message=await get('messages/'+encodeURIComponent(messageId)+'?format=full',active)
          const parsed=parseGmailMessage(message,chosen)
          if(parsed&&parsed.sender.toLowerCase()===active.account.toLowerCase()){skipped++;continue}
          if (parsed) items.push([messageId,parsed]); else skipped++
        } catch (error) { if(error.status!==404) throw error; skipped++ }
      }
      if (!stillCurrent()) return status()
      let added=0, accepted=0, duplicates=0
      // Durable message imports precede the checkpoint. Retries deduplicate by provider message ID.
      for (const [messageId,parsed] of items) {
        const {row,duplicate}=ingestEmail(db,parsed,'gmail',active.key,messageId)
        if (duplicate) duplicates++; else { added++; if(auto && !older && !stale && autoLog(db,row)) accepted++ }
      }
      transaction(db,()=>{
        if(nextCursor)db.prepare('INSERT OR REPLACE INTO mail_cursors VALUES (?,?,?)').run(active.key,chosen,String(nextCursor))
        if(!older){
          if(continuation)db.prepare('INSERT OR REPLACE INTO mail_history_progress VALUES (?,?,?,?)').run(active.key,chosen,cursor,continuation)
          else db.prepare('DELETE FROM mail_history_progress WHERE account_key=? AND label_id=?').run(active.key,chosen)
        }
        if(olderToken!==undefined)db.prepare('INSERT OR REPLACE INTO mail_backfill VALUES (?,?,?)').run(active.key,chosen,olderToken)
      })
      lastSync=new Date().toISOString(); lastResult=added+' imported · '+accepted+' auto-logged · '+duplicates+' already seen · '+skipped+' skipped'
      if(stale)lastResult+=' · History expired. Recent messages reconciled; load older pages to check the gap.'
      if(continuation)lastResult+=' · More history remains. Sync again to continue.'
      failures=0; retryAt=0;nextCheck=new Date(Date.now()+interval).toISOString()
    } catch (error) {
      if (stillCurrent()) {
        if (error.status===401 || error.status===403) { disconnect(); lastResult='Access expired or denied. Reconnect.' }
        else { retryAt=Date.now()+Math.min(300000,15000*2**Math.min(failures++,4)); lastResult='Sync interrupted. Retry after a short delay.' }
      }
    } finally { if(id===revision) running=false }
    return status()
  }
  function start(chosen, autoLogEnabled) {
    requireLocal(connection?.labels.some(item=>item.id===chosen),400,'Select an available Gmail label.')
    requireLocal(!running,409,'Wait for the current sync to finish.')
    revision++; clearInterval(timer); label=chosen; auto=autoLogEnabled; enabled=true; retryAt=0; failures=0
    touch()
    nextCheck=new Date(Date.now()+interval).toISOString()
    timer=setInterval(()=>{ if(enabled && !running && Date.now()>=retryAt && Date.now()-lastSeen<35_000) void sync().catch(()=>{}) },interval)
    timer.unref?.()
    return status()
  }
  function stop() { revision++; clearInterval(timer); timer=undefined; enabled=false; auto=false; running=false;nextCheck=null; return status() }
  return {status,begin,finish,start,sync,stop,disconnect,touch}
}
