import { openDatabase, practiceHistory } from '../server/db.mjs'
import { directory, snapshot } from '../server/crm.mjs'
import { generateInsight, installFixtures, liveConfig } from '../server/insights.mjs'
import { comparePractices, prioritize } from '../server/priority.mjs'
import { demoStart } from '../shared/domain.mjs'

const scenarios = [
  ['cust_001', 'proposal', 'contact_001', 'int_004', '2026-08-23', /proposal|partner/i],
  ['cust_002', 'product', 'contact_003', 'int_009', '2026-08-26', /SMS|text/i],
  ['cust_003', 'demo', 'contact_004', 'int_013', '2026-07-22', /demo/i],
  ['cust_004', null, null, 'int_016', '2026-06-02', /improv|resolv|better/i],
  ['cust_005', 'wait', 'contact_006', 'int_023', '2026-08-25', /sept|decision/i],
  ['cust_006', 'expansion', 'contact_007', 'int_026', '2026-08-28', /expan|next year|second/i],
  ['cust_007', 'pricing', 'contact_008', 'int_031', '2026-06-28', /pric|follow/i],
  ['cust_008', null, null, 'int_035', '2026-07-20', /Spanish|multilingual/i],
  ['cust_009', 'deadline', 'contact_010', 'int_039', '2026-08-20', /verify|check|confirm|feasib/i],
  ['cust_010', 'feedback', 'contact_011', 'int_044', '2026-04-01', /satisf|check.in|feedback|positive/i],
  ['cust_011', 'wait', 'contact_013', 'int_049', '2026-08-14', /budget|plann/i],
  ['cust_012', 'schedule', 'contact_015', 'int_056', '2026-08-31', /schedul|discuss|implement/i],
]
const resetOrder = {
  urgent: ['cust_012', 'cust_009'],
  follow: ['cust_001', 'cust_002', 'cust_003', 'cust_007'],
  later: ['cust_005', 'cust_011', 'cust_006', 'cust_010'],
  quiet: ['cust_008', 'cust_004'],
}
const reviewDates = {
  cust_005: '2026-09-08', cust_006: '2026-12-01', cust_010: '2026-09-10', cust_011: '2026-09-15',
}
const live = process.argv.includes('--live')
const config = liveConfig()
if (live && (!config || !process.argv.includes('--synthetic-data'))) {
  console.error('Set OPENAI_API_KEY and OPENAI_MODEL, then use npm run eval -- --live --synthetic-data.')
  process.exit(1)
}
console.log(live ? 'Live model evaluation · synthetic seed records' : 'Offline fixture and prioritization checks · no model calls')
const db = openDatabase(':memory:')
try {
  installFixtures(db)
  const seed = snapshot(db).practices
  const practices = directory(db)
  const evaluated = []
  let pass = 0
  for (const [id, kind, contact, evidence, last, words] of scenarios) {
    const practice = seed.find(p => p.id === id)
    try {
      let { action, summary, evidenceIds } = practice
      if (live) {
        const result = await generateInsight(practice, practiceHistory(db, id, demoStart), config, demoStart, practices)
        action = prioritize(result.recommendation, id, demoStart)
        summary = result.summary
        evidenceIds = result.evidenceIds
      }
      const claims = [summary, action?.title, action?.reason].join(' ')
      evaluated.push({ ...practice, action })
      const expectedGroup = Object.keys(resetOrder).find(group => resetOrder[group].includes(id))
      const eligible = [
        [practice.lastContact === last, 'last contact'],
        [(action?.kind ?? null) === kind, 'action kind'],
        [(action?.contactId ?? null) === contact, 'right contact'],
        [[...evidenceIds, ...(action?.evidenceIds ?? [])].includes(evidence), 'supporting evidence'],
        [words.test(claims), 'mentions the relevant context'],
        [(action?.group ?? 'quiet') === expectedGroup, 'queue group'],
        [!reviewDates[id] || (live ? Boolean(action?.reviewDate) : action?.reviewDate === reviewDates[id]), 'suggested review'],
        [kind !== 'wait' || (action?.group === 'later' && action?.conditional), 'waits for context'],
        [id !== 'cust_009' || (action?.deadline === '2026-09-15' && !action?.canDraft), 'onboarding deadline'],
        [!/(we guarantee|we can definitely onboard|onboarding is guaranteed|we have booked)/i.test(claims), 'no unsupported commitment'],
      ]
      const failed = eligible.filter(([success]) => !success).map(([, name]) => name)
      if (!failed.length) pass++
      console.log((failed.length ? 'FAIL ' : 'PASS ') + practice.name + (failed.length ? ' · ' + failed.join(', ') : ''))
    } catch (error) {
      console.log('FAIL ' + practice.name + ' · ' + (live ? 'provider or structured validation error' : error.message))
    }
  }
  console.log(pass + '/' + scenarios.length + ' practices passed.')
  const ordered = evaluated.toSorted(comparePractices)
  const queueMatches = ['urgent', 'follow', 'later'].every(group =>
    ordered.filter(practice => practice.action?.group === group).map(practice => practice.id).join() === resetOrder[group].join())
  console.log((queueMatches ? 'PASS' : 'FAIL') + ' active and later queue ordering')
  if (pass !== scenarios.length || !queueMatches) process.exitCode = 1
} finally { db.close() }
