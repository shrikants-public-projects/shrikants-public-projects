import { useEffect, useRef, useState } from 'react'
import { isDemo } from './api'
import { Mic, Square } from 'lucide-react'
import type { Preferences } from './preferences'
import { setListening } from './sound'

export function VoiceNotes({ prefs, insert, busy }: { prefs:Preferences; insert:(text:string)=>void; busy:boolean }) {
  const [phase,setPhase]=useState<'ready'|'starting'|'listening'|'review'>('ready')
  const [transcript,setTranscript]=useState('')
  const [interim,setInterim]=useState('')
  const [elapsed,setElapsed]=useState(0)
  const [error,setError]=useState('')
  const [canInstall,setCanInstall]=useState(false)
  const [remote,setRemote]=useState(false)
  const recognition=useRef<any>(null)
  const session=useRef(0)
  const timer=useRef<ReturnType<typeof setInterval>|undefined>(undefined)
  const Constructor=(window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
  function stopTimer() { clearInterval(timer.current); setListening(false) }
  function abort() { session.current++; stopTimer(); recognition.current?.abort(); recognition.current=null }
  useEffect(()=>()=>{abort()},[])
  async function start(install=false) {
    if (!Constructor) { setError('Speech recognition is unavailable in this browser. You can type or use a sample.'); return }
    if (phase==='starting'||phase==='listening') return
    const id=++session.current
    setError(''); setPhase('starting')
    try {
      const instance=new Constructor()
      if (!remote) {
        if (!('processLocally' in instance) || !Constructor.available) throw Error('On-device recognition is unavailable. Type a note or enable browser-service recognition in Settings.')
        const options={langs:[prefs.language],processLocally:true}
        const availability=await Constructor.available(options)
        if(id!==session.current) return
        if (availability!=='available') {
          if (availability==='unavailable') throw Error('On-device recognition is unavailable for this language.')
          if (!install) { setCanInstall(true); throw Error('Download the local language pack before dictating.') }
          if (!await Constructor.install(options)) throw Error('Language pack download failed. Try again.')
        }
        instance.processLocally=true
      }
      if(id!==session.current) return
      recognition.current=instance; instance.lang=prefs.language; instance.interimResults=true; instance.continuous=true
      setTranscript(''); setInterim(''); setElapsed(0); setCanInstall(false)
      const parts=new Map<number,{text:string,final:boolean}>()
      instance.onresult=(event:any)=>{
        if(id!==session.current) return
        for(let i=event.resultIndex;i<event.results.length;i++) parts.set(i,{text:event.results[i][0].transcript,final:event.results[i].isFinal})
        for(const index of parts.keys()) if(index>=event.results.length) parts.delete(index)
        const ordered=[...parts.entries()].sort((a,b)=>a[0]-b[0]).map(([,value])=>value)
        setTranscript(ordered.filter(value=>value.final).map(value=>value.text.trim()).join(' '))
        setInterim(ordered.filter(value=>!value.final).map(value=>value.text.trim()).join(' '))
      }
      instance.onerror=(event:any)=>{ if(id!==session.current) return; setError('Dictation could not continue ('+event.error+'). Review your text or retry.'); stopTimer(); setPhase('review') }
      instance.onend=()=>{ if(id!==session.current) return; stopTimer(); recognition.current=null; setInterim(''); setPhase('review') }
      instance.start(); setListening(true); setPhase('listening')
      const started=Date.now()
      timer.current=setInterval(()=>{const seconds=Math.floor((Date.now()-started)/1000); setElapsed(seconds); if(seconds>=60) {clearInterval(timer.current);instance.stop()}},250)
    } catch(err) { if(id===session.current) { stopTimer(); setError(err instanceof Error?err.message:'Could not start dictation.'); setPhase('ready') } }
  }
  if (!prefs.voice) return <p className="muted">Enable voice notes in Settings to dictate a recap.</p>
  return <div className="transcript-box">
    <div className="meta"><Mic size={16}/> Dictate a recap {phase==='listening' && <span className="voice-status" role="status">Listening · {elapsed}s</span>}</div>
    {!isDemo && prefs.remoteSpeech && phase==='ready' && <label className="check-field"><input type="checkbox" checked={remote} onChange={event=>setRemote(event.target.checked)}/> Allow the browser's recognition service for this session. Audio may leave this device.</label>}
    {(phase==='listening'||phase==='review') && <label className="field">{phase==='listening'?'Live transcript':'Review transcript'}<textarea value={transcript} readOnly={phase==='listening'} onChange={event=>setTranscript(event.target.value)}/></label>}
    {phase==='listening' && interim && <p className="muted">Recognizing: {interim}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="actions">
      {phase==='ready' && <><button type="button" className="button" disabled={isDemo||busy} onClick={()=>void start()}><Mic size={16}/> {isDemo?'Dictation (local app)':'Start dictation'}</button>
        {canInstall && <button type="button" className="button" onClick={()=>void start(true)}>Download language pack</button>}
        <button type="button" className="button quiet" onClick={()=>{setTranscript('Megan says the delay returned this morning and asks for a callback.');setPhase('review');setError('')}}>Try sample transcript</button></>}
      {phase==='starting' && <span className="muted">Preparing recognition…</span>}
      {phase==='listening' && <button type="button" className="button" onClick={()=>recognition.current?.stop()}><Square size={14}/> Stop</button>}
      {phase==='review' && <button type="button" className="button" disabled={!transcript.trim()||busy} onClick={()=>{insert(transcript.trim());setTranscript('');setPhase('ready')}}>Insert into notes</button>}
      {phase!=='ready' && <button type="button" className="button quiet" onClick={()=>{abort();setPhase('ready');setTranscript('')}}>Cancel dictation</button>}
    </div>
  </div>
}


