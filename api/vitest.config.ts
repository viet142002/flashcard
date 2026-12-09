import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [cloudflareTest({
      wrangler: { configPath: './wrangler.test.jsonc' },
      miniflare: { bindings: { TEST_MIGRATIONS: migrations, SESSION_SECRET: 'test-secret', ALLOWED_EMAILS: '', GOOGLE_CLIENT_IDS: 'web-client,ext-client', ALLOWED_ORIGINS: '' } },
    })],
    test: { setupFiles: ['./test/setup.ts'] },
  };
});
