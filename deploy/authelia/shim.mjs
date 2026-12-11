// Identity shim for Authelia forward-auth. Sits between the reverse proxy and the game server. Authelia (via the proxy) puts the signed-in user in
// the Remote-User header; for the game's guest-login request this shim swaps the browser's random device id for a stable one derived from that
// user, so the same Authelia user gets the same game account on every device. Every other request is passed through untouched.
//
// Trust model: the shim must ONLY be reachable through the proxy (private network), and the proxy must overwrite any Remote-* header the client
// sends (the examples in this folder do). Zero dependencies: node >= 20.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

/** A stable device id for a user: a legacy mapping if you gave one (keeps accounts created before Authelia), else HMAC(secret, user). */
export function deviceIdFor(user, secret, legacy = {}) {
  const key = user.trim().toLowerCase();
  if (Object.hasOwn(legacy, key) && typeof legacy[key] === 'string') return legacy[key];
  return createHmac('sha256', secret).update(`authelia:${key}`).digest('hex').slice(0, 16);
}

/** The guest-login URL with its android_id replaced; undefined when the request is not a guest login. */
export function rewriteLogin(url, deviceId) {
  const parsed = new URL(url, 'http://shim.invalid');
  if (!/^\/accounts\/guest\/login\/?$/.test(parsed.pathname)) return undefined;
  let identifiers = {};
  try { identifiers = JSON.parse(parsed.searchParams.get('identifiers') ?? '{}'); } catch { /* replace a broken value too */ }
  parsed.searchParams.set('identifiers', JSON.stringify({ ...identifiers, android_id: deviceId }));
  return `${parsed.pathname}${parsed.search}`;
}

export function createShim({ upstream, secret, legacy = {}, userHeader = 'remote-user' }) {
  const target = new URL(upstream);
  return http.createServer((req, res) => {
    const user = String(req.headers[userHeader] ?? '').trim();
    if (req.url === '/healthz') { res.writeHead(200).end('ok'); return; }
    if (!user) { res.writeHead(401, { 'content-type': 'text/plain' }).end('Not signed in (no Remote-User header).'); return; }
    if (req.url === '/whoami') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ user }));
      return;
    }
    const path = rewriteLogin(req.url ?? '/', deviceIdFor(user, secret, legacy)) ?? req.url;
    const headers = { ...req.headers, host: target.host };
    for (const name of ['remote-user', 'remote-groups', 'remote-email', 'remote-name']) delete headers[name];
    const out = http.request({ protocol: target.protocol, hostname: target.hostname, port: target.port, method: req.method, path, headers }, up => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    });
    out.on('error', error => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end(`Game server unreachable: ${error.message}`); });
    req.pipe(out);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const secret = process.env.SHIM_SECRET ?? '';
  if (secret.length < 24) { console.error('Set SHIM_SECRET to a long random value (>= 24 characters).'); process.exit(1); }
  const legacy = process.env.LEGACY_MAP ? JSON.parse(readFileSync(process.env.LEGACY_MAP, 'utf8')) : {};
  createShim({ upstream: process.env.UPSTREAM ?? 'http://game:9960', secret, legacy: Object.fromEntries(Object.entries(legacy).map(([k, v]) => [k.toLowerCase(), v])) })
    .listen(Number(process.env.PORT ?? 8080), () => console.log('identity shim listening'));
}
