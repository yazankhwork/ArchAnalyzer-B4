import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Relative base path (D6): the built application works when served from any
// nested hosting path. Routing is hash-based, so no server rewrites are needed.
export default defineConfig({
  base: './',
  plugins: [tailwindcss()],
});
