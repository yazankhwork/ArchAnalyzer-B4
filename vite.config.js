import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base path: the built application works when served from any nested
// hosting path. Routing is hash-based, so no server rewrites are needed.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // The API accepts requests only from this address (CORS_ORIGINS).
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['tests/react/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/react/setup.ts'],
  },
});
