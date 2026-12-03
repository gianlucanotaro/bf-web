Implemented step 3. The generator reads the KDL assets and their imports, projects request-table columns 1–3, and uses explicit manifest joins to emit deterministic types, codecs, named wrappers, and route/group metadata. **9 request classes are typed and 270 are unavailable**, each with a `never` input and a manifest reason. Codecs validate required fields and preserve 64-bit integers as strings. Existing callers remain on the legacy path, and no runtime dependencies were added. [Generator](/Users/rsdf/code/bffffff/scripts/gen_api.py) · [Manifest](/Users/rsdf/code/bffffff/scripts/api_manifest.json) · [Generated API](/Users/rsdf/code/bffffff/webapp/src/api/generated.ts)

| Verification | Result |
|---|---|
| Generation and `--check` | Passed. Deliberately stale output was rejected. |
| Typecheck and unit tests | Passed, 31 unit tests |
| Fixture tests | 4 passed |
| Wire tests at `127.0.0.1:9960` | 4 passed. The typed flow covered all five requested calls, confirmed both empty acknowledgments, and also exercised FriendGet and GachaList. |
| Typecheck and unit tests with the key module absent | Passed. The restored file matched its original inode, mode, modification time, and SHA-256. |
| Private-column comparison | No nonempty column 4 value appeared in `generated.ts`. |

No deviations from the requested scope. The manifest records wire-observed enum values and the discriminated PermitPlace rows that the KDL describes with a placeholder. GachaAction reply decoding was verified with a synthetic fixture. No Git commands were run.