import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDatabase, practiceHistory, reset, settings } from '../server/db.mjs'
import { aliasContext, installFixtures, refreshInsight } from '../server/insights.mjs'
import { directory, draftFor, findPractice, saveDraft, saveInteraction, setActionState, snapshot } from '../server/crm.mjs'
import { validateInsight, interactionInput } from '../shared/schema.mjs'
import { createRoundsServer } from '../server/index.mjs'

function fixture(t) {
  const db = openDatabase(':memory:')
  installFixtures(db)
  t.after(() => db.close())
  const view = id => snapshot(db).practices.find(practice => practice.id === id)
  const day = value => db.prepare('UPDATE settings SET day = ?').run(value)
  return { db, view, day }
}

// Reviewed display metadata is local; the live provider contract deliberately does not accept it.
function providerPayload(value) {
  const { timingLabel, timingKind, ...recommendation } = value.recommendation ?? {}
  return {...value,recommendation:value.recommendation ? recommendation : null}
}

test('completion, undo, draft, snooze expiry, new work and reset', t => {
  const { db, view, day } = fixture(t)
  const central = 'cust_012', parkview = 'cust_009'
  const key = view(central).action.key
  assert.match(draftFor(db, central, key).body, /Hi Julia,.*Kevin/s)
  saveDraft(db, central, key, { subject: 'Updated', body: 'Hi Julia, can we talk this week?' })
  setActionState(db, central, key, 'done', null)
  assert.equal(view(central).action.group, 'completed')
  const note = interactionInput.parse({
    requestId: randomUUID(), practiceId: central, contactId: 'contact_015', type: 'note',
    occurredAt: '2026-09-01', notes: 'Context only. Kevin is out until Friday.',
    outcome: 'context', actionText: null, reviewDate: null,
  })
  saveInteraction(db, note)
  saveInteraction(db, note)
  assert.equal(view(central).events.length, 7)
  assert.equal(view(central).action.group, 'completed')
  assert.equal(view(central).stale, true)
  assert.equal(view(central).lastContact, '2026-08-31')
  setActionState(db, central, key, null, null)
  assert.equal(view(central).action.group, 'urgent')
  assert.equal(view(central).action.draft.subject, 'Updated')
  const secondKey = view(parkview).action.key
  setActionState(db, parkview, secondKey, 'snoozed', '2026-09-02')
  assert.equal(view(parkview).action.group, 'later')
  day('2026-09-02')
  assert.equal(view(parkview).action.group, 'urgent')
  day('2026-09-01')
  assert.equal(view(parkview).action.group, 'later')
  const update = {
    ...note, requestId: randomUUID(), practiceId: 'cust_004', contactId: 'contact_005', type: 'call',
    notes: 'Megan says the delay returned this morning and asks for a callback.',
    outcome: 'followup', actionText: 'Call Megan about the recurring delay',
  }
  saveInteraction(db, update)
  assert.match(view('cust_004').action.title, /Call Megan/)
  assert.equal(view('cust_004').action.evidenceIds[0], 'log_' + update.requestId)
  reset(db, undefined, installFixtures)
  assert.equal(view('cust_004').action, null)
  assert.equal(view(central).action.draft, null)
  assert.equal(settings(db).day, '2026-09-01')
})

test('hidden future logs and conditional reviews respect the demo date', t => {
  const { db, view, day } = fixture(t)
  day('2026-09-15')
  const evergreen = view('cust_011').action
  assert.equal(evergreen.title, 'Review the status internally')
  assert.equal(evergreen.canDraft, false)
  const event = {
    requestId: randomUUID(), practiceId: 'cust_004', contactId: 'contact_005', type: 'call',
    occurredAt: '2026-09-15', notes: 'Call me.', outcome: 'followup', actionText: 'Call Megan', reviewDate: null,
  }
  saveInteraction(db, event)
  assert.equal(view('cust_004').action.group, 'follow')
  day('2026-09-01')
  assert.equal(view('cust_004').action, null)
  assert.throws(() => saveInteraction(db, event), /on or before/)
  assert.throws(() => saveInteraction(db, { ...event, contactId: 'contact_015' }), /this practice/)
})

test('AI aliases known names and rejects unrelated evidence', t => {
  const { db } = fixture(t)
  const practice = findPractice(db, 'cust_012')
  const history = practiceHistory(db, practice.id, '2026-09-01')
  const alias = aliasContext(practice, history, directory(db))
  assert.equal(alias.clean('Julia Morris · Kevin · julia@centralavenuedentistry.example'),
    'Person_2 · Person_1 · [email]')
  assert.match(alias.clean('Call +91 55511 55222.'), /\[number\]/)
  const data = JSON.parse(db.prepare("SELECT payload FROM insights WHERE customer_id = 'cust_012'").get().payload)
  assert.throws(() => validateInsight({ ...data, evidenceIds: ['int_001'] }, history), /invalid contact or evidence/i)
  assert.throws(() => validateInsight({ ...data, stakeholderIds: ['contact_001'] }, history), /invalid contact or evidence/i)
})

