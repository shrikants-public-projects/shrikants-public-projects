export const isDemo = import.meta.env.MODE === 'demo'
let ownerSession:Promise<unknown>|undefined
export function pairBrowser() {
  if (isDemo) return Promise.resolve({ ready: true })
  return ownerSession??=(fetch('/api/owner/session',{method:'POST',headers:{'X-Rounds-Owner':'1'}}).then(r=>{if(!r.ok)throw new Error('Local browser session unavailable.');return r.json()}).catch(e=>{ownerSession=undefined;throw e}))
}
export async function api<T>(path: string, options: {
  method?: string; data?: object; generation?: string; signal?: AbortSignal
} = {}): Promise<T> {
  if (isDemo) return (await import('./demo')).demoApi(path, options) as Promise<T>
  await pairBrowser()
  const response = await fetch('/api' + path, {
    method: options.method ?? 'GET',
    signal: options.signal,
    headers: options.data ? { 'Content-Type': 'application/json', 'X-Rounds-Generation': options.generation ?? '' } : {},
    body: options.data ? JSON.stringify(options.data) : undefined,
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'The local request failed. Try again.')
  return result
}

