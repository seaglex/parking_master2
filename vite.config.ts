import { cpSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

function copyAssets(): Plugin {
  return {
    name: 'copy-game-assets',
    closeBundle() {
      cpSync('assets', 'dist/assets', { recursive: true });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [copyAssets()],
  server: { host: '127.0.0.1', port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
