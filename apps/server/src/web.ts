import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Config } from './config';

/** Hands out the built web app from this same address, so one server is enough. */
export function serveWeb(app: Express, dir: string, config: Config) {
  const root = resolve(dir);
  const index = join(root, 'index.html');
  if (!existsSync(index)) throw new Error(`No web app in ${root}. Run "npm run build" first.`);
  const live = config.publicWebUrl.replace(/^http/, 'ws');
  app.use(helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      // The QR reader for the website is WebAssembly.
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      connectSrc: ["'self'", live, 'blob:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:'],
      // React Native for web writes its styles into the page.
      styleSrc: ["'self'", "'unsafe-inline'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  }));
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(self), screen-wake-lock=(self), microphone=(self), geolocation=()');
    next();
  });
  // These file names carry a hash of their contents.
  app.use(['/_expo/static', '/assets'], (_req, res, next) => { res.set('Cache-Control', 'public, max-age=31536000, immutable'); next(); });
  app.use(express.static(root, { index: false, cacheControl: false, dotfiles: 'ignore' }));
  app.get(/^\/(?!_expo\/|assets\/)[^.]*$/, (_req, res) => { res.set('Cache-Control', 'no-cache').sendFile(index); });
}
