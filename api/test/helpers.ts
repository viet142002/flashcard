import { env as raw } from 'cloudflare:workers';
import type { Env } from '../src/types';

export const env = raw as unknown as Env & { TEST_MIGRATIONS: Parameters<typeof import('cloudflare:test').applyD1Migrations>[1] };
