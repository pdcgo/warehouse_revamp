import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { bulkPickIdsOf } from "../../features/picking/bulkPick";
import { OrderPick } from "../../features/picking/OrderPick";
import { cameFrom, fromHere } from "../../lib/cameFrom";

/** The one order of `/warehouse-orders/:orderId`, or none when the segment is not a whole number. */
function idsOfParam(raw: string): bigint[] {
  if (!/^\d+$/.test(raw)) return [];
  const id = BigInt(raw);
  return id > 0n ? [id] : [];
}

// THE PICK PAGE — ONE PAGE FOR ANY NUMBER OF ORDERS (the-pick-page-takes-any-number-of-orders): it replaced both the bulk
// pick list and the one order's pick page.
//
//   /warehouse-orders/pick?ids=103,104   the list's and a row's Ambil Pesanan, the order's page
//   /warehouse-orders/103                one order — the address Scan Label opens (scan-label-opens-the-pick-page)
//
// The page itself — the progress, the summary, the cards, the count and the list — is PickListView (features/picking),
// which the transfers' pick list draws too. What is here is the orders: their reads, their words, and marking them
// picked or packed. An order not Pengambilan is listed and left out of the walk.
export function WarehouseOrderPickPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const ids = useMemo(
    () => (orderId !== undefined ? idsOfParam(orderId) : bulkPickIdsOf(location.search)),
    [orderId, location.search],
  );

  // Keyed by its orders: another set of orders never inherits a count. `own` — the one order's own address, the only one
  // that names its record in the browser tab.
  return <PickPage key={ids.join(",")} ids={ids} own={orderId !== undefined} />;
}

function PickPage({ ids, own }: { ids: bigint[]; own: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its tab and filters,
  // or the order's page; by a scan or a link, the list. Read once: the view's own writes replace the address.
  const [backTo] = useState(() => cameFrom(location) ?? "/warehouse-orders");

  return (
    <OrderPick
      ids={ids}
      own={own}
      onOpen={(id) => navigate(`/warehouse-orders/${id}/detail`, { state: fromHere(location) })}
      onBack={() => navigate(backTo)}
    />
  );
}
