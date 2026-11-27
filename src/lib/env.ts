import 'server-only';
import { createHmac } from 'node:crypto';

function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getDatabaseUrl(): string {
  return readRequiredEnv('DATABASE_URL');
}

export function getTmdbApiKey(): string {
  return readRequiredEnv('TMDB_API_KEY');
}

export function getAppPin(): string {
  return readRequiredEnv('APP_PIN');
}

export function getSessionSecret(): string {
  const explicitSecret = process.env.SESSION_SECRET?.trim();
  if (explicitSecret) {
    return explicitSecret;
  }

  const appPin = getAppPin();
  return createHmac('sha256', 'cinemateca:session-key:v1')
    .update(appPin)
    .digest('hex');
}

export function getAiCuratorModel(): string {
  return process.env.AI_CURATOR_MODEL?.trim() || 'google/gemini-2.5-flash';
}

export function getAiCuratorFallbackModel(): string {
  return process.env.AI_CURATOR_FALLBACK_MODEL?.trim() || 'openai/gpt-5.4-mini';
}
