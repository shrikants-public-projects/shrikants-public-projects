import { prioritize, comparePractices } from '../server/priority.mjs'
import { demoDate, interactionInput, draftSchema } from '../shared/schema.mjs'
import { demoStart } from '../shared/domain.mjs'
import fixtures from '../fixtures/insights.json' with { type: 'json' }
import drafts from '../fixtures/drafts.json' with { type: 'json' }

// Ephemeral, synthetic browser-only data. No network calls or credentials.
export function createDemoApi(seed) {
  let day, generation, logs, states, photos, captures
  const reset = () => { day=seed.day; generation=crypto.randomUUID(); logs=[]; states=new Map(); photos=new Map(); captures=[] }
  reset()
  const fail = message => { throw new Error(message) }
  const getSnapshot = () => ({ day, generation, liveEnabled:false, pendingImports:captures.filter(c=>c.status==='pending').length,
    practices: seed.practices.map(base=>{
      const additions=logs.filter(e=>e.customer_id===base.id && e.occurred_at<=day)
      const events=[...additions].reverse().concat(base.events).filter(e=>e.occurred_at<=day).sort((a,b)=>b.occurred_at.localeCompare(a.occurred_at))
      const override=events.find(e=>e.outcome && e.outcome!=='context')
      let recommendation=fixtures[base.id]?.recommendation??null
      if(override) recommendation=override.outcome==='resolved'?null:{kind:override.outcome==='wait'?'wait':'followup',title:override.action_text||'Review after the agreed wait',reason:'You logged this follow-up.',contactId:override.contact_id,evidenceIds:[override.id],requestEvidenceId:override.id,deadline:null,reviewDate:override.review_date,conditional:override.outcome==='wait'}
      const key=recommendation?[base.id,recommendation.kind,recommendation.requestEvidenceId].join(':'):null
      return {...base, events, imageUrl:photos.get(base.id)??null, lastContact:events.find(e=>e.type!=='note')?.occurred_at??null,
        stale: additions.length>0, actionFromLog:!!override,resolutionEvidenceId:override?.outcome==='resolved'?override.id:null,
        action:prioritize(recommendation,base.id,day,states.get(key))}
    }).sort(comparePractices) })
  const practice = id => getSnapshot().practices.find(p=>p.id===id)??fail('Practice not found.')
  const gmail = {configured:false,connected:false,account:null,labels:[],enabled:false,auto:false,label:'',lastSync:null,lastResult:'',running:false}
  const intake = message => ({captures:captures.filter(c=>c.status==='pending'),gmail,snapshot:getSnapshot(),message})
  const log = input => {
    const x=interactionInput.parse(input); const p=practice(x.practiceId)
    if(x.occurredAt>day) fail('Choose a date on or before the demo date.')
    if(x.contactId&&!p.contacts.some(c=>c.id===x.contactId)) fail('Choose a contact at this practice.')
    const id='log_'+x.requestId
    if(logs.some(e=>e.id===id)) return id
    logs.push({id,customer_id:x.practiceId,contact_id:x.contactId,type:x.type,occurred_at:x.occurredAt,notes:x.notes,outcome:x.outcome,action_text:x.actionText,review_date:x.reviewDate})
    return id
  }
  function queue(input,kind,source) {
    const p=input.practiceId?practice(input.practiceId):getSnapshot().practices.find(p=>p.contacts.some(c=>c.email.toLowerCase()===input.sender?.toLowerCase()))
    const c=p?.contacts.find(c=>c.id===input.contactId||c.email.toLowerCase()===input.sender?.toLowerCase())
    if(!input.body?.trim()||!input.sourceDate) fail('Enter a message and original date.')
    const existing=captures.find(x=>x.source===source&&x.body===input.body&&x.source_date===input.sourceDate&&x.sender===(input.sender??c?.email??''))
    if(existing) return intake('Already imported.')
    captures.push({id:crypto.randomUUID(),source,sender:input.sender??c?.email??'',subject:input.subject??'Imported call transcript',source_date:input.sourceDate,body:input.body,practice_id:p?.id??null,contact_id:c?.id??null,kind,revision:1,status:'pending'})
    return intake('Import ready for review.')
  }
  return async (path,{method='GET',data={},generation:expected,signal}={}) => {
    if(signal?.aborted) throw new DOMException('Aborted','AbortError')
    if(method!=='GET'&&expected!==generation) fail('The demo changed. Reload to continue.')
    if(path==='/snapshot')return getSnapshot()
    if(path==='/practices')return getSnapshot().practices
    if(path==='/captures')return intake()
    if(path==='/bridge')return {clients:[],requests:[]}
    if(path==='/audio/status')return {ready:false}
    if(path==='/reset'){if(data.confirm!==true)fail('Confirm reset.');reset();return getSnapshot()}
    if(path==='/date'){day=demoDate.parse(data.day);generation=crypto.randomUUID();return getSnapshot()}
    if(path==='/interactions'){log(data);return getSnapshot()}
    if(path==='/captures/sample'){
      const person=seed.practices.flatMap(p=>p.contacts).find(c=>c.name==='Megan Brooks')
      return queue({sender:person.email,subject:'Could we arrange a callback?',sourceDate:demoStart,body:'Megan says the delay returned this morning and asks for a callback.'},'email','sample')
    }
    if(path==='/captures/import')return queue(data,'email','paste')
    if(path==='/captures/call')return queue(data,'call','transcript')
    const review=/^\/captures\/([^/]+)\/(accept|ignore|source|proposals)$/.exec(path)
    if(review){
      if(review[2]==='proposals')return []
      const c=captures.find(c=>c.id===review[1])??fail('Import not found.')
      if(review[2]==='source')return {body:c.body,segments:[]}
      if(c.status!=='pending')fail('This import was already reviewed.')
      if(review[2]==='accept'){const {revision,...input}=data;if(revision!==c.revision)fail('Import changed.'); const id=log(input); logs.find(e=>e.id===id).capture={id:c.id,source:c.source,subject:c.subject,kind:c.kind};c.status='accepted'}
      else c.status='ignored'
      return intake('Import '+(c.status==='accepted'?'saved.':'ignored.'))
    }
    const image=/^\/practices\/([^/]+)\/image$/.exec(path)
    if(image){practice(image[1]);photos.set(image[1],data.image?'data:image/webp;base64,'+data.image:null);return getSnapshot()}
    const action=/^\/practices\/([^/]+)\/actions\/([^/]+)\/(state|draft)$/.exec(path)
    if(action){
      const p=practice(action[1]),key=decodeURIComponent(action[2]);if(p.action?.key!==key)fail('Recommendation changed.')
      const current=states.get(key)??{}
      if(action[3]==='draft'){
        if(!p.action.canDraft)fail('Draft unavailable.')
        if(method==='GET')return current.draft?JSON.parse(current.draft):drafts[key]??{subject:'Following up',body:'Hi '+(p.contacts.find(c=>c.id===p.action.contactId)?.name.split(' ')[0]??'there')+',\n\nI wanted to follow up on our recent conversation.\n\nBest,\nShrikant'}
        states.set(key,{...current,draft:JSON.stringify(draftSchema.parse(data))})
      }else {if(data.status==='snoozed'&&(!data.until||data.until<=day))fail('Choose a future date.');states.set(key,{...current,status:data.status,until_date:data.until})}
      return getSnapshot()
    }
    fail('This feature requires the full local Rounds application. See the repository README.')
  }
}
