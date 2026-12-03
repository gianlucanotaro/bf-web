// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import assert from "node:assert/strict";
// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import { env } from "node:process";
// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import { test } from "node:test";
import { BfClient, BfServerError } from "../src/net/client.ts";
import * as metadata from "../src/net/keys.generated.ts";

const server = env.BF_SERVER ?? "http://127.0.0.1:9960";

test("live DLS decrypts SREE and reports a game host", async () => {
  const discovery = await new BfClient(() => metadata, server).dls();
  assert.ok(discovery.game.length > 0);
});

test("live guest login, account persistence, and Initialize session validation", async () => {
  const client = new BfClient(() => metadata, server);
  const deviceId = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  const first = await client.guestLogin(deviceId);
  assert.equal(first.status, "successful");
  assert.ok(first.game_user_id);
  assert.match(first.token, /^[0-9a-f]{32}$/);

  const second = await client.guestLogin(deviceId);
  assert.equal(second.game_user_id, first.game_user_id);
  assert.notEqual(second.token, first.token);

  // Supply the user ID as in test_accounts.py. The client fills the current
  // token into that same record to produce the matching wire body.
  const reply = await client.call("InitializeRequest", {
    IKqx1Cn9: [{ iN7buP2h: second.game_user_id }],
  });
  assert.ok(Object.keys(reply).length > 1);

  const wrongToken = crypto.randomUUID().replaceAll("-", "");
  await assert.rejects(
    client.call("InitializeRequest", {
      IKqx1Cn9: [{ iN7buP2h: second.game_user_id, iN7buP1i: wrongToken }],
    }),
    (error: unknown) => error instanceof BfServerError && /session has expired/i.test(error.message),
  );
});
