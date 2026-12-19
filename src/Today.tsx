import { ArrowUpRight, Check, ChevronDown, Clock } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import type { Practice } from './types'
import { formatDate } from './format'
import { PracticeAvatar } from './PracticeImage'

let seen = new Set<string>()
try { seen=new Set(JSON.parse(sessionStorage.getItem('rounds.urgent.seen') ?? '[]')) } catch {}
export function updateUrgentArrivals(practices:Practice[]) {
  const urgent=new Set(practices.filter(p=>p.action?.group==='urgent').map(p=>p.action!.key))
  for(const key of seen) if(!urgent.has(key)) seen.delete(key)
  try {sessionStorage.setItem('rounds.urgent.seen',JSON.stringify([...seen]))} catch {}
}
export function animateDeparture(key:string) {
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const node=[...document.querySelectorAll<HTMLElement>('[data-request-key]')].find(el=>el.dataset.requestKey===key && el.getBoundingClientRect().height>0)
  if(!node)return
  const rect=node.getBoundingClientRect(), ghost=node.cloneNode(true) as HTMLElement
  ghost.setAttribute('aria-hidden','true');ghost.setAttribute('inert','');ghost.removeAttribute('data-request-key')
  Object.assign(ghost.style,{position:'fixed',top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px',zIndex:'15',pointerEvents:'none',margin:'0'})
  document.body.append(ghost)
  const animation=ghost.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(6px)'}],{duration:140,easing:'ease-out'})
  animation.finished.catch(()=>{}).finally(()=>ghost.remove())
}
function UrgentSlip({ practice, active, select }: { practice: Practice; active: boolean; select: () => void }) {
  const action = practice.action!
  const ref = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (seen.has(action.key)) return
    seen.add(action.key)
    try {sessionStorage.setItem('rounds.urgent.seen',JSON.stringify([...seen]))} catch {}
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      ref.current?.animate([{ opacity: .65, transform: 'translateY(10px) scale(.982)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, delay: ref.current?.parentElement?.previousElementSibling ? 52 : 0, easing: 'cubic-bezier(.22,1,.36,1)' })
    }
  }, [action.key])
  const contact = practice.contacts.find(person => person.id === action.contactId)
  return <li><button ref={ref} data-request-key={action.key} className={'urgent-slip' + (action.kind === 'deadline' ? ' amber' : '')} aria-current={active ? 'true' : undefined} onClick={select}>
    <span className="slip-face">
      <span className="slip-top"><span className="slip-timing">{action.timingLabel ?? (action.deadline ? 'By ' + formatDate(action.deadline) : 'Time-sensitive')}</span>
      <span className="optical-disc" aria-hidden="true"/></span>
      <span className="slip-business">{practice.imageUrl&&<PracticeAvatar practice={practice}/>}<strong>{practice.name}</strong></span><span className="slip-action">{action.title}</span>
      <span className="slip-footer"><small>{contact?.name ?? 'Internal review'}</small><ArrowUpRight size={18} /></span>
    </span>
  </button></li>
}
function QueueRow({ practice, active, select }: { practice: Practice; active: boolean; select: () => void }) {
  const action = practice.action!
  const contact = practice.contacts.find(person => person.id === action.contactId)
  const date = action.snoozedUntil ?? action.deadline ?? action.reviewDate
  return <li><button type="button" data-request-key={action.key} className={'queue-row' + (active ? ' selected' : '')}
    aria-current={active ? 'true' : undefined} onClick={select}>
    <span className={'signal ' + action.group}>{action.group === 'completed' ? <Check size={13} /> : date && action.group === 'later' ? <Clock size={13} /> : <span />}</span>
    <span className="queue-copy">
      <strong>{practice.name}</strong>
      <span>{action.title}</span>
      {(contact || date) && <small>{[contact?.name, date && formatDate(date)].filter(Boolean).join(' · ')}</small>}
    </span>
    <ArrowUpRight size={16} className="row-arrow" />
  </button></li>
}

export function Today({ practices, selected, select, pendingImports = 0, review }: { practices: Practice[]; selected?: string; select: (id: string) => void; pendingImports?: number; review: () => void }) {
  const body=useRef<HTMLDivElement>(null)
  const positions=useRef(new Map<string,DOMRect>())
  const lastWidth=useRef(0)
  useLayoutEffect(()=>{
    const next=new Map<string,DOMRect>()
    const container=body.current?.getBoundingClientRect()
    if(!container)return
    for(const node of body.current?.querySelectorAll<HTMLElement>('[data-request-key]') ?? []) {
      const key=node.dataset.requestKey!, bounds=node.getBoundingClientRect(), old=positions.current.get(key)
      const rect=new DOMRect(bounds.left-container.left,bounds.top-container.top,bounds.width,bounds.height)
      if(!rect.height)continue
      next.set(key,rect)
      if(old && Math.abs(lastWidth.current-container.width)<1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const x=old.left-rect.left,y=old.top-rect.top
        const widen=node.classList.contains('urgent-slip')?Math.max(0,rect.width-old.width):0
        if((Math.abs(x)>1||Math.abs(y)>1||widen>1)&&Math.abs(y)<400){
          const from:Keyframe={transform:`translate(${x}px,${y}px)`},to:Keyframe={transform:'none'}
          if(widen>1){from.clipPath=`inset(0 ${widen}px 0 0 round 20px)`;to.clipPath='inset(0 0 0 0 round 20px)'}
          node.animate([from,to],{duration:240,easing:'cubic-bezier(.22,1,.36,1)'})
        }
      }
    }
    positions.current=next
    lastWidth.current=container.width
  },[practices])
  const groups = {
    urgent: practices.filter(p => p.action?.group === 'urgent'),
    follow: practices.filter(p => p.action?.group === 'follow'),
    later: practices.filter(p => p.action?.group === 'later'),
    completed: practices.filter(p => p.action?.group === 'completed'),
  }
  const count = groups.urgent.length + groups.follow.length
  const list = (group: keyof typeof groups) => <ul className="queue-list">{groups[group].map(practice =>
    <QueueRow key={practice.id} practice={practice} active={selected === practice.id} select={() => select(practice.id)} />)}</ul>
  return <>
    <header className="list-heading">
      <div><h1>Today</h1><p>{groups.urgent.length} time-sensitive · {groups.follow.length} follow-ups</p></div>
      {pendingImports > 0 && <button className="button review-link" onClick={review}>Review imports ({pendingImports})</button>}
    </header>
    <div className="queue-body" ref={body}>
      {!count && <div className="empty"><Check size={23} /><strong>All caught up</strong><p>Your next reminders are in Later.</p></div>}
      {groups.urgent.length > 0 && <section><h2>Needs attention</h2>
        <ul className="urgent-deck">{groups.urgent.slice(0,2).map(practice => <UrgentSlip key={practice.action!.key} practice={practice} active={selected === practice.id} select={() => select(practice.id)} />)}</ul>
        {groups.urgent.length > 2 && <ul className="queue-list">{groups.urgent.slice(2).map(practice => <QueueRow key={practice.id} practice={practice} active={selected === practice.id} select={() => select(practice.id)} />)}</ul>}
      </section>}
      {groups.follow.length > 0 && <section><h2>Follow up soon</h2>{list('follow')}</section>}
      {(['later', 'completed'] as const).map(group => <details className="queue-fold" key={group}>
        <summary><span>{group === 'later' ? 'Later' : 'Completed'}</span><small>{groups[group].length}</small><ChevronDown size={15} /></summary>
        {groups[group].length ? list(group) : <p className="muted">No items.</p>}
      </details>)}
    </div>
  </>
}
