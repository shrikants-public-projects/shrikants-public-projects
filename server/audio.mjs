import { createHash, randomUUID, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, openSync, writeSync, closeSync, fsyncSync, unlinkSync, readFileSync, readdirSync, statSync, statfsSync, accessSync, constants } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import { settings } from './db.mjs'
import { requireLocal } from './crm.mjs'
import { ingestCall } from './captures.mjs'

const maxSamples=16000*3600, maxFrame=3208, maxControl=4096
const token=()=>randomBytes(32).toString('base64url')
const sha=data=>createHash('sha256').update(data).digest('hex')
export function wavHeader(samples) {
  const b=Buffer.alloc(44); b.write('RIFF'); b.writeUInt32LE(36+samples*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*2,40);return b
}
export function localTranscriber(env=process.env) {
  const exe=env.ROUNDS_WHISPER_EXE, model=env.ROUNDS_WHISPER_MODEL
  const ready=()=>Boolean(exe&&model&&isAbsolute(exe)&&isAbsolute(model)&&existsSync(exe)&&existsSync(model))
  return {ready, async run(file,language,signal) {
    requireLocal(ready(),503,'Configure a local Whisper executable and model.')
    const prefix=file+'.result'
    try {
      await new Promise((resolve,reject)=>{
        const child=spawn(exe,['-m',model,'-f',file,'-l',language,'-oj','-of',prefix],{shell:false,stdio:'ignore',windowsHide:true,signal})
        const timeout=setTimeout(()=>{child.kill();reject(new Error('Transcription timeout'))},15*60_000)
        child.once('error',e=>{clearTimeout(timeout);reject(e)})
        child.once('exit',code=>{clearTimeout(timeout);code===0?resolve():reject(new Error('Transcription failed'))})
      })
      const rows=JSON.parse(readFileSync(prefix+'.json','utf8')).transcription
      if(!Array.isArray(rows))throw Error('No transcription')
      return rows.map(row=>({startMs:row.offsets?.from,endMs:row.offsets?.to,text:String(row.text??'').trim()})).filter(r=>r.text)
    } finally { try{unlinkSync(prefix+'.json')}catch{} }
  }}
}
// A small, bounded RFC6455 endpoint for binary PCM. Fragmentation and extensions
// are deliberately unsupported; browser clients send complete bounded messages.
function websocket(req,socket,head,receive,onClose) {
  const key=req.headers['sec-websocket-key']
  if(req.headers['sec-websocket-version']!=='13'||typeof key!=='string'||!/^[A-Za-z0-9+/]{22}==$/.test(key)||Buffer.from(key,'base64').length!==16)return socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n')
  let pending=Buffer.alloc(0),closed=false
  function send(op,payload) {
    if(closed||socket.destroyed)return
    const b=Buffer.isBuffer(payload)?payload:Buffer.from(payload)
    const h=b.length<126?Buffer.from([0x80|op,b.length]):Buffer.from([0x80|op,126,b.length>>8,b.length&255])
    socket.write(Buffer.concat([h,b]))
  }
  const peer={json:v=>send(1,JSON.stringify(v)),close(code=1000){if(closed)return;const b=Buffer.alloc(2);b.writeUInt16BE(code);send(8,b);closed=true;socket.end()}}
  function read(chunk) {
    if(closed)return
    pending=Buffer.concat([pending,chunk])
    while(pending.length>=2){
      const [a,b]=pending,op=a&15;let len=b&127,at=2
      if((a&0xf0)!==0x80||!(b&128)||![1,2,8,9,10].includes(op)||len===127)return peer.close(1002)
      if(len===126){if(pending.length<4)return;len=pending.readUInt16BE(2);at=4}
      if(len>(op===2?maxFrame:op>=8?125:maxControl))return peer.close(1009)
      if(pending.length<at+4+len)return
      const mask=pending.subarray(at,at+4),payload=Buffer.from(pending.subarray(at+4,at+4+len));pending=pending.subarray(at+4+len)
      for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4]
      if(op===8)return peer.close()
      if(op===9){send(10,payload);continue} if(op===10)continue
      try{receive(peer,op,payload)}catch(e){peer.json({type:'error',message:e.status?e.message:'Audio stream interrupted.'});return peer.close(1008)}
    }
  }
  socket.on('data',read);socket.on('error',()=>peer.close(1011));socket.once('close',()=>{closed=true;onClose(peer)})
  if(head.length)queueMicrotask(()=>read(head))
  return peer
}
export function createAudio(db,{transcriber=localTranscriber(),directory=join(tmpdir(),'rounds-private-audio-'+sha(process.env.USERNAME??'local').slice(0,12))}={}) {
  const sessions=new Map(), tickets=new Map()
  for(const row of db.prepare("SELECT id FROM capture_jobs WHERE state='interrupted' AND failure='restart'").all())if(/^[a-f0-9-]{36}$/.test(row.id)){
    for(const suffix of ['.wav','.wav.result.json'])try{unlinkSync(join(directory,row.id+suffix))}catch{}
  }
  // Use unpredictable session filenames, private per-user storage, and no web-root paths.
  function cleanup(s){clearTimeout(s.timer);clearTimeout(s.resumeTimer);s.controller?.abort();if(s.fd!==undefined){try{closeSync(s.fd)}catch{}s.fd=undefined}try{unlinkSync(s.file)}catch{};try{unlinkSync(s.file+'.result.json')}catch{}}
  function state(s,value,failure=null,capture=null){
    s.state=value;db.prepare('UPDATE capture_jobs SET state=?,failure=?,capture_id=? WHERE id=?').run(value,failure,capture,s.id)
  }
  function discard(s,reason='discarded'){if(!sessions.has(s.id))return;s.peer?.close();cleanup(s);state(s,reason);sessions.delete(s.id);for(const [k,v] of tickets)if(v.id===s.id)tickets.delete(k)}
  function check(s){requireLocal(s&&s.generation===settings(db).generation&&Date.now()<s.expires,409,'Call session expired.')}
  function ticket(s){for(const [k,v] of tickets)if(v.id===s.id)tickets.delete(k);const value=token();tickets.set(sha(value),{id:s.id,expires:Date.now()+30000});return value}
  function ready(){try{if(!transcriber.ready())return false;mkdirSync(directory,{recursive:true,mode:0o700});accessSync(directory,constants.W_OK);const space=statfsSync(directory);return space.bavail*space.bsize>128*1024*1024}catch{return false}}
  function create(input) {
    const data=z.strictObject({requestId:z.uuid(),practiceId:z.string(),contactId:z.string(),language:z.enum(['en','hi','auto']),timezone:z.string().max(100),consent:z.literal(true)}).parse(input)
    requireLocal(ready(),503,'Local transcription or private storage needs setup. Import a transcript instead.')
    requireLocal(db.prepare('SELECT id FROM contacts WHERE id=? AND customer_id=?').get(data.contactId,data.practiceId),400,'Choose a contact at this practice.')
    for(const s of sessions.values())if(s.requestId===data.requestId&&s.state==='created'){check(s);return {id:s.id,ticket:ticket(s),sourceDate:s.sourceDate}}
    requireLocal(![...sessions.values()].some(s=>['created','recording','transcribing','interrupted','retryable'].includes(s.state)),409,'Finish or discard the active call.')
    let sourceDate;try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:data.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());sourceDate=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-')}catch{requireLocal(false,400,'Invalid capture timezone.')}
    mkdirSync(directory,{recursive:true,mode:0o700})
    // Reclaim stale spool files only in the application's reserved directory.
    for(const name of readdirSync(directory))if(/^[a-f0-9-]{36}\.wav(?:\.result\.json)?$/.test(name)){const f=join(directory,name);try{if(Date.now()-statSync(f).mtimeMs>90*60_000)unlinkSync(f)}catch{}}
    const id=randomUUID(), file=join(directory,id+'.wav'), fd=openSync(file,'wx',0o600)
    writeSync(fd,wavHeader(0));const s={...data,id,file,fd,sourceDate,generation:settings(db).generation,expires:Date.now()+90*60_000,state:'created',seq:-1,samples:0,hashes:[],timestamp:new Date().toISOString()}
    try{db.prepare('INSERT INTO capture_jobs(id,generation,state,consent_at,expires_at) VALUES (?,?,?,?,?)').run(id,s.generation,s.state,s.timestamp,new Date(s.expires).toISOString())}catch(e){cleanup(s);throw e}
    sessions.set(id,s);s.timer=setTimeout(()=>discard(s,'expired'),90*60_000);s.timer.unref?.()
    return {id,ticket:ticket(s),sourceDate}
  }
  async function finalize(s,peer) {
    let retain=false
    try{
      state(s,'transcribing');if(s.fd!==undefined){writeSync(s.fd,wavHeader(s.samples),0,44,0);fsyncSync(s.fd);closeSync(s.fd);s.fd=undefined}
      peer?.json({type:'transcribing'});s.controller=new AbortController()
      const segments=await transcriber.run(s.file,s.language,s.controller.signal)
      check(s);requireLocal(s.state==='transcribing',409,'Call discarded.')
      const body=segments.map(r=>r.text).join('\n').trim()
      const {row}=ingestCall(db,{requestId:s.id,practiceId:s.practiceId,contactId:s.contactId,sourceDate:s.sourceDate,body},{source:'recording',timestamp:s.timestamp,segments})
      state(s,'complete',null,row.id);peer?.json({type:'complete',captureId:row.id})
    }catch{if(s.state==='transcribing'){
      if(!s.retried&&s.fd===undefined&&existsSync(s.file)){retain=true;s.expires=Date.now()+15*60_000;clearTimeout(s.timer);s.timer=setTimeout(()=>discard(s,'expired'),15*60_000);s.timer.unref?.();state(s,'retryable','transcription');peer?.json({type:'retryable',message:'Transcription failed. Retry locally within 15 minutes, or discard the temporary audio.'})}
      else{state(s,'failed','transcription');peer?.json({type:'error',message:'Transcription failed. Import a transcript or record again.'})}
    }}
    finally{if(!retain){cleanup(s);sessions.delete(s.id)}peer?.close()}
  }
  function upgrade(req,socket,head) {
    let session
    const timeout=setTimeout(()=>{if(!session)socket.destroy()},3000)
    websocket(req,socket,head,(peer,op,payload)=>{
      if(!session) {
        requireLocal(op===1,403,'Authenticate first.')
        const auth=z.strictObject({type:z.literal('auth'),ticket:z.string().max(100)}).parse(JSON.parse(payload.toString()))
        const grant=tickets.get(sha(auth.ticket));tickets.delete(sha(auth.ticket))
        requireLocal(grant&&grant.expires>Date.now(),403,'Audio ticket expired.')
        const s=sessions.get(grant.id);check(s)
        requireLocal(['created','interrupted'].includes(s.state)&&!s.peer,409,'Call already connected.')
        session=s;s.peer=peer;s.started??=Date.now();clearTimeout(timeout);clearTimeout(s.resumeTimer);state(s,'recording');peer.json({type:'ready',ack:s.seq,format:'pcm_s16le',sampleRate:16000,frameSamples:1600});return
      }
      const s=session;check(s)
      if(op===2) {
        requireLocal(s.state==='recording'&&payload.length>=10&&payload.length<=maxFrame&&(payload.length-8)%2===0,400,'Invalid audio frame.')
        const seq=payload.readUInt32LE(0),offset=payload.readUInt32LE(4),samples=(payload.length-8)/2,hash=sha(payload)
        if(seq<=s.seq){requireLocal(s.hashes[seq]===hash,409,'Conflicting audio frame.');peer.json({type:'ack',sequence:s.seq});return}
        requireLocal(seq===s.seq+1&&offset===s.samples&&s.samples+samples<=maxSamples,409,'Audio sequence or limit exceeded.')
        requireLocal((s.samples+samples)/16000<=(Date.now()-s.started)/1000+5,429,'Audio frames arrived faster than real time.')
        requireLocal(!s.shortFrame,409,'A final frame was already received.')
        writeSync(s.fd,payload.subarray(8));s.seq=seq;s.samples+=samples;s.hashes.push(hash);s.shortFrame=samples<1600
        db.prepare('UPDATE capture_jobs SET checkpoint=? WHERE id=?').run(seq,s.id);peer.json({type:'ack',sequence:seq});return
      }
      const msg=JSON.parse(payload.toString())
      if(msg.type==='cancel'){discard(s);return}
      if(msg.type==='stop') {
        if(s.state==='transcribing'){peer.json({type:'transcribing'});return}
        requireLocal(s.state==='recording'&&msg.sequence===s.seq&&msg.samples===s.samples&&s.samples>0,409,'Audio is incomplete.')
        void finalize(s,peer);return
      }
      requireLocal(false,400,'Unknown audio command.')
    },peer=>{
      clearTimeout(timeout)
      if(session?.peer===peer){session.peer=null;if(session.state==='recording'){state(session,'interrupted','disconnected');session.resumeTimer=setTimeout(()=>discard(session,'expired'),30000);session.resumeTimer.unref?.()}}
    })
  }
  return {create,upgrade,ready,resume(id){const s=sessions.get(id);check(s);requireLocal(s.state==='interrupted'&&!s.peer,409,'Call cannot be resumed.');return {ticket:ticket(s),ack:s.seq}},retry(id){const s=sessions.get(id);check(s);requireLocal(s.state==='retryable'&&!s.retried,409,'Retry is unavailable.');requireLocal(ready(),503,'Local transcriber is unavailable.');s.retried=true;void finalize(s);return {state:'transcribing'}},status(id){const row=db.prepare('SELECT state,capture_id FROM capture_jobs WHERE id=? AND generation=?').get(id,settings(db).generation);requireLocal(row,404,'Call session unavailable.');return row},cancel(id){const s=sessions.get(id);if(s)discard(s);return {cancelled:true}},reset(){for(const s of sessions.values())discard(s);tickets.clear()}}
}
