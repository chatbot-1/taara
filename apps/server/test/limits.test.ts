import { describe, expect, it } from 'vitest';
import { Limit, addressKey, connectRedis } from '../src/limits';

const rate = { limit: 3, windowMs: 60_000 };
const url = process.env.TEST_REDIS_URL;

describe('limits', () => {
  it('stops after the allowance, per address', async () => {
    const l = new Limit(rate, 'a', null);
    for (let i = 0; i < 3; i++) { expect(l.blocked('x')).toBe(false); expect(await l.take('x')).toBe(true); }
    expect(l.blocked('x')).toBe(true);
    expect(await l.take('x')).toBe(false);
    expect(await l.take('y')).toBe(true);
  });
  it('counts a whole IPv6 network as one address', () => {
    expect(addressKey('2001:db8:1:2:aaaa::1')).toBe(addressKey('2001:db8:1:2::9'));
    expect(addressKey('2001:db8:1:2::9')).not.toBe(addressKey('2001:db8:1:3::9'));
    expect(addressKey('::ffff:10.0.0.4')).toBe('10.0.0.4');
  });
  it('keeps counting here when Redis is gone', async () => {
    const redis = connectRedis('redis://127.0.0.1:1');
    const l = new Limit(rate, 'gone', redis);
    expect([await l.take('x'), await l.take('x'), await l.take('x'), await l.take('x')]).toEqual([true, true, true, false]);
    redis.disconnect();
  });
  it.skipIf(!url)('shares one allowance between servers through Redis', async () => {
    const [r1, r2] = [connectRedis(url!), connectRedis(url!)];
    await Promise.all([r1, r2].map((r) => new Promise((ok) => r.once('ready', ok))));
    const name = `test-${Date.now()}`;
    const [a, b] = [new Limit(rate, name, r1), new Limit(rate, name, r2)];
    expect([await a.take('x'), await b.take('x'), await a.take('x'), await b.take('x')]).toEqual([true, true, true, false]);
    r1.disconnect(); r2.disconnect();
  });
});
