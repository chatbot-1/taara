import cors from 'cors';
import express, { type ErrorRequestHandler, type Request } from 'express';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { codeSchema, createShowSchema, type CreatedShow, type ShowLookup } from '@taara/core';
import { originAllowed, type Config } from './config';
import { attachHub } from './hub';
import { Limit, connectRedis, visitorKey } from './limits';
import { ShowStore, publicState, type Store } from './shows';
import { serveWeb } from './web';

export function buildServer(config: Config, store: Store = new ShowStore(config.databasePath)) {
  const sweep = async () => { try { await store.sweep(); } catch (e) { console.error(e); } };
  void sweep();
  const redis = config.redisUrl ? connectRedis(config.redisUrl) : null;
  const creates = new Limit({ limit: 20, windowMs: 400_000 }, 'creates', redis);
  // A whole wedding can share one Wi-Fi address, so only wrong guesses count and honest typos must never lock the room
  // out. With 887 million codes, five guesses a second still finds nothing worth having.
  const badCodes = new Limit({ limit: 300, windowMs: 60_000 }, 'bad-codes', redis);

  const keyOf = (req: Request) => visitorKey(req, config);

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors((req, done) => done(null, {
    origin: originAllowed(config, req.headers.origin, req.headers.host), methods: ['GET', 'POST', 'DELETE'], maxAge: 600,
  })));
  app.use(express.json({ limit: '16kb' }));

  app.get('/health', (_req, res) => { res.json({ ok: true }); });

  app.post('/shows', async (req, res) => {
    if (!(await creates.take(keyOf(req)))) { res.status(429).json({ error: 'slow_down' }); return; }
    const parsed = createShowSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'bad_message' }); return; }
    const made = await store.create(parsed.data.name, parsed.data.program);
    if (!made) { res.status(503).json({ error: 'full' }); return; }
    const body: CreatedShow = {
      show: publicState(made.show), token: made.token, joinUrl: `${config.publicWebUrl}/j/${made.show.code}`,
    };
    res.status(201).set('Cache-Control', 'no-store').json(body);
  });

  app.get('/shows/:code', async (req, res) => {
    const ip = keyOf(req);
    if (badCodes.blocked(ip)) { res.status(429).json({ error: 'slow_down' }); return; }
    const code = codeSchema.safeParse(req.params.code);
    const show = code.success ? await hub.find(code.data) : undefined;
    if (!show) { void badCodes.take(ip); res.status(404).json({ error: 'not_found' }); return; }
    const body: ShowLookup = { code: show.code, name: show.name };
    res.set('Cache-Control', 'no-store').json(body);
  });

  app.delete('/shows/:code', async (req, res) => {
    const ip = keyOf(req);
    if (badCodes.blocked(ip)) { res.status(429).json({ error: 'slow_down' }); return; }
    const code = codeSchema.safeParse(req.params.code);
    const show = code.success ? await hub.find(code.data) : undefined;
    const token = /^Bearer (\S{20,100})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!show || !token || !store.isHost(show, token)) {
      void badCodes.take(ip);
      res.status(show ? 403 : 404).json({ error: show ? 'forbidden' : 'not_found' });
      return;
    }
    await store.remove(show.code);
    hub.end(show.code);
    res.status(204).end();
  });

  if (config.webDir) serveWeb(app, config.webDir, config);
  app.use((_req, res) => { res.status(404).json({ error: 'not_found' }); });
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = typeof err?.status === 'number' && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'server' : 'bad_message' });
  };
  app.use(onError);

  const server = createServer(app);
  const hub = attachHub(server, store, config, badCodes);
  const sweeper = setInterval(() => void sweep(), 60 * 60_000);
  return {
    server, store,
    close: () => new Promise<void>((done) => {
      clearInterval(sweeper);
      hub.close();
      server.close(async () => {
        try { await store.close(); } catch (e) { console.error(e); }
        redis?.disconnect();
        done();
      });
      server.closeAllConnections();
    }),
  };
}
