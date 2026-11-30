import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { pickHostIp } from './hostip';

// .env lives at the repo root. This path works from both src/ (dev) and dist/ (prod).
const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
try {
  process.loadEnvFile(envPath);
} catch {
  // No .env: fall back to defaults below.
}

const ConfigSchema = z.object({
  PORT: z.coerce.number().int().default(8080),
  /** Address phones use to reach this machine (join QR). Empty = detect automatically. */
  HOST_IP: z.string().trim().default(''),
  ADMIN_PIN: z.string().default('1234'),
  JWT_SECRET: z.string().default('dev-secret-change-me'),
  WIFI_SSID: z.string().default('GameZone'),
  WIFI_PASSWORD: z.string().default(''),
  ROUND_SECONDS: z.coerce.number().int().default(60),
  LOBBY_COUNTDOWN_SECONDS: z.coerce.number().int().default(15),
  MIN_PLAYERS: z.coerce.number().int().default(2),
  MAX_PLAYERS: z.coerce.number().int().min(1).max(4).default(4),
  LOG_LEVEL: z.string().default('info'),
  /** SQLite file for results + leaderboard */
  DB_PATH: z.string().default(fileURLToPath(new URL('../../data/kiosk.db', import.meta.url))),
});

const parsed = ConfigSchema.parse(process.env);

/** Where HOST_IP came from, for the startup log. */
export const hostIpSource = parsed.HOST_IP
  ? 'set in .env'
  : (() => {
      const c = pickHostIp();
      parsed.HOST_IP = c.ip;
      return `detected: ${c.reason}${c.iface ? ` on "${c.iface}"` : ''}`;
    })();

export const config = parsed;
export type Config = typeof config;

/** Built frontends live in server/public/{display,play,admin}. */
export const publicDir = fileURLToPath(new URL('../public', import.meta.url));
