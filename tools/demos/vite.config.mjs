import { fileURLToPath } from 'node:url'
import path from 'node:path'
import react from '@vitejs/plugin-react'

const here = path.dirname(fileURLToPath(import.meta.url))

export default {
  root: here,
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5199, strictPort: true },
  logLevel: 'warn',
}
