import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { Aes128, decryptEcb, deriveKey, encryptEcb } from "../src/net/aes.ts";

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

test("device ID persists in injected storage across client instances", async () => {
  const clientUrl = new URL("../src/net/client.ts", import.meta.url);
  // Step 1 tests the client implementation with synthetic metadata until step 2
  // makes metadata injectable. Only the imports change in this in-memory copy.
  const source = (await readFile(clientUrl, "utf8"))
    .replace('"./aes.ts"', JSON.stringify(new URL("./aes.ts", clientUrl).href))
    .replace('import { requestKeys, sree } from "./keys.generated.ts";',
      'const requestKeys = {}; const sree = { key: "test", iv: "0123456789abcdef" };');
  const { outputText } = transpileModule(source, {
    compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ESNext },
  });
  const { BfClient } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const id = new BfClient().getDeviceId(storage);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(new BfClient().getDeviceId(storage), id);
});
