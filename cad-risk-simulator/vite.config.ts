import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

<<<<<<< HEAD
// All /api requests (portal, reports, vitals, ML models and the Groq AI
// explanations) are served by the Express backend in server/index.js.
// `npm run dev` starts both; Vite forwards /api to port 5050.
const API_PORT = process.env.PORT || '5050';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': `http://localhost:${API_PORT}`,
    },
  },
  preview: {
    proxy: {
      '/api': `http://localhost:${API_PORT}`,
    },
  },
=======
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
>>>>>>> origin/main
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
<<<<<<< HEAD
});
=======
})
>>>>>>> origin/main
