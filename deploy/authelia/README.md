# Sign in with Authelia

Everything runs behind Authelia, so Authelia is the login: the same Authelia user gets the same game account on every device. The game server and the
web client are unchanged. A tiny **identity shim** (`shim.mjs`, no dependencies) replaces the browser's random device id with one derived from the
signed-in user on the game's guest-login request. Nothing else is touched.

```
browser -> proxy (Authelia forward auth) -> identity-shim -> game server
                    |
                    +-> web client files (the built webapp/dist)
```

## Fastest way: the installer's Authelia mode
`SERVER_SETUP.md` (section "Using Authelia instead of the shared password") runs all of this for you: `AUTH_MODE=authelia PROXY_NETWORK=<your proxy's docker network> install.sh`.
It starts the game and the shim, leaves the web files in `/opt/bf/web/dist` and `/opt/bf/web/webdata`, and prints what your proxy must do. The manual steps are below.

## Set it up
1. **Secret:** `openssl rand -hex 32` -> `SHIM_SECRET`. It makes the ids unguessable. **Keep it forever**: changing it gives every user a new account.
2. **Add the shim** to your compose with `compose.example.yaml` (private network only, no published ports).
3. **Proxy:** use `Caddyfile.example` (forward_auth) or `nginx.example.conf` (auth_request). Both route `/dls`, `/accounts/*`, `/bf/*`, `/content/*`
   and `/mst/*` to the shim and serve the web client files for everything else. The proxy MUST overwrite the `Remote-*` headers (the examples do):
   anyone who can reach the shim directly can claim to be any user.
4. **Authelia access rule:** protect the host (one-factor or two-factor, your call). No OIDC client is needed for this setup.
5. **Existing players:** accounts created before Authelia used a random browser id. To keep them, put the id in `legacy.json` as
   `{"<authelia username>": "<device id>"}` (the old id is the `bf.deviceId` in the browser's local storage, or the `device_key` row in the save).
   Other users get `HMAC(secret, username)` ids and fresh accounts.

## Checks
- `curl -s https://bf.example.net/whoami` through the proxy, signed in -> `{"user":"you"}`. Straight to the shim without the header -> 401.
- `node --test deploy/authelia/shim.test.mjs` (id stability, only the login URL is rewritten, Remote-* headers are stripped upstream).

## Limits (read these)
- The game server still accepts any device id that reaches it. That is fine because the only path to it is through Authelia and the shim. Do not
  publish the game port. A user cannot sign in as someone else without a valid Authelia session.
- One Authelia user = one game account. Shared logins share a save.
- Changing a username in Authelia changes the derived id (a new account) unless you pin the old one in `legacy.json`.
- Google login is not part of this setup. If you ever want it, Authelia can federate Google upstream, or the shim can accept an OIDC token instead.
