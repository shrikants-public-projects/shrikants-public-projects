import { defineConfig } from 'vite'
export default defineConfig({
  server: { host: 'localhost', port: 5173, strictPort: true, proxy: { '/api/audio/v1': {target:'ws://localhost:3001',ws:true}, '/api': 'http://localhost:3001' } },
  oxc: { jsx: { runtime: 'automatic' } },
})
