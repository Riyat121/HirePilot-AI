import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const config = loadEnv(mode, import.meta.dirname, ['VITE_', 'DEV_'])
  const api = config.VITE_API_URL?.trim().replace(/\/+$/, '')
  if (api && (URL.parse(api)?.origin !== api || (mode === 'production' && !api.startsWith('https://')))) {
    throw new Error('VITE_API_URL must be a bare API origin using HTTPS in production')
  }
  if (process.env.VERCEL && !api) throw new Error('Set VITE_API_URL on Vercel')
  return {
    server: { fs: { allow: ['.', '../shared'] }, proxy: { '/api': config.DEV_API_TARGET || 'http://localhost:5000' } },
    plugins: [react(), tailwindcss()],
  }
})
