import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { date, interactionInput } from '../shared/schema.mjs'
import { transaction, settings } from './db.mjs'
import { insertInteraction, requireLocal } from './crm.mjs'

export const emailInput = z.strictObject({
  sender: z.string().trim().email().max(320),
  subject: z.string().trim().min(1).max(300),
  sourceDate: date,
  body: z.string().trim().min(1).max(18000),
})
const hash = value => createHash('sha256').update(value).digest('hex')
const normalizeAddress = value => value.trim().toLowerCase()
const normalizeBody = value => value.replace(/\r\n?/g, '\n').trim()
export function listCaptures(db) {
  return db.prepare("SELECT * FROM captures WHERE status = 'pending' ORDER BY created_at DESC, id").all()
}
export function ingestEmail(db, input, source = 'paste', accountKey = 'local', externalId) {
  const parsed = emailInput.parse(input)
  const sender = normalizeAddress(parsed.sender), body = normalizeBody(parsed.body)
  const fingerprint = externalId ?? hash(JSON.stringify([sender, parsed.subject, parsed.sourceDate, body]))
  const matches = db.prepare('SELECT id,customer_id FROM contacts WHERE lower(trim(email)) = ?').all(sender)
  const contact = matches.length === 1 ? matches[0] : null
  const id = randomUUID()
  const result = db.prepare(`INSERT OR IGNORE INTO captures
    (id,source,account_key,external_id,sender,subject,source_date,body,practice_id,contact_id,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, source, accountKey, fingerprint, sender, parsed.subject, parsed.sourceDate,
      body, contact?.customer_id ?? null, contact?.id ?? null, new Date().toISOString())
  const row = db.prepare('SELECT * FROM captures WHERE source=? AND account_key=? AND external_id=?').get(source, accountKey, fingerprint)
  return { row, duplicate: result.changes === 0 }
}
export const sampleEmail = {
  sender: 'megan@oakpine.example', subject: 'Could we arrange a callback?',
  sourceDate: '2026-09-01', body: 'Megan says the delay returned this morning and asks for a callback.',
}
export function importSample(db) {
  const person = db.prepare("SELECT email FROM contacts WHERE name = 'Megan Brooks'").get()
  return ingestEmail(db, { ...sampleEmail, sender: person.email }, 'sample', 'demo', 'sample-callback-v1')
}
export const callInput=z.strictObject({
  requestId:z.uuid(), practiceId:z.string().min(1), contactId:z.string().min(1),
  sourceDate:date, body:z.string().trim().min(1).max(250000)
})
export function ingestCall(db,input,{source='transcript',timestamp=null,segments=[]}={}) {
  const data=callInput.parse(input)
  requireLocal(db.prepare('SELECT id FROM contacts WHERE id=? AND customer_id=?').get(data.contactId,data.practiceId),400,'Choose a contact at this practice.')
  return transaction(db,()=>{
    const existing=db.prepare("SELECT * FROM captures WHERE source=? AND account_key='local' AND external_id=?").get(source,data.requestId)
    if(existing){
      requireLocal(existing.status==='ignored'||(existing.body===data.body&&existing.practice_id===data.practiceId&&existing.contact_id===data.contactId&&existing.source_date===data.sourceDate),409,'This call was already imported with different details.')
      return {row:existing,duplicate:true}
    }
    const id=randomUUID()
    db.prepare(`INSERT INTO captures(id,source,account_key,external_id,sender,subject,source_date,body,practice_id,contact_id,created_at,kind,source_timestamp)
      VALUES (?,?,'local',?,'','Call transcript',?,?,?,?,?,'call',?)`).run(id,source,data.requestId,data.sourceDate,data.body,data.practiceId,data.contactId,new Date().toISOString(),timestamp)
    const insert=db.prepare('INSERT INTO capture_segments VALUES (?,?,?,?,?)')
    for(const [i,segment] of segments.entries())insert.run(id,i+1,segment.startMs??null,segment.endMs??null,segment.text)
    return {row:db.prepare('SELECT * FROM captures WHERE id=?').get(id),duplicate:false}
  })
}
export const acceptanceSchema = interactionInput
export function acceptCapture(db, id, input) {
  const {revision,...fields}=input
  const parsed = acceptanceSchema.parse(fields)
  requireLocal(parsed.requestId===id,400,'Use the capture ID as the request ID.')
  return transaction(db, () => {
    const capture = db.prepare('SELECT * FROM captures WHERE id=?').get(id)
    requireLocal(capture,404,'Import not found.')
    const payload = JSON.stringify(parsed)
    if (capture.status === 'accepted') {
      requireLocal(capture.accepted_payload === payload,409,'This import was already saved with different details.')
      return capture.interaction_id
    }
    requireLocal(capture.status === 'pending',409,'This import was ignored.')
    requireLocal(revision===undefined||revision===capture.revision,409,'Review has changed. Reload it.')
    requireLocal(parsed.type === capture.kind && parsed.occurredAt === capture.source_date,400,'Keep the original source date and type.')
    if(capture.kind==='call')requireLocal(parsed.practiceId===capture.practice_id&&parsed.contactId===capture.contact_id,400,'Keep the selected call contact.')
    const interactionId = insertInteraction(db, parsed)
    db.prepare("UPDATE captures SET status='accepted', revision=revision+1, interaction_id=?, accepted_payload=?, practice_id=?, contact_id=? WHERE id=?")
      .run(interactionId,payload,parsed.practiceId,parsed.contactId,id)
    return interactionId
  })
}
export function ignoreCapture(db, id) {
  transaction(db,()=>{
    requireLocal(db.prepare("UPDATE captures SET status='ignored', revision=revision+1, body='', subject='', sender='' WHERE id=? AND status='pending'").run(id).changes,409,'This import is no longer pending.')
    db.prepare('DELETE FROM capture_segments WHERE capture_id=?').run(id)
    db.prepare('DELETE FROM capture_proposals WHERE capture_id=?').run(id)
  })
}
export function autoLog(db, row) {
  if (row.kind !== 'email' || row.status !== 'pending' || !row.contact_id || !row.practice_id || !row.body.trim() || !row.subject.trim() ||
    row.body.length > 2000 || row.source_date < '2026-09-01' || row.source_date > settings(db).day) return false
  acceptCapture(db, row.id, { requestId: row.id, practiceId: row.practice_id, contactId: row.contact_id,
    type:'email',occurredAt:row.source_date,notes:row.body,outcome:'context',actionText:null,reviewDate:null })
  return true
}
