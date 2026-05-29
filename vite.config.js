import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Wenn die App '/api-claude' aufruft, leitet Vite das an Anthropic weiter
      '/api-claude': {
        target: 'https://api.anthropic.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-claude/, ''),
      },
    },
  },
})