import { spawn } from 'node:child_process'
const processes = [
  spawn(process.execPath, ['--env-file-if-exists=.env', 'server/index.mjs', '--dev'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { stdio: 'inherit' }),
]
function stop(code) {
  for (const child of processes) child.kill()
  process.exitCode = code
}
for (const child of processes) child.on('exit', code => stop(process.exitCode ?? code ?? 0))
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
