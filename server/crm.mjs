import { z } from 'zod'
import { draftSchema } from '../shared/schema.mjs'
import { practiceHistory, settings, transaction } from './db.mjs'
import { comparePractices, prioritize, requestKey } from './priority.mjs'
import { liveConfig, offlineDraft, readInsight } from './insights.mjs'

export class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export function requireLocal(condition, status, message) {
  if (!condition) throw new RequestError(status, message)
}
export function directory(db) {
  const contacts = db.prepare('SELECT * FROM contacts ORDER BY id').all()
  const revisions=new Map(db.prepare('SELECT practice_id,revision FROM practice_images').all().map(row=>[row.practice_id,row.revision]))
  return db.prepare('SELECT * FROM customers ORDER BY id').all().map(practice => ({
    ...practice, imageUrl:revisions.has(practice.id)?`/api/practices/${practice.id}/image?v=${revisions.get(practice.id)}`:null, contacts: contacts.filter(contact => contact.customer_id === practice.id),
  }))
}
function loggedAction(event) {
  if (event.outcome === 'resolved') return null
  const waiting = event.outcome === 'wait'
  return {
    kind: waiting ? 'wait' : 'followup', title: event.action_text || 'Review after the agreed wait',
    reason: waiting ? 'You logged a waiting period for this practice.' : 'You marked this interaction as needing a follow-up.',
    contactId: event.contact_id, evidenceIds: [event.id], requestEvidenceId: event.id,
    deadline: null, reviewDate: event.review_date, conditional: waiting,
  }
}
export function practiceView(db, practice, day) {
  const history = practiceHistory(db, practice.id, day)
  const { insight, stale, source } = readInsight(db, practice.id, history, day)
  const override = history.events.find(event => event.outcome && event.outcome !== 'context')
  const recommendation = override ? loggedAction(override) : insight?.recommendation
  const state = recommendation && db.prepare('SELECT * FROM actions WHERE request_key = ?')
    .get(requestKey(practice.id, recommendation))
  return {
    ...practice, ...history,
    events:history.events.map(event=>{
      const capture=db.prepare("SELECT id,source,subject,kind FROM captures WHERE interaction_id=? AND status='accepted'").get(event.id)
      return capture ? {...event,capture} : event
    }),
    lastContact: history.events.find(event => event.type !== 'note')?.occurred_at ?? null,
    summary: insight?.summary ?? 'Review the most recent interaction for context.',
    evidenceIds: insight?.evidenceIds ?? [],
    resolutionEvidenceId: override?.outcome === 'resolved' ? override.id : null,
    source, stale, actionFromLog: Boolean(override), action: prioritize(recommendation, practice.id, day, state),
  }
}
export function snapshot(db) {
  const { day, generation } = settings(db)
  return { day, generation, pendingImports: db.prepare("SELECT count(*) AS count FROM captures WHERE status = 'pending'").get().count, liveEnabled: Boolean(liveConfig()), practices: directory(db)
    .map(practice => practiceView(db, practice, day)).sort(comparePractices) }
}
export function findPractice(db, id) {
  const practice = directory(db).find(entry => entry.id === id)
  requireLocal(practice, 404, 'Practice not found.')
  return practice
}
export function findAction(db, id, key) {
  const practice = practiceView(db, findPractice(db, id), settings(db).day)
  requireLocal(practice.action?.key === key, 409, 'This recommendation changed. Refresh and try again.')
  return [practice, practice.action]
}
export function saveInteraction(db, input) {
  return transaction(db, () => insertInteraction(db, input))
}
export function insertInteraction(db, input) {
  const practice = findPractice(db, input.practiceId)
  requireLocal(!input.contactId || practice.contacts.some(contact => contact.id === input.contactId), 400, 'Choose a contact at this practice.')
  const id = 'log_' + input.requestId
  requireLocal(input.occurredAt <= settings(db).day, 400, 'Choose a date on or before the demo date.')
  const fields = {
    id, customer_id: input.practiceId, contact_id: input.contactId, type: input.type,
    occurred_at: input.occurredAt, notes: input.notes, outcome: input.outcome,
    action_text: input.actionText, review_date: input.reviewDate,
  }
    const existing = db.prepare('SELECT * FROM interactions WHERE id = ?').get(id)
    if (existing) {
      requireLocal(Object.entries(fields).every(([name, value]) => existing[name] === value), 409, 'This submission ID was already used.')
      return id
    }
    db.prepare(`INSERT INTO interactions
      (id,customer_id,contact_id,type,occurred_at,notes,outcome,action_text,review_date)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(...Object.values(fields))
  return id
}

export function setActionState(db, practiceId, key, status, until) {
  findAction(db, practiceId, key)
  if (status === 'snoozed') requireLocal(until && until > settings(db).day, 400, 'Choose a snooze date after the demo date.')
  else requireLocal(!until, 400, 'Only a snoozed action can have an end date.')
  db.prepare(`INSERT INTO actions (request_key,customer_id,status,until_date) VALUES (?,?,?,?)
    ON CONFLICT(request_key) DO UPDATE SET status=excluded.status, until_date=excluded.until_date`)
    .run(key, practiceId, status, until)
}
export function saveDraft(db, practiceId, key, draft) {
  const [, action] = findAction(db, practiceId, key)
  requireLocal(action.canDraft, 400, 'This recommendation does not have an email draft.')
  db.prepare(`INSERT INTO actions (request_key,customer_id,draft) VALUES (?,?,?)
    ON CONFLICT(request_key) DO UPDATE SET draft=excluded.draft`).run(key, practiceId, JSON.stringify(draftSchema.parse(draft)))
}
export function draftFor(db, practiceId, key) {
  const [practice, action] = findAction(db, practiceId, key)
  requireLocal(action.canDraft, 400, 'This recommendation does not have an email draft.')
  return action.draft ?? offlineDraft(practice, action)
}
export const actionUpdate = z.strictObject({
  status: z.enum(['done', 'snoozed', 'dismissed']).nullable(),
  until: z.string().nullable(),
})
