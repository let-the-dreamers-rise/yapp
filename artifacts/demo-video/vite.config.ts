import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

const PORT = Number(process.env.PORT ?? 8082)
const BASE_PATH = process.env.BASE_PATH ?? '/demo-video/'

export default defineConfig({
  base: BASE_PATH,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: true,
    port: PORT,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: PORT,
    strictPort: true,
    allowedHosts: true,
  },
})
