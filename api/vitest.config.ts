import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [cloudflareTest({
      wrangler: { configPath: './wrangler.test.jsonc' },
      miniflare: { bindings: { TEST_MIGRATIONS: migrations, SESSION_SECRET: 'test-secret', INGEST_KEY: 'k', ALLOWED_EMAILS: 'u1@x.com,u2@x.com,u-a@x.com,u-b@x.com,l@x.com', GOOGLE_CLIENT_IDS: 'web-client,ext-client', ALLOWED_ORIGINS: '' } },
    })],
    test: { setupFiles: ['./test/setup.ts'] },
  };
});
