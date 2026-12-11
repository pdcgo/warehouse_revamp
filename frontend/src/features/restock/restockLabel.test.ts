import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { RestockRequestSchema } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { restockLabel, restockTitleLead } from "./restockLabel";

// HOW A RESTOCK IS NAMED — its title row and the browser tab read the same rule (restockLabel.ts,
// the-browser-tab-names-the-page-and-its-record): the order id, else the tracking number, else its number.

const restock = (invoiceRefId: string, receipt: string) =>
  create(RestockRequestSchema, { id: 42n, invoiceRefId, receipt });

describe("restockLabel", () => {
  it("leads with the order id on the selling team's pages", () => {
    expect(restockLabel(restock("INV/2026/10/1001", "JNE0123456789"))).toBe("INV/2026/10/1001");
  });

  it("leads with the tracking number on the warehouse's pages, never the order id", () => {
    expect(restockLabel(restock("INV/2026/10/1001", "JNE0123456789"), false)).toBe("JNE0123456789");
  });

  it("falls back to the tracking number when there is no order id", () => {
    expect(restockLabel(restock("  ", " JNE0123456789 "))).toBe("JNE0123456789");
  });

  it("names a restock with neither by its number", () => {
    expect(restockLabel(restock("", ""))).toBe("#42");
    expect(restockLabel(restock("INV/2026/10/1001", ""), false)).toBe("#42");
  });

  it("is the same lead the title row draws", () => {
    expect(restockTitleLead(restock("INV/1", "JNE1")).lead).toBe("orderId");
    expect(restockTitleLead(restock("INV/1", "JNE1"), false).lead).toBe("receipt");
    expect(restockTitleLead(restock("", "")).lead).toBe("number");
  });
});
