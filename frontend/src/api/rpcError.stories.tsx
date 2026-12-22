import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { Table } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { rpcError } from "./rpcError";
import { GroupType } from "../gen/warehouse/analytic_base/v1/analytic_pb";
import {
  categoryRefusal,
  expenseRefusal,
  financialAccountRefusal,
  financialReportRefusal,
  inventoryRefusal,
  liabilityRefusal,
  productRefusal,
  sellingRefusal,
} from "../../.storybook/refusalStub";
import { AccountNotActiveReason } from "../gen/warehouse/inventory/v1/inventory_error_pb";
import { OrderTransactionRefusalReason } from "../gen/warehouse/inventory/v1/order_transaction_pb";
import { WarehouseTransferStatus } from "../gen/warehouse/inventory/v1/warehouse_transfer_pb";

// HOW A SERVER ERROR READS (api/rpcError.ts) — the one function every screen says a failed call through. The Connect
// code in brackets is never shown; a typed refusal (a `<Service>Error` detail) reads its case in the person's language;
// a refusal not typed yet keeps the server's own sentence; a
// fault (internal, unavailable, unknown, …) and machine talk under permission_denied / unauthenticated read as a
// translated sentence for the code.

// A stock count holding Kopi Susu on A-01-03 — count #12, started by user 7 at 2026-12-22 10:15 WIB (03:15 UTC).
const COUNTED = {
  productId: 42n,
  productName: "Kopi Susu",
  rackCode: "A-01-03",
  countingSessionId: 12n,
  startedById: 7n,
  startedAt: { seconds: 1797909300n },
};

