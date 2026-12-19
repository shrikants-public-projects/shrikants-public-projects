import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConnection } from 'node:net'
import { runInNewContext } from 'node:vm'
import { openDatabase, settings } from '../server/db.mjs'
import { createRoundsServer } from '../server/index.mjs'
import { ingestCall, acceptCapture, listCaptures, importSample, autoLog } from '../server/captures.mjs'
import { snapshot } from '../server/crm.mjs'
import { installFixtures } from '../server/insights.mjs'
import { createGmail, parseGmailMessage } from '../server/gmail.mjs'

const count=s=>s.practices.filter(p=>['urgent','follow'].includes(p.action?.group)).length
const input=()=>({requestId:randomUUID(),practiceId:'cust_004',contactId:'contact_005',sourceDate:'2026-09-01',body:'Megan asks for a callback about the recurring delay.'})
test('unified call review keeps pending work isolated and saves exactly once',()=>{
  const db=openDatabase(':memory:');try{
    installFixtures(db);const before=snapshot(db),data=input()
    const {row}=ingestCall(db,data);assert.equal(row.kind,'call');assert.equal(row.sender,'')
    assert.equal(ingestCall(db,data).duplicate,true);assert.deepEqual(snapshot(db).practices,before.practices)
    const accept={requestId:row.id,practiceId:data.practiceId,contactId:data.contactId,type:'call',occurredAt:data.sourceDate,notes:data.body,outcome:'followup',actionText:'Call Megan',reviewDate:null,revision:1}
    assert.throws(()=>acceptCapture(db,row.id,{...accept,type:'email'}),/source date and type/)
    const id=acceptCapture(db,row.id,accept);assert.equal(acceptCapture(db,row.id,accept),id);assert.equal(count(snapshot(db)),7)
    assert.equal(snapshot(db).practices.find(p=>p.id===data.practiceId).events[0].capture.kind,'call')
  }finally{db.close()}
})
async function harness(audioOptions){
  const db=openDatabase(':memory:'),server=createRoundsServer({db,audioOptions})
  await new Promise(r=>server.listen(0,'localhost',r))
  const port=server.address().port,base='http://localhost:'+port,gen=()=>settings(db).generation,origin='http://localhost:3001'
  const pair=await fetch(base+'/api/owner/session',{method:'POST',headers:{Origin:origin,'X-Rounds-Owner':'1'}})
  assert.equal(pair.status,200);const cookie=pair.headers.get('set-cookie').split(';')[0]
  const owner=(path,data)=>fetch(base+'/api'+path,{method:data===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json','X-Rounds-Generation':gen()},body:data===undefined?undefined:JSON.stringify(data)})
  return {db,server,port,base,origin,owner,cookie,close:async()=>{await new Promise(r=>server.close(r));db.close()}}
}
test('business photos are bounded, owner-only, replaceable, removable and excluded from history',async()=>{
  const h=await harness()
  try {
    const image='UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoIAAgAAMAWJaACdLoB+AADsAD+8sp//PzO7cX9Vv/ucD2cD2cD+cAAAAA='
    const replacement='UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoIAAgAAMAWJaACdLoB+AADsAD++LUX/20P6ln6ln+eh/52C1Vm+0oA'
    const path='/practices/cust_004/image',before=snapshot(h.db)
    assert.equal((await h.owner(path,{image:'bm90IGFuIGltYWdl'})).status,400)
    const saved=await (await h.owner(path,{image})).json(),url=saved.practices.find(p=>p.id==='cust_004').imageUrl
    assert.ok(url.startsWith('/api'+path+'?v='));assert.equal(count(saved),count(before))
    assert.equal((await fetch(h.base+url)).status,403)
    const read=await fetch(h.base+url,{headers:{Cookie:h.cookie}});assert.equal(read.headers.get('content-type'),'image/webp');assert.deepEqual(Buffer.from(await read.arrayBuffer()),Buffer.from(image,'base64'))
    const next=await (await h.owner(path,{image:replacement})).json();assert.notEqual(next.practices.find(p=>p.id==='cust_004').imageUrl,url)
    assert.equal(h.db.prepare('SELECT count(*) AS n FROM practice_images').get().n,1)
    const removed=await (await h.owner(path,{image:null})).json();assert.equal(removed.practices.find(p=>p.id==='cust_004').imageUrl,null)
    assert.equal((await fetch(h.base+url,{headers:{Cookie:h.cookie}})).status,404)
    await h.owner(path,{image});await h.owner('/reset',{confirm:true});assert.equal(h.db.prepare('SELECT count(*) AS n FROM practice_images').get().n,0)
  }finally{await h.close()}
})
test('MCP round trip requires identity, grant, valid evidence and owner acceptance',async()=>{
  const h=await harness()
  try{
    const data=input(), imported=await (await h.owner('/captures/call',data)).json(),row=imported.captures[0]
    const pair=await (await h.owner('/bridge/connect',{label:'Test client'})).json()
    const rpc=async (method,params={})=>{
      const res=await fetch(h.base+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+pair.token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
      assert.equal(res.status,200);return (await res.json()).result
    }
    assert.equal((await rpc('initialize',{protocolVersion:'2025-11-25'})).serverInfo.name,'rounds')
    assert.equal((await rpc('tools/list')).tools.length,5)
    const call=(name,args)=>rpc('tools/call',{name,arguments:args})
    const request=JSON.parse((await call('rounds_request_capture',{requestId:randomUUID(),kind:'call'})).content[0].text);assert.equal(request.state,'awaiting_owner')
    const approval=await (await h.owner('/bridge/decision',{clientId:pair.id,requestId:request.id,approve:true})).json()
    assert.equal(approval.state,'owner_ready');assert.equal(h.db.prepare('SELECT count(*) AS n FROM capture_jobs').get().n,0)
    assert.equal(JSON.parse((await call('rounds_request_status',{requestId:request.id})).content[0].text).state,'owner_ready')
    assert.equal((await call('rounds_read_excerpt',{grantId:randomUUID()})).isError,true)
    const preview=await (await h.owner('/captures/'+row.id+'/excerpt')).json()
    assert.doesNotMatch(preview.segments[0].text,/Megan Brooks/)
    const grant=await (await h.owner('/bridge/grant',{captureId:row.id,clientId:pair.id,revision:row.revision,consent:true})).json()
    const shared=JSON.parse((await call('rounds_read_excerpt',{grantId:grant.grantId})).content[0].text)
    const proposal={requestId:randomUUID(),grantId:grant.grantId,revision:shared.revision,notes:'Callback requested.',outcome:'followup',actionText:'Arrange callback',reviewDate:null,evidence:[{segmentId:1,quote:'fabricated'}]}
    assert.equal((await call('rounds_propose_interaction',proposal)).isError,true)
    proposal.evidence[0].quote='asks for a callback'
    assert.equal(JSON.parse((await call('rounds_propose_interaction',proposal)).content[0].text).status,'pending_review')
    assert.equal(count(snapshot(h.db)),6);assert.equal((await (await h.owner('/captures/'+row.id+'/proposals')).json()).length,1)
    await h.owner('/bridge/revoke-grant',{id:grant.grantId})
    assert.equal((await call('rounds_read_excerpt',{grantId:grant.grantId})).isError,true)
    assert.equal((await fetch(h.base+'/api/snapshot',{headers:{Authorization:'Bearer '+pair.token}})).status,403)
    assert.equal((await fetch(h.base+'/api/snapshot')).status,403)
    const accepted=await h.owner('/captures/'+row.id+'/accept',{requestId:row.id,revision:row.revision,practiceId:data.practiceId,contactId:data.contactId,type:'call',occurredAt:data.sourceDate,notes:proposal.notes,outcome:proposal.outcome,actionText:proposal.actionText,reviewDate:null})
    assert.equal(accepted.status,200);assert.equal(count(snapshot(h.db)),7)
    await h.owner('/bridge/revoke',{id:pair.id})
    assert.equal((await fetch(h.base+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+pair.token}})).status,401)
  }finally{await h.close()}
})
function openSocket(h){
  return new Promise((resolve,reject)=>{
    const socket=createConnection({port:h.port,host:'localhost'}),queue=[],waiters=[];let pending=Buffer.alloc(0),upgraded=false
    const timer=setTimeout(()=>{socket.destroy();reject(Error('socket timeout'))},4000)
    socket.on('connect',()=>socket.write('GET /api/audio/v1 HTTP/1.1\r\nHost: localhost:'+h.port+'\r\nOrigin: '+h.origin+'\r\nCookie: '+h.cookie+'\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: '+randomBytes(16).toString('base64')+'\r\n\r\n'))
    const send=(op,payload)=>{const b=Buffer.isBuffer(payload)?Buffer.from(payload):Buffer.from(JSON.stringify(payload)),mask=randomBytes(4),header=b.length<126?Buffer.from([0x80|op,0x80|b.length]):Buffer.from([0x80|op,0xfe,b.length>>8,b.length&255]);for(let i=0;i<b.length;i++)b[i]^=mask[i%4];socket.write(Buffer.concat([header,mask,b]))}
    const peer={send,close:()=>socket.destroy(),next:()=>queue.length?Promise.resolve(queue.shift()):new Promise((r,j)=>{const t=setTimeout(()=>j(Error('message timeout')),4000);waiters.push(v=>{clearTimeout(t);r(v)})})}
    socket.on('data',chunk=>{pending=Buffer.concat([pending,chunk]);if(!upgraded){const end=pending.indexOf('\r\n\r\n');if(end<0)return;assert.match(pending.subarray(0,end).toString(),/101 Switching Protocols/);pending=pending.subarray(end+4);upgraded=true;clearTimeout(timer);resolve(peer)}
      while(pending.length>=2){let len=pending[1]&127,at=2;if(len===126){if(pending.length<4)return;len=pending.readUInt16BE(2);at=4}if(pending.length<at+len)return;const op=pending[0]&15,b=pending.subarray(at,at+len);pending=pending.subarray(at+len);if(op===1){const v=JSON.parse(b.toString());if(waiters.length)waiters.shift()(v);else queue.push(v)}else if(op===8)socket.end()}})
    socket.on('error',reject)
  })
}
test('authenticated socket sends real PCM, deduplicates a frame, finalizes WAV and removes spool',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'rounds-pcm-test-'))
  let verified=false
  const h=await harness({directory,transcriber:{ready:()=>true,run:async file=>{const b=readFileSync(file);assert.equal(b.subarray(0,4).toString(),'RIFF');assert.equal(b.readUInt32LE(40),3200);assert.equal(b.readInt16LE(44),1200);verified=true;return [{startMs:0,endMs:100,text:'Synthetic callback request.'}]}}})
  let peer
  try{
    const d=input(),created=await (await h.owner('/call-sessions',{requestId:d.requestId,practiceId:d.practiceId,contactId:d.contactId,language:'en',timezone:'Asia/Kolkata',consent:true})).json()
    assert.ok(created.ticket);peer=await openSocket(h);peer.send(1,{type:'auth',ticket:created.ticket});assert.equal((await peer.next()).type,'ready')
    const frame=Buffer.alloc(3208);for(let i=8;i<frame.length;i+=2)frame.writeInt16LE(1200,i)
    peer.send(2,frame);assert.equal((await peer.next()).sequence,0);peer.send(2,frame);assert.equal((await peer.next()).sequence,0)
    peer.send(1,{type:'stop',sequence:0,samples:1600});assert.equal((await peer.next()).type,'transcribing');assert.equal((await peer.next()).type,'complete')
    assert.equal(verified,true);assert.equal(listCaptures(h.db)[0].kind,'call');assert.equal(readdirSync(directory).length,0)
  }finally{peer?.close();await h.close()}
})
test('worklet mixes both synthetic inputs, downsamples into 100ms PCM and leaves output silent',()=>{
  let Processor, messages=[]
  class Base {constructor(){this.port={postMessage:m=>messages.push(m)}}}
  runInNewContext(readFileSync(new URL('../public/audio/pcm-worklet.js',import.meta.url),'utf8'),{
    AudioWorkletProcessor:Base,sampleRate:48000,registerProcessor:(_,p)=>{Processor=p}
  })
  const p=new Processor();p.port.onmessage({data:'start'})
  const a=new Float32Array(480).fill(.2),b=new Float32Array(480).fill(.4)
  for(let i=0;i<10;i++){const output=new Float32Array(480);p.process([[a],[b]],[[output]]);assert.ok(output.every(x=>x===0))}
  const frame=messages.find(m=>m.type==='frame')
  assert.equal(frame.buffer.byteLength,3208)
  const bytes=Buffer.from(frame.buffer);assert.equal(bytes.readUInt32LE(0),0);assert.equal(bytes.readInt16LE(8),9830)
  p.port.onmessage({data:'pause'});messages=[];p.process([[a],[b]],[[new Float32Array(480)]]);assert.equal(messages.filter(m=>m.type==='frame').length,0)
})
test('failed transcription retains audio for one explicit owner retry and then deletes it',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'rounds-retry-test-'));let attempts=0
  const h=await harness({directory,transcriber:{ready:()=>true,run:async file=>{assert.equal(readFileSync(file).readUInt32LE(40),3200);if(++attempts===1)throw Error('synthetic failure');return [{startMs:0,endMs:100,text:'Synthetic callback request.'}]}}})
  let peer
  try{
    const d=input(),created=await (await h.owner('/call-sessions',{requestId:d.requestId,practiceId:d.practiceId,contactId:d.contactId,language:'en',timezone:'Asia/Kolkata',consent:true})).json()
    peer=await openSocket(h);peer.send(1,{type:'auth',ticket:created.ticket});assert.equal((await peer.next()).type,'ready')
    peer.send(2,Buffer.alloc(3208));assert.equal((await peer.next()).type,'ack');peer.send(1,{type:'stop',sequence:0,samples:1600});assert.equal((await peer.next()).type,'transcribing');assert.equal((await peer.next()).type,'retryable')
    assert.equal(readdirSync(directory).length,1);assert.equal(listCaptures(h.db).length,0)
    assert.equal((await h.owner('/call-sessions/'+created.id+'/retry',{})).status,200)
    for(let i=0;i<20&&!listCaptures(h.db).length;i++)await new Promise(r=>setTimeout(r,25))
    assert.equal(attempts,2);assert.equal(listCaptures(h.db).length,1);assert.equal(readdirSync(directory).length,0)
    assert.equal((await (await h.owner('/call-sessions/'+created.id+'/status')).json()).state,'complete')
    assert.equal((await h.owner('/call-sessions/'+created.id+'/retry',{})).status,409)
  }finally{peer?.close();await h.close()}
})
test('migration preserves existing accepted rows and creates a consistent pre-upgrade backup',()=>{
  const path=join(mkdtempSync(join(tmpdir(),'rounds-migration-')),'existing.sqlite')
  let db=openDatabase(path);installFixtures(db)
  const {row}=importSample(db);assert.equal(autoLog(db,row),true)
  const before=snapshot(db)
  // Restore the pre-v2 email-only schema on the disposable fixture database.
  db.exec('DROP TABLE capture_jobs; DROP TABLE capture_segments; DROP TABLE capture_proposals; DROP TABLE mail_backfill; DROP TABLE mail_history_progress; DROP INDEX capture_interaction_unique; ALTER TABLE captures DROP COLUMN kind; ALTER TABLE captures DROP COLUMN revision; ALTER TABLE captures DROP COLUMN source_timestamp; PRAGMA user_version=1');db.close()
  db=openDatabase(path);assert.deepEqual(snapshot(db),before);assert.equal(db.prepare('PRAGMA user_version').get().user_version,2);db.close()
  const backup=openDatabase(path+'.before-v2.sqlite');assert.deepEqual(snapshot(backup),before);backup.close()
})
test('Gmail history continuation persists across more than ten provider pages; older imports are review-only',async()=>{
  const db=openDatabase(':memory:')
  const email=db.prepare("SELECT email FROM contacts WHERE id='contact_005'").get().email
  const message=id=>({id,labelIds:['L1'],internalDate:String(Date.parse('2026-09-01')),payload:{headers:[{name:'From',value:email},{name:'Subject',value:'Synthetic'}],mimeType:'text/plain',body:{data:Buffer.from('Message '+id).toString('base64url')}}})
  let pages=0
  const gmail=createGmail(db,{env:{GMAIL_CLIENT_ID:'test',GMAIL_CLIENT_SECRET:'test'},fetcher:async url=>{
    if(url.includes('/token'))return Response.json({access_token:'test',expires_in:3600})
    if(url.endsWith('/profile'))return Response.json({emailAddress:'owner@example.org',historyId:'42'})
    if(url.endsWith('/labels'))return Response.json({labels:[{id:'L1',name:'Synthetic'}]})
    if(url.includes('/messages?')){const token=new URL(url).searchParams.get('pageToken');return Response.json(token?{messages:[{id:'older'}]}:{messages:[{id:'first'}],nextPageToken:'older-page'})}
    if(url.includes('/history?')){const n=Number(new URL(url).searchParams.get('pageToken')??1);pages++;return Response.json({historyId:'99',history:[{messagesAdded:[{message:{id:'p'+n}}]}],...(n<11?{nextPageToken:String(n+1)}:{})})}
    if(url.includes('/messages/'))return Response.json(message(url.split('/messages/')[1].split('?')[0]))
    assert.fail(url)
  }})
  try{
    const url=new URL(gmail.begin('http://localhost:3001'));await gmail.finish(new URLSearchParams({state:url.searchParams.get('state'),code:'test'}))
    gmail.start('L1',true);await gmail.sync();assert.equal(gmail.status().hasOlder,true)
    await gmail.sync(true);assert.equal(listCaptures(db).length,1)
    await gmail.sync();assert.equal(pages,10);assert.equal(db.prepare('SELECT history_id FROM mail_cursors').get().history_id,'42')
    await gmail.sync();assert.equal(pages,11);assert.equal(db.prepare('SELECT history_id FROM mail_cursors').get().history_id,'99')
    assert.equal(db.prepare('SELECT count(*) AS n FROM captures').get().n,13)
    const html=message('html');html.payload.mimeType='text/html';html.payload.body.data=Buffer.from('<p>Request <b>callback</b></p><script>alert(1)</script><img src="https://example.org">').toString('base64url')
    assert.equal(parseGmailMessage(html,'L1').body,'Request callback')
  }finally{gmail.disconnect();db.close()}
})
