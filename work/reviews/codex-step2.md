Implemented step 2. `BfClient` receives a typed metadata provider and supports injected fetch. Browser composition in `main.ts` loads `keys.generated.ts` through a lazy literal-path import on login. If the file is missing, the title screen still loads and login displays the generation command. Wire tests import the generated module explicitly, and unit tests use synthetic metadata and fetch.

Changed `src/net/client.ts`, `src/main.ts`, `src/game/session.ts`, `vite.config.ts`, `src/net/README.md`, and the network unit and two wire test files under `webapp/`. The endpoint, group envelope, and credential precedence were preserved. No npm dependencies were added.

| Verification | Result |
|---|---|
| Generated file present | Typecheck passed. 26 unit, 4 fixture, and 3 wire tests passed against `127.0.0.1:9960`. |
| Generated file absent | Typecheck and all 26 unit tests passed. The browser displayed the generation command on login. |
| Generated file restored | Contents and file attributes matched. `npm run build` passed. |

Inspected the browser captures and confirmed the flow reached Home as **Tester**. [Title](/Users/rsdf/code/bffffff/work/shots/phase0/step2/title.png) · [Create](/Users/rsdf/code/bffffff/work/shots/phase0/step2/create.png) · [Home](/Users/rsdf/code/bffffff/work/shots/phase0/step2/home.png)