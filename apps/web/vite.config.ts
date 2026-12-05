import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API is reached through this proxy, so the browser sees one origin and the session cookie stays first-party.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    strictPort: true,
    // Overridden by the end-to-end run, which starts its own API on another port.
    proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3100' },
  },
});
