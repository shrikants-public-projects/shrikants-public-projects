import { currentPreferences } from './preferences'
type Cue = 'tab' | 'open' | 'settle'
let context: AudioContext | undefined
let last = -Infinity
let listening = false
const playing = new Set<AudioScheduledSourceNode>()
export function silence() {
  for (const source of playing) try { source.stop() } catch {}
  playing.clear()
}
export function setListening(value: boolean) { listening = value; if (value) silence() }
export function unlockAudio() {
  if (!currentPreferences().sounds || listening) return
  try { context ??= new AudioContext(); void context.resume().catch(() => {}) } catch {}
}
export function playCue(cue: Cue, preview = false) {
  const prefs = currentPreferences()
  if ((!prefs.sounds && !preview) || listening || document.hidden || !document.hasFocus() || !prefs.volume || performance.now() - last < 100) return
  try {
    context ??= new AudioContext()
    void context.resume().catch(() => {})
    if (context.state === 'closed') return
    last = performance.now()
    // Short, original, dry transients. No network or external audio permission.
    const [start, end, duration] = { tab:[730,390,.048], open:[460,210,.074], settle:[640,325,.128] }[cue]
    const oscillator = context.createOscillator(), gain = context.createGain()
    const time = context.currentTime
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(start,time)
    oscillator.frequency.exponentialRampToValueAtTime(end,time+duration)
    gain.gain.setValueAtTime(0,time)
    gain.gain.linearRampToValueAtTime(prefs.volume * .0014,time+.003)
    gain.gain.exponentialRampToValueAtTime(.00001,time+duration)
    oscillator.connect(gain).connect(context.destination)
    playing.add(oscillator)
    oscillator.onended = () => { playing.delete(oscillator); oscillator.disconnect(); gain.disconnect() }
    oscillator.start(time)
    oscillator.stop(time+duration)
  } catch { /* Audio must never interrupt work. */ }
}
window.addEventListener('storage', () => { if (!currentPreferences().sounds) silence() })
document.addEventListener('visibilitychange', () => { if (document.hidden) silence() })
