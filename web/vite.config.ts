import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { serviceWorker } from './sw';

export default defineConfig({
  plugins: [react(), serviceWorker()],
  test: { environment: 'happy-dom', setupFiles: ['./test/setup.ts'], include: ['test/**/*.test.{ts,tsx}'] },
});
