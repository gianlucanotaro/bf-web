// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import assert from "node:assert/strict";
// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import { env } from "node:process";
// @ts-expect-error The test uses Node built-ins without an @types/node dependency.
import { test } from "node:test";
import { createApi, type RequestClass } from "../src/api/generated.ts";
import { Session, STARTERS } from "../src/game/session.ts";
import { createStore } from "../src/game/store.ts";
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
  assert.ok(/^[0-9a-f]{32}$/.test(first.token), "guest token has the expected format");

  const second = await client.guestLogin(deviceId);
  assert.equal(second.game_user_id, first.game_user_id);
  assert.ok(second.token !== first.token, "returning login rotates the token");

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

test("live typed session bootstraps new and returning guests and recovers from rejection", async () => {
  const memory = new Map<string, string>();
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
  };
  const requests: RequestClass[] = [];
  const store = createStore();
  const client = new BfClient(() => metadata, server);
  const session = new Session(client, store, () => {
    store.reset();
    return createApi({
      async call(requestClass, encoded) {
        requests.push(requestClass);
        try {
          return await client.call(requestClass, encoded);
        } catch (error) {
          if (error instanceof BfServerError && /session has expired/i.test(error.message)) {
            throw new Error("Session rejected");
          }
          throw new Error(`${requestClass} transport failed`);
        }
      },
    }, store.applyResponse);
  });

  assert.equal(await session.start(storage), true);
  assert.deepEqual(requests.splice(0), ["InitializeRequest"]);
  assert.ok(session.init.progression?.length);
  assert.equal(session.user, undefined);

  const starter = STARTERS[1];
  await session.createUser("SessionTest", starter.element);
  // A new player finishes the tutorial and claims the starter presents (game/services/tutorial.ts).
  assert.deepEqual(requests.splice(0), [
    "CreateUserRequest", "GetUserInfoRequest",
    "TutorialUpdateRequest", "PresentListRequest", "PresentReceiptRequest", "GetUserInfoRequest",
  ]);
  assert.equal(store.get("user").tutorial_end_flag, true);
  assert.equal(session.name, "SessionTest");
  assert.ok(session.userId);
  assert.ok(session.team?.level);
  // The three starters, plus the five maxed Omni Ken Kaneki every test account is given (scripts/grant_kaneki.sql).
  assert.ok(session.units.length === 3 || session.units.length === 8, `unexpected starter roster: ${session.units.length}`);
  assert.ok(session.user?.partyDeckInfo?.length);
  const selected = session.units.find(unit => unit.unit_id === starter.unitId);
  assert.ok(selected, "the selected starter is in the roster");
  const owner = session.userId;
  const guest = session.gumiId;

  const secondClient = new BfClient(() => metadata, server);
  // Logging in on the same device rotates the token held by the first client.
  const replacement = await secondClient.guestLogin(secondClient.getDeviceId(storage));
  assert.ok(replacement.game_user_id === guest, "the same device resolves to the same guest");
  const units = store.get("units");
  await assert.rejects(session.refresh(), { message: "Session rejected" });
  assert.deepEqual(requests.splice(0), ["GetUserInfoRequest"]);
  assert.ok(store.get("units") === units, "rejected refresh preserves the roster");

  assert.equal(await session.start(storage), false);
  assert.deepEqual(requests, ["InitializeRequest", "GetUserInfoRequest"]);
  assert.ok(session.gumiId === guest && session.userId === owner, "relogin restores the same account");
  assert.equal(session.name, "SessionTest");
  assert.ok(session.units.length === 3 || session.units.length === 8, `unexpected roster: ${session.units.length}`);
  assert.ok(session.units.some(unit => unit.user_unit_id === selected.user_unit_id &&
    unit.unit_id === starter.unitId), "relogin restores the same owned starter");
});
