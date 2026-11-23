import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { portfolioServer } from './portfolio/server.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    // portfolioServer only runs with `npm run dev`: it edits the portfolio
    // folder on this computer (see portfolio/server.js).
    plugins: [react(), portfolioServer(env, process.cwd())],
    build: { sourcemap: false },
  };
});
