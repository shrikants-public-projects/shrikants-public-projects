import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase, reset, settings } from '../server/db.mjs'
import { installFixtures, suggestCapture } from '../server/insights.mjs'
import { directory, findPractice, snapshot } from '../server/crm.mjs'
import { acceptCapture, autoLog, ignoreCapture, importSample, ingestEmail, listCaptures } from '../server/captures.mjs'
import { createGmail, parseGmailMessage } from '../server/gmail.mjs'
import { createRoundsServer } from '../server/index.mjs'

function fixture(t) {
  const db=openDatabase(':memory:'); installFixtures(db); t.after(()=>db.close())
  return db
}
const count=s=>s.practices.filter(p=>['urgent','follow'].includes(p.action?.group)).length
function acceptance(row, changes={}) {
  return {requestId:row.id,practiceId:'cust_004',contactId:'contact_005',type:'email',
    occurredAt:row.source_date,notes:row.body,outcome:'followup',actionText:'Call Megan about the recurring delay',reviewDate:null,...changes}
}
test('sample review, exact identity, duplicates, atomic accept, evidence and reset',t=>{
  const db=fixture(t), before=snapshot(db), {row}=importSample(db)
  assert.equal(row.contact_id,'contact_005')
  assert.equal(importSample(db).duplicate,true)
  assert.equal(count(snapshot(db)),count(before))
  assert.equal(snapshot(db).pendingImports,1)
  assert.deepEqual(snapshot(db).practices,before.practices)
  const data=acceptance(row)
  assert.throws(()=>acceptCapture(db,row.id,{...data,contactId:'contact_015'}),/this practice/)
  assert.equal(listCaptures(db).length,1)
  const id=acceptCapture(db,row.id,data)
  assert.equal(acceptCapture(db,row.id,data),id)
  assert.throws(()=>acceptCapture(db,row.id,{...data,notes:'Different'}),/already saved/)
  assert.equal(snapshot(db).pendingImports,0)
  assert.equal(count(snapshot(db)),count(before)+1)
  const practice=snapshot(db).practices.find(p=>p.id==='cust_004')
  assert.equal(practice.events.filter(e=>e.id===id).length,1)
  assert.equal(practice.events[0].capture.source,'sample')
  assert.equal(practice.action.requestEvidenceId,id)
  reset(db,undefined,installFixtures)
  assert.equal(count(snapshot(db)),count(before))
})
test('paste normalization, unknown sender, future dates, ignore and context-only auto-log',t=>{
  const db=fixture(t), email=db.prepare("SELECT email FROM contacts WHERE id='contact_005'").get().email
  const input={sender:email.toUpperCase(),subject:'Question',sourceDate:'2026-09-02',body:'Please call.\r\nThank you.'}
  const {row}=ingestEmail(db,input)
  assert.equal(ingestEmail(db,{...input,sender:email,body:'Please call.\nThank you.'}).duplicate,true)
  assert.equal(autoLog(db,row),false)
  assert.throws(()=>acceptCapture(db,row.id,acceptance(row)),/on or before/)
  db.prepare('UPDATE settings SET day=?').run('2026-09-02')
  assert.equal(autoLog(db,row),true)
  assert.equal(snapshot(db).practices.find(p=>p.id==='cust_004').action,null)
  const unknown=ingestEmail(db,{...input,sender:'unknown@example.org'}).row
  assert.equal(unknown.contact_id,null)
  assert.equal(autoLog(db,unknown),false)
  ignoreCapture(db,unknown.id)
  assert.equal(ingestEmail(db,{...input,sender:'unknown@example.org'}).duplicate,true)
  assert.equal(listCaptures(db).length,0)
})
const message=(email,extra={})=>({id:'message1',internalDate:String(Date.parse('2026-09-01')),labelIds:['L1'],
  payload:{headers:[{name:'From',value:'Megan <'+email+'>'},{name:'Subject',value:'Callback'}],
    mimeType:'multipart/alternative',parts:[{mimeType:'text/plain',body:{data:Buffer.from('Please call me.').toString('base64url')}},
      {mimeType:'text/html',body:{data:Buffer.from('<img src="https://example.org/track">').toString('base64url')}},
      {mimeType:'text/plain',filename:'attachment.txt',body:{data:Buffer.from('Ignore me').toString('base64url')}}]},...extra})
