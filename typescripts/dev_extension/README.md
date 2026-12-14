# PDC Developer Extension

A Chrome extension (Manifest V3) of developer tools for warehouse_revamp, built with React and Chakra UI v3.
Decision: [the-developer-extension-pushes-test-drafts](../../docs/technical/development/workflow_decision.md#the-developer-extension-pushes-test-drafts).

## Tools

| Tool | What it does |
| --- | --- |
| **Test: create draft order** | Fills a fake but realistic marketplace order — buyer, phone, a real region's address, 1–5 lines, the platform dates and total, a courier — and pushes it through `OrderDraftService.OrderDraftPush`, the third-party app's door, as the signed-in person. Then it reads the draft back (`OrderDraftDetail`) and links to it in the web app (`/orders/new?draft=<id>`). *Push again* sends a fresh body under the **same** external id — the push's update path (`created = false`), which must leave fields a person edited alone. *Only the required fields* pushes a nearly empty draft (external id and shop). Every draft has `source = "pdc-dev-extension"` and an external id `DEV-<yymmdd>-<6 characters>`. |

## Build and load

```sh
go run ./tools/san extension build   # from the repo root: npm install when needed, then typecheck + dist/
```

It also packs `dist` as `build/extension/dev_extension.zip` at the repo root (one copy, replaced on every build) —
for another PC: unzip it into a folder and *Load unpacked* that folder (Chrome loads a folder, not a zip).

or by hand:

```sh
cd typescripts/dev_extension
npm install
npm run build        # typecheck + dist/
npm run watch        # rebuilds dist/ on every save
npm test             # unit tests (the fake-data builder)
```

Chrome → `chrome://extensions` → **Developer mode** on → **Load unpacked** → pick `typescripts/dev_extension/dist`.
After a rebuild, press the extension's reload button there.

## Using it

1. Start the stack (`go run ./tools/san dev run`) — the API on `http://localhost:8080`.
2. Open the extension, sign in with a warehouse_revamp account (the dev logins from `san dev setup` / `seed dev`).
3. Pick the selling team, shop, warehouse (or none) and the number of lines → **Create test draft**.

The gear button changes the API server (default `http://localhost:8080`; the stable exe is `http://localhost:8095`) and
the web app the links open (default `http://localhost:5174`). A new API address signs you out: a token belongs to the
server that issued it. A server other than localhost asks Chrome for that host's permission when you save.

## How it is put together

- **The API contract is the web app's generated code.** `@gen/...` is `frontend/src/gen/...` (vite alias + tsconfig
  `paths`) — no second `buf generate` output. `@bufbuild/protobuf` is pinned to this project's copy (vite `dedupe`,
  tsconfig `paths`), at the same version as `frontend/`; bump them together.
- **Storage** is `chrome.storage.local` (settings, the session token, the tool's last picks) — the extension's own, not
  readable by any web page. Served as a plain page instead, it falls back to `localStorage`.
- **CORS:** the API allows only the web app's origin, but an extension page with a host permission is exempt — the
  manifest grants `localhost` and `127.0.0.1`; any other host is requested from Settings.
- A developer tool: checked by typecheck, build and unit tests; no e2e (outside the tester's lane).

```
src/
  main.tsx, App.tsx          the popup: header (server, user, sign out, settings), then the tools
  lib/                       storage, settings, clients (one per service, per server), session (login / CheckAccess)
  components/                LoginForm, SettingsForm
  tools/draftOrder/          fakeDraft.ts (pure builder + tests), data.ts (pickers' reads), DraftOrderTool.tsx
```
