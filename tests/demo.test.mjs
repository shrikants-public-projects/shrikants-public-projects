import test from 'node:test'
import assert from 'node:assert/strict'
import { openDatabase } from '../server/db.mjs'
import { installFixtures } from '../server/insights.mjs'
import { snapshot } from '../server/crm.mjs'
import { createDemoApi } from '../src/demo-api.mjs'

function seedData(){ const db=openDatabase(':memory:'); try{installFixtures(db);return snapshot(db)}finally{db.close()} }
test('public demo seed parity and offline review workflows', async()=>{
  const seed=seedData(), api=createDemoApi(seed); let s=await api('/snapshot')
  assert.equal(s.liveEnabled,false)
  assert.deepEqual(s.practices.map(p=>[p.id,p.action?.key,p.action?.group]), seed.practices.map(p=>[p.id,p.action?.key,p.action?.group]))
  const post=(path,data,method='POST')=>api(path,{method,data,generation:s.generation})
  const p=s.practices.find(p=>p.action?.canDraft), path='/practices/'+p.id+'/actions/'+encodeURIComponent(p.action.key)
  const draft=await api(path+'/draft');assert.ok(draft.body)
  s=await post(path+'/state',{status:'done',until:null},'PUT');assert.equal(s.practices.find(x=>x.id===p.id).action.group,'completed')
  s=await post(path+'/state',{status:null,until:null},'PUT');assert.equal(s.practices.find(x=>x.id===p.id).action.group,p.action.group)
  let intake=await post('/captures/sample',{});assert.equal(intake.captures.length,1)
  const c=intake.captures[0];intake=await post('/captures/'+c.id+'/accept',{requestId:c.id,revision:c.revision,practiceId:c.practice_id,contactId:c.contact_id,type:'email',occurredAt:c.source_date,notes:c.body,outcome:'context',actionText:null,reviewDate:null})
  assert.equal(intake.captures.length,0);assert.equal(intake.snapshot.practices.find(x=>x.id===c.practice_id).events[0].notes,c.body)
  await assert.rejects(post('/bridge/connect',{label:'Codex'}), /full local Rounds/)
  s=await post('/reset',{confirm:true});assert.equal(s.practices.length,12);assert.equal(s.pendingImports,0)
})
