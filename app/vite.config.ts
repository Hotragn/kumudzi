import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// The built page may only run its own scripts and talk to Stellar.
const policy = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  'connect-src https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://friendbot.stellar.org',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
  ],
};

export default defineConfig({
  // Relative paths let the built site run from any folder on any static host.
  base: './',
  plugins: [react(), contentPolicy],
  build: { chunkSizeWarningLimit: 1500 },
});
