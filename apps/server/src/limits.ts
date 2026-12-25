import type { IncomingMessage } from 'node:http';
import { isIP, isIPv6 } from 'node:net';
import { RedisTokenBucket, TokenBucket, type RateLimiter } from '@chatbot-1/governor';
import { Redis } from 'ioredis';
import type { Config } from './config';

export interface Rate { /** Tokens in a full bucket. */ limit: number; /** Time an empty bucket takes to fill. */ windowMs: number }
const MAX_KEYS = 20_000;

/** Who is asking, as far as the proxies in front of us can be trusted to say. */
export function visitorKey(req: IncomingMessage, config: Pick<Config, 'trustProxy' | 'clientIpHeader'>): string {
  const named = config.clientIpHeader && req.headers[config.clientIpHeader];
  if (typeof named === 'string' && isIP(named)) return addressKey(named);
  const direct = req.socket.remoteAddress ?? 'unknown';
  if (!config.trustProxy) return addressKey(direct);
  const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return addressKey(chain[chain.length - config.trustProxy] ?? direct);
}

/** Someone with IPv6 owns a whole /64, so count that as one address. */
export function addressKey(ip: string): string {
  const mapped = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(mapped)) return mapped;
  const [head = '', tail] = mapped.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

/** Governor's token bucket, shared through Redis when there is one. If Redis fails, this server counts by itself. */
export class Limit {
  private local: TokenBucket;
  private readonly shared: RateLimiter | null;
  private keys = new Set<string>();
  private emptyUntil = new Map<string, number>();

  constructor(private readonly rate: Rate, name: string, redis: Redis | null) {
    this.local = new TokenBucket(rate);
    this.shared = redis && new RedisTokenBucket({ ...rate, redis, keyPrefix: `taara:${name}:` });
  }

  private spend(key: string) {
    if (this.keys.size >= MAX_KEYS) this.forget();
    this.keys.add(key);
    return this.local.isAllowed(key);
  }

  async take(key: string): Promise<boolean> {
    const r = await (this.shared?.isAllowed(key).catch(() => this.spend(key)) ?? this.spend(key));
    if (r.remaining < 1) this.emptyUntil.set(key, Date.now() + this.rate.windowMs / this.rate.limit);
    return r.allowed;
  }

  /** True when the bucket was just emptied, without spending anything. */
  blocked(key: string): boolean {
    const until = this.emptyUntil.get(key);
    if (until === undefined) return false;
    if (Date.now() < until) return true;
    this.emptyUntil.delete(key);
    return false;
  }

  /** Governor's in-memory bucket keeps every address it has seen, so start over before a flood of them fills memory. */
  private forget() {
    this.local = new TokenBucket(this.rate);
    this.keys.clear();
    this.emptyUntil.clear();
  }
}

export function connectRedis(url: string): Redis {
  const redis = new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 1, commandTimeout: 500 });
  let down = false;
  redis.on('error', (e: Error) => { if (!down) console.error(`Redis is unreachable, counting on this server only: ${e.message}`); down = true; });
  redis.on('ready', () => { if (down) console.log('Redis is back'); down = false; });
  return redis;
}
