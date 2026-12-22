import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = 'http://localhost:5000';

// Development only: the browser talks to Vite, and Vite passes these paths to the backend.
// The browser sees one origin, so CORS is not involved.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/auth': backend,
      '/rooms': backend,
      '/uploads': backend,
      '/socket.io': { target: backend, ws: true },
    },
  },
});
