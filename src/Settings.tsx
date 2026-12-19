import { useEffect, useRef, useState } from 'react'
import { Mail, Volume2, Mic } from 'lucide-react'
import { api, isDemo } from './api'
import { currentPreferences, setTheme, updatePreferences } from './preferences'
import type { Preferences } from './preferences'
import { playCue, silence, unlockAudio } from './sound'
import { Sheet } from './Sheets'
import { Suggestion } from './Suggestion'
import type { Snapshot } from './types'
import { AgentConnections,AgentReview } from './AgentConnections'

type Capture = {id:string;source:string;sender:string;subject:string;source_date:string;body:string;practice_id:string|null;contact_id:string|null;kind:'email'|'call';revision:number}
type Gmail = {configured:boolean;connected:boolean;account:string|null;labels:{id:string;name:string}[];enabled:boolean;auto:boolean;label:string;lastSync:string|null;lastResult:string;running:boolean;hasOlder?:boolean;nextCheck?:string|null}
type Intake = {captures:Capture[];gmail:Gmail;snapshot?:Snapshot;message?:string}

function Tray({ count, highlighted }: {count:number;highlighted:number}) {
  return <svg viewBox="0 0 64 52" aria-hidden="true">
    <path d="M9 21V11q0-3 3-3h40q3 0 3 3v10M9 21l-5 10v9q0 3 3 3h50q3 0 3-3v-9l-5-10"/>
    {[2,1,0].filter(index=>index<count).map(index=><rect key={index} x={12+index*2} y={13-index*4} width={40-index*4} height={24} rx={3} className={'leaf'+(highlighted===index?' lifted':'')}/>)}
    <path d="M4 31h19l3 4h12l3-4h19v9q0 3-3 3H7q-3 0-3-3Z" className="tray-lip"/>
  </svg>
}
function EmailForm({day,close,submit,busy,error}: {day:string;close:()=>void;submit:(data:object)=>void;busy:boolean;error:string}) {
  return <Sheet title="Import email" close={close}>
    <p className="muted">Paste the plain-text message and its original date. It will be queued for review.</p>
    <form className="form-stack" id="mail-import" onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)))}}>
      <label className="field">From<input type="email" name="sender" required maxLength={320}/></label>
      <label className="field">Subject<input name="subject" required maxLength={300}/></label>
      <label className="field">Message date<input name="sourceDate" type="date" defaultValue={day} required/></label>
      <label className="field">Message<textarea name="body" required maxLength={18000} rows={7}/></label>
    </form>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="actions"><button className="button primary" form="mail-import" disabled={busy}>Add to review</button><button className="button quiet" onClick={close}>Cancel</button></div>
  </Sheet>
}
function ReviewForm({capture,snapshot,close,submit,ignore,advance,busy,error}: {capture:Capture;snapshot:Snapshot;close:()=>void;submit:(data:object)=>void;ignore:()=>void;advance:()=>void;busy:boolean;error:string}) {
  const [practiceId,setPracticeId]=useState(capture.practice_id??'')
  const [contactId,setContactId]=useState(capture.contact_id??'')
  const [notes,setNotes]=useState(capture.body.length<=2000?capture.body:'')
  const [excerptPage,setExcerptPage]=useState(0)
  const [outcome,setOutcome]=useState('context')
  const [actionText,setActionText]=useState('')
  const [reviewDate,setReviewDate]=useState('')
  const practice=snapshot.practices.find(p=>p.id===practiceId)
  const blocked=capture.source_date<'2026-09-01'||capture.source_date>snapshot.day
  return <Sheet title={capture.kind==='call'?'Review call':'Review email'} close={close}>
    <div><p className="meta">{capture.kind==='call'?'Call transcript':capture.source==='sample'?'Sample email':capture.source==='gmail'?'Gmail':'Pasted email'} · {capture.source_date}</p><strong>{capture.subject}</strong><p className="muted">{capture.sender}</p></div>
    <details className="evidence-fold"><summary>{capture.kind==='call'?'Original transcript':'Original message'}</summary><blockquote className="source-excerpt" style={{whiteSpace:'pre-wrap'}}>{capture.body.slice(excerptPage*4000,(excerptPage+1)*4000)}</blockquote>{capture.body.length>4000&&<div className="actions"><button type="button" className="button" disabled={excerptPage===0} onClick={()=>setExcerptPage(p=>p-1)}>Previous excerpt</button><span className="meta">{excerptPage+1} / {Math.ceil(capture.body.length/4000)}</span><button type="button" className="button" disabled={(excerptPage+1)*4000>=capture.body.length} onClick={()=>setExcerptPage(p=>p+1)}>Next excerpt</button></div>}</details>
    {blocked&&<><p className="form-error">This source date is outside the available demo period. The original date is retained.</p>{capture.source_date>snapshot.day&&<button className="button" disabled={busy} onClick={advance}>Advance demo date to {capture.source_date}</button>}</>}
    <form className="form-stack" id="capture-review" onSubmit={e=>{e.preventDefault();submit({requestId:capture.id,revision:capture.revision,practiceId,contactId,type:capture.kind,occurredAt:capture.source_date,notes,outcome,actionText:['followup','wait'].includes(outcome)?actionText||null:null,reviewDate:outcome==='wait'?reviewDate:null})}}>
      <label className="field">Practice<select disabled={capture.kind==='call'} required value={practiceId} onChange={e=>{setPracticeId(e.target.value);setContactId('')}}><option value="">Choose practice</option>{snapshot.practices.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="field">Contact<select disabled={capture.kind==='call'} required value={contactId} onChange={e=>setContactId(e.target.value)}><option value="">Choose contact</option>{practice?.contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field">Notes<textarea required value={notes} onChange={e=>setNotes(e.target.value)} rows={5}/></label>
      {notes.length>2000&&<p className="form-error">Shorten notes to 2,000 characters before saving.</p>}
      <Suggestion enabled={snapshot.liveEnabled&&!blocked} practiceId={practiceId} text={notes} generation={snapshot.generation} apply={value=>{setNotes(value.notes);setOutcome(value.outcome);setActionText(value.actionText??'');setReviewDate(value.reviewDate??'')}}/>
      <AgentReview id={capture.id} generation={snapshot.generation} blocked={blocked} apply={value=>{setNotes(value.notes);setOutcome(value.outcome);setActionText(value.actionText??'');setReviewDate(value.reviewDate??'')}}/>
      <label className="field">Outcome<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="context">Context only</option><option value="followup">Follow-up needed</option><option value="wait">Waiting until</option><option value="resolved">Resolved</option></select></label>
      {['followup','wait'].includes(outcome)&&<label className="field">Next action<input value={actionText} onChange={e=>setActionText(e.target.value)} maxLength={140} required={outcome==='followup'}/></label>}
      {outcome==='wait'&&<label className="field">Review date<input type="date" required min={capture.source_date} value={reviewDate} onChange={e=>setReviewDate(e.target.value)}/></label>}
    </form>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <div className="actions"><button className="button primary" form="capture-review" disabled={busy||blocked||notes.length>2000}>Save interaction</button><button className="button" disabled={busy} onClick={ignore}>Ignore</button><button className="button quiet" onClick={close}>Cancel</button></div>
  </Sheet>
}
export function Settings({ prefs,snapshot,onSnapshot,notify,onSaved,focusReview }: {prefs:Preferences;snapshot:Snapshot;onSnapshot:(snapshot:Snapshot)=>void;notify:(message:string)=>void;onSaved:()=>void;focusReview:boolean}) {
  const [intake,setIntake]=useState<Intake>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [modal,setModal]=useState<'import'|Capture>()
  const [label,setLabel]=useState('')
  const [auto,setAuto]=useState(false)
  const [synthetic,setSynthetic]=useState(false)
  const [highlighted,setHighlighted]=useState(-1)
  const [captureFilter,setCaptureFilter]=useState<'all'|'call'|'email'>('all')
  const pending=useRef(false)
  const mutationId=useRef(0)
  const mounted=useRef(true)
  const reviewRef=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    mounted.current=true
    const controller=new AbortController()
    async function load() {
      if(pending.current) return
      try {
        const result=await api<Intake>('/captures',{signal:controller.signal})
        if(!controller.signal.aborted&&!pending.current) setIntake(result)
      }catch(err){if(!controller.signal.aborted)setError((err as Error).message)}
    }
    void load()
    const timer=setInterval(load,5000)
    return ()=>{mounted.current=false;controller.abort();clearInterval(timer)}
  },[snapshot.generation])
  useEffect(()=>{if(intake?.gmail.label){setLabel(intake.gmail.label);setAuto(intake.gmail.auto)}},[intake?.gmail.label,intake?.gmail.auto])
  useEffect(()=>{if(focusReview){reviewRef.current?.focus();reviewRef.current?.scrollIntoView({block:'nearest'})}},[focusReview])
  const mail=intake?.gmail
  async function mutate(path:string,data:object={},saved=false) {
    if(pending.current)return
    if(saved)unlockAudio()
    const operation=++mutationId.current
    pending.current=true;setBusy(true);setError('')
    try {
      const result=await api<Intake>(path,{method:'POST',data,generation:snapshot.generation})
      if(!mounted.current||mutationId.current!==operation)return
      setIntake(result);setModal(undefined)
      if(result.snapshot)onSnapshot(result.snapshot)
      if(result.message)notify(result.message)
      if(saved)onSaved()
    }catch(err){if(mounted.current&&mutationId.current===operation)setError((err as Error).message)}
    finally{if(mutationId.current===operation){pending.current=false;if(mounted.current)setBusy(false)}}
  }
  function interruptSync(path:string){mutationId.current++;pending.current=false;void mutate(path)}
  async function advanceCapture() {
    if(!modal||modal==='import'||pending.current)return
    if(!window.confirm('Advance the demo date? Agent grants and active call sessions will be invalidated.'))return
    pending.current=true;setBusy(true);setError('')
    try{onSnapshot(await api<Snapshot>('/date',{method:'POST',generation:snapshot.generation,data:{day:modal.source_date}}))}
    catch(e){setError((e as Error).message)}finally{pending.current=false;setBusy(false)}
  }
  function close() { if(!pending.current){setModal(undefined);setError('')} }
  async function connect() {
    if(pending.current)return
    pending.current=true;setBusy(true);setError('')
    try {
      const {url}=await api<{url:string}>('/gmail/connect',{method:'POST',generation:snapshot.generation,data:{returnOrigin:location.origin,synthetic:true}})
      window.location.assign(url)
    }catch(err){setError((err as Error).message);setBusy(false);pending.current=false}
  }
  return <section className="settings-panel" aria-label="Settings"><h1>Settings</h1>
    <h2>Appearance</h2>
    <div className="setting"><div><strong>Landscape scenery</strong><p className="muted">Show the matching day and night background through the glass.</p></div><button className="chip" aria-pressed={prefs.scenery} onClick={()=>updatePreferences({scenery:!prefs.scenery})}>{prefs.scenery?'On':'Off'}</button></div>
    <div className="setting"><div><strong>Color theme</strong><p className="muted">Change the glass and reading surface together.</p></div><div className="setting-controls">
      {(['system','light','dark'] as const).map(mode=><button key={mode} className="chip capitalize" aria-pressed={prefs.theme===mode} onClick={e=>{playCue('tab');void setTheme(mode,e.currentTarget)}}>{mode}</button>)}
    </div></div>
    <h2>Sound</h2>
    <div className="setting"><div><strong><Volume2 size={18}/> Interface sounds</strong><p className="muted">Quiet feedback for opening, switching and saving.</p></div><button className="chip" aria-pressed={prefs.sounds} onClick={()=>{updatePreferences({sounds:!prefs.sounds});if(!currentPreferences().sounds)silence();else playCue('tab')}}>{prefs.sounds?'On':'Off'}</button></div>
    <div className="setting"><label htmlFor="sound-volume">Volume</label><div className="setting-controls"><input id="sound-volume" type="range" min={0} max={100} value={prefs.volume} onChange={e=>{updatePreferences({volume:Number(e.target.value)});if(!Number(e.target.value))silence()}}/><span className="muted">{prefs.volume}%</span><button className="button" onClick={()=>playCue('settle',true)}>Preview sound</button></div></div>
    <h2>Interaction capture</h2>
    {isDemo&&<p className="muted">Live integrations are disabled in this public demo. Try sample email or transcript imports; entries stay in this tab and reset when reloaded.</p>}
    <div className="setting"><div><strong>Call recording</strong><p className="muted">Open a practice to capture microphone and shared browser-tab audio, or import a transcript for review.</p></div></div>
    <div className="setting"><div><strong><Mic size={18}/> Voice notes</strong><p className="muted">Dictate a recap after a conversation. Review before saving.</p></div><button className="chip" aria-pressed={prefs.voice} onClick={()=>updatePreferences({voice:!prefs.voice})}>{prefs.voice?'On':'Off'}</button></div>
    {prefs.voice&&<><div className="setting"><span>Recognition language</span><div className="setting-controls">{[['en-IN','English (India)'],['en-US','English (US)']].map(([value,name])=><button key={value} className="chip" aria-pressed={prefs.language===value} onClick={()=>updatePreferences({language:value})}>{name}</button>)}</div></div>
      <label className="check-field"><input type="checkbox" checked={prefs.remoteSpeech} onChange={e=>updatePreferences({remoteSpeech:e.target.checked})}/> Offer browser-service recognition. Audio may leave the device. Separate consent is required for each session.</label></>}
    <div className="setting"><div><strong><Mail size={18}/> Email intake</strong><p className="muted">Prepare interactions from email and review the original message.</p></div><div className="setting-controls"><button className="button" disabled={busy} onClick={()=>{setError('');setModal('import')}}>Import email</button><button className="button" disabled={busy} onClick={()=>mutate('/captures/sample')}>Try sample email</button></div></div>
    <div className="review-tray"><Tray count={intake?.captures.length??0} highlighted={highlighted}/><div><h3 tabIndex={-1} ref={reviewRef}>Review imports ({intake?.captures.length??0})</h3><p className="muted">{intake?'Pending imports stay outside your practice history.':'Loading imports…'}</p></div></div>
    <div className="filters">{(['all','call','email'] as const).map(kind=><button key={kind} className="chip" aria-pressed={captureFilter===kind} onClick={()=>setCaptureFilter(kind)}>{kind==='all'?'All':kind==='call'?'Calls':'Email'}</button>)}</div>
    {intake?.captures.filter(c=>captureFilter==='all'||c.kind===captureFilter).map((capture,index)=><div key={capture.id} className="capture-row" onMouseEnter={()=>setHighlighted(index)} onMouseLeave={()=>setHighlighted(-1)} onFocus={()=>setHighlighted(index)} onBlur={()=>setHighlighted(-1)}><div><strong>{capture.subject}</strong><p className="muted">{capture.kind==='call'?'Call':capture.sender} · {capture.source_date}{!capture.contact_id?' · Needs matching':''}</p></div><button className="button" disabled={busy} onClick={()=>{setError('');setModal(capture)}}>Review</button></div>)}
    {intake?.captures.length===0&&<p className="muted">No pending imports</p>}
    <h2>Gmail</h2>
    {new URLSearchParams(location.search).has('mail')&&!mail?.connected&&<p className="muted">Connection did not finish. You can retry.</p>}
    <div className="setting"><div><strong>{mail?.connected?'Connected · '+mail.account:mail?.configured?'Disconnected':mail?'Needs setup':'Checking configuration…'}</strong><p className="muted">{mail?.connected?'Session credentials are kept in server memory. Reconnect after restart.':'Read-only mailbox access. A selected label limits what Rounds imports. Use a synthetic test mailbox.'}</p></div>{mail?.connected&&<button className="button" onClick={()=>interruptSync('/gmail/disconnect')}>Disconnect</button>}</div>
    {mail&&!mail.connected&&<>{!mail.configured?<p className="muted">{isDemo?'Available in the full local application.':'Configure GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in .env. See README for the callback URL and setup.'}</p>:<><label className="check-field"><input type="checkbox" checked={synthetic} onChange={e=>setSynthetic(e.target.checked)}/> I am using a synthetic test inbox. Google grants mailbox-wide read access.</label><button className="button" disabled={!synthetic||busy} onClick={connect}>Connect Gmail</button></>}</>}
    {mail?.connected&&<div className="form-stack">
      <label className="field">Label<select value={label} onChange={e=>{setLabel(e.target.value);setAuto(false)}}><option value="">Choose a label</option>{mail.labels.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="check-field"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/> Auto-log exact contact matches as context. All other mail requires review.</label>
      <div className="actions"><button className="button primary" disabled={!label||busy||mail.running} onClick={()=>mutate('/gmail/start',{label,auto})}>{mail.enabled?'Apply sync settings':'Start sync'}</button>
        {mail.enabled&&<><button className="button" disabled={busy||mail.running} onClick={()=>mutate('/gmail/sync')}>Sync now</button>{mail.hasOlder&&<button className="button" disabled={busy||mail.running} onClick={()=>mutate('/gmail/older')}>Load 25 older</button>}<button className="button quiet" onClick={()=>interruptSync('/gmail/stop')}>Pause sync</button></>}</div>
      <p className="muted">{mail.running?'Sync in progress':mail.lastResult||'Imports up to 25 recent messages initially, then checks for changes.'}{mail.lastSync&&' · '+new Date(mail.lastSync).toLocaleString()}</p>
      {mail.nextCheck&&<p className="muted">Next scheduled check: {new Date(mail.nextCheck).toLocaleTimeString()}</p>}
    </div>}
    {error&&!modal&&<p className="form-error" role="alert">{error}</p>}
    <h2>AI</h2><div className="setting"><div><strong>{snapshot.liveEnabled?'Model configured':'Demo suggestions'}</strong><p className="muted">AI suggestions are optional and require consent for each selected synthetic note. Manual workflows work without a model.</p></div></div>
    <AgentConnections generation={snapshot.generation}/>
    {modal==='import'&&<EmailForm day={snapshot.day} close={close} submit={data=>mutate('/captures/import',data)} busy={busy} error={error}/>}
    {modal&&modal!=='import'&&<ReviewForm capture={modal} snapshot={snapshot} close={close} submit={data=>mutate('/captures/'+modal.id+'/accept',data,true)} ignore={()=>mutate('/captures/'+modal.id+'/ignore')} advance={()=>void advanceCapture()} busy={busy} error={error}/>}
  </section>
}


