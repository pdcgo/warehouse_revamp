/** The order's name on the crew's screens: its marketplace ref, or `#id` when it has none. */
export function refOf(order: { id: bigint; orderExternalRefId?: string }): string {
  return order.orderExternalRefId ? order.orderExternalRefId : `#${order.id}`;
}
