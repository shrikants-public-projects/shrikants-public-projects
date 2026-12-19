import { useEffect, useRef, useState } from 'react'
import { api } from './api'
export type SuggestionValue = { notes:string; outcome:string; actionText:string|null; reviewDate:string|null; evidence:string; timingType:string }
export function Suggestion({ enabled, practiceId, text, generation, apply }: { enabled:boolean; practiceId:string; text:string; generation:string; apply:(value:SuggestionValue)=>void }) {
  const [consent,setConsent]=useState(false)
  const [suggestion,setSuggestion]=useState<SuggestionValue>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const request=useRef<AbortController|null>(null)
  useEffect(()=>{setSuggestion(undefined);setBusy(false);setConsent(false);setError('');return ()=>request.current?.abort()},[practiceId,text,generation])
  if (!enabled) return null
  return <details className="evidence-fold"><summary>Suggest follow-up with AI</summary>
    <p className="muted">Only use synthetic text. The selected note is filtered for known names, email addresses and numbers before sending to OpenAI. Redaction is best effort.</p>
    <label className="check-field"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree to send this synthetic note.</label>
    <button type="button" className="button" disabled={!consent||!text.trim()||!practiceId||busy} onClick={async()=>{
      const controller=new AbortController();request.current=controller;setBusy(true);setError('')
      try { const value=await api<SuggestionValue>('/captures/suggest',{method:'POST',generation,data:{practiceId,text,consent:true},signal:controller.signal});if(!controller.signal.aborted)setSuggestion(value) }
      catch(err){if(!controller.signal.aborted)setError((err as Error).message)}
      finally{if(!controller.signal.aborted)setBusy(false)}
    }}>{busy?'Preparing…':'Suggest'}</button>
    {error && <p className="form-error" role="alert">{error}</p>}
    {suggestion && <div className="transcript-box"><p>{suggestion.notes}</p><p className="muted">Suggested outcome: {suggestion.outcome}{suggestion.actionText && ' · '+suggestion.actionText}{suggestion.reviewDate && ' · '+suggestion.reviewDate}</p>
      <blockquote className="source-excerpt">{suggestion.evidence}</blockquote>
      <button type="button" className="button" onClick={()=>{apply(suggestion);setSuggestion(undefined)}}>Apply suggestion</button></div>}
  </details>
}
