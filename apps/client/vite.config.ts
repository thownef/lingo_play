import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('../../', import.meta.url));

const apiPort = (mode: string) => loadEnv(mode, rootDir, 'PORT').PORT || 3001;

const devServer = (mode: string) => ({
  port: 5173,
  strictPort: true,
  proxy: {
    '/api': {
      // The API listens on IPv4 only, and `localhost` may resolve to ::1.
      target: `http://127.0.0.1:${apiPort(mode)}`,
    },
  },
});

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // loadEnv() also applies NODE_ENV, which would put development React into
  // a build.
  server: command === 'serve' ? devServer(mode) : undefined,
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
}));
