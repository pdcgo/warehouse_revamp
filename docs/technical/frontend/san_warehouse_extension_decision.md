# Decisions — San Warehouse Extension

The owner's decisions about **San Warehouse Extension**, the Chrome extension that helps Customer Service. It is built
from `frontend/` and reuses the web app's style and code. **Append-only** (RULE 12).

| decision | what it decided |
| --- | --- |
| [the-san-warehouse-extension-is-a-second-build-of-the-frontend](#the-san-warehouse-extension-is-a-second-build-of-the-frontend) | San Warehouse Extension (`san_warehouse_extension`) helps Customer Service; built from `frontend/` as a second build that reuses its style and libraries; `dev_extension` stays in `typescripts/` |
| [its-parts-talk-through-connectrpc-service-worker](#its-parts-talk-through-connectrpc-service-worker) | the extension's pages call Connect services its service worker serves, through the owner's `@wargasipil/connectrpc-service-worker`; the first is `ShopeeOrderService.OrderInfo` — a Shopee order page URL in, the order out |
| [the-dev-copy-carries-san-remote](#the-dev-copy-carries-san-remote) | the DEV copy (`npm run dev`) also attaches to San Remote's hub — tabs, code in pages, and its own Connect services callable from Go / the CLI / an agent in the person's real browser; the staging build for CS stays as it is |
| [the-dev-copy-puts-serviceclient-in-the-page](#the-dev-copy-puts-serviceclient-in-the-page) | the DEV copy defines `window.serviceclient` on Seller Centre and localhost pages — every service-worker RPC callable from that page's DevTools console (`serviceclient.OrderInfo()`), each call logged — for debugging |
| [the-panel-lists-the-shopee-order-list](#the-panel-lists-the-shopee-order-list) | `ShopeeOrderService.ExtractOrderList` reads the Seller Centre order LIST page's orders; when the active tab is that page, the side panel lists them |
| [the-panel-marks-what-is-already-in-our-system](#the-panel-marks-what-is-already-in-our-system) | each Shopee order the side panel shows (list rows and the order card) carries its state in OUR system for the panel's team: the order's status when an order holds its number, else Draft when a draft does |

---

## the-san-warehouse-extension-is-a-second-build-of-the-frontend

> Owner, in revamp_dev's desktop chat (2026-12-02), opened on *"lets discuss about react typescript project on folder
> frontend"*: *"i need to create chrome extension, can it to be multientry ? and how the structure ?"*. Offered the PDC
> Developer Extension as its home: *"no PDC Developer is for developer, its something different, its for Help Customer
> Service."* · *"no, dev stay in typescripts folder"* · *"dont use name cs_extension, use san_warehouse_extension"*. Asked
> where it lives (A, recommended: inside `frontend/` as a second build of the same project, reusing its theme,
> components, query hooks, i18n, login and generated code; B: its own project `typescripts/san_warehouse_extension`,
> like `dev_extension`): *"why i ask it multi entry in frontend, because we can reuse style and lib inside it"* — **A**,
> as recommended.

**The verdict.** **San Warehouse Extension** (`san_warehouse_extension`) is a Chrome extension for **helping Customer
Service**, separate from the developer tool. It is built from **`frontend/`** as a second build (entry) of the web app's
own project, so it **reuses the app's style and libraries** instead of copying them. The PDC Developer Extension stays in
`typescripts/dev_extension`, untouched ([the-developer-extension-pushes-test-drafts](../development/workflow_decision.md#the-developer-extension-pushes-test-drafts)).

```mermaid
flowchart LR
  S["frontend/src — theme, components, features, i18n, gen"] --> APP["vite.config.ts — the web app, index.html"]
  S --> EXT["vite.extension.config.ts — San Warehouse Extension"]
  E["frontend/src/extension — its entries and screens"] --> EXT
  DEV["typescripts/dev_extension — PDC Developer Extension, separate and untouched"]
```

| | |
| --- | --- |
| what it is for | helping Customer Service (owner) — not a developer tool |
| its name | `san_warehouse_extension` (owner) |
| where it is built | `frontend/`, a second build of the web app's project (owner: *"reuse style and lib"*) |
| the developer extension | stays `typescripts/dev_extension`, untouched; no shared folder between them (owner) |
| ⚠ my spec — its files | `frontend/extension/` holds `manifest.json` and its HTML pages; `frontend/src/extension/` its code (`entries/`, `pages/<screen>/`, `platform.ts`). The web app never imports `src/extension/` |
| ⚠ my spec — reused as they are | `theme.ts`, `components/`, `features/` (the query hooks), `i18n/`, `gen/`, the login |
| ⚠ my spec — its build | its own `vite.extension.config.ts` (relative asset paths, Manifest V3), its own output; the web app's `vite.config.ts` unchanged |
| ⚠ my spec — what changes in the app's code | `transport.ts` takes its token and API address from one seam: the web app as today (session/local storage, `API_BASE_URL`), the extension from Chrome's extension storage and a setting. The extension's screens get their own router (an extension page has no web address for the app's browser router) |
| what is given up | a standalone extension project: a change in the app's shared code can break the extension, so its typecheck and build join the frontend's checks |

**What it amends** — [CLAUDE.md](../../../CLAUDE.md) *Frontend structure* (#199) gains `frontend/extension/` and
`src/extension/` once built.

**What it does NOT settle** — its first tool (asked next) and so which entries it has (popup, side panel, background,
content script); which marketplace sites it runs on; which roles may use it; its e2e coverage; how `san extension build`
names it.

⛔ Not built — nothing in `frontend/` builds an extension today; `san extension build` builds only `typescripts/dev_extension`.

🔄 *(2026-12-02)* **Its first tool turns the marketplace order page into a draft.** Asked what its first tool does (A,
recommended: CS has an order open on the marketplace, the extension reads the page and pushes it through
`OrderDraftPush` — the third-party app the order design waits for ([drafts-exist-only-for-the-third-party-app](../../business/order/context_decision.md#drafts-exist-only-for-the-third-party-app)),
whose drafts the draft card already captions *"Send By External Extension"*; B: a read-only lookup panel of stock and
order status while CS chats; C: create the real order from the page): *"A"*, as recommended. So it has a content script
(it reads the marketplace page) and a side panel; the courier text is mapped to our channel id by the extension
([the-app-converts-the-courier-to-a-channel-id](../../business/shipment/context_decision.md#the-app-converts-the-courier-to-a-channel-id)).
Still open: which marketplace first. ⛔ Not built — backlog #227.

🔄 *(2026-12-02)* **Shopee first.** Asked which marketplace the first page reader covers (A, recommended: Shopee — most
of the system's marketplace work is Shopee's, the settlement importer among it; B: TikTok Shop; C: Tokopedia): *"A"*, as
recommended. The reader is built from a real Shopee Seller Centre order page; real buyer data never enters this public
repo — its test fixtures carry made-up names, phones and addresses. ⚠ my spec — the build tool: plain Vite (as the web
app and `dev_extension`), the content script in its own one-file build; no extension plugin.

🔄 *(2026-12-02)* **It works in Chrome's side panel, opened from the popup.** Owner: *"can it our extension have
sidecontent like claude chat in browser. in popup add action open"*. So the extension's working surface is Chrome's
**side panel** (`chrome.sidePanel`, docked beside the page, as Claude's browser extension does), and the toolbar popup
carries an **Open** action that opens it (`chrome.sidePanel.open`, allowed only on the person's click) and closes
itself. ⚠ my spec — one panel per window, kept open while CS moves between tabs: on a Shopee order page it shows that
order, on any other page it says to open one; the popup also shows who is signed in and the API address.

🔄 *(2026-12-02)* **The frontend first, for the owner's review.** Owner: *"create the frontend first, i need review
it"*. So the popup (Open) and the side panel are built before the page reader: the side panel's order view takes a
typed Shopee order that only Storybook feeds (made-up data) until a real Shopee page arrives; the real build loads
unpacked and signs in against the local API. Review pictures: `D:/hermes/profiles/revamp_dev/accepts/q_san_warehouse_extension/`.

🔄 *(2026-12-02)* **Prototype built (227p) — awaiting the owner's review.** New files only: `frontend/vite.extension.config.ts`,
`frontend/extension/` (popup + side panel pages, `public/manifest.json`, icons), `frontend/src/extension/` (entries,
`platform.ts` — every `chrome.*` call —, `shopee/` types, courier match and push builder, its own `i18n/` resources,
`pages/popup`, `pages/sidepanel`). Checks: typecheck, `test:unit` 304/304 (11 new), stories 17/17, 15/15 mutants
killed; `vite build -c vite.extension.config.ts` → `build/extension/san_warehouse_extension/` loads unpacked in Chromium
with no errors, and its sign-in reaches the local API through the app's own token storage. ⚠ my spec, open to the
review: three stacked cards (the order, the page's products — `ProductListExternal` —, Send To); the courier matched by
the longest channel code/name inside Shopee's text; the shop pre-filled only when the team has one writable Shopee shop,
the warehouse the team's default, only the team required; the extension keeps its own current team; the Shopee order
address assumed `seller.shopee.co.id/portal/sale/order/<digits>` until a real page arrives. Pictures:
`D:/hermes/profiles/revamp_dev/accepts/q_san_warehouse_extension/` (README.md).

🔄 *(2026-12-02)* **The look is accepted.** Shown the 227p pictures (popup; the side panel's order, sent and every other
state, id + en) with the ⚠ my-spec choices listed — three stacked cards, the courier match, the shop/warehouse defaults,
only the team required, the header's language switch and sign-out — and asked *"A: accept as it is; B: change
something"*: *"A"*. Those choices stand. CLAUDE.md *Frontend structure* now names `frontend/extension/`,
`vite.extension.config.ts` and `src/extension/`.

🔄 *(2026-12-02)* **"Open the draft" stays on the person's first team.** Asked — for a CS member of several selling
teams, the panel's *Open the draft* link opens the web app on their first team, so a draft sent to another team shows as
not found (the web app reads `?team=` from a link only for the root team) — A, recommended: the web app also reads
`?team=` for a member, only for a team they belong to; B: keep it, the person switches team by hand: *"B"*, **against
my recommendation**. The web app's team handling is unchanged; the link carries `?team=` only when Root or the Administrator sent into a team they are not a member of (`platform.ts` `draftUrl`, as built in 227p).

🔄 *(2026-12-02)* **Its icon is the owner's storefront.** Owner, attaching `storefront-icon.zip`: *"use this as icon
reference"* — a white storefront (awning + shop front with a door) on a rose `#E11D48` rounded square. So the extension's
icons are the owner's own files, as given: `frontend/extension/public/icon-{16,32,48,128}.png` (the manifest's `icons`
and the toolbar's `default_icon` now list 16, 32, 48 and 128); the SVG sources sit in `frontend/extension/icon-source/`
(`icon-toolbar.svg` full-bleed for 16–48, `icon-store-128.svg` with the store's 16px padding). It replaces 227p's
house mark. The extension build loads them (`build/extension/san_warehouse_extension/`).

🔄 *(2026-12-02)* **The popup and the side panel carry the storefront too.** Asked what sits beside their title (A,
recommended: the same storefront mark, so the toolbar icon and the extension's screens match; B: keep the web app's
warehouse mark): *"A"*, as recommended. `src/extension/components/StorefrontMark.tsx` draws the toolbar icon's own
geometry and colours (rose `#E11D48`, white storefront) — not `currentColor` — in the popup's title and the panel's
header; `WarehouseMark` is no longer used by the extension. Typecheck green, the extension's 17 stories green; the 30
review pictures in `accepts/q_san_warehouse_extension/` re-shot with it.

✅ *(2026-12-02)* **Built — backlog #227 part b: `san extension build` builds it.** `go run ./tools/san extension build
[name]` takes `dev_extension` (the PDC Developer Extension, its steps unchanged) or `san_warehouse_extension`: the
frontend's own typecheck, then `vite.extension.config.ts` into `build/extension/san_warehouse_extension/`, packed into
`build/extension/san_warehouse_extension.zip` (manifest at the top, one copy). No name builds both, `dev_extension`
first, stopping at the first failure; an unknown name is refused naming both. ⚠ my spec — npm install in `frontend/` runs
only when `frontend/node_modules` is missing or with `--install`, never on a stale-time check (that folder is shared by
every builder and the tester). [tools/san/extension.go](../../../tools/san/extension.go), 4 new tests
(`TestExtensionBuildPicksByName`, `…RefusesAnUnknownName`, `…StopsAtTheFirstFailure`,
`TestSanWarehouseExtensionInstallsOnlyWhenNodeModulesIsMissing`), 8/8 mutants killed, `tools/san` green on Linux; a real
run per name, both zips open with `manifest.json` at their top ([docs/tools/san.md](../../tools/san.md#extension-build)).

🔄 *(2026-12-02)* **No `san extension watch`.** Asked how to load the extension for a development preview, then offered
the watch loop as a `san` command (A, recommended: `san extension watch san_warehouse_extension`; B: keep the node
line): *"no"* — B, **against my recommendation**. The dev loop stays `node node_modules/vite/bin/vite.js build --config
vite.extension.config.ts --watch` from `frontend/`, the unpacked folder loaded once from
`build/extension/san_warehouse_extension/`.

🔄 *(2026-12-02)* **`build/extension/san_warehouse_extension/` is the STAGING build.** Owner, on the offer to have
`npm run dev` rebuild the extension there: *"build/extension/san_warehouse_extension/ is for staging, not active live
reload development"*. So that folder (and its zip) is written only by `san extension build`; a development watch never
writes it — a dev build goes to a folder of its own. ⛔ Not decided yet: whether `npm run dev` watches the extension, and
the staging build's API address (today `san extension build` builds against the dev API `http://localhost:8080`).

🔄 *(2026-12-02)* **`npm run dev` also keeps the extension's DEV copy rebuilt.** Asked (owner: *"when npm run dev, can
it automatically watch extension too ? is it good idea ?"*) — A, recommended: yes, into a dev folder of its own
(`frontend/dist-extension/`, named *San Warehouse Extension (dev)*), the e2e dev servers skipping it; B: a separate
`npm run extension:watch`; C: neither: *"A"*, as recommended.

✅ *(2026-12-02)* **Built.** `extensionDevWatch` in [vite.config.ts](../../../frontend/vite.config.ts) starts
`vite build --config vite.extension.config.ts --mode development --watch` as a child beside the dev server, only when
[`shouldWatchExtension`](../../../frontend/src/extension/devWatch.ts) says so — started as `npm run dev` (also `san dev
run`), `VITE_API_URL` unset (every e2e dev server sets it), `SWX_WATCH` not `0` — so Storybook, vitest and the
tester's runs never start it. `vite.extension.config.ts` in development mode writes `frontend/dist-extension/`
(gitignored; source maps, no minify) and suffixes the manifest's names *" (dev)"*; any other mode is the staging build,
unchanged. The web app's dev server ignores `dist-extension/` (without it, each rebuild reloaded the web app's tab), and
[scripts/exit-with-parent.mjs](../../../frontend/scripts/exit-with-parent.mjs) ends the watcher when its dev server is gone
however it went. Checks: typecheck; 6 unit tests (`src/extension/devWatch.test.ts`); a real `npm run dev` built the
dev copy (*San Warehouse Extension (dev)*), rebuilt it on a save (~11 s) with no web-app reload; killing the dev server
alone ended the watcher; with `VITE_API_URL` set no watcher started; the staging build still writes the plain names. A
developer tool — no e2e.

🔄 *(2026-12-02)* **The staging copy is built against the dev API by default; `--api` picks another server.** Asked which
server the staging copy talks to (today `san extension build` builds it against the dev API `http://localhost:8080`) —
A, recommended: the staging server `http://localhost:8095`; B: keep the dev API; C: an `--api <address>` option, the
staging server by default: *"B and we can build with C option"* — B **against my recommendation**, plus C's option with
the DEFAULT staying the dev API.

✅ *(2026-12-02)* **Built.** `san extension build san_warehouse_extension --api <address> [--web <address>]`
([tools/san/extension.go](../../../tools/san/extension.go)): no flag → the dev API and the dev web app (`:5174`) as
before; `--api` → the extension's `VITE_API_URL`, and *Open the draft* follows it unless ⚠ my spec `--web` names the web
app (a server that serves both, as the staging exe on `:8095` does, needs only `--api`); a NON-local API's origin joins
the built manifest's `host_permissions` (⚠ my spec — [buildManifest.ts](../../../frontend/src/extension/buildManifest.ts)
`withApiHost`, so the panel reaches it without CORS); refused with `dev_extension` alone, and for an address that is not
http(s) with a host. The build prints `API: … · Open the draft: …`. Checks: 3 new Go tests (8 extension tests green), 4/4
mutants killed (the `--web` default, the dev-only refusal, the env reaching vite, the scheme check), 4 new unit tests of
the manifest; real runs: `--api http://localhost:8095` put `:8095` in the bundle, a non-local API reached
`host_permissions`, and the plain build (left in `build/extension/`) is back on `:8080` ([docs/tools/san.md](../../tools/san.md#extension-build)).

🔄 *(2026-12-02)* **The panel's sign-out button becomes Settings — the endpoint and Sign out live there.** Owner: *"can
we change sign out button in side content to setting, and inside setting we can configure endpoint and logout"*. So the
side panel header's sign-out icon becomes a **Settings** (⚙) button; Settings holds the **server address** and **Sign
out**. ⛔ Not built — backlog #227 part c.

| | |
| --- | --- |
| the button | the header's sign-out icon → a Settings ⚙ icon button; the language switch stays beside it (owner) |
| ⚠ my spec — reached when | on EVERY panel state, signed out too: the address must be set before signing in to another server |
| ⚠ my spec — the view | Settings replaces the panel's content, a back ← returns (the panel is ~400px wide: no dialog over it) |
| ⚠ my spec — the server | **API address** (empty = the build's address, shown as the placeholder) and **Web app address** for *Open the draft* (empty = the API address when one is set, else the build's — the same rule as `san extension build --api/--web`); Save checks an http(s) address with a host; *Use the build's address* clears both |
| ⚠ my spec — saving a new API address | signs out (a session belongs to one server) and reloads the panel; a NON-local address asks Chrome for that site's access on the Save click (manifest `optional_host_permissions` for http/https), refused → not saved, said so |
| ⚠ my spec — account | who is signed in + **Sign out**; absent when signed out |
| ⚠ my spec — where it is kept | the extension's own localStorage (popup and panel share it); the popup's API line shows the address in use. The app reads it through ONE seam in `src/api/apiBase.ts` that only the extension's build switches on — the web app's address rule is unchanged |

✅ *(2026-12-02)* **Built — #227 part c, awaiting the owner's review.** The panel header's sign-out icon is a ⚙ Settings
button (*Settings* / *Pengaturan*) on every panel state, signed out and loading included; the language switch stays.
Settings replaces the panel's content (← returns; the order view stays loaded under it). **Server** card: *API address*
and *Web app address* (empty = the build's, shown as placeholders; the web app follows the API, as `san extension build
--api/--web`), the addresses in use, **Save** (off until a field differs) and **Use the build's address**. A new
non-local API address asks Chrome for that site on the Save click (manifest `optional_host_permissions`; refused →
nothing saved, said so); a new API address then signs out and reloads the panel; only the web address → neither.
**Account** card (signed in): the person + **Sign out**. The popup's API line shows the address in use. Rules in
[servers.ts](../../../frontend/src/extension/servers.ts); the one shared-file change, [apiBase.ts](../../../frontend/src/api/apiBase.ts),
reads the saved address only when the extension's build defines `VITE_SWX` — the web app, Storybook and vitest are
unchanged (its bundle carries none of it). Checks: typecheck; unit 331/331 (19 new); extension stories 29/29 (12 new),
the web app's API-address stories unchanged 29/29; 12/12 unit and 16/16 story mutants killed; the real build loaded in
Chromium saved `http://localhost:8095` and sent every request there (a stand-in server on :8095). Test id
`swx-panel-sign-out` removed (no spec uses it), `swx-panel-settings` + `swx-settings-*` added. Pictures 16–22 in
`accepts/q_san_warehouse_extension/`, 01–15 re-shot with the new header.

🔄 *(2026-12-02)* **The Settings look is accepted.** Shown pictures 16–22 (the header's ⚙, Settings signed in and out,
an invalid address, Chrome refusing, a saved address, the popup showing it) with the ⚠ my-spec choices listed — ← and
the title replacing the header's title, the order kept under Settings, Save off until a change, *Use the build's
address* at once, a new API address signing out and reloading, Sign out a red outline with no confirm — and asked *"A:
accept as it is; B: change something"*: *"A"*. Those choices stand.

🔄 *(2026-12-04)* **Its parts talk through the owner's `connectrpc-service-worker`; the first service is `ShopeeOrderService.OrderInfo`** (a Shopee order page URL in, the order out) — [its-parts-talk-through-connectrpc-service-worker](#its-parts-talk-through-connectrpc-service-worker).

---

## its-parts-talk-through-connectrpc-service-worker

> Owner, in revamp_dev's desktop chat (2026-12-04), opened on *"lets talk about san warehouse extension"*, after having
> his package added as the submodule `typescripts/packages/connectrpc-service-worker`: *"this extension use
> connectrpc-service-worker"* · *"for first step, add service ShopeeOrderService, and it can get OrderInfo suply with
> url"*, then gave a real Seller Centre order link (`https://seller.shopee.co.id/portal/sale/order/<digits>` — its number
> stays out of this public repo).

**The verdict.** The San Warehouse Extension's own parts talk to its **service worker** through the owner's package
**`@wargasipil/connectrpc-service-worker`**: the service worker serves Connect services, and the side panel (later the
popup and a content script) call them with typed clients over `chrome.runtime` ports — no hand-written
`chrome.runtime.sendMessage` switch. Its first service is **`ShopeeOrderService`**: **`OrderInfo`** takes a Shopee
Seller Centre order page's **URL** and answers with that order's information.

| | |
| --- | --- |
| the package | `@wargasipil/connectrpc-service-worker` (the owner's), from the submodule `typescripts/packages/connectrpc-service-worker` (owner) |
| the first service | `ShopeeOrderService.OrderInfo` — the caller supplies the order page's URL (owner) |
| the order page's address | `https://seller.shopee.co.id/portal/sale/order/<digits>` — the owner's link confirms 227p's ⚠ assumption (`isShopeeOrderUrl`) |
| ⚠ my spec — the contract | `proto/san_warehouse_extension/shopee/v1/shopee_order.proto`, package `san_warehouse_extension.shopee.v1`: a contract the EXTENSION serves, kept beside `san.remote.v1` and never mounted on the app server; one buf module and one `buf generate`, as for every proto (its Go stubs are generated too, unused) |
| ⚠ my spec — OrderInfo | request `url` (required; not a Seller Centre order page → `invalid_argument`); answer `order`: `order_id` (the URL's digits) plus the fields the panel's `ShopeeOrderRead` holds — order number, buyer username, recipient name and phone, address parts, lines, platform total, ordered at, ship by, courier — each set only when Shopee showed it |
| ⚠ my spec — this first step | the service worker serves `OrderInfo` and answers with the order id from the URL; the order's other fields come with the page reader, built from the real page next |
| ⚠ my spec — its caller | the side panel calls `OrderInfo` with the active tab's URL through `createServiceWorkerTransport()` and shows today's *not read yet* state until the reader fills the fields. The warehouse API (sign-in, lists, `OrderDraftPush`) stays a direct HTTP call from the panel, as built — the login and Settings seams unchanged |
| ⚠ my spec — how `frontend/` loads the package | a Vite alias + tsconfig `paths` to the submodule's `src/` (as `dev_extension` reads `@gen`) and `resolve.dedupe` for `@connectrpc/connect` and `@bufbuild/protobuf` (the package README's rule): no build step, no second `node_modules`. Only the extension's code imports it |
| ⚠ my spec — Connect upgrade | the package needs `@connectrpc/connect` 2.3 or newer and `frontend/` runs 2.1.2: `@connectrpc/connect` and `@connectrpc/connect-web` go to `^2.3` together — the web app's transport too |
| what is given up | the service worker stops being a three-line stub: the order view depends on it, so its routes get unit tests through `createRouterTransport` |

**What it amends** — [the-san-warehouse-extension-is-a-second-build-of-the-frontend](#the-san-warehouse-extension-is-a-second-build-of-the-frontend):
the extension's parts reach each other through this package, not ad-hoc `chrome.runtime` messages.

**What it does NOT settle** — how the service worker reads the order (the page in an open tab, or the data Shopee's
own page loads): that waits on seeing the real page; the extension's e2e coverage.

⛔ Not built — backlog #243.

🔄 *(2026-12-04)* **OrderInfo reads the order by opening it in a new tab of the same browser, then closing it.** Owner, on how the order's fields get read: *"can it remote current browser ? open new tab and get the data and close it"*. So the service worker opens the URL it was given in a new tab of the browser it runs in (the person's own, signed in to Seller Centre), reads the order there and closes the tab — the caller needs no tab of its own open. ⚠ my spec: an inactive tab in the last-focused window (it never takes the focus; Chrome shows it in the tab strip for those seconds — a truly hidden tab does not exist); the read waits for the order on the page up to 30 s, else `deadline_exceeded`; the tab is closed on every path, failure and cancel included; a page that lands on Seller Centre's login → `unauthenticated`; one tab per call; the manifest gains `scripting` (no install warning; the `seller.shopee.co.id` host access is already there). What is read on the page waits on seeing a real order page once (asked).

🔄 *(2026-12-04)* **The tab is read the way San Remote reads Seller Centre.** Owner, pointing at his San Remote package (`github.com/Vaziria/san_knowledge`, `golang/packages/san_remote`): *"learn from this for remoting my browser"*. San Remote drives his own signed-in browser and reads Seller Centre through Seller Centre's OWN JSON endpoints, called from inside the page (`sites/shopee/shopee.js` `api()`: `fetch` with the page's cookies and the `SPC_CDS` cookie's value in the query, `SPC_CDS_VER=2`), in a background tab — not by scraping the screen. So OrderInfo's reader runs that way in the tab it opened; which endpoint carries an order is read from a real order page (next). ⚠ my spec, following San Remote's convention: not signed in to Seller Centre → `failed_precondition` with the reason (San Remote's `ErrNotSignedIn`), replacing the `unauthenticated` above; the reader polls with timers, never animation frames (a background tab gets none).

✅ *(2026-12-04)* **Built — backlog #243.** The service worker serves `ShopeeOrderService.OrderInfo` through `@wargasipil/connectrpc-service-worker` (`serveServiceWorker` at the top level of [entries/background/main.ts](../../../frontend/src/extension/entries/background/main.ts)), its routes in [services/shopeeOrder.ts](../../../frontend/src/extension/services/shopeeOrder.ts): an address that is not a Seller Centre order page → `invalid_argument`, no tab; else the order opens in an inactive tab of the last-focused window, the read waits for it to finish loading, the reader runs in it (`chrome.scripting.executeScript`, [shopee/pageReader.ts](../../../frontend/src/extension/shopee/pageReader.ts)) the San Remote way — Seller Centre's own JSON API with the page's `SPC_CDS`, timers only — and the tab is closed on every path. Landing off `/portal/sale/order/`, or no session (`/api/selleraccount/shop_info/` not answering `code: 0`, San Remote's check) → `failed_precondition` *not signed in to Seller Centre (…)*; 30 s → `deadline_exceeded`; a cancel closes the tab. ⛔ The reader reads no order field yet — which endpoint carries an order waits on a real page —, so the answer is `order_id` (the URL's digits) alone. Contract: [shopee_order.proto](../../../proto/san_warehouse_extension/shopee/v1/shopee_order.proto). The side panel asks it for the active tab's order page (`usePanelPage`, a query keyed by the address, `retry: false` — each try opens a tab; ⚠ my spec: only while someone is signed in) through one transport seam ([services/serviceWorkerTransport.tsx](../../../frontend/src/extension/services/serviceWorkerTransport.tsx) — stories hand it `createRouterTransport` over the same routes) and draws the answer on today's states ([shopee/orderInfo.ts](../../../frontend/src/extension/shopee/orderInfo.ts)): the id only → *not read yet*, unchanged on screen (the id on `swx-panel-unread-order`'s `data-order-id`); an answer with Shopee's order number → the order; a failure → *not read yet*, logged. `frontend/` loads the package from the submodule's source — a Vite alias + `resolve.dedupe` in `vite.extension.config.ts` and `vitest.unit.config.ts`, tsconfig `paths` (also pinning the package's own Connect/protobuf imports to `frontend/node_modules`) —; only `src/extension/` imports it. `@connectrpc/connect` and `@connectrpc/connect-web` 2.1.2 → 2.3.0; the manifest gains `scripting`; `draftUrl` moved from `platform.ts` to `servers.ts` (the worker imports `platform.ts`, which must not load `api/apiBase.ts`'s `window`). Checks: typecheck; unit 387/387 (32 new: the URL parser, the routes over a fake `chrome`, the reader over a fake page, the package's own ports, the mapping); the web app's build carries no package; extension stories 35/35 (6 new); 22/22 unit and 6/6 story mutants killed; the built extension in a real Chromium with Seller Centre answered by a local stub (no outside host reachable): order 123456789 → the worker's tab opened, read and closed, the panel holding the id; a product page → no call; a login redirect and a missing session → `failed_precondition`, the tab closed.

🔄 *(2026-12-04)* **San Remote is a submodule for developing the extension.** Owner: *"make in backend/pkgs/san_remote, its submodule from https://github.com/wargasipil/san_remote so it can use by extension for developing"*. `backend/pkgs/san_remote` is the owner's browser bridge (`github.com/wargasipil/san_remote`, its own Go 1.26 module + `cli/` module + its Chrome extension): a DEVELOPMENT tool — `san_remote serve` and its extension let the extension's work be tried against the person's own signed-in browser (reading a real Seller Centre order page). Nothing in revamp imports it: root `./...` never enters a nested module, the root stays Go 1.25, and the gitlink stays out of e2e snapshots and commits until the owner's go or a slice that imports it.

🔄 *(2026-12-04)* **The dev copy carries San Remote** — [the-dev-copy-carries-san-remote](#the-dev-copy-carries-san-remote).

🔄 *(2026-12-04)* **OrderInfo reads the order from Seller Centre's `get_one_order`.** Owner: *"can we build feature to get order detail with extension ?"* → reading a real order through San Remote (*"A"*), done through the dev copy attached to the hub, values masked inside his browser — only key paths and value PATTERNS were read, nothing of the order enters this repo. The order page loads it from `GET /api/v3/order/get_one_order?order_id=<the URL's digits>` (+ `SPC_CDS`, `SPC_CDS_VER=2`); the isolated-world `fetch` the reader already makes answers it (`code: 0`). ⚠ my spec — the mapping: `order_sn` → order number; `buyer_user.user_name` → buyer; `buyer_address_name` / `buyer_address_phone` → recipient and phone; `shipping_address` (ONE comma-separated string: the typed street parts, then the region dataset's UPPERCASE parts, `ID`, the 5-digit postcode) → the address parts from the end — postcode, provinsi, kabupaten, kecamatan, desa when a fourth uppercase part is there, the rest the line; `order_items[]` → lines (`product.name`, `item_model.name` as the variation, `amount`, `order_price` in whole rupiah); `total_price` → what the buyer paid; `create_time` / `ship_by_date` (unix seconds, 0 = not set) → ordered at / ship by; the courier `fulfillment_carrier_name`, else `checkout_carrier_name`, else `actual_carrier`. **Shopee masks** the recipient, phone and street with `*` on some orders (an unpaid one did): a value carrying `*` counts as not shown, so the panel says so and no draft stores asterisks — the uppercase region parts and the postcode stay. A `code` other than 0 → `not_found` with Shopee's message.

✅ *(2026-12-04)* **Built — backlog #256: OrderInfo reads the order from `get_one_order`.** The reader ([shopee/pageReader.ts](../../../frontend/src/extension/shopee/pageReader.ts)), after its sign-in check, asks `GET /api/v3/order/get_one_order` for the URL's digits through its own `api()` (the page's cookies, `SPC_CDS`, `SPC_CDS_VER=2`) and hands back only the fields the mapping reads, raw; the mapping is a pure function, [shopee/getOneOrder.ts](../../../frontend/src/extension/shopee/getOneOrder.ts) `readOfGetOneOrder`, run in the service worker, as the 🔄 above: `shipping_address` split on commas from the end — a 5-digit postcode, then `ID` dropped, then at most four UPPERCASE parts (a capital letter and no small one) as provinsi, kabupaten, kecamatan and desa, the parts before them joined as the street line; `item_model.name` "" → no variation; `total_price` / `order_price` strings of digits only (a blank, a mask or letters → absent, never 0); `create_time` / `ship_by_date` 0 → absent; the courier the fulfilment, else the checkout, else the actual carrier. Masked = not shown: any text carrying `*` is absent, and a masked address part drops alone, never read as a region part. ⚠ my spec — the order card says a missing street inside the address (*Street not on the page* / *Jalan tidak ada di halaman*, `swx-missing-address-line`) when Shopee showed region parts but no street. ⚠ my spec — a bundle's `item_list` is not read: its parent line stays as it is (no sample yet). `get_one_order` answering a code other than 0, or not JSON → `not_found` *Seller Centre does not give order <digits> (<code> <message>)*, which the panel shows as not read, logged. OrderInfo answers the whole `ShopeeOrder` (no proto field added — only its OrderInfo comment rewritten); the side panel draws it on the order card as built, and *Send as Draft* stays on with a field missing — a masked order's draft goes with the recipient, the phone and the street empty, no asterisk. Checks: typecheck; `test:unit` 460/460 (the mapping, the reader over a fake page, the routes over a fake `chrome` with whole, masked and refused answers); the extension's stories 39/39 (Active Tab's order now fed through `get_one_order`: the card filled and masked, id + en, and the refused order); 23/23 unit and 5/5 story mutants killed (the uppercase run, the `*` rule, the courier order, the 0 date among them); `san extension build san_warehouse_extension` and a development build green; the built extension in a real Chromium with Seller Centre answered by a local stub (no outside host reachable): a made-up paid order → the card filled, a masked one → recipient, phone, street and ship-by not on the page and no asterisk on screen, a refused one → `not_found`, not read yet — each tab opened and closed.

🔄 *(2026-12-04)* **The `*` rule covers only the buyer's own details** (the recipient, the phone, the address parts — what Shopee masks); the order number, the username, a listing's title and variation and the courier keep a `*` as text (titles such as "Kaos *Promo*" exist) — the #256 builder's finding, settled by revamp_dev (`textOf` beside `shown` in `shopee/getOneOrder.ts`). Checked on the owner's real unpaid order through his browser (patterns only): order number, buyer, region parts + postcode, the line (title, quantity, price), total, ordered-at and courier read; recipient, phone and the masked street part unset; ship-by unset (unpaid).

🔄 *(2026-12-04)* **`ShopeeOrderService.ShopUsername` — the signed-in shop's Shopee username.** Owner: *"in ShopeeOrderService add rpc ShopUsername, its get shopee username"*. Read from Seller Centre's own account reads (the ones San Remote's `status` uses), their shape read once in the owner's browser, patterns only: `GET /api/selleraccount/user_info/` → `data.user_name` (the username, lowercase), `data.user_id`; `GET /api/selleraccount/shop_info/` → `data.shop_id`, `data.name` (the shop's name), `data.shop_region`. ⚠ my spec: an empty request; the answer `username` (required) plus `shop_id` and `shop_name` when Shopee gives them; read in a Seller Centre tab already open (no new tab), else in a background tab of `https://seller.shopee.co.id/` opened and closed as OrderInfo does; not signed in → `failed_precondition`; no screen shows it yet — it is callable from the panel's code, Go through the hub and `shopeeOrderServiceClient.ShopUsername()`. Backlog #261.

🔄 *(2026-12-04)* **OrderInfo carries the parcel's tracking.** Owner: *"make order info extract tracking too, use this sample …/portal/sale/order/249990775257653"*. Read in his browser, patterns only: the order page's "Informasi Jasa Kirim" shows `# <resi>` = `get_package` → `data.order_info.package_list[].third_party_tn` (A9{11}A on the sample — not `consignment_no`, Shopee's own number, A9{13}), then the newest tracking line and its time = `package_list[].tracking_info[]` (`description`, `ctime`; 12 on the sample, the same list `/api/v3/logistics/get_logistics_tracking_history` gives). `GET /api/v3/order/get_package?order_id=<digits>` + `SPC_CDS`, code 0. ⚠ my spec: `ShopeeOrder.tracking` — one per package (`split_up` orders have several; the sample has one): `number` (`third_party_tn`, else `consignment_no`; a package with neither is left out — an unshipped order has none), `latest` + `latest_at` (the newest `tracking_info` by `ctime`); the order card shows "Resi" + the newest line; it is NOT sent with Kirim — no order or draft in our system holds a resi yet (that would be its own decision). Backlog #264.

✅ *(2026-12-04)* **Built — backlog #261: `ShopeeOrderService.ShopUsername`.** Contract: `rpc ShopUsername(ShopUsernameRequest) returns (ShopUsernameResponse)` in [shopee_order.proto](../../../proto/san_warehouse_extension/shopee/v1/shopee_order.proto) — an empty request; the answer `username` (always set), `optional int64 shop_id`, `optional string shop_name`. The route ([services/shopeeOrder.ts](../../../frontend/src/extension/services/shopeeOrder.ts)) reads in a Seller Centre tab already open — any `https://seller.shopee.co.id/*` page, the active one first, never opened or closed (`BackgroundTabs.find` in [platform.ts](../../../frontend/src/extension/platform.ts) also takes a whole site now, written as a match pattern, `https://<host>/*`) — else in a background tab of `https://seller.shopee.co.id/` opened and closed as OrderInfo's; ONE helper, `readWhereShownElseNewTab`, serves ExtractOrderList and ShopUsername (#259's inline read moved into it as it was). The reader ([shopee/accountReader.ts](../../../frontend/src/extension/shopee/accountReader.ts) — serialised, timers only) makes the order reader's sign-in check (`shop_info` answering code 0), then `GET /api/selleraccount/user_info/`, and hands back only `user_info`'s code, message and `user_name` and `shop_info`'s `shop_id` and `name`; the pure mapping ([shopee/shopAccount.ts](../../../frontend/src/extension/shopee/shopAccount.ts) `shopUsernameOf`): username ← `user_info.data.user_name`, trimmed; ⚠ my spec — `user_info` answering a code other than 0 → *not signed in to Seller Centre (the account does not read (<code> <message>))*, no username → *not signed in to Seller Centre (Seller Centre names no user)*, both `failed_precondition`; shop id ← `shop_info.data.shop_id` when a whole number above 0, shop name ← `shop_info.data.name`, trimmed, blank → unset; a `*` stays text (the shop's own account, nothing masked). No session → `failed_precondition` as OrderInfo; 30 s → `deadline_exceeded`; a cancel closes a tab it opened. It is in the served list by itself: `shopeeOrderServiceClient.ShopUsername()` in the dev copy (called bare it sends `{}`) and a method of the hub's worker service; no screen shows it. Checks: typecheck; `test:unit` 576/576 (the mapping; the reader beside the order reader on the same signed-out pages; the route through `createRouterTransport` over a fake `chrome` — an open Seller Centre tab read with no tab opened, none → opened and closed; the served-list and page-client tests extended); extension stories 54/54; 18/18 unit mutants killed; `buf lint` / `buf build` / `buf generate` (only shopee_order's generated files changed); `go build` / `go vet`; `san extension build san_warehouse_extension`; a real-Chromium smoke of the dev copy against a local stub Seller Centre with made-up account values (the open tab read in place; with none, Seller Centre's home opened and closed; signed out → `failed_precondition`).

✅ *(2026-12-04)* **Built — backlog #264: OrderInfo carries the parcel's tracking, and the order card shows it.** Contract: `ShopeeOrder.tracking` (field 12, `repeated ShopeeOrderTracking`: `number`, `optional latest`, `optional int64 latest_at`) in [shopee_order.proto](../../../proto/san_warehouse_extension/shopee/v1/shopee_order.proto), OrderInfo's comment saying a failed `get_package` never fails the call. The reader ([shopee/pageReader.ts](../../../frontend/src/extension/shopee/pageReader.ts)), once `get_one_order` has answered `code: 0`, asks `GET /api/v3/order/get_package` for the same digits through the same `api()` (the page's cookies, `SPC_CDS`, `SPC_CDS_VER=2`) and hands back each `package_list[]` entry's `third_party_tn`, `consignment_no` and `tracking_info[]` (`ctime`, `description`) raw; a refused order asks no `get_package`. ⚠ my spec, as the 🔄 above: a `get_package` that answers a code other than 0, an answer that is not JSON, or the call itself throwing leaves the packages out — the order is answered all the same, with no tracking. The mapping is pure, [shopee/getPackage.ts](../../../frontend/src/extension/shopee/getPackage.ts) `trackingOfGetPackage`, run in the service worker: one entry per package in Shopee's order; the number `third_party_tn`, else `consignment_no`, trimmed — a package with neither left out (an unshipped order: empty); `latest` / `latest_at` the `tracking_info` entry with the greatest `ctime` (a whole number above 0, the first of equal ones; the list is not trusted to be sorted), its description trimmed — blank → unset; a `*` in a resi or a line stays text. The side panel reads it into `ShopeeOrderRead.tracking` ([shopee/orderInfo.ts](../../../frontend/src/extension/shopee/orderInfo.ts)) and the order card ([OrderCard.tsx](../../../frontend/src/extension/pages/sidepanel/components/OrderCard.tsx)) draws, under the courier, per package **Resi** (`swx:panel.order.resi` — "Resi" in en and id; the extension's en had no word for it) and the number as a copy button (`CopyText`, as the order number), then the newest line and its time (`formatUnixDateTime`, the card's date format), muted — test ids `swx-tracking-<n>`, `-number`, `-latest`, `-at`; no tracking → no row. Kirim is unchanged: the draft has no field for a resi, and a story pins that the push carries neither the number nor the line. Checks: typecheck; `test:unit` 608/608 (the mapping, the reader over a fake page with `get_package` refusing, erroring and throwing, the routes over a fake `chrome` — the real reader too — and the panel mapping); the extension's stories 71/71 (*Extension/Side Panel/Tracking*: one package, two, none — id + en; Active Tab's shipped order through OrderInfo); 18/18 unit and 9/9 story mutants killed (the `third_party_tn`-first order, the newest-by-ctime pick, the failure tolerance among them); `san extension build san_warehouse_extension` and a development build green; the built dev copy in a real Chromium with Seller Centre answered by a local stub (no outside host reachable, the hub link on a local dead end, never 7476): `shopeeOrderServiceClient.OrderInfo()` on a made-up shipped order → the made-up resi and the newest line, two packages → two, unshipped → none, `get_package` refusing or answering HTTP 500 → the order still answered without tracking — each tab opened and closed; the panel's card showing Resi.

🔄 *(2026-12-05)* **The draft carries no resi — CS copies it from the card.** Correction to the tracking line above: an ORDER does hold a resi — `Order.receipt_code` (`orders.receipt`), written at create (the order form's field, `OrderCreateRequest.receipt_code`) and editable until handover (the-seller-edits-the-resi-until-handover); only the DRAFT has none. Owner asked *"is order draft already get tracking ?"* — no; offered A (a `receipt_code` on the draft, sent by Kirim / Perbarui Draf, prefilled in the form, carried into the order at placing) or B (leave it). Owner chose **B**: Kirim sends no resi; the person copies it off the order card's Resi row (its copy button) into the order form when placing.

---

## the-dev-copy-carries-san-remote

> Owner, in revamp_dev's desktop chat (2026-12-04): *"can san remote extensuion functionality add to san warehouse
> extension ?"* — asked *"Which builds get it? A: dev copy only (recommended) · B: every build, CS staff included · C: keep
> them separate"*: *"A"*.

**The verdict.** The San Warehouse Extension's **development copy** — the one `npm run dev` rebuilds into
`frontend/dist-extension/` (`vite.extension.config.ts` in development mode) — also does what the San Remote extension
does: it attaches to San Remote's hub (`san_remote serve`, the submodule `backend/pkgs/san_remote`), runs the hub's tab
commands and JavaScript in the person's own signed-in browser, and announces its own Connect services (first
`ShopeeOrderService`) as hub **worker services**, so Go, the `san_remote` CLI or an agent can call `OrderInfo` in that real
browser. One extension during development instead of two. The build CS staff get (`san extension build
san_warehouse_extension`, `build/extension/`) is unchanged: no `userScripts`, no access to every site, no hub.

| | |
| --- | --- |
| which builds | the dev copy only (owner, A) — never the staging / CS build |
| the San Remote code | used from the submodule `backend/pkgs/san_remote/extension/src/` (its `background/` modules), not copied (my recommendation he took with A) |
| the hub | `san_remote serve --extension-id <the dev copy's id> --extension-id kmlmiiljeiakjbilabmpdiegmoagkmkg` — the hub admits other extensions by id |
| ⚠ my spec — the entries | two service-worker entries: the CS build's as today, the dev copy's = the same + San Remote's attach loop; `vite.extension.config.ts` picks by mode, so the CS bundle carries no San Remote code |
| ⚠ my spec — the manifest | the dev copy adds `userScripts` + `alarms` and host access to every site (`<all_urls>`, as San Remote has); the person turns on **Allow User Scripts** on its card for the JavaScript commands |
| ⚠ my spec — what it serves | the hub's RemoteService commands (tabs, open, navigate, close, focus, screenshot, exec) and our own services as worker services; NOT San Remote's RemoteService to loopback websites, nor its popup / side panel / debug panel |
| ⚠ my spec — the hub address | San Remote's own setting (default `http://127.0.0.1:7476`); no new screen — the service worker's console logs the link |
| ⚠ my spec — protobuf | San Remote's generated TypeScript needs `@bufbuild/protobuf` 2.17: `frontend/` moves `@bufbuild/protobuf` and `@bufbuild/protoc-gen-es` from 2.12.1 to 2.17 together (the repo's pin rule) and `buf generate` re-stamps every generated TS file; `typescripts/dev_extension` (it reads `frontend/src/gen`) follows to 2.17 |
| what is given up | the dev copy can be driven by any program on the developer's machine (San Remote's own trade-off: loopback only, its extension-id guard) |

**What it does NOT settle** — the order reader itself (next, once the real page's data is read through this); a San
Remote status line in the panel; any of this in the CS build.

⛔ Not built — backlog #253.

✅ *(2026-12-04)* **Built — backlog #253.** The dev copy has its own service worker: [entries/background/dev.ts](../../../frontend/src/extension/entries/background/dev.ts) = the CS build's [main.ts](../../../frontend/src/extension/entries/background/main.ts) as it is (our ONE `serveServiceWorker`) + San Remote's attach loop rebuilt around our routes in [sanRemote/hubLink.ts](../../../frontend/src/extension/sanRemote/hubLink.ts) (San Remote's `index.ts` is never imported — it starts its own `serveServiceWorker`): `BrowserService.Attach` announcing `san_warehouse_extension.shopee.v1.ShopeeOrderService` as a worker service, the hub's tab and JavaScript commands carried out by San Remote's own `carryOut`, `rpc_call`s served by its `tunnel.ts` `serveCall` through `createCallHandler` over our `shopeeOrderRoutes()`, ping / backoff (1 s doubling to 30 s) / the `reattach` alarm (every 30 s) / attaching again when San Remote's `server` or `name` setting changes; the link's state goes to the service worker's console (*San Remote: attached to … serving …*). San Remote's code comes from the submodule's source through the alias `@san_remote/extension` → `backend/pkgs/san_remote/extension/src` (vite.extension.config.ts, vitest.unit.config.ts, tsconfig `paths`), nothing copied and nothing edited inside it. `vite.extension.config.ts` picks the entry by mode ([buildManifest.ts](../../../frontend/src/extension/buildManifest.ts) `isDevCopy`, `backgroundEntry`), both emitted as `background.js`; the dev manifest adds `userScripts`, `alarms` (`storage` was there) and `<all_urls>` — the CS manifest is byte-identical to `extension/public/manifest.json`, as before, and the CS bundle carries no San Remote code. `@bufbuild/protobuf` and `@bufbuild/protoc-gen-es` moved 2.12.1 → 2.17.0 (every generated TS file re-stamped, nothing else), `typescripts/dev_extension` to 2.17.0. To use it: restart `npm run dev` once (its watch keeps the config it started with), reload *San Warehouse Extension (dev)* on chrome://extensions, turn on **Allow User Scripts** on its card (for `exec`), and run `san_remote serve --extension-id <its id> --extension-id kmlmiiljeiakjbilabmpdiegmoagkmkg`. Checked in a real Chromium against a hub built from the submodule (no outside network): `san_remote browsers` lists it with ShopeeOrderService, `tabs` / `open` / `exec 'return document.title'` / `close` work, and a Connect JSON POST of `OrderInfo` to the hub answers `{"order":{"orderId":"<digits>"}}` with its tab opened and closed. ⛔ Still not built: the order reader (next, through this).

🔄 *(2026-12-04)* **The dev copy also puts `window.serviceclient` in Seller Centre and localhost pages** — [the-dev-copy-puts-serviceclient-in-the-page](#the-dev-copy-puts-serviceclient-in-the-page).

🔄 *(2026-12-04)* **The dev copy leaves out the optional hosts.** The owner loading it: *"Optional permission 'https://*/*' is redundant with the required permissions; this permission will be omitted."* `<all_urls>` covers the CS manifest's `optional_host_permissions` (`http://*/*`, `https://*/*` — how a server saved in Settings is asked for), so `devManifest` drops them when it adds `<all_urls>`: Chrome omitted them anyway, so nothing changes but the warning; a Settings server is already granted in the dev copy. The CS build keeps them, byte-identical.

---

## the-dev-copy-puts-serviceclient-in-the-page

> Owner, in revamp_dev's desktop chat (2026-12-04): *"can it inject to window page. like window.serviceclient.OrderInfo
> so i have debug ability when something wrong"* — asked where: *"A: Seller Centre and localhost pages only
> (recommended) · B: every site · C: no page injection, only the extension's own consoles"*: *"A"*.

**The verdict.** The San Warehouse Extension's **dev copy** puts a debugging client on the page's own `window`:
`window.serviceclient`, with one method per RPC its service worker serves — today `serviceclient.OrderInfo(...)` — so a
developer opens the Seller Centre tab's DevTools and calls the same service the side panel calls, seeing what it
answers. Only on Seller Centre (`https://seller.shopee.co.id/*`) and pages on this computer (`localhost`,
`127.0.0.1`); never on any other site, never in the CS build.

| | |
| --- | --- |
| which builds | the dev copy only (as `the-dev-copy-carries-san-remote`) — the CS build's manifest and files unchanged |
| which pages | `https://seller.shopee.co.id/*`, `http://localhost/*`, `http://127.0.0.1/*` (any port) (owner, A) |
| the name | `window.serviceclient.<Rpc>` — his words: `window.serviceclient.OrderInfo` (owner) |
| ⚠ my spec — the call | takes the request as plain JSON (`{ url }`) and answers the response as plain JSON; `OrderInfo()` with no argument on an order page reads the page it is called on |
| ⚠ my spec — errors | a failed call rejects with an `Error` carrying the Connect `code` name and Shopee's / the service's message |
| ⚠ my spec — the log | every call logs one collapsed console group: method, time taken, the request, then the answer or the error |
| ⚠ my spec — how | a MAIN-world content script defines `serviceclient` and posts each call to the extension's isolated content script, which calls the service worker over the extension's own port (`createServiceWorkerTransport`) and posts the answer back; the bridge forwards only the served services' methods, only messages from the same window |
| ⚠ my spec — more services | methods come from the served services' descriptors, flat by RPC name; two services with the same RPC name fail a unit test (the flat name must stay unambiguous) — plus `serviceclient.services` listing them |
| what is given up | on those pages, the page's own JavaScript can call `serviceclient` too — Seller Centre itself and the developer's local pages, accepted for the dev copy |

**What it does NOT settle** — a debug client in the CS build; other sites.

⛔ Not built — backlog #257.

🔄 *(2026-12-04)* **The global is named per service: `window.shopeeOrderServiceClient`.** Owner: *"dont name window.serviceclient its just example, name it window.shopeeOrderServiceClient"*. So each served service gets its own page global — the service's name in lowerCamel + `Client` (⚠ my spec: derived from the service descriptor, so a later service gets its own `<name>Client` by itself) — with its RPCs as methods by their proto names: `shopeeOrderServiceClient.OrderInfo(...)`, `shopeeOrderServiceClient.ExtractOrderList(...)`. No `window.serviceclient`, no flat list; a unit test keeps two services from mapping to one global name. The rest above holds.

✅ *(2026-12-04)* **Built — backlog #257.** Named as the owner corrected it while it was built (*"dont name window.serviceclient its just example, name it window.shopeeOrderServiceClient"*): the dev copy puts ONE global per served service on the page, named from the service's descriptor — its name in lowerCamel + `Client`, so `ShopeeOrderService` → `window.shopeeOrderServiceClient` — with each unary RPC on it by its proto name (`shopeeOrderServiceClient.OrderInfo(...)`); there is no `window.serviceclient` and no flat list. The dev manifest adds two content scripts on `https://seller.shopee.co.id/*`, `http://localhost/*` and `http://127.0.0.1/*`, both at `document_start` ([buildManifest.ts](../../../frontend/src/extension/buildManifest.ts) `DEV_CONTENT_SCRIPTS`): `service-clients-main.js` in the page's MAIN world defines the globals ([serviceClients/pageClient.ts](../../../frontend/src/extension/serviceClients/pageClient.ts)), `service-clients-bridge.js` in the isolated world forwards their calls ([serviceClients/bridge.ts](../../../frontend/src/extension/serviceClients/bridge.ts)); each is one self-contained IIFE with its source map beside it, built by `vite.extension.config.ts`'s `contentScriptsPlugin` in development mode only (its modules watched, so `npm run dev` rebuilds them). The served services are ONE list, [services/served.ts](../../../frontend/src/extension/services/served.ts) `SERVED_SERVICES`: the service worker's routes (`servedRoutes()` in [services/routes.ts](../../../frontend/src/extension/services/routes.ts), used by main.ts and the dev copy's San Remote link) and the page clients both read it, so a new service gets its own `<name>Client` by itself; a unit test fails when two served services would map to one global name. A call takes the request as plain JSON — `OrderInfo()` with no argument sends `{ url: location.href }` (an RPC whose request has a string `url`) —, posts `{ source, id, service, method, request }` to the page's window, and resolves with the answer as proto JSON (int64 as strings) or rejects with an `Error` whose `code` is the Connect code's name and `message` the service's own; each call logs one collapsed group `[shopeeOrderServiceClient] OrderInfo — <ms> ms` holding the request and the answer or the error. The bridge reads only messages whose `event.source` is the page's own window and whose shape is a call: a service + method that is no served RPC → `unimplemented` (⚠ my spec), a request that is not that RPC's proto JSON → `invalid_argument`, neither ever calls; it calls the worker through `createServiceWorkerTransport()` + `createClient`, converting with `fromJson` / `toJson`, and calls no `chrome.*` itself. The CS build is unchanged: the same files, its manifest byte-identical to `extension/public/manifest.json`, no page client anywhere; its `background.js` registers the same routes through `servedRoutes()`. Checks: typecheck; unit 481/481 (20 new); extension stories 39/39; 22/22 mutants killed; a real Chromium with no outside host reachable and Seller Centre a local stub answering made-up data: on the order page `shopeeOrderServiceClient.OrderInfo()` answered the made-up order as JSON (the worker's tab opened and closed) with one console group, `window.serviceclient` is undefined, a product page's URL rejected `invalid_argument` with no tab, a forged unknown method got `unimplemented` and no call, a frame's forged call got no answer and no tab, another host has no page client, localhost and 127.0.0.1 pages on any port have it. To use it: restart `npm run dev` (its watch keeps the config it started with), reload *San Warehouse Extension (dev)* on chrome://extensions, then in a Seller Centre order page's DevTools console `await shopeeOrderServiceClient.OrderInfo()`.

---

## the-panel-lists-the-shopee-order-list

> Owner, in revamp_dev's desktop chat (2026-12-04): *"and in shopee service add extractOrderList, when i open order page
> shopee, it listed in side panel"*.

**The verdict.** `ShopeeOrderService` gains **`ExtractOrderList`**: given the address of Seller Centre's order LIST page
(`https://seller.shopee.co.id/portal/sale/order`, any `?type=`), it answers the orders that list shows. When the
person's active tab is that page, the **side panel lists them**.

How Seller Centre's list loads its orders was read from the owner's real list page through his San Remote, values
masked in his browser (only request/answer key paths and number enums — no order data enters this repo):
`POST /api/v3/order/search_order_list_index` (`order_list_tab`, `entity_type: 1`, `pagination` of 40, `filter`) →
the page's order ids; then `POST /api/v3/order/get_order_list_card_list` (`order_list_tab`, `order_param_list` of
`{order_id, shop_id, region_id}`) → a card per order: `card_header.order_sn`, `card_header.buyer_info.username`,
`item_info_group.item_info_list[].item_list[]` (`name`, `amount`, `description`), `payment_info.total_price` (a NUMBER,
10 digits where `get_one_order` gave 5: Shopee's 1/100 000-rupiah unit), `status_info.status` (Shopee's words, e.g.
"Belum Bayar"), `fulfilment_info.masked_channel_name` (the courier), `order_ext_info.order_id` and
`odp_url_path_query` (the order page's path), and the package's `shipping_name` / `shipping_phone` /
`shipping_address` (masked with `*` on an unpaid order). The list page's `?type=` → `order_list_tab`: none / `all` /
anything unknown → 100, `unpaid` → 200, `toship` → 300 (its filter adds `order_to_ship_status: 1`), `shipping` → 400,
`completed` → 500.

| | |
| --- | --- |
| the RPC | `ExtractOrderList(url)` on `ShopeeOrderService` (owner); not a list page → `invalid_argument` |
| when the panel lists | the active tab is the order list page (owner) |
| ⚠ my spec — which orders | the tab the page is on (its `?type=`), the first page Shopee serves (40), in Shopee's order, with Shopee's count for the tab |
| ⚠ my spec — each order | id, order number, buyer username, Shopee's status words, total in rupiah (the card's number ÷ 100 000 — checked against `get_one_order` on a real order before it ships), courier, the item lines (name, quantity); a value carrying `*` counts as not shown, as in OrderInfo |
| ⚠ my spec — where it reads | in a tab already showing that address (the panel's active tab — no new tab), else a background tab opened and closed as OrderInfo does |
| ⚠ my spec — the panel list | a header with the tab's name and the count; a row per order — number, buyer, status, the first item + "+N more", total, courier; empty / loading / not-signed-in states; a row opens that order's card (OrderInfo) with a way back to the list — shown to the owner as a Storybook prototype first (a new panel screen) |
| what is given up | only the first 40 of a tab; paging is a later step |

**What it does NOT settle** — paging past 40; pushing several orders as drafts at once; the list in the CS build is the
same as in the dev copy (it is a CS feature, not a debug tool).

⛔ Not built — backlog #259.

🔄 *(2026-12-04)* **The list goes straight into the live panel — no prototype step.** The owner had his list page open and the panel said "not an order page" (#259 not built yet); asked *"A: put it live in #259, review it on the real page (recommended) · B: Storybook prototype first"*: *"A"*. The stories stay as the screen's tests and their pictures come with the report for his review after the build.

🔄 *(2026-12-04)* **Cards come 5 at a time.** The owner's first real call failed: *"Seller Centre does not list the all orders (120410353 Number of export orders is too big.)"*. Re-run in his tab: `get_order_list_card_list` answers 1–5 orders (code 0) and refuses 6 or more with code 120410353 — the first-build batch of 10 was a guess. The reader asks the cards 5 ids per call (a 40-id page = 8 calls), and a failed card call says so apart from a failed list call.

✅ *(2026-12-04)* **Built — backlog #259: `ExtractOrderList`, and the side panel lists the order list (live, as the owner picked).** Contract: `rpc ExtractOrderList` on `ShopeeOrderService` ([shopee_order.proto](../../../proto/san_warehouse_extension/shopee/v1/shopee_order.proto)) — request `url`; answer `tab` (`all` / `unpaid` / `toship` / `shipping` / `completed`), `total` (Shopee's count for the tab) and `orders` (`ShopeeOrderSummary`: id, order number, buyer, Shopee's status words, total in rupiah, courier, lines of name + quantity), the tab's first page only — capped at Shopee's 40, argued in the proto (HARD RULE 9). The list page is `/portal/sale/order` with no digits after, any query ([shopee/types.ts](../../../frontend/src/extension/shopee/types.ts) `shopeeOrderListTabOf`: `?type=` → 100–500, none or unknown → all/100); anything else → `invalid_argument`. Where it reads: in a tab ALREADY showing that address (its hash aside, an active one first — `platform.ts` `BackgroundTabs.find`), which it never opens or closes; with none, in a background tab opened and closed by OrderInfo's own code (`readInNewTab` / `withinLimit` in [services/shopeeOrder.ts](../../../frontend/src/extension/services/shopeeOrder.ts), shared, 30 s → `deadline_exceeded`). The reader ([shopee/listReader.ts](../../../frontend/src/extension/shopee/listReader.ts), serialised, timers only) makes OrderInfo's sign-in check, then `POST search_order_list_index` (the page's own body, `order_to_ship_status: 1` on To Ship) and `POST get_order_list_card_list` **5 ids a call** — Seller Centre's limit, found on the owner's real list page after a first cut asked 10: 6 ids or more answer code 120410353 *"Number of export orders is too big."* (`orderListPage.cardBatch`) — and hands back only the card fields mapped, no recipient. ⚠ my spec — the mapping ([shopee/orderList.ts](../../../frontend/src/extension/shopee/orderList.ts)): the id from the card's order page path (exact digits), else a whole `order_id`, a card with neither left out; total = `total_price` ÷ 100 000; courier = `masked_channel_name`; a bundle's items are lines of their own; texts as Shopee sent them, a `*` kept (the card carries none of the buyer's own details, per *The `*` rule covers only the buyer's own details*); Shopee's count not a whole number → the orders read. Errors: not signed in → `failed_precondition`; Seller Centre refusing → `unavailable` naming the read (*does not list the <tab> orders* / *does not give the cards of the <tab> orders*, with its code and message). It is a served RPC, so the dev copy's `shopeeOrderServiceClient.ExtractOrderList()` exists by itself. **The panel:** an active order list page is a `PanelPage` of its own (`order-list`), read by `usePanelPage` with a query keyed by the address (`retry: false`, signed-in only, `listQuery` — a `?type=` switch keeps the last rows dimmed until the new tab lands) and drawn by [components/OrderList.tsx](../../../frontend/src/extension/pages/sidepanel/components/OrderList.tsx): Shopee's mark, the tab's name, *40 dari 120* / *N di tab ini*; a row per order (a button: number, status badge, buyer, first item + *+N lainnya*, total, courier; a missing value says *Tidak ada di halaman*); loading, empty (*Tidak ada pesanan di tab ini*), not signed in to Seller Centre, failed with *Coba Lagi*. A row opens that order — OrderInfo for its page, the panel's own order view with Send To — under *Kembali ke daftar*; ⚠ my spec: the list stays mounted under it, so Back returns to the same rows and scroll without a re-read. Test ids `swx-order-list`, `swx-order-list-row-<order_id>`, `swx-order-list-empty`, `swx-order-list-back`, `-loading`, `-not-signed-in`, `-failed`, `-retry`, `-tab`, `-count`, `-rows`, `-order`, `-order-loading` and the row's `-number|-status|-buyer|-item|-more|-total|-courier-<id>`. Checks: typecheck; `test:unit` 537/537 (the address table, the mapping, the reader over a fake page — batches, the 5-id refusal, its sign-in check run beside the order reader's on the same pages — and the route over a fake `chrome`: an open tab read and left open, none → opened and closed); the extension's stories 54/54 (15 new, `Extension/Side Panel/Order List`, through the real routes); 29/29 unit and 10/10 story mutants killed (÷ 100 000, the tab table, the existing-tab reuse, the `*` reading, batch 6, …); a real-Chromium smoke with a local Seller Centre stub that refuses over 5 ids: the panel listed an open `?type=toship` page read in place (cards 5 + 5 + 2), a row showed its card and Back the list, `shopeeOrderServiceClient.ExtractOrderList()` opened no tab, `?type=unpaid` opened and closed one. Pictures for the owner's look: `D:/hermes/profiles/revamp_dev/accepts/q_259/` (README.md).

---

## the-panel-marks-what-is-already-in-our-system

> Owner, in revamp_dev's desktop chat (2026-12-04): *"in sidepanel add mark drafted, or status on our system"*.

**The verdict.** Wherever the side panel shows a Shopee order — each row of the order list
([the-panel-lists-the-shopee-order-list](#the-panel-lists-the-shopee-order-list)) and the order card — it marks where
that order stands in **our system**: when one of the team's orders carries its Shopee order number, that order's
**status** (the app's own status badge); else, when one of the team's drafts carries it, **Draft**; else no mark (not in
the system yet — what is left to send).

| | |
| --- | --- |
| what is marked | drafted, or the order's status in our system (owner) |
| where | the order list's rows and the order card (owner: "in sidepanel") |
| ⚠ my spec — which team | the panel's current team (the one Kirim sends to) |
| ⚠ my spec — matched on | the Shopee order number (`order_sn`) — the draft's and the order's `external_id`, as Kirim writes it |
| ⚠ my spec — how it reads | two existing reads, one call each per screen: `OrderService.OrderByExternalRefs` (team-wide already) and `OrderDraftService.OrderDraftByExternalRefs` — whose `shop_id` becomes OPTIONAL (0 = every shop of the team; the order form keeps sending its shop, unchanged). Drafts saved from the order form (`manual`) stay out, as that read already keeps them |
| ⚠ my spec — several | two orders on one number → the newest's status (and a "2" hint); an order wins over a draft |
| ⚠ my spec — the mark | the web app's `OrderStatusBadge` for an order, a neutral "Draft" badge for a draft; clicking it opens that order / draft in the web app in a new tab; after Kirim the card's mark refreshes |
| ⚠ my spec — no mark | not in the system shows nothing; while the marks load, nothing either (no spinner per row) |
| what is given up | the order form's duplicate check stays per shop — only this panel read goes team-wide |

**What it does NOT settle** — filtering the list to "not yet sent"; sending several at once.

⛔ Not built — backlog #263.

✅ **Built 2026-12-04** (backlog #263). `OrderDraftByExternalRefsFilter.shop_id` is optional — 0 = every shop of the team (`order_draft_by_external_refs.go` narrows to the shop only when one is given, so the order form's ask is unchanged), backed by selling `00060` `order_drafts_team_external_idx (team_id, external_id)`: without it the no-shop read was a Seq Scan (≈22–27 ms at 60 000 drafts → ≈0.5–1.2 ms; the form's asks and every writer of `order_drafts` within noise — audits/services/selling_service/performances/OrderDraftByExternalRefs.md). The panel: `useSystemMarks` (pages/sidepanel/queries.ts) asks both reads at once for the panel's team (the one Kirim sends to) and the order numbers on screen, sorted — one call each for the list's rows, and for the card's one number; `marks.ts` maps each number (an order wins over a draft; several orders → the newest by `created_at_unix`, a tie the higher id, and the count). The mark (`components/SystemMark.tsx`): the web app's `OrderStatusBadge` and the count when above 1, or an outline “Draf” badge; a link into the web app in a new tab (`orderUrl` beside `draftUrl` in `servers.ts`: `/orders/<id>`, `/orders/new?draft=<id>`, the team added from the root team as Open the Draft does). On a list row it sits on the buyer's line under Shopee's status — the row's button is now its number, stretched over the whole card, so the mark (a link) is never inside a button; on the card, beside the order number. A successful Kirim invalidates the marks, so the card turns Draft. Test ids `swx-mark-<order_sn>` (`data-state="order|draft"`, `data-status` = the status's id), `swx-mark-status-<sn>`, `swx-mark-count-<sn>`, `swx-mark-draft-<sn>`. Tests: `order_draft_by_external_refs_test.go` (no shop → every shop of the team, never another team's nor a manual draft; a shop → as before), `marks.test.ts`, `servers.test.ts`, stories *Extension/Side Panel/Marks*.

🔄 *(2026-12-05)* **Our mark carries our icon.** On a list row Shopee's status ("Perlu Dikirim") sits right above ours ("Dikirim"), and nothing said which system each is. Owner chose **A** (recommended; B was leave it): the extension's own storefront mark (`StorefrontMark`, the toolbar icon) in front of our badge, inside the same link — order status and Draf alike; Shopee's status stays a plain gray badge. Test id `swx-mark-icon-<order_sn>`. Backlog #272.

🔄 *(2026-12-05)* **The send area follows the mark.** Owner: *"and when it exist to draft, its not create new draft but update it"* — it already does: OrderDraftPush is create-or-update on (team, source, external_id), the panel then says "Draf diperbarui", and fields a person changed in the web app stay. Two gaps, owner chose **A** (recommended; B was relabel for drafts only): the button said "Kirim sebagai Draf" even under a Draf mark, and an ORDER's ref has no draft left (placing deletes it), so Kirim made a second draft of a placed order. Now the send card reads the same mark as the card: none → "Kirim sebagai Draf" as before; Draf → the button reads **"Perbarui Draf"** (the same push — it updates that draft); an order → no send button: "Sudah jadi pesanan" with its status and a link opening it in the web app. ⚠ my spec: while the marks read, the button waits (loading — no push can slip a duplicate in); a failed mark read leaves "Kirim sebagai Draf" (CS is not blocked by a read); with an order, the team field stays (the mark is per team — another team may have no order) and the shop and warehouse pickers hide; the backend does not refuse such a push (other apps push too) — the panel prevents it. Backlog #273.

✅ **Built 2026-12-05** (backlog #273). `SendCard.tsx` calls `useSystemMarks([read.orderSn])` — the order card's read, one request through the query cache, for the panel's team (switching team re-reads it) — and the mark picks the send area: none → “Kirim sebagai Draf” as before; Draf → the same button and push, labelled **“Perbarui Draf”** (en “Update Draft”), with a muted line under it (already a draft, the button updates it, fields changed in the web app stay); an order → the team field stays, the shop and warehouse pickers and the “may miss” line go, and in their place an outline info line “Sudah jadi pesanan” (en “Already an order”) with the web app's `OrderStatusBadge` (+ “N pesanan” when several orders carry the number, titled as the mark's count) and **“Buka Pesanan”** (en “Open Order”) opening `orderUrl(id, team)` in a new tab — the team only from the root team for a team the person is not in, as the mark and Open the Draft. While the FIRST answer reads the button shows loading and is disabled; a failed read is no mark (“Kirim sebagai Draf”). After a push the created / updated alert and Kirim Lagi stay as before. Keys `swx:panel.send.update`, `.updateNote`, `.isOrder`, `.orders`, `.openOrder`. Test ids: `swx-send` `data-mode="send|update"`, `swx-send-update-note`, `swx-send-is-order` (`data-status`), `swx-send-order-status`, `swx-send-order-count`, `swx-send-open-order`. Stories *Extension/Side Panel/Send Follows the Mark* (15, id + en, 400 px; the two reads' fake moved out of the Marks stories into `stories/systemMarks.ts`, which both share); pictures `D:/hermes/profiles/revamp_dev/accepts/q_273/`.
