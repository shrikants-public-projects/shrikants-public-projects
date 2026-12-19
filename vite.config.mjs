import { defineConfig } from 'vite'
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  plugins: [{ name: 'rounds-demo-seed', resolveId(id) { if (id === 'virtual:rounds-demo-seed') return '\0' + id }, async load(id) {
    if (id !== '\0virtual:rounds-demo-seed') return
    if (mode !== 'demo') return 'export default null'
    const { openDatabase } = await import('./server/db.mjs')
    const { installFixtures } = await import('./server/insights.mjs')
    const { snapshot } = await import('./server/crm.mjs')
    const db = openDatabase(':memory:')
    try { installFixtures(db); return 'export default ' + JSON.stringify({ ...snapshot(db), liveEnabled: false }) }
    finally { db.close() }
  }}],
  server: { host: 'localhost', port: 5173, strictPort: true, proxy: { '/api/audio/v1': {target:'ws://localhost:3001',ws:true}, '/api': 'http://localhost:3001' } },
  oxc: { jsx: { runtime: 'automatic' } },
}))
