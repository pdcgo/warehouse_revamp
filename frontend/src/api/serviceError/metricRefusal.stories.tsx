import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code } from "@connectrpc/connect";
import { Table } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { rpcError } from "../rpcError";
import {
  expenseRefusal,
  financialAccountRefusal,
  inventoryRefusal,
  liabilityRefusal,
  sellingRefusal,
  settlementRefusal,
  supplierRefusal,
} from "../../../.storybook/refusalStub";
import { FilterType, GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { MetricRefusalReason } from "../../gen/warehouse/analytic_base/v1/metric_refusal_pb";

// WHAT A METRIC READ'S REFUSAL READS (each-service-declares-its-refusals-as-one-error-oneof, ⚠ (2)) — every analytic
// service's generated MetricSearch / MetricData sends the shared checks' MetricRefusal as its own <Service>Error's
// metricRefused case, and rpcError says it from serviceError.metric.* in the same words whichever service sent it; the
// stock, liability, settlement and supplier metrics' own query refusals are their own cases. No screen sends these
// requests today: this is the reader per service, as a screen would say it.

const CASES: { id: string; err: unknown }[] = [
  {
    id: "expense-filter-unsupported",
    err: expenseRefusal("metrics/expenses does not support FILTER_TYPE_SUPPLIER", Code.InvalidArgument, {
      case: "metricRefused",
      value: { reason: MetricRefusalReason.FILTER_UNSUPPORTED, metricId: "metrics/expenses", filter: FilterType.SUPPLIER },
    }),
  },
  {
    id: "financial-account-range-too-long",
    err: financialAccountRefusal(
      "a metric reads at most a year: 2025-01-01 to 2026-01-05 is 370 days, and a metric reads at most 366 — pick a year at most",
      Code.InvalidArgument,
      {
        case: "metricRefused",
        value: { reason: MetricRefusalReason.RANGE_TOO_LONG, dateMin: "2025-01-01", dateMax: "2026-01-05", days: 370, maxDays: 366 },
      },
    ),
  },
  {
    id: "inventory-not-sortable",
    err: inventoryRefusal(
      'san_metric: the field cannot be sorted by: warehouse.inventory.v1.ReadyStockMetric has no field "contact" that carries can_sort',
      Code.InvalidArgument,
      { case: "metricRefused", value: { reason: MetricRefusalReason.NOT_SORTABLE, metricId: "metrics/inventory/ready", field: "contact" } },
    ),
  },
  {
    id: "inventory-value-hidden",
    err: inventoryRefusal(
      "a warehouse reads metrics/inventory/ready without the goods' value — ready_value cannot be sorted by",
      Code.InvalidArgument,
      { case: "metricValueHidden", value: { metricId: "metrics/inventory/ready", field: "ready_value" } },
    ),
  },
  {
    id: "liability-group-unread",
    err: liabilityRefusal("GROUP_TYPE_SHOP is not a group this service reads", Code.InvalidArgument, {
      case: "metricGroupUnread",
      value: {},
    }),
  },
  {
    id: "selling-range-backwards",
    err: sellingRefusal("date_min must not be after date_max", Code.InvalidArgument, {
      case: "metricRefused",
      value: { reason: MetricRefusalReason.RANGE_BACKWARDS, dateMin: "2026-10-02", dateMax: "2026-10-01" },
    }),
  },
  {
    id: "settlement-group-unsupported",
    err: settlementRefusal("metrics/settlement cannot be grouped by GROUP_TYPE_SUPPLIER", Code.InvalidArgument, {
      case: "metricRefused",
      value: { reason: MetricRefusalReason.GROUP_UNSUPPORTED, metricId: "metrics/settlement", group: GroupType.SUPPLIER },
    }),
  },
  {
    id: "supplier-no-metric",
    err: supplierRefusal("no metric asked", Code.InvalidArgument, {
      case: "metricRefused",
      value: { reason: MetricRefusalReason.NO_METRIC },
    }),
  },
];

function Cases() {
  return (
    <Table.Root size="sm" data-testid="metric-refusal-cases">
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
            <Table.Cell data-testid={`metric-refusal-${id}`}>{rpcError(err)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  );
}

const meta = {
  title: "Api/serviceError — metric reads",
  component: Cases,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Cases>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryAnalyticReader: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const said = (id: string) => canvas.getByTestId(`metric-refusal-${id}`);

    // The shared checks' refusal reads the same whichever service sent it.
    await expect(said("expense-filter-unsupported")).toHaveTextContent(/^This report does not take that filter — reload the page\.$/);
    await expect(said("financial-account-range-too-long")).toHaveTextContent(
      /^2025-01-01 to 2026-01-05 is more than a report reads — pick a year at most \(366 days\)\.$/,
    );
    await expect(said("inventory-not-sortable")).toHaveTextContent(/^The report cannot be sorted by that column — pick another\.$/);
    await expect(said("selling-range-backwards")).toHaveTextContent(
      /^The period starts after it ends \(2026-10-02 to 2026-10-01\) — swap the two days\.$/,
    );
    await expect(said("settlement-group-unsupported")).toHaveTextContent(/^This report cannot be grouped that way\.$/);
    await expect(said("supplier-no-metric")).toHaveTextContent(/^The report asked for no figure — reload the page\.$/);

    // A metric's own query refusal is its service's own case.
    await expect(said("inventory-value-hidden")).toHaveTextContent(
      /^A warehouse sees the stock without its value, so it cannot be sorted by it\.$/,
    );
    await expect(said("liability-group-unread")).toHaveTextContent(/^This report cannot be grouped that way\.$/);
  },
};
