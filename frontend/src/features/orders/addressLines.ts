import type { OrderAddress } from "../../gen/warehouse/selling/v1/order_pb";

/** An order's frozen address as lines — street, region narrowest first, kode pos — or nothing at all. */
export function addressLines(address: OrderAddress | undefined): string[] {
  const region = [address?.desaName, address?.kecamatanName, address?.kabupatenName, address?.provinsiName]
    .filter((part) => part)
    .join(", ");

  return [address?.addressLine ?? "", region, address?.kodePos ?? ""].filter((line) => line !== "");
}
