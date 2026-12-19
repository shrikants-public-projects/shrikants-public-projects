import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Check, Clipboard, RotateCcw, X } from 'lucide-react'
import type { Draft, Practice } from './types'
import { formatDate } from './format'
import { VoiceNotes } from './VoiceNotes'
import { Suggestion } from './Suggestion'
import type { Preferences } from './preferences'

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby="sheet-heading" onCancel={event => { event.preventDefault(); close() }}>
    <div className="sheet">
      <header className="sheet-head"><h2 id="sheet-heading">{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={21} /></button>
      </header>
      {children}
    </div>
  </dialog>
}

export function LogSheet({ practice, day, internal, submit, close, busy, error, prefs, liveEnabled, generation }: {
  practice: Practice; day: string; internal: boolean; submit: (data: object) => void; close: () => void; busy: boolean; error: string
  prefs: Preferences; liveEnabled:boolean; generation:string
}) {
  const requestId = useRef(crypto.randomUUID())
  const [outcome, setOutcome] = useState('context')
  const [date, setDate] = useState(day)
  const [notes,setNotes]=useState('')
  const [actionText,setActionText]=useState('')
  const [reviewDate,setReviewDate]=useState('')
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    submit({ requestId: requestId.current, practiceId: practice.id, contactId: form.contactId || null,
      type: form.type, occurredAt: form.occurredAt, notes: String(form.notes).trim(), outcome,
      actionText: (outcome === 'followup' || outcome === 'wait') && form.actionText ? form.actionText : null,
      reviewDate: outcome === 'wait' ? form.reviewDate : null })
  }
  return <Sheet title={internal ? 'Log update' : 'Log interaction'} close={close}>
    <p className="muted">{practice.name}</p>
    <form id="log-form" className="form-stack" onSubmit={save}>
      <label className="field">Contact<select name="contactId" defaultValue={practice.action?.contactId ?? practice.contacts[0]?.id ?? ''}>
        <option value="">No contact (internal note)</option>
        {practice.contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name} · {contact.role}</option>)}
      </select></label>
      <div className="form-grid">
        <label className="field">Type<select name="type" defaultValue={internal ? 'note' : 'call'}>
          <option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="note">Internal note</option>
        </select></label>
        <label className="field">Date<input name="occurredAt" type="date" required min="2026-09-01" max={day}
          value={date} onChange={event => setDate(event.target.value)} /></label>
      </div>
      <label className="field">Notes<textarea name="notes" required value={notes} onChange={e=>setNotes(e.target.value)} placeholder="What happened?" /></label>
      {notes.length>2000 && <p className="form-error">Shorten the notes to 2,000 characters before saving.</p>}
      <VoiceNotes prefs={prefs} busy={busy} insert={text=>setNotes(previous=>[previous.trim(),text].filter(Boolean).join('\n'))}/>
      <Suggestion enabled={liveEnabled} practiceId={practice.id} text={notes} generation={generation} apply={value=>{setNotes(value.notes);setOutcome(value.outcome);setActionText(value.actionText??'');setReviewDate(value.reviewDate??'')}}/>
      <label className="field">Outcome<select value={outcome} onChange={event => setOutcome(event.target.value)}>
        <option value="context">Context only</option><option value="followup">Follow-up needed</option>
        <option value="wait">Waiting until</option><option value="resolved">Resolved</option>
      </select></label>
      {(outcome === 'followup' || outcome === 'wait') && <label className="field">Next action<input name="actionText" maxLength={140} required={outcome === 'followup'} value={actionText} onChange={e=>setActionText(e.target.value)}/></label>}
      {outcome === 'wait' && <label className="field">Review date<input name="reviewDate" type="date" required min={date || day} value={reviewDate} onChange={e=>setReviewDate(e.target.value)}/></label>}
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="actions"><button className="button primary" form="log-form" disabled={busy||notes.length>2000}>Save interaction</button>
      <button className="button quiet" onClick={close} disabled={busy}>Cancel</button></div>
  </Sheet>
}

