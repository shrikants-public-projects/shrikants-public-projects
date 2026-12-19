import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

export type Preferences = {
  theme: 'system' | 'light' | 'dark'; sounds: boolean; volume: number;
  voice: boolean; language: string; remoteSpeech: boolean; scenery: boolean
}
const key = 'rounds.preferences.v1'
const defaults: Preferences = { theme: 'system', sounds: false, volume: 25, voice: false, language: 'en-IN', remoteSpeech: false, scenery:true }
function read(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}')
    return {
      theme: ['system', 'light', 'dark'].includes(value.theme) ? value.theme : defaults.theme,
      sounds: value.sounds === true, volume: Number.isFinite(value.volume) ? Math.min(100, Math.max(0, value.volume)) : 25,
      voice: value.voice === true, language: value.language === 'en-US' ? 'en-US' : 'en-IN', remoteSpeech: value.remoteSpeech === true, scenery:value.scenery!==false,
    }
  } catch { return defaults }
}
const system = matchMedia('(prefers-color-scheme: dark)')
export const resolveTheme = (theme: Preferences['theme']) => theme === 'system' ? (system.matches ? 'dark' : 'light') : theme
function paint(theme: Preferences['theme']) {
  const mode = resolveTheme(theme)
  document.documentElement.dataset.theme = mode
  document.documentElement.style.colorScheme = mode
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#101216' : '#f0f1f3')
}
let preferences = read()
let sequence = 0
let transition: any
const listeners = new Set<(value: Preferences) => void>()
const sceneLoads=new Map<string,Promise<void>>()
function warmScene(mode:'light'|'dark'){
  const cached=sceneLoads.get(mode);if(cached)return cached
  const img=new Image();img.src=import.meta.env.BASE_URL+'scenes/valley-'+(mode==='dark'?'night':'day')+'.webp'
  const load=img.decode().catch(()=>{});sceneLoads.set(mode,load);return load
}
function publish(next: Preferences, persist: boolean) {
  preferences = next
  document.documentElement.dataset.scenery=next.scenery?'on':'off'
  if (persist) try { localStorage.setItem(key, JSON.stringify(next)) } catch {}
  for (const listener of listeners) listener(next)
  paint(next.theme)
}
function cancelTransition() {
  sequence++
  transition?.skipTransition()
  transition = undefined
}
system.addEventListener('change', () => { if (preferences.theme === 'system') { cancelTransition(); paint('system'); for (const listener of listeners) listener({ ...preferences }) } })
window.addEventListener('storage', e => { if (e.key === key || e.key === null) { cancelTransition(); publish(read(), false) } })
export function updatePreferences(change: Partial<Preferences>) { publish({ ...preferences, ...change }, true) }
export function currentPreferences() { return preferences }
export function usePreferences() {
  const [value, setValue] = useState(preferences)
  useEffect(() => { listeners.add(setValue); return () => { listeners.delete(setValue) } }, [])
  return value
}
export async function setTheme(theme: Preferences['theme'], origin?: HTMLElement) {
  cancelTransition()
  const id = sequence
  const next = { ...preferences, theme }
  const changed = document.documentElement.dataset.theme !== resolveTheme(theme)
  // Record the intended preference synchronously, including during repeated clicks.
  preferences = next
  try { localStorage.setItem(key, JSON.stringify(next)) } catch {}
  // Update the control immediately; keep the old scenery/text together until
  // the transition callback paints the complete next theme.
  flushSync(()=>{for(const listener of listeners)listener(next)})
  let committed=false
  const commit = () => { if (id === sequence && !committed) {committed=true;flushSync(() => publish(preferences, false))} }
  const doc = document as Document & { startViewTransition?: (callback: () => void) => any }
  if (!changed || !origin || !doc.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    commit()
    return
  }
  const rect = origin.getBoundingClientRect()
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2
  if(preferences.scenery)await Promise.race([warmScene(resolveTheme(theme)),new Promise<void>(resolve=>setTimeout(resolve,150))])
  if(id!==sequence)return
  try {
    const current = doc.startViewTransition(commit)
    transition = current
    await current.ready
    if (id !== sequence) return
    document.documentElement.animate({ clipPath: ['circle(0px at '+x+'px '+y+'px)', 'circle('+radius+'px at '+x+'px '+y+'px)'] },
      { duration: 820, easing: 'cubic-bezier(.33,0,.22,1)', pseudoElement: '::view-transition-new(root)' } as KeyframeAnimationOptions)
    await current.finished
  } catch { commit() }
  finally { if (id === sequence) transition = undefined }
}
paint(preferences.theme)
document.documentElement.dataset.scenery=preferences.scenery?'on':'off'
if(preferences.scenery){
  const initial=resolveTheme(preferences.theme)
  void warmScene(initial)
  const idle=()=>{if(!(navigator as any).connection?.saveData&&preferences.scenery)void warmScene(initial==='dark'?'light':'dark')}
  if('requestIdleCallback' in window)window.requestIdleCallback(idle,{timeout:3000});else setTimeout(idle,1200)
}

