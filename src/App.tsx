import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, LayoutList, Building2, Settings2, Sun, Moon } from 'lucide-react'
import { Today, animateDeparture, updateUrgentArrivals } from './Today'
import { matchingPractices, Practices } from './Practices'
import { PracticeDetail } from './PracticeDetail'
import { DateSheet, DraftSheet, LogSheet, RefreshSheet, SnoozeSheet } from './Sheets'
import { formatDate } from './format'
import { api, pairBrowser, isDemo } from './api'
import { addDays } from '../shared/domain.mjs'
import type { Draft, Practice, Snapshot } from './types'
import { Settings } from './Settings'
import { currentPreferences, resolveTheme, setTheme, usePreferences } from './preferences'
import { playCue, unlockAudio } from './sound'
import { CallCapture } from './CallCapture'

type SheetName = 'date' | 'draft' | 'log' | 'update' | 'refresh' | 'snooze'
type Notice = { message: string; undo?: () => void }
function readRoute() {
  const params = new URLSearchParams(window.location.search)
  const view = params.get('view')
  return { view: view === 'practices' || view === 'settings' ? view : 'today', id: params.get('practice') ?? undefined }
}
const actionPath = (practice: Practice) => '/practices/' + practice.id + '/actions/' + encodeURIComponent(practice.action!.key)
const mobile = () => window.matchMedia('(max-width: 900px)').matches

