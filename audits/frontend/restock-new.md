# restock-new — frontend speed audit

Written by `go run ./tools/san audit frontend --baseline` ([frontend-speed-is-measured-by-a-dev-tool](../../docs/development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool)). Rows: #121. Page `frontend/src/pages/restock-form`, route `/inbound/restock/new`, opened as **seller**.

**Verdict:** 4 screen requests on a warm load (+3 shell); no waiting chain; no duplicate; usable in 780 ms.

**Measured:** 2026-12-10 · `frontend/src` tree `831c0eccde42` · production build `eae33b0a41107a87` (`vite build` + `vite preview`) · seed 60 products · 10 racks (rack A 45 lines) · 30 restocks accepted + 10 open · 55 liability entries · 2 shops · 25 orders · 25 drafts · 25 expenses · 3 found · 1 count · 1 cold + 5 warm load(s) · quiet machine.

| measure | value |
| --- | --- |
| requests per load (warm) | 7 — shell 3 · screen 4 |
| requests, cold load | 7 |
| same RPC asked twice | 0 |
| CORS pre-checks (OPTIONS) | 0 warm · 7 cold |
| waiting chain (measured) | depth 1 (1 over 2 dependency passes) — FinancialAccountList · NotificationUnreadCount · ShipmentChannelList · TeamList |
| time until usable | 780 ms median (720–840, 5 warm) · cold 1446 ms |
| counts agree across warm loads | yes |
| requests after one save | — no save measured |
| open ProductPicker | 3 request(s) — OwnerStockByIds ×1 · ProductList ×1 · TeamByIds ×1 |
| open the supplier picker | 3 request(s) — SupplierList ×2 · TeamByIds ×1 |

## Requests

The reference warm load, every Connect call: how many times, its wave in the waiting chain (1 = fired at once), and whether one was a duplicate.

| RPC | count | wave | duplicate |
| --- | --- | --- | --- |
| `AuthService/CheckAccess` | 1 | shell |  |
| `LiabilityService/LiabilityPositionList` | 1 | shell |  |
| `UserService/TeamAccessList` | 1 | shell |  |
| `FinancialAccountService/FinancialAccountList` | 1 | 1 |  |
| `NotificationService/NotificationUnreadCount` | 1 | 1 |  |
| `ShipmentChannelService/ShipmentChannelList` | 1 | 1 |  |
| `TeamService/TeamList` | 1 | 1 |  |

## Findings

A discussion document (audits/README.md): acting on one is a separate, explicitly-asked task.

1. **What the code does** — No write measured: the form's first save is a create (it would change the screen it measures). SupplierSelect and ProductPicker fetch in their own useEffects — #121.

## History

| Date | requests | dup | chain | usable ms | after save | commits/key | change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-11-21 | 3 | 0 | 1 | 649 (noisy) | — | — | first baseline (P1) |
| 2026-12-10 | 4 | 0 | 1 | 780 | — | — | requests 3→4 |
