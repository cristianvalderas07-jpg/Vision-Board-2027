import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' lets the same build run on Vercel or from any sub-path
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE ?? '/',
})
