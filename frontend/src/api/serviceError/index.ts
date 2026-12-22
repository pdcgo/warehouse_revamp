// WHAT A SERVICE'S TYPED REFUSAL SAYS (each-service-declares-its-refusals-as-one-error-oneof) — the readers `rpcError`
// asks before it falls back to the server's own text. Each service declares its refusals as ONE `<Service>Error
// { oneof err }` in its proto and sends it as the Connect error's detail; its reader here finds that detail and says the
// case from `serviceError.<service>.<case>` in en.json / id.json, filled from the case's fields.
//
// Adding a service: a `<service>.ts` beside product.ts (its `findDetails(<Service>ErrorSchema)` and one `switch` arm
// per case, ending `default: return unhandledCase(e)` so TypeScript refuses a case left out), and its reader in READERS.
// The how-to: docs/faq/contract.md#how-does-a-service-refuse-a-request.
//
// A screen that ACTS on a refusal (says it under a field, re-reads a list) decodes the wrapper itself — as
// features/products/queries.ts `categoryDeletedOf` does — and still lets rpcError say every other case.

import type { ConnectError } from "@connectrpc/connect";

import { appRefusal } from "./app";
import { categoryRefusal } from "./category";
import { financialAccountRefusal } from "./financialAccount";
import { inventoryRefusal } from "./inventory";
import { productRefusal } from "./product";
import { sellingRefusal } from "./selling";
import { teamRefusal } from "./team";
import { userRefusal } from "./user";
import { financialReportRefusal } from "./financialReport";
import { liabilityRefusal } from "./liability";
import { expenseRefusal } from "./expense";
import { settlementRefusal } from "./settlement";
import { notificationRefusal } from "./notification";
import { regionRefusal } from "./region";
import { settlementImporterRefusal } from "./settlementImporter";
import { supplierRefusal } from "./supplier";
import { documentRefusal } from "./document";
import { shipmentRefusal } from "./shipment";
import { warehouseRefusal } from "./warehouse";

/** One service's reader: the sentence for its typed refusal, or undefined when `err` carries none of its cases. */
type Reader = (err: ConnectError) => string | undefined;

// teamRefusal before userRefusal: a TeamCreate whose Owner user_service refused carries both wrappers, and team's
// owner_refused says the user case as its reason.
const READERS: Reader[] = [
  productRefusal,
  categoryRefusal,
  inventoryRefusal,
  sellingRefusal,
  teamRefusal,
  userRefusal,
  appRefusal,
  financialAccountRefusal,
  liabilityRefusal,
  financialReportRefusal,
  expenseRefusal,
  settlementRefusal,
  notificationRefusal,
  regionRefusal,
  settlementImporterRefusal,
  supplierRefusal,
  documentRefusal,
  warehouseRefusal,
  shipmentRefusal,
];

/** The sentence for the typed refusal `err` carries, or undefined when it carries none a reader knows. */
export function typedRefusal(err: ConnectError): string | undefined {
  for (const read of READERS) {
    const said = read(err);
    if (said !== undefined) {
      return said;
    }
  }

  return undefined;
}
