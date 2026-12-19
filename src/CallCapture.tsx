import { useEffect, useRef, useState } from 'react'
import { Mic, Radio, Square } from 'lucide-react'
import { api } from './api'
import { setListening } from './sound'
import type { Practice } from './types'

type Phase='setup'|'sources'|'ready'|'connecting'|'recording'|'paused'|'reconnecting'|'finalizing'|'transcribing'|'retryable'|'complete'|'error'
export function CallCapture({practice,generation,close,done}:{practice:Practice;generation:string;close:()=>void;done:()=>void}) {
  const [phase,setPhase]=useState<Phase>('setup'),[enabled,setEnabled]=useState(false),[consent,setConsent]=useState(false)
  const [contact,setContact]=useState(practice.contacts[0]?.id??''),[error,setError]=useState(''),[levels,setLevels]=useState([0,0]),[elapsed,setElapsed]=useState(0)
  const [language,setLanguage]=useState('en')
  const importRequest=useRef<{key:string;id:string}|undefined>(undefined)
  const [transcript,setTranscript]=useState(''),[sourceDate,setSourceDate]=useState(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})
  const ref=useRef<{phase:Phase;streams:MediaStream[];context?:AudioContext;node?:AudioWorkletNode;socket?:WebSocket;id?:string;frames:Map<number,ArrayBuffer>;closing:boolean;epoch:number;started:number;pausedAt:number;pausedTotal:number;stop?:any;retry?:any}>({phase:'setup',streams:[],frames:new Map(),closing:false,epoch:0,started:0,pausedAt:0,pausedTotal:0})
  const r=ref.current
  const change=(p:Phase)=>{r.phase=p;setPhase(p)}
  function release(){
    r.closing=true;clearTimeout(r.retry);r.node?.port.postMessage('pause');r.streams.forEach(s=>s.getTracks().forEach(t=>t.stop()));r.streams=[];void r.context?.close().catch(()=>{});r.context=undefined;r.node=undefined;setListening(false)
  }
  function fail(message:string){release();r.socket?.close();if(r.id)void api('/call-sessions/'+r.id+'/cancel',{method:'POST',data:{},generation}).catch(()=>{});setError(message);change('error')}
  async function discard(){release();r.socket?.close();if(r.id)try{await api('/call-sessions/'+r.id+'/cancel',{method:'POST',data:{},generation})}catch{};close()}
  useEffect(()=>{
    let live=true;api<{ready:boolean}>('/audio/status').then(x=>{if(live)setEnabled(x.ready)}).catch(e=>{if(live)setError(e.message)})
    const timer=setInterval(()=>{if(r.started)setElapsed(Math.floor(((r.pausedAt||Date.now())-r.started-r.pausedTotal)/1000))},250)
    function unload(){release();r.socket?.close()}
    window.addEventListener('pagehide',unload)
    return()=>{live=false;clearInterval(timer);window.removeEventListener('pagehide',unload);release();r.socket?.close()}
  },[])
  useEffect(()=>{
    if(!['transcribing','retryable'].includes(phase)||!r.id)return
    let active=true
    async function check(){try{const x=await api<{state:string}>('/call-sessions/'+r.id+'/status');if(!active||!['transcribing','retryable'].includes(r.phase))return;if(x.state==='complete'){release();change('complete');done()}else if(x.state==='retryable'){change('retryable');setError('Transcription failed. Retry locally within 15 minutes or discard.')}else if(['failed','expired','discarded','interrupted'].includes(x.state)){release();change('error');setError('Temporary audio is no longer available. Import a transcript or record again.')}}catch{}}
    const timer=setInterval(check,2000);void check();return()=>{active=false;clearInterval(timer)}
  },[phase])
  async function sources(){
    try{
      change('sources');r.closing=false;setError('')
      if(!navigator.mediaDevices?.getDisplayMedia||!navigator.mediaDevices?.getUserMedia)throw Error('This browser cannot share call audio. Import a transcript.')
      const shared=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true})
      if(r.closing){shared.getTracks().forEach(t=>t.stop());return}r.streams.push(shared)
      if(!shared.getAudioTracks().length)throw Error('The selected tab has no shared audio. Choose a tab and enable Share tab audio.')
      const mic=await navigator.mediaDevices.getUserMedia({audio:true})
      if(r.closing){mic.getTracks().forEach(t=>t.stop());return}r.streams.push(mic)
      if(!mic.getAudioTracks().length)throw Error('No microphone audio was returned.')
      const ctx=new AudioContext();r.context=ctx;await ctx.audioWorklet.addModule(import.meta.env.BASE_URL+'audio/pcm-worklet.js')
      const node=new AudioWorkletNode(ctx,'rounds-pcm',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[1]});r.node=node
      ctx.createMediaStreamSource(new MediaStream(mic.getAudioTracks())).connect(node,0,0)
      ctx.createMediaStreamSource(new MediaStream(shared.getAudioTracks())).connect(node,0,1)
      const silent=ctx.createGain();silent.gain.value=0;node.connect(silent).connect(ctx.destination)
      for(const t of [...shared.getTracks(),...mic.getTracks()])t.addEventListener('ended',()=>{if(!r.closing)fail('Audio source ended. Recording was interrupted.')},{once:true})
      node.port.onmessage=e=>{
        const m=e.data
        if(m.type==='meter'){if(r.phase!=='paused'&&r.phase!=='reconnecting')setLevels([m.mic,m.call]);return}
        if(m.type==='frame'){
          const seq=new DataView(m.buffer).getUint32(0,true);r.frames.set(seq,m.buffer)
          if(r.frames.size>50){fail('Audio buffer filled. Recording interrupted.');return}
          if(r.socket?.readyState===WebSocket.OPEN)r.socket.send(m.buffer)
          if(r.frames.size>=40&&r.phase==='recording'){node.port.postMessage('pause');r.pausedAt=Date.now();change('paused');setError('Audio backpressure. Resume after the buffer clears.')}
        }
        if(m.type==='stop'){r.stop=m;flushStop()}
      }
      await ctx.resume();setListening(true);change('ready')
    }catch(e){fail(e instanceof Error?e.message:'Unable to open audio sources.')}
  }
  function flushStop(){if(r.stop&&r.frames.size===0&&r.socket?.readyState===WebSocket.OPEN){r.socket.send(JSON.stringify(r.stop));r.stop=undefined}}
  function socket(ticket:string,resume=false){
    const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/api/audio/v1');r.socket=ws
    ws.onopen=()=>ws.send(JSON.stringify({type:'auth',ticket}))
    ws.onmessage=e=>{
      const m=JSON.parse(e.data)
      if(m.type==='ready'){
        for(const seq of r.frames.keys())if(seq<=m.ack)r.frames.delete(seq)
        for(const frame of r.frames.values())ws.send(frame)
        if(!r.started)r.started=Date.now()
        if(r.pausedAt){r.pausedTotal+=Date.now()-r.pausedAt;r.pausedAt=0}
        if(r.stop){change('finalizing');flushStop()}else{r.node?.port.postMessage('start');change('recording')}
      }
      if(m.type==='ack'){for(const seq of r.frames.keys())if(seq<=m.sequence)r.frames.delete(seq);flushStop()}
      if(m.type==='transcribing'){release();change('transcribing')}
      if(m.type==='complete'&&r.phase!=='complete'){release();change('complete');done()}
      if(m.type==='retryable'){release();change('retryable');setError(m.message)}
      if(m.type==='error')fail(m.message)
    }
    ws.onclose=()=>{
      if(r.phase==='transcribing')return
      if(r.closing||['complete','error'].includes(r.phase))return
      if(!r.id||resume){fail('Audio connection interrupted.');return}
      r.node?.port.postMessage('pause');r.pausedAt=Date.now();change('reconnecting')
      r.retry=setTimeout(async()=>{try{const x=await api<{ticket:string}>('/call-sessions/'+r.id+'/resume',{method:'POST',data:{},generation});if(!r.closing)socket(x.ticket,true)}catch{fail('Could not resume audio. Recording interrupted.')}},800)
    }
  }
  async function start(){
    if(r.phase!=='ready')return
    try{change('connecting');const data=await api<{id:string;ticket:string;sourceDate:string}>('/call-sessions',{method:'POST',generation,data:{requestId:crypto.randomUUID(),practiceId:practice.id,contactId:contact,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,language,consent:true}});if(r.closing){void api('/call-sessions/'+data.id+'/cancel',{method:'POST',generation,data:{}}).catch(()=>{});return}r.id=data.id;setSourceDate(data.sourceDate);socket(data.ticket)}catch(e){fail((e as Error).message)}
  }
  async function upload(){
    if(r.phase!=='setup')return
    const key=JSON.stringify([contact,sourceDate,transcript]);if(importRequest.current?.key!==key)importRequest.current={key,id:crypto.randomUUID()}
    try{change('connecting');setError('');await api('/captures/call',{method:'POST',generation,data:{requestId:importRequest.current.id,practiceId:practice.id,contactId:contact,sourceDate,body:transcript}});change('complete');done()}catch(e){setError((e as Error).message);change('setup')}
  }
  async function retry(){try{setError('');await api('/call-sessions/'+r.id+'/retry',{method:'POST',generation,data:{}});change('transcribing')}catch(e){setError((e as Error).message);change('retryable')}}
  return <aside className="call-console" aria-label="Call capture">
    <header className="call-console-head"><Radio size={19}/><strong>Call capture</strong><button className="button quiet" onClick={()=>void discard()}>{phase==='complete'?'Close':'Discard / close'}</button></header>
    <p>{practice.name}</p>
    {phase==='setup'&&<><label className="field">Contact<select value={contact} onChange={e=>setContact(e.target.value)}>{practice.contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field">Language<select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="hi">Hindi</option><option value="auto">Automatic</option></select></label>
      <p className="muted">Record your microphone and audio from a selected browser tab. Audio is temporarily stored locally for transcription, then deleted.</p>
      <label className="check-field"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> All participants have permitted this recording.</label>
      <button className="button primary" disabled={!enabled||!consent||!contact} onClick={()=>void sources()}><Mic size={16}/> Check audio sources</button>
      {!enabled&&<p className="muted">Local transcription needs setup. You can import a transcript below.</p>}
      <details><summary>Import transcript</summary><button type="button" className="button quiet" onClick={()=>{setSourceDate('2026-09-01');setTranscript('Synthetic call: The contact asks for a callback about the recurring delay.')}}>Try sample transcript</button><label className="field">Original date<input type="date" value={sourceDate} onChange={e=>setSourceDate(e.target.value)}/></label><label className="field">Transcript<textarea value={transcript} onChange={e=>setTranscript(e.target.value)} maxLength={18000}/></label><button className="button" disabled={!transcript.trim()||!contact||!consent} onClick={()=>void upload()}>Add for review</button></details></>}
    {['ready','recording','paused','reconnecting','finalizing'].includes(phase)&&<div className="call-meters">{['Your mic','Call audio'].map((label,i)=><div key={label}><span>{label}</span><meter min={0} max={1} value={Math.min(1,levels[i]*5)} aria-label={label}/></div>)}</div>}
    {phase==='ready'&&<><p className="muted">Original recording date: {sourceDate}. Speak and check both source meters before starting.</p><button className="button primary" onClick={()=>void start()}>Start recording</button></>}
    {['recording','paused'].includes(phase)&&<><p className="record-state"><span className={phase==='recording'?'record-dot':''}/>{phase==='paused'?'Paused':'Recording'} · {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,'0')}</p><div className="actions"><button className="button" disabled={phase==='paused'&&r.frames.size>10} onClick={()=>{if(phase==='paused'){r.pausedTotal+=Date.now()-r.pausedAt;r.pausedAt=0;r.node?.port.postMessage('start');change('recording')}else{r.pausedAt=Date.now();r.node?.port.postMessage('pause');setLevels([0,0]);change('paused')}}}>{phase==='paused'?'Resume':'Pause'}</button><button className="button primary" onClick={()=>{change('finalizing');r.node?.port.postMessage('stop')}}><Square size={15}/> Stop</button></div></>}
    {!['setup','ready','recording','paused','error','retryable'].includes(phase)&&<p role="status">{({sources:'Checking sources…',connecting:'Connecting audio…',reconnecting:'Reconnecting audio…',finalizing:'Finalizing audio…',transcribing:'Transcribing locally…',complete:'Transcript added to Review imports.'} as any)[phase]}</p>}
    {phase==='retryable'&&<button className="button primary" onClick={()=>void retry()}>Retry transcription</button>}
    {error&&<p role="alert" className="form-error">{error}</p>}
  </aside>
}

