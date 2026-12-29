import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative paths let the built site run from any folder on any static host.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
});
