const blockSize = 16;
const rounds = 10;

function twice(value: number): number {
  return ((value << 1) ^ ((value & 0x80) ? 0x11b : 0)) & 0xff;
}

function multiply(a: number, b: number): number {
  let product = 0;
  while (b) {
    if (b & 1) product ^= a;
    a = twice(a);
    b >>>= 1;
  }
  return product;
}

function rotateByte(value: number, bits: number): number {
  return ((value << bits) | (value >>> (8 - bits))) & 0xff;
}

const sbox = new Uint8Array(256);
const inverseSbox = new Uint8Array(256);
for (let byte = 0; byte < 256; byte++) {
  // Invert in GF(2^8) with x^254, then apply the AES affine transform.
  let inverse = 1;
  let power = byte;
  for (let exponent = 254; exponent; exponent >>>= 1) {
    if (exponent & 1) inverse = multiply(inverse, power);
    power = multiply(power, power);
  }
  const substituted = inverse ^ rotateByte(inverse, 1) ^ rotateByte(inverse, 2)
    ^ rotateByte(inverse, 3) ^ rotateByte(inverse, 4) ^ 0x63;
  sbox[byte] = substituted;
  inverseSbox[substituted] = byte;
}

export function deriveKey(key: string): Uint8Array {
  const bytes = new Uint8Array(blockSize);
  bytes.set(new TextEncoder().encode(key).subarray(0, blockSize));
  return bytes;
}

function expandKey(key: Uint8Array): Uint8Array {
  const expanded = new Uint8Array(blockSize * (rounds + 1));
  expanded.set(key);
  let roundConstant = 1;
  for (let offset = blockSize; offset < expanded.length; offset += 4) {
    const word = expanded.slice(offset - 4, offset);
    if (offset % blockSize === 0) {
      word.set([sbox[word[1]!]! ^ roundConstant, sbox[word[2]!]!,
        sbox[word[3]!]!, sbox[word[0]!]!]);
      roundConstant = twice(roundConstant);
    }
    for (let i = 0; i < 4; i++) {
      expanded[offset + i] = expanded[offset - blockSize + i]! ^ word[i]!;
    }
  }
  return expanded;
}

// AES stores its state in column-major order.
function shiftRows(state: Uint8Array, direction: number): void {
  const before = state.slice();
  for (let column = 0; column < 4; column++) {
    for (let row = 1; row < 4; row++) {
      const sourceColumn = (column + direction * row + 4) % 4;
      state[4 * column + row] = before[4 * sourceColumn + row]!;
    }
  }
}

function mixColumns(state: Uint8Array, inverse: boolean): void {
  for (let i = 0; i < blockSize; i += 4) {
    let a = state[i]!;
    let b = state[i + 1]!;
    let c = state[i + 2]!;
    let d = state[i + 3]!;
    if (inverse) {
      // InvMixColumns is MixColumns after a second-order correction.
      const even = twice(twice(a ^ c));
      const odd = twice(twice(b ^ d));
      a ^= even;
      b ^= odd;
      c ^= even;
      d ^= odd;
    }
    const sum = a ^ b ^ c ^ d;
    state[i] = a ^ sum ^ twice(a ^ b);
    state[i + 1] = b ^ sum ^ twice(b ^ c);
    state[i + 2] = c ^ sum ^ twice(c ^ d);
    state[i + 3] = d ^ sum ^ twice(d ^ a);
  }
}

export class Aes128 {
  private readonly roundKeys: Uint8Array;

  constructor(key: Uint8Array) {
    if (key.length !== blockSize) throw new RangeError("AES-128 requires a 16-byte key");
    this.roundKeys = expandKey(key);
  }

  private addRoundKey(state: Uint8Array, round: number): void {
    const offset = round * blockSize;
    for (let i = 0; i < blockSize; i++) {
      state[i] = state[i]! ^ this.roundKeys[offset + i]!;
    }
  }

  encryptBlock(block: Uint8Array): Uint8Array {
    if (block.length !== blockSize) throw new RangeError("AES requires a 16-byte block");
    const state = new Uint8Array(block);
    this.addRoundKey(state, 0);
    for (let round = 1; round <= rounds; round++) {
      for (let i = 0; i < blockSize; i++) state[i] = sbox[state[i]!]!;
      shiftRows(state, 1);
      if (round < rounds) mixColumns(state, false);
      this.addRoundKey(state, round);
    }
    return state;
  }

  decryptBlock(block: Uint8Array): Uint8Array {
    if (block.length !== blockSize) throw new RangeError("AES requires a 16-byte block");
    const state = new Uint8Array(block);
    this.addRoundKey(state, rounds);
    for (let round = rounds - 1; round >= 0; round--) {
      shiftRows(state, -1);
      for (let i = 0; i < blockSize; i++) state[i] = inverseSbox[state[i]!]!;
      this.addRoundKey(state, round);
      if (round > 0) mixColumns(state, true);
    }
    return state;
  }
}

function checkCiphertext(ciphertext: Uint8Array): void {
  if (ciphertext.length === 0 || ciphertext.length % blockSize !== 0) {
    throw new RangeError("AES ciphertext must contain whole blocks");
  }
}

function unpad(plaintext: Uint8Array): Uint8Array {
  const padding = plaintext[plaintext.length - 1]!;
  if (padding < 1 || padding > blockSize ||
      !plaintext.subarray(-padding).every(byte => byte === padding)) {
    throw new Error("Invalid PKCS#7 padding");
  }
  return plaintext.subarray(0, plaintext.length - padding);
}

export function encryptEcb(plaintext: Uint8Array, key: Uint8Array): Uint8Array {
  const aes = new Aes128(key);
  const padding = blockSize - (plaintext.length % blockSize);
  const padded = new Uint8Array(plaintext.length + padding);
  padded.set(plaintext);
  padded.fill(padding, plaintext.length);
  for (let i = 0; i < padded.length; i += blockSize) {
    padded.set(aes.encryptBlock(padded.subarray(i, i + blockSize)), i);
  }
  return padded;
}

export function decryptEcb(ciphertext: Uint8Array, key: Uint8Array): Uint8Array {
  checkCiphertext(ciphertext);
  const aes = new Aes128(key);
  const plaintext = new Uint8Array(ciphertext.length);
  for (let i = 0; i < ciphertext.length; i += blockSize) {
    plaintext.set(aes.decryptBlock(ciphertext.subarray(i, i + blockSize)), i);
  }
  return unpad(plaintext);
}

export function decryptCbc(ciphertext: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
  checkCiphertext(ciphertext);
  if (iv.length !== blockSize) throw new RangeError("AES-CBC requires a 16-byte IV");
  const aes = new Aes128(key);
  const plaintext = new Uint8Array(ciphertext.length);
  let previous = iv;
  for (let i = 0; i < ciphertext.length; i += blockSize) {
    const encrypted = ciphertext.subarray(i, i + blockSize);
    const block = aes.decryptBlock(encrypted);
    for (let j = 0; j < blockSize; j++) plaintext[i + j] = block[j]! ^ previous[j]!;
    previous = encrypted;
  }
  return unpad(plaintext);
}
