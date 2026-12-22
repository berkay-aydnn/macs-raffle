import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

// Writes the Vercel Build Output API layout: https://vercel.com/docs/build-output-api
// Run after the web build. We bundle the function because Vercel does not resolve .ts imports.
const root = new URL('../', import.meta.url);
const output = new URL('.vercel/output/', root);
const fn = new URL('functions/api.func/', output);
await rm(output, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp(new URL('apps/web/dist/', root), new URL('static/', output), { recursive: true });
await build({
  entryPoints: [new URL('apps/api/src/vercel.ts', root).pathname],
  outfile: new URL('index.mjs', fn).pathname,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['pg-native'],
  banner: {
    js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);",
  },
});

const json = (path: string, value: unknown) =>
  writeFile(new URL(path, output), JSON.stringify(value, null, 2));
await json('functions/api.func/.vc-config.json', {
  runtime: 'nodejs24.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  regions: ['fra1'],
  maxDuration: 30,
});
const csp = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
await json('config.json', {
  version: 3,
  routes: [
    { src: '/api(?:/.*)?', dest: '/api' },
    {
      src: '/.*',
      headers: {
        'Content-Security-Policy': csp,
        'Referrer-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
        'Strict-Transport-Security': 'max-age=31536000',
      },
      continue: true,
    },
    {
      src: '/(?:admin|katil|etkinlik|presentation|giris)(?:/.*)?',
      headers: { 'X-Robots-Tag': 'noindex' },
      continue: true,
    },
    {
      src: '/assets/.*',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    { handle: 'filesystem' },
    { src: '/(?!assets/)[^.]*', headers: { 'X-Robots-Tag': 'noindex' }, dest: '/index.html' },
  ],
});
