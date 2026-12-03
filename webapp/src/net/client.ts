import { decryptCbc, decryptEcb, deriveKey, encryptEcb } from "./aes.ts";

export interface ProtocolMetadata {
  readonly sree: { readonly key: string; readonly iv: string };
  readonly requestKeys: Readonly<Partial<Record<string, {
    readonly route: string;
    readonly group: string;
    readonly key: string;
  }>>>;
}

export type MetadataProvider = () => ProtocolMetadata | Promise<ProtocolMetadata>;

type JsonObject = Record<string, unknown>;
export type DeviceStorage = Pick<Storage, "getItem" | "setItem">;

export interface DlsResponse extends JsonObject {
  game: string;
}

export interface GuestLoginResponse extends JsonObject {
  status: "successful";
  game_user_id: string;
  token: string;
}

export class BfHttpError extends Error {
  override readonly name = "BfHttpError";
  readonly status: number;
  readonly path: string;

  constructor(status: number, path: string) {
    super(`HTTP ${status} from ${path}`);
    this.status = status;
    this.path = path;
  }
}

export class BfServerError extends Error {
  override readonly name = "BfServerError";
  readonly details: JsonObject;

  constructor(message: string, details: JsonObject) {
    super(message);
    this.details = details;
  }
}

export class BfUnencryptedReplyError extends Error {
  override readonly name = "BfUnencryptedReplyError";
  readonly reply: unknown;

  constructor(reply: unknown) {
    super("Expected an encrypted Brave Frontier reply");
    this.reply = reply;
  }
}

const deviceIdKey = "bf.deviceId";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function randomHex(byteCount: number): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(byteCount));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export class BfClient {
  private readonly baseUrl: string;
  private readonly loadMetadata: MetadataProvider;
  private readonly fetcher: typeof fetch;
  private session?: { userId: string; token: string };

  constructor(
    loadMetadata: MetadataProvider,
    baseUrl = "",
    fetcher: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {
    this.loadMetadata = loadMetadata;
    this.fetcher = fetcher;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  getDeviceId(storage: DeviceStorage = globalThis.localStorage): string {
    const existing = storage.getItem(deviceIdKey);
    if (existing) return existing;

    const id = randomHex(8);
    storage.setItem(deviceIdKey, id);
    return id;
  }

  private async fetch(path: string, init?: RequestInit): Promise<Response> {
    const response = await this.fetcher(this.baseUrl + path, init);
    if (!response.ok) throw new BfHttpError(response.status, path.split("?")[0]!);
    return response;
  }

  async dls(): Promise<DlsResponse> {
    const { sree } = await this.loadMetadata();
    const response = await this.fetch("/dls");
    const envelope: unknown = await response.json();
    if (!isObject(envelope) || typeof envelope.SREE !== "string") {
      throw new BfUnencryptedReplyError(envelope);
    }
    const discovery: unknown = JSON.parse(
      decoder.decode(decryptCbc(fromBase64(envelope.SREE), deriveKey(sree.key), encoder.encode(sree.iv))),
    );
    if (!isObject(discovery) || typeof discovery.game !== "string" || !discovery.game) {
      throw new TypeError("DLS reply is missing the game host");
    }
    return discovery as DlsResponse;
  }

  async guestLogin(deviceId: string): Promise<GuestLoginResponse> {
    const query = new URLSearchParams({
      identifiers: JSON.stringify({ android_id: deviceId }),
      dp: "Android",
      dn: "test-device",
      v: "16",
    });
    const response = await this.fetch(`/accounts/guest/login/?${query}`, { cache: "no-store" });
    const reply: unknown = await response.json();
    if (!isObject(reply) || reply.status !== "successful" ||
        typeof reply.game_user_id !== "string" || !reply.game_user_id ||
        typeof reply.token !== "string" || !reply.token) {
      const status = isObject(reply) ? reply.status : undefined;
      throw new BfServerError("Guest login failed", { status });
    }
    this.session = { userId: reply.game_user_id, token: reply.token };
    return reply as GuestLoginResponse;
  }

  private withSession(requestClassName: string, body: JsonObject): JsonObject {
    if (!this.session) return body;

    const userInfo = body.IKqx1Cn9;
    const credentials = { iN7buP2h: this.session.userId, iN7buP1i: this.session.token };
    if (userInfo === undefined && requestClassName === "InitializeRequest") {
      return { ...body, IKqx1Cn9: [credentials] };
    }
    if (Array.isArray(userInfo) && isObject(userInfo[0])) {
      const user = userInfo[0];
      // Explicit credentials take precedence. Never attach this session to a different user.
      if (user.iN7buP2h === undefined || user.iN7buP2h === this.session.userId) {
        return { ...body, IKqx1Cn9: [{ ...credentials, ...user }, ...userInfo.slice(1)] };
      }
    }
    return body;
  }

  async call(requestClassName: string, body: JsonObject): Promise<JsonObject> {
    const { requestKeys } = await this.loadMetadata();
    if (!Object.hasOwn(requestKeys, requestClassName)) {
      throw new RangeError(`Unknown request class: ${requestClassName}`);
    }
    const { group, key } = requestKeys[requestClassName] ?? {};
    if (!group || !key) throw new RangeError(`Missing protocol metadata for ${requestClassName}`);

    const aesKey = deriveKey(key);
    const plaintext = encoder.encode(JSON.stringify(this.withSession(requestClassName, body)));
    const envelope = {
      F4q6i9xe: { Hhgi79M1: group, aV6cLn3v: randomHex(8) },
      a3vSYuq2: { Kn51uR4Y: toBase64(encryptEcb(plaintext, aesKey)) },
    };
    const response = await this.fetch("/bf/gme/action.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
    });

    const text = await response.text();
    let reply: unknown;
    try {
      reply = JSON.parse(text);
    } catch {
      throw new BfUnencryptedReplyError(text);
    }
    if (!isObject(reply)) throw new BfUnencryptedReplyError(reply);
    const error = reply.b5PH6mZa;
    if (isObject(error)) {
      const message = error.ZC0msu2L;
      throw new BfServerError(typeof message === "string" ? message : "Game request failed", error);
    }

    const encrypted = reply.a3vSYuq2;
    if (!isObject(encrypted) || typeof encrypted.Kn51uR4Y !== "string" || !encrypted.Kn51uR4Y) {
      throw new BfUnencryptedReplyError(reply);
    }
    const result: unknown = JSON.parse(decoder.decode(decryptEcb(fromBase64(encrypted.Kn51uR4Y), aesKey)));
    if (!isObject(result)) throw new TypeError("Expected an object in the decrypted game reply");
    return result;
  }
}
