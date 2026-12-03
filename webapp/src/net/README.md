# Brave Frontier protocol client

- `client.ts` decodes discovery, logs in guest accounts, and sends encrypted game actions through `fetch`.
- `aes.ts` implements AES-128 blocks, ECB with PKCS#7 padding, and CBC decryption for SREE.
- `keys.generated.ts` is the ignored request metadata generated from the server TSV. From the repository root, run `python3 -I scripts/gen_net_keys.py`.

Construct `BfClient` with a metadata provider and an optional server URL and fetch
implementation. Browser composition imports the generated module lazily at login,
wire tests import it directly, and unit tests supply synthetic metadata and fetch.
`getDeviceId()` persists a device ID to browser local storage. In Node, pass a storage object
with `getItem` and `setItem`. Pass the ID to `guestLogin(deviceId)` to start a
session. `dls()` returns the advertised game host in `game`.

`call(requestClassName, body)` returns the decrypted reply object. After login,
it fills missing credentials in an existing `IKqx1Cn9[0]` record for the current
account, or creates that record for Initialize when it is absent. Explicit
credentials take precedence. Handle HTTP failures with `BfHttpError`, server
rejections with `BfServerError`, and missing encrypted envelopes with
`BfUnencryptedReplyError`.

Run the tests with Node 22. The live tests create a guest account and default to
`http://127.0.0.1:9960`. Set `BF_SERVER` to use a different test server.

```sh
cd webapp
npm run test:unit
npm run test:wire
```
