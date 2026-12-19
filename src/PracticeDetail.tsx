import { ArrowLeft, CalendarClock, Check, ChevronRight, FileText, Mail, MessageSquarePlus, RotateCcw, Sparkles, Ellipsis } from 'lucide-react'
import type { Practice } from './types'
import { formatDate, initials, typeLabels } from './format'
import { useState } from 'react'
import { api } from './api'
import type { Interaction } from './types'
import { PracticeImageEditor } from './PracticeImage'

function OriginalEmail({capture}:{capture:NonNullable<Interaction['capture']>}) {
  const [body,setBody]=useState<string>()
  const [segments,setSegments]=useState<{segment_id:number;start_ms:number|null;text:string}[]>([])
  const [error,setError]=useState('')
  return <details className="evidence-fold" onToggle={e=>{
    if(!e.currentTarget.open||body!==undefined)return
    setError('')
    api<{body:string;segments:typeof segments}>('/captures/'+capture.id+'/source').then(value=>{setBody(value.body);setSegments(value.segments??[])}).catch(err=>setError(err.message))
  }}><summary>{capture.kind==='call'?'Call transcript':'Original email - '+(capture.source==='sample'?'Synthetic sample':capture.source==='gmail'?'Gmail':'Pasted email')}</summary><strong>{capture.subject}</strong>{segments.length?<ol className="segment-list">{segments.map(s=><li key={s.segment_id}><small>{s.start_ms!==null?Math.floor(s.start_ms/60000)+':'+String(Math.floor(s.start_ms/1000)%60).padStart(2,'0'):'Segment '+s.segment_id}</small><p>{s.text}</p></li>)}</ol>:<p className="source-excerpt" style={{whiteSpace:'pre-wrap'}}>{error||body||'Loading original message.'}</p>}</details>
}

type Props = {
  practice: Practice; back: () => void; log: () => void; logUpdate: () => void; draft: () => void; record:()=>void
  snooze: () => void; done: () => void; reopen: () => void; dismiss: () => void
  liveEnabled: boolean; refresh: () => void; busy: boolean
  saveImage:(image:string|null)=>Promise<boolean>
}

