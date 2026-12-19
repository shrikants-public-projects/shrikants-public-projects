import { useEffect,useState } from 'react'
import { api, isDemo } from './api'
type Client={id:string;label:string;expires:number;verified:boolean;lastRequest:string|null}
type Request={id:string;clientId:string;label:string;kind:'call'|'inbox_sync';state:string}
type Status={clients:Client[];requests:Request[]}
export function AgentConnections({generation}:{generation:string}) {
  const [status,setStatus]=useState<Status>({clients:[],requests:[]}),[label,setLabel]=useState('Codex'),[token,setToken]=useState(''),[error,setError]=useState('')
  async function load(){try{setStatus(await api<Status>('/bridge'))}catch(e){setError((e as Error).message)}}
  useEffect(()=>{void load();const t=setInterval(load,5000);return()=>clearInterval(t)},[generation])
  async function change(path:string,data:object){try{setError('');const result=await api<{token?:string}>(path,{method:'POST',generation,data});if(result.token)setToken(result.token);await load()}catch(e){setError((e as Error).message)}}
  const url='http://localhost:3001/mcp'
  return <><h2>Agent connections</h2><div className="connection-box"><p className="muted">{isDemo?"Available in the full local app only. ":""}Pair local Claude Code or Codex. Agents can request captures and propose notes using an excerpt you explicitly share; they cannot record or save interactions.</p>
    <form className="agent-pairing" onSubmit={e=>{e.preventDefault();if(label.trim())void change('/bridge/connect',{label})}}><label className="field">Client name<input value={label} onChange={e=>setLabel(e.target.value)} maxLength={200}/></label><button type="submit" className="button primary" disabled={isDemo||!label.trim()}>Enable local MCP</button></form>
    {token&&<div className="token-box"><p>Copy this token into the client's private environment. It is displayed once.</p><input aria-label="Connection token" readOnly value={token}/><div className="actions"><button className="button" onClick={()=>navigator.clipboard.writeText(token).catch(()=>setError('Copy the token manually.'))}>Copy token</button><button className="button quiet" onClick={()=>setToken('')}>Hide token</button></div></div>}
    {status.clients.map(c=><div className="setting" key={c.id}><div><strong>{c.label}</strong><p className="muted">{c.verified?'Verified handshake':'Enabled · awaiting handshake'}{c.lastRequest?' · Last request '+new Date(c.lastRequest).toLocaleTimeString():''}</p></div><button className="button" onClick={()=>void change('/bridge/revoke',{id:c.id})}>Revoke</button></div>)}
    <details className="evidence-fold"><summary>Client setup</summary><p className="muted">Set the token environment variable privately, then configure the client with the appropriate template.</p><pre>{`[mcp_servers.rounds]\nurl = "${url}"\nbearer_token_env_var = "ROUNDS_CODEX_TOKEN"`}</pre><pre>{JSON.stringify({mcpServers:{rounds:{type:'http',url,headers:{Authorization:'Bearer ${ROUNDS_CLAUDE_TOKEN}'}}}},null,2)}</pre></details>
    {status.requests.map(r=><div className="setting" key={r.clientId+r.id}><div><strong>{r.label} · {r.kind==='call'?'Call request':'Inbox sync request'}</strong><p className="muted">{r.state==='owner_ready'?'Open a practice and choose Record call. The microphone remains off.':r.state.replaceAll('_',' ')}</p></div>{r.state==='awaiting_owner'&&<div className="actions"><button className="button" onClick={()=>void change('/bridge/decision',{clientId:r.clientId,requestId:r.id,approve:true})}>Approve</button><button className="button quiet" onClick={()=>void change('/bridge/decision',{clientId:r.clientId,requestId:r.id,approve:false})}>Decline</button></div>}</div>)}
    {error&&<p className="form-error" role="alert">{error}</p>}
  </div></>
}
type Proposal={id:string;notes:string;outcome:string;actionText:string|null;reviewDate:string|null;evidence:{segmentId:number;quote:string}[]}
export function AgentReview({id,generation,apply,blocked}:{id:string;generation:string;apply:(proposal:Proposal)=>void;blocked:boolean}){
  const [clients,setClients]=useState<Client[]>([]),[proposals,setProposals]=useState<Proposal[]>([]),[client,setClient]=useState(''),[preview,setPreview]=useState<{revision:number;segments:{segmentId:number;text:string}[]}>(),[grant,setGrant]=useState(''),[error,setError]=useState('')
  async function refresh(){try{const [s,p]=await Promise.all([api<Status>('/bridge'),api<Proposal[]>('/captures/'+id+'/proposals')]);setClients(s.clients);setProposals(p)}catch(e){setError((e as Error).message)}}
  useEffect(()=>{if(blocked)return;void refresh();const timer=setInterval(refresh,4500);return()=>clearInterval(timer)},[id,generation,blocked])
  if(blocked||(!clients.length&&!proposals.length))return null
  return <details className="evidence-fold"><summary>Agent suggestions</summary>
    <label className="field">Share with<select value={client} onChange={e=>{setClient(e.target.value);setPreview(undefined);setGrant('')}}><option value="">Choose connection</option>{clients.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
    <button type="button" className="button" disabled={!client} onClick={async()=>{try{setPreview(await api('/captures/'+id+'/excerpt'));setGrant('')}catch(e){setError((e as Error).message)}}}>Preview filtered excerpt</button>
    {preview&&<div className="transcript-box"><p className="muted">This preview is limited to 12,000 characters. Filtering may miss personal information. Verify this exact excerpt before sharing with the selected client. Its model may run remotely.</p>{preview.segments.map(s=><p key={s.segmentId}>{s.segmentId}. {s.text}</p>)}<button className="button" type="button" onClick={async()=>{try{const x=await api<{grantId:string}>('/bridge/grant',{method:'POST',generation,data:{captureId:id,clientId:client,revision:preview.revision,consent:true}});setGrant(x.grantId)}catch(e){setError((e as Error).message)}}}>Share for five minutes</button>{grant&&<><label className="field">Grant ID<input readOnly value={grant}/></label><button type="button" className="button quiet" onClick={async()=>{try{await api('/bridge/revoke-grant',{method:'POST',generation,data:{id:grant}});setGrant('')}catch(e){setError((e as Error).message)}}}>Revoke access</button></>}</div>}
    {proposals.map(p=><div className="transcript-box" key={p.id}><p>{p.notes}</p><p className="muted">{p.outcome}{p.actionText?' · '+p.actionText:''}</p>{p.evidence.map((e,i)=><blockquote key={i}>{e.quote}</blockquote>)}<button type="button" className="button" onClick={()=>apply(p)}>Apply suggestion</button></div>)}{error&&<p role="alert">{error}</p>}
  </details>
}

