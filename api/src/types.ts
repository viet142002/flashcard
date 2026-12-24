export interface Env {
  DB: D1Database;
  AI: Ai;
  SESSION_SECRET: string;
  ALLOWED_EMAILS: string;
  ADMIN_EMAILS?: string;
  INGEST_KEY?: string;
  ARTICLE_DAYS?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  GOOGLE_CLIENT_IDS: string;
  ALLOWED_ORIGINS: string;
  RATE_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
}

export interface Deps {
  verifyGoogle(idToken: string, env: Env): Promise<{ sub: string; email: string } | null>;
  runModel(env: Env, messages: { role: string; content: string }[], signal: AbortSignal): Promise<string>;
  now(): number;
  aiTimeoutMs?: number; // tests only; production uses 5000
  uuid(): string;
}

export type SyncTable = 'decks' | 'cards' | 'review_states' | 'review_logs';
export interface SyncItem { table: SyncTable; row: Record<string, unknown> }