const CASES: { id: string; err: unknown }[] = [
  { id: "failed-precondition", err: new ConnectError("the correction would take the expense below 0", Code.FailedPrecondition) },
  { id: "invalid-argument", err: new ConnectError("a correction of 0 corrects nothing", Code.InvalidArgument) },
  { id: "not-found", err: new ConnectError("cost not found", Code.NotFound) },
  { id: "already-exists", err: new ConnectError("that SKU is already another product's", Code.AlreadyExists) },
  { id: "permission-denied-said", err: new ConnectError("expenses are recorded by the team's Owner and Admin", Code.PermissionDenied) },
  { id: "permission-denied-generic", err: new ConnectError("insufficient role", Code.PermissionDenied) },
  { id: "permission-denied-empty", err: new ConnectError("", Code.PermissionDenied) },
  { id: "unauthenticated-said", err: new ConnectError("current password is incorrect", Code.Unauthenticated) },
  { id: "unauthenticated-machine", err: new ConnectError("san_auth: token expired", Code.Unauthenticated) },
  { id: "internal", err: new ConnectError('ERROR: duplicate key value violates unique constraint "x" (SQLSTATE 23505)', Code.Internal) },
  { id: "unavailable", err: new ConnectError("expense_service: dial tcp 127.0.0.1:5433: connect: connection refused", Code.Unavailable) },
  { id: "unknown", err: new ConnectError("Failed to fetch", Code.Unknown) },
  { id: "deadline-exceeded", err: new ConnectError("context deadline exceeded", Code.DeadlineExceeded) },
  { id: "unimplemented", err: new ConnectError("warehouse.selling.v1.OrderService.OrderExport is not implemented", Code.Unimplemented) },
  { id: "app-error", err: new Error("pick a shop first") },
  // Typed refusals (each-service-declares-its-refusals-as-one-error-oneof): the case said from serviceError.*, the
  // server's English never shown; a product named by its name, a count in its plural.
  {
    id: "typed-has-products",
    err: categoryRefusal("cannot delete a category that still holds products (2) — file them under another category first", Code.FailedPrecondition, {
      case: "hasProducts",
      value: { categoryId: 86n, products: 2 },
    }),
  },
  {
    id: "typed-has-product",
    err: categoryRefusal("cannot delete a category that still holds products (1) — file them under another category first", Code.FailedPrecondition, {
      case: "hasProducts",
      value: { categoryId: 86n, products: 1 },
    }),
  },
  {
    id: "typed-product-named",
    err: productRefusal("Gula Aren is locked by its owner and cannot be added", Code.InvalidArgument, {
      case: "bundleProductLocked",
      value: { productId: 9n, productName: "Gula Aren" },
    }),
  },
  {
    id: "typed-category-deleted",
    err: productRefusal("this category was deleted — pick another (category 7)", Code.FailedPrecondition, {
      case: "categoryDeleted",
      value: { categoryId: 7n },
    }),
  },
  // selling_service's: money said as the app says money, a team and a shop by their names, a count by its number.
  {
    id: "typed-credit-limit",
    err: sellingRefusal(
      "credit limit reached with Gudang Barat: Rp 100.000 owed of a Rp 100.000 limit — settle before ordering again",
      Code.FailedPrecondition,
      { case: "creditLimitReached", value: { creditorTeamId: 4n, creditorName: "Gudang Barat", debt: 100_000, limit: 100_000 } },
    ),
  },
  {
    id: "typed-code-held",
    err: sellingRefusal(
      "Toko Lama cannot reopen: the open shop Toko Baru holds the code TL1 — rename one, then reopen",
      Code.FailedPrecondition,
      { case: "shopCodeHeldOnReopen", value: { shopName: "Toko Lama", shopCode: "TL1", holderName: "Toko Baru" } },
    ),
  },
  {
    id: "typed-code-held-unnamed",
    err: sellingRefusal(
      "Toko Lama cannot reopen: an open shop of the team holds the code TL1 — rename one, then reopen",
      Code.FailedPrecondition,
      { case: "shopCodeHeldOnReopen", value: { shopName: "Toko Lama", shopCode: "TL1", holderName: "" } },
    ),
  },
  {
    id: "typed-stock-counted",
    err: sellingRefusal(
      "product 42 on rack A-01-03 is being counted — count #12, started by heri at 2026-12-22 10:15 WIB; it is released when the count is finalized or cancelled",
      Code.FailedPrecondition,
      { case: "orderStockCounted", value: { countId: 12n, rackCode: "A-01-03" } },
    ),
  },
  {
    // An account named beside its id, and the money it holds as the finance screens write it.
    id: "typed-account-holds-money",
    err: financialAccountRefusal(
      "BCA Gaji still holds Rp 600.000 — move it out first; an account is archived only at zero",
      Code.FailedPrecondition,
      { case: "accountHoldsMoney", value: { accountId: 4n, accountName: "BCA Gaji", balance: 600_000 } },
    ),
  },
  {
    // A grain's limit in its own unit — liability_service's period_too_long, said per grain (i18next context + plural).
    id: "typed-period-too-long",
    err: liabilityRefusal(
      "the period is longer than its grain allows: a monthly series covers at most 60 months",
      Code.InvalidArgument,
      { case: "periodTooLong", value: { group: GroupType.MONTHLY, maxBuckets: 60 } },
    ),
  },
  {
    id: "typed-month-after-this-month",
    err: financialReportRefusal("the month starts after this month — nothing is recorded there yet", Code.InvalidArgument, {
      case: "monthAfterThisMonth",
      value: {},
    }),
  },
  // Money in a case — expense_service's below_zero, said with the amount as Biaya writes it.
  {
    id: "typed-below-zero",
    err: expenseRefusal("the correction would take the expense below 0", Code.FailedPrecondition, {
      case: "belowZero",
      value: { expenseId: 503n, counted: 750_000 },
    }),
  },
  // A wrapper with no case this app knows (a newer server): the server's sentence, as for an untyped refusal.
  {
    id: "typed-unknown-case",
    err: productRefusal("a newer refusal this app does not know yet", Code.FailedPrecondition, { case: undefined }),
  },
  // inventory_service (#527): the count lock names the product, the rack, the count, who started it and when (in WIB) —
  // a starter whose name was not read is `user #<id>`; a product the server names by id says its name, which the
  // server reads after the refusal — *the product* when it could not; a list of lines says its count in the plural
  // and names its first; a status reads as its badge; the order's used key reads as the take's KEY_USED
  // (a-used-key-reads-as-inventorys-refusal).
  {
    id: "typed-stock-on-opname",
    err: inventoryRefusal(
      "product 42 on rack A-01-03 is being counted — count #12, started by Heri at 2026-12-22 10:15 WIB; it is released when the count is finalized or cancelled",
      Code.FailedPrecondition,
      { case: "stockOnOpname", value: { ...COUNTED, startedBy: "Heri" } },
    ),
  },
  {
    id: "typed-stock-on-opname-unread",
    err: inventoryRefusal(
      "product 42 on rack A-01-03 is being counted — count #12, started by user #7 at 2026-12-22 10:15 WIB; it is released when the count is finalized or cancelled",
      Code.FailedPrecondition,
      { case: "stockOnOpname", value: { ...COUNTED, startedBy: "" } },
    ),
  },
  {
    id: "typed-transfer-short-one",
    err: inventoryRefusal("not enough stock at the sending warehouse: product 42 wants 5, holds 2", Code.FailedPrecondition, {
      case: "transferShort",
      value: { lines: [{ productId: 42n, productName: "Kopi Susu", wanted: 5n, available: 2n }] },
    }),
  },
  {
    id: "typed-transfer-short-other",
    err: inventoryRefusal(
      "not enough stock at the sending warehouse: product 42 wants 5, holds 2; product 43 wants 1, holds 0",
      Code.FailedPrecondition,
      {
        case: "transferShort",
        value: {
          lines: [
            { productId: 42n, productName: "Kopi Susu", wanted: 5n, available: 2n },
            { productId: 43n, productName: "Teh Melati", wanted: 1n, available: 0n },
          ],
        },
      },
    ),
  },
  {
    id: "typed-rack-short",
    err: inventoryRefusal("product 42: 5 wanted, the rack holds 2", Code.FailedPrecondition, {
      case: "rackShort",
      value: { productId: 42n, productName: "Kopi Susu", wanted: 5n, available: 2n },
    }),
  },
  // The server could not read the product's name (product_service down): *the product*, never the id.
  {
    id: "typed-rack-short-unread",
    err: inventoryRefusal("product 42: 5 wanted, the rack holds 2", Code.FailedPrecondition, {
      case: "rackShort",
      value: { productId: 42n, productName: "", wanted: 5n, available: 2n },
    }),
  },
  { id: "typed-rack-not-found", err: inventoryRefusal("rack not found", Code.NotFound, { case: "rackNotFound", value: {} }) },
  {
    id: "typed-key-used",
    err: inventoryRefusal(
      "this idempotency key is already used by another order — submit again to send a new one",
      Code.AlreadyExists,
      { case: "orderTransactionRefused", value: { reason: OrderTransactionRefusalReason.KEY_USED, lines: [] } },
    ),
  },
  {
    id: "typed-account-archived",
    err: inventoryRefusal("BCA Operasional is archived — it is not one of the team's active accounts", Code.FailedPrecondition, {
      case: "accountNotActive",
      value: { accountId: 1301n, accountName: "BCA Operasional", reason: AccountNotActiveReason.ARCHIVED },
    }),
  },
  {
    id: "typed-transfer-wrong-status",
    err: inventoryRefusal(
      "the transfer is not in a status that allows this: a transfer is cancelled only while [created process], and this one is shipped",
      Code.FailedPrecondition,
      {
        case: "transferWrongStatus",
        value: {
          status: WarehouseTransferStatus.SHIPPED,
          allowed: [WarehouseTransferStatus.CREATED, WarehouseTransferStatus.PROCESS],
        },
      },
    ),
  },
];

