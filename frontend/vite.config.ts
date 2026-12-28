import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Listen on IPv4; otherwise Node may bind only to ::1 and http://localhost is refused.
    host: '127.0.0.1',
    port: 5173,
    // Forward API calls to Django during development (no CORS needed).
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
