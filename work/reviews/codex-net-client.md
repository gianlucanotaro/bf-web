Implemented the browser protocol client, dependency-free AES-128, and request metadata generator. [Setup and test commands](/Users/rsdf/code/bffffff/webapp/src/net/README.md)

**Verification:** All 5 tests passed against the live server at `127.0.0.1:9960`, covering the FIPS-197 vector, ECB padding, device ID persistence, DLS discovery, and the guest login and Initialize flow. `npx tsc --noEmit` reported zero errors in the new files. The project-wide check still reports missing Node type declarations and a possibly undefined `vargas` in [tests/data.test.ts](/Users/rsdf/code/bffffff/webapp/tests/data.test.ts).

The server issues a fresh token on repeat login while keeping the same `game_user_id`. A wrong token returns HTTP 200 with a plaintext “session has expired” error envelope, which the client surfaces as `BfServerError`.

**Public API**

- `new BfClient(baseUrl = "")` defaults to same-origin requests.
- `getDeviceId(storage?)` persists a random device ID using browser `localStorage` or injected storage.
- `dls()` decodes SREE and returns discovery data with the advertised host in `game`.
- `guestLogin(deviceId)` returns the account ID and token and stores the session in memory.
- `call(requestClassName, body)` sends an encrypted action and returns the decrypted object. It fills missing session credentials in an existing user record and can create that record for Initialize. Explicit credentials take precedence.

The client exports `BfHttpError`, `BfServerError`, and `BfUnencryptedReplyError`.