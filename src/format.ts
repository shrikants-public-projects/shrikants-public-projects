const days = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const full = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const formatDate = (value: string, includeYear = false) =>
  (includeYear ? full : days).format(new Date(value + 'T00:00:00Z'))
export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(word => word[0]).join('')
export const typeLabels = { email: 'Email', call: 'Call', meeting: 'Meeting', note: 'Internal note' }