function Cases() {
  return (
    <Table.Root size="sm" data-testid="rpc-error-cases">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>The error</Table.ColumnHeader>
          <Table.ColumnHeader>What the person reads</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {CASES.map(({ id, err }) => (
          <Table.Row key={id}>
            <Table.Cell color="fg.muted">{err instanceof Error ? err.message : String(err)}</Table.Cell>
            <Table.Cell data-testid={`rpc-error-${id}`}>{rpcError(err)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  );
}

const meta = {
  title: "Api/rpcError",
  component: Cases,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Cases>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryCode: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const said = (id: string) => canvas.getByTestId(`rpc-error-${id}`);

    // A refusal: the server's sentence, as written, without the code.
    await expect(said("failed-precondition")).toHaveTextContent(/^the correction would take the expense below 0$/);
    await expect(said("invalid-argument")).toHaveTextContent(/^a correction of 0 corrects nothing$/);
    await expect(said("not-found")).toHaveTextContent(/^cost not found$/);
    await expect(said("already-exists")).toHaveTextContent(/^that SKU is already another product's$/);

    // permission_denied / unauthenticated: the sentence when it was written for a person, else the code's own.
    await expect(said("permission-denied-said")).toHaveTextContent(/^expenses are recorded by the team's Owner and Admin$/);
    await expect(said("permission-denied-generic")).toHaveTextContent(/^You are not allowed to do this\.$/);
    await expect(said("permission-denied-empty")).toHaveTextContent(/^You are not allowed to do this\.$/);
    await expect(said("unauthenticated-said")).toHaveTextContent(/^current password is incorrect$/);
    await expect(said("unauthenticated-machine")).toHaveTextContent(/^Your sign-in has ended\. Sign in again\.$/);

    // A fault: never the Go error, never the code.
    await expect(said("internal")).toHaveTextContent(/^Something went wrong on the server\. Try again\.$/);
    await expect(said("unavailable")).toHaveTextContent(/^The server cannot be reached right now\. Try again in a moment\.$/);
    await expect(said("unknown")).toHaveTextContent(/^Something went wrong\. Try again\.$/);
    await expect(said("deadline-exceeded")).toHaveTextContent(/^The server took too long to answer\. Try again\.$/);
    await expect(said("unimplemented")).toHaveTextContent(/^This is not built yet\.$/);

    // The app's own Error keeps its message — it was written here.
    await expect(said("app-error")).toHaveTextContent(/^pick a shop first$/);

    // A typed refusal: its case in the person's language, filled from its fields — never the server's English.
    await expect(said("typed-has-products")).toHaveTextContent(/^This category still holds 2 products — file them under another category first\.$/);
    await expect(said("typed-has-product")).toHaveTextContent(/^This category still holds 1 product — file it under another category first\.$/);
    await expect(said("typed-product-named")).toHaveTextContent(/^Gula Aren is locked by its owner and cannot be added\.$/);
    await expect(said("typed-category-deleted")).toHaveTextContent(/^This category was deleted — pick another\.$/);
    await expect(said("typed-credit-limit")).toHaveTextContent(
      /^Credit limit with Gudang Barat reached: Rp 100\.000 owed of a Rp 100\.000 limit — settle before ordering again\.$/,
    );
    await expect(said("typed-code-held")).toHaveTextContent(
      /^Toko Lama cannot reopen: the open shop Toko Baru holds the code TL1 — rename one, then reopen\.$/,
    );
    await expect(said("typed-code-held-unnamed")).toHaveTextContent(
      /^Toko Lama cannot reopen: an open shop of the team holds the code TL1 — rename one, then reopen\.$/,
    );
    await expect(said("typed-stock-counted")).toHaveTextContent(
      /^Stock count #12 is counting this order's stock on A-01-03 — cancel it once the count is finalized or cancelled\.$/,
    );
    await expect(said("typed-account-holds-money")).toHaveTextContent(
      /^BCA Gaji still holds Rp 600\.000 — move it out first\. An account is archived only at zero\.$/,
    );
    await expect(said("typed-period-too-long")).toHaveTextContent(/^Monthly reads at most 60 months — pick a shorter range\.$/);
    await expect(said("typed-month-after-this-month")).toHaveTextContent(
      /^That month is after this month — nothing is recorded there yet\.$/,
    );
    await expect(said("typed-below-zero")).toHaveTextContent(
      /^This expense counts for Rp 750\.000 now — a correction cannot take it below 0\.$/,
    );
    await expect(said("typed-unknown-case")).toHaveTextContent(/^a newer refusal this app does not know yet$/);

    // inventory_service's: the names, the count, the starter and the WIB time — never product 42's id, never the English.
    await expect(said("typed-stock-on-opname")).toHaveTextContent(
      /^Stock count #12 is counting Kopi Susu on rack A-01-03 — started by Heri at .*10:15.* WIB\. It is free again once the count is finalized or cancelled\.$/,
    );
    await expect(said("typed-stock-on-opname")).not.toHaveTextContent("product 42");
    await expect(said("typed-stock-on-opname-unread")).toHaveTextContent(/ — started by user #7 at .*10:15.* WIB\./);
    await expect(said("typed-transfer-short-one")).toHaveTextContent(
      /^The sending warehouse does not hold enough of Kopi Susu: 5 wanted, 2 held\.$/,
    );
    await expect(said("typed-transfer-short-other")).toHaveTextContent(
      /^The sending warehouse does not hold enough of 2 products — Kopi Susu among them: 5 wanted, 2 held\.$/,
    );
    await expect(said("typed-rack-short")).toHaveTextContent(
      /^The rack does not hold enough of Kopi Susu: 5 wanted, the rack holds 2\.$/,
    );
    await expect(said("typed-rack-short")).not.toHaveTextContent("product 42");
    await expect(said("typed-rack-short-unread")).toHaveTextContent(
      /^The rack does not hold enough of the product: 5 wanted, the rack holds 2\.$/,
    );
    await expect(said("typed-rack-not-found")).toHaveTextContent(/^This rack was not found — it may have been deleted\.$/);
    await expect(said("typed-key-used")).toHaveTextContent(
      /^This order was already placed — look for it in the orders list before placing it again\.$/,
    );
    await expect(said("typed-account-archived")).toHaveTextContent(
      /^BCA Operasional is archived — pick another of the team's active accounts\.$/,
    );
    await expect(said("typed-transfer-wrong-status")).toHaveTextContent(
      /^This transfer is Shipped — this can be done only while it is Created or Processed\.$/,
    );

    // No line anywhere carries a bracketed code.
    await expect(canvas.getByTestId("rpc-error-cases").querySelectorAll("td:nth-child(2)")).toHaveLength(CASES.length);
    for (const cell of canvas.getByTestId("rpc-error-cases").querySelectorAll("td:nth-child(2)")) {
      await expect(cell).not.toHaveTextContent(/\[[a-z_]+\]/);
    }
  },
};
