export type Contact = { id: string; name: string; email: string; role: string }
export type Interaction = {
  id: string; contact_id: string | null; type: string; occurred_at: string; notes: string
  capture?: { id:string; source:string; subject:string; kind?:'email'|'call' }
}
export type Draft = { subject: string; body: string }
export type Action = {
  key: string; kind: string; title: string; reason: string; contactId: string | null
  evidenceIds: string[]; requestEvidenceId: string; group: 'urgent' | 'follow' | 'later' | 'completed'
  timingLabel?: string; timingKind?: 'stated' | 'inferred'
  reviewDate: string | null; deadline: string | null; snoozedUntil: string | null
  draft: Draft | null; canDraft: boolean; conditional: boolean
}
export type Practice = {
  id: string; name: string; status: 'customer' | 'prospect'; contacts: Contact[]
  imageUrl?: string | null
  events: Interaction[]; lastContact: string | null; summary: string; evidenceIds: string[]
  resolutionEvidenceId: string | null
  source: 'demo' | 'live' | 'local'; stale: boolean; actionFromLog: boolean; action: Action | null
}
export type Snapshot = { day: string; practices: Practice[]; liveEnabled: boolean; generation: string; pendingImports:number }
