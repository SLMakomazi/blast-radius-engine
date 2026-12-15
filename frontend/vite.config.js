import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // `npm run dev` forwards API calls to a locally running engine (override with API_PROXY_TARGET).
  server: { proxy: { '/api': process.env.API_PROXY_TARGET || 'http://localhost:8080' } },
  preview: { proxy: { '/api': process.env.API_PROXY_TARGET || 'http://localhost:8080' } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.spec.{js,jsx}'],
    restoreMocks: true,
    coverage: { provider: 'v8', include: ['src/**/*.{js,jsx}'], exclude: ['src/**/*.spec.*', 'src/**/*.test.js', 'src/test/**', 'src/main.jsx'] },
  },
});
