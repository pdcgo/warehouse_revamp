import { spyOn } from "storybook/test";

import { inventoryClient } from "../../api/clients";

// A PRODUCT THE SERVER HAS NO STOCK ROW FOR — for stories (#267). OwnerStockByIds leaves out a product the team holds
// none of, so one that never had a batch — every new product — has no row at all; the stub answers a row for every id it
// is asked about. The read still goes to the stub and only those products' rows are taken out of its answer. A story's
// `beforeEach` returns what this returns, so the client is put back after it.
export function noOwnerStockRowFor(...productIds: bigint[]): () => void {
  const real = inventoryClient.ownerStockByIds.bind(inventoryClient);
  const spy = spyOn(inventoryClient, "ownerStockByIds").mockImplementation(async (request, options) => {
    const res = await real(request, options);
    for (const id of productIds) delete res.items[id.toString()];

    return res;
  });

  return () => spy.mockRestore();
}
