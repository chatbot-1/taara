import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

export interface Config {
  port: number;
  production: boolean;
  publicWebUrl: string;
  webOrigins: string[];
  trustProxy: number;
  /** Header in which the host's own front door names the visitor, when it has one. */
  clientIpHeader: string | null;
  /** Postgres address. Without it, shows are kept in the file below. */
  databaseUrl: string | null;
  databasePath: string;
  /** Optional: shares rate limits between servers. */
  redisUrl: string | null;
  /** The built web app, when this server hands it out. */
  webDir: string | null;
}

function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal && isPrivateHost(a.address)) return a.address;
  }
  return 'localhost';
}

export function isPrivateHost(host: string): boolean {
  return host === 'localhost' || host === '[::1]'
    || /^(127|10)(\.\d{1,3}){3}$/.test(host)
    || /^192\.168(\.\d{1,3}){2}$/.test(host)
    || /^172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}$/.test(host);
}

export function loadConfig(env = process.env): Config {
  const production = env.NODE_ENV === 'production';
  if (production && !/^https:\/\/[^/]+\/*$/.test(env.PUBLIC_WEB_URL ?? '')) {
    throw new Error('PUBLIC_WEB_URL is required in production, for example https://taara.example');
  }
  const publicWebUrl = (env.PUBLIC_WEB_URL || `http://${lanAddress()}:8081`).replace(/\/+$/, '');
  return {
    port: Number(env.PORT) || 4000,
    production,
    publicWebUrl,
    webOrigins: [publicWebUrl, ...(env.WEB_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)],
    trustProxy: Number(env.TRUST_PROXY) || 0,
    clientIpHeader: env.CLIENT_IP_HEADER?.toLowerCase() || null,
    databaseUrl: env.DATABASE_URL || null,
    databasePath: env.DATABASE_PATH || fileURLToPath(new URL('../data/taara.db', import.meta.url)),
    redisUrl: env.REDIS_URL || null,
    webDir: env.WEB_DIR || null,
  };
}

/** Native apps send no origin, or the server's own; browsers must be on the list (or the LAN, in development). */
export function originAllowed(config: Config, origin: string | undefined, host?: string): boolean {
  if (!origin || config.webOrigins.includes(origin)) return true;
  try {
    const url = new URL(origin);
    if (host && url.host === host) return true;
    return !config.production && isPrivateHost(url.hostname);
  } catch {
    return false;
  }
}
