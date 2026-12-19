import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'
import { settings } from './db.mjs'
import { interactionInput } from '../shared/schema.mjs'
import { requireLocal } from './crm.mjs'

const digest=t=>createHash('sha256').update(t).digest('hex')
const key=()=>randomBytes(32).toString('base64url')
const uuid=z.uuid(), str=z.string().min(1).max(200)
const definitions={
  rounds_status:{description:'Read only connection and queue status.',schema:z.strictObject({})},
  rounds_request_capture:{description:'Request owner approval for a call capture or inbox sync. Cannot activate capture.',schema:z.strictObject({requestId:uuid,kind:z.enum(['call','inbox_sync'])})},
  rounds_request_status:{description:'Read your own capture request status.',schema:z.strictObject({requestId:uuid})},
  rounds_read_excerpt:{description:'Read only an explicitly shared filtered excerpt.',schema:z.strictObject({grantId:uuid})},
  rounds_propose_interaction:{description:'Propose an editable interaction supported by the shared excerpt. Never saves to CRM.',schema:z.strictObject({requestId:uuid,grantId:uuid,revision:z.number().int().positive(),notes:z.string().trim().min(1).max(2000),outcome:z.enum(['context','followup','wait','resolved']),actionText:z.string().max(140).nullable(),reviewDate:z.string().nullable(),evidence:z.array(z.strictObject({segmentId:z.number().int().positive(),quote:z.string().min(1).max(2000)})).min(1).max(20)})}
}
export function createBridge(db,{audio,gmail}) {
  const clients=new Map(),grants=new Map(),requests=new Map()
  const validClient=c=>c&&c.expires>Date.now()&&c.generation===settings(db).generation
  const list=()=>[...clients.values()].filter(validClient).map(({id,label,expires,verified,lastRequest})=>({id,label,expires,verified,lastRequest}))
  function findClient(id){const c=clients.get(id);requireLocal(validClient(c),404,'Connection unavailable.');return c}
  function capture(id){const row=db.prepare("SELECT * FROM captures WHERE id=? AND status='pending' AND source_date>=? AND source_date<=?").get(id,'2026-09-01',settings(db).day);requireLocal(row,409,'Capture is unavailable for sharing.');return row}
  function filter(text){
    let value=text.split(/\n(?:On .+ wrote:|From:|Sent:|--\s*$|>)/im)[0].replace(/<[^>]*>/g,' ').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[email]').replace(/(?:\+?\d[\s().-]*){9,}/g,'[phone]')
    const contacts=db.prepare('SELECT name FROM contacts').all().map(r=>r.name)
    const names=[...new Set([...contacts,...contacts.map(n=>n.split(' ')[0]),...db.prepare('SELECT name FROM customers').all().map(r=>r.name)])].sort((a,b)=>b.length-a.length)
    for(const name of names){const safe=name.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');value=value.replace(new RegExp(safe,'gi'),'[name]')}
    return value.trim().slice(0,12000)
  }
  const excerpt=row=>filter(row.body).split(/\n+/).filter(Boolean).map((text,i)=>({segmentId:i+1,text}))
  function getGrant(client,id){const g=grants.get(id);requireLocal(g&&g.clientId===client.id&&g.expires>Date.now()&&g.generation===settings(db).generation,403,'Grant expired or unavailable.');const row=capture(g.captureId);requireLocal(row.revision===g.revision&&digest(row.body)===g.bodyHash,409,'Capture changed.');return {g,row}}
  async function call(client,name,input){
    requireLocal(Object.hasOwn(definitions,name),404,'Unknown tool.')
    const p=definitions[name].schema.parse(input)
    client.lastRequest=new Date().toISOString()
    if(name==='rounds_status')return {version:'1',transcriber:audio.ready(),gmail:{enabled:gmail.status().enabled,connected:gmail.status().connected},pending:db.prepare("SELECT count(*) AS n FROM captures WHERE status='pending'").get().n}
    if(name==='rounds_request_capture'){
      const index=client.id+':'+p.requestId, old=requests.get(index)
      if(old){requireLocal(old.kind===p.kind,409,'Conflicting request.');return old}
      requireLocal(requests.size<200,429,'Request limit reached.')
      const item={id:p.requestId,clientId:client.id,label:client.label,kind:p.kind,state:'awaiting_owner',generation:client.generation}
      requests.set(index,item);return item
    }
    if(name==='rounds_request_status'){const item=requests.get(client.id+':'+p.requestId);requireLocal(item,404,'Request unavailable.');return item}
    const {g,row}=getGrant(client,p.grantId)
    if(name==='rounds_read_excerpt')return {revision:g.revision,segments:g.segments}
    requireLocal(p.revision===g.revision,409,'Capture changed.')
    requireLocal(p.evidence.every(e=>g.segments.some(s=>s.segmentId===e.segmentId&&s.text.includes(e.quote))),400,'Evidence quote is not in the shared excerpt.')
    if(p.reviewDate)requireLocal(g.segments.some(s=>s.text.includes(p.reviewDate)),400,'Review date must be explicitly supported by the shared excerpt.')
    const data=interactionInput.parse({requestId:row.id,practiceId:row.practice_id,contactId:row.contact_id,type:row.kind,occurredAt:row.source_date,notes:p.notes,outcome:p.outcome,actionText:p.actionText,reviewDate:p.reviewDate})
    const id=client.id+':'+p.requestId,payload=JSON.stringify({...data,evidence:p.evidence})
    const old=db.prepare('SELECT * FROM capture_proposals WHERE id=?').get(id)
    if(old){requireLocal(old.payload===payload&&old.capture_id===row.id&&old.revision===g.revision,409,'Proposal conflicts.');return {id,status:'pending_review'}}
    db.prepare('INSERT INTO capture_proposals VALUES (?,?,?,?,?)').run(id,row.id,g.revision,client.id,payload)
    return {id,status:'pending_review'}
  }
  return {
    enabled:()=>list().length>0,
    list,
    requests:()=>[...requests.values()].filter(r=>r.generation===settings(db).generation&&validClient(clients.get(r.clientId))),
    create(input){const {label}=z.strictObject({label:str}).parse(input);requireLocal(list().length<10,429,'Connection limit reached.');const token=key(),id=randomUUID();clients.set(id,{id,label,hash:digest(token),expires:Date.now()+24*3600000,generation:settings(db).generation,verified:false,lastRequest:null});return {id,token}},
    revoke(id){clients.delete(id);for(const [key,g] of grants)if(g.clientId===id)grants.delete(key);return {revoked:true}},
    revokeGrant(id){grants.delete(id);return {revoked:true}},
    preview(id){const row=capture(id);return {revision:row.revision,segments:excerpt(row)}},
    grant(input){const p=z.strictObject({captureId:uuid,clientId:uuid,revision:z.number().int(),consent:z.literal(true)}).parse(input);findClient(p.clientId);const row=capture(p.captureId);requireLocal(row.revision===p.revision,409,'Review has changed.');const segments=excerpt(row);requireLocal(segments.length,400,'No usable excerpt.');const id=randomUUID();grants.set(id,{clientId:p.clientId,captureId:row.id,revision:row.revision,segments,bodyHash:digest(row.body),generation:settings(db).generation,expires:Date.now()+5*60000});return {grantId:id,expiresIn:300}},
    async decide(input){const p=z.strictObject({clientId:uuid,requestId:uuid,approve:z.boolean()}).parse(input);findClient(p.clientId);const r=requests.get(p.clientId+':'+p.requestId);requireLocal(r?.state==='awaiting_owner',409,'Request is no longer pending.')
      if(!p.approve){r.state='declined';return r}
      if(r.kind==='call'){r.state='owner_ready';return r}
      r.state='running';try{const result=await gmail.sync();r.state=result.lastResult?.startsWith('Sync interrupted')||!result.connected?'failed':'finished'}catch{r.state='failed'}return r},
    proposals(id){return db.prepare('SELECT id,payload FROM capture_proposals WHERE capture_id=? ORDER BY rowid DESC').all(id).map(r=>({id:r.id,...JSON.parse(r.payload)}))},
    reset(){clients.clear();grants.clear();requests.clear()},
    authenticate(header){if(typeof header!=='string'||!header.startsWith('Bearer '))return null;const hash=digest(header.slice(7));return [...clients.values()].find(c=>validClient(c)&&c.hash===hash)??null},
    async rpc(client,message){
      const id=message?.id??null
      const fail=(code,error)=>({jsonrpc:'2.0',id,error:{code,message:error}})
      if(!message||message.jsonrpc!=='2.0'||typeof message.method!=='string')return fail(-32600,'Invalid request')
      if(!Object.hasOwn(message,'id'))return null
      let result
      switch(message.method){
        case 'initialize': client.verified=true;result={protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(message.params?.protocolVersion)?message.params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'rounds',version:'1.0.0'}};break
        case 'ping':result={};break
        case 'tools/list':result={tools:Object.entries(definitions).map(([name,d])=>({name,description:d.description,inputSchema:z.toJSONSchema(d.schema)}))};break
        case 'tools/call':try{const value=await call(client,message.params?.name,message.params?.arguments??{});result={content:[{type:'text',text:JSON.stringify(value)}]}}catch(e){result={isError:true,content:[{type:'text',text:e.status?e.message:'Invalid tool input.'}]}}break
        default:return fail(-32601,'Method not found')
      }
      return {jsonrpc:'2.0',id,result}
    }
  }
}
