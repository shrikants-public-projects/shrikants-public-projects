import { addDays } from '../shared/domain.mjs'

const rank = { schedule: 0, deadline: 1, followup: 2, proposal: 3, product: 4, demo: 5, pricing: 6, wait: 7, expansion: 8, feedback: 9 }
const groupRank = { urgent: 0, follow: 1, later: 2, completed: 3 }

export function requestKey(practiceId, action) {
  return [practiceId, action.kind, action.requestEvidenceId].join(':')
}

export function prioritize(recommendation, practiceId, day, state) {
  if (!recommendation) return null
  const action = { ...recommendation, key: requestKey(practiceId, recommendation), group: 'follow',
    canDraft: Boolean(recommendation.contactId) && ['schedule', 'proposal', 'demo', 'pricing', 'feedback'].includes(recommendation.kind),
    draft: state?.draft ? JSON.parse(state.draft) : null, snoozedUntil: null }
  if (action.kind === 'schedule' || (action.deadline && action.deadline <= addDays(day, 14))) action.group = 'urgent'
  if ((action.reviewDate && action.reviewDate > day) || (!action.reviewDate && action.conditional) ||
      (action.kind === 'deadline' && action.deadline && action.deadline > addDays(day, 14))) {
    action.group = 'later'
  } else if (action.conditional) {
    action.title = 'Review the status internally'
    action.canDraft = false
  }
  if (state?.status === 'done' || state?.status === 'dismissed') action.group = 'completed'
  if (state?.status === 'snoozed' && state.until_date > day) {
    action.group = 'later'
    action.snoozedUntil = state.until_date
  }
  return action
}

export function comparePractices(a, b) {
  if (!a.action || !b.action) return Number(!a.action) - Number(!b.action) || a.name.localeCompare(b.name)
  const groupOrder = groupRank[a.action.group] - groupRank[b.action.group]
  if (groupOrder) return groupOrder
  if (a.action.group === 'urgent' && a.action.kind === 'deadline' && b.action.kind === 'deadline') {
    const deadlineOrder = (a.action.deadline ?? '').localeCompare(b.action.deadline ?? '')
    if (deadlineOrder) return deadlineOrder
  }
  if (a.action.group === 'later') {
    const snoozeOrder = Number(!a.action.snoozedUntil) - Number(!b.action.snoozedUntil)
    if (snoozeOrder) return snoozeOrder
    if (!a.action.snoozedUntil) {
      const kindOrder = rank[a.action.kind] - rank[b.action.kind]
      if (kindOrder) return kindOrder
    }
    const date = action => action.snoozedUntil ?? action.reviewDate ?? action.deadline ?? '9999-12-31'
    const dateOrder = date(a.action).localeCompare(date(b.action))
    if (dateOrder) return dateOrder
  }
  return rank[a.action.kind] - rank[b.action.kind] || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
}
