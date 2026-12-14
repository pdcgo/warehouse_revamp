import type { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { fetchKeyNames } from "./format";

// THE NAMES OF THE FILE'S ROWS (the-analytic-report-downloads-as-excel) — the Excel export names each page's rows with
// the lookups the table uses, through `fetchQuery`. A fake QueryClient answers and records what was asked.

function fakeClient(answer: (key: readonly unknown[]) => unknown) {
  const asked: (readonly unknown[])[] = [];
  const client = {
    fetchQuery: async (opts: { queryKey: readonly unknown[] }) => {
      asked.push(opts.queryKey);
      return answer(opts.queryKey);
    },
  } as unknown as QueryClient;

  return { client, asked };
}

describe("fetchKeyNames", () => {
  it("names a page's shops with ONE lookup of their ids", async () => {
    const { client, asked } = fakeClient(() => new Map([["13", { name: "Toko Satria", marketplace: 1 }]]));

    const names = await fetchKeyNames(client, "shop", ["13", "15"], 12n);

    expect(asked).toHaveLength(1);
    expect(JSON.stringify(asked[0])).toContain("13,15");
    expect(names).toEqual(new Map([["13", "Toko Satria"]]));
  });

  it("names sellers and warehouses from the teams lookup", async () => {
    const { client } = fakeClient(() => ({ "11": { name: "Gudang Pusat" } }));

    expect(await fetchKeyNames(client, "warehouse", ["11"], 12n)).toEqual(new Map([["11", "Gudang Pusat"]]));
  });

  it("asks nothing for a time group, or a page holding only the none row (key 0)", async () => {
    const { client, asked } = fakeClient(() => new Map());

    expect(await fetchKeyNames(client, "daily", ["2026-10-01", "2026-10-02"], 12n)).toEqual(new Map());
    expect(await fetchKeyNames(client, "shop", ["0"], 12n)).toEqual(new Map());
    expect(asked).toHaveLength(0);
  });

  it("leaves the none row out of the lookup it does make", async () => {
    const { client, asked } = fakeClient(() => new Map());

    await fetchKeyNames(client, "shop", ["0", "13"], 12n);

    expect(asked).toHaveLength(1);
    expect(JSON.stringify(asked[0])).toContain('"byIds":"13"');
  });

  it("fails as the lookup fails — a file of #ids is not the report", async () => {
    const { client } = fakeClient(() => {
      throw new Error("lookup failed");
    });

    await expect(fetchKeyNames(client, "shop", ["13"], 12n)).rejects.toThrow("lookup failed");
  });
});
