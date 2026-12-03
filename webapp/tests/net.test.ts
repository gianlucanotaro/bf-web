import assert from "node:assert/strict";
import { test } from "node:test";
import { Aes128, decryptEcb, deriveKey, encryptEcb } from "../src/net/aes.ts";

import { BfClient, type ProtocolMetadata } from "../src/net/client.ts";

const initializeKey = "synthetic";
const metadata = {
  sree: { key: "test", iv: "0123456789abcdef" },
  requestKeys: {
    InitializeRequest: { route: "initialize", group: "test-group", key: initializeKey },
  },
} satisfies ProtocolMetadata;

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
  const id = new BfClient(() => metadata).getDeviceId(storage);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(new BfClient(() => metadata).getDeviceId(storage), id);
});

test("guest login injects credentials into Initialize and preserves explicit credentials", async () => {
  const key = deriveKey(initializeKey);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  const requests: unknown[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    if (typeof url === "string" && url.startsWith("http://test/accounts/guest/login/?")) {
      assert.equal(new URL(url).searchParams.get("identifiers"), '{"android_id":"test-device"}');
      assert.equal(init?.cache, "no-store");
      return Response.json({ status: "successful", game_user_id: "test-user", token: "test-token" });
    }
    assert.equal(url, "http://test/bf/gme/action.php");
    assert.equal(init?.method, "POST");
    assert.equal(typeof init?.body, "string");
    const envelope = JSON.parse(init!.body as string);
    assert.equal(envelope.F4q6i9xe.Hhgi79M1, "test-group");
    assert.match(envelope.F4q6i9xe.aV6cLn3v, /^[0-9a-f]{16}$/);
    const ciphertext = Uint8Array.from(atob(envelope.a3vSYuq2.Kn51uR4Y), c => c.charCodeAt(0));
    requests.push(JSON.parse(decoder.decode(decryptEcb(ciphertext, key))));
    return Response.json({ a3vSYuq2: { Kn51uR4Y: toBase64(encryptEcb(encoder.encode("{}"), key)) } });
  };
  const client = new BfClient(() => metadata, "http://test/", fetcher);
  await client.guestLogin("test-device");
  await client.call("InitializeRequest", {});
  await client.call("InitializeRequest", { IKqx1Cn9: [{ iN7buP2h: "test-user" }] });
  await client.call("InitializeRequest", { IKqx1Cn9: [{ iN7buP2h: "test-user", iN7buP1i: "explicit" }] });
  await client.call("InitializeRequest", { IKqx1Cn9: [{ iN7buP2h: "other-user" }] });
  assert.deepEqual(requests, [
    { IKqx1Cn9: [{ iN7buP2h: "test-user", iN7buP1i: "test-token" }] },
    { IKqx1Cn9: [{ iN7buP2h: "test-user", iN7buP1i: "test-token" }] },
    { IKqx1Cn9: [{ iN7buP2h: "test-user", iN7buP1i: "explicit" }] },
    { IKqx1Cn9: [{ iN7buP2h: "other-user" }] },
  ]);
});
