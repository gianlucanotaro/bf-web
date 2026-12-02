// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import assert from "node:assert/strict";
// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import { env } from "node:process";
// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import { test } from "node:test";
import { Aes128, decryptEcb, deriveKey, encryptEcb } from "../src/net/aes.ts";
import { BfClient, BfServerError } from "../src/net/client.ts";

const server = env.BF_SERVER ?? "http://127.0.0.1:9960";

function hex(value: string): Uint8Array {
  return Uint8Array.from(value.match(/../g) ?? [], pair => parseInt(pair, 16));
}

test("AES-128 FIPS-197 block encryption and decryption", () => {
  const aes = new Aes128(hex("000102030405060708090a0b0c0d0e0f"));
  const plaintext = hex("00112233445566778899aabbccddeeff");
  const ciphertext = hex("69c4e0d86a7b0430d8cdb78070b4c55a");
  assert.deepEqual(aes.encryptBlock(plaintext), ciphertext);
  assert.deepEqual(aes.decryptBlock(ciphertext), plaintext);
});

test("AES-ECB PKCS#7 round trips empty, aligned, and unaligned payloads", () => {
  const key = deriveKey("short");
  for (const length of [0, 16, 35]) {
    const plaintext = Uint8Array.from({ length }, (_, i) => i);
    const ciphertext = encryptEcb(plaintext, key);
    assert.equal(ciphertext.length, 16 * (Math.floor(length / 16) + 1));
    assert.deepEqual(decryptEcb(ciphertext, key), plaintext);
  }
});

test("device ID persists in injected storage across client instances", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const id = new BfClient(server).getDeviceId(storage);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(new BfClient(server).getDeviceId(storage), id);
});

test("live DLS decrypts SREE and reports a game host", async () => {
  const discovery = await new BfClient(server).dls();
  assert.ok(discovery.game.length > 0);
});

test("live guest login, account persistence, and Initialize session validation", async () => {
  const client = new BfClient(server);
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