export function PracticeDetail({ practice, back, log, logUpdate, draft, record, snooze, done, reopen, dismiss, liveEnabled, refresh, busy,saveImage }: Props) {
  const action = practice.action
  const evidence = (ids: string[], title = 'View evidence') => <details className="evidence-fold"><summary>{title} ({new Set(ids).size})</summary><div className="evidence">
    {practice.events.filter(event => ids.includes(event.id)).map(event =>
      <a key={event.id} href={'#event-' + event.id} onClick={e => {
        e.preventDefault()
        const target = document.getElementById('event-' + event.id)
        target?.focus({ preventScroll: true })
        target?.scrollIntoView({ block: 'nearest' })
      }}><FileText size={13} />{formatDate(event.occurred_at)} {event.type === 'note' ? 'note' : event.type}</a>)}
  </div></details>
  const contact = practice.contacts.find(person => person.id === action?.contactId)
  const anchor = practice.events.find(event => event.id === action?.requestEvidenceId)
  return <>
    <header className="detail-head">
      <button className="back button quiet" onClick={back}><ArrowLeft size={16} /> Back</button>
      <div className="practice-identity"><PracticeImageEditor practice={practice} busy={busy} save={saveImage}/>
      <div>
      <h2 id="practice-heading" tabIndex={-1}>{practice.name}</h2>
      <div className="meta"><span className="badge capitalize">{practice.status}</span>
        <span>{practice.lastContact ? 'Last contact · ' + formatDate(practice.lastContact) : 'No contact logged'}</span>
      </div></div></div>
      <div className="actions detail-actions"><button className="button" disabled={busy} onClick={log}><MessageSquarePlus size={16} /> Log interaction</button><button className="button" disabled={busy} onClick={record}>Record call</button></div>
    </header>
    <section className="detail-section recommendation">
      <p className={'eyebrow ' + (action?.group ?? '')}>{action?.group === 'urgent' ? 'Time-sensitive' : action?.group === 'completed' ? 'Completed' : action?.group === 'later' ? 'Later' : 'Next action'}</p>
      <h3>{action?.title ?? 'No immediate action'}</h3>
      {action ? <>
        {practice.stale && !practice.actionFromLog && <p className="muted">From an earlier insight. Check the interaction history for updates.</p>}
        <p>{action.reason}</p>
        {(contact || action.deadline || action.reviewDate || action.snoozedUntil) && <p className="meta">
          {contact && <span>{contact.name}</span>}
          {action.timingLabel ? <span>{action.timingLabel}{action.timingKind === 'inferred' ? ' · Suggested by ' + formatDate(action.deadline!) : ''}</span> : action.deadline && <span>By {formatDate(action.deadline)}</span>}
          {action.snoozedUntil ? <span>Snoozed until {formatDate(action.snoozedUntil)}</span> :
            action.reviewDate && <span>{practice.actionFromLog ? 'Review' : 'Suggested review'} · {formatDate(action.reviewDate)}</span>}
        </p>}
        {anchor && <blockquote className="source-excerpt"><span className="timestamp">{formatDate(anchor.occurred_at)} · {typeLabels[anchor.type as keyof typeof typeLabels]}{anchor.contact_id && ' · ' + practice.contacts.find(person => person.id === anchor.contact_id)?.name}</span>“{anchor.notes}”</blockquote>}
        {evidence(action.evidenceIds)}
        <div className="actions">
          {action.group === 'completed' || action.snoozedUntil
            ? <button className="button" disabled={busy} onClick={reopen}><RotateCcw size={15} />{action.snoozedUntil ? 'Unsnooze' : 'Reopen'}</button>
            : <>
              {action.group !== 'later' && <button className="button primary" disabled={busy} onClick={action.canDraft ? draft : logUpdate}>
                {action.canDraft ? <Mail size={16} /> : <MessageSquarePlus size={16} />}{action.canDraft ? 'Draft reply' : 'Log update'}
              </button>}
              <button className={'button' + (action.group === 'later' ? ' primary' : '')} disabled={busy} onClick={snooze}><CalendarClock size={16} />{action.group === 'later' ? 'Set reminder' : 'Snooze'}</button>
              <button className="button" disabled={busy} onClick={done}><Check size={16} /> Done</button>
              <details className="action-menu"><summary className="icon-button" aria-label="More actions"><Ellipsis size={20} /></summary>
                <button className="button" disabled={busy} onClick={dismiss}>Dismiss recommendation</button></details>
            </>}
        </div>
      </> : practice.resolutionEvidenceId && <>
        <p>You marked the latest outcome resolved.</p>{evidence([practice.resolutionEvidenceId])}
      </>}
      {!action && !practice.resolutionEvidenceId && practice.evidenceIds.length > 0 && evidence(practice.evidenceIds)}
    </section>
    <section className="detail-section">
      <h3>Relationship brief</h3>
      <p>{practice.summary}</p>
      {practice.evidenceIds.length > 0 && evidence(practice.evidenceIds, 'Summary sources')}
      {practice.stale && practice.events[0] && <blockquote className="source-excerpt"><span className="timestamp">Latest interaction · {formatDate(practice.events[0].occurred_at)}</span>{practice.events[0].notes}</blockquote>}
      <div className="meta source-note"><span>{practice.source === 'live' ? 'AI insight' : practice.source === 'demo' ? 'Demo insights' : 'Logged outcome'}{practice.stale ? ' · Summary needs refresh' : ''}</span>
        {liveEnabled && <button className="button quiet" disabled={busy} onClick={refresh}><Sparkles size={15} /> Refresh with AI</button>}
      </div>
    </section>
    <section className="detail-section">
      <h3>Contacts</h3>
      <ul className="contact-list">{practice.contacts.map(contact => <li key={contact.id}>
        <span className="avatar" aria-hidden="true">{initials(contact.name)}</span>
        <span><strong>{contact.name}</strong><small>{contact.role} · {contact.email}</small></span>
      </li>)}</ul>
    </section>
    <section className="detail-section">
      <h3>Interaction history</h3>
      <ol className="timeline">{practice.events.map(event => <li id={'event-' + event.id} key={event.id} tabIndex={-1} className={event.type}>
        <p className="meta"><strong>{formatDate(event.occurred_at)}</strong><ChevronRight size={12} />
          {typeLabels[event.type as keyof typeof typeLabels]}
          {event.contact_id && ' · ' + practice.contacts.find(c => c.id === event.contact_id)?.name}
        </p>
        <p>{event.notes}</p>
        {event.capture && <OriginalEmail capture={event.capture}/>}
      </li>)}</ol>
    </section>
  </>
}
