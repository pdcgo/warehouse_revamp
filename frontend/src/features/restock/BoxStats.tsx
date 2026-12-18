import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { BoxStatCards } from "../inventory/BoxStatCards";
import { askedQuantity, brokenQuantity, goodQuantity, missingQuantity } from "./summary";

// WHAT THE BOX IS, IN FIVE CARDS (owner, the-restock-page-leads-with-the-box) — the head of a restock page's Produk section, on both sides, from what the accept
// recorded. The cards themselves are BoxStatCards, which Accept Delivery and Accept Return read too. Here the four after
// Produk say their share of what was ordered (the-restock-pages-box-cards-say-their-share). `small` on the warehouse's page
// on a phone (a-phones-text-is-a-size-up).
export function BoxStats({ request, small = false }: { request: RestockRequest; small?: boolean }) {
  const items = request.items;

  return (
    <BoxStatCards
      percentLines
      small={small}
      counted={request.status === RestockRequestStatus.ACCEPTED}
      products={items.length}
      ordered={askedQuantity(items)}
      received={items.reduce((sum, item) => sum + item.receivedCount, 0n)}
      good={items.reduce((sum, item) => sum + goodQuantity(item), 0n)}
      broken={items.reduce((sum, item) => sum + brokenQuantity(item), 0n)}
      missing={items.reduce((sum, item) => sum + missingQuantity(item), 0n)}
    />
  );
}
