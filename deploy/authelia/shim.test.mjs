import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createShim, deviceIdFor, rewriteLogin } from './shim.mjs';

const SECRET = 'x'.repeat(32);

test('device id is stable per user, case-insensitive, and differs between users', () => {
  assert.equal(deviceIdFor('Alice', SECRET), deviceIdFor(' alice ', SECRET));
  assert.notEqual(deviceIdFor('alice', SECRET), deviceIdFor('bob', SECRET));
  assert.match(deviceIdFor('alice', SECRET), /^[0-9a-f]{16}$/);
  assert.notEqual(deviceIdFor('alice', SECRET), deviceIdFor('alice', 'y'.repeat(32)));
});

test('a legacy mapping keeps an existing account', () => {
  assert.equal(deviceIdFor('alice', SECRET, { alice: 'abcdef0123456789' }), 'abcdef0123456789');
  assert.notEqual(deviceIdFor('bob', SECRET, { alice: 'abcdef0123456789' }), 'abcdef0123456789');
});

test('only the guest login URL is rewritten', () => {
  const login = rewriteLogin('/accounts/guest/login/?identifiers=%7B%22android_id%22%3A%22random%22%7D&x=1', 'stable');
  assert.ok(login);
  const parsed = new URL(login, 'http://x');
  assert.deepEqual(JSON.parse(parsed.searchParams.get('identifiers')), { android_id: 'stable' });
  assert.equal(parsed.searchParams.get('x'), '1');
  assert.equal(rewriteLogin('/bf/gme/action.php', 'stable'), undefined);
  assert.ok(rewriteLogin('/accounts/guest/login/', 'stable')?.includes('stable'));
});

test('the shim refuses unauthenticated requests, swaps the id for the user and strips Remote-* headers', async () => {
  const seen = [];
  const upstream = http.createServer((req, res) => { seen.push({ url: req.url, headers: req.headers }); res.end('game'); }).listen(0);
  await new Promise(r => upstream.once('listening', r));
  const shim = createShim({ upstream: `http://127.0.0.1:${upstream.address().port}`, secret: SECRET }).listen(0);
  await new Promise(r => shim.once('listening', r));
  const base = `http://127.0.0.1:${shim.address().port}`;
  try {
    assert.equal((await fetch(`${base}/dls`)).status, 401);
    assert.equal((await fetch(`${base}/healthz`)).status, 200);
    const who = await (await fetch(`${base}/whoami`, { headers: { 'remote-user': 'alice' } })).json();
    assert.deepEqual(who, { user: 'alice' });
    const reply = await fetch(`${base}/accounts/guest/login/?identifiers=${encodeURIComponent('{"android_id":"random"}')}`, { headers: { 'remote-user': 'Alice', 'remote-groups': 'admins' } });
    assert.equal(await reply.text(), 'game');
    const hit = seen.at(-1);
    assert.equal(JSON.parse(new URL(hit.url, 'http://x').searchParams.get('identifiers')).android_id, deviceIdFor('alice', SECRET));
    assert.equal(hit.headers['remote-user'], undefined);
    assert.equal(hit.headers['remote-groups'], undefined);
    await fetch(`${base}/dls`, { headers: { 'remote-user': 'alice' } });
    assert.equal(seen.at(-1).url, '/dls');
  } finally { shim.close(); upstream.close(); }
});
