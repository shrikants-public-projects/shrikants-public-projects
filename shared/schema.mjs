import { z } from 'zod'
import { demoStart, interactionTypes, validDate } from './domain.mjs'

export const date = z.string().refine(validDate, 'Enter a valid date.')
export const demoDate = date.refine(value => value >= demoStart, 'Choose 1 September 2026 or later.')
const text = limit => z.string().trim().min(1).max(limit)
export const draftSchema = z.strictObject({ subject: z.string().max(200), body: z.string().max(6000) })
export const interactionInput = z.strictObject({
  requestId: z.uuid(), practiceId: text(100), contactId: text(100).nullable(),
  type: z.enum(interactionTypes), occurredAt: demoDate, notes: text(2000),
  outcome: z.enum(['context', 'followup', 'wait', 'resolved']),
  actionText: z.string().trim().max(140).nullable(), reviewDate: demoDate.nullable(),
}).superRefine((value, ctx) => {
  const issue = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message })
  if ((!value.contactId && value.type !== 'note') || (!value.contactId && value.outcome === 'followup')) {
    issue('contactId', 'Choose a contact for this interaction.')
  }
  if (value.outcome === 'followup' && !value.actionText) issue('actionText', 'Enter the next action.')
  if (value.actionText !== null && !['followup', 'wait'].includes(value.outcome)) {
    issue('actionText', 'This outcome does not take a next action.')
  }
  if (value.reviewDate !== null && value.outcome !== 'wait') issue('reviewDate', 'Choose Waiting until to set a review date.')
  if (value.outcome === 'wait' && (!value.reviewDate || value.reviewDate <= value.occurredAt)) {
    issue('reviewDate', 'Choose a review date after this interaction.')
  }
})

export const actionKinds = ['schedule', 'deadline', 'proposal', 'product', 'demo', 'pricing', 'wait', 'expansion', 'feedback', 'followup']
export const insightSchema = z.strictObject({
  summary: text(800), evidenceIds: z.array(text(100)).min(1).max(12),
  stakeholderIds: z.array(text(100)).max(12),
  openRequests: z.array(text(250)).max(10),
  timingConditions: z.array(text(250)).max(10),
  resolvedTopics: z.array(text(250)).max(10),
  recommendation: z.strictObject({
    kind: z.enum(actionKinds), title: text(140), reason: text(350),
    contactId: text(100).nullable(), evidenceIds: z.array(text(100)).min(1).max(10),
    requestEvidenceId: text(100), reviewDate: date.nullable(), deadline: date.nullable(),
    conditional: z.boolean(),
    timingLabel: text(60).optional(), timingKind: z.enum(['stated', 'inferred']).optional(),
  }).nullable(),
})

export function validateInsight(input, history) {
  const result = insightSchema.parse(input)
  const contacts = new Set(history.contacts.map(contact => contact.id))
  const events = new Set(history.events.map(event => event.id))
  const action = result.recommendation
  if (result.stakeholderIds.some(id => !contacts.has(id)) ||
      [ ...result.evidenceIds, ...(action?.evidenceIds ?? []) ].some(id => !events.has(id)) ||
      (action?.contactId && !contacts.has(action.contactId)) ||
      (action && !action.evidenceIds.includes(action.requestEvidenceId))) {
    throw new Error('Insight contains invalid contact or evidence references.')
  }
  return result
}