test('AI result cannot overwrite data after reset and cached result avoids the provider', async t => {
  const { db, view } = fixture(t)
  const id = 'cust_012', practice = findPractice(db, id), config = { key: 'test', model: 'test' }
  const data = JSON.stringify(providerPayload(JSON.parse(db.prepare("SELECT payload FROM insights WHERE customer_id = 'cust_012'").get().payload)))
  const response = () => Response.json({ choices: [{ message: { content: data } }] })
  let release
  const suspended = new Promise(resolve => { release = resolve })
  const initial = settings(db)
  const task = refreshInsight(db, practice, initial.day, initial.generation, directory(db), config, () => suspended)
  reset(db, undefined, installFixtures)
  release(response())
  await assert.rejects(task, /demo changed/)
  assert.equal(view(id).source, 'demo')
  const now = settings(db)
  const run = fetcher => refreshInsight(db, practice, now.day, now.generation, directory(db), config, fetcher)
  await assert.rejects(run(() => new Response('', { status: 503 })), /HTTP 503/)
  assert.equal(view(id).source, 'demo')
  await run(() => response())
  assert.equal(view(id).source, 'live')
  await run(() => assert.fail('Cache should avoid provider'))
})

test('fresh live results preserve request identity and stale results are labeled', async t => {
  const { db, view, day } = fixture(t)
  const id = 'cust_012', practice = findPractice(db, id), config = { key: 'test', model: 'test' }
  const { generation, day: initialDay } = settings(db)
  const original = providerPayload(JSON.parse(db.prepare('SELECT payload FROM insights WHERE customer_id = ?').get(id).payload))
  setActionState(db, id, view(id).action.key, 'done', null)
  const request = {
    requestId: randomUUID(), practiceId: id, contactId: 'contact_015', type: 'email',
    occurredAt: initialDay, notes: 'Julia requested a separate contract discussion.', outcome: 'context',
    actionText: null, reviewDate: null,
  }
  saveInteraction(db, request)
  const refresh = result => refreshInsight(db, practice, initialDay, generation, directory(db), config,
    () => Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] }))
  const nextId = 'log_' + request.requestId
  await refresh({ ...original, recommendation: {
    ...original.recommendation, title: 'Schedule a contract discussion',
    reason: 'Julia requested a separate discussion.', requestEvidenceId: nextId, evidenceIds: ['int_056', nextId],
  } })
  assert.equal(view(id).action.group, 'urgent')
  assert.match(view(id).action.key, new RegExp(nextId + '$'))
  day('2026-09-02')
  assert.equal(view(id).source, 'live')
  assert.equal(view(id).stale, true)
  await refreshInsight(db, practice, '2026-09-02', generation, directory(db), config,
    () => Response.json({ choices: [{ message: { content: JSON.stringify(original) } }] }))
  day(initialDay)
  assert.equal(view(id).stale, false)
  assert.match(view(id).action.key, new RegExp(nextId + '$'))
})

test('HTTP validates JSON writes, requires current generation, and refuses cross-origin requests', async t => {
  const { db } = fixture(t)
  const server = createRoundsServer({ db })
  await new Promise(resolve => server.listen(0, 'localhost', resolve))
  try {
    const base = 'http://localhost:' + server.address().port
    const call = (path, options = {}) => fetch(base + '/api/' + path, {
      ...options, headers: { Host: 'localhost:3001', ...options.headers },
    })
    const initialResponse = await call('snapshot')
    assert.equal(initialResponse.status, 200)
    const initial = await initialResponse.json()
    assert.equal((await (await call('practices')).json()).length, 12)
    assert.equal((await (await call('practices/cust_012')).json()).name, 'Central Avenue Dentistry')
    const post = (path, data, generation = initial.generation, headers = {}) => call(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rounds-Generation': generation, ...headers },
      body: JSON.stringify(data),
    })
    assert.equal((await post('date', { day: '2026-09-31' })).status, 400)
    assert.equal((await post('date', { day: '2026-09-03' }, initial.generation, { Origin: 'http://unrelated.example' })).status, 403)
    const dateResponse = await post('date', { day: '2026-09-03' })
    assert.equal(dateResponse.status, 200)
    const { generation } = await dateResponse.json()
    assert.equal((await post('date', { day: '2026-09-02' })).status, 409)
    const restarted = await post('reset', { confirm: true }, generation)
    assert.equal(restarted.status, 200)
    assert.equal((await restarted.json()).day, '2026-09-01')
    assert.equal((await post('date', { day: '2026-09-03' })).status, 409)
  } finally { await new Promise(resolve => server.close(resolve)) }
})
