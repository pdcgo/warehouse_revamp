import type { OrderPrint } from "../../gen/warehouse/selling/v1/order_pb";
import type { LabelPage, LabelTrouble } from "./labelFile";

/** One order on the print — its read, and whether that read is still on its way or failed. */
export interface Chosen {
  id: bigint;
  order: OrderPrint | null;
  loading: boolean;
  error: unknown;
}

/** Where one order's label stands on the preview. */
export type LabelState =
  | { kind: "loading" }
  | { kind: "ready"; pages: LabelPage[] }
  | { kind: "noLabel" }
  | { kind: "trouble"; trouble: LabelTrouble };
