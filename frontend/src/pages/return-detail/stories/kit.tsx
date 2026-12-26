import { marker, routedPage } from "../../../../.storybook/pageStory";
import { aWaitingReturn } from "../../../features/orders/returnStory";
import { drawn } from "../../../lib/drawnStory";
import { ReturnDetailPage } from "../index";

// WHAT EVERY STORY FILE OF A RETURN'S OWN PAGE SHARES. Return 101 is Toko Melati's (12), shipped by Gudang Pusat (11) and
// coming back to it: three lines, 4 pcs, waiting since 2 Dec — in its accepted stories, accepted by Budi on 4 Dec
// (features/orders/returnStory.ts).

function routes() {
  return [
    { path: "/inventories/returns/:orderId", element: <ReturnDetailPage /> },
    marker("/inventories/returns/:orderId/accept", "at-return-accept"),
    marker("/inventories/returns", "at-returns"),
    marker("/warehouse-orders/:orderId/detail", "at-order"),
  ];
}

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
export const AtReturn101 = routedPage(routes(), "/inventories/returns/101");
/** Order 103 — not a return — asked at a return's address. */
export const AtReturn103 = routedPage(routes(), "/inventories/returns/103");

/** Everything in a file's meta but its title. */
export const RETURN_DETAIL_META = {
  component: AtReturn101,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: aWaitingReturn,
};

/** The page, its return read. */
export const loaded = (canvasElement: HTMLElement) => drawn(canvasElement, "warehouse-order-page");
