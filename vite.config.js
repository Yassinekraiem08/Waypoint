import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import mapHandler from './api/map.js'
function register(server) {
  server.middlewares.use('/api/map', mapHandler)
}
export default defineConfig({
  plugins: [
    react(),
    { name: 'local-map-api', configureServer: register, configurePreviewServer: register },
  ],
})
