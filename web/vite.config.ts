import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { serviceWorker } from './sw';

export default defineConfig({
  // The app, and the public About page (FR-33) at /about/.
  build: { rolldownOptions: { input: { index: 'index.html', about: 'about/index.html' } } },
  plugins: [react(), serviceWorker()],
  test: { environment: 'happy-dom', setupFiles: ['./test/setup.ts'], include: ['test/**/*.test.{ts,tsx}'] },
});
