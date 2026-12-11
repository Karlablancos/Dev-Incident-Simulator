import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // host: true escucha en 127.0.0.1 y en la red local (útil en Windows y para jugar desde el celular)
  server: { host: true, port: 5173, open: true },
  preview: { host: true, port: 4173 },
})