export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [route, setRoute] = useState(readRoute)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'customer' | 'prospect'>('all')
  const [sheet, setSheet] = useState<SheetName>()
  const [initialDraft, setInitialDraft] = useState<Draft>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const prefs = usePreferences()
  const [focusReview,setFocusReview]=useState(false)
  const [call,setCall]=useState<{practice:Practice;generation:string}>()
  const snapshotRef=useRef<Snapshot|undefined>(undefined)
  snapshotRef.current=snapshot
  const pending = useRef(false)
  const listPosition = useRef<{ scroll: number; trigger?: HTMLElement }>({ scroll: 0 })
  const destinations=useRef<Record<string,number>>({})
  useEffect(()=>{if(call&&snapshot&&call.generation!==snapshot.generation)setCall(undefined)},[snapshot?.generation,call])

  useEffect(() => {
    const controller = new AbortController()
    api<Snapshot>('/snapshot', { signal: controller.signal }).then(setSnapshot).catch(error => {
      if (error.name !== 'AbortError') setError(error.message)
    })
    const onPop = () => { setRoute(readRoute()); setSheet(undefined); setError('') }
    window.addEventListener('popstate', onPop)
    return () => { controller.abort(); window.removeEventListener('popstate', onPop) }
  }, [])
  useEffect(()=>{
    if (isDemo) return
    const controller=new AbortController()
    let events:EventSource|undefined,queued:ReturnType<typeof setTimeout>|undefined
    const refresh=async()=>{
      if(pending.current||sheet||document.hidden||document.querySelector('dialog[open]'))return
      const baseline=snapshotRef.current
      try {
        const next=await api<Snapshot>('/snapshot',{signal:controller.signal})
        if(!controller.signal.aborted&&!pending.current&&snapshotRef.current===baseline&&!document.querySelector('dialog[open]')) setSnapshot(next)
      }catch{}
    }
    const timer=setInterval(refresh,10000)
    void pairBrowser().then(()=>{
      if(controller.signal.aborted)return
      events=new EventSource('/api/events');events.addEventListener('change',()=>{clearTimeout(queued);queued=setTimeout(refresh,150)})
    }).catch(()=>{})
    return ()=>{controller.abort();clearInterval(timer);clearTimeout(queued);events?.close()}
  },[sheet])

  useLayoutEffect(() => {
    if (!mobile()) return
    if (route.id) {
      window.scrollTo(0, 0)
      document.getElementById('practice-heading')?.focus({ preventScroll: true })
    } else {
      window.scrollTo(0, listPosition.current.scroll)
      listPosition.current.trigger?.focus({ preventScroll: true })
    }
  }, [route.id, Boolean(snapshot)])

  useEffect(() => {
    if (!notice || notice.undo) return
    const timer = window.setTimeout(() => setNotice(undefined), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  function navigate(view: string, id?: string, replace = false, fromList = false) {
    const params = new URLSearchParams({ view })
    if (id) params.set('practice', id)
    if (replace) history.replaceState(id ? history.state : null, '', '?' + params)
    else history.pushState(fromList ? { roundsFromList: true } : null, '', '?' + params)
    setRoute(readRoute())
  }
  function tab(view:string) {
    if(pending.current||route.view===view)return
    const panel=document.querySelector<HTMLElement>(route.view==='settings'?'.settings-panel':'.list-panel')
    if(!mobile()||!route.id)destinations.current[route.view]=mobile()?window.scrollY:panel?.scrollTop??0
    playCue('tab');setFocusReview(false);navigate(view)
  }
  useLayoutEffect(()=>{
    const position=destinations.current[route.view]??0
    if(mobile()){listPosition.current={scroll:position};if(!route.id)window.scrollTo(0,position)}
    else {const panel=document.querySelector<HTMLElement>(route.view==='settings'?'.settings-panel':'.list-panel');if(panel)panel.scrollTop=position}
  },[route.view])
  function select(id: string) {
    if (pending.current || route.id === id) return
    if(snapshot?.practices.find(p=>p.id===id)?.action?.group==='urgent' && (mobile()||active?.id!==id))playCue('open')
    if (mobile() && !route.id) listPosition.current = { scroll: window.scrollY, trigger: document.activeElement as HTMLElement }
    navigate(route.view, id, false, !route.id)
  }
  function back() {
    if (history.state?.roundsFromList) history.back()
    else navigate(route.view, undefined, true)
  }
  function show(name: SheetName) { setError(''); setSheet(name) }
  function close() {
    if (!pending.current) { setSheet(undefined); setError('') }
  }

  async function run<T>(operation: () => Promise<T>, success: (result: T) => void = () => {}) {
    if (pending.current) return false
    unlockAudio()
    pending.current = true
    setBusy(true)
    setError('')
    try { success(await operation()); return true }
    catch (error) { setError(error instanceof Error ? error.message : 'The local request failed.'); return false }
    finally { pending.current = false; setBusy(false) }
  }
  const send = <T,>(path: string, data: object, method = 'POST') =>
    api<T>(path, { data, method, generation: snapshot?.generation })
  const practices = snapshot?.practices ?? []
  useEffect(()=>{if(snapshot)updateUrgentArrivals(snapshot.practices)},[snapshot])
  const today = route.view === 'today'
  const results = today ? practices : matchingPractices(practices, search, filter)
  const active = results.find(p => p.id === route.id) ?? results[0]

  function update(path: string, data: object, message: string) {
    return run(() => send<Snapshot>(path, data), result => {
      setSnapshot(result)
      setSheet(undefined)
      if(path==='/interactions')playCue('settle')
      if (path === '/reset') {
        setSearch('')
        setFilter('all')
        navigate('today', undefined, true)
      }
      setNotice({ message })
    })
  }
  function move(practice: Practice, status: string | null, until: string | null = null, message?: string) {
    const path = actionPath(practice) + '/state'
    const generation = snapshot?.generation
    const undo = () => run(() => api<Snapshot>(path, {
      data: { status: null, until: null }, method: 'PUT', generation,
    }), result => {
      setSnapshot(result); setNotice({ message: 'Follow-up restored.' }); navigate(route.view, practice.id, true)
    })
    return run(() => send<Snapshot>(path, { status, until }, 'PUT'), result => {
      if(status==='done'||status==='snoozed')animateDeparture(practice.action!.key)
      setSnapshot(result); setSheet(undefined)
      if(status==='done'||status==='snoozed')playCue('settle')
      if (status && today) {
        const next = result.practices.find(p => p.action?.group === 'urgent' || p.action?.group === 'follow')
        navigate('today', next?.id ?? (mobile() ? undefined : practice.id), true)
      }
      setNotice({ message: message ?? 'Follow-up restored.', undo: status ? undo : undefined })
    })
  }
  function startDraft(practice: Practice) {
    const location = window.location.search
    return run(() => api<Draft>(actionPath(practice) + '/draft'), draft => {
      if (window.location.search !== location) return
      setInitialDraft(draft)
      show('draft')
    })
  }
  async function regenerate(practice: Practice) {
    let draft: Draft | undefined
    await run(() => send<Draft>(actionPath(practice) + '/regenerate', { consent: true }), next => { draft = next })
    return draft
  }

  return <div className="frame">
    <header className="topbar">
      <a className="brand" href="?view=today" onClick={e => { e.preventDefault(); tab('today') }}><span className="brand-mark" aria-hidden="true" />Rounds</a>
      <nav className="topnav" aria-label="Primary" style={{'--tab-index': ['today','practices','settings'].indexOf(route.view)} as React.CSSProperties}>
        <span className="nav-thumb" aria-hidden="true"/>
        <a href="?view=today" aria-current={today ? 'page' : undefined} onClick={e => { e.preventDefault(); tab('today') }}><LayoutList size={18} />Today</a>
        <a href="?view=practices" aria-current={route.view==='practices' ? 'page' : undefined} onClick={e => { e.preventDefault(); tab('practices') }}><Building2 size={18} />Practices</a>
        <a href="?view=settings" aria-current={route.view==='settings' ? 'page' : undefined} onClick={e => { e.preventDefault(); tab('settings') }}><Settings2 size={18} />Settings</a>
      </nav>
      <div className="top-controls">
      <button className="date-trigger" disabled={!snapshot || busy} onClick={() => show('date')}><CalendarDays size={17} />
        <span>Demo date{snapshot ? ' · ' + formatDate(snapshot.day, true) : ''}</span><ChevronDown size={14} /></button>
      <button className="theme-button" aria-label={'Switch to '+(resolveTheme(prefs.theme)==='dark'?'light':'dark')+' mode'} onClick={e=>{playCue('tab');void setTheme(resolveTheme(currentPreferences().theme)==='dark'?'light':'dark',e.currentTarget)}}>{resolveTheme(prefs.theme)==='dark'?<Sun size={20}/>:<Moon size={20}/>}</button>
      </div>
    </header>
    {isDemo && <p className="demo-strip">Interactive demo · Synthetic data only · Changes reset on reload · <a href="https://github.com/shrikants-public-projects/shrikants-public-projects">Full local app ↗</a></p>}
    <main className={'workspace' + (route.id ? ' show-detail' : '') + (route.view==='settings'?' settings-workspace':'')}>
      {route.view==='settings' && snapshot ? <Settings prefs={prefs} snapshot={snapshot} onSnapshot={setSnapshot} notify={message=>setNotice({message})} onSaved={()=>playCue('settle')} focusReview={focusReview}/> : <>
      <section className="panel list-panel" aria-label="Practice list">
        {!snapshot ? <div className="empty">{error ? <>
          <p role="alert">{error}</p><button className="button" onClick={() => window.location.reload()}>Retry</button>
        </> : <p role="status">Loading practices…</p>}</div> :
          today ? <Today practices={practices} selected={active?.id} select={select} pendingImports={snapshot.pendingImports} review={()=>{tab('settings');setFocusReview(true)}}/> :
          <Practices count={practices.length} results={results} selected={active?.id} select={select}
            search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} />}
      </section>
      <section className="panel detail-panel" key={active?.id} aria-label="Practice details">
        {error && !sheet && snapshot && <p className="notice" role="alert">{error}</p>}
        {active && <PracticeDetail practice={active} back={back} log={() => call?setNotice({message:'Close the call capture panel before dictating or logging a note.'}):show('log')} logUpdate={() => call?setNotice({message:'Close the call capture panel before logging an update.'}):show('update')} record={()=>snapshot&&!call&&setCall({practice:active,generation:snapshot.generation})}
            saveImage={image=>run(()=>send<Snapshot>('/practices/'+active.id+'/image',{image}),result=>{setSnapshot(result);setNotice({message:image?'Business photo saved.':'Business photo removed.'});playCue('settle')})}
            draft={() => startDraft(active)} snooze={() => show('snooze')}
          done={() => move(active, 'done', null, 'Marked done.')} reopen={() => move(active, null)}
          dismiss={() => move(active, 'dismissed', null, 'Recommendation dismissed.')}
          refresh={() => show('refresh')} busy={busy} liveEnabled={snapshot?.liveEnabled ?? false} />}
        {snapshot && !active && <div className="empty"><p>Select a practice to see its history.</p>
          {route.id && <button className="button" onClick={back}>Back to practices</button>}</div>}
      </section>
      </>}
    </main>
    {call&&snapshot?.generation===call.generation&&<CallCapture practice={call.practice} generation={call.generation} close={()=>setCall(undefined)} done={()=>{setNotice({message:'Call ready to review.'});void api<Snapshot>('/snapshot').then(setSnapshot);tab('settings');setFocusReview(true)}}/>}
    {notice && <div className="confirmation" role="status"><span>{notice.message}</span>
      {notice.undo && <button disabled={busy} onClick={notice.undo}>Undo</button>}
      <button aria-label="Dismiss message" onClick={() => setNotice(undefined)}>×</button></div>}
    {snapshot && sheet === 'date' && <DateSheet day={snapshot.day} busy={busy} error={error} close={close}
      submit={day => update('/date', { day }, 'Demo date updated.')}
      reset={() => update('/reset', { confirm: true }, 'Demo reset.')} />}
    {snapshot && active && (sheet === 'log' || sheet === 'update') && <LogSheet key={active.id} practice={active} internal={sheet === 'update'}
      day={snapshot.day} busy={busy} error={error} close={close}
      prefs={prefs} generation={snapshot.generation} liveEnabled={snapshot.liveEnabled}
      submit={data => update('/interactions', data, 'Interaction logged.')} />}
    {snapshot && active?.action && sheet === 'snooze' && <SnoozeSheet day={snapshot.day} tomorrow={addDays(snapshot.day, 1)}
      nextWeek={addDays(snapshot.day, 7)} busy={busy} error={error} close={close}
      submit={until => move(active, 'snoozed', until, 'Reminder set for ' + formatDate(until) + '.')} />}
    {active?.action && initialDraft && sheet === 'draft' && <DraftSheet practice={active} initial={initialDraft} busy={busy} error={error} close={close}
      liveEnabled={snapshot?.liveEnabled ?? false} regenerate={() => regenerate(active)} save={draft =>
        run(() => send<Snapshot>(actionPath(active) + '/draft', draft, 'PUT'), setSnapshot)
      } />}
    {active && sheet === 'refresh' && <RefreshSheet busy={busy} error={error} close={close}
      submit={() => update('/practices/' + active.id + '/refresh', { consent: true }, 'AI insight refreshed.')} />}
  </div>
}

