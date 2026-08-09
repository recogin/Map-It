import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 프론트(5173)에서 /api/... 로 요청하면 백엔드(8000, FastAPI)로 자동 전달됨.
    // 이렇게 하면 CORS 설정 없이 개발할 수 있음 — Day 5에 백엔드가 생기면 바로 연결됨.
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
