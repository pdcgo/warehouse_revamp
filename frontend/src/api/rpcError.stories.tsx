import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { Table } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { rpcError } from "./rpcError";
import { categoryRefusal, productRefusal, sellingRefusal } from "../../.storybook/refusalStub";

// HOW A SERVER ERROR READS (api/rpcError.ts) — the one function every screen says a failed call through. The Connect
// code in brackets is never shown; a typed refusal (a `<Service>Error` detail) reads its case in the person's language;
// a refusal not typed yet keeps the server's own sentence; a
// fault (internal, unavailable, unknown, …) and machine talk under permission_denied / unauthenticated read as a
// translated sentence for the code.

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
  // A wrapper with no case this app knows (a newer server): the server's sentence, as for an untyped refusal.
  {
    id: "typed-unknown-case",
    err: productRefusal("a newer refusal this app does not know yet", Code.FailedPrecondition, { case: undefined }),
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
    await expect(said("typed-unknown-case")).toHaveTextContent(/^a newer refusal this app does not know yet$/);

    // No line anywhere carries a bracketed code.
    await expect(canvas.getByTestId("rpc-error-cases").querySelectorAll("td:nth-child(2)")).toHaveLength(CASES.length);
    for (const cell of canvas.getByTestId("rpc-error-cases").querySelectorAll("td:nth-child(2)")) {
      await expect(cell).not.toHaveTextContent(/\[[a-z_]+\]/);
    }
  },
};
