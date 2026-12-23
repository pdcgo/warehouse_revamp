# FAQ — The proto contract

The API is defined once, in [`proto/`](../../proto/), and both sides are generated from it.

---

## Where do I change the API?

`proto/warehouse/<domain>/v1/`. One [buf](https://buf.build) v2 module serves both sides, so a
contract change is one edit and one command — no publish step in the middle of the design loop.

```sh
cd proto && buf lint && buf generate
```

- **Domain separation is directories**, `proto/warehouse/<domain>/v1/`.
- **Evolution is proto package versions**, `v1` → `v2` — never a second module.
- The proto package must match the directory (`warehouse.hello.v1` ⇢ `proto/warehouse/hello/v1/`).
  buf's `STANDARD` lint enforces it.

---

## I changed a `.proto` and nothing changed in my code. Why?

You did not run `buf generate`. After **any** `.proto` edit, run it from `proto/` before building
either side — it emits the Go server stubs (`backend/gen/`) and the TypeScript client
(`frontend/src/gen/`) together.

CI fails on generated drift, so committing the `.proto` without the regenerated output is caught,
but only after you push.

---

## Can I edit anything under `gen/`?

**No.** `backend/gen/` and `frontend/src/gen/` are committed but never hand-edited. Change the
`.proto` and regenerate.

---

## Does my list RPC need pagination?

**If the result can grow with the data: yes, and it is required.** Take a
`warehouse.common.v1.PageFilter page`, return a `warehouse.common.v1.PageInfo page_info`.

When in doubt, paginate. Removing a page filter later is a breaking change; adding one to a list
that already hurts is an incident.

| Case | Rule |
| --- | --- |
| a growing list (`TeamList`, `ProductList`, `UserList`) | **must paginate** |
| a capped typeahead (`SearchUser`, limit 1–20) | fine — it can never return "everything" |
| bounded reference data | exempt, **and the proto says so** — none today: the courier catalogue now pages (`ShipmentChannelList`), and its picker asks for a large first page. The moment data can grow unbounded it stops being exempt |
| a picker that needs a WHOLE TREE (`CategoryList` → `CategorySelect`) | the one exception — a page is a flat window and a tree needs every node. Allowed only as a deliberate, documented **picker feed** |

⚠ A *browse / management* screen over that same tree must still paginate (load a level's children
by `parent_id`, which is naturally small). Never let a "load everything" picker feed quietly become
the backing for a growing management list.

---

## Where do I declare who may call an RPC?

**On the request message**, in the proto. There is no policy table — the ACL of the entire system
lives in the `.proto` files, and an interceptor reads it by reflection at request time.

```proto
message TeamInfoUpdateRequest {
  option (warehouse.role_base.v1.request_policy) = {
    roles: [ROLE_ROOT, ROLE_ADMINISTRATOR, ROLE_SELLING_OWNER]
  };
  uint64 team_id = 1 [(warehouse.role_base.v1.use_scope) = true];
}
```

- `request_policy` extends **`MessageOptions`, not `MethodOptions`** — it goes on the request
  message, never on the `rpc`.
- **No policy means DENIED.**
- One field carries the team scope via `use_scope`.

`ValidateDescriptors()` runs at startup and refuses to boot on a `use_scope` tag that is non-uint,
nested, or duplicated — each of those is silent at runtime otherwise. **Server streams are
authorized on their request; client and bidi streams are refused** — a server stream carries one
request, checked as it is read and before the handler runs, while the others carry many
([a-server-stream-is-authorized-on-its-request](../business/settlement/settlement_importer_decision.md#a-server-stream-is-authorized-on-its-request)).

Debugging a denial: [backend.md](backend.md#why-is-my-new-rpc-returning-permission-denied).

---

## What other behaviour is declared on a proto message?

A recurring pattern here: behaviour is declared on the message and read by reflection at runtime,
so the contract is readable from the `.proto` alone.

| Option | Extends | Declares |
| --- | --- | --- |
| `warehouse.events.v1.event_config` | `MessageOptions` | which Pub/Sub topic an event VARIANT belongs to |
| `warehouse.role_base.v1.request_policy` | `MessageOptions` | who may call an RPC |

An event names its own topic; a publisher never does:

```proto
message OrderCreatedEvent {
  option (warehouse.events.v1.event_config).topic = "order-placed";
}
```

✅ **Built 2026-09-12.** Every event is a variant of ONE global `warehouse.events.v1.Event`, and each
variant names ONE topic
([one-event-one-topic-per-variant](../technical/event_architecture/context_decision.md#one-event-one-topic-per-variant)).
A second consumer is a second subscription on that topic, not a second topic on the event.
`warehouse.event_base.v1` is **gone**
([event-base-v1-is-removed](../technical/event_architecture/context_decision.md#event-base-v1-is-removed)) —
the option moved to `warehouse.events.v1` in the same change that moved selling's two order events onto the
envelope.

⚠ **The envelope's `oneof` is REQUIRED**
([the-event-oneof-is-required](../technical/event_architecture/context_decision.md#the-event-oneof-is-required)),
and that is not decoration. Events are encoded as `protojson`, so a field's wire identity is its NAME:
rename a `oneof` arm and every message already published decodes with the arm dropped — a valid-looking
envelope with **no body**. The required rule turns that into a recorded rejection instead of a silent ACK, and
`buf breaking` in CI is what catches the rename itself.

⚠ The event guideline still describes the per-context envelope these decisions overrode.

⚠ **The generated option package must be linked into the binary**, or `proto.HasExtension` silently
returns false and the option appears absent.

---

## How does a service refuse a request?

With a **typed refusal**: its Connect code as always, the service's `<Service>Error` as the error's detail, and an
English sentence as its message — for the logs, and for a reader that does not know the case. The screen says the
case in id / en. The rule: [each-service-declares-its-refusals-as-one-error-oneof](../technical/architecture/context_decision.md#each-service-declares-its-refusals-as-one-error-oneof).
A refusal is anything a person can meet and act on — InvalidArgument, FailedPrecondition, NotFound, AlreadyExists,
Aborted, OutOfRange, ResourceExhausted. A **fault** (Internal, Unavailable, …) is not: it stays a bare
`connect.NewError`, and the screen says a translated sentence with its *Kode*.

**1. The proto** — one `<service>_error.proto` per service, beside its other protos
([product_error.proto](../../proto/warehouse/product/v1/product_error.proto),
[category_error.proto](../../proto/warehouse/category/v1/category_error.proto)): one wrapper, one message per error.

```proto
message CategoryServiceError {
  oneof err {
    CategoryHasProductsError has_products = 7;
  }
}

// FailedPrecondition — a delete of a category that still holds live products.
message CategoryHasProductsError {
  uint64 category_id = 1;
  uint32 products = 2;
}
```

A case carries the facts its sentence uses — ids, counts, and a **name beside an id** when the sentence names the
thing (`product_name`): `rpcError` says it in a toast with no screen at hand, so a sentence never shows a bare id. A
case whose sentence needs nothing is an empty message. Adding a case = a new message + a new `oneof` line (the next
number), then `buf generate`.

**2. The helper** — one per case, in the service's `refusals.go`
([product_v1](../../backend/services/product_service/product_v1/refusals.go),
[category_v1](../../backend/services/category_service/category_v1/refusals.go)), through
[`san_refusal.New`](../../backend/pkgs/san_refusal/refusal.go): today's code, the English sentence (keep a sentinel
error so `errors.Is` still works), the case.

```go
func categoryHasProducts(categoryID uint64, products int64) error {
	sentence := fmt.Errorf("%w (%d) — file them under another category first", errHasProducts, products)

	return refuse(connect.CodeFailedPrecondition, sentence, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_HasProducts{
			HasProducts: &categoryv1.CategoryHasProductsError{CategoryId: categoryID, Products: uint32(products)},
		},
	})
}
```

The handler then reads `return nil, categoryHasProducts(categoryID, filed)`. Its Go test asserts the case, not only
the code (`refusalOf(t, err).GetHasProducts()` in the service's `refusals_test.go`).

**3. The guard** — [`san_refusal`'s guard test](../../backend/pkgs/san_refusal/guard_test.go) fails when a service in
its `typed` list sends a refusal code as a bare `connect.NewError` (or with a code it cannot read). A service joins the
list in the change that converts its last refusal. `go test ./backend/pkgs/san_refusal/` names each site. A bare
refusal another sweep card owns sits in the guard's `exempt` list (its file and function → that card); an exemption
that matches no bare refusal fails, so the card that types the site drops its line.

**Passing one on.** An error a service relays from another service it called in-process keeps the ORIGIN's code and
its `<Service>Error`, so the screen says the origin's case. With nothing of its own to add (financial_report reading
its sources), send it through [`san_refusal.PassOn`](../../backend/pkgs/san_refusal/refusal.go) — no case of its own; a
`connect.NewError(connect.CodeOf(err), …)` fails the guard.

**A metric read.** The request checks every GENERATED `MetricSearch` / `MetricData` shares (`<service>v1metric`, through
[`san_metric`](../../backend/pkgs/san_metric/refusal.go) — a filter the metric lacks, a group it does not read, a range
over a year) refuse with ONE shared message,
[`warehouse.analytic_base.v1.MetricRefusal`](../../proto/warehouse/analytic_base/v1/metric_refusal.proto) (its
`reason` and facts), and the generated handler sends it on as the service's OWN wrapper through `san_metric.Wrap` (the
decision's ⚠ line, (2)). So a service that serves metrics declares one case for it in its `<Service>Error` —
`warehouse.analytic_base.v1.MetricRefusal metric_refused = <n>;` — and `buf generate` fails without it; the reader says
it with `metricRefused: return metricRefusal(e.value)` from the shared `serviceError.metric.*`
([metricRefusal.ts](../../frontend/src/api/serviceError/metricRefusal.ts)). A refusal the service's OWN metric query
makes (`san_metric.Refuse(db, …)` — a group its tables do not read) goes through its own helper, like any other. The
guard reads `pkgs/san_metric` and every generated metric package, and fails a `MetricSearch` / `MetricData` that returns
without `san_metric.Wrap`.

**4. The frontend** — [`rpcError`](../../frontend/src/api/rpcError.ts) asks the readers in
[`api/serviceError/`](../../frontend/src/api/serviceError/index.ts): each finds its service's wrapper
(`findDetails(<Service>ErrorSchema)`) and says the case with an exhaustive `switch` ending in
`default: return unhandledCase(e)` — a case left out fails `npm run typecheck`. A new service adds a `<service>.ts`
reader and one line in `READERS`. A refusal with no detail a reader knows still shows the server's text. A screen that
**acts** on a case (says it under a field, re-reads a list) decodes the wrapper itself — `categoryDeletedOf` in
[features/products/queries.ts](../../frontend/src/features/products/queries.ts) — and calls `rpcError` for the rest.

**5. The words** — `serviceError.<service>.<case>` in `frontend/src/i18n/locales/en.json` and `id.json`, the case's
field name in camelCase (`serviceError.category.hasProducts`), filled from its fields (`{{count}}`, `{{product}}`; a
count gets `_one` / `_other`). Short, and naming what a person knows. The reader calls `i18next.t` with the literal key,
so `keys.test.ts` catches one missing from a locale.

**6. The stories** — a Storybook stub refuses as its service does, through
[`.storybook/refusalStub.ts`](../../frontend/.storybook/refusalStub.ts), so a story reads the sentence a person reads.

---

## What do I need installed to run `buf generate`?

**Go, and `cd frontend && npm install`.** No Buf account, no BSR token.

All four plugins are `local:` and pinned where the pin cannot drift:

| plugin | pinned by |
| --- | --- |
| `protoc-gen-go` | a `tool` directive in the root [go.mod](../../go.mod) |
| `protoc-gen-connect-go` | the same |
| `metric_generate` | the same, with a `replace` into [backend/pkgs/san_analytic](../../backend/pkgs/san_analytic/go.mod) — a folder of this repo with its own module; it writes `<name>v1metric/` beside the connect package for every proto file holding a metric ([san_analytic's decisions](../technical/packages/san_analytic/context_decision.md#the-metric-code-is-its-own-package-beside-connect)) |
| `protoc-gen-es` | a devDependency in [frontend/package.json](../../frontend/package.json) |

That is deliberate: **a generator and the runtime it generates against must be the same version.**
`go tool protoc-gen-go` is built from the module's own `google.golang.org/protobuf`, and
`protoc-gen-es` sits beside `@bufbuild/protobuf` at a matching version. Bump one and you have
bumped the other.

⚠ **Do not `go install` them onto your PATH instead.** A global `protoc-gen-go` is whatever another
project needed, and generating with it rewrites every file with a different version stamp — the drift
CI's generated-drift check exists to catch.

---

## `buf generate` emptied `backend/gen` and `frontend/src/gen`. What happened?

[buf.gen.yaml](../../proto/buf.gen.yaml) sets `clean: true`, so buf **deletes both output trees
before running the plugins**. A run that fails therefore leaves them empty.

They are committed, so nothing is lost:

```sh
git checkout -- backend/gen frontend/src/gen
```

The usual cause is a missing plugin. Run it from `proto/` — the plugin paths are relative to the
working directory — and make sure `frontend/node_modules` exists.

---

## `protoc-gen-es` says "Cannot read properties of undefined (reading 'length')"

The plugin and `@bufbuild/protobuf` are different versions. It reads like a corrupt `.proto` and is
not: `protoc-gen-es` 2.2.x against a 2.12 runtime dies exactly this way.

```sh
cd frontend && npm ls @bufbuild/protobuf @bufbuild/protoc-gen-es
```

Both must be the same minor. That is why the plugin is a devDependency beside the runtime rather than
an `npx` invocation, which resolves whatever is newest.

---

## How do I call an RPC by hand, without the UI?

```sh
curl -X POST http://localhost:8080/warehouse.hello.v1.HelloService/SayHello \
  -H "Content-Type: application/json" -d '{"name":"world"}'
```

Connect serves JSON over plain POST, so `curl` is enough. Guarded RPCs also need an auth token and
a `team_id` in the body.

---

## What is `HelloService` for?

Scaffolding — it exists only to prove the pipeline works end to end. It gets deleted once a real
domain service replaces it.