export function DraftSheet({ practice, initial, busy, error, save, close, liveEnabled, regenerate }: {
  practice: Practice; initial: Draft; busy: boolean; error: string; save: (draft: Draft) => Promise<boolean>;
  close: () => void; liveEnabled: boolean; regenerate: () => Promise<Draft | undefined>
}) {
  const [draft, setDraft] = useState(initial)
  const savedDraft = useRef(initial)
  const [status, setStatus] = useState('')
  const [consent, setConsent] = useState(false)
  const textArea = useRef<HTMLTextAreaElement>(null)
  const contact = practice.contacts.find(person => person.id === practice.action?.contactId)
  async function persist() {
    if (draft.subject === savedDraft.current.subject && draft.body === savedDraft.current.body) return true
    if (!await save(draft)) return false
    savedDraft.current = draft
    return true
  }
  async function saveAndClose() {
    if (busy) return
    if (await persist()) close()
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText('Subject: ' + draft.subject + '\n\n' + draft.body)
      setStatus('Copied subject and body.')
    } catch {
      textArea.current?.focus()
      textArea.current?.select()
      setStatus('Clipboard unavailable. The body is selected for manual copying.')
    }
    await persist()
  }
  return <Sheet title="Draft reply" close={saveAndClose}>
    <p className="muted">To {contact ? contact.name + ' · ' + contact.email : 'contact'}</p>
    <label className="field">Subject<input maxLength={200} value={draft.subject} readOnly={busy} onChange={e => setDraft({ ...draft, subject: e.target.value })} /></label>
    <label className="field">Body<textarea rows={8} maxLength={6000} ref={textArea} value={draft.body} readOnly={busy} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
    {liveEnabled && <details><summary className="compact-summary">Regenerate with AI</summary>
      <label className="check-field"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
        I’m using synthetic data and agree to send filtered notes. A new draft will replace my current edits.
      </label>
      <button className="button" disabled={!consent || busy} onClick={async () => {
        const next = await regenerate()
        if (next) { setDraft(next); setStatus('Draft regenerated. Review it before copying.') }
        setConsent(false)
      }}><RotateCcw size={15} /> Regenerate draft</button>
    </details>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {status && <p className="muted" role="status">{status}</p>}
    <div className="actions"><button className="button primary" disabled={busy} onClick={copy}><Clipboard size={16} /> Copy draft</button>
      <button className="button" disabled={busy} onClick={saveAndClose}><Check size={16} /> Save and close</button></div>
  </Sheet>
}

export function SnoozeSheet({ day, tomorrow, nextWeek, submit, close, busy, error }: {
  day: string; tomorrow: string; nextWeek: string; submit: (date: string) => void; close: () => void; busy: boolean; error: string
}) {
  const [date, setDate] = useState(tomorrow)
  return <Sheet title="Set a follow-up reminder" close={close}>
    <p className="muted">Today in the demo is {formatDate(day, true)}.</p>
    <div className="actions">
      <button className="chip" aria-pressed={date === tomorrow} onClick={() => setDate(tomorrow)}>Tomorrow</button>
      <button className="chip" aria-pressed={date === nextWeek} onClick={() => setDate(nextWeek)}>Next week</button>
    </div>
    <form className="form-stack" onSubmit={e => { e.preventDefault(); submit(date) }}>
      <label className="field">Remind me on<input type="date" min={tomorrow} required value={date} onChange={e => setDate(e.target.value)} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="actions"><button className="button primary" disabled={busy}>Save reminder</button></div>
    </form>
  </Sheet>
}

export function DateSheet({ day, submit, reset, close, busy, error }: {
  day: string; submit: (date: string) => void; reset: () => void; close: () => void; busy: boolean; error: string
}) {
  const [date, setDate] = useState(day)
  const [confirm, setConfirm] = useState(false)
  return <Sheet title={confirm ? 'Reset this demo?' : 'Demo date'} close={close}>
    {confirm ? <>
      <p>This clears local edits, logged interactions, drafts and email imports, disconnects Gmail, then restores the original sample data and date. Your appearance and sound choices are kept.</p>
      <div className="actions"><button className="button danger" onClick={reset} disabled={busy}>Confirm reset</button>
        <button className="button quiet" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button></div>
    </> : <>
      <p className="muted">Advance the demo date to see when reminders come back.</p>
      <form className="form-stack" onSubmit={e => { e.preventDefault(); submit(date) }}>
        <label className="field">Date<input type="date" min="2026-09-01" value={date} required onChange={e => setDate(e.target.value)} /></label>
        <div className="actions"><button className="button primary" disabled={busy}>Apply date</button>
          <button type="button" className="button quiet" disabled={busy} onClick={() => setConfirm(true)}>Reset demo</button></div>
      </form>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </Sheet>
}

export function RefreshSheet({ submit, close, busy, error }: { submit: () => void; close: () => void; busy: boolean; error: string }) {
  const [consent, setConsent] = useState(false)
  return <Sheet title="Refresh with AI" close={close}>
    <p>Rounds sends the selected practice’s filtered interaction notes to OpenAI. Only use this with synthetic demo data.</p>
    <label className="check-field"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
      This is synthetic data and I agree to send the filtered notes.
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="actions"><button className="button primary" disabled={busy || !consent} onClick={submit}>{busy ? 'Refreshing…' : 'Refresh insight'}</button></div>
  </Sheet>
}