test('Gmail parser accepts labeled text only, ignores attachments, outbound and HTML-only',()=>{
  const example=message('contact@example.org')
  assert.equal(parseGmailMessage(example,'L1').body,'Please call me.')
  assert.equal(parseGmailMessage({...example,labelIds:['L1','SENT']},'L1'),null)
  assert.equal(parseGmailMessage(example,'other'),null)
  assert.equal(parseGmailMessage({...example,payload:{...example.payload,parts:example.payload.parts.slice(1)}},'L1'),null)
})
test('mocked Gmail read-only connection, bounded sync, replay and expired cursor',async t=>{
  const db=fixture(t), email=db.prepare("SELECT email FROM contacts WHERE id='contact_005'").get().email
  let stale=true
  const mock=async (url,options)=>{
    if(url.includes('/token')) {assert.ok(options.body.get('code_verifier'));return Response.json({access_token:'mock',refresh_token:'mock-refresh',expires_in:3600})}
    if(url.endsWith('/profile'))return Response.json({emailAddress:'owner@example.org',historyId:'42'})
    if(url.endsWith('/labels'))return Response.json({labels:[{id:'L1',name:'Synthetic'}]})
    if(url.includes('/history?')&&stale){stale=false;return new Response('',{status:404})}
    if(url.includes('/history?'))return Response.json({historyId:'43',history:[{messagesAdded:[{message:{id:'message1'}}]}]})
    if(url.includes('/messages?'))return Response.json({messages:[{id:'message1'}]})
    if(url.includes('/messages/message1?'))return Response.json(message(email))
    assert.fail(url)
  }
  const gmail=createGmail(db,{fetcher:mock,env:{GMAIL_CLIENT_ID:'id',GMAIL_CLIENT_SECRET:'secret'}})
  t.after(()=>gmail.disconnect())
  const url=new URL(gmail.begin('http://localhost:3001'))
  assert.equal(url.searchParams.get('scope'),'https://www.googleapis.com/auth/gmail.readonly')
  assert.equal(url.searchParams.get('code_challenge_method'),'S256')
  await gmail.finish(new URLSearchParams({code:'mock',state:url.searchParams.get('state')}))
  assert.equal(gmail.status().connected,true)
  gmail.start('L1',false)
  await gmail.sync();await gmail.sync();await gmail.sync()
  assert.equal(listCaptures(db).length,1)
  assert.equal(db.prepare('SELECT history_id FROM mail_cursors').get().history_id,'43')
  gmail.disconnect()
  assert.equal(gmail.status().connected,false)
})
test('disconnect invalidates an in-flight mailbox response',async t=>{
  const db=fixture(t), email=db.prepare("SELECT email FROM contacts WHERE id='contact_005'").get().email
  let release, started
  const waiting=new Promise(resolve=>{release=resolve})
  const requested=new Promise(resolve=>{started=resolve})
  const gmail=createGmail(db,{env:{GMAIL_CLIENT_ID:'id',GMAIL_CLIENT_SECRET:'secret'},fetcher:async url=>{
    if(url.includes('/token'))return Response.json({access_token:'mock',expires_in:3600})
    if(url.endsWith('/profile'))return Response.json({emailAddress:'owner@example.org',historyId:'42'})
    if(url.endsWith('/labels'))return Response.json({labels:[{id:'L1',name:'Synthetic'}]})
    if(url.includes('/messages?'))return Response.json({messages:[{id:'message1'}]})
    if(url.includes('/messages/message1?')){started();await waiting;return Response.json(message(email))}
    assert.fail(url)
  }})
  const url=new URL(gmail.begin('http://localhost:3001'))
  await gmail.finish(new URLSearchParams({code:'mock',state:url.searchParams.get('state')}))
  gmail.start('L1',true)
  const task=gmail.sync()
  await requested; gmail.disconnect(); release();await task
  assert.equal(listCaptures(db).length,0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM mail_cursors').get().n,0)
  assert.equal(count(snapshot(db)),6)
})
test('capture suggestion uses aliases, strips copied thread and rejects fabricated evidence and invalid dates',async t=>{
  const db=fixture(t), practice=findPractice(db,'cust_004'), text='Megan says please call.\nOn Sunday Kevin wrote:\n> hidden quote'
  const config={key:'mock',model:'mock'}
  const call=result=>suggestCapture(practice,text,config,directory(db),settings(db).day,async(url,options)=>{
    const request=JSON.parse(options.body)
    assert.equal(request.store,false)
    assert.doesNotMatch(request.messages[1].content,/Megan|hidden quote/)
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
  })
  const valid={notes:'Person_1 requests a callback.',outcome:'followup',actionText:'Call Person_1',reviewDate:null,evidence:'Person_1 says please call.',timingType:'none'}
  const response=await call(valid)
  assert.match(response.evidence,/Megan says please call/)
  await assert.rejects(call({...valid,evidence:'fabricated'}),/Unsupported suggestion/)
})

test('HTTP imports require current generation; repeated accepts are idempotent and originals load separately',async t=>{
  const db=fixture(t), server=createRoundsServer({db})
  await new Promise(resolve=>server.listen(0,'localhost',resolve))
  const base='http://localhost:'+server.address().port+'/api'
  const call=(path,data,generation=settings(db).generation)=>fetch(base+path,data===undefined?{}:{
    method:'POST',headers:{'Content-Type':'application/json','X-Rounds-Generation':generation},body:JSON.stringify(data)
  })
  try{
    assert.equal((await call('/captures/sample',{},'old')).status,409)
    const imported=await (await call('/captures/sample',{})).json()
    const row=imported.captures[0]
    assert.equal(imported.snapshot.pendingImports,1)
    const [a,b]=await Promise.all([call('/captures/'+row.id+'/accept',acceptance(row)),call('/captures/'+row.id+'/accept',acceptance(row))])
    assert.equal(a.status,200);assert.equal(b.status,200)
    const accepted=await a.json()
    const event=accepted.snapshot.practices.find(p=>p.id==='cust_004').events.find(e=>e.capture)
    assert.equal(event.capture.body,undefined)
    assert.equal((await (await call('/captures/'+row.id+'/source')).json()).body,row.body)
    await call('/reset',{confirm:true})
    assert.equal((await call('/captures/'+row.id+'/source')).status,404)
  } finally {await new Promise(resolve=>server.close(resolve))}
})
